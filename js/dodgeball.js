// Dodgeball PixiJS WebGL Integration, Aim Reticle & Global Exports
var _DB_AFTERIMAGE_DISTS = [18, 38, 60, 86];
var _DB_AFTERIMAGE_SCALES = [0.95, 0.88, 0.80, 0.71];
var _DB_AFTERIMAGE_ALPHAS = [0.36, 0.24, 0.14, 0.07];
var _DB_HELD_TRAIL_MAX_LIFE = 0.187;
var _DB_HELD_TRAIL_SLOTS = 16;
var _dbViewX = 0;
var _dbViewY = 0;
var _dbViewScale = 1.0;
var _dbHasViewTransform = false;
var _dbDepthVisualsScratch = { floorDepth: 0, depthRatio: 0, groundProgress: 0, darken: 1, darkenTint: 0xffffff, blurAmount: 0, warpStrength: 0 };

function setDodgeballViewTransform(wcX, wcY, wcScale = 1.0) {
    _dbViewX = (typeof wcX === 'number' && Number.isFinite(wcX)) ? wcX : 0;
    _dbViewY = (typeof wcY === 'number' && Number.isFinite(wcY)) ? wcY : 0;
    _dbViewScale = (typeof wcScale === 'number' && Number.isFinite(wcScale) && wcScale > 0) ? wcScale : 1.0;
    _dbHasViewTransform = true;
}

function _readDodgeballFloorDepthVisuals(b) {
    const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
    const fd = (b && typeof b.getFloorDepth === 'function')
        ? b.getFloorDepth()
        : ((b && typeof b.floorDepth === 'number') ? b.floorDepth : groundDepth);
    if (typeof computeFloorDepthVisuals === 'function') {
        return computeFloorDepthVisuals(fd, _dbDepthVisualsScratch);
    }
    const clamped = Math.max(0, Math.min(groundDepth, fd));
    const t = clamped * 0.01;
    const darken = 1.0 - 0.18 * t;
    const c = Math.max(0, Math.min(255, Math.round(255 * darken)));
    _dbDepthVisualsScratch.floorDepth = clamped;
    _dbDepthVisualsScratch.depthRatio = t;
    _dbDepthVisualsScratch.groundProgress = clamped / groundDepth;
    _dbDepthVisualsScratch.darken = darken;
    _dbDepthVisualsScratch.darkenTint = (c << 16) | (c << 8) | c;
    _dbDepthVisualsScratch.blurAmount = t * 0.42;
    _dbDepthVisualsScratch.warpStrength = t * 0.65;
    return _dbDepthVisualsScratch;
}

function _darkenDbColor(hex, factor) {
    if (typeof darkenHexColor === 'function') return darkenHexColor(hex, factor);
    const f = Math.max(0, Math.min(1, factor));
    const r = Math.min(255, Math.max(0, Math.round(((hex >> 16) & 255) * f)));
    const g = Math.min(255, Math.max(0, Math.round(((hex >> 8) & 255) * f)));
    const bl = Math.min(255, Math.max(0, Math.round((hex & 255) * f)));
    return (r << 16) | (g << 8) | bl;
}

