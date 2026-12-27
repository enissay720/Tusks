/**
 * js/pixi/pixi_whale_mesh_renderer.js
 * Native WebGL GPU-batched whale spine/part renderer and shared radial shield aura textures.
 * Eliminates Canvas 2D software rasterization and per-frame texSubImage2D bus transfers
 * for eligible standard organic whales while preserving smooth 60 FPS spine kinematics,
 * pectoral fin physics, borderless expression tracking, and 3D elevation curves.
 */
(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['./pixi_utils'], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./pixi_utils'));
    } else {
        root.PixiWhaleMeshRenderer = factory(root.PixiUtils);
    }
}(typeof self !== 'undefined' ? self : this, function (PixiUtils) {
    'use strict';

    const hexToNumber = (PixiUtils && PixiUtils.hexToNumber) ? PixiUtils.hexToNumber : function (hexStr, defaultHex = 0x38bdf8) {
        if (!hexStr) return defaultHex;
        if (typeof hexStr === 'number') return hexStr;
        if (typeof hexStr === 'string' && hexStr.charCodeAt(0) === 35 && hexStr.length === 7) {
            return parseInt(hexStr.substring(1), 16);
        }
        return defaultHex;
    };

    function _normalizeAngle(a) {
        if (typeof normalizeAngle === 'function') return normalizeAngle(a);
        while (a > Math.PI) a -= Math.PI * 2;
        while (a < -Math.PI) a += Math.PI * 2;
        return a;
    }

    const MAX_SPINE_NODES = 48;
    const MAX_VERTS = 1024;
    const MAX_INDICES = 4096;

    const WHALE_BODY_VERT = `
        attribute vec2 aVertexPosition;
        attribute vec2 aShadeUv;
        attribute vec2 aSpineCoord;
        attribute float aSpineT;
        uniform mat3 translationMatrix;
        uniform mat3 projectionMatrix;
        varying vec2 vShadeUv;
        varying vec2 vSpineCoord;
        varying float vSpineT;
        void main() {
            vShadeUv = aShadeUv;
            vSpineCoord = aSpineCoord;
            vSpineT = aSpineT;
            gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
        }
    `;

    const WHALE_BODY_FRAG = `
        precision mediump float;
        varying vec2 vShadeUv;
        varying vec2 vSpineCoord;
        varying float vSpineT;
        uniform vec3 uColor;
        uniform vec3 uDorsalColor;
        uniform vec3 uBellyColor;
        uniform vec3 uHighlightColor;
        uniform vec3 uHighlightAlphas;
        uniform vec3 uTailDarkenColor;
        uniform float uTailDarkenAlpha;
        uniform float uDorsalAlpha;
        uniform float uVentralAlpha;
        uniform float uAlpha;
        uniform vec3 uHighlightHalfWidths;
        void main() {
            float u = clamp(vShadeUv.x, 0.0, 1.0);
            float aa = clamp(vShadeUv.y, 0.0, 1.0);
            float sideBlend = smoothstep(0.495, 0.505, u);
            vec3 dorsalCol = mix(uColor, uDorsalColor, uDorsalAlpha);
            vec3 ventralCol = mix(uColor, uBellyColor, uVentralAlpha);
            vec3 col = mix(dorsalCol, ventralCol, sideBlend);
            if (uTailDarkenAlpha > 0.001) {
                float tailMix = pow(clamp(vSpineT, 0.0, 1.0), 1.4) * uTailDarkenAlpha;
                col = mix(col, uTailDarkenColor, tailMix);
            }
            float dPx = length(vSpineCoord);
            float h1 = uHighlightAlphas.x * (1.0 - smoothstep(max(0.0, uHighlightHalfWidths.x - 0.85), uHighlightHalfWidths.x + 0.45, dPx));
            float h2 = uHighlightAlphas.y * (1.0 - smoothstep(max(0.0, uHighlightHalfWidths.y - 0.70), uHighlightHalfWidths.y + 0.40, dPx));
            float h3 = uHighlightAlphas.z * (1.0 - smoothstep(max(0.0, uHighlightHalfWidths.z - 0.55), uHighlightHalfWidths.z + 0.35, dPx));
            col = mix(col, uHighlightColor, h1);
            col = mix(col, uHighlightColor, h2);
            col = mix(col, uHighlightColor, h3);
            float edgeAlpha = smoothstep(0.0, 0.90, aa) * uAlpha;
            gl_FragColor = vec4(col * edgeAlpha, edgeAlpha);
        }
    `;

    const WHALE_SHADOW_FRAG = `
        precision mediump float;
        varying vec2 vShadeUv;
        uniform float uAlpha;
        void main() {
            float aa = smoothstep(0.0, 0.90, clamp(vShadeUv.y, 0.0, 1.0)) * uAlpha;
            gl_FragColor = vec4(vec3(0.01176, 0.07843, 0.14118) * aa, aa);
        }
    `;

    const WHALE_SHADOW_BATCH_VERT = `
        attribute vec2 aVertexPosition;
        attribute float aShadeAA;
        attribute float aAlpha;
        uniform mat3 translationMatrix;
        uniform mat3 projectionMatrix;
        varying float vShadeAA;
        varying float vAlpha;
        void main() {
            vShadeAA = aShadeAA;
            vAlpha = aAlpha;
            gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
        }
    `;

    const WHALE_SHADOW_BATCH_FRAG = `
        precision mediump float;
        varying float vShadeAA;
        varying float vAlpha;
        void main() {
            float aa = smoothstep(0.0, 0.90, clamp(vShadeAA, 0.0, 1.0)) * vAlpha;
            gl_FragColor = vec4(vec3(0.01176, 0.07843, 0.14118) * aa, aa);
        }
    `;

    class PixiWhaleMeshRenderer {
        constructor() {
            this.shieldAuraTexture = null;
            this.bodyStripTexture = null;
            this.finFillTexture = null;
            this.finRimTexture = null;
            this.flukeTexture = null;
            this.finTexture = null;
            this.tuskTexture = null;
            this.blowholeTexture = null;
            this.eyeWhiteTexture = null;
            this.eyePupilTexture = null;
            this.eyeDazedTexture = null;
            this.eyeAttackTexture = null;
            this.eyeNeutralTexture = null;
            this.eyeRmbLeftTexture = null;
            this.eyeRmbRightTexture = null;
            this.eyeCryTexture = null;
            this.eyeBlinkTexture = null;
            this.eyeTelegraphFwdTexture = null;
            this.eyeTelegraphRevTexture = null;
            this.eyeTelegraphSideTexture = null;
            this.dashFwdTexture = null;
            this.dashRevTexture = null;
            this.roboBlowholeTexture = null;
            this.zombieBlowholeTexture = null;
            this.roboEyeLensTexture = null;
            this.zombieEyeDotTexture = null;
            this.zombieEyeScratchTexture = null;
            this.roboTuskTexture = null;
            this.harpoonDockedTexture = null;
            this.harpoonEmptyClampTexture = null;
            this.zombieTuskTextures = null;
            this.hatTextures = null;
            this.hatZombieTextures = null;
            this.roboHeadFillTextures = null;
            this.roboHeadFrameTextures = null;
            this.roboFinPanelTexture = null;
            this.roboBoosterPodTexture = null;
            this.jerseyNumTextures = null;
            this.cartoonStarTexture = null;
            this.harpoonModeShootTex = null;
            this.harpoonModeBoostTex = null;
            this.glowDiscTexture = null;

            this._bodyProgram = null;
            this._shadowProgram = null;
            this._shadowBatchProgram = null;
            if (this._shadBatchMesh && typeof this._shadBatchMesh.destroy === 'function') {
                this._shadBatchMesh.destroy({ children: true, texture: false, baseTexture: false });
            }
            if (this._shadBatchGeom && typeof this._shadBatchGeom.destroy === 'function') {
                this._shadBatchGeom.destroy();
            }
            if (this._shadBatchSpriteContainer && typeof this._shadBatchSpriteContainer.destroy === 'function') {
                this._shadBatchSpriteContainer.destroy({ children: true, texture: false, baseTexture: false });
            }
            if (this._whaleGlowLayer && typeof this._whaleGlowLayer.destroy === 'function') {
                this._whaleGlowLayer.destroy({ children: true, texture: false, baseTexture: false });
            }
            this._shadBatchMesh = null;
            this._shadBatchGeom = null;
            this._shadBatchDynBuf = null;
            this._shadBatchIdxBuf = null;
            this._shadBatchSpriteContainer = null;
            this._whaleGlowLayer = null;
            this._shadowBatchProgram = null;
            this._shadowBatchActive = false;
            this._shadowBatchTarget = null;
            this._shadBatchVerts = null;
            this._shadBatchIdx = null;
            this._shadBatchGeom = null;
            this._shadBatchDynBuf = null;
            this._shadBatchIdxBuf = null;
            this._shadBatchMesh = null;
            this._shadBatchSpriteContainer = null;
            this._shadBatchVCount = 0;
            this._shadBatchICount = 0;
            this._shadBatchCapV = 0;
            this._shadBatchCapI = 0;
            this._whaleGlowLayer = null;
            this._workNodes = [];
            this._ghostNodes = [];
            this._leftBorder = [];
            this._rightBorder = [];
            this._tangents = [];
            for (let i = 0; i < MAX_SPINE_NODES; i++) {
                this._workNodes.push({ x: 0, y: 0, radius: 10 });
                this._ghostNodes.push({ x: 0, y: 0, radius: 10 });
                this._leftBorder.push({ x: 0, y: 0, nx: 0, ny: 0, tx: 1, ty: 0 });
                this._rightBorder.push({ x: 0, y: 0, nx: 0, ny: 0, tx: 1, ty: 0 });
                this._tangents.push({ tx: 1, ty: 0 });
            }
            this._ghostPassDistances = [12, 24, 38];
            this._ghostPassAlphas = [0.46, 0.28, 0.14];
            this._shadowGhostDist = [12, 24];
            this._shadowGhostAlpha = [0.42, 0.25];
            this._silFluke = {
                leftTipX: 0, leftTipY: 0, leadCtrlLeftX: 0, leadCtrlLeftY: 0,
                leftLobeCtrl1X: 0, leftLobeCtrl1Y: 0, leftLobeCtrl2X: 0, leftLobeCtrl2Y: 0,
                notchX: 0, notchY: 0,
                rightLobeCtrl1X: 0, rightLobeCtrl1Y: 0, rightLobeCtrl2X: 0, rightLobeCtrl2Y: 0,
                rightTipX: 0, rightTipY: 0, leadCtrlRightX: 0, leadCtrlRightY: 0
            };

            this._texturesReady = false;
            this._initPrograms();
            this._bakeSharedTextures();
        }

        _initPrograms() {
            if (typeof PIXI === 'undefined' || !PIXI.Program || !PIXI.Shader) return;
            try {
                this._bodyProgram = PIXI.Program.from(WHALE_BODY_VERT, WHALE_BODY_FRAG);
                this._shadowProgram = PIXI.Program.from(WHALE_BODY_VERT, WHALE_SHADOW_FRAG);
                this._shadowBatchProgram = PIXI.Program.from(WHALE_SHADOW_BATCH_VERT, WHALE_SHADOW_BATCH_FRAG);
            } catch (e) {
                this._bodyProgram = null;
                this._shadowProgram = null;
                this._shadowBatchProgram = null;
            }
        }

        beginBatchedShadows(shadowLayer, whaleLayer) {
            if (whaleLayer && typeof PIXI !== 'undefined' && PIXI.Container) {
                if (!this._whaleGlowLayer) {
                    this._whaleGlowLayer = new PIXI.Container();
                    whaleLayer.addChild(this._whaleGlowLayer);
                } else if (this._whaleGlowLayer.parent !== whaleLayer) {
                    whaleLayer.addChild(this._whaleGlowLayer);
                }
            }
            if (!shadowLayer || !this._shadowBatchProgram || typeof PIXI === 'undefined' || !PIXI.Container || !PIXI.Mesh || !PIXI.Geometry) {
                this._shadowBatchActive = false;
                return false;
            }
            if (!this._shadBatchSpriteContainer) {
                this._shadBatchSpriteContainer = new PIXI.Container();
                shadowLayer.addChild(this._shadBatchSpriteContainer);
            } else if (this._shadBatchSpriteContainer.parent !== shadowLayer) {
                shadowLayer.addChild(this._shadBatchSpriteContainer);
            }
            if (!this._shadBatchMesh) {
                const capV = 8192;
                const capI = 32768;
                const floatType = (PIXI.TYPES && PIXI.TYPES.FLOAT !== undefined) ? PIXI.TYPES.FLOAT : 5126;
                this._shadBatchCapV = capV;
                this._shadBatchCapI = capI;
                this._shadBatchVerts = new Float32Array(capV * 4);
                this._shadBatchIdx = new Uint16Array(capI);
                this._shadBatchIdxDirty = true;
                this._shadBatchLastICount = 0;
                this._shadBatchGeom = new PIXI.Geometry()
                    .addAttribute('aVertexPosition', this._shadBatchVerts, 2, false, floatType, 16, 0)
                    .addIndex(this._shadBatchIdx);
                this._shadBatchDynBuf = this._shadBatchGeom.getBuffer('aVertexPosition');
                this._shadBatchGeom
                    .addAttribute('aShadeAA', this._shadBatchDynBuf, 1, false, floatType, 16, 8)
                    .addAttribute('aAlpha', this._shadBatchDynBuf, 1, false, floatType, 16, 12);
                const sh = new PIXI.Shader(this._shadowBatchProgram, {});
                this._shadBatchMesh = new PIXI.Mesh(this._shadBatchGeom, sh, null, PIXI.DRAW_MODES ? PIXI.DRAW_MODES.TRIANGLES : 4);
                this._shadBatchMesh.visible = false;
                shadowLayer.addChild(this._shadBatchMesh);
            } else if (this._shadBatchMesh.parent !== shadowLayer) {
                shadowLayer.addChild(this._shadBatchMesh);
            }
            const dynShadows = (typeof dynamicShadowsEnabled === 'undefined' || dynamicShadowsEnabled);
            this._shadBatchSpriteContainer.visible = dynShadows;
            this._shadBatchVCount = 0;
            this._shadBatchICount = 0;
            this._shadowBatchTarget = shadowLayer;
            this._shadowBatchActive = true;
            return true;
        }

        _appendWhaleShadowToBatch(ng, sx, sy, sScale, alpha) {
            const vc = ng._lastVCount || 0;
            const ic = ng._lastICount || 0;
            if (vc <= 0 || ic <= 0) return false;
            const baseV = this._shadBatchVCount;
            const baseI = this._shadBatchICount;
            // Uint16 index buffer limit is 65535 vertices per batch draw
            if (baseV + vc > 65535) return false;
            if (baseV + vc > this._shadBatchCapV || baseI + ic > this._shadBatchCapI) {
                const newCapV = Math.min(65535, Math.max(this._shadBatchCapV * 2, baseV + vc + 1024));
                const newCapI = Math.max(this._shadBatchCapI * 2, baseI + ic + 4096);
                const nv = new Float32Array(newCapV * 4);
                nv.set(this._shadBatchVerts);
                const ni = new Uint16Array(newCapI);
                ni.set(this._shadBatchIdx);
                this._shadBatchCapV = newCapV;
                this._shadBatchCapI = newCapI;
                this._shadBatchVerts = nv;
                this._shadBatchIdx = ni;
                if (this._shadBatchDynBuf) this._shadBatchDynBuf.update(nv);
                if (this._shadBatchIdxBuf) this._shadBatchIdxBuf.update(ni);
                if (this._shadBatchGeom && this._shadBatchGeom.indexBuffer) this._shadBatchGeom.indexBuffer.update(ni);
            }
            const dstV = this._shadBatchVerts;
            const srcDyn = ng.dynArray;
            const srcPos = ng.posArray;
            const srcUv = ng.uvArray;
            if (srcDyn) {
                let dOff = baseV * 4;
                let sOff = 0;
                for (let i = 0; i < vc; i++) {
                    dstV[dOff]     = sx + srcDyn[sOff] * sScale;
                    dstV[dOff + 1] = sy + srcDyn[sOff + 1] * sScale;
                    dstV[dOff + 2] = srcUv[i * 2 + 1];
                    dstV[dOff + 3] = alpha;
                    dOff += 4;
                    sOff += 4;
                }
            } else if (srcPos) {
                let dOff = baseV * 4;
                for (let i = 0; i < vc; i++) {
                    const pOff = i * 2;
                    dstV[dOff]     = sx + srcPos[pOff] * sScale;
                    dstV[dOff + 1] = sy + srcPos[pOff + 1] * sScale;
                    dstV[dOff + 2] = srcUv[pOff + 1];
                    dstV[dOff + 3] = alpha;
                    dOff += 4;
                }
            } else {
                return false;
            }
            const dstI = this._shadBatchIdx;
            const srcIdx = ng.idxArray;
            let idxChanged = false;
            for (let i = 0; i < ic; i++) {
                const idxVal = baseV + srcIdx[i];
                if (dstI[baseI + i] !== idxVal) {
                    dstI[baseI + i] = idxVal;
                    idxChanged = true;
                }
            }
            if (idxChanged) this._shadBatchIdxDirty = true;
            this._shadBatchVCount = baseV + vc;
            this._shadBatchICount = baseI + ic;
            return true;
        }

        endBatchedShadows(shadowLayer) {
            if (!this._shadowBatchActive) return;
            this._shadowBatchActive = false;
            if (!this._shadBatchMesh) return;
            const dynShadows = (typeof dynamicShadowsEnabled === 'undefined' || dynamicShadowsEnabled);
            if (!dynShadows || this._shadBatchICount <= 0) {
                this._shadBatchMesh.visible = false;
                return;
            }
            this._shadBatchMesh.visible = true;
            this._shadBatchMesh.start = 0;
            this._shadBatchMesh.size = this._shadBatchICount;
            if (this._shadBatchDynBuf) this._shadBatchDynBuf.update();
            if (!this._shadBatchIdxBuf && this._shadBatchGeom) {
                this._shadBatchIdxBuf = this._shadBatchGeom.indexBuffer;
            }
            if (this._shadBatchIdxBuf && (this._shadBatchIdxDirty || this._shadBatchLastICount !== this._shadBatchICount)) {
                this._shadBatchIdxBuf.update();
                this._shadBatchIdxDirty = false;
                this._shadBatchLastICount = this._shadBatchICount;
            }
        }
        _bakeSharedTextures() { if (typeof _attachPixiWhaleTextures === "function") { _attachPixiWhaleTextures(PixiWhaleMeshRenderer); this._bakeSharedTextures(); } }
        /**
         * All living whales route natively through the WebGL GPU mesh & sprite pipeline
         * (Organic, Cosmetics, Dodgeball, Robowhale, Harpoon, Mothership, Zombie, Severed, Decals).
         */
        canUseNativeWebGL(ent) {
            if (!ent || ent.isDead || ent.isSquid || !this.bodyStripTexture || !this.finFillTexture || !this.tuskTexture || !this.eyeWhiteTexture || typeof PIXI === 'undefined' || !PIXI.Mesh || !PIXI.Geometry || !this._bodyProgram) {
                return false;
            }
            return Boolean(ent.nodes && ent.nodes.length >= 2 && ent.nodes.length <= MAX_SPINE_NODES);
        }

        resolveWhaleColor(ent) {
            if (!ent) return 0x38bdf8;
            const nowMs = Date.now();
            const isNearMissFlash = (ent.nearMissFlashTimer !== undefined && ent.nearMissFlashTimer > 0);
            const isProtected = (ent.protectionTimer !== undefined && ent.protectionTimer > 0);
            const protEnabled = (typeof advProtectionFlashEnabled === 'undefined' || advProtectionFlashEnabled);
            const isYellowFlash = (isNearMissFlash || (isProtected && protEnabled)) && (Math.floor(nowMs / 333.33) % 2 === 0);
            const isMenuInvuln = Boolean(ent.isPlayer && typeof isSettingsOpen === 'function' && isSettingsOpen());
            const isFlash = ((ent.invulnTimer > 0) || (ent.isPlayer && typeof cheatInvincible !== 'undefined' && cheatInvincible) || isMenuInvuln || (ent.hitGraceTimer > 0)) && (Math.floor(nowMs / 333) % 2 === 0);

            const baseHex = isYellowFlash ? 0xfef08a : hexToNumber(ent.isRobo ? '#9ca3af' : (ent.isMothership ? '#6b7280' : ent.color), 0x38bdf8);
            if (!isFlash) return baseHex;
            const r = Math.min(255, Math.floor(((baseHex >> 16) & 255) + (255 - ((baseHex >> 16) & 255)) * 0.65));
            const g = Math.min(255, Math.floor(((baseHex >> 8) & 255) + (255 - ((baseHex >> 8) & 255)) * 0.65));
            const b = Math.min(255, Math.floor((baseHex & 255) + (255 - (baseHex & 255)) * 0.65));
            return (r << 16) | (g << 8) | b;
        }

        _tintColorDark(hexNum, alpha) {
            const r = Math.round(((hexNum >> 16) & 255) * (1 - alpha) + 15 * alpha);
            const g = Math.round(((hexNum >> 8) & 255) * (1 - alpha) + 23 * alpha);
            const b = Math.round((hexNum & 255) * (1 - alpha) + 42 * alpha);
            return (r << 16) | (g << 8) | b;
        }

        _tintColorLight(hexNum, alpha) {
            const r = Math.round(((hexNum >> 16) & 255) * (1 - alpha) + 255 * alpha);
            const g = Math.round(((hexNum >> 8) & 255) * (1 - alpha) + 255 * alpha);
            const b = Math.round((hexNum & 255) * (1 - alpha) + 255 * alpha);
            return (r << 16) | (g << 8) | b;
        }

        /**
         * Creates/updates a native WebGL display group for standard organic whales
         * using a custom vertex-shaded tapered bezier triangle mesh matching drawNarwhalSilhouette
         * alongside 2x POT supersampled pectoral fins, blowhole, ivory tusk, and expression eyes.
         */
        syncNativeWhale(cache, ent, whaleLayer, shadowLayer, total3DScale, shadOffX, shadOffY, shadAlpha, shadScale, hasShield, glowShieldEnabled) {
            if (!cache || !ent || !whaleLayer || typeof PIXI === 'undefined' || !this._bodyProgram || !PIXI.Mesh || !PIXI.Geometry) {
                return false;
            }
            const nodes = ent.nodes;
            if (!nodes || nodes.length < 2) return false;

            if (!cache.nativeGroup) {
                const container = new PIXI.Container();
                const dynArray = new Float32Array(MAX_VERTS * 4);
                const uvArray = new Float32Array(MAX_VERTS * 2);
                const spineTArray = new Float32Array(MAX_VERTS);
                const idxArray = new Uint16Array(MAX_INDICES);
                const floatType = (PIXI.TYPES && PIXI.TYPES.FLOAT !== undefined) ? PIXI.TYPES.FLOAT : 5126;

                const geometry = new PIXI.Geometry()
                    .addAttribute('aVertexPosition', dynArray, 2, false, floatType, 16, 0)
                    .addAttribute('aShadeUv', uvArray, 2)
                    .addAttribute('aSpineT', spineTArray, 1)
                    .addIndex(idxArray);
                const dynBuffer = geometry.getBuffer('aVertexPosition');
                geometry.addAttribute('aSpineCoord', dynBuffer, 2, false, floatType, 16, 8);

                const bodyShader = new PIXI.Shader(this._bodyProgram, {
                    uColor: new Float32Array([0.22, 0.74, 0.97]),
                    uDorsalColor: new Float32Array([0.0588, 0.0902, 0.1647]),
                    uBellyColor: new Float32Array([1.0, 1.0, 1.0]),
                    uHighlightColor: new Float32Array([1.0, 1.0, 1.0]),
                    uHighlightAlphas: new Float32Array([0.14, 0.22, 0.34]),
                    uTailDarkenColor: new Float32Array([0.0588, 0.0902, 0.1647]),
                    uTailDarkenAlpha: 0.0,
                    uDorsalAlpha: 0.13,
                    uVentralAlpha: 0.12,
                    uAlpha: 1.0,
                    uHighlightHalfWidths: new Float32Array([13.3, 7.0, 3.08])
                });
                const mesh = new PIXI.Mesh(geometry, bodyShader, null, PIXI.DRAW_MODES ? PIXI.DRAW_MODES.TRIANGLES : 4);
                const bodyFxGfx = new PIXI.Graphics();
                const jerseyGfx = new PIXI.Graphics();
                const jerseyNumSprite = new PIXI.Sprite(this.jerseyNumTextures ? this.jerseyNumTextures[1] : null);
                jerseyNumSprite.anchor.set(0.5, 0.5);
                jerseyNumSprite.visible = false;

                const boosterL = new PIXI.Sprite(this.roboBoosterPodTexture);
                boosterL.anchor.set(0.5, 0.5);
                boosterL.visible = false;
                const boosterR = new PIXI.Sprite(this.roboBoosterPodTexture);
                boosterR.anchor.set(0.5, 0.5);
                boosterR.visible = false;
                const boosterFlameGfx = new PIXI.Graphics();
                boosterFlameGfx.visible = false;

                const finLFill = new PIXI.Sprite(this.finFillTexture);
                finLFill.anchor.set(20 / 128, 0.5);
                const finLRim = new PIXI.Sprite(this.finRimTexture);
                finLRim.anchor.set(20 / 128, 0.5);
                const finLPanel = new PIXI.Sprite(this.roboFinPanelTexture);
                finLPanel.anchor.set(20 / 128, 0.5);
                finLPanel.visible = false;

                const finRFill = new PIXI.Sprite(this.finFillTexture);
                finRFill.anchor.set(20 / 128, 0.5);
                const finRRim = new PIXI.Sprite(this.finRimTexture);
                finRRim.anchor.set(20 / 128, 0.5);
                const finRPanel = new PIXI.Sprite(this.roboFinPanelTexture);
                finRPanel.anchor.set(20 / 128, 0.5);
                finRPanel.visible = false;

                const blowhole = new PIXI.Sprite(this.blowholeTexture);
                blowhole.anchor.set(0.5, 0.5);

                const tusk = new PIXI.Sprite(this.tuskTexture);
                tusk.anchor.set(6 / 128, 0.5);
                const tuskDecalGfx = new PIXI.Graphics();
                tuskDecalGfx.visible = false;
                const tuskFlashSprite = new PIXI.Sprite(this.tuskTexture);
                tuskFlashSprite.anchor.set(6 / 128, 0.5);
                tuskFlashSprite.visible = false;
                if (PIXI.BLEND_MODES && PIXI.BLEND_MODES.ADD !== undefined) tuskFlashSprite.blendMode = PIXI.BLEND_MODES.ADD;

                const roboHeadFill = new PIXI.Sprite(this.roboHeadFillTextures ? this.roboHeadFillTextures[0] : null);
                roboHeadFill.anchor.set(0.5, 0.5);
                roboHeadFill.visible = false;
                const roboHeadFrame = new PIXI.Sprite(this.roboHeadFrameTextures ? this.roboHeadFrameTextures[0] : null);
                roboHeadFrame.anchor.set(0.5, 0.5);
                roboHeadFrame.visible = false;

                const eyeWL = new PIXI.Sprite(this.eyeWhiteTexture);
                eyeWL.anchor.set(0.5, 0.5);
                const eyeWR = new PIXI.Sprite(this.eyeWhiteTexture);
                eyeWR.anchor.set(0.5, 0.5);
                const pupL = new PIXI.Sprite(this.eyePupilTexture);
                pupL.anchor.set(0.5, 0.5);
                const pupR = new PIXI.Sprite(this.eyePupilTexture);
                pupR.anchor.set(0.5, 0.5);

                const fxGfx = new PIXI.Graphics();
                const hatSprite = new PIXI.Sprite(this.hatTextures ? this.hatTextures[1] : null);
                hatSprite.anchor.set(0.5, 0.5);
                hatSprite.visible = false;

                const glowParent = this._whaleGlowLayer || container;
                const stalkGlowSprite = new PIXI.Sprite(this.glowDiscTexture);
                stalkGlowSprite.anchor.set(0.5, 0.5);
                stalkGlowSprite.visible = false;
                if (PIXI.BLEND_MODES && PIXI.BLEND_MODES.ADD !== undefined) stalkGlowSprite.blendMode = PIXI.BLEND_MODES.ADD;

                const dashGlowSprite = new PIXI.Sprite(this.glowDiscTexture);
                dashGlowSprite.anchor.set(0.5, 0.5);
                dashGlowSprite.visible = false;
                if (PIXI.BLEND_MODES && PIXI.BLEND_MODES.ADD !== undefined) dashGlowSprite.blendMode = PIXI.BLEND_MODES.ADD;

                const shieldParryFlashSprite = new PIXI.Sprite(this.shieldAuraTexture || this.glowDiscTexture);
                shieldParryFlashSprite.anchor.set(0.5, 0.5);
                shieldParryFlashSprite.visible = false;
                if (PIXI.BLEND_MODES && PIXI.BLEND_MODES.ADD !== undefined) shieldParryFlashSprite.blendMode = PIXI.BLEND_MODES.ADD;

                const dashArrow = new PIXI.Sprite(this.dashFwdTexture);
                dashArrow.anchor.set(0.0, 0.5);
                dashArrow.visible = false;

                // Strict Canvas2D-parity layer order: mesh -> body details -> jersey -> boosters -> fins -> blowhole -> tusk/decals -> robo head -> eyes -> fx/cosmetics/viscera -> hats -> dash
                container.addChild(
                    mesh, bodyFxGfx, jerseyGfx, jerseyNumSprite,
                    boosterL, boosterR, boosterFlameGfx,
                    finLFill, finLRim, finLPanel, finRFill, finRRim, finRPanel,
                    blowhole, tusk, tuskDecalGfx, tuskFlashSprite, roboHeadFill, roboHeadFrame,
                    eyeWL, eyeWR, pupL, pupR, fxGfx, hatSprite, dashArrow
                );
                if (glowParent !== container) {
                    glowParent.addChild(stalkGlowSprite, dashGlowSprite, shieldParryFlashSprite);
                } else {
                    container.addChild(stalkGlowSprite, dashGlowSprite, shieldParryFlashSprite);
                }
                whaleLayer.addChild(container);

                let shadContainer = null;
                let shadShader = null;
                let shadMesh = null, shadFinL = null, shadFinR = null, shadTusk = null, shadWingGfx = null;
                let shadSpritesBatched = false;
                if (shadowLayer && this._shadowProgram) {
                    shadContainer = new PIXI.Container();
                    shadFinL = new PIXI.Sprite(this.finFillTexture);
                    shadFinL.anchor.set(20 / 128, 0.5);
                    shadFinL.tint = 0x031424;
                    shadFinR = new PIXI.Sprite(this.finFillTexture);
                    shadFinR.anchor.set(20 / 128, 0.5);
                    shadFinR.tint = 0x031424;
                    shadTusk = new PIXI.Sprite(this.tuskTexture);
                    shadTusk.anchor.set(6 / 128, 0.5);
                    shadTusk.tint = 0x031424;
                    shadWingGfx = new PIXI.Graphics();
                    shadWingGfx.visible = false;
                    if (this._shadowBatchActive && this._shadBatchSpriteContainer) {
                        shadSpritesBatched = true;
                        this._shadBatchSpriteContainer.addChild(shadFinL, shadFinR, shadTusk);
                        shadContainer.addChild(shadWingGfx);
                    } else {
                        shadShader = new PIXI.Shader(this._shadowProgram, { uAlpha: 0.35 });
                        shadMesh = new PIXI.Mesh(geometry, shadShader, null, PIXI.DRAW_MODES ? PIXI.DRAW_MODES.TRIANGLES : 4);
                        shadContainer.addChild(shadFinL, shadFinR, shadTusk, shadWingGfx, shadMesh);
                    }
                    shadowLayer.addChild(shadContainer);
                }

                cache.nativeGroup = {
                    container,
                    geometry,
                    dynArray,
                    posArray: dynArray,
                    uvArray,
                    spineArray: dynArray,
                    spineTArray,
                    idxArray,
                    dynBuffer,
                    posBuffer: dynBuffer,
                    uvBuffer: geometry.getBuffer('aShadeUv'),
                    spineBuffer: dynBuffer,
                    spineTBuffer: geometry.getBuffer('aSpineT'),
                    idxBuffer: geometry.indexBuffer,
                    glowInSharedLayer: glowParent !== container,
                    shadSpritesBatched,
                    bodyShader,
                    mesh,
                    bodyFxGfx,
                    jerseyGfx,
                    jerseyNumSprite,
                    boosterL,
                    boosterR,
                    boosterFlameGfx,
                    finLFill,
                    finLRim,
                    finLPanel,
                    finRFill,
                    finRRim,
                    finRPanel,
                    blowhole,
                    tusk,
                    tuskDecalGfx,
                    tuskFlashSprite,
                    roboHeadFill,
                    roboHeadFrame,
                    eyeWL,
                    eyeWR,
                    pupL,
                    pupR,
                    fxGfx,
                    hatSprite,
                    stalkGlowSprite,
                    dashGlowSprite,
                    shieldParryFlashSprite,
                    dashArrow,
                    shadContainer,
                    shadShader,
                    shadMesh,
                    shadFinL,
                    shadFinR,
                    shadTusk,
                    shadWingGfx
                };
            }

            const ng = cache.nativeGroup;
            const ox = ent.x;
            const oy = ent.y;
            if (typeof ensureEntityVisualVariant === 'function') ensureEntityVisualVariant(ent);

            // 1. Update tapered bezier silhouette + fluke GPU mesh
            this._buildWhaleMeshGeometry(ng, ent, ox, oy);

            // Sync live flash / immunity / protection color + counter-shading & faction uniforms
            const tintNum = this.resolveWhaleColor(ent);
            const uCol = ng.bodyShader.uniforms.uColor;
            uCol[0] = ((tintNum >> 16) & 255) / 255;
            uCol[1] = ((tintNum >> 8) & 255) / 255;
            uCol[2] = (tintNum & 255) / 255;

            const shadeAlphas = (typeof this._syncFactionShaderUniforms === 'function')
                ? this._syncFactionShaderUniforms(ng, ent)
                : { dorsalAlpha: 0.13, ventralAlpha: 0.12 };

            const rHead = this._workNodes[0].radius || ent.baseWidth || 28;
            const uHw = ng.bodyShader.uniforms.uHighlightHalfWidths;
            uHw[0] = Math.max(8.0, rHead * 0.95) * 0.5;
            uHw[1] = Math.max(4.5, rHead * 0.50) * 0.5;
            uHw[2] = Math.max(2.2, rHead * 0.22) * 0.5;

            const isInvisible = (!ent._isRagdollPiece && ent.isPlayer && typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled);
            const baseAlpha = isInvisible
                ? (typeof invisibleToNpcAlpha !== 'undefined' ? invisibleToNpcAlpha : 0.50)
                : ((ent.isReinforcementAI && ent.fadeAlpha !== undefined) ? Math.max(0, ent.fadeAlpha) : 1.0);
            const teammateAlpha = (ent.dodgeballTeammateAlpha !== undefined) ? Math.max(0, Math.min(1.0, ent.dodgeballTeammateAlpha)) : 1.0;
            const corpseAlpha = (ent._isRagdollPiece && ent.corpseAlpha !== undefined) ? Math.max(0, Math.min(1.0, ent.corpseAlpha)) : 1.0;
            const alpha = baseAlpha * teammateAlpha * corpseAlpha;
            ng.bodyShader.uniforms.uAlpha = alpha;

            const count = Math.min(MAX_SPINE_NODES, nodes.length);
            const workNodes = this._workNodes;
            const tangents = this._tangents;
            const head = nodes[0];
            const baseWidth = ent.baseWidth || 28;
            const cosA = Math.cos(ent.angle);
            const sinA = Math.sin(ent.angle);
            const tuskLen = (ent.hasTusk === false) ? 0 : (ent.tuskLength || 42);
            const snoutDist = head.radius * 0.85;

            if (typeof this._syncAllWhaleDetails === 'function') {
                this._syncAllWhaleDetails(ng, ent, workNodes, tangents, this._leftBorder, this._rightBorder, count, tintNum, shadeAlphas);
            }

            // 7. Legacy UI dash direction arrow indicators removed in favor of diegetic eye/flipper telegraphs.
            if (ng.dashArrow) ng.dashArrow.visible = false;
            if (ng.dashGlowSprite) ng.dashGlowSprite.visible = false;

            if (ng.glowInSharedLayer && ng.stalkGlowSprite && ng.stalkGlowSprite.visible) {
                ng.stalkGlowSprite.alpha *= alpha;
                ng.stalkGlowSprite.position.set(
                    ox + ng.stalkGlowSprite.position.x * total3DScale,
                    oy + ng.stalkGlowSprite.position.y * total3DScale
                );
                ng.stalkGlowSprite.scale.set(
                    ng.stalkGlowSprite.scale.x * total3DScale,
                    ng.stalkGlowSprite.scale.y * total3DScale
                );
            }
            if (ng.glowInSharedLayer && ng.shieldParryFlashSprite && ng.shieldParryFlashSprite.visible) {
                ng.shieldParryFlashSprite.alpha *= alpha;
                ng.shieldParryFlashSprite.position.set(
                    ox + ng.shieldParryFlashSprite.position.x * total3DScale,
                    oy + ng.shieldParryFlashSprite.position.y * total3DScale
                );
                ng.shieldParryFlashSprite.scale.set(
                    ng.shieldParryFlashSprite.scale.x * total3DScale,
                    ng.shieldParryFlashSprite.scale.y * total3DScale
                );
            }

            // Subtle 3D lift & belly-roll highlight shimmer during acrobatic rolls/flips
            let acroLiftScale = 1.0;
            if (!ent._isRagdollPiece && ent._acroType && ent._acroRollVisual > 0.001) {
                const ap = Math.max(0.0, Math.min(1.0, ent._acroRollVisual));
                const crest = Math.sin(ap * Math.PI);
                if (ent._acroType === 'BARREL_ROLL') {
                    acroLiftScale = 1.0 + 0.10 * crest;
                    const bellyFlash = Math.pow(Math.abs(Math.sin(ap * Math.PI * 2.0)), 1.5) * 0.22;
                    uCol[0] = Math.min(1.0, uCol[0] + (1.0 - uCol[0]) * bellyFlash);
                    uCol[1] = Math.min(1.0, uCol[1] + (1.0 - uCol[1]) * bellyFlash);
                    uCol[2] = Math.min(1.0, uCol[2] + (1.0 - uCol[2]) * bellyFlash);
                } else if (ent._acroType === 'WHIP_BACKFLIP') {
                    acroLiftScale = 1.0 + 0.14 * crest;
                } else if (ent._acroType === 'SPIN_PIROUETTE') {
                    acroLiftScale = 1.0 + 0.06 * crest;
                }
            }

            ng.container.visible = true;
            ng.container.position.set(ox, oy);
            ng.container.scale.set(total3DScale * acroLiftScale);
            ng.container.alpha = alpha;

            // 8. GPU-Matched Tapered Shadow Silhouette
            if (ng.shadContainer) {
                const dynShadows = (typeof dynamicShadowsEnabled === 'undefined' || dynamicShadowsEnabled);
                ng.shadContainer.visible = dynShadows;
                if (dynShadows) {
                    const totalShadAlpha = shadAlpha * alpha;
                    const sx = ox + shadOffX;
                    const sy = oy + shadOffY;
                    ng.shadContainer.position.set(sx, sy);
                    ng.shadContainer.scale.set(shadScale);
                    ng.shadContainer.alpha = 1.0;

                    if (ng.shadSpritesBatched) {
                        const finLVis = ng.finLFill.visible;
                        ng.shadFinL.visible = finLVis;
                        if (finLVis) {
                            ng.shadFinL.position.set(sx + ng.finLFill.position.x * shadScale, sy + ng.finLFill.position.y * shadScale);
                            ng.shadFinL.rotation = ng.finLFill.rotation;
                            ng.shadFinL.scale.set(ng.finLFill.scale.x * shadScale, ng.finLFill.scale.y * shadScale);
                            ng.shadFinL.alpha = totalShadAlpha;
                        }

                        const finRVis = ng.finRFill.visible;
                        ng.shadFinR.visible = finRVis;
                        if (finRVis) {
                            ng.shadFinR.position.set(sx + ng.finRFill.position.x * shadScale, sy + ng.finRFill.position.y * shadScale);
                            ng.shadFinR.rotation = ng.finRFill.rotation;
                            ng.shadFinR.scale.set(ng.finRFill.scale.x * shadScale, ng.finRFill.scale.y * shadScale);
                            ng.shadFinR.alpha = totalShadAlpha;
                        }

                        const showTuskShadow = ng.tusk.visible && !ent.isMothership && (!ent.isHarpoonWhale || (ent.harpoon && ent.harpoon.isDocked));
                        ng.shadTusk.visible = showTuskShadow;
                        if (showTuskShadow) {
                            ng.shadTusk.texture = ng.tusk.texture;
                            ng.shadTusk.anchor.copyFrom(ng.tusk.anchor);
                            ng.shadTusk.position.set(sx + ng.tusk.position.x * shadScale, sy + ng.tusk.position.y * shadScale);
                            ng.shadTusk.rotation = ng.tusk.rotation;
                            ng.shadTusk.scale.set(ng.tusk.scale.x * shadScale, ng.tusk.scale.y * shadScale);
                            ng.shadTusk.alpha = totalShadAlpha;
                        }
                        if (this._shadowBatchActive && this._appendWhaleShadowToBatch(ng, sx, sy, shadScale, totalShadAlpha)) {
                            if (ng.shadMesh) ng.shadMesh.visible = false;
                        } else if (ng.shadMesh) {
                            ng.shadMesh.visible = true;
                            if (ng.shadShader) ng.shadShader.uniforms.uAlpha = totalShadAlpha;
                        }
                    } else {
                        if (ng.shadShader) ng.shadShader.uniforms.uAlpha = totalShadAlpha;

                        ng.shadFinL.visible = ng.finLFill.visible;
                        if (ng.shadFinL.visible) {
                            ng.shadFinL.position.copyFrom(ng.finLFill.position);
                            ng.shadFinL.rotation = ng.finLFill.rotation;
                            ng.shadFinL.scale.copyFrom(ng.finLFill.scale);
                            ng.shadFinL.alpha = totalShadAlpha;
                        }

                        ng.shadFinR.visible = ng.finRFill.visible;
                        if (ng.shadFinR.visible) {
                            ng.shadFinR.position.copyFrom(ng.finRFill.position);
                            ng.shadFinR.rotation = ng.finRFill.rotation;
                            ng.shadFinR.scale.copyFrom(ng.finRFill.scale);
                            ng.shadFinR.alpha = totalShadAlpha;
                        }

                        const showTuskShadow = ng.tusk.visible && !ent.isMothership && (!ent.isHarpoonWhale || (ent.harpoon && ent.harpoon.isDocked));
                        ng.shadTusk.visible = showTuskShadow;
                        if (ng.shadTusk.visible) {
                            ng.shadTusk.texture = ng.tusk.texture;
                            ng.shadTusk.anchor.copyFrom(ng.tusk.anchor);
                            ng.shadTusk.position.copyFrom(ng.tusk.position);
                            ng.shadTusk.rotation = ng.tusk.rotation;
                            ng.shadTusk.scale.copyFrom(ng.tusk.scale);
                            ng.shadTusk.alpha = totalShadAlpha;
                        }
                    }
                    if (ng.shadWingGfx && ng.shadWingGfx.visible) {
                        ng.shadWingGfx.alpha = totalShadAlpha;
                    }
                } else if (ng.shadSpritesBatched) {
                    ng.shadFinL.visible = false;
                    ng.shadFinR.visible = false;
                    ng.shadTusk.visible = false;
                }
            }
            return true;
        }

        hideNativeWhale(cache) {
            if (!cache || !cache.nativeGroup) return;
            const ng = cache.nativeGroup;
            ng.container.visible = false;
            if (ng.glowInSharedLayer) {
                if (ng.dashGlowSprite) ng.dashGlowSprite.visible = false;
                if (ng.stalkGlowSprite) ng.stalkGlowSprite.visible = false;
                if (ng.shieldParryFlashSprite) ng.shieldParryFlashSprite.visible = false;
            }
            if (ng.shadContainer) ng.shadContainer.visible = false;
            if (ng.shadSpritesBatched) {
                if (ng.shadFinL) ng.shadFinL.visible = false;
                if (ng.shadFinR) ng.shadFinR.visible = false;
                if (ng.shadTusk) ng.shadTusk.visible = false;
            }
        }

        destroyNativeWhale(cache, whaleLayer, shadowLayer) {
            if (!cache || !cache.nativeGroup) return;
            const ng = cache.nativeGroup;
            if (ng.glowInSharedLayer) {
                if (ng.dashGlowSprite) {
                    if (ng.dashGlowSprite.parent) ng.dashGlowSprite.parent.removeChild(ng.dashGlowSprite);
                    if (typeof ng.dashGlowSprite.destroy === 'function') ng.dashGlowSprite.destroy({ children: true, texture: false, baseTexture: false });
                }
                if (ng.stalkGlowSprite) {
                    if (ng.stalkGlowSprite.parent) ng.stalkGlowSprite.parent.removeChild(ng.stalkGlowSprite);
                    if (typeof ng.stalkGlowSprite.destroy === 'function') ng.stalkGlowSprite.destroy({ children: true, texture: false, baseTexture: false });
                }
                if (ng.shieldParryFlashSprite) {
                    if (ng.shieldParryFlashSprite.parent) ng.shieldParryFlashSprite.parent.removeChild(ng.shieldParryFlashSprite);
                    if (typeof ng.shieldParryFlashSprite.destroy === 'function') ng.shieldParryFlashSprite.destroy({ children: true, texture: false, baseTexture: false });
                }
            }
            if (ng.container) {
                if (whaleLayer && typeof whaleLayer.removeChild === 'function') whaleLayer.removeChild(ng.container);
                if (typeof ng.container.destroy === 'function') ng.container.destroy({ children: true, texture: false, baseTexture: false });
            }
            if (ng.shadSpritesBatched) {
                if (ng.shadFinL) {
                    if (ng.shadFinL.parent) ng.shadFinL.parent.removeChild(ng.shadFinL);
                    if (typeof ng.shadFinL.destroy === 'function') ng.shadFinL.destroy({ children: true, texture: false, baseTexture: false });
                }
                if (ng.shadFinR) {
                    if (ng.shadFinR.parent) ng.shadFinR.parent.removeChild(ng.shadFinR);
                    if (typeof ng.shadFinR.destroy === 'function') ng.shadFinR.destroy({ children: true, texture: false, baseTexture: false });
                }
                if (ng.shadTusk) {
                    if (ng.shadTusk.parent) ng.shadTusk.parent.removeChild(ng.shadTusk);
                    if (typeof ng.shadTusk.destroy === 'function') ng.shadTusk.destroy({ children: true, texture: false, baseTexture: false });
                }
            }
            if (ng.shadContainer) {
                if (shadowLayer && typeof shadowLayer.removeChild === 'function') shadowLayer.removeChild(ng.shadContainer);
                if (typeof ng.shadContainer.destroy === 'function') ng.shadContainer.destroy({ children: true, texture: false, baseTexture: false });
            }
            if (ng.geometry && typeof ng.geometry.destroy === 'function') {
                ng.geometry.destroy();
            }
            cache.nativeGroup = null;
        }

        destroy() {
            const destroyArr = (arr) => {
                if (!arr) return;
                for (let i = 0; i < arr.length; i++) {
                    if (arr[i] && typeof arr[i].destroy === 'function') arr[i].destroy(true);
                }
            };
            const textures = [
                this.shieldAuraTexture, this.bodyStripTexture, this.finFillTexture, this.finRimTexture,
                this.tuskTexture, this.blowholeTexture, this.eyeWhiteTexture, this.eyePupilTexture,
                this.eyeDazedTexture, this.eyeAttackTexture, this.eyeNeutralTexture, this.eyeRmbLeftTexture,
                this.eyeRmbRightTexture, this.eyeCryTexture, this.eyeBlinkTexture,
                this.eyeTelegraphFwdTexture, this.eyeTelegraphRevTexture, this.eyeTelegraphSideTexture,
                this.dashFwdTexture,
                this.dashRevTexture, this.roboBlowholeTexture, this.zombieBlowholeTexture,
                this.roboEyeLensTexture, this.zombieEyeDotTexture, this.zombieEyeScratchTexture,
                this.roboTuskTexture, this.harpoonDockedTexture, this.harpoonEmptyClampTexture,
                this.roboFinPanelTexture, this.roboBoosterPodTexture, this.cartoonStarTexture,
                this.harpoonModeShootTex, this.harpoonModeBoostTex, this.glowDiscTexture
            ];
            destroyArr(textures);
            destroyArr(this.zombieTuskTextures);
            destroyArr(this.hatTextures);
            destroyArr(this.hatZombieTextures);
            destroyArr(this.roboHeadFillTextures);
            destroyArr(this.roboHeadFrameTextures);
            destroyArr(this.jerseyNumTextures);
            this.shieldAuraTexture = null;
            this.bodyStripTexture = null;
            this.finFillTexture = null;
            this.finRimTexture = null;
            this.flukeTexture = null;
            this.finTexture = null;
            this.tuskTexture = null;
            this.blowholeTexture = null;
            this.eyeWhiteTexture = null;
            this.eyePupilTexture = null;
            this.eyeDazedTexture = null;
            this.eyeAttackTexture = null;
            this.eyeNeutralTexture = null;
            this.eyeRmbLeftTexture = null;
            this.eyeRmbRightTexture = null;
            this.eyeCryTexture = null;
            this.eyeBlinkTexture = null;
            this.eyeTelegraphFwdTexture = null;
            this.eyeTelegraphRevTexture = null;
            this.eyeTelegraphSideTexture = null;
            this.dashFwdTexture = null;
            this.dashRevTexture = null;
            this.roboBlowholeTexture = null;
            this.zombieBlowholeTexture = null;
            this.roboEyeLensTexture = null;
            this.zombieEyeDotTexture = null;
            this.zombieEyeScratchTexture = null;
            this.roboTuskTexture = null;
            this.harpoonDockedTexture = null;
            this.harpoonEmptyClampTexture = null;
            this.zombieTuskTextures = null;
            this.hatTextures = null;
            this.hatZombieTextures = null;
            this.roboHeadFillTextures = null;
            this.roboHeadFrameTextures = null;
            this.roboFinPanelTexture = null;
            this.roboBoosterPodTexture = null;
            this.jerseyNumTextures = null;
            this.cartoonStarTexture = null;
            this.harpoonModeShootTex = null;
            this.harpoonModeBoostTex = null;
            this.glowDiscTexture = null;
            this._bodyProgram = null;
            this._shadowProgram = null;
            this._shadowBatchProgram = null;
            if (this._shadBatchMesh && typeof this._shadBatchMesh.destroy === 'function') {
                this._shadBatchMesh.destroy({ children: true, texture: false, baseTexture: false });
            }
            if (this._shadBatchGeom && typeof this._shadBatchGeom.destroy === 'function') {
                this._shadBatchGeom.destroy();
            }
            if (this._shadBatchSpriteContainer && typeof this._shadBatchSpriteContainer.destroy === 'function') {
                this._shadBatchSpriteContainer.destroy({ children: true, texture: false, baseTexture: false });
            }
            if (this._whaleGlowLayer && typeof this._whaleGlowLayer.destroy === 'function') {
                this._whaleGlowLayer.destroy({ children: true, texture: false, baseTexture: false });
            }
            this._shadBatchMesh = null;
            this._shadBatchGeom = null;
            this._shadBatchDynBuf = null;
            this._shadBatchIdxBuf = null;
            this._shadBatchSpriteContainer = null;
            this._whaleGlowLayer = null;
        }
    }

    if (typeof require === "function" && typeof module === "object" && module.exports) {
        require("./pixi_whale_textures.js")(PixiWhaleMeshRenderer);
        require("./pixi_whale_geometry.js")(PixiWhaleMeshRenderer);
        require("./pixi_whale_ghosts.js")(PixiWhaleMeshRenderer);
        require("./pixi_whale_details.js")(PixiWhaleMeshRenderer);
    } else {
        const g = (typeof self !== "undefined" ? self : this);
        if (typeof g._attachPixiWhaleTextures === "function") g._attachPixiWhaleTextures(PixiWhaleMeshRenderer);
        if (typeof g._attachPixiWhaleGeometry === "function") g._attachPixiWhaleGeometry(PixiWhaleMeshRenderer);
        if (typeof g._attachPixiWhaleGhosts === "function") g._attachPixiWhaleGhosts(PixiWhaleMeshRenderer);
        if (typeof g._attachPixiWhaleDetails === "function") g._attachPixiWhaleDetails(PixiWhaleMeshRenderer);
    }
    return PixiWhaleMeshRenderer;
}));