/**
 * js/pixi/pixi_prop_manager.js
 * Manages static obstacles, environment decor chunks, and sea foliage (kelp & sea grass).
 * Features:
 * - 3D Camera-Relative Perspective Parallax for Obstacles & Foliage Canopy
 * - Anchored Seafloor Contact Shadows (Decoupled with 0 Parallax)
 * - Single-Pass WebGL Volumetric Normal Mapping & Oceanic Sun Lighting
 * - Active Lifecycle Reconciliation to eliminate orphaned/ghost sprites
 * - Zero Memory Allocations on Hot Per-Frame Tick Loops
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['./pixi_utils', './pixi_prop_lighting_shader', './pixi_radial_extrusion'], factory);
    } else if (typeof module === 'object' && module.exports) {
        let utils = null;
        let shader = null;
        let extrusion = null;
        try { utils = require('./pixi_utils'); } catch (e) {}
        try { shader = require('./pixi_prop_lighting_shader'); } catch (e) {}
        try { extrusion = require('./pixi_radial_extrusion'); } catch (e) {}
        module.exports = factory(utils, shader, extrusion);
    } else {
        root.PixiPropManager = factory(root.PixiUtils, root.PropVolumetricLightingFilter, root.PixiRadialExtrusion);
    }
}(typeof self !== 'undefined' ? self : this, function (PixiUtils, PropVolumetricLightingFilter, PixiRadialExtrusion) {
    const hexToNumber = (PixiUtils && PixiUtils.hexToNumber) ? PixiUtils.hexToNumber : function (hexStr, defaultHex = 0xffffff) {
        if (!hexStr) return defaultHex;
        if (typeof hexStr === 'number') return hexStr;
        if (typeof hexStr === 'string' && hexStr.charCodeAt(0) === 35 && hexStr.length === 7) {
            return parseInt(hexStr.substring(1), 16);
        }
        return defaultHex;
    };

    class PixiPropManager {
        constructor(propLayer, foliageGraphics, foliageForegroundGraphics = null, dpr = 1, shadowLayer = null, app = null) {
            this.propLayer = propLayer;
            this.foliageGraphics = foliageGraphics;
            if (typeof foliageForegroundGraphics === 'number') {
                this.foliageForegroundGraphics = null;
                this.dpr = foliageForegroundGraphics;
                this.shadowLayer = (typeof dpr === 'object') ? dpr : null;
                this.app = (typeof shadowLayer === 'object') ? shadowLayer : null;
            } else {
                this.foliageForegroundGraphics = foliageForegroundGraphics;
                this.dpr = dpr || 1;
                this.shadowLayer = shadowLayer || null;
                this.app = app || null;
            }

            this.activeObsSprites = new Map();        // obs -> sprite (body on propLayer)
            this.activeObsShadowSprites = new Map();  // obs -> sprite (dynamic directional shadow on shadowLayer)
            this.activeObsCastShadowSprites = this.activeObsShadowSprites; // Alias for backward compatibility
            this._seenObs = new Set();
            this._pruneScratch = [];
            this._filterAreaRect = null;
            if (typeof PIXI !== 'undefined' && PIXI.Rectangle) {
                this._filterAreaRect = new PIXI.Rectangle(0, 0, 0, 0);
            }
            if (this.propLayer) {
                this.propLayer.filterArea = null; // Open water initially: prevent full-screen FBO allocations
            }
            this._pruneObsBodyCb = (sprite, obs) => {
                if (!this._seenObs.has(obs)) this._pruneScratch.push(obs);
            };
            this._pruneObsShadowCb = (shadowSprite, obs) => {
                if (!this._seenObs.has(obs)) this._pruneScratch.push(obs);
            };
            this.currentDecorChunksRef = null;
            this.decorChunkSprites = [];

            // Sprite-batched foliage caches (eliminates per-frame Graphics.clear() triangulation in WebGL)
            this.foliageBgContainer = null;
            this.foliageFgContainer = null;
            this._foliageSharedTextures = null;
            this._grassSpriteCache = new Map();
            this._kelpSpriteCache = new Map();
            this._lastGrassArrayRef = null;
            this._lastKelpArrayRef = null;

            // Single-pass WebGL Volumetric Normal Mapping & Sun Light Filter for Props
            const FilterClass = (typeof PropVolumetricLightingFilter === 'function')
                ? PropVolumetricLightingFilter
                : ((typeof root !== 'undefined' && root.PropVolumetricLightingFilter) || null);
            if (FilterClass) {
                try {
                    this.propLightingFilter = new FilterClass();
                    if (this.propLightingFilter && this.propLightingFilter.filterArray && this.propLayer) {
                        // Static normal-map relief is baked into obstacle textures (zero per-frame FBO pass on propLayer).
                        this.propLayer.filters = null;
                        this.propLayer.filterArea = null;
                    }
                } catch (e) {
                    this.propLightingFilter = null;
                }
            } else {
                this.propLightingFilter = null;
            }

            // Modular GTA 2 Radial Extrusion renderer (pure visual illusion for extruded obstacles)
            const ExtrusionClass = (typeof PixiRadialExtrusion === 'function') ? PixiRadialExtrusion : null;
            this.extrusionLayer = null;
            this.radialExtrusion = ExtrusionClass
                ? new ExtrusionClass(this.extrusionLayer || this.propLayer, this.shadowLayer || this.propLayer, (this.app && this.app.renderer) ? this.app.renderer : null)
                : null;
            this._lastGrassLen = -1;
            this._lastKelpLen = -1;
        }

        setExtrusionLayer(extrusionLayer) {
            this.extrusionLayer = extrusionLayer || null;
            if (this.radialExtrusion && typeof this.radialExtrusion.setLayers === 'function') {
                this.radialExtrusion.setLayers(this.extrusionLayer || this.propLayer, this.shadowLayer || this.propLayer);
            }
        }

        removeGrassSprite(grass) {
            const entry = this._grassSpriteCache.get(grass);
            if (!entry) return;
            if (entry.container) {
                if (entry.container.parent) entry.container.parent.removeChild(entry.container);
                if (typeof entry.container.destroy === 'function') {
                    entry.container.destroy({ children: true, texture: Boolean(entry.ownsTexture), baseTexture: Boolean(entry.ownsTexture) });
                }
            }
            this._grassSpriteCache.delete(grass);
        }

        invalidateDecorChunkAt(x, y) {
            if (typeof envDecorChunks === 'undefined' || !envDecorChunks || !this.decorChunkSprites) return;
            const targetDecorLayer = this.shadowLayer || this.propLayer;
            for (let i = 0; i < envDecorChunks.length; i++) {
                const ch = envDecorChunks[i];
                if (ch && x >= ch.x && x <= ch.x + ch.width && y >= ch.y && y <= ch.y + ch.height) {
                    const oldSp = this.decorChunkSprites[i];
                    if (oldSp && typeof oldSp.destroy === 'function') {
                        oldSp.destroy({ children: true, texture: true, baseTexture: true });
                    }
                    this.decorChunkSprites[i] = this._buildDecorChunkDisplay(ch, targetDecorLayer);
                }
            }
        }

        removeKelpSprite(kelp) {
            const entry = this._kelpSpriteCache.get(kelp);
            if (!entry) return;
            if (entry.canopyShadow && entry.canopyShadow.parent) entry.canopyShadow.parent.removeChild(entry.canopyShadow);
            if (entry.canopyShadow && typeof entry.canopyShadow.destroy === 'function') entry.canopyShadow.destroy();
            if (entry.container) {
                if (entry.container.parent) entry.container.parent.removeChild(entry.container);
                if (typeof entry.container.destroy === 'function') {
                    entry.container.destroy({ children: true, texture: Boolean(entry.ownsTexture), baseTexture: Boolean(entry.ownsTexture) });
                }
            }
            this._kelpSpriteCache.delete(kelp);
        }

        setDpr(dpr) {
            this.dpr = dpr;
        }

        setShadowLayer(shadowLayer) {
            this.shadowLayer = shadowLayer;
            if (this.radialExtrusion && typeof this.radialExtrusion.setLayers === 'function') {
                this.radialExtrusion.setLayers(this.extrusionLayer || this.propLayer, this.shadowLayer || this.propLayer);
            }
        }

        _ensureObstacleTexture(obs, normalMappingOn, reliefStrength) {
            if (!obs) return null;
            const useNorm = (normalMappingOn !== undefined)
                ? Boolean(normalMappingOn)
                : (typeof propNormalMappingEnabled === 'undefined' || propNormalMappingEnabled);
            const relief = (reliefStrength !== undefined)
                ? reliefStrength
                : ((typeof propLightingReliefStrength !== 'undefined') ? propLightingReliefStrength : 1.0);
            const normKey = useNorm ? relief.toFixed(2) : 'off';
            if (obs.cachedTexture && obs._cachedNormKey === normKey) return obs.cachedTexture;
            if (typeof PIXI === 'undefined' || !PIXI.Graphics) return null;
            const r = obs.cachedRadius || 85;
            const size = Math.ceil(r * 2);
            const g = new PIXI.Graphics();
            g.position.set(r, r);
            g.rotation = obs.angle || 0;
            if (typeof obs.drawPixiGeometry === 'function') {
                obs.drawPixiGeometry(g);
            } else {
                g.beginFill(0x6b7280, 1.0);
                g.drawCircle(0, 0, obs.radius || 45);
                g.endFill();
            }
            if (this.app && this.app.renderer && typeof this.app.renderer.render === 'function' && PIXI.RenderTexture && PIXI.Container) {
                const rt = PIXI.RenderTexture.create({ width: size, height: size, resolution: 1 });
                const c = new PIXI.Container();
                c.addChild(g);
                if (useNorm && this.propLightingFilter && this.propLightingFilter.filterArray) {
                    if (typeof this.propLightingFilter.update === 'function') {
                        this.propLightingFilter.update(null, size, size, 0, relief);
                    }
                    c.filters = this.propLightingFilter.filterArray;
                    if (PIXI.Rectangle) c.filterArea = new PIXI.Rectangle(0, 0, size, size);
                }
                this.app.renderer.render(c, { renderTexture: rt, clear: true });
                c.filters = null;
                c.filterArea = null;
                c.destroy({ children: true });
                if (obs.cachedTexture && typeof obs.cachedTexture.destroy === 'function') {
                    obs.cachedTexture.destroy(true);
                }
                obs.cachedTexture = rt;
                obs._cachedNormKey = normKey;
                return rt;
            }
            return null;
        }

        _buildDecorChunkDisplay(ch, targetLayer) {
            if (typeof PIXI === 'undefined' || !PIXI.Graphics) return null;
            const g = new PIXI.Graphics();
            const pebbles = ch.pebbles || [];
            const stars = ch.stars || [];
            const pebblesOn = (typeof decorPebblesEnabled === 'undefined' || decorPebblesEnabled);
            const starsOn = (typeof decorStarsEnabled === 'undefined' || decorStarsEnabled);

            if (pebblesOn) {
                for (let i = 0; i < pebbles.length; i++) {
                    const p = pebbles[i];
                    const lx = p.x - ch.x, ly = p.y - ch.y;
                    const ca = Math.cos(p.angle), sa = Math.sin(p.angle);
                    // Shadow
                    g.lineStyle(0); g.beginFill(0x020617, 0.32);
                    const scx = lx + 2 * ca - 3 * sa, scy = ly + 2 * sa + 3 * ca;
                    const rx = p.radius * 1.05, ry = p.radius * 0.72;
                    for (let k = 0; k < 10; k++) {
                        const a = (k / 10) * Math.PI * 2;
                        const px = scx + Math.cos(a) * rx * ca - Math.sin(a) * ry * sa;
                        const py = scy + Math.cos(a) * rx * sa + Math.sin(a) * ry * ca;
                        if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
                    }
                    g.closePath(); g.endFill();
                    // Body
                    if (p.points && p.points.length > 2) {
                        g.lineStyle(1.0, 0x000000, 0.25);
                        g.beginFill(hexToNumber(p.color, 0x94a3b8), 1.0);
                        for (let s = 0; s < p.points.length; s++) {
                            const wx = lx + p.points[s].x * ca - p.points[s].y * sa;
                            const wy = ly + p.points[s].x * sa + p.points[s].y * ca;
                            if (s === 0) g.moveTo(wx, wy); else g.lineTo(wx, wy);
                        }
                        g.closePath(); g.endFill();
                    }
                }
            }
            if (starsOn) {
                for (let i = 0; i < stars.length; i++) {
                    const star = stars[i];
                    const lx = star.x - ch.x, ly = star.y - ch.y;
                    const ca = Math.cos(star.rotation), sa = Math.sin(star.rotation);
                    const rOut = star.radius, rIn = star.radius * 0.38;
                    g.lineStyle(0); g.beginFill(0x020617, 0.32);
                    for (let p = 0; p < 10; p++) {
                        const a = (p / 10) * Math.PI * 2, r = (p % 2 === 0) ? rOut : rIn;
                        const sx = Math.cos(a) * r + 2, sy = Math.sin(a) * r + 3;
                        const wx = lx + sx * ca - sy * sa, wy = ly + sx * sa + sy * ca;
                        if (p === 0) g.moveTo(wx, wy); else g.lineTo(wx, wy);
                    }
                    g.closePath(); g.endFill();

                    g.lineStyle(1.2, 0x000000, 0.28);
                    g.beginFill(hexToNumber(star.color, 0xf43f5e), 1.0);
                    for (let p = 0; p < 10; p++) {
                        const a = (p / 10) * Math.PI * 2, r = (p % 2 === 0) ? rOut : rIn;
                        const sx = Math.cos(a) * r, sy = Math.sin(a) * r;
                        const wx = lx + sx * ca - sy * sa, wy = ly + sx * sa + sy * ca;
                        if (p === 0) g.moveTo(wx, wy); else g.lineTo(wx, wy);
                    }
                    g.closePath(); g.endFill();

                    g.lineStyle(0); g.beginFill(0xffffff, 0.50); g.drawCircle(lx, ly, 2.0); g.endFill();
                }
            }

            if (this.app && this.app.renderer && typeof this.app.renderer.render === 'function' && PIXI.RenderTexture) {
                const rt = PIXI.RenderTexture.create({ width: ch.width, height: ch.height, resolution: 1 });
                this.app.renderer.render(g, { renderTexture: rt, clear: true });
                g.destroy();
                const sprite = new PIXI.Sprite(rt);
                sprite.tint = 0xeaebef; // Matches static floorDepth ground tint (mix(1.0, [0.79, 0.81, 0.84], 0.40)) without a full-screen FBO
                sprite.position.set(ch.x, ch.y);
                targetLayer.addChild(sprite);
                return sprite;
            }
            g.position.set(ch.x, ch.y);
            targetLayer.addChild(g);
            return g;
        }

        updateProps(camera, width, height, dt = 0.016, activePlayer = null, worldContainer = null) {
            const isHarvest = (typeof currentMode !== 'undefined' && currentMode === 'HARVEST');
            const hasManualObs = (typeof obstacleIndexedList !== 'undefined' && obstacleIndexedList.length > 0);
            const obstaclesActive = isHarvest || hasManualObs || (typeof obstacleSetting === 'undefined' || obstacleSetting !== 'off');

            const camCenterX = camera ? (camera.x + width * 0.5) : (width * 0.5);
            const camCenterY = camera ? (camera.y + height * 0.5) : (height * 0.5);
            const parallaxEnabled = (typeof prop3DParallaxEnabled === 'undefined' || prop3DParallaxEnabled);

            // 1. Reconcile Obstacles
            const seenObs = this._seenObs;
            seenObs.clear();
            let visibleObsCount = 0;
            let minObsScreenX = 1e9, minObsScreenY = 1e9;
            let maxObsScreenX = -1e9, maxObsScreenY = -1e9;
            const obsList = (obstaclesActive && typeof obstacles !== 'undefined' && obstacles) ? obstacles : null;
            if (obsList && obsList.length > 0) {
                const pad = 220;
                const viewL = (camera ? camera.x : 0) - pad;
                const viewR = (camera ? camera.x : 0) + width + pad;
                const viewT = (camera ? camera.y : 0) - pad;
                const viewB = (camera ? camera.y : 0) + height + pad;

                const targetShadowLayer = this.shadowLayer || this.propLayer;
                const arenaCenter = (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3000) * 0.5;
                const dynamicOn = (typeof dynamicShadowsEnabled === 'undefined' || dynamicShadowsEnabled);
                const gOpacity = (typeof globalShadowOpacity !== 'undefined' ? globalShadowOpacity : 0.45);
                const normalMappingOn = (typeof propNormalMappingEnabled === 'undefined' || propNormalMappingEnabled);
                const reliefStrength = (typeof propLightingReliefStrength !== 'undefined') ? propLightingReliefStrength : 1.0;

                for (let i = 0; i < obsList.length; i++) {
                    const obs = obsList[i];
                    if (this.radialExtrusion && this.radialExtrusion.isExtrudedObstacle(obs)) {
                        continue; // Extruded obstacles render true 3D cast shadow + rim + sides/cap in PixiRadialExtrusion
                    }
                    seenObs.add(obs);

                    const prevTex = obs.cachedTexture;
                    const obsTex = this._ensureObstacleTexture(obs, normalMappingOn, reliefStrength);
                    if (obsTex && obsTex !== prevTex) {
                        const existingBody = this.activeObsSprites.get(obs);
                        if (existingBody && existingBody.texture !== undefined) existingBody.texture = obsTex;
                        const existingShad = this.activeObsShadowSprites.get(obs);
                        if (existingShad && existingShad.texture !== undefined) existingShad.texture = obsTex;
                    }

                    const zH = (obs.zHeight !== undefined) ? obs.zHeight : 0.035;
                    const heightRatio = zH / 0.035;

                    // Dynamic Perspective Shadow Movement (Simulates 3D depth and size while body stays locked to collisions)
                    let perspShiftX = 0;
                    let perspShiftY = 0;
                    const camDeltaX = obs.x - camCenterX;
                    const camDeltaY = obs.y - camCenterY;
                    const distFromCam = Math.sqrt(camDeltaX * camDeltaX + camDeltaY * camDeltaY);

                    if (parallaxEnabled) {
                        perspShiftX = camDeltaX * zH;
                        perspShiftY = camDeltaY * zH;
                    }

                    // 1a. Dynamic Directional Cast Sun Shadow (Moves and stretches to simulate depth & size)
                    let shadowSprite = this.activeObsShadowSprites.get(obs);
                    if (!shadowSprite && typeof PIXI !== 'undefined') {
                        if (obsTex && PIXI.Sprite) {
                            shadowSprite = new PIXI.Sprite(obsTex);
                        } else if (PIXI.Graphics) {
                            const sg = new PIXI.Graphics();
                            sg.rotation = obs.angle || 0;
                            if (typeof obs.drawPixiGeometry === 'function') obs.drawPixiGeometry(sg);
                            else { sg.beginFill(0xffffff, 1.0); sg.drawCircle(0, 0, obs.radius || 45); sg.endFill(); }
                            shadowSprite = sg;
                        }
                        if (shadowSprite) {
                            shadowSprite.tint = 0x020617; // Deep dark oceanic seabed shadow
                            if (shadowSprite.anchor && typeof shadowSprite.anchor.set === 'function') {
                                shadowSprite.anchor.set(0.5, 0.5);
                            }
                            targetShadowLayer.addChild(shadowSprite);
                            this.activeObsShadowSprites.set(obs, shadowSprite);
                        }
                    }
                    if (shadowSprite) {
                        const radialDriftX = (obs.x - arenaCenter) * 0.0035;
                        const radialDriftY = (obs.y - arenaCenter) * 0.0035;
                        const baseSunOffX = 14 + radialDriftX;
                        const baseSunOffY = 22 + radialDriftY;

                        const castOffX = baseSunOffX * heightRatio;
                        const castOffY = baseSunOffY * heightRatio;

                        // Total shadow projection displacement from obstacle root
                        const totalOffX = castOffX + perspShiftX;
                        const totalOffY = castOffY + perspShiftY;
                        const projDist = Math.sqrt(totalOffX * totalOffX + totalOffY * totalOffY);

                        // Physical dimensions and rotation extents of the obstacle
                        const radius = obs.cachedRadius || 50;
                        const cos = Math.abs(Math.cos(obs.angle || 0));
                        const sin = Math.abs(Math.sin(obs.angle || 0));
                        const obsW = obs.width || (obs.radius ? obs.radius * 2 : radius * 2);
                        const obsH = obs.height || (obs.radius ? obs.radius * 2 : radius * 2);
                        const hw = Math.max(16, (obsW * cos + obsH * sin) * 0.5);
                        const hh = Math.max(16, (obsW * sin + obsH * cos) * 0.5);

                        // Dynamic shadow stretching: elongates with projection length, height, and camera perspective
                        const stretchMagnitude = (projDist / Math.max(25, radius)) * 0.65 * heightRatio;
                        const normX = Math.abs(totalOffX) / (projDist + 0.001);
                        const normY = Math.abs(totalOffY) / (projDist + 0.001);

                        const scaleX = Math.max(1.0, Math.min(3.0, 1.0 + stretchMagnitude * normX));
                        const scaleY = Math.max(1.0, Math.min(3.0, 1.0 + stretchMagnitude * normY));

                        if (shadowSprite.scale && typeof shadowSprite.scale.set === 'function') {
                            shadowSprite.scale.set(scaleX, scaleY);
                        }

                        // Subtle perspective skew along projection angle
                        if (shadowSprite.skew && typeof shadowSprite.skew.set === 'function') {
                            const skewX = Math.max(-0.25, Math.min(0.25, -(perspShiftX / radius) * 0.15));
                            const skewY = Math.max(-0.25, Math.min(0.25, (perspShiftY / radius) * 0.15));
                            shadowSprite.skew.set(skewX, skewY);
                        }

                        // Cast shadow position: center offsets in projection direction so the near edge ALWAYS overlaps
                        // the obstacle footprint with STRICTLY ZERO GAP, while the far edge stretches out in real time
                        const signX = (totalOffX >= 0) ? 1 : -1;
                        const signY = (totalOffY >= 0) ? 1 : -1;
                        const shadowCenterX = obs.x + signX * hw * (scaleX - 1.0) * 0.85;
                        const shadowCenterY = obs.y + signY * hh * (scaleY - 1.0) * 0.85;

                        if (shadowSprite.anchor && typeof shadowSprite.anchor.set === 'function') {
                            shadowSprite.anchor.set(0.5, 0.5);
                            shadowSprite.position.set(shadowCenterX, shadowCenterY);
                        } else {
                            shadowSprite.position.set(
                                shadowCenterX - radius * scaleX,
                                shadowCenterY - radius * scaleY
                            );
                        }

                        // Soft oceanic opacity: stretched shadows diffuse light into softer penumbra
                        const stretchAlphaFactor = 1.0 / Math.sqrt((scaleX + scaleY) * 0.5);
                        const penumbraAlpha = Math.max(0.14, Math.min(0.55, gOpacity * (0.65 - 0.08 * (heightRatio - 1.0)) * stretchAlphaFactor));
                        shadowSprite.alpha = penumbraAlpha;

                        shadowSprite.visible = dynamicOn && (obs.x >= viewL && obs.x <= viewR && obs.y >= viewT && obs.y <= viewB);
                    }

                    // 1b. Obstacle 3D Body (Strictly anchored at physical world position for 100% collision alignment)
                    let sprite = this.activeObsSprites.get(obs);
                    if (!sprite && typeof PIXI !== 'undefined') {
                        if (obsTex && PIXI.Sprite) {
                            sprite = new PIXI.Sprite(obsTex);
                        } else if (PIXI.Graphics) {
                            const bg = new PIXI.Graphics();
                            bg.rotation = obs.angle || 0;
                            if (typeof obs.drawPixiGeometry === 'function') obs.drawPixiGeometry(bg);
                            else { bg.beginFill(0x6b7280, 1.0); bg.drawCircle(0, 0, obs.radius || 45); bg.endFill(); }
                            sprite = bg;
                        }
                        if (sprite) {
                            this.propLayer.addChild(sprite);
                            this.activeObsSprites.set(obs, sprite);
                        }
                    }

                    if (sprite) {
                        const cR = obs.cachedRadius || 85;
                        const isVec = !obsTex;
                        sprite.position.set(isVec ? obs.x : (obs.x - cR), isVec ? obs.y : (obs.y - cR));
                        sprite.visible = (obs.x >= viewL && obs.x <= viewR && obs.y >= viewT && obs.y <= viewB);
                        if (sprite.visible) {
                            visibleObsCount++;
                            const camX = camera ? camera.x : 0;
                            const camY = camera ? camera.y : 0;
                            const zoom = (camera && camera.zoom) ? camera.zoom : 1.0;
                            const cx = width * 0.5;
                            const cy = height * 0.5;
                            const sL = (obs.x - cR - camX - cx) * zoom + cx;
                            const sT = (obs.y - cR - camY - cy) * zoom + cy;
                            const sR = sL + (cR * 2 * zoom);
                            const sB = sT + (cR * 2 * zoom);
                            if (sL < minObsScreenX) minObsScreenX = sL;
                            if (sT < minObsScreenY) minObsScreenY = sT;
                            if (sR > maxObsScreenX) maxObsScreenX = sR;
                            if (sB > maxObsScreenY) maxObsScreenY = sB;
                        }
                    }
                }
            }

            // Clean up removed obstacle body sprites and shadow sprites (Zero-allocation reusable callbacks)
            const pruneList = this._pruneScratch;
            pruneList.length = 0;
            this.activeObsSprites.forEach(this._pruneObsBodyCb);
            for (let i = 0; i < pruneList.length; i++) {
                const obs = pruneList[i];
                const sprite = this.activeObsSprites.get(obs);
                if (sprite) {
                    sprite.destroy({ children: true, texture: true, baseTexture: true });
                    this.activeObsSprites.delete(obs);
                }
            }
            pruneList.length = 0;
            this.activeObsShadowSprites.forEach(this._pruneObsShadowCb);
            for (let i = 0; i < pruneList.length; i++) {
                const obs = pruneList[i];
                const shadowSprite = this.activeObsShadowSprites.get(obs);
                if (shadowSprite) {
                    shadowSprite.destroy({ children: true, texture: false, baseTexture: false });
                    this.activeObsShadowSprites.delete(obs);
                }
            }

            // 1c. Radial Extrusion Obstacles (GTA 2-style extruded pillars, walls, etc.)
            if (this.radialExtrusion) {
                const pEnt = activePlayer || ((typeof player !== 'undefined' && player) ? player : null);
                this.radialExtrusion.update(obsList, camera, width, height, dt, worldContainer, pEnt);
            }

            // 2. Reconcile Decor Chunks
            if (typeof ambientDecorEnabled !== 'undefined' && ambientDecorEnabled && typeof envDecorChunks !== 'undefined' && envDecorChunks) {
                if (this.currentDecorChunksRef !== envDecorChunks) {
                    for (let i = 0; i < this.decorChunkSprites.length; i++) {
                        this.decorChunkSprites[i].destroy({ children: true, texture: true, baseTexture: true });
                    }
                    this.decorChunkSprites = [];
                    this.currentDecorChunksRef = envDecorChunks;

                    const targetDecorLayer = this.shadowLayer || this.propLayer;

                    for (let i = 0; i < envDecorChunks.length; i++) {
                        const ch = envDecorChunks[i];
                        const disp = this._buildDecorChunkDisplay(ch, targetDecorLayer);
                        this.decorChunkSprites.push(disp);
                    }
                }

                const cX = camera ? camera.x : 0;
                const cY = camera ? camera.y : 0;
                for (let i = 0; i < envDecorChunks.length; i++) {
                    const ch = envDecorChunks[i];
                    const sp = this.decorChunkSprites[i];
                    if (sp) {
                        sp.visible = (
                            ch.x + ch.width >= cX && ch.x <= cX + width &&
                            ch.y + ch.height >= cY && ch.y <= cY + height
                        );
                    }
                }
            }

            // 3. Static normal-map relief is baked once into each obstacle texture (zero per-frame FBO passes on propLayer).
            if (this.propLayer && (this.propLayer.filters !== null || this.propLayer.filterArea !== null)) {
                this.propLayer.filters = null;
                this.propLayer.filterArea = null;
            }
        }

        _drawSingleGrass(g, grass) {
            g.beginFill(0x020617, 0.28);
            g.drawEllipse(grass.x, grass.y, 10, 4);
            g.endFill();

            const b0 = grass.blades[0];
            const col = b0 ? hexToNumber(b0.color, 0x166534) : 0x166534;
            g.lineStyle(3.2, col, 1.0);
            for (let b = 0; b < grass.blades.length; b++) {
                const blade = grass.blades[b];
                const tipX = grass.x + Math.cos(blade.currAngle) * blade.length + blade.dispX;
                const tipY = grass.y + Math.sin(blade.currAngle) * blade.length + blade.dispY;
                const ctrlX = grass.x + (tipX - grass.x) * 0.5 + Math.sin(blade.currAngle) * 5;
                const ctrlY = grass.y + (tipY - grass.y) * 0.5;
                g.moveTo(grass.x, grass.y);
                g.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
            }
        }

        _drawSingleKelp(g, kelp, isForeground = false, camCenterX = 0, camCenterY = 0, parallaxEnabled = false, bgShadowG = null) {
            g.beginFill(0x020617, 0.40);
            g.drawEllipse(kelp.x + 2, kelp.y + 2, 14, 6);
            g.endFill();

            // Dynamic Seafloor Shadow for swaying kelp canopy in foreground
            if (isForeground && bgShadowG && (typeof dynamicShadowsEnabled === 'undefined' || dynamicShadowsEnabled)) {
                const nodeCount = kelp.nodes ? kelp.nodes.length : 0;
                if (nodeCount > 1) {
                    const topNode = kelp.nodes[nodeCount - 1];
                    if (topNode) {
                        const sunOffX = 14;
                        const sunOffY = 22;
                        bgShadowG.beginFill(0x020617, 0.20);
                        bgShadowG.drawEllipse(topNode.x + sunOffX, topNode.y + sunOffY, 18, 9);
                        bgShadowG.endFill();
                    }
                }
            }

            const stemCol = hexToNumber(kelp.stemColor, 0x14532d);
            g.lineStyle(4.8, stemCol, 1.0);
            g.moveTo(kelp.nodes[0].x, kelp.nodes[0].y);

            const zMax = 0.045;
            const nodeCount = kelp.nodes.length;
            for (let n = 1; n < nodeCount; n++) {
                const node = kelp.nodes[n];
                let nx = node.x;
                let ny = node.y;
                if (isForeground && parallaxEnabled) {
                    const frac = n / (nodeCount - 1);
                    const zH = frac * frac * zMax;
                    nx += (node.x - camCenterX) * zH;
                    ny += (node.y - camCenterY) * zH;
                }
                g.lineTo(nx, ny);
            }

            const leafCol = hexToNumber(kelp.leafColor, 0x15803d);
            g.lineStyle(0);
            g.beginFill(leafCol, 1.0);
            for (let n = 1; n < nodeCount; n++) {
                const node = kelp.nodes[n];
                if (node.isCanopy) continue;
                const prev = kelp.nodes[n - 1];
                let nx = node.x;
                let ny = node.y;
                let px = prev.x;
                let py = prev.y;
                if (isForeground && parallaxEnabled) {
                    const frac = n / (nodeCount - 1);
                    const zH = frac * frac * zMax;
                    nx += (node.x - camCenterX) * zH;
                    ny += (node.y - camCenterY) * zH;

                    const prevFrac = (n - 1) / (nodeCount - 1);
                    const prevZH = prevFrac * prevFrac * zMax;
                    px += (prev.x - camCenterX) * prevZH;
                    py += (prev.y - camCenterY) * prevZH;
                }
                const dx = nx - px;
                const dy = ny - py;
                const stemAng = Math.atan2(dy, dx);
                const leafAng = stemAng + (Math.PI / 2) * node.leafSide;
                const lx = nx + Math.cos(leafAng) * node.leafSize;
                const ly = ny + Math.sin(leafAng) * node.leafSize;

                g.moveTo(nx, ny);
                g.quadraticCurveTo(lx + dx * 0.4, ly + dy * 0.4, lx, ly);
                g.quadraticCurveTo(nx - dx * 0.2, ny - dy * 0.2, nx, ny);
            }
            g.endFill();

            if (kelp.variant === 2) {
                for (let n = 1; n < nodeCount; n++) {
                    const node = kelp.nodes[n];
                    if (!node.isCanopy) continue;
                    let nx = node.x;
                    let ny = node.y;
                    if (isForeground && parallaxEnabled) {
                        const zH = zMax;
                        nx += (node.x - camCenterX) * zH;
                        ny += (node.y - camCenterY) * zH;
                    }
                    g.beginFill(leafCol, 1.0);
                    g.drawCircle(nx, ny, 11);
                    g.endFill();
                    g.lineStyle(2.4, leafCol, 1.0);
                    for (let str = -1; str <= 1; str++) {
                        g.moveTo(nx, ny);
                        g.quadraticCurveTo(nx + str * 16, ny - 25, nx + str * 26, ny - 45);
                    }
                }
            }
        }

        _ensureFoliageContainersAndTextures() {
            if (typeof PIXI === 'undefined' || !PIXI.Container || !PIXI.Sprite) return false;
            if (!PixiUtils || typeof PixiUtils.getRenderer !== 'function' || !PixiUtils.getRenderer()) return false;
            if (!this.foliageGraphics || !this.foliageGraphics.parent) return false;

            if (!this.foliageBgContainer) {
                this.foliageBgContainer = new PIXI.Container();
                this.foliageGraphics.parent.addChild(this.foliageBgContainer);
            }
            if (this.foliageForegroundGraphics && this.foliageForegroundGraphics.parent && !this.foliageFgContainer) {
                this.foliageFgContainer = new PIXI.Container();
                this.foliageForegroundGraphics.parent.addChild(this.foliageFgContainer);
            }

            if (!this._foliageSharedTextures && typeof PixiUtils.bakeGraphicsTexture === 'function') {
                const gShadow = new PIXI.Graphics();
                gShadow.beginFill(0x020617, 1.0);
                gShadow.drawEllipse(20, 12, 18, 9);
                gShadow.endFill();

                const gStem = new PIXI.Graphics();
                gStem.beginFill(0xffffff, 1.0);
                gStem.drawRoundedRect(0, -3, 32, 6, 3);
                gStem.endFill();

                const gLeaf = new PIXI.Graphics();
                gLeaf.beginFill(0xffffff, 1.0);
                gLeaf.moveTo(0, 0);
                gLeaf.quadraticCurveTo(14, -9, 28, 0);
                gLeaf.quadraticCurveTo(14, 9, 0, 0);
                gLeaf.endFill();

                const gBulb = new PIXI.Graphics();
                gBulb.beginFill(0xffffff, 1.0);
                gBulb.drawCircle(14, 14, 11);
                gBulb.endFill();
                gBulb.lineStyle(2.4, 0xffffff, 1.0);
                for (let s = -1; s <= 1; s++) {
                    gBulb.moveTo(14, 14);
                    gBulb.quadraticCurveTo(14 + s * 10, 4, 14 + s * 14, -4);
                }

                this._foliageSharedTextures = {
                    shadow: PixiUtils.bakeGraphicsTexture(gShadow, 40, 24, 0, 0),
                    stem: PixiUtils.bakeGraphicsTexture(gStem, 32, 8, 0, 4),
                    leaf: PixiUtils.bakeGraphicsTexture(gLeaf, 30, 20, 1, 10),
                    bulb: PixiUtils.bakeGraphicsTexture(gBulb, 32, 32, 2, 6)
                };
            }
            return Boolean(this._foliageSharedTextures);
        }

        _clearFoliageSpriteCache(cacheMap) {
            cacheMap.forEach(entry => {
                if (entry.container) {
                    if (entry.container.parent) entry.container.parent.removeChild(entry.container);
                    if (typeof entry.container.destroy === 'function') {
                        entry.container.destroy({ children: true, texture: Boolean(entry.ownsTexture), baseTexture: Boolean(entry.ownsTexture) });
                    }
                }
            });
            cacheMap.clear();
        }

        _getOrBakeGrassSprite(grass, isOverWhales) {
            let entry = this._grassSpriteCache.get(grass);
            if (entry) {
                const targetParent = (isOverWhales && this.foliageFgContainer) ? this.foliageFgContainer : this.foliageBgContainer;
                if (entry.container.parent !== targetParent && targetParent) {
                    targetParent.addChild(entry.container);
                }
                return entry;
            }

            const w = 220;
            const h = 150;
            const ox = 110;
            const oy = 128;
            const g = new PIXI.Graphics();
            g.beginFill(0x020617, 0.28);
            g.drawEllipse(0, 0, 10, 4);
            g.endFill();

            const b0 = grass.blades[0];
            const col = b0 ? hexToNumber(b0.color, 0x166534) : 0x166534;
            g.lineStyle(3.2, col, 1.0);
            for (let b = 0; b < grass.blades.length; b++) {
                const blade = grass.blades[b];
                const ang = blade.baseAngle !== undefined ? blade.baseAngle : (blade.currAngle || -Math.PI * 0.5);
                const tipX = Math.cos(ang) * blade.length;
                const tipY = Math.sin(ang) * blade.length;
                const ctrlX = tipX * 0.5 + Math.sin(ang) * 5;
                const ctrlY = tipY * 0.5;
                g.moveTo(0, 0);
                g.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
            }

            const tex = PixiUtils.bakeGraphicsTexture(g, w, h, ox, oy);
            const sp = new PIXI.Sprite(tex);
            sp.anchor.set(ox / w, oy / h);
            sp.position.set(grass.x, grass.y);

            const targetParent = (isOverWhales && this.foliageFgContainer) ? this.foliageFgContainer : this.foliageBgContainer;
            if (targetParent) targetParent.addChild(sp);

            entry = { container: sp, ownsTexture: true };
            this._grassSpriteCache.set(grass, entry);
            return entry;
        }

        _getOrCreateKelpEntry(kelp, isOverWhales) {
            let entry = this._kelpSpriteCache.get(kelp);
            const tex = this._foliageSharedTextures;
            const targetParent = (isOverWhales && this.foliageFgContainer) ? this.foliageFgContainer : this.foliageBgContainer;
            if (entry) {
                if (entry.container.parent !== targetParent && targetParent) {
                    targetParent.addChild(entry.container);
                }
                return entry;
            }

            const container = new PIXI.Container();
            const stemCol = hexToNumber(kelp.stemColor, 0x14532d);
            const leafCol = hexToNumber(kelp.leafColor, 0x15803d);

            const baseShadow = new PIXI.Sprite(tex.shadow);
            baseShadow.anchor.set(0.5, 0.5);
            baseShadow.alpha = 0.40;
            baseShadow.scale.set(14 / 18, 6 / 9);
            baseShadow.position.set(kelp.x + 2, kelp.y + 2);
            container.addChild(baseShadow);

            let canopyShadow = null;
            if (isOverWhales) {
                canopyShadow = new PIXI.Sprite(tex.shadow);
                canopyShadow.anchor.set(0.5, 0.5);
                canopyShadow.alpha = 0.20;
                if (this.foliageBgContainer) this.foliageBgContainer.addChild(canopyShadow);
            }

            const nodeCount = kelp.nodes.length;
            const stems = [];
            const leaves = [];
            const bulbs = [];
            for (let n = 1; n < nodeCount; n++) {
                const stemSp = new PIXI.Sprite(tex.stem);
                stemSp.anchor.set(0, 0.5);
                stemSp.tint = stemCol;
                container.addChild(stemSp);
                stems.push(stemSp);

                const node = kelp.nodes[n];
                if (!node.isCanopy) {
                    const leafSp = new PIXI.Sprite(tex.leaf);
                    leafSp.anchor.set(0.03, 0.5);
                    leafSp.tint = leafCol;
                    container.addChild(leafSp);
                    leaves.push({ sprite: leafSp, nodeIdx: n });
                } else if (kelp.variant === 2) {
                    const bulbSp = new PIXI.Sprite(tex.bulb);
                    bulbSp.anchor.set(0.5, 0.65);
                    bulbSp.tint = leafCol;
                    container.addChild(bulbSp);
                    bulbs.push({ sprite: bulbSp, nodeIdx: n });
                }
            }

            if (targetParent) targetParent.addChild(container);
            entry = { container, baseShadow, canopyShadow, stems, leaves, bulbs, ownsTexture: false };
            this._kelpSpriteCache.set(kelp, entry);
            return entry;
        }

        updateFoliage(camera, width, height) {
            if (!this.foliageGraphics) return;
            const pad = 140;
            const viewL = (camera ? camera.x : 0) - pad;
            const viewR = (camera ? camera.x : 0) + width + pad;
            const viewT = (camera ? camera.y : 0) - pad;
            const viewB = (camera ? camera.y : 0) + height + pad;

            const camCenterX = camera ? (camera.x + width * 0.5) : (width * 0.5);
            const camCenterY = camera ? (camera.y + height * 0.5) : (height * 0.5);
            const parallaxEnabled = (typeof prop3DParallaxEnabled === 'undefined' || prop3DParallaxEnabled);

            const useSpriteBatch = this._ensureFoliageContainersAndTextures();

            if (useSpriteBatch) {
                this.foliageGraphics.clear();
                this.foliageGraphics.visible = false;
                if (this.foliageForegroundGraphics) {
                    this.foliageForegroundGraphics.clear();
                    this.foliageForegroundGraphics.visible = false;
                }

                const curGrassRef = (typeof envGrass !== 'undefined') ? envGrass : null;
                if (curGrassRef !== this._lastGrassArrayRef) {
                    this._clearFoliageSpriteCache(this._grassSpriteCache);
                    this._lastGrassArrayRef = curGrassRef;
                }
                const curKelpRef = (typeof envKelp !== 'undefined') ? envKelp : null;
                if (curKelpRef !== this._lastKelpArrayRef) {
                    this._kelpSpriteCache.forEach(e => {
                        if (e.canopyShadow && e.canopyShadow.parent) e.canopyShadow.parent.removeChild(e.canopyShadow);
                    });
                    this._clearFoliageSpriteCache(this._kelpSpriteCache);
                    this._lastKelpArrayRef = curKelpRef;
                }

                const enabled = (typeof foliageEnabled === 'undefined' || foliageEnabled);
                this.foliageBgContainer.visible = enabled;
                if (this.foliageFgContainer) this.foliageFgContainer.visible = enabled;
                if (!enabled) return;

                const foliageRatio = (typeof foliageOverWhalesRatio !== 'undefined') ? foliageOverWhalesRatio : 0.35;

                // Sea Grass Sprite Transforms
                const showGrass = (typeof foliageGrassEnabled === 'undefined' || foliageGrassEnabled) && curGrassRef;
                if (showGrass) {
                    for (let i = 0; i < curGrassRef.length; i++) {
                        const grass = curGrassRef[i];
                        if (grass.x < viewL || grass.x > viewR || grass.y < viewT || grass.y > viewB) {
                            const cached = this._grassSpriteCache.get(grass);
                            if (cached) cached.container.visible = false;
                            continue;
                        }
                        const isOverWhales = Boolean(this.foliageFgContainer && foliageRatio > 0.001 && (((i * 17 + 11) % 100) / 100 < foliageRatio));
                        const entry = this._getOrBakeGrassSprite(grass, isOverWhales);
                        entry.container.visible = true;
                        const b0 = grass.blades[0];
                        if (b0) {
                            const swayDelta = (b0.currAngle - (b0.baseAngle !== undefined ? b0.baseAngle : -Math.PI * 0.5)) - (b0.dispX || 0) * 0.018;
                            entry.container.skew.x = swayDelta;
                        }
                    }
                } else {
                    this._grassSpriteCache.forEach(e => { e.container.visible = false; });
                }

                // Sea Kelp Sprite Transforms
                const showKelp = (typeof foliageKelpEnabled === 'undefined' || foliageKelpEnabled) && curKelpRef;
                const showDynShad = (typeof dynamicShadowsEnabled === 'undefined' || dynamicShadowsEnabled);
                if (showKelp) {
                    const zMax = 0.045;
                    for (let i = 0; i < curKelpRef.length; i++) {
                        const kelp = curKelpRef[i];
                        const baseNode = kelp.nodes[0];
                        if (baseNode.x < viewL || baseNode.x > viewR || baseNode.y - 320 > viewB || baseNode.y + 80 < viewT) {
                            const cached = this._kelpSpriteCache.get(kelp);
                            if (cached) {
                                cached.container.visible = false;
                                if (cached.canopyShadow) cached.canopyShadow.visible = false;
                            }
                            continue;
                        }
                        const isOverWhales = Boolean(this.foliageFgContainer && foliageRatio > 0.001 && (((i * 31 + 13) % 100) / 100 < foliageRatio));
                        const entry = this._getOrCreateKelpEntry(kelp, isOverWhales);
                        entry.container.visible = true;

                        const nodeCount = kelp.nodes.length;
                        for (let n = 1; n < nodeCount; n++) {
                            const node = kelp.nodes[n];
                            const prev = kelp.nodes[n - 1];
                            let nx = node.x, ny = node.y, px = prev.x, py = prev.y;
                            if (isOverWhales && parallaxEnabled) {
                                const frac = n / (nodeCount - 1);
                                const zH = frac * frac * zMax;
                                nx += (node.x - camCenterX) * zH;
                                ny += (node.y - camCenterY) * zH;
                                const prevFrac = (n - 1) / (nodeCount - 1);
                                const prevZH = prevFrac * prevFrac * zMax;
                                px += (prev.x - camCenterX) * prevZH;
                                py += (prev.y - camCenterY) * prevZH;
                            }
                            const dx = nx - px;
                            const dy = ny - py;
                            const segLen = Math.sqrt(dx * dx + dy * dy);
                            const ang = Math.atan2(dy, dx);
                            const stemSp = entry.stems[n - 1];
                            if (stemSp) {
                                stemSp.position.set(px, py);
                                stemSp.rotation = ang;
                                stemSp.scale.set(segLen / 32, 0.8);
                            }
                        }

                        for (let l = 0; l < entry.leaves.length; l++) {
                            const item = entry.leaves[l];
                            const n = item.nodeIdx;
                            const node = kelp.nodes[n];
                            const prev = kelp.nodes[n - 1];
                            let nx = node.x, ny = node.y, px = prev.x, py = prev.y;
                            if (isOverWhales && parallaxEnabled) {
                                const frac = n / (nodeCount - 1);
                                const zH = frac * frac * zMax;
                                nx += (node.x - camCenterX) * zH;
                                ny += (node.y - camCenterY) * zH;
                                const prevFrac = (n - 1) / (nodeCount - 1);
                                const prevZH = prevFrac * prevFrac * zMax;
                                px += (prev.x - camCenterX) * prevZH;
                                py += (prev.y - camCenterY) * prevZH;
                            }
                            const ang = Math.atan2(ny - py, nx - px) + (Math.PI * 0.5) * node.leafSide;
                            item.sprite.position.set(nx, ny);
                            item.sprite.rotation = ang;
                            const sc = (node.leafSize || 16) / 26;
                            item.sprite.scale.set(sc, sc);
                        }

                        for (let b = 0; b < entry.bulbs.length; b++) {
                            const item = entry.bulbs[b];
                            const node = kelp.nodes[item.nodeIdx];
                            let nx = node.x, ny = node.y;
                            if (isOverWhales && parallaxEnabled) {
                                nx += (node.x - camCenterX) * zMax;
                                ny += (node.y - camCenterY) * zMax;
                            }
                            item.sprite.position.set(nx, ny);
                        }

                        if (entry.canopyShadow) {
                            const topNode = kelp.nodes[nodeCount - 1];
                            if (showDynShad && topNode) {
                                entry.canopyShadow.visible = true;
                                entry.canopyShadow.position.set(topNode.x + 14, topNode.y + 22);
                            } else {
                                entry.canopyShadow.visible = false;
                            }
                        }
                    }
                } else {
                    this._kelpSpriteCache.forEach(e => {
                        e.container.visible = false;
                        if (e.canopyShadow) e.canopyShadow.visible = false;
                    });
                }
                return;
            }

            this.foliageGraphics.clear();
            if (this.foliageForegroundGraphics) {
                this.foliageForegroundGraphics.clear();
            }

            if (typeof foliageEnabled === 'undefined' || !foliageEnabled) {
                this.foliageGraphics.visible = false;
                if (this.foliageForegroundGraphics) {
                    this.foliageForegroundGraphics.visible = false;
                }
                return;
            }

            this.foliageGraphics.visible = true;
            if (this.foliageForegroundGraphics) {
                this.foliageForegroundGraphics.visible = true;
            }

            if (foliageEnabled) {
                const foliageRatio = (typeof foliageOverWhalesRatio !== 'undefined') ? foliageOverWhalesRatio : 0.35;

                // Sea Grass
                if (typeof foliageGrassEnabled !== 'undefined' && foliageGrassEnabled && typeof envGrass !== 'undefined' && envGrass) {
                    for (let i = 0; i < envGrass.length; i++) {
                        const grass = envGrass[i];
                        if (grass.x < viewL || grass.x > viewR || grass.y < viewT || grass.y > viewB) continue;

                        const isOverWhales = Boolean(this.foliageForegroundGraphics && foliageRatio > 0.001 && (((i * 17 + 11) % 100) / 100 < foliageRatio));
                        const targetG = isOverWhales ? this.foliageForegroundGraphics : this.foliageGraphics;
                        this._drawSingleGrass(targetG, grass);
                    }
                }

                // Sea Kelp
                if (typeof foliageKelpEnabled !== 'undefined' && foliageKelpEnabled && typeof envKelp !== 'undefined' && envKelp) {
                    for (let i = 0; i < envKelp.length; i++) {
                        const kelp = envKelp[i];
                        const baseNode = kelp.nodes[0];
                        if (baseNode.x < viewL || baseNode.x > viewR || baseNode.y - 320 > viewB || baseNode.y + 80 < viewT) continue;

                        const isOverWhales = Boolean(this.foliageForegroundGraphics && foliageRatio > 0.001 && (((i * 31 + 13) % 100) / 100 < foliageRatio));
                        const targetG = isOverWhales ? this.foliageForegroundGraphics : this.foliageGraphics;
                        this._drawSingleKelp(targetG, kelp, isOverWhales, camCenterX, camCenterY, parallaxEnabled, this.foliageGraphics);
                    }
                }
            }
        }

        destroy() {
            this._clearFoliageSpriteCache(this._grassSpriteCache);
            this._clearFoliageSpriteCache(this._kelpSpriteCache);
            if (this._foliageSharedTextures) {
                Object.values(this._foliageSharedTextures).forEach(t => { if (t && typeof t.destroy === 'function') t.destroy(true); });
                this._foliageSharedTextures = null;
            }
            for (const sprite of this.activeObsSprites.values()) {
                sprite.destroy({ children: true, texture: true, baseTexture: true });
            }
            this.activeObsSprites.clear();

            for (const shadowSprite of this.activeObsShadowSprites.values()) {
                shadowSprite.destroy({ children: true, texture: false, baseTexture: false });
            }
            this.activeObsShadowSprites.clear();

            for (let i = 0; i < this.decorChunkSprites.length; i++) {
                this.decorChunkSprites[i].destroy({ children: true, texture: true, baseTexture: true });
            }
            this.decorChunkSprites = [];

            if (this.radialExtrusion && typeof this.radialExtrusion.destroy === 'function') {
                this.radialExtrusion.destroy();
            }
            this.radialExtrusion = null;

            if (this.propLightingFilter && typeof this.propLightingFilter.destroy === 'function') {
                this.propLightingFilter.destroy();
            }
            this.propLightingFilter = null;
        }
    }

    return PixiPropManager;
}));