// Lazy GPU-baked sprite textures for Dodgeballs & SpeedBall afterimages (eliminates per-frame CPU tessellation)
var _dbSpriteTextures = null;
function _ensureDodgeballSpriteTextures() {
    if (_dbSpriteTextures) return _dbSpriteTextures;
    if (typeof PIXI === 'undefined' || !PIXI.Graphics || typeof PixiUtils === 'undefined' || !PixiUtils.getRenderer()) {
        return null;
    }
    const baseR = 24;
    const pad = 8;
    const logicalSize = (baseR + pad) * 2; // 64
    const aaScale = 4; // 256x256 supersampled WebGL RenderTexture
    const texOpts = (PIXI.SCALE_MODES && PIXI.SCALE_MODES.LINEAR !== undefined) ? { scaleMode: PIXI.SCALE_MODES.LINEAR } : null;
    const center = logicalSize * 0.5;
    const seams = (typeof DODGEBALL_SEAMS !== 'undefined') ? DODGEBALL_SEAMS : [];

    const bakeBallVariant = (fillHex, seamHex) => {
        const g = new PIXI.Graphics();
        g.lineStyle(0);
        g.beginFill(fillHex, 1.0);
        g.drawCircle(0, 0, baseR);
        g.endFill();
        const capRound = (PIXI.LINE_CAP && PIXI.LINE_CAP.ROUND) ? PIXI.LINE_CAP.ROUND : undefined;
        g.lineStyle({ width: 1.9, color: seamHex, alpha: 0.90, cap: capRound });
        for (let sIdx = 0; sIdx < seams.length; sIdx++) {
            const s = seams[sIdx];
            g.moveTo(s[0] * baseR * 0.96, s[1] * baseR * 0.96);
            if (typeof g.quadraticCurveTo === 'function') {
                g.quadraticCurveTo(s[2] * baseR * 0.96, s[3] * baseR * 0.96, s[4] * baseR * 0.96, s[5] * baseR * 0.96);
            } else {
                g.lineTo(s[4] * baseR * 0.96, s[5] * baseR * 0.96);
            }
        }
        // Outer border drawn cleanly on top so seams never protrude past the rim
        g.lineStyle(2.4, 0x111827, 1.0);
        g.drawCircle(0, 0, baseR);
        return PixiUtils.bakeGraphicsTexture(g, logicalSize * aaScale, logicalSize * aaScale, center * aaScale, center * aaScale, aaScale, aaScale, texOpts);
    };

    const gGhost = new PIXI.Graphics();
    gGhost.lineStyle(1.4, 0x111827, 0.65);
    gGhost.beginFill(0xffffff, 1.0);
    gGhost.drawCircle(0, 0, baseR);
    gGhost.endFill();

    const gHl = new PIXI.Graphics();
    gHl.lineStyle(0);
    gHl.beginFill(0xffffff, 1.0);
    gHl.drawCircle(0, 0, baseR * 0.38);
    gHl.endFill();

    const gShad = new PIXI.Graphics();
    gShad.lineStyle(0);
    gShad.beginFill(0x0f172a, 1.0);
    if (typeof gShad.drawEllipse === 'function') {
        gShad.drawEllipse(0, 0, baseR, baseR);
    } else {
        gShad.drawCircle(0, 0, baseR);
    }
    gShad.endFill();

    _dbSpriteTextures = {
        baseR,
        aaScale,
        logicalSize,
        neutral: bakeBallVariant(0x9ca3af, 0x4b5563),
        team1: bakeBallVariant(0x2563eb, 0x1d4ed8),
        team2: bakeBallVariant(0xdc2626, 0x991b1b),
        ghost: PixiUtils.bakeGraphicsTexture(gGhost, logicalSize * aaScale, logicalSize * aaScale, center * aaScale, center * aaScale, aaScale, aaScale, texOpts),
        highlight: PixiUtils.bakeGraphicsTexture(gHl, 32 * aaScale, 32 * aaScale, 16 * aaScale, 16 * aaScale, aaScale, aaScale, texOpts),
        shadow: PixiUtils.bakeGraphicsTexture(gShad, logicalSize * aaScale, logicalSize * aaScale, center * aaScale, center * aaScale, aaScale, aaScale, texOpts)
    };
    return _dbSpriteTextures;
}

/**
 * PixiJS WebGL Shadow Rendering
 */
function renderPixiDodgeballShadows(graphics, camera, width, height) {
    if (!graphics || !dodgeballs || dodgeballs.length === 0) return;
    const pad = 90;
    const camX = camera ? camera.x : 0;
    const camY = camera ? camera.y : 0;
    const viewL = camX - pad;
    const viewR = camX + (width || 1920) + pad;
    const viewT = camY - pad;
    const viewB = camY + (height || 1080) + pad;

    const pool = graphics._projShadowPool;
    const texPack = pool ? _ensureDodgeballSpriteTextures() : null;
    if (pool && texPack && texPack.shadow && typeof PixiUtils !== 'undefined' && PixiUtils.acquirePooledSprite) {
        const invBaseR = 1.0 / (texPack.baseR * (texPack.aaScale || 1));
        for (let i = 0; i < dodgeballs.length; i++) {
            const b = dodgeballs[i];
            if (!b || b.isDead || b.x < viewL || b.x > viewR || b.y < viewT || b.y > viewB) continue;

            const elev = (typeof b.getShadowElevation === 'function') ? b.getShadowElevation() : b.getElevation();
            const depthVis = _readDodgeballFloorDepthVisuals(b);
            const r = b.radius;
            const shadOffX = 1.0 + 32.0 * elev;
            const shadOffY = 3.5 + 44.0 * elev;
            const radX = r * (1.02 + 0.38 * elev);
            const radY = r * (0.62 + 0.32 * elev);
            const dbWindupAlpha = (typeof b.windupAlpha === 'number' && Number.isFinite(b.windupAlpha)) ? Math.max(0, Math.min(1.0, b.windupAlpha)) : 1.0;
            const alpha = Math.max(0.12, Math.min(0.58, 0.46 * (1.0 - 0.45 * elev) * (1.0 + 0.08 * depthVis.groundProgress))) * dbWindupAlpha;

            if (b.isSpeedBall || b.speedBall) {
                const spd = Math.hypot(b.vx || 0, b.vy || 0);
                if (spd > 15) {
                    const dirX = b.vx / spd;
                    const dirY = b.vy / spd;
                    const blurMulti = Math.min(1.45, Math.max(0.45, (spd - 750) / 1050));
                    for (let g = 3; g >= 0; g--) {
                        const gScale = _DB_AFTERIMAGE_SCALES[g];
                        const spG = PixiUtils.acquirePooledSprite(pool, texPack.shadow);
                        if (spG) {
                            spG.position.set(b.x + shadOffX - dirX * _DB_AFTERIMAGE_DISTS[g] * blurMulti, b.y + shadOffY - dirY * _DB_AFTERIMAGE_DISTS[g] * blurMulti);
                            spG.scale.set(radX * gScale * invBaseR, radY * gScale * invBaseR);
                            spG.alpha = alpha * _DB_AFTERIMAGE_ALPHAS[g];
                        }
                    }
                }
            } else if (b.state === 'CARRIED' && b._heldTrailActive && b._heldTrailAge) {
                const head = b._heldTrailHead || 0;
                const ages = b._heldTrailAge;
                const xs = b._heldTrailX;
                const ys = b._heldTrailY;
                for (let k = _DB_HELD_TRAIL_SLOTS - 1; k >= 0; k--) {
                    const idx = (head - k + _DB_HELD_TRAIL_SLOTS) & 15;
                    const age = ages[idx];
                    if (age >= _DB_HELD_TRAIL_MAX_LIFE) continue;
                    const hx = xs[idx];
                    const hy = ys[idx];
                    if (Math.abs(hx - b.x) < 1.5 && Math.abs(hy - b.y) < 1.5) continue;
                    const life = 1.0 - age / _DB_HELD_TRAIL_MAX_LIFE;
                    const gScale = 0.56 + 0.42 * life;
                    const spG = PixiUtils.acquirePooledSprite(pool, texPack.shadow);
                    if (spG) {
                        spG.position.set(hx + shadOffX, hy + shadOffY);
                        spG.scale.set(radX * gScale * invBaseR, radY * gScale * invBaseR);
                        spG.alpha = alpha * 0.32 * life * life;
                    }
                }
            }

            const sp = PixiUtils.acquirePooledSprite(pool, texPack.shadow);
            if (sp) {
                sp.position.set(b.x + shadOffX, b.y + shadOffY);
                sp.scale.set(radX * invBaseR, radY * invBaseR);
                sp.alpha = alpha;
            }
        }
        return;
    }

    for (let i = 0; i < dodgeballs.length; i++) {
        const b = dodgeballs[i];
        if (!b || b.isDead || b.x < viewL || b.x > viewR || b.y < viewT || b.y > viewB) continue;

        const elev = (typeof b.getShadowElevation === 'function') ? b.getShadowElevation() : b.getElevation();
        const depthVis = _readDodgeballFloorDepthVisuals(b);
        const r = b.radius;
        const shadOffX = 1.0 + 32.0 * elev;
        const shadOffY = 3.5 + 44.0 * elev;
        const radX = r * (1.02 + 0.38 * elev);
        const radY = r * (0.62 + 0.32 * elev);
        const dbWindupAlpha = (typeof b.windupAlpha === 'number' && Number.isFinite(b.windupAlpha)) ? Math.max(0, Math.min(1.0, b.windupAlpha)) : 1.0;
        const alpha = Math.max(0.12, Math.min(0.58, 0.46 * (1.0 - 0.45 * elev) * (1.0 + 0.08 * depthVis.groundProgress))) * dbWindupAlpha;

        // SpeedBall / Held World-Space Curved Shadow Afterimages (PixiJS WebGL)
        if (b.isSpeedBall || b.speedBall) {
            const spd = Math.hypot(b.vx || 0, b.vy || 0);
            if (spd > 15) {
                const dirX = b.vx / spd;
                const dirY = b.vy / spd;
                const blurMulti = Math.min(1.45, Math.max(0.45, (spd - 750) / 1050));
                graphics.lineStyle(0);
                for (let g = 3; g >= 0; g--) {
                    const gx = b.x + shadOffX - dirX * _DB_AFTERIMAGE_DISTS[g] * blurMulti;
                    const gy = b.y + shadOffY - dirY * _DB_AFTERIMAGE_DISTS[g] * blurMulti;
                    const gScale = _DB_AFTERIMAGE_SCALES[g];
                    const ga = alpha * _DB_AFTERIMAGE_ALPHAS[g];
                    graphics.beginFill(0x0f172a, ga);
                    if (typeof graphics.drawEllipse === 'function') {
                        graphics.drawEllipse(gx, gy, radX * gScale, radY * gScale);
                    } else {
                        graphics.drawCircle(gx, gy, radX * gScale * 0.85);
                    }
                    graphics.endFill();
                }
            }
        } else if (b.state === 'CARRIED' && b._heldTrailActive && b._heldTrailAge) {
            const head = b._heldTrailHead || 0;
            const ages = b._heldTrailAge;
            const xs = b._heldTrailX;
            const ys = b._heldTrailY;
            graphics.lineStyle(0);
            for (let k = _DB_HELD_TRAIL_SLOTS - 1; k >= 0; k--) {
                const idx = (head - k + _DB_HELD_TRAIL_SLOTS) & 15;
                const age = ages[idx];
                if (age >= _DB_HELD_TRAIL_MAX_LIFE) continue;
                const hx = xs[idx];
                const hy = ys[idx];
                if (Math.abs(hx - b.x) < 1.5 && Math.abs(hy - b.y) < 1.5) continue;
                const life = 1.0 - age / _DB_HELD_TRAIL_MAX_LIFE;
                const gScale = 0.56 + 0.42 * life;
                const ga = alpha * 0.32 * life * life;
                graphics.beginFill(0x0f172a, ga);
                if (typeof graphics.drawEllipse === 'function') {
                    graphics.drawEllipse(hx + shadOffX, hy + shadOffY, radX * gScale, radY * gScale);
                } else {
                    graphics.drawCircle(hx + shadOffX, hy + shadOffY, radX * gScale * 0.85);
                }
                graphics.endFill();
            }
        }

        graphics.lineStyle(0);
        graphics.beginFill(0x0f172a, alpha);
        if (typeof graphics.drawEllipse === 'function') {
            graphics.drawEllipse(b.x + shadOffX, b.y + shadOffY, radX, radY);
        } else {
            graphics.drawCircle(b.x + shadOffX, b.y + shadOffY, radX * 0.85);
        }
        graphics.endFill();
    }
}

/**
 * PixiJS WebGL Rendering for Dodgeballs
 */
function renderPixiDodgeballs(graphics, camera, width, height) {
    if (!graphics || !dodgeballs || dodgeballs.length === 0) return;
    const pad = 90;
    const camX = camera ? camera.x : 0;
    const camY = camera ? camera.y : 0;
    const viewL = camX - pad;
    const viewR = camX + (width || 1920) + pad;
    const viewT = camY - pad;
    const viewB = camY + (height || 1080) + pad;

    const pool = graphics._projSpritePool;
    const texPack = pool ? _ensureDodgeballSpriteTextures() : null;
    const viewW = width || 1920;
    const viewH = height || 1080;
    const nowSec = (typeof performance !== 'undefined' && performance.now ? performance.now() * 0.001 : Date.now() * 0.001);
    const warpStrengthCfg = (typeof waterWarpStrength !== 'undefined') ? waterWarpStrength : 0.50;
    const warpSpeedCfg = (typeof waterWarpSpeed !== 'undefined') ? waterWarpSpeed : 1.0;
    const warpFreqCfg = (typeof waterWarpFrequency !== 'undefined') ? waterWarpFrequency : 1.0;
    const viewScale = _dbHasViewTransform ? _dbViewScale : 1.0;
    const viewX = _dbHasViewTransform ? _dbViewX : -camX;
    const viewY = _dbHasViewTransform ? _dbViewY : -camY;
    const DepthFilterCls = (typeof FloorDepthFilter === 'function')
        ? FloorDepthFilter
        : ((typeof globalThis !== 'undefined' && typeof globalThis.FloorDepthFilter === 'function') ? globalThis.FloorDepthFilter : null);
    if (pool && texPack && texPack.neutral && typeof PixiUtils !== 'undefined' && PixiUtils.acquirePooledSprite) {
        const invBaseR = 1.0 / (texPack.baseR * (texPack.aaScale || 1));
        for (let i = 0; i < dodgeballs.length; i++) {
            const b = dodgeballs[i];
            if (!b || b.isDead || b.x < viewL || b.x > viewR || b.y < viewT || b.y > viewB) continue;

            const elev = (b.state === 'CARRIED' && typeof b.getShadowElevation === 'function') ? b.getShadowElevation() : b.getElevation();
            const depthVis = _readDodgeballFloorDepthVisuals(b);
            const renderScale = 1.0 + 0.18 * elev;
            const r = b.radius * renderScale;
            const rx = b.x - 4.0 * elev;
            const ry = b.y - 8.0 * elev;
            const scaleFactor = r * invBaseR;
            const dbWindupAlpha = (typeof b.windupAlpha === 'number' && Number.isFinite(b.windupAlpha)) ? Math.max(0, Math.min(1.0, b.windupAlpha)) : 1.0;

            let fillHex = 0x9ca3af;
            let ballTex = texPack.neutral;
            if (b.team === 1) {
                fillHex = 0x2563eb;
                ballTex = texPack.team1;
            } else if (b.team === 2) {
                fillHex = 0xdc2626;
                ballTex = texPack.team2;
            }

            if (b.isSpeedBall || b.speedBall) {
                const spd = Math.hypot(b.vx || 0, b.vy || 0);
                if (spd > 15) {
                    const dirX = b.vx / spd;
                    const dirY = b.vy / spd;
                    const blurMulti = Math.min(1.45, Math.max(0.45, (spd - 750) / 1050));
                    for (let g = 3; g >= 0; g--) {
                        const gScale = _DB_AFTERIMAGE_SCALES[g];
                        const spG = PixiUtils.acquirePooledSprite(pool, texPack.ghost);
                        if (spG) {
                            spG.position.set(rx - dirX * _DB_AFTERIMAGE_DISTS[g] * blurMulti, ry - dirY * _DB_AFTERIMAGE_DISTS[g] * blurMulti);
                            spG.scale.set(scaleFactor * gScale, scaleFactor * gScale);
                            spG.tint = fillHex;
                            spG.alpha = _DB_AFTERIMAGE_ALPHAS[g] * dbWindupAlpha;
                        }
                    }
                }
            } else if (b.state === 'CARRIED' && b._heldTrailActive && b._heldTrailAge) {
                const head = b._heldTrailHead || 0;
                const ages = b._heldTrailAge;
                const xs = b._heldTrailX;
                const ys = b._heldTrailY;
                const offX = -4.0 * elev;
                const offY = -8.0 * elev;
                for (let k = _DB_HELD_TRAIL_SLOTS - 1; k >= 0; k--) {
                    const idx = (head - k + _DB_HELD_TRAIL_SLOTS) & 15;
                    const age = ages[idx];
                    if (age >= _DB_HELD_TRAIL_MAX_LIFE) continue;
                    const hx = xs[idx];
                    const hy = ys[idx];
                    if (Math.abs(hx - b.x) < 1.5 && Math.abs(hy - b.y) < 1.5) continue;
                    const life = 1.0 - age / _DB_HELD_TRAIL_MAX_LIFE;
                    const gScale = 0.56 + 0.42 * life;
                    const spG = PixiUtils.acquirePooledSprite(pool, texPack.ghost);
                    if (spG) {
                        spG.position.set(hx + offX, hy + offY);
                        spG.scale.set(scaleFactor * gScale, scaleFactor * gScale);
                        spG.tint = fillHex;
                        spG.alpha = 0.36 * life * life * dbWindupAlpha;
                    }
                }
            }

            const spBall = PixiUtils.acquirePooledSprite(pool, ballTex);
            if (spBall) {
                spBall.position.set(rx, ry);
                spBall.rotation = b.rotation || 0;
                spBall.scale.set(scaleFactor, scaleFactor);
                spBall.alpha = dbWindupAlpha;
                if (depthVis.depthRatio > 0.005) {
                    const depthBucket = (DepthFilterCls && typeof DepthFilterCls.getSharedBucket === 'function')
                        ? DepthFilterCls.getSharedBucket(depthVis.floorDepth, nowSec, warpStrengthCfg, warpSpeedCfg, warpFreqCfg, viewW, viewH)
                        : null;
                    if (depthBucket && depthBucket.filterArray && typeof PIXI !== 'undefined' && PIXI.Rectangle) {
                        const padFbo = r + 20;
                        const sx = Math.max(0, Math.floor(((rx - padFbo) * viewScale + viewX)));
                        const sy = Math.max(0, Math.floor(((ry - padFbo) * viewScale + viewY)));
                        const sr = Math.min(viewW, Math.ceil(((rx + padFbo) * viewScale + viewX)));
                        const sb = Math.min(viewH, Math.ceil(((ry + padFbo) * viewScale + viewY)));
                        const sw = Math.max(16, sr - sx);
                        const sh = Math.max(16, sb - sy);
                        if (!b._depthFilterRect) b._depthFilterRect = new PIXI.Rectangle(sx, sy, sw, sh);
                        else {
                            b._depthFilterRect.x = sx;
                            b._depthFilterRect.y = sy;
                            b._depthFilterRect.width = sw;
                            b._depthFilterRect.height = sh;
                        }
                        spBall.filterArea = b._depthFilterRect;
                        spBall.filters = depthBucket.filterArray;
                        spBall.tint = 0xffffff; // Darkening handled by FloorDepthFilter shader
                    } else {
                        spBall.tint = depthVis.darkenTint;
                    }
                }
            }

            const spHl = PixiUtils.acquirePooledSprite(pool, texPack.highlight);
            if (spHl) {
                spHl.position.set(rx - r * 0.30, ry - r * 0.30);
                spHl.scale.set(scaleFactor, scaleFactor);
                spHl.alpha = (0.28 + 0.12 * elev) * (1.0 - 0.65 * depthVis.depthRatio) * dbWindupAlpha;
                if (depthVis.depthRatio > 0.005) {
                    spHl.tint = depthVis.darkenTint;
                }
            }
        }
        return;
    }

    for (let i = 0; i < dodgeballs.length; i++) {
        const b = dodgeballs[i];
        if (!b || b.isDead || b.x < viewL || b.x > viewR || b.y < viewT || b.y > viewB) continue;

        const elev = (b.state === 'CARRIED' && typeof b.getShadowElevation === 'function') ? b.getShadowElevation() : b.getElevation();
        const depthVis = _readDodgeballFloorDepthVisuals(b);
        const renderScale = 1.0 + 0.18 * elev;
        const r = b.radius * renderScale;
        const rx = b.x - 4.0 * elev;
        const ry = b.y - 8.0 * elev;
        const dbWindupAlpha = (typeof b.windupAlpha === 'number' && Number.isFinite(b.windupAlpha)) ? Math.max(0, Math.min(1.0, b.windupAlpha)) : 1.0;

        let fillHex = 0x9ca3af;
        let seamHex = 0x4b5563;
        if (b.team === 1) {
            fillHex = 0x2563eb;
            seamHex = 0x1d4ed8;
        } else if (b.team === 2) {
            fillHex = 0xdc2626;
            seamHex = 0x991b1b;
        }
        if (depthVis.depthRatio > 0.005) {
            fillHex = _darkenDbColor(fillHex, depthVis.darken);
            seamHex = _darkenDbColor(seamHex, depthVis.darken);
        }

        // 0. SpeedBall / Held World-Space Curved Afterimages (PixiJS WebGL)
        if (b.isSpeedBall || b.speedBall) {
            const spd = Math.hypot(b.vx || 0, b.vy || 0);
            if (spd > 15) {
                const dirX = b.vx / spd;
                const dirY = b.vy / spd;
                const blurMulti = Math.min(1.45, Math.max(0.45, (spd - 750) / 1050));
                for (let g = 3; g >= 0; g--) {
                    const gx = rx - dirX * _DB_AFTERIMAGE_DISTS[g] * blurMulti;
                    const gy = ry - dirY * _DB_AFTERIMAGE_DISTS[g] * blurMulti;
                    const gScale = _DB_AFTERIMAGE_SCALES[g];
                    const gr = r * gScale;
                    const ga = _DB_AFTERIMAGE_ALPHAS[g] * dbWindupAlpha;

                    graphics.lineStyle(1.4 * renderScale * gScale, 0x111827, ga * 0.65);
                    graphics.beginFill(fillHex, ga);
                    graphics.drawCircle(gx, gy, gr);
                    graphics.endFill();
                }
            }
        } else if (b.state === 'CARRIED' && b._heldTrailActive && b._heldTrailAge) {
            const head = b._heldTrailHead || 0;
            const ages = b._heldTrailAge;
            const xs = b._heldTrailX;
            const ys = b._heldTrailY;
            const offX = -4.0 * elev;
            const offY = -8.0 * elev;
            for (let k = _DB_HELD_TRAIL_SLOTS - 1; k >= 0; k--) {
                const idx = (head - k + _DB_HELD_TRAIL_SLOTS) & 15;
                const age = ages[idx];
                if (age >= _DB_HELD_TRAIL_MAX_LIFE) continue;
                const hx = xs[idx];
                const hy = ys[idx];
                if (Math.abs(hx - b.x) < 1.5 && Math.abs(hy - b.y) < 1.5) continue;
                const life = 1.0 - age / _DB_HELD_TRAIL_MAX_LIFE;
                const gScale = 0.56 + 0.42 * life;
                const gr = r * gScale;
                const ga = 0.36 * life * life * dbWindupAlpha;

                graphics.lineStyle(1.4 * renderScale * gScale, 0x111827, ga * 0.65);
                graphics.beginFill(fillHex, ga);
                graphics.drawCircle(hx + offX, hy + offY, gr);
                graphics.endFill();
            }
        }

        // 1. Base sphere
        graphics.lineStyle(2.4 * renderScale, 0x111827, dbWindupAlpha);
        graphics.beginFill(fillHex, dbWindupAlpha);
        graphics.drawCircle(rx, ry, r);
        graphics.endFill();

        // 2. Soft Highlight (attenuated proportionally as floorDepth increases)
        graphics.lineStyle(0);
        graphics.beginFill(0xffffff, (0.28 + 0.12 * elev) * (1.0 - 0.65 * depthVis.depthRatio) * dbWindupAlpha);
        graphics.drawCircle(rx - r * 0.30, ry - r * 0.30, r * 0.38);
        graphics.endFill();

        // 3. Rotated Curved Playground Dodgeball Seams (per user sketch media_1794082630053_81171b4e.png)
        graphics.lineStyle(1.9 * renderScale, seamHex, 0.90 * dbWindupAlpha);
        const cosRot = Math.cos(b.rotation);
        const sinRot = Math.sin(b.rotation);

        for (let sIdx = 0; sIdx < DODGEBALL_SEAMS.length; sIdx++) {
            const s = DODGEBALL_SEAMS[sIdx];
            const x1 = rx + (s[0] * cosRot - s[1] * sinRot) * r;
            const y1 = ry + (s[0] * sinRot + s[1] * cosRot) * r;
            const cx = rx + (s[2] * cosRot - s[3] * sinRot) * r;
            const cy = ry + (s[2] * sinRot + s[3] * cosRot) * r;
            const x2 = rx + (s[4] * cosRot - s[5] * sinRot) * r;
            const y2 = ry + (s[4] * sinRot + s[5] * cosRot) * r;

            graphics.moveTo(x1, y1);
            if (typeof graphics.quadraticCurveTo === 'function') {
                graphics.quadraticCurveTo(cx, cy, x2, y2);
            } else {
                graphics.lineTo(x2, y2);
            }
        }
    }
}

// --- Dodgeball Rotating Cursor Reticle & Deflecting Dashed Trajectory System ---
// Zero-allocation scratch buffers for multi-bounce trajectory raycasting and PixiJS WebGL rendering.
var _DB_MAX_BOUNCES = 4;
var _DB_MAX_PATH_PTS = _DB_MAX_BOUNCES + 2;
var _DB_MAX_DASHES = 128;
var _dbPathWorldX = new Float64Array(_DB_MAX_PATH_PTS);
var _dbPathWorldY = new Float64Array(_DB_MAX_PATH_PTS);
var _dbDashX1 = new Float32Array(_DB_MAX_DASHES);
var _dbDashY1 = new Float32Array(_DB_MAX_DASHES);
var _dbDashX2 = new Float32Array(_DB_MAX_DASHES);
var _dbDashY2 = new Float32Array(_DB_MAX_DASHES);
var _dbRayHitScratch = { dist: 0, nx: 0, ny: 0, bounceScale: 0.85, hitType: 'NONE', hitEntity: null };
