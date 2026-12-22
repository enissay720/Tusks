/**
 * js/pixi/pixi_entity_manager.js
 * Manages live narwhals, 3D Z-elevation, speed-proportional dash blur,
 * shadow projection, mineral deposits, and delegates ragdolls to PixiRagdollManager.
 * Features strict active lifecycle management to eliminate orphaned sprites.
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['./pixi_utils', './pixi_ragdoll_manager', './pixi_graphics_adapter', './pixi_whale_mesh_renderer'], factory);
    } else if (typeof module === 'object' && module.exports) {
        let meshRenderer = null;
        try { meshRenderer = require('./pixi_whale_mesh_renderer'); } catch (e) {}
        module.exports = factory(require('./pixi_utils'), require('./pixi_ragdoll_manager'), require('./pixi_graphics_adapter'), meshRenderer);
    } else {
        root.PixiEntityManager = factory(root.PixiUtils, root.PixiRagdollManager, root.PixiGraphicsAdapter, root.PixiWhaleMeshRenderer);
    }
}(typeof self !== 'undefined' ? self : this, function (PixiUtils, PixiRagdollManager, PixiGraphicsAdapter, PixiWhaleMeshRenderer) {
    const hexToNumber = (PixiUtils && PixiUtils.hexToNumber) ? PixiUtils.hexToNumber : function (hexStr, defaultHex = 0xffffff) {
        if (!hexStr) return defaultHex;
        if (typeof hexStr === 'number') return hexStr;
        if (typeof hexStr === 'string' && hexStr.charCodeAt(0) === 35 && hexStr.length === 7) {
            return parseInt(hexStr.substring(1), 16);
        }
        return defaultHex;
    };

    const _DAZED_STAR_OFFS = [
        { bx: -0.65, by: -0.10, scale: 1.05, phase: 0.000, rx: 0.28, ry: 0.22, rot: -0.25 },
        { bx: 0.62,  by: -0.42, scale: 0.82, phase: 2.094, rx: 0.26, ry: 0.24, rot: 0.30 },
        { bx: 0.18,  by: 0.72,  scale: 0.72, phase: 4.188, rx: 0.24, ry: 0.28, rot: 0.12 }
    ];

    const _DB_BAR_W = 91;
    const _DB_BAR_H = 10;
    const _DB_BAR_PAD_Y = 10;
    const _DB_BAR_TEX_PAD = 4;
    const _INK_TANK_W = 12.6;
    const _INK_TANK_H = 39.6;
    const _INK_TANK_TEX_PAD_X = 4;
    const _INK_TANK_TEX_PAD_Y = 7;
    const _DB_GAUGE_VERT = `
        precision highp float;
        attribute vec2 aVertexPosition;
        attribute vec2 aTextureCoord;
        uniform mat3 translationMatrix;
        uniform mat3 projectionMatrix;
        varying vec2 vUv;
        void main() {
            vUv = aTextureCoord;
            gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
        }
    `;
    const _INK_TANK_FRAG = `
        precision highp float;
        varying vec2 vUv;
        uniform float uInk;
        uniform float uTime;
        uniform float uPhase;
        uniform float uAlpha;
        uniform float uRecharging;
        uniform float uPriming;
        uniform float uSpraying;
        uniform vec2 uSize;

        float sdBox(vec2 p, vec2 halfSize) {
            vec2 q = abs(p) - halfSize;
            return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
        }

        void main() {
            float inkRatio = clamp(uInk, 0.0, 1.0);
            if (inkRatio <= 0.002 || uAlpha <= 0.001) {
                gl_FragColor = vec4(0.0);
                return;
            }

            vec2 pxPos = (vUv - 0.5) * uSize;
            vec2 halfSize = uSize * 0.5 - vec2(0.9, 0.9);
            float dist = sdBox(pxPos, halfSize);
            float boxMask = smoothstep(0.5, -0.5, dist);
            if (boxMask <= 0.001) {
                gl_FragColor = vec4(0.0);
                return;
            }

            // Fill from bottom (vUv.y = 1.0) upward (vUv.y = 0.0) with concave meniscus & slosh wave
            float fillH = 1.0 - vUv.y;
            float wallT = abs(vUv.x - 0.5) * 2.0;
            float concave = wallT * wallT * 0.024;
            float sloshAmp = 0.010 + 0.016 * max(uRecharging, max(uPriming, uSpraying));
            float slosh = sin(vUv.x * 6.28318 * 1.2 + uTime * (3.0 + 3.2 * uSpraying)) * cos(uTime * 1.8 - vUv.x * 3.14159) * sloshAmp;
            float surface = clamp(inkRatio + concave + slosh, 0.0, 1.04);
            float pxStep = 1.35 / max(1.0, uSize.y);
            float fluidMask = smoothstep(surface + pxStep, surface - pxStep, fillH);
            if (fluidMask <= 0.001) {
                gl_FragColor = vec4(0.0);
                return;
            }

            // Swirling viscous purply-black fluid currents inside tank
            float flowDir = mix(1.0, -1.6, uSpraying);
            float flowSpeed = mix(2.2, 4.8, max(uRecharging, uSpraying));
            float waveA = sin(fillH * 14.0 - uTime * flowSpeed * flowDir + sin(vUv.x * 7.5 + uTime * 1.8) * 1.25);
            float waveB = sin(fillH * 25.0 - uTime * (flowSpeed * 1.45) * flowDir - vUv.x * 6.28318 + cos(uTime * 2.3) * 0.85);
            float swirl = 0.5 + 0.5 * (waveA * 0.62 + waveB * 0.38);
            float ribbon = pow(swirl, 2.0);

            // Deep purply-black ink palette: obsidian base -> dark plum -> vivid violet current highlight
            vec3 colVoid   = vec3(0.022, 0.008, 0.052);
            vec3 colPlum   = vec3(0.125, 0.035, 0.255);
            vec3 colViolet = vec3(0.385, 0.145, 0.675);

            float depthT = clamp(fillH * 0.72 + (1.0 - wallT) * 0.28, 0.0, 1.0);
            vec3 liquidCol = mix(colVoid, colPlum, depthT * 0.78 + ribbon * 0.42);
            liquidCol = mix(liquidCol, colViolet, ribbon * (0.28 + 0.32 * max(uRecharging, uPriming)));

            // Rising luminous refill animation bar sweeping bottom -> surface during recharge
            float refillSpan = max(0.08, surface);
            float refillPos = fract(uPhase) * (refillSpan + 0.16) - 0.08;
            float refillBar = exp(-pow((fillH - refillPos) / 0.085, 2.0)) * uRecharging;
            liquidCol += vec3(0.46, 0.18, 0.82) * (refillBar * 0.65);

            // Cylindrical glass tube shading + specular reflection streak on left wall
            float cylShade = 1.0 - 0.34 * pow(wallT, 2.2);
            float glassStreak = exp(-pow((vUv.x - 0.24) / 0.09, 2.0)) * 0.16;

            // Luminous purple meniscus lip right at liquid surface
            float distFromSurf = max(0.0, surface - fillH);
            float meniscusGlow = exp(-pow(distFromSurf / 0.042, 2.0)) * (0.55 + 0.38 * max(uRecharging, max(uPriming, uSpraying)));

            vec3 litCol = liquidCol * cylShade + vec3(0.74, 0.46, 0.99) * (meniscusGlow * 0.80) + vec3(0.88, 0.82, 1.0) * glassStreak;
            float outAlpha = clamp(uAlpha, 0.0, 1.0) * boxMask * fluidMask;

            gl_FragColor = vec4(clamp(litCol, 0.0, 1.0) * outAlpha, outAlpha);
        }
    `;
    const _DB_GAUGE_FRAG = `
        precision highp float;
        varying vec2 vUv;
        uniform float uCharge;
        uniform float uTime;
        uniform float uAlpha;
        uniform float uDenyFlash;
        uniform float uCharging;
        uniform vec2 uSize;

        float sdBox(vec2 p, vec2 halfSize) {
            vec2 q = abs(p) - halfSize;
            return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
        }

        void main() {
            float charge = clamp(uCharge, 0.0, 1.0);
            if (charge <= 0.002 || uAlpha <= 0.001) {
                gl_FragColor = vec4(0.0);
                return;
            }

            vec2 pxPos = (vUv - 0.5) * uSize;
            vec2 halfSize = uSize * 0.5 - vec2(0.8);
            float dist = sdBox(pxPos, halfSize);
            float boxMask = smoothstep(0.5, -0.5, dist);
            if (boxMask <= 0.001) {
                gl_FragColor = vec4(0.0);
                return;
            }

            float meniscusCurve = (0.5 - abs(vUv.y - 0.5)) * 0.012;
            float fillEdge = charge + meniscusCurve;
            float pxStep = 1.25 / max(1.0, uSize.x);
            float fillMask = smoothstep(fillEdge + pxStep, fillEdge - pxStep, vUv.x);
            if (fillMask <= 0.001) {
                gl_FragColor = vec4(0.0);
                return;
            }

            // Blended XP-bar lime green -> yellow -> red gradient
            vec3 colGreen = vec3(0.518, 0.800, 0.086);   // #84cc16 (XP bar bg-lime-500)
            vec3 colYellow = vec3(0.980, 0.800, 0.082);  // #facc15
            vec3 colRed = vec3(0.937, 0.267, 0.267);     // #ef4444

            float tYellow = smoothstep(0.36, 0.58, vUv.x);
            float tRed = smoothstep(0.70, 0.90, vUv.x);
            vec3 baseCol = mix(colGreen, colYellow, tYellow);
            baseCol = mix(baseCol, colRed, tRed);

            // Smooth rising energy fuel gauge plasma flow toward fill tip
            float flowSpeed = mix(2.6, 5.2, uCharging);
            float waveA = sin(vUv.x * 22.0 - uTime * flowSpeed + sin(vUv.y * 6.28318 + uTime * 2.2) * 1.15);
            float waveB = sin(vUv.x * 38.0 - uTime * (flowSpeed * 1.45) - vUv.y * 4.5);
            float energyRipple = 0.5 + 0.5 * (waveA * 0.65 + waveB * 0.35);
            float surgeBand = pow(energyRipple, 2.0) * 0.24;

            float vDist = abs(vUv.y - 0.5) * 2.0;
            float coreGlow = (1.0 - vDist * vDist) * 0.14;
            float topSheen = smoothstep(0.42, 0.14, vUv.y) * 0.16;

            float distFromFront = max(0.0, fillEdge - vUv.x);
            float frontGlow = exp(-pow(distFromFront / 0.045, 2.0)) * (0.28 + 0.15 * uCharging);

            vec3 litCol = baseCol * (0.90 + surgeBand + coreGlow) + vec3(1.0) * (topSheen + frontGlow * 0.55);
            if (uDenyFlash > 0.001) {
                litCol = mix(litCol, colRed, clamp(uDenyFlash * 0.65, 0.0, 0.65));
            }

            float bodyAlpha = clamp(0.76 + surgeBand * 0.20 + frontGlow * 0.18, 0.0, 0.92);
            float outAlpha = clamp(uAlpha, 0.0, 1.0) * boxMask * fillMask * bodyAlpha;

            gl_FragColor = vec4(clamp(litCol, 0.0, 1.0) * outAlpha, outAlpha);
        }
    `;

    function _smoothstep(edge0, edge1, x) {
        const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
        return t * t * (3 - 2 * t);
    }

    function _sampleDbGaugeColorHex(u) {
        const tY = _smoothstep(0.36, 0.58, u);
        const tR = _smoothstep(0.70, 0.90, u);
        let r = 132 + (250 - 132) * tY;
        let g = 204 + (204 - 204) * tY;
        let b = 22 + (21 - 22) * tY;
        r = r + (239 - r) * tR;
        g = g + (68 - g) * tR;
        b = b + (68 - b) * tR;
        return ((Math.round(r) & 255) << 16) | ((Math.round(g) & 255) << 8) | (Math.round(b) & 255);
    }

    const _dbLayoutScratch = {
        x: 0,
        y: 0,
        barAlpha: 0,
        contentAlpha: 0,
        charge: 0,
        isDenyShaking: false,
        denyFlash: 0,
        isCharging: 0
    };

    function calculateWhaleBoxSize(ent) {
        if (!ent) return 544;
        if (ent.isMothership) return 1280;

        const nodeCount = (ent.nodes && ent.nodes.length) ? ent.nodes.length : (ent.maxTargetSegments || (ent.level ? 11 + ent.level : 12));
        const segDist = ent.segmentDist || (typeof advSegmentSpacing !== 'undefined' ? advSegmentSpacing : 11);
        const baseWidth = ent.baseWidth || 28;
        const tuskLen = ent.tuskLength || (typeof advBaseTuskLen !== 'undefined' ? advBaseTuskLen : 42);

        // Spine reach from head (node 0) to furthest tail fluke tip, plus fins and curvature margin
        const spineReach = (nodeCount + 2.0) * segDist + (baseWidth * 2.2);
        const tuskReach = (tuskLen * 1.2) + (baseWidth * 1.5);
        const maxReach = Math.max(spineReach, tuskReach, baseWidth * 3.0);

        // Box size must have maxReach on each side of head with safety margin, rounded to multiple of 32
        const boxHalf = Math.ceil((maxReach + 32) / 16) * 16;
        let needed = Math.max(544, boxHalf * 2);
        needed = Math.ceil(needed / 32) * 32;
        return Math.min(2048, needed);
    }

    class PixiEntityManager {
        constructor(whaleLayer, shadowLayer, ragdollLayer, particleGraphics, dpr = 1) {
            this.whaleLayer = whaleLayer;
            this.shadowLayer = shadowLayer;
            this.ragdollLayer = ragdollLayer;
            this.particleGraphics = particleGraphics;
            this.dpr = dpr;

            this.activeWhaleCaches = new Map();     // ent -> cache
            this.activeDepositCaches = new Map();   // dep -> cache
            this.activeMineCaches = new Map();      // mine -> cache
            this._fallbackRagdollCaches = new Map();
            this._tempShadowNodes = [];
            this._seenEntities = new Set();
            this._seenDeposits = new Set();
            this._seenMines = new Set();
            this._pruneScratch = [];
            this._pruneWhaleCb = (cache, ent) => {
                if (!this._seenEntities.has(ent) || ent.isDead) this._pruneScratch.push(ent);
            };
            this._pruneDepositCb = (cache, dep) => {
                if (!this._seenDeposits.has(dep) || dep.isDead || (dep.amount !== undefined && dep.amount <= 0)) this._pruneScratch.push(dep);
            };
            this._pruneMineCb = (cache, mine) => {
                if (!this._seenMines.has(mine) || mine.isDead || mine.isExploded) this._pruneScratch.push(mine);
            };

            const RagdollClass = PixiRagdollManager || (typeof root !== 'undefined' && root.PixiRagdollManager);
            const MeshClass = PixiWhaleMeshRenderer || (typeof root !== 'undefined' && root.PixiWhaleMeshRenderer) || (typeof window !== 'undefined' && window.PixiWhaleMeshRenderer);
            this.meshRenderer = MeshClass ? new MeshClass() : null;
            this.ragdollManager = RagdollClass ? new RagdollClass(ragdollLayer, shadowLayer, dpr, this.meshRenderer) : null;
            this.nativeMeshWhalesRendered = 0;
            this.canvasCropWhalesRendered = 0;
            this.PixiGraphicsAdapter = PixiGraphicsAdapter || (typeof root !== 'undefined' && root.PixiGraphicsAdapter) || (typeof window !== 'undefined' && window.PixiGraphicsAdapter);

            this.hudGraphics = null;
            this._ownedHudGraphics = null;
            this._hasVectorHudContent = false;
            this.hudSpriteContainer = null;
            this._hudSpritePool = null;
            this._hudTextures = null;
            this.dbHudContainer = null;
            this._dbGaugeProgram = null;
            this._dbGaugeGeom = null;
            this._inkTankProgram = null;
            this._inkTankGeom = null;
            if (typeof PIXI !== 'undefined' && this.whaleLayer && typeof this.whaleLayer.addChild === 'function') {
                if (PIXI.Container && PixiUtils && typeof PixiUtils.createSpritePool === 'function') {
                    this.hudSpriteContainer = new PIXI.Container();
                    this.whaleLayer.addChild(this.hudSpriteContainer);
                    this._hudSpritePool = PixiUtils.createSpritePool(this.hudSpriteContainer);
                }
                if (PIXI.Container) {
                    this.dbHudContainer = new PIXI.Container();
                    this.whaleLayer.addChild(this.dbHudContainer);
                }
                this.hudGraphics = new PIXI.Graphics();
                this._ownedHudGraphics = this.hudGraphics;
                this.whaleLayer.addChild(this.hudGraphics);
            }

            // Hardware-accelerated graphics for naval mine chain anchors & shadows
            this.mineChainShadowGraphics = null;
            if (typeof PIXI !== 'undefined' && this.shadowLayer && typeof this.shadowLayer.addChild === 'function') {
                this.mineChainShadowGraphics = new PIXI.Graphics();
                this.shadowLayer.addChild(this.mineChainShadowGraphics);
            }

            this.mineChainGraphics = null;
            if (typeof PIXI !== 'undefined' && this.whaleLayer && typeof this.whaleLayer.addChild === 'function') {
                this.mineChainGraphics = new PIXI.Graphics();
                if (typeof this.whaleLayer.addChildAt === 'function') {
                    this.whaleLayer.addChildAt(this.mineChainGraphics, 0);
                } else {
                    this.whaleLayer.addChild(this.mineChainGraphics);
                }
            }

            // Dedicated hardware-accelerated graphics for speed-proportional whale dash blur & shadow trailing
            this.dashBlurGraphics = null;
            if (typeof PIXI !== 'undefined' && this.whaleLayer && typeof this.whaleLayer.addChild === 'function') {
                this.dashBlurGraphics = new PIXI.Graphics();
                if (typeof this.whaleLayer.addChildAt === 'function') {
                    this.whaleLayer.addChildAt(this.dashBlurGraphics, 0);
                } else {
                    this.whaleLayer.addChild(this.dashBlurGraphics);
                }
            }

            this.dashBlurShadowGraphics = null;
            if (typeof PIXI !== 'undefined' && this.shadowLayer && typeof this.shadowLayer.addChild === 'function') {
                this.dashBlurShadowGraphics = new PIXI.Graphics();
                if (typeof this.shadowLayer.addChildAt === 'function') {
                    this.shadowLayer.addChildAt(this.dashBlurShadowGraphics, 0);
                } else {
                    this.shadowLayer.addChild(this.dashBlurShadowGraphics);
                }
            }
            this._ghostDistances = [14, 28, 44];
            this._ghostAlphas = [0.42, 0.26, 0.14];
            this._shadowGhostDist = [14, 28];
            this._shadowGhostAlpha = [0.25, 0.12];
            this._hasDashBlurContent = false;
        }

        _ensureHudTextures() {
            if (this._hudTextures) return this._hudTextures;
            if (typeof PIXI === 'undefined' || !PIXI.Graphics || !PixiUtils || !PixiUtils.getRenderer || !PixiUtils.getRenderer()) {
                return null;
            }
            const solid = (typeof PixiUtils.createSolidTexture === 'function') ? PixiUtils.createSolidTexture(4, 4, 255, 255, 255, 255) : null;
            if (!solid || typeof PixiUtils.bakeGraphicsTexture !== 'function') return null;

            const aa = 2;
            const gSq = new PIXI.Graphics();
            gSq.lineStyle(1.5, 0xffffff, 1.0);
            gSq.drawRect(2, 2, 10, 10);
            const squareFrame = PixiUtils.bakeGraphicsTexture(gSq, 14 * aa, 14 * aa, 0, 0, aa, aa);

            const gSqBar = new PIXI.Graphics();
            gSqBar.lineStyle(2.0, 0xffffff, 1.0);
            gSqBar.drawRect(2, 2, 6, 44);
            const squidEnergyFrame = PixiUtils.bakeGraphicsTexture(gSqBar, 10 * aa, 48 * aa, 0, 0, aa, aa);

            const gHb = new PIXI.Graphics();
            gHb.lineStyle(1.0, 0xffffff, 1.0);
            gHb.beginFill(0x000000, 0.75);
            gHb.drawRect(2, 2, 56, 8);
            gHb.endFill();
            const healthBg = PixiUtils.bakeGraphicsTexture(gHb, 60 * aa, 12 * aa, 0, 0, aa, aa);

            const gTc = new PIXI.Graphics();
            gTc.lineStyle(0);
            gTc.beginFill(0x0f172a, 0.75);
            if (typeof gTc.drawRoundedRect === 'function') gTc.drawRoundedRect(5, 9, 14, 38, 2.0);
            else gTc.drawRect(5, 9, 14, 38);
            gTc.endFill();
            const tankChamberBg = PixiUtils.bakeGraphicsTexture(gTc, 24 * aa, 56 * aa, 0, 0, aa, aa);

            const gTo = new PIXI.Graphics();
            const px = 5, py = 3, tankW = 14, tankH = 50, capH = 6, capW = 19, chamberH = 38;
            gTo.lineStyle(1.5, 0x090d16, 1.0);
            if (typeof gTo.drawRoundedRect === 'function') gTo.drawRoundedRect(px, py + capH, tankW, chamberH, 2.0);
            else gTo.drawRect(px, py + capH, tankW, chamberH);
            gTo.lineStyle(1.4, 0x090d16, 1.0);
            gTo.beginFill(0x1e293b, 1.0);
            if (typeof gTo.drawRoundedRect === 'function') {
                gTo.drawRoundedRect(px - 2.5, py, capW, capH, 2.5);
                gTo.drawRoundedRect(px - 2.5, py + tankH - capH, capW, capH, 2.5);
            } else {
                gTo.drawRect(px - 2.5, py, capW, capH);
                gTo.drawRect(px - 2.5, py + tankH - capH, capW, capH);
            }
            gTo.endFill();
            gTo.lineStyle(1.0, 0x334155, 1.0);
            gTo.moveTo(px - 0.5, py + 1.2);
            gTo.lineTo(px + capW - 4.5, py + 1.2);
            gTo.lineStyle(1.1, 0xfdba74, 0.85);
            for (let t = 1; t <= 3; t++) {
                const tickY = py + capH + chamberH * (t / 4);
                gTo.moveTo(px + 1.2, tickY);
                gTo.lineTo(px + 4.8, tickY);
            }
            gTo.lineStyle(1.0, 0xffffff, 0.40);
            gTo.moveTo(px + tankW - 2.5, py + capH + 3);
            gTo.lineTo(px + tankW - 2.5, py + tankH - capH - 3);
            const tankOverlay = PixiUtils.bakeGraphicsTexture(gTo, 24 * aa, 56 * aa, 0, 0, aa, aa);

            // Dodgeball XP-styled horizontal square-edged gauge backdrop + crisp white border/ticks (tinted black or deny-red)
            const dbPad = _DB_BAR_TEX_PAD;
            const dbTexW = _DB_BAR_W + dbPad * 2;
            const dbTexH = _DB_BAR_H + dbPad * 2;

            const gDbBg = new PIXI.Graphics();
            gDbBg.lineStyle(0);
            gDbBg.beginFill(0xffffff, 1.0);
            gDbBg.drawRect(dbPad, dbPad, _DB_BAR_W, _DB_BAR_H);
            gDbBg.endFill();
            const dbGaugeBg = PixiUtils.bakeGraphicsTexture(gDbBg, dbTexW * aa, dbTexH * aa, 0, 0, aa, aa);

            const gDbFrm = new PIXI.Graphics();
            gDbFrm.lineStyle(1.2, 0xffffff, 0.85);
            for (let t = 1; t <= 9; t++) {
                const tx = dbPad + _DB_BAR_W * (t * 0.1);
                const tickLen = (t === 5 || t === 8) ? (_DB_BAR_H * 0.48) : (_DB_BAR_H * 0.34);
                gDbFrm.moveTo(tx, dbPad + 1.0);
                gDbFrm.lineTo(tx, dbPad + 1.0 + tickLen);
            }
            gDbFrm.lineStyle(2.0, 0xffffff, 1.0);
            gDbFrm.drawRect(dbPad, dbPad, _DB_BAR_W, _DB_BAR_H);
            const dbGaugeFrame = PixiUtils.bakeGraphicsTexture(gDbFrm, dbTexW * aa, dbTexH * aa, 0, 0, aa, aa);

            // Squid Ink Tank battery-styled glass chamber backdrop + frame/caps overlay (purply-black fluid tank)
            const inkPx = _INK_TANK_TEX_PAD_X;
            const inkPy = _INK_TANK_TEX_PAD_Y;
            const inkW = _INK_TANK_W;
            const inkH = _INK_TANK_H;
            const inkTexW = Math.ceil((inkW + inkPx * 2) * aa);
            const inkTexH = Math.ceil((inkH + inkPy * 2) * aa);

            const gInkBg = new PIXI.Graphics();
            gInkBg.lineStyle(0);
            gInkBg.beginFill(0x0f172a, 0.52);
            gInkBg.drawRect(inkPx, inkPy, inkW, inkH);
            gInkBg.endFill();
            gInkBg.beginFill(0xe0f2fe, 0.14);
            gInkBg.drawRect(inkPx + 1.1, inkPy + 1.4, inkW - 2.2, inkH - 2.8);
            gInkBg.endFill();
            const inkTankBg = PixiUtils.bakeGraphicsTexture(gInkBg, inkTexW, inkTexH, 0, 0, aa, aa);

            const gInkFrm = new PIXI.Graphics();
            const sx = inkW / 16.0;
            const sy = inkH / 54.0;
            // Measurement tick marks on left wall
            gInkFrm.lineStyle(1.3, 0x0f172a, 1.0);
            gInkFrm.moveTo(inkPx + 1.0 * sx, inkPy + inkH * 0.25);
            gInkFrm.lineTo(inkPx + 5.0 * sx, inkPy + inkH * 0.25);
            gInkFrm.moveTo(inkPx + 1.0 * sx, inkPy + inkH * 0.50);
            gInkFrm.lineTo(inkPx + 5.0 * sx, inkPy + inkH * 0.50);
            gInkFrm.moveTo(inkPx + 1.0 * sx, inkPy + inkH * 0.75);
            gInkFrm.lineTo(inkPx + 5.0 * sx, inkPy + inkH * 0.75);
            // Glass specular highlights
            gInkFrm.lineStyle(0);
            gInkFrm.beginFill(0xffffff, 0.20);
            gInkFrm.drawRect(inkPx + 2.2 * sx, inkPy + 3.2 * sy, 2.2 * sx, inkH - 6.4 * sy);
            gInkFrm.endFill();
            gInkFrm.lineStyle(1.0, 0xffffff, 0.34);
            gInkFrm.moveTo(inkPx + inkW - 2.2 * sx, inkPy + 3.2 * sy);
            gInkFrm.lineTo(inkPx + inkW - 2.2 * sx, inkPy + inkH - 3.2 * sy);
            // Outer glass border
            gInkFrm.lineStyle(2.0, 0x000000, 1.0);
            gInkFrm.drawRect(inkPx, inkPy, inkW, inkH);
            // Battery top & bottom dark caps + terminal nub
            gInkFrm.lineStyle(1.1, 0x000000, 1.0);
            gInkFrm.beginFill(0x111827, 1.0);
            gInkFrm.drawRect(inkPx - 1.1 * sx, inkPy + inkH - 4.8 * sy, inkW + 2.2 * sx, 5.2 * sy);
            gInkFrm.drawRect(inkPx - 1.1 * sx, inkPy - 1.8 * sy, inkW + 2.2 * sx, 4.6 * sy);
            gInkFrm.drawRect(inkPx + inkW * 0.5 - 3.6 * sx, inkPy - 4.8 * sy, 7.2 * sx, 3.2 * sy);
            gInkFrm.endFill();
            // Metallic cap lip highlights
            gInkFrm.lineStyle(1.0, 0x94a3b8, 0.50);
            gInkFrm.moveTo(inkPx + 0.5 * sx, inkPy - 0.5 * sy);
            gInkFrm.lineTo(inkPx + inkW - 0.5 * sx, inkPy - 0.5 * sy);
            gInkFrm.moveTo(inkPx + 0.5 * sx, inkPy + inkH - 3.6 * sy);
            gInkFrm.lineTo(inkPx + inkW - 0.5 * sx, inkPy + inkH - 3.6 * sy);
            const inkTankFrame = PixiUtils.bakeGraphicsTexture(gInkFrm, inkTexW, inkTexH, 0, 0, aa, aa);

            this._hudTextures = { solid, squareFrame, squidEnergyFrame, healthBg, tankChamberBg, tankOverlay, dbGaugeBg, dbGaugeFrame, inkTankBg, inkTankFrame };
            return this._hudTextures;
        }

        _ensureInkTankShaderResources() {
            if (this._inkTankProgram && this._inkTankGeom) return true;
            if (typeof PIXI === 'undefined' || !PIXI.Program || !PIXI.Shader || !PIXI.Geometry || !PIXI.Mesh) {
                return false;
            }
            try {
                if (!this._inkTankProgram) {
                    this._inkTankProgram = new PIXI.Program(_DB_GAUGE_VERT, _INK_TANK_FRAG);
                }
                if (!this._inkTankGeom) {
                    this._inkTankGeom = new PIXI.Geometry()
                        .addAttribute('aVertexPosition', new Float32Array([0, 0, _INK_TANK_W, 0, _INK_TANK_W, _INK_TANK_H, 0, _INK_TANK_H]), 2)
                        .addAttribute('aTextureCoord', new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)
                        .addIndex([0, 1, 2, 0, 2, 3]);
                }
                return Boolean(this._inkTankProgram && this._inkTankGeom);
            } catch (e) {
                return false;
            }
        }

        _ensureDbGaugeShaderResources() {
            if (this._dbGaugeProgram && this._dbGaugeGeom) return true;
            if (typeof PIXI === 'undefined' || !PIXI.Program || !PIXI.Shader || !PIXI.Geometry || !PIXI.Mesh) {
                return false;
            }
            try {
                if (!this._dbGaugeProgram) {
                    this._dbGaugeProgram = new PIXI.Program(_DB_GAUGE_VERT, _DB_GAUGE_FRAG);
                }
                if (!this._dbGaugeGeom) {
                    this._dbGaugeGeom = new PIXI.Geometry()
                        .addAttribute('aVertexPosition', new Float32Array([0, 0, _DB_BAR_W, 0, _DB_BAR_W, _DB_BAR_H, 0, _DB_BAR_H]), 2)
                        .addAttribute('aTextureCoord', new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)
                        .addIndex([0, 1, 2, 0, 2, 3]);
                }
                return Boolean(this._dbGaugeProgram && this._dbGaugeGeom);
            } catch (e) {
                return false;
            }
        }

        _destroyWhaleCacheExtras(cache) {
            if (!cache) return;
            if (cache.dazedStarSprites) {
                for (let i = 0; i < cache.dazedStarSprites.length; i++) {
                    const sp = cache.dazedStarSprites[i];
                    if (sp) {
                        if (this.whaleLayer && typeof this.whaleLayer.removeChild === 'function') this.whaleLayer.removeChild(sp);
                        if (typeof sp.destroy === 'function') sp.destroy({ children: true, texture: false, baseTexture: false });
                    }
                }
                cache.dazedStarSprites = null;
            }
            if (cache.harpoonBadgeSprite) {
                if (this.whaleLayer && typeof this.whaleLayer.removeChild === 'function') this.whaleLayer.removeChild(cache.harpoonBadgeSprite);
                if (typeof cache.harpoonBadgeSprite.destroy === 'function') cache.harpoonBadgeSprite.destroy({ children: true, texture: false, baseTexture: false });
                cache.harpoonBadgeSprite = null;
            }
            if (cache.squidGraphics) {
                if (this.whaleLayer && typeof this.whaleLayer.removeChild === 'function') this.whaleLayer.removeChild(cache.squidGraphics);
                if (typeof cache.squidGraphics.destroy === 'function') cache.squidGraphics.destroy({ children: true });
                cache.squidGraphics = null;
            }
            if (cache.dbGroup) {
                const p = cache.dbGroup.parent || this.dbHudContainer || this.whaleLayer;
                if (p && typeof p.removeChild === 'function') p.removeChild(cache.dbGroup);
                if (typeof cache.dbGroup.destroy === 'function') cache.dbGroup.destroy({ children: true, texture: false, baseTexture: false });
                cache.dbGroup = null;
                cache.dbBgSprite = null;
                cache.dbGaugeMesh = null;
                cache.dbFrameSprite = null;
            }
            if (cache.inkGroup) {
                const p = cache.inkGroup.parent || this.dbHudContainer || this.whaleLayer;
                if (p && typeof p.removeChild === 'function') p.removeChild(cache.inkGroup);
                if (typeof cache.inkGroup.destroy === 'function') cache.inkGroup.destroy({ children: true, texture: false, baseTexture: false });
                cache.inkGroup = null;
                cache.inkBgSprite = null;
                cache.inkFluidMesh = null;
                cache.inkFrameSprite = null;
            }
        }

        get activeRagdollCaches() {
            return this.ragdollManager ? this.ragdollManager.activeRagdollCaches : this._fallbackRagdollCaches;
        }

        setDpr(dpr) {
            this.dpr = dpr;
            if (this.ragdollManager) this.ragdollManager.setDpr(dpr);
        }

        updateWhales(camera, width, height) {
            if (typeof entities === 'undefined' || !entities) return;
            this.frameCounter = ((this.frameCounter || 0) + 1) % 60;
            const pad = 240;
            const viewL = camera.x - pad;
            const viewR = camera.x + width + pad;
            const viewT = camera.y - pad;
            const viewB = camera.y + height + pad;

            const hudTex = (this.hudGraphics === this._ownedHudGraphics && this._hudSpritePool) ? this._ensureHudTextures() : null;
            const useHudSprites = Boolean(hudTex && PixiUtils && PixiUtils.acquirePooledSprite);
            if (this.hudGraphics && this._hasVectorHudContent) {
                this.hudGraphics.clear();
                this._hasVectorHudContent = false;
            } else if (!useHudSprites && this.hudGraphics) {
                this.hudGraphics.clear();
            }
            if (useHudSprites && PixiUtils.beginSpritePool) {
                PixiUtils.beginSpritePool(this._hudSpritePool);
            } else if (this._hudSpritePool && PixiUtils && PixiUtils.beginSpritePool && PixiUtils.endSpritePool) {
                PixiUtils.beginSpritePool(this._hudSpritePool);
                PixiUtils.endSpritePool(this._hudSpritePool);
            }
            const gaugeTime = (Date.now() % 1000000) * 0.001;
            if (this._hasDashBlurContent) {
                if (this.dashBlurGraphics) this.dashBlurGraphics.clear();
                if (this.dashBlurShadowGraphics) this.dashBlurShadowGraphics.clear();
                this._hasDashBlurContent = false;
            }

            const seenEntities = this._seenEntities;
            seenEntities.clear();
            this.nativeMeshWhalesRendered = 0;
            this.canvasCropWhalesRendered = 0;
            const totalWhales = entities.length;
            if (this.meshRenderer && typeof this.meshRenderer.beginBatchedShadows === 'function') {
                this.meshRenderer.beginBatchedShadows(this.shadowLayer, this.whaleLayer);
            }
            const wc = (this.whaleLayer && this.whaleLayer.parent && this.whaleLayer.parent.parent) ? this.whaleLayer.parent.parent : null;
            const camZoom = (wc && wc.scale) ? wc.scale.x : ((camera && camera.zoom) ? camera.zoom : 1.0);
            const camOffX = wc ? wc.x : -(camera ? camera.x : 0);
            const camOffY = wc ? wc.y : -(camera ? camera.y : 0);
            const glowLayer = (this.meshRenderer && this.meshRenderer._whaleGlowLayer) ? this.meshRenderer._whaleGlowLayer : this.whaleLayer;

            for (let i = 0; i < totalWhales; i++) {
                const ent = entities[i];
                if (ent.isDead) continue;
                seenEntities.add(ent);

                const isVisible = (ent.x >= viewL && ent.x <= viewR && ent.y >= viewT && ent.y <= viewB);

                let cache = this.activeWhaleCaches.get(ent);
                const neededBoxSize = calculateWhaleBoxSize(ent);
                const targetDpr = Math.min(1.0, this.dpr || 1);

                // Dynamic Box Sizing & DPR Sync: If whale grows, levels up, or DPR changes, rebuild cache cleanly
                if (cache && (cache.boxSize < neededBoxSize || cache.canvasDpr !== targetDpr)) {
                    if (this.meshRenderer) this.meshRenderer.destroyNativeWhale(cache, this.whaleLayer, this.shadowLayer);
                    this._destroyWhaleCacheExtras(cache);
                    if (cache.shieldSprite) {
                        const spParent = cache.shieldSprite.parent || this.whaleLayer;
                        if (spParent && typeof spParent.removeChild === 'function') {
                            spParent.removeChild(cache.shieldSprite);
                        }
                        if (typeof cache.shieldSprite.destroy === 'function') {
                            cache.shieldSprite.destroy({ children: true, texture: false, baseTexture: false });
                        }
                        cache.shieldSprite = null;
                    }
                    if (cache.nameEl) {
                        if (cache.nameEl.parentNode) cache.nameEl.parentNode.removeChild(cache.nameEl);
                        cache.nameEl = null;
                    }
                    this.activeWhaleCaches.delete(ent);
                    cache = null;
                }

                if (!cache) {
                    const boxSize = neededBoxSize;
                    const canvasDpr = Math.min(1.0, this.dpr || 1);
                    cache = {
                        boxSize,
                        canvasDpr,
                        shieldSprite: null,
                        nativeGroup: null,
                        nameEl: null,
                        _lastTagText: '',
                        _nameVisible: false,
                        shieldGlowFilter: null,
                        _shieldFilterArray: null
                    };
                    this.activeWhaleCaches.set(ent, cache);
                }

                if (!isVisible) {
                    if (cache.shieldSprite) cache.shieldSprite.visible = false;
                    if (cache.nameEl && cache._nameVisible) {
                        cache.nameEl.style.display = 'none';
                        cache._nameVisible = false;
                    }
                    if (cache.harpoonBadgeSprite) cache.harpoonBadgeSprite.visible = false;
                    const thrownOff = ent.lastThrownDodgeball || ent.lastThrownItem;
                    const thrownOnScreen = Boolean(
                        thrownOff && !thrownOff.isDead &&
                        (ent.dodgeballBarFade && ent.dodgeballBarFade > 0.001) &&
                        thrownOff.x >= viewL && thrownOff.x <= viewR &&
                        thrownOff.y >= viewT && thrownOff.y <= viewB
                    );
                    if (thrownOnScreen) {
                        this._syncDodgeballGaugeForCache(cache, ent, hudTex, useHudSprites, gaugeTime);
                    } else if (cache.dbGroup) {
                        cache.dbGroup.visible = false;
                    }
                    if (cache.dazedStarSprites) {
                        for (let si = 0; si < cache.dazedStarSprites.length; si++) {
                            if (cache.dazedStarSprites[si]) cache.dazedStarSprites[si].visible = false;
                        }
                    }
                    if (this.meshRenderer) this.meshRenderer.hideNativeWhale(cache);
                    if (cache.squidGraphics) cache.squidGraphics.visible = false;
                    if (cache.inkGroup) cache.inkGroup.visible = false;
                    continue;
                }

                // 3D Z-Elevation Curves (Breach, Dip, Duck, Rise) - Toned down by 50%
                let breachZ = 0;
                let dashDip = 0;
                let duckZ = 0;
                let retractRise = 0;
                const dashDur = (typeof advDashDuration !== 'undefined') ? advDashDuration : 0.45;

                if (ent.isDashing) {
                    const dashElapsed = dashDur - ent.dashTimer;
                    const p = Math.max(0, Math.min(1.0, dashElapsed / dashDur));
                    const pSmooth = p * p * (3.0 - 2.0 * p);
                    breachZ = Math.sin(pSmooth * Math.PI) * 0.11;
                } else if (ent.dashSettleTimer > 0) {
                    const s = Math.max(0, Math.min(1.0, ent.dashSettleTimer / (typeof advDashSettleDuration !== 'undefined' ? advDashSettleDuration : 0.28)));
                    const sSmooth = s * s * (3.0 - 2.0 * s);
                    dashDip = -0.03 * Math.sin(sSmooth * Math.PI);
                }

                if (ent.isRetracting) {
                    const pr = Math.max(0, Math.min(1.0, (dashDur - ent.retractTimer) / dashDur));
                    const prSmooth = pr * pr * (3.0 - 2.0 * pr);
                    duckZ = -0.03 * Math.sin(prSmooth * Math.PI);
                } else if (ent.retractSettleTimer > 0) {
                    const sr = Math.max(0, Math.min(1.0, ent.retractSettleTimer / (typeof advRetractSettleDuration !== 'undefined' ? advRetractSettleDuration : 0.28)));
                    const srSmooth = sr * sr * (3.0 - 2.0 * sr);
                    retractRise = +0.025 * Math.sin(srSmooth * Math.PI);
                }

                const total3DScale = Math.max(0.75, 1.0 + breachZ + dashDip + duckZ + retractRise);

                // Shared Hardware Shadow Projection math
                const arenaCenter = (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3000) * 0.5;
                const radialDriftX = (ent.x - arenaCenter) * 0.0035;
                const radialDriftY = (ent.y - arenaCenter) * 0.0035;
                const baseShadX = radialDriftX;
                const baseShadY = 8.0 + radialDriftY;

                let breach = 0;
                let dashDipVal = 0;
                if (ent.isDashing) {
                    const dashElapsed = dashDur - ent.dashTimer;
                    const p = Math.max(0, Math.min(1.0, dashElapsed / dashDur));
                    const pSmooth = p * p * (3.0 - 2.0 * p);
                    breach = Math.sin(pSmooth * Math.PI) * 0.55;
                } else if (ent.dashSettleTimer > 0) {
                    const sDash = ent.dashSettleTimer / (typeof advDashSettleDuration !== 'undefined' ? advDashSettleDuration : 0.28);
                    const s = Math.max(0, Math.min(1.0, sDash));
                    const sSmooth = s * s * (3.0 - 2.0 * s);
                    dashDipVal = -0.15 * Math.sin(sSmooth * Math.PI);
                }

                let duck = 0;
                let rise = 0;
                if (ent.isRetracting) {
                    const pr = Math.max(0, Math.min(1.0, (dashDur - ent.retractTimer) / dashDur));
                    const prSmooth = pr * pr * (3.0 - 2.0 * pr);
                    duck = -0.35 * Math.sin(prSmooth * Math.PI);
                } else if (ent.retractSettleTimer > 0) {
                    const srRet = ent.retractSettleTimer / (typeof advRetractSettleDuration !== 'undefined' ? advRetractSettleDuration : 0.28);
                    const sr = Math.max(0, Math.min(1.0, srRet));
                    const srSmooth = sr * sr * (3.0 - 2.0 * sr);
                    rise = +0.10 * Math.sin(srSmooth * Math.PI);
                }

                const elevFactor = Math.max(0.15, 1.0 + breach + dashDipVal + duck + rise);
                const sunElevOffset = 8.0 * (elevFactor - 1.0);
                const finalShadX = baseShadX + (sunElevOffset * 0.25);
                const finalShadY = baseShadY + sunElevOffset;

                const gOpacity = (typeof globalShadowOpacity !== 'undefined' ? globalShadowOpacity : 0.45);
                const shadAlpha = Math.max(0.05, Math.min(0.65, (gOpacity * 0.72) / Math.sqrt(elevFactor)));
                const shadScale = Math.max(0.70, (1.0 + 0.12 * (elevFactor - 1.0)) * total3DScale);

                const hasShield = (ent.invulnTimer > 0) || Boolean(ent.isShielded);
                const glowShieldEnabled = Boolean(typeof forcefieldGlowEnabled !== 'undefined' && forcefieldGlowEnabled);

                // 1. Native WebGL Mesh Path (100% WebGL GPU mesh & sprite pipeline) or Playable Squid Renderer
                let usedNative = false;
                if (ent.isSquid) {
                    if (this.meshRenderer) this.meshRenderer.hideNativeWhale(cache);
                    const SquidRendererCls = (typeof PixiSquidRenderer !== 'undefined') ? PixiSquidRenderer : ((typeof root !== 'undefined' && root.PixiSquidRenderer) ? root.PixiSquidRenderer : null);
                    if (SquidRendererCls && typeof PIXI !== 'undefined' && this.whaleLayer) {
                        if (!cache.squidGraphics) {
                            cache.squidGraphics = new PIXI.Graphics();
                            this.whaleLayer.addChild(cache.squidGraphics);
                        }
                        cache.squidGraphics.visible = true;
                        let sqAlpha = 1.0;
                        if (ent.isPlayer && typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled) {
                            sqAlpha *= (typeof invisibleToNpcAlpha !== 'undefined' ? invisibleToNpcAlpha : 0.50);
                        }
                        const isMenuInvuln = Boolean(ent.isPlayer && typeof isSettingsOpen === 'function' && isSettingsOpen());
                        const isInvulnFlash = ((ent.invulnTimer > 0) || (ent.isPlayer && typeof cheatInvincible !== 'undefined' && cheatInvincible) || isMenuInvuln || (ent.hitGraceTimer > 0)) && (Math.floor(Date.now() / 333) % 2 === 0);
                        if (isInvulnFlash) sqAlpha *= 0.55;
                        SquidRendererCls.drawSquidEntity(cache.squidGraphics, ent, total3DScale, finalShadX, finalShadY, shadAlpha, sqAlpha);
                    }
                } else {
                    if (cache.squidGraphics) cache.squidGraphics.visible = false;
                    if (this.meshRenderer && this.meshRenderer.canUseNativeWebGL(ent)) {
                        usedNative = this.meshRenderer.syncNativeWhale(
                            cache, ent, this.whaleLayer, this.shadowLayer,
                            total3DScale, finalShadX, finalShadY, shadAlpha, shadScale,
                            hasShield, glowShieldEnabled
                        );
                    }

                    if (usedNative) {
                        this.nativeMeshWhalesRendered++;
                    } else if (this.meshRenderer) {
                        this.meshRenderer.hideNativeWhale(cache);
                    }
                }

                // Zero-FBO Pooled Additive Forcefield Shield Glow Sprite (replaces expensive per-whale GlowFilter)
                if (hasShield && glowShieldEnabled && this.meshRenderer && this.meshRenderer.shieldAuraTexture && glowLayer) {
                    if (!cache.shieldSprite && typeof PIXI !== 'undefined') {
                        cache.shieldSprite = new PIXI.Sprite(this.meshRenderer.shieldAuraTexture);
                        cache.shieldSprite.anchor.set(0.5, 0.5);
                        if (PIXI.BLEND_MODES && PIXI.BLEND_MODES.ADD !== undefined) {
                            cache.shieldSprite.blendMode = PIXI.BLEND_MODES.ADD;
                        }
                        glowLayer.addChild(cache.shieldSprite);
                    }
                    if (cache.shieldSprite) {
                        const shieldDia = ((ent.baseWidth || 28) * 3.4) * total3DScale;
                        cache.shieldSprite.visible = true;
                        cache.shieldSprite.position.set(ent.x, ent.y);
                        cache.shieldSprite.scale.set(shieldDia / 128);
                        cache.shieldSprite.alpha = 0.72 + 0.18 * Math.sin((this.frameCounter || 0) * 0.25);
                    }
                } else if (cache.shieldSprite) {
                    cache.shieldSprite.visible = false;
                }

                // 2. Remastered Smooth-Silhouette Speed-Proportional Dash Blur in PixiJS
                const isBlurEnabled = (typeof dashBlurEffectEnabled === 'undefined' || dashBlurEffectEnabled);
                const curSpeed = Math.hypot(ent.vx, ent.vy);
                const blurMulti = isBlurEnabled ? ((typeof ent.getDashBlurMultiplier === 'function') ? ent.getDashBlurMultiplier() : (curSpeed > 100 ? Math.min(1.0, (curSpeed - 100) / 450) : 0)) : 0;
                const blurG = this.dashBlurGraphics || this.particleGraphics;

                if (blurMulti > 0.04 && ent.nodes && ent.nodes.length >= 2 && blurG) {
                    this._hasDashBlurContent = true;
                    const gOpacity = (typeof globalShadowOpacity !== 'undefined' ? globalShadowOpacity : 0.45);
                    if (ent.isSquid) {
                        const SquidRendererCls = (typeof PixiSquidRenderer !== 'undefined') ? PixiSquidRenderer : ((typeof root !== 'undefined' && root.PixiSquidRenderer) ? root.PixiSquidRenderer : null);
                        if (SquidRendererCls && typeof SquidRendererCls.drawSquidDashBlurGhosts === 'function') {
                            SquidRendererCls.drawSquidDashBlurGhosts(blurG, this.dashBlurShadowGraphics, ent, blurMulti, finalShadX, finalShadY, shadAlpha);
                        }
                    } else if (this.meshRenderer && typeof this.meshRenderer.drawDashBlurGhosts === 'function') {
                        this.meshRenderer.drawDashBlurGhosts(blurG, this.dashBlurShadowGraphics, ent, blurMulti, finalShadX, finalShadY, shadAlpha);
                    } else {
                        const dirX = curSpeed > 0.1 ? (ent.vx / curSpeed) : Math.cos(ent.angle);
                        const dirY = curSpeed > 0.1 ? (ent.vy / curSpeed) : Math.sin(ent.angle);
                        const glowCol = hexToNumber(ent.color, 0x38bdf8);
                        for (let pass = 0; pass < 3; pass++) {
                            const dist = this._ghostDistances[pass] * blurMulti;
                            const gAlpha = this._ghostAlphas[pass] * blurMulti;
                            blurG.lineStyle(0);
                            blurG.beginFill(glowCol, gAlpha * 0.55);
                            for (let n = 0; n < ent.nodes.length; n++) {
                                const node = ent.nodes[n];
                                const u = n / Math.max(1, ent.nodes.length - 1);
                                const atten = Math.max(0.18, 1.0 - 0.82 * u);
                                blurG.drawCircle(node.x - dirX * (dist * atten), node.y - dirY * (dist * atten), node.radius * (1.0 + 0.05 * (pass + 1) * atten));
                            }
                            blurG.endFill();
                        }
                    }
                    void gOpacity;
                }

                // 3. Foreground HUD Elements (Dash Squares / Fuel Tank, Dodgeball Force Bar & Hollow Conduit, Health Bars, Stars) - Zero Floor Shadow
                if (this.hudGraphics || useHudSprites) {
                    // Dash Charge Squares or Robo Fuel Tank (Always present; never hidden by Dodgeball Force Bar)
                    if (!ent.isMothership && ent.maxCharges) {
                        if (ent.isRobo) {
                            if (ent.tankFade === undefined) ent.tankFade = 1.0;
                            if (ent.tankFade > 0.001) {
                                const baseAlpha = 0.90 * ent.tankFade;
                                const ratio = Math.max(0, Math.min(1.0, (typeof ent.fuel === 'number' ? ent.fuel : (ent.chargeMeter / ent.maxCharges) * (ent.maxFuel || 70)) / (ent.maxFuel || 70)));

                                const posX = ent.x + 36;
                                const tankW = 14;
                                const tankH = 50;
                                const startY = ent.y - tankH / 2;
                                const capH = 6;
                                const capW = tankW + 5;
                                const chamberH = tankH - capH * 2;

                                const isLockout = Boolean(ent.boostLockoutTimer > 0);
                                let fuelCol;
                                const renderRatio = ratio;
                                if (isLockout) {
                                    const flashElapsed = 2.0 - ent.boostLockoutTimer;
                                    const flashCycle = Math.sin(flashElapsed * Math.PI * 2 * 3.0);
                                    fuelCol = (flashCycle > 0) ? 0xef4444 : 0xfacc15;
                                } else if (ratio > 0.25) {
                                    fuelCol = ent.isBoosting ? 0xfbbf24 : 0xf97316;
                                } else {
                                    fuelCol = 0xef4444;
                                }

                                if (useHudSprites) {
                                    const spBg = PixiUtils.acquirePooledSprite(this._hudSpritePool, hudTex.tankChamberBg);
                                    if (spBg) {
                                        spBg.anchor.set(5 / 24, 3 / 56);
                                        spBg.position.set(posX, startY);
                                        spBg.scale.set(0.5, 0.5);
                                        spBg.alpha = baseAlpha;
                                    }
                                    if (renderRatio > 0.001) {
                                        const innerW = tankW - 3;
                                        const innerH = (chamberH - 2) * renderRatio;
                                        const fuelY = startY + tankH - capH - 1 - innerH;
                                        const spFuel = PixiUtils.acquirePooledSprite(this._hudSpritePool, hudTex.solid);
                                        if (spFuel) {
                                            spFuel.anchor.set(0, 0);
                                            spFuel.position.set(posX + 1.5, fuelY);
                                            spFuel.scale.set(innerW * 0.25, innerH * 0.25);
                                            spFuel.tint = fuelCol;
                                            spFuel.alpha = baseAlpha * 0.95;
                                        }
                                    }
                                    const spOv = PixiUtils.acquirePooledSprite(this._hudSpritePool, hudTex.tankOverlay);
                                    if (spOv) {
                                        spOv.anchor.set(5 / 24, 3 / 56);
                                        spOv.position.set(posX, startY);
                                        spOv.scale.set(0.5, 0.5);
                                        spOv.alpha = baseAlpha;
                                    }
                                } else {
                                    // 1. Glass Canister Cylinder Chamber (Always Upright)
                                    this.hudGraphics.lineStyle(1.5, 0x090d16, baseAlpha);
                                    this.hudGraphics.beginFill(0x0f172a, baseAlpha * 0.75);
                                    if (typeof this.hudGraphics.drawRoundedRect === 'function') {
                                        this.hudGraphics.drawRoundedRect(posX, startY + capH, tankW, chamberH, 2.0);
                                    } else {
                                        this.hudGraphics.drawRect(posX, startY + capH, tankW, chamberH);
                                    }
                                    this.hudGraphics.endFill();

                                    // 2. Liquid Plasma Fuel Fluid inside (Always Upright, fills from bottom up, no bounce)
                                    if (renderRatio > 0.001) {
                                        const innerW = tankW - 3;
                                        const innerH = (chamberH - 2) * renderRatio;
                                        const fuelY = startY + tankH - capH - 1 - innerH;

                                        this.hudGraphics.lineStyle(0);
                                        this.hudGraphics.beginFill(fuelCol, baseAlpha * 0.95);
                                        if (typeof this.hudGraphics.drawRoundedRect === 'function') {
                                            this.hudGraphics.drawRoundedRect(posX + 1.5, fuelY, innerW, innerH, 1.5);
                                        } else {
                                            this.hudGraphics.drawRect(posX + 1.5, fuelY, innerW, innerH);
                                        }
                                        this.hudGraphics.endFill();
                                    }

                                    // 3. Top and Bottom Metallic Hardware Caps (Always Upright)
                                    this.hudGraphics.lineStyle(1.4, 0x090d16, baseAlpha);
                                    this.hudGraphics.beginFill(0x1e293b, baseAlpha);
                                    if (typeof this.hudGraphics.drawRoundedRect === 'function') {
                                        this.hudGraphics.drawRoundedRect(posX - 2.5, startY, capW, capH, 2.5);
                                        this.hudGraphics.drawRoundedRect(posX - 2.5, startY + tankH - capH, capW, capH, 2.5);
                                    } else {
                                        this.hudGraphics.drawRect(posX - 2.5, startY, capW, capH);
                                        this.hudGraphics.drawRect(posX - 2.5, startY + tankH - capH, capW, capH);
                                    }
                                    this.hudGraphics.endFill();

                                    // Top cap metallic highlight lip
                                    this.hudGraphics.lineStyle(1.0, 0x334155, baseAlpha);
                                    this.hudGraphics.moveTo(posX - 0.5, startY + 1.2);
                                    this.hudGraphics.lineTo(posX + capW - 4.5, startY + 1.2);

                                    // 5. Measurement tick marks on left wall (Always Upright)
                                    this.hudGraphics.lineStyle(1.1, 0xfdba74, baseAlpha * 0.85);
                                    for (let t = 1; t <= 3; t++) {
                                        const tickY = startY + capH + chamberH * (t / 4);
                                        this.hudGraphics.moveTo(posX + 1.2, tickY);
                                        this.hudGraphics.lineTo(posX + 4.8, tickY);
                                    }

                                    // 6. Specular reflection highlight on right glass edge (Always Upright)
                                    this.hudGraphics.lineStyle(1.0, 0xffffff, baseAlpha * 0.40);
                                    this.hudGraphics.moveTo(posX + tankW - 2.5, startY + capH + 3);
                                    this.hudGraphics.lineTo(posX + tankW - 2.5, startY + tankH - capH - 3);
                                }
                            }
                        } else if (ent.isSquid) {
                            // Dual Squid HUD gauges on the right side:
                            // Repurposed Battery Ink Bar at ent.x + 36; Dashing/Boost Bar to the right of Ink Bar
                            // (smoothly docking to ent.x + 36 when the Ink Bar is hidden and Dashing Bar is alone).
                            const inkFade = (typeof ent.inkBarFade === 'number') ? ent.inkBarFade : 1.0;
                            const isInkBarVisible = !ent.isDead && (inkFade > 0.001);
                            const inkShiftRaw = isInkBarVisible ? Math.min(1.0, inkFade / 0.15) : 0.0;
                            const inkShift = inkShiftRaw * inkShiftRaw * (3.0 - 2.0 * inkShiftRaw);
                            const inkSlotX = ent.x + 36;
                            const dashBarGap = 6;

                            if (ent.tankFade === undefined) ent.tankFade = 1.0;
                            if (ent.tankFade > 0.001) {
                                const baseAlpha = 0.90 * ent.tankFade;
                                const maxF = ent.maxFuel || 112;
                                const curF = (typeof ent.fuel === 'number') ? ent.fuel : ((ent.chargeMeter / ent.maxCharges) * maxF);
                                const ratio = Math.max(0, Math.min(1.0, curF / maxF));

                                const barW = 6;
                                const barH = 44;
                                const posX = inkSlotX + (_INK_TANK_W + dashBarGap) * inkShift;
                                const startY = ent.y - barH / 2;

                                let fillCol = 0xffffff;
                                let strokeCol = 0x111111;
                                let emptyCol = 0x4b5563;
                                if (ent.team === 1 && !ent.isPlayer) {
                                    fillCol = 0x38bdf8; strokeCol = 0x0369a1; emptyCol = 0x1e293b;
                                } else if (ent.team === 2) {
                                    fillCol = 0xef4444; strokeCol = 0x991b1b; emptyCol = 0x1e293b;
                                }

                                let activeFillCol = fillCol;
                                if (ratio < 0.999 && !ent.isBoosting && fillCol === 0xffffff) {
                                    const gVal = Math.round(160 + (255 - 160) * ratio);
                                    activeFillCol = (gVal << 16) | (gVal << 8) | gVal;
                                }

                                const fillH = barH * ratio;
                                const emptyH = barH - fillH;
                                const showThresholdLine = (ratio < 0.999);
                                const resumeRatio = (typeof ent.boostResumeRatio === 'number') ? ent.boostResumeRatio : 0.35;
                                const lineY = startY + barH * (1.0 - resumeRatio);
                                const lineCol = (ratio < resumeRatio) ? 0xf8fafc : 0x1e293b;

                                if (useHudSprites) {
                                    if (emptyH > 0.01) {
                                        const spEmpty = PixiUtils.acquirePooledSprite(this._hudSpritePool, hudTex.solid);
                                        if (spEmpty) {
                                            spEmpty.anchor.set(0, 0);
                                            spEmpty.position.set(posX, startY);
                                            spEmpty.scale.set(barW * 0.25, emptyH * 0.25);
                                            spEmpty.tint = emptyCol;
                                            spEmpty.alpha = baseAlpha * 0.38;
                                        }
                                    }
                                    if (fillH > 0.01) {
                                        const spFill = PixiUtils.acquirePooledSprite(this._hudSpritePool, hudTex.solid);
                                        if (spFill) {
                                            spFill.anchor.set(0, 0);
                                            spFill.position.set(posX, startY + emptyH);
                                            spFill.scale.set(barW * 0.25, fillH * 0.25);
                                            spFill.tint = activeFillCol;
                                            spFill.alpha = baseAlpha;
                                        }
                                    }
                                    const spFrm = PixiUtils.acquirePooledSprite(this._hudSpritePool, hudTex.squidEnergyFrame);
                                    if (spFrm) {
                                        spFrm.anchor.set(2 / 10, 2 / 48);
                                        spFrm.position.set(posX, startY);
                                        spFrm.scale.set(0.5, 0.5);
                                        spFrm.tint = strokeCol;
                                        spFrm.alpha = baseAlpha;
                                    }
                                    if (showThresholdLine) {
                                        const spLine = PixiUtils.acquirePooledSprite(this._hudSpritePool, hudTex.solid);
                                        if (spLine) {
                                            spLine.anchor.set(0, 0.5);
                                            spLine.position.set(posX, lineY);
                                            spLine.scale.set(barW * 0.25, 1.0 * 0.25);
                                            spLine.tint = lineCol;
                                            spLine.alpha = baseAlpha;
                                        }
                                    }
                                } else {
                                    if (emptyH > 0.01) {
                                        this.hudGraphics.lineStyle(0);
                                        this.hudGraphics.beginFill(emptyCol, baseAlpha * 0.38);
                                        this.hudGraphics.drawRect(posX, startY, barW, emptyH);
                                        this.hudGraphics.endFill();
                                    }
                                    if (fillH > 0.01) {
                                        this.hudGraphics.lineStyle(0);
                                        this.hudGraphics.beginFill(activeFillCol, baseAlpha);
                                        this.hudGraphics.drawRect(posX, startY + emptyH, barW, fillH);
                                        this.hudGraphics.endFill();
                                    }
                                    this.hudGraphics.lineStyle(2.0, strokeCol, baseAlpha);
                                    this.hudGraphics.drawRect(posX, startY, barW, barH);
                                    if (showThresholdLine) {
                                        this.hudGraphics.lineStyle(1.0, lineCol, baseAlpha);
                                        this.hudGraphics.moveTo(posX, lineY);
                                        this.hudGraphics.lineTo(posX + barW, lineY);
                                    }
                                }
                            }

                            // Repurposed Ink Tank Bar on the RIGHT side of the Squid (WebGL purply-black fluid shader + vector fallback)
                            if (!ent.isDead) {
                                const canShaderInk = Boolean(useHudSprites && this.dbHudContainer && hudTex && hudTex.inkTankBg && hudTex.inkTankFrame && this._ensureInkTankShaderResources());
                                if (canShaderInk) {
                                    if (inkFade > 0.001) {
                                        if (!cache.inkGroup) {
                                            const inkGroup = new PIXI.Container();
                                            const inkBgSprite = new PIXI.Sprite(hudTex.inkTankBg);
                                            inkBgSprite.position.set(-_INK_TANK_TEX_PAD_X, -_INK_TANK_TEX_PAD_Y);
                                            inkBgSprite.scale.set(0.5, 0.5);
                                            const inkShader = new PIXI.Shader(this._inkTankProgram, {
                                                uInk: 1.0,
                                                uTime: 0.0,
                                                uPhase: 0.0,
                                                uAlpha: 0.85,
                                                uRecharging: 0.0,
                                                uPriming: 0.0,
                                                uSpraying: 0.0,
                                                uSize: new Float32Array([_INK_TANK_W, _INK_TANK_H])
                                            });
                                            const inkFluidMesh = new PIXI.Mesh(this._inkTankGeom, inkShader, null, PIXI.DRAW_MODES ? PIXI.DRAW_MODES.TRIANGLES : 4);
                                            const inkFrameSprite = new PIXI.Sprite(hudTex.inkTankFrame);
                                            inkFrameSprite.position.set(-_INK_TANK_TEX_PAD_X, -_INK_TANK_TEX_PAD_Y);
                                            inkFrameSprite.scale.set(0.5, 0.5);
                                            inkGroup.addChild(inkBgSprite, inkFluidMesh, inkFrameSprite);
                                            this.dbHudContainer.addChild(inkGroup);
                                            cache.inkGroup = inkGroup;
                                            cache.inkBgSprite = inkBgSprite;
                                            cache.inkFluidMesh = inkFluidMesh;
                                            cache.inkFrameSprite = inkFrameSprite;
                                        }
                                        const clampedInkFade = Math.max(0, Math.min(1.0, inkFade));
                                        const barAlpha = clampedInkFade * 0.90;
                                        const inkAlpha = clampedInkFade * 0.85;
                                        const maxInk = (typeof ent.maxInk === 'number' && ent.maxInk > 0) ? ent.maxInk : 1.0;
                                        const effMaxInk = (typeof ent.getEffectiveMaxInk === 'function') ? ent.getEffectiveMaxInk() : maxInk;
                                        const effMaxRatio = Math.max(0.01, Math.min(1.0, effMaxInk / maxInk));
                                        const rawInkRatio = Math.max(0, Math.min(1.0, ((typeof ent.ink === 'number') ? ent.ink : maxInk) / maxInk));
                                        const inkRatio = (typeof ent._inkDisplayRatio === 'number') ? Math.max(0, Math.min(1.0, ent._inkDisplayRatio)) : rawInkRatio;
                                        const tankX = inkSlotX;
                                        const tankY = ent.y - _INK_TANK_H * 0.5;
                                        cache.inkGroup.position.set(tankX, tankY);
                                        cache.inkGroup.visible = true;
                                        cache.inkBgSprite.alpha = barAlpha;
                                        cache.inkFrameSprite.alpha = barAlpha;
                                        const iu = cache.inkFluidMesh.shader.uniforms;
                                        iu.uInk = inkRatio;
                                        iu.uTime = gaugeTime;
                                        iu.uPhase = (typeof ent._inkRechargePhase === 'number') ? ent._inkRechargePhase : ((gaugeTime * 1.45) % 1.0);
                                        iu.uAlpha = inkAlpha;
                                        iu.uRecharging = (ent.inkState === 'IDLE' && rawInkRatio < effMaxRatio - 0.001) ? 1.0 : 0.0;
                                        iu.uPriming = (ent.inkState === 'PRIMING') ? 1.0 : 0.0;
                                        iu.uSpraying = (ent.inkState === 'SPRAYING') ? 1.0 : 0.0;
                                        if (this.hudGraphics) {
                                            const SquidRendererCls = (typeof PixiSquidRenderer !== 'undefined') ? PixiSquidRenderer : ((typeof root !== 'undefined' && root.PixiSquidRenderer) ? root.PixiSquidRenderer : null);
                                            if (SquidRendererCls && typeof SquidRendererCls.drawSquidInkHoseHUD === 'function') {
                                                if (SquidRendererCls.drawSquidInkHoseHUD(this.hudGraphics, ent, tankX, tankY, _INK_TANK_W, _INK_TANK_H, barAlpha)) {
                                                    this._hasVectorHudContent = true;
                                                }
                                            }
                                            if (SquidRendererCls && typeof SquidRendererCls.drawSquidInkTankCracksHUD === 'function') {
                                                if (SquidRendererCls.drawSquidInkTankCracksHUD(this.hudGraphics, ent, tankX, tankY, _INK_TANK_W, _INK_TANK_H, barAlpha)) {
                                                    this._hasVectorHudContent = true;
                                                }
                                            }
                                        }
                                    } else if (cache.inkGroup) {
                                        cache.inkGroup.visible = false;
                                    }
                                } else {
                                    if (cache.inkGroup) cache.inkGroup.visible = false;
                                    if (this.hudGraphics) {
                                        const SquidRendererCls = (typeof PixiSquidRenderer !== 'undefined') ? PixiSquidRenderer : ((typeof root !== 'undefined' && root.PixiSquidRenderer) ? root.PixiSquidRenderer : null);
                                        if (SquidRendererCls && typeof SquidRendererCls.drawSquidInkBarHUD === 'function') {
                                            const inkDrawn = SquidRendererCls.drawSquidInkBarHUD(this.hudGraphics, ent, inkSlotX, ent.y - _INK_TANK_H * 0.5, _INK_TANK_W, _INK_TANK_H);
                                            if (inkDrawn) this._hasVectorHudContent = true;
                                        }
                                    }
                                }
                            } else if (cache.inkGroup) {
                                cache.inkGroup.visible = false;
                            }
                        } else {
                            if (cache.inkGroup) cache.inkGroup.visible = false;
                            const sqSize = 10;
                            const gap = 5;
                            const totalH = ent.maxCharges * sqSize + (ent.maxCharges - 1) * gap;
                            const posX = ent.x + 36;
                            const startY = ent.y - totalH / 2;

                            let fillCol = 0xffffff;
                            let strokeCol = 0x111111;
                            let emptyCol = 0x4b5563;
                            if (ent.team === 1 && !ent.isPlayer) {
                                fillCol = 0x38bdf8; strokeCol = 0x0369a1; emptyCol = 0x1e293b;
                            } else if (ent.team === 2) {
                                fillCol = 0xef4444; strokeCol = 0x991b1b; emptyCol = 0x1e293b;
                            }

                            for (let c = 0; c < ent.maxCharges; c++) {
                                const sqY = startY + c * (sqSize + gap);
                                const isCharged = (ent.isPlayer && (typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes)) || ent.chargeMeter >= (c + 1);

                                if (useHudSprites) {
                                    const spEmpty = PixiUtils.acquirePooledSprite(this._hudSpritePool, hudTex.solid);
                                    if (spEmpty) {
                                        spEmpty.anchor.set(0, 0);
                                        spEmpty.position.set(posX, sqY);
                                        spEmpty.scale.set(sqSize * 0.25, sqSize * 0.25);
                                        spEmpty.tint = emptyCol;
                                        spEmpty.alpha = 0.95;
                                    }
                                    if (isCharged) {
                                        const spFill = PixiUtils.acquirePooledSprite(this._hudSpritePool, hudTex.solid);
                                        if (spFill) {
                                            spFill.anchor.set(0, 0);
                                            spFill.position.set(posX, sqY);
                                            spFill.scale.set(sqSize * 0.25, sqSize * 0.25);
                                            spFill.tint = fillCol;
                                        }
                                    } else if (c === Math.floor(ent.chargeMeter)) {
                                        const fillRatio = Math.max(0, Math.min(1.0, ent.chargeMeter - c));
                                        if (fillRatio > 0.01) {
                                            const fillH = sqSize * fillRatio;
                                            let regenFill = fillCol;
                                            if (fillCol === 0xffffff) {
                                                const gVal = Math.round(115 + (255 - 115) * fillRatio);
                                                regenFill = (gVal << 16) | (gVal << 8) | gVal;
                                            } else if (ent.team === 2) {
                                                const r = Math.round(130 + (239 - 130) * fillRatio);
                                                const gb = Math.round(68 * fillRatio);
                                                regenFill = (r << 16) | (gb << 8) | gb;
                                            } else if (ent.team === 1 && !ent.isPlayer) {
                                                const r = Math.round(56 * fillRatio);
                                                const g = Math.round(100 + (189 - 100) * fillRatio);
                                                const b = Math.round(160 + (248 - 160) * fillRatio);
                                                regenFill = (r << 16) | (g << 8) | b;
                                            }
                                            const spRegen = PixiUtils.acquirePooledSprite(this._hudSpritePool, hudTex.solid);
                                            if (spRegen) {
                                                spRegen.anchor.set(0, 0);
                                                spRegen.position.set(posX, sqY + sqSize - fillH);
                                                spRegen.scale.set(sqSize * 0.25, fillH * 0.25);
                                                spRegen.tint = regenFill;
                                            }
                                        }
                                    }
                                    const spFrm = PixiUtils.acquirePooledSprite(this._hudSpritePool, hudTex.squareFrame);
                                    if (spFrm) {
                                        spFrm.anchor.set(2 / 14, 2 / 14);
                                        spFrm.position.set(posX, sqY);
                                        spFrm.scale.set(0.5, 0.5);
                                        spFrm.tint = strokeCol;
                                    }
                                } else {
                                    this.hudGraphics.lineStyle(1.5, strokeCol, 1.0);
                                    this.hudGraphics.beginFill(emptyCol, 0.95);
                                    this.hudGraphics.drawRect(posX, sqY, sqSize, sqSize);
                                    this.hudGraphics.endFill();

                                    if (isCharged) {
                                        this.hudGraphics.lineStyle(1.5, strokeCol, 1.0);
                                        this.hudGraphics.beginFill(fillCol, 1.0);
                                        this.hudGraphics.drawRect(posX, sqY, sqSize, sqSize);
                                        this.hudGraphics.endFill();
                                    } else if (c === Math.floor(ent.chargeMeter)) {
                                        const fillRatio = Math.max(0, Math.min(1.0, ent.chargeMeter - c));
                                        if (fillRatio > 0.01) {
                                            const fillH = sqSize * fillRatio;
                                            let regenFill = fillCol;
                                            if (fillCol === 0xffffff) {
                                                const gVal = Math.round(115 + (255 - 115) * fillRatio);
                                                regenFill = (gVal << 16) | (gVal << 8) | gVal;
                                            } else if (ent.team === 2) {
                                                const r = Math.round(130 + (239 - 130) * fillRatio);
                                                const gb = Math.round(68 * fillRatio);
                                                regenFill = (r << 16) | (gb << 8) | gb;
                                            } else if (ent.team === 1 && !ent.isPlayer) {
                                                const r = Math.round(56 * fillRatio);
                                                const g = Math.round(100 + (189 - 100) * fillRatio);
                                                const b = Math.round(160 + (248 - 160) * fillRatio);
                                                regenFill = (r << 16) | (g << 8) | b;
                                            }
                                            this.hudGraphics.lineStyle(0);
                                            this.hudGraphics.beginFill(regenFill, 1.0);
                                            this.hudGraphics.drawRect(posX, sqY + sqSize - fillH, sqSize, fillH);
                                            this.hudGraphics.endFill();
                                            this.hudGraphics.lineStyle(1.5, strokeCol, 1.0);
                                            this.hudGraphics.drawRect(posX, sqY, sqSize, sqSize);
                                        }
                                    }
                                }
                            }
                        }

                        // Dodgeball Energy Gauge (Horizontal XP-styled blended Green->Yellow->Red bar above ball)
                        this._syncDodgeballGaugeForCache(cache, ent, hudTex, useHudSprites, gaugeTime);
                    }

                    // Health Bars
                    if (ent.maxHealth > 1) {
                        const barW = 54;
                        const barH = 6;
                        const barX = ent.x - barW / 2;
                        const barY = ent.y - (ent.baseWidth || 28) - 28;
                        const hpRatio = Math.max(0, ent.health / ent.maxHealth);
                        if (useHudSprites) {
                            const spBg = PixiUtils.acquirePooledSprite(this._hudSpritePool, hudTex.healthBg);
                            if (spBg) {
                                spBg.anchor.set(3 / 60, 3 / 12);
                                spBg.position.set(barX, barY);
                                spBg.scale.set(0.5, 0.5);
                            }
                            if (hpRatio > 0.001) {
                                const spFill = PixiUtils.acquirePooledSprite(this._hudSpritePool, hudTex.solid);
                                if (spFill) {
                                    spFill.anchor.set(0, 0);
                                    spFill.position.set(barX, barY);
                                    spFill.scale.set((barW * hpRatio) * 0.25, barH * 0.25);
                                    spFill.tint = 0xef4444;
                                }
                            }
                            for (let s = 1; s < ent.maxHealth; s++) {
                                const spDiv = PixiUtils.acquirePooledSprite(this._hudSpritePool, hudTex.solid);
                                if (spDiv) {
                                    spDiv.anchor.set(0.5, 0);
                                    spDiv.position.set(barX + (barW * (s / ent.maxHealth)), barY);
                                    spDiv.scale.set(0.25, barH * 0.25);
                                    spDiv.tint = 0x000000;
                                    spDiv.alpha = 0.45;
                                }
                            }
                        } else {
                            this.hudGraphics.lineStyle(1.0, 0xffffff, 1.0);
                            this.hudGraphics.beginFill(0x000000, 0.75);
                            this.hudGraphics.drawRect(barX - 1, barY - 1, barW + 2, barH + 2);
                            this.hudGraphics.endFill();
                            this.hudGraphics.lineStyle(0);
                            this.hudGraphics.beginFill(0xef4444, 1.0);
                            this.hudGraphics.drawRect(barX, barY, barW * hpRatio, barH);
                            this.hudGraphics.endFill();
                            this.hudGraphics.lineStyle(1.0, 0x000000, 0.45);
                            for (let s = 1; s < ent.maxHealth; s++) {
                                const divX = barX + (barW * (s / ent.maxHealth));
                                this.hudGraphics.moveTo(divX, barY);
                                this.hudGraphics.lineTo(divX, barY + barH);
                            }
                        }
                    }

                    // Reinforcement Despawn Bar
                    if (ent.isReinforcementAI && ent.despawnTimer !== null) {
                        const tBarW = 46;
                        const tBarH = 4;
                        const tBarX = ent.x - tBarW / 2;
                        const tBarY = ent.y - (ent.baseWidth || 28) - 10;
                        const ratio = Math.max(0, ent.despawnTimer / (ent.maxDespawnTimer || 30.0));
                        const fillCol = ratio > 0.25 ? 0x38bdf8 : 0xf43f5e;
                        if (useHudSprites) {
                            const spBg = PixiUtils.acquirePooledSprite(this._hudSpritePool, hudTex.solid);
                            if (spBg) {
                                spBg.anchor.set(0, 0);
                                spBg.position.set(tBarX - 1, tBarY - 1);
                                spBg.scale.set((tBarW + 2) * 0.25, (tBarH + 2) * 0.25);
                                spBg.tint = 0x0f172a;
                                spBg.alpha = 0.65;
                            }
                            if (ratio > 0.001) {
                                const spFill = PixiUtils.acquirePooledSprite(this._hudSpritePool, hudTex.solid);
                                if (spFill) {
                                    spFill.anchor.set(0, 0);
                                    spFill.position.set(tBarX, tBarY);
                                    spFill.scale.set((tBarW * ratio) * 0.25, tBarH * 0.25);
                                    spFill.tint = fillCol;
                                }
                            }
                        } else {
                            this.hudGraphics.lineStyle(0);
                            this.hudGraphics.beginFill(0x0f172a, 0.65);
                            this.hudGraphics.drawRect(tBarX - 1, tBarY - 1, tBarW + 2, tBarH + 2);
                            this.hudGraphics.endFill();
                            this.hudGraphics.beginFill(fillCol, 1.0);
                            this.hudGraphics.drawRect(tBarX, tBarY, tBarW * ratio, tBarH);
                            this.hudGraphics.endFill();
                        }
                    }

                    // Dazed Star Collage (Animated 5-pointed cartoon stars matching drawDazedStarCollage)
                    const isDazedFx = Boolean(ent.isDazedFaceActive || (ent.dazeValue || 0) >= 50);
                    const showDazeStars = isDazedFx && !ent.isMothership && (typeof dazedStarIconEnabled === 'undefined' || dazedStarIconEnabled);
                    if (showDazeStars && this.meshRenderer && this.meshRenderer.cartoonStarTexture && typeof PIXI !== 'undefined' && this.whaleLayer) {
                        if (!cache.dazedStarSprites) {
                            cache.dazedStarSprites = [];
                            for (let st = 0; st < 3; st++) {
                                const sp = new PIXI.Sprite(this.meshRenderer.cartoonStarTexture);
                                sp.anchor.set(0.5, 0.5);
                                this.whaleLayer.addChild(sp);
                                cache.dazedStarSprites.push(sp);
                            }
                        }
                        const dSpeed = (typeof dazedStarOrbitSpeed !== 'undefined' ? dazedStarOrbitSpeed : 4.2);
                        const S = (typeof dazedStarScale !== 'undefined' ? dazedStarScale : 10);
                        const dTime = (Date.now() * 0.001) * dSpeed;
                        const tusk = (typeof ent.getTuskLine === 'function') ? ent.getTuskLine() : null;
                        const midX = tusk ? (tusk.rootX + (tusk.tipX - tusk.rootX) * 0.62) : (ent.x + Math.cos(ent.angle) * 28);
                        const midY = tusk ? (tusk.rootY + (tusk.tipY - tusk.rootY) * 0.62) : (ent.y + Math.sin(ent.angle) * 28);
                        const cX = midX - Math.sin(ent.angle) * ((ent.baseWidth || 28) * 0.58 + 8);
                        const cY = midY + Math.cos(ent.angle) * ((ent.baseWidth || 28) * 0.58 + 8);
                        for (let st = 0; st < 3; st++) {
                            const cfg = _DAZED_STAR_OFFS[st];
                            const sp = cache.dazedStarSprites[st];
                            sp.visible = true;
                            sp.position.set(cX + cfg.bx * S + Math.cos(dTime + cfg.phase) * (cfg.rx * S), cY + cfg.by * S + Math.sin(dTime * 1.3 + cfg.phase) * (cfg.ry * S));
                            sp.rotation = cfg.rot + Math.sin(dTime * 1.6 + cfg.phase) * 0.38;
                            sp.scale.set(((cfg.scale * S) / 22) * (1.0 + Math.sin(dTime * 2.2 + cfg.phase) * 0.10));
                        }
                    } else {
                        if (cache.dazedStarSprites) {
                            for (let st = 0; st < cache.dazedStarSprites.length; st++) cache.dazedStarSprites[st].visible = false;
                        }
                        if (isDazedFx && !ent.isMothership && (typeof dazedStarIconEnabled === 'undefined' || dazedStarIconEnabled)) {
                            const time = Date.now() * 0.005;
                            const headX = (ent.nodes && ent.nodes.length > 0) ? ent.nodes[0].x : ent.x;
                            const headY = (ent.nodes && ent.nodes.length > 0) ? ent.nodes[0].y : ent.y;
                            this.hudGraphics.lineStyle(1.0, 0xca8a04, 1.0);
                            this.hudGraphics.beginFill(0xfde047, 1.0);
                            for (let st = 0; st < 3; st++) {
                                const starAng = time + (st * Math.PI * 2 / 3);
                                this.hudGraphics.drawCircle(headX + Math.cos(starAng) * 26, headY + Math.sin(starAng) * 14 - 15, 3.5);
                            }
                            this.hudGraphics.endFill();
                        }
                    }

                    // Harpoon Robowhale Tactical Mode Badge beneath Fuel Tank
                    const showHarpBadge = Boolean(ent.isRobo && ent.isHarpoonWhale && ent.isPlayer && !ent.heldDodgeball && !(ent.dodgeballBarFade > 0.001) && (ent.tankFade === undefined || ent.tankFade > 0.001));
                    if (showHarpBadge && this.meshRenderer && this.meshRenderer.harpoonModeShootTex && typeof PIXI !== 'undefined' && this.whaleLayer) {
                        if (!cache.harpoonBadgeSprite) {
                            cache.harpoonBadgeSprite = new PIXI.Sprite(this.meshRenderer.harpoonModeShootTex);
                            cache.harpoonBadgeSprite.anchor.set(0.5, 0.0);
                            this.whaleLayer.addChild(cache.harpoonBadgeSprite);
                        }
                        const isShoot = (ent.harpoonMode === 'SHOOT');
                        cache.harpoonBadgeSprite.texture = isShoot ? this.meshRenderer.harpoonModeShootTex : (this.meshRenderer.harpoonModeBoostTex || this.meshRenderer.harpoonModeShootTex);
                        cache.harpoonBadgeSprite.position.set(ent.x + 36 + 7, ent.y + 25 + 8);
                        cache.harpoonBadgeSprite.scale.set(0.5);
                        cache.harpoonBadgeSprite.alpha = 0.90 * (ent.tankFade !== undefined ? ent.tankFade : 1.0);
                        cache.harpoonBadgeSprite.visible = true;
                    } else if (cache.harpoonBadgeSprite) {
                        cache.harpoonBadgeSprite.visible = false;
                    }
                }

                // Overhead Name Tag (Pure HTML DOM overlay with GPU-composited transform, zero PIXI.Text 2D canvas)
                if ((typeof ent.getTagText === 'function' || ent.name) && typeof document !== 'undefined' && document.getElementById) {
                    const labelsRoot = this._worldLabelsEl || (this._worldLabelsEl = document.getElementById('hudWorldLabels'));
                    if (labelsRoot) {
                        if (!cache.nameEl) {
                            const el = document.createElement('div');
                            el.style.cssText = 'position:absolute;left:0;top:0;font:700 12px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:rgba(15,23,42,0.88);text-shadow:-1px -1px 0 rgba(255,255,255,0.85),1px -1px 0 rgba(255,255,255,0.85),-1px 1px 0 rgba(255,255,255,0.85),1px 1px 0 rgba(255,255,255,0.85);white-space:nowrap;pointer-events:none;will-change:transform;';
                            labelsRoot.appendChild(el);
                            cache.nameEl = el;
                            cache._nameVisible = true;
                        }
                        const tag = (typeof ent.getTagText === 'function') ? ent.getTagText() : (ent.name || '');
                        if (cache._lastTagText !== tag) {
                            cache.nameEl.textContent = tag;
                            cache._lastTagText = tag;
                        }
                        if (!cache._nameVisible) {
                            cache.nameEl.style.display = 'block';
                            cache._nameVisible = true;
                        }
                        const labelOffset = ent.maxHealth > 1 ? 34 : (ent.isReinforcementAI ? 16 : 11);
                        const worldY = ent.y - (ent.baseWidth || 28) - labelOffset;
                        const sx = ent.x * camZoom + camOffX;
                        const sy = worldY * camZoom + camOffY;
                        const tx10 = Math.round(sx * 10);
                        const ty10 = Math.round(sy * 10);
                        if (cache._lastTx10 !== tx10 || cache._lastTy10 !== ty10) {
                            cache._lastTx10 = tx10;
                            cache._lastTy10 = ty10;
                            cache.nameEl.style.transform = `translate3d(${(tx10 * 0.1).toFixed(1)}px, ${(ty10 * 0.1).toFixed(1)}px, 0) translate(-50%, -50%)`;
                        }
                        const tagAlpha = (ent.dodgeballTeammateAlpha !== undefined) ? Math.max(0, Math.min(1.0, ent.dodgeballTeammateAlpha)) : 1.0;
                        const op100 = tagAlpha < 0.999 ? Math.round(tagAlpha * 100) : 100;
                        if (cache._lastOp100 !== op100) {
                            cache._lastOp100 = op100;
                            cache.nameEl.style.opacity = op100 < 100 ? (op100 * 0.01).toFixed(2) : '';
                        }
                    }
                }
            }

            // Cleanup dead whales (Zero-allocation reusable callback)
            const whalePrune = this._pruneScratch;
            whalePrune.length = 0;
            this.activeWhaleCaches.forEach(this._pruneWhaleCb);
            for (let i = 0; i < whalePrune.length; i++) {
                const ent = whalePrune[i];
                const cache = this.activeWhaleCaches.get(ent);
                if (cache) {
                    if (cache.nameEl) {
                        if (cache.nameEl.parentNode) cache.nameEl.parentNode.removeChild(cache.nameEl);
                        cache.nameEl = null;
                    }
                    if (cache.graphics) {
                        if (this.whaleLayer && typeof this.whaleLayer.removeChild === 'function') {
                            this.whaleLayer.removeChild(cache.graphics);
                        }
                        if (typeof cache.graphics.destroy === 'function') {
                            cache.graphics.destroy({ children: true });
                        }
                    } else if (cache.sprite && typeof cache.sprite.destroy === 'function') {
                        cache.sprite.destroy({ children: true, texture: true, baseTexture: true });
                    }
                    if (cache.shadowGraphics) {
                        if (this.shadowLayer && typeof this.shadowLayer.removeChild === 'function') {
                            this.shadowLayer.removeChild(cache.shadowGraphics);
                        }
                        if (typeof cache.shadowGraphics.destroy === 'function') {
                            cache.shadowGraphics.destroy({ children: true });
                        }
                    } else if (cache.shadowSprite && typeof cache.shadowSprite.destroy === 'function') {
                        cache.shadowSprite.destroy({ children: true, texture: false, baseTexture: false });
                    }
                    if (cache.volumetricFilter && cache.volumetricFilter.filter && typeof cache.volumetricFilter.filter.destroy === 'function') {
                        cache.volumetricFilter.filter.destroy();
                        cache.volumetricFilter = null;
                    }
                    if (cache.shieldGlowFilter && typeof cache.shieldGlowFilter.destroy === 'function') {
                        cache.shieldGlowFilter.destroy();
                        cache.shieldGlowFilter = null;
                    }
                    if (cache.shieldSprite) {
                        const spParent = cache.shieldSprite.parent || this.whaleLayer;
                        if (spParent && typeof spParent.removeChild === 'function') {
                            spParent.removeChild(cache.shieldSprite);
                        }
                        if (typeof cache.shieldSprite.destroy === 'function') {
                            cache.shieldSprite.destroy({ children: true, texture: false, baseTexture: false });
                        }
                        cache.shieldSprite = null;
                    }
                    if (this.meshRenderer) {
                        this.meshRenderer.destroyNativeWhale(cache, this.whaleLayer, this.shadowLayer);
                    }
                    this._destroyWhaleCacheExtras(cache);
                    this.activeWhaleCaches.delete(ent);
                }
            }

            if (this.meshRenderer && typeof this.meshRenderer.endBatchedShadows === 'function') {
                this.meshRenderer.endBatchedShadows(this.shadowLayer);
            }

            if (useHudSprites && PixiUtils.endSpritePool) {
                PixiUtils.endSpritePool(this._hudSpritePool);
            }

            // Bring additive glow layer and foreground HUD layers to top of whale container only when order actually changed
            if (this.whaleLayer && typeof this.whaleLayer.addChild === 'function') {
                const ch = this.whaleLayer.children;
                const glowL = (this.meshRenderer && this.meshRenderer._whaleGlowLayer) ? this.meshRenderer._whaleGlowLayer : null;
                const hudTopCount = (this.hudSpriteContainer ? 1 : 0) + (this.dbHudContainer ? 1 : 0) + (this.hudGraphics ? 1 : 0);
                if (glowL && ch) {
                    const desiredGlowIdx = Math.max(0, ch.length - hudTopCount - 1);
                    if (ch[desiredGlowIdx] !== glowL) {
                        this.whaleLayer.addChild(glowL);
                        if (this.hudSpriteContainer) this.whaleLayer.addChild(this.hudSpriteContainer);
                        if (this.dbHudContainer) this.whaleLayer.addChild(this.dbHudContainer);
                        if (this.hudGraphics) this.whaleLayer.addChild(this.hudGraphics);
                    }
                }
                const chAfter = this.whaleLayer.children;
                if (this.hudSpriteContainer) {
                    const expectedHudSpIdx = chAfter ? (chAfter.length - 1 - (this.dbHudContainer ? 1 : 0) - (this.hudGraphics ? 1 : 0)) : -1;
                    if (!chAfter || chAfter[expectedHudSpIdx] !== this.hudSpriteContainer) {
                        this.whaleLayer.addChild(this.hudSpriteContainer);
                    }
                }
                const chMid = this.whaleLayer.children;
                if (this.dbHudContainer) {
                    const expectedDbHudIdx = chMid ? (chMid.length - 1 - (this.hudGraphics ? 1 : 0)) : -1;
                    if (!chMid || chMid[expectedDbHudIdx] !== this.dbHudContainer) {
                        this.whaleLayer.addChild(this.dbHudContainer);
                    }
                }
                const chEnd = this.whaleLayer.children;
                if (this.hudGraphics && (!chEnd || chEnd[chEnd.length - 1] !== this.hudGraphics)) {
                    this.whaleLayer.addChild(this.hudGraphics);
                }
            }

            // 5. Update Mineral Deposits with Dirty-Flag Caching
            this.updateMineralDeposits(camera, width, height);

            // 6. Update Naval Mines with Hardware-Accelerated Dynamic Caching
            this.updateNavalMines(camera, width, height);
        }

        updateMineralDeposits(camera, width, height) {
            if (typeof mineralDeposits === 'undefined' || !mineralDeposits) return;
            const pad = 200;
            const viewL = camera.x - pad;
            const viewR = camera.x + width + pad;
            const viewT = camera.y - pad;
            const viewB = camera.y + height + pad;

            const seenDeposits = this._seenDeposits;
            seenDeposits.clear();
            const glowTex = (this.meshRenderer && this.meshRenderer.glowDiscTexture) ? this.meshRenderer.glowDiscTexture : null;
            const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

            for (let i = 0; i < mineralDeposits.length; i++) {
                const dep = mineralDeposits[i];
                if (dep.isDead || (dep.amount !== undefined && dep.amount <= 0)) continue;
                seenDeposits.add(dep);

                const isVisible = (dep.x >= viewL && dep.x <= viewR && dep.y >= viewT && dep.y <= viewB);

                let cache = this.activeDepositCaches.get(dep);
                if (!cache) {
                    let container = null;
                    let gfx = null;
                    let graceGlowSprite = null;
                    const facetGlowSprites = [];
                    if (typeof PIXI !== 'undefined' && PIXI.Container && PIXI.Graphics) {
                        container = new PIXI.Container();
                        if (glowTex && PIXI.Sprite) {
                            graceGlowSprite = new PIXI.Sprite(glowTex);
                            graceGlowSprite.anchor.set(0.5, 0.5);
                            if (PIXI.BLEND_MODES && PIXI.BLEND_MODES.ADD !== undefined) graceGlowSprite.blendMode = PIXI.BLEND_MODES.ADD;
                            graceGlowSprite.visible = false;
                            container.addChild(graceGlowSprite);
                        }
                        gfx = new PIXI.Graphics();
                        container.addChild(gfx);
                        const facets = dep.facets || [];
                        if (glowTex && PIXI.Sprite) {
                            for (let fi = 0; fi < facets.length; fi++) {
                                const fg = new PIXI.Sprite(glowTex);
                                fg.anchor.set(0.5, 0.5);
                                fg.tint = hexToNumber(dep.gemGlow || dep.gemColor, 0x34d399);
                                fg.alpha = 0.55;
                                if (PIXI.BLEND_MODES && PIXI.BLEND_MODES.ADD !== undefined) fg.blendMode = PIXI.BLEND_MODES.ADD;
                                const ang = dep.rotation || 0;
                                const f = facets[fi];
                                const cosR = Math.cos(ang), sinR = Math.sin(ang);
                                fg.position.set(f.x * cosR - f.y * sinR, f.x * sinR + f.y * cosR);
                                fg.scale.set(((f.size || 8) * 3.2) / 64);
                                container.addChildAt(fg, graceGlowSprite ? 1 : 0);
                                facetGlowSprites.push(fg);
                            }
                        }
                        if (this.whaleLayer) this.whaleLayer.addChild(container);
                    }
                    cache = {
                        container,
                        gfx,
                        graceGlowSprite,
                        facetGlowSprites,
                        lastDrawnAmount: -1,
                        lastGrace: false,
                        lastFlash: false,
                        hasDrawnOnce: false
                    };
                    this.activeDepositCaches.set(dep, cache);
                }

                if (!isVisible) {
                    if (cache.container) cache.container.visible = false;
                    continue;
                }

                if (cache.container) {
                    cache.container.visible = true;
                    cache.container.position.set(dep.x, dep.y);
                }

                const currAmount = (dep.hp !== undefined ? dep.hp : dep.amount);
                const hasFlash = Boolean(dep.hitFlashTimer && dep.hitFlashTimer > 0);
                const hasGrace = Boolean(dep.graceTimer && dep.graceTimer > 0);
                const isDirty = !cache.hasDrawnOnce || dep.isDirty || hasFlash || hasGrace || (cache.lastFlash !== hasFlash) || (cache.lastGrace !== hasGrace) || (cache.lastDrawnAmount !== currAmount);

                if (hasGrace && cache.graceGlowSprite) {
                    const pulse = 0.75 + Math.sin(nowMs * 0.015) * 0.25;
                    cache.graceGlowSprite.visible = true;
                    cache.graceGlowSprite.tint = 0x38bdf8;
                    cache.graceGlowSprite.alpha = 0.45 * pulse;
                    cache.graceGlowSprite.scale.set(((dep.radius + 16) * 2) / 64);
                } else if (cache.graceGlowSprite) {
                    cache.graceGlowSprite.visible = false;
                }

                if (isDirty && cache.gfx) {
                    const g = cache.gfx;
                    g.clear();
                    const rot = dep.rotation || 0;
                    const cosR = Math.cos(rot), sinR = Math.sin(rot);

                    if (hasGrace) {
                        const pulse = 0.75 + Math.sin(nowMs * 0.015) * 0.25;
                        g.lineStyle(3.5, 0x38bdf8, 0.8 * pulse);
                        g.drawCircle(0, 0, dep.radius + 6);
                    }

                    const verts = dep.vertices;
                    if (verts && verts.length > 2) {
                        g.lineStyle(2.0, 0x334155, 1.0);
                        g.beginFill(hasFlash ? 0xffffff : 0x475569, 1.0);
                        for (let vi = 0; vi < verts.length; vi++) {
                            const vx = verts[vi].x * cosR - verts[vi].y * sinR;
                            const vy = verts[vi].x * sinR + verts[vi].y * cosR;
                            if (vi === 0) g.moveTo(vx, vy);
                            else g.lineTo(vx, vy);
                        }
                        g.closePath();
                        g.endFill();
                    } else {
                        g.lineStyle(2.0, 0x334155, 1.0);
                        g.beginFill(hasFlash ? 0xffffff : 0x475569, 1.0);
                        g.drawCircle(0, 0, dep.radius || 28);
                        g.endFill();
                    }

                    const gemHex = hexToNumber(dep.gemColor, 0x10b981);
                    const facets = dep.facets || [];
                    for (let fi = 0; fi < facets.length; fi++) {
                        const f = facets[fi];
                        const fx = f.x * cosR - f.y * sinR;
                        const fy = f.x * sinR + f.y * cosR;
                        const fAng = rot + (f.rot || 0);
                        const fc = Math.cos(fAng), fs = Math.sin(fAng), sz = f.size || 8;
                        const pTopX = fx + sz * fs, pTopY = fy - sz * fc;
                        const pRightX = fx + (sz * 0.65) * fc, pRightY = fy + (sz * 0.65) * fs;
                        const pBotX = fx - sz * fs, pBotY = fy + sz * fc;
                        const pLeftX = fx - (sz * 0.65) * fc, pLeftY = fy - (sz * 0.65) * fs;

                        g.lineStyle(1.0, 0xffffff, 1.0);
                        g.beginFill(gemHex, 1.0);
                        g.moveTo(pTopX, pTopY); g.lineTo(pRightX, pRightY); g.lineTo(pBotX, pBotY); g.lineTo(pLeftX, pLeftY);
                        g.closePath(); g.endFill();
                        g.moveTo(pTopX, pTopY); g.lineTo(pBotX, pBotY);
                        g.moveTo(pLeftX, pLeftY); g.lineTo(pRightX, pRightY);
                    }

                    if (dep.maxHP && dep.hp < dep.maxHP) {
                        const hpRatio = Math.max(0, dep.hp / dep.maxHP);
                        const barW = 34, barH = 4;
                        g.lineStyle(1.0, 0x1e293b, 1.0);
                        g.beginFill(0x0f172a, 0.70);
                        g.drawRect(-barW * 0.5, -dep.radius - 12, barW, barH);
                        g.endFill();
                        g.lineStyle(0);
                        g.beginFill(gemHex, 1.0);
                        g.drawRect(-barW * 0.5, -dep.radius - 12, barW * hpRatio, barH);
                        g.endFill();
                    }

                    cache.lastDrawnAmount = currAmount;
                    cache.lastFlash = hasFlash;
                    cache.lastGrace = hasGrace;
                    dep.isDirty = false;
                    cache.hasDrawnOnce = true;
                }
            }

            // Cleanup depleted deposits (Zero-allocation reusable callback)
            const depPrune = this._pruneScratch;
            depPrune.length = 0;
            this.activeDepositCaches.forEach(this._pruneDepositCb);
            for (let i = 0; i < depPrune.length; i++) {
                const dep = depPrune[i];
                const cache = this.activeDepositCaches.get(dep);
                if (cache) {
                    if (cache.container) {
                        if (this.whaleLayer && typeof this.whaleLayer.removeChild === 'function') this.whaleLayer.removeChild(cache.container);
                        cache.container.destroy({ children: true, texture: false, baseTexture: false });
                    }
                    this.activeDepositCaches.delete(dep);
                }
            }
        }

        _drawMineBuoyVector(buoyGfx, mine, pulse) {
            buoyGfx.clear();
            const r = mine.radius || 18;
            const prongCount = mine.prongCount || 8;
            const prongLen = mine.prongLength || 9;
            const prongRad = mine.prongRadius || 3.2;

            const lerpHex = (r0, g0, b0, r1, g1, b1, t) => (
                (Math.round(r0 + (r1 - r0) * t) << 16) |
                (Math.round(g0 + (g1 - g0) * t) << 8) |
                Math.round(b0 + (b1 - b0) * t)
            );
            const bodyFill = lerpHex(30, 41, 59, 56, 189, 248, pulse);
            const bodyStroke = lerpHex(9, 13, 22, 224, 242, 254, pulse);
            const prongCol = lerpHex(71, 85, 105, 147, 197, 253, pulse);
            const prongCapCol = lerpHex(100, 116, 139, 186, 230, 253, pulse);
            const seamCol = lerpHex(51, 65, 85, 125, 211, 252, pulse);
            const rivetCol = lerpHex(100, 116, 139, 255, 255, 255, pulse);
            const coreCol = lerpHex(2, 132, 199, 255, 255, 255, pulse);

            if (pulse > 0.02) {
                buoyGfx.lineStyle(3.2 + pulse * 1.5, 0x38bdf8, pulse * 0.65);
                buoyGfx.drawCircle(0, 0, r + 2);
            }
            for (let p = 0; p < prongCount; p++) {
                const ang = (p / prongCount) * Math.PI * 2;
                const ca = Math.cos(ang), sa = Math.sin(ang);
                buoyGfx.lineStyle(1.2, bodyStroke, 1.0);
                buoyGfx.beginFill(prongCol, 1.0);
                buoyGfx.drawCircle(ca * (r - 2), sa * (r - 2), 4.5);
                buoyGfx.endFill();

                buoyGfx.lineStyle(2.4, prongCol, 1.0);
                buoyGfx.moveTo(ca * r, sa * r);
                buoyGfx.lineTo(ca * (r + prongLen), sa * (r + prongLen));

                buoyGfx.lineStyle(1.0, bodyStroke, 1.0);
                buoyGfx.beginFill(prongCapCol, 1.0);
                buoyGfx.drawCircle(ca * (r + prongLen), sa * (r + prongLen), prongRad);
                buoyGfx.endFill();
            }
            buoyGfx.lineStyle(2.4, bodyStroke, 1.0);
            buoyGfx.beginFill(bodyFill, 1.0);
            buoyGfx.drawCircle(0, 0, r);
            buoyGfx.endFill();

            buoyGfx.lineStyle(2.0, seamCol, 1.0);
            buoyGfx.drawCircle(0, 0, r * 0.72);

            buoyGfx.lineStyle(0);
            buoyGfx.beginFill(rivetCol, 1.0);
            for (let rv = 0; rv < 6; rv++) {
                const rAng = (rv / 6) * Math.PI * 2 + Math.PI / 6;
                buoyGfx.drawCircle(Math.cos(rAng) * (r * 0.72), Math.sin(rAng) * (r * 0.72), 1.8);
            }
            buoyGfx.endFill();

            buoyGfx.lineStyle(1.2, bodyStroke, 1.0);
            buoyGfx.beginFill(coreCol, 1.0);
            buoyGfx.drawCircle(0, 0, 5.5);
            buoyGfx.endFill();
        }

        updateNavalMines(camera, width, height) {
            if (typeof navalMines === 'undefined' || !navalMines) return;
            const pad = 260;
            const viewL = camera.x - pad;
            const viewR = camera.x + width + pad;
            const viewT = camera.y - pad;
            const viewB = camera.y + height + pad;

            if (this.mineChainShadowGraphics) this.mineChainShadowGraphics.clear();
            if (this.mineChainGraphics) this.mineChainGraphics.clear();

            const seenMines = this._seenMines;
            seenMines.clear();
            const gOpacity = (typeof globalShadowOpacity !== 'undefined' ? globalShadowOpacity : 0.45);
            const glowTex = (this.meshRenderer && this.meshRenderer.glowDiscTexture) ? this.meshRenderer.glowDiscTexture : null;
            const dynShadows = (typeof dynamicShadowsEnabled === 'undefined' || dynamicShadowsEnabled);

            for (let i = 0; i < navalMines.length; i++) {
                const mine = navalMines[i];
                if (mine.isDead || mine.isExploded) continue;
                seenMines.add(mine);

                const isVisible = (mine.x >= viewL && mine.x <= viewR && mine.y >= viewT && mine.y <= viewB) ||
                                  (mine.anchorX !== undefined && mine.anchorX >= viewL && mine.anchorX <= viewR && mine.anchorY >= viewT && mine.anchorY <= viewB);

                let cache = this.activeMineCaches.get(mine);
                if (!cache) {
                    let buoyContainer = null, buoyGfx = null, glowSprite = null, shadowGfx = null;
                    if (typeof PIXI !== 'undefined' && PIXI.Container && PIXI.Graphics) {
                        buoyContainer = new PIXI.Container();
                        if (glowTex && PIXI.Sprite) {
                            glowSprite = new PIXI.Sprite(glowTex);
                            glowSprite.anchor.set(0.5, 0.5);
                            glowSprite.tint = 0x38bdf8;
                            if (PIXI.BLEND_MODES && PIXI.BLEND_MODES.ADD !== undefined) glowSprite.blendMode = PIXI.BLEND_MODES.ADD;
                            glowSprite.visible = false;
                            buoyContainer.addChild(glowSprite);
                        }
                        buoyGfx = new PIXI.Graphics();
                        buoyContainer.addChild(buoyGfx);
                        if (this.whaleLayer) this.whaleLayer.addChild(buoyContainer);

                        shadowGfx = new PIXI.Graphics();
                        const r = mine.radius || 18, pCount = mine.prongCount || 8, pLen = mine.prongLength || 9, pRad = mine.prongRadius || 3.2;
                        shadowGfx.beginFill(0x0f172a, 1.0);
                        shadowGfx.drawCircle(0, 0, r);
                        for (let p = 0; p < pCount; p++) {
                            const ang = (p / pCount) * Math.PI * 2;
                            shadowGfx.drawCircle(Math.cos(ang) * (r + pLen), Math.sin(ang) * (r + pLen), pRad);
                        }
                        shadowGfx.endFill();
                        if (this.shadowLayer) this.shadowLayer.addChild(shadowGfx);
                    }
                    cache = {
                        buoyContainer,
                        buoyGfx,
                        glowSprite,
                        shadowGfx,
                        lastPulse: -1,
                        hasDrawnOnce: false
                    };
                    this.activeMineCaches.set(mine, cache);
                }

                if (!isVisible) {
                    if (cache.buoyContainer) cache.buoyContainer.visible = false;
                    if (cache.shadowGfx) cache.shadowGfx.visible = false;
                    continue;
                }

                if (cache.buoyContainer) cache.buoyContainer.visible = true;
                if (cache.shadowGfx) cache.shadowGfx.visible = dynShadows;

                if (typeof mine.drawPixiChainAndAnchor === 'function') {
                    mine.drawPixiChainAndAnchor(this.mineChainGraphics, this.mineChainShadowGraphics, gOpacity);
                }

                const pulse = mine.pulseFactor || 0;
                if (cache.glowSprite) {
                    if (pulse > 0.02) {
                        cache.glowSprite.visible = true;
                        cache.glowSprite.alpha = pulse * 0.55;
                        cache.glowSprite.scale.set(((mine.radius || 18) + 14 + pulse * 10) * 2 / 64);
                    } else {
                        cache.glowSprite.visible = false;
                    }
                }

                if (cache.buoyGfx && (!cache.hasDrawnOnce || mine.isDirty || Math.abs(pulse - cache.lastPulse) > 0.015)) {
                    this._drawMineBuoyVector(cache.buoyGfx, mine, pulse);
                    cache.lastPulse = pulse;
                    mine.isDirty = false;
                    cache.hasDrawnOnce = true;
                }

                if (cache.buoyContainer) {
                    cache.buoyContainer.position.set(mine.x, mine.y);
                    cache.buoyContainer.rotation = mine.rotation || 0;
                }

                if (cache.shadowGfx && cache.shadowGfx.visible) {
                    cache.shadowGfx.position.set(mine.x + 14, mine.y + 22);
                    cache.shadowGfx.rotation = mine.rotation || 0;
                    cache.shadowGfx.alpha = 0.40 * gOpacity;
                }
            }

            // Cleanup exploded/dead mines (Zero-allocation reusable callback)
            const minePrune = this._pruneScratch;
            minePrune.length = 0;
            this.activeMineCaches.forEach(this._pruneMineCb);
            for (let i = 0; i < minePrune.length; i++) {
                const mine = minePrune[i];
                const cache = this.activeMineCaches.get(mine);
                if (cache) {
                    if (cache.buoyContainer) {
                        if (this.whaleLayer && typeof this.whaleLayer.removeChild === 'function') this.whaleLayer.removeChild(cache.buoyContainer);
                        cache.buoyContainer.destroy({ children: true, texture: false, baseTexture: false });
                    }
                    if (cache.shadowGfx) {
                        if (this.shadowLayer && typeof this.shadowLayer.removeChild === 'function') this.shadowLayer.removeChild(cache.shadowGfx);
                        cache.shadowGfx.destroy({ children: true });
                    }
                    this.activeMineCaches.delete(mine);
                }
            }
        }

        updateRagdolls(camera, width, height) {
            if (this.ragdollManager) {
                this.ragdollManager.updateRagdolls(camera, width, height);
            }
        }

        renderRagdollShadow(ctx, piece) {
            if (this.ragdollManager) {
                this.ragdollManager.renderRagdollShadow(ctx, piece);
            }
        }

        /**
         * Sync WebGL shader gauge (or fallback vector graphics) for an entity's dodgeball bar.
         */
        _syncDodgeballGaugeForCache(cache, ent, hudTex, useHudSprites, gaugeTime) {
            const hasDbHud = Boolean(ent.heldDodgeball || ent.heldItem || (ent.dodgeballBarFade && ent.dodgeballBarFade > 0.001) || (ent.dodgeballDenyShakeTimer && ent.dodgeballDenyShakeTimer > 0.001));
            const dbLayout = hasDbHud ? this._resolveDodgeballGaugeLayout(ent) : null;
            if (dbLayout) {
                const canShaderGauge = Boolean(useHudSprites && this.dbHudContainer && hudTex && hudTex.dbGaugeBg && hudTex.dbGaugeFrame && this._ensureDbGaugeShaderResources());
                if (canShaderGauge) {
                    if (!cache.dbGroup) {
                        const dbGroup = new PIXI.Container();
                        const dbBgSprite = new PIXI.Sprite(hudTex.dbGaugeBg);
                        dbBgSprite.position.set(-_DB_BAR_TEX_PAD, -_DB_BAR_TEX_PAD);
                        dbBgSprite.scale.set(0.5, 0.5);
                        const dbShader = new PIXI.Shader(this._dbGaugeProgram, {
                            uCharge: 0.0,
                            uTime: 0.0,
                            uAlpha: 0.0,
                            uDenyFlash: 0.0,
                            uCharging: 0.0,
                            uSize: new Float32Array([_DB_BAR_W, _DB_BAR_H])
                        });
                        const dbGaugeMesh = new PIXI.Mesh(this._dbGaugeGeom, dbShader, null, PIXI.DRAW_MODES ? PIXI.DRAW_MODES.TRIANGLES : 4);
                        const dbFrameSprite = new PIXI.Sprite(hudTex.dbGaugeFrame);
                        dbFrameSprite.position.set(-_DB_BAR_TEX_PAD, -_DB_BAR_TEX_PAD);
                        dbFrameSprite.scale.set(0.5, 0.5);
                        dbGroup.addChild(dbBgSprite, dbGaugeMesh, dbFrameSprite);
                        this.dbHudContainer.addChild(dbGroup);
                        cache.dbGroup = dbGroup;
                        cache.dbBgSprite = dbBgSprite;
                        cache.dbGaugeMesh = dbGaugeMesh;
                        cache.dbFrameSprite = dbFrameSprite;
                    }
                    cache.dbGroup.position.set(dbLayout.x, dbLayout.y);
                    cache.dbGroup.visible = true;
                    cache.dbBgSprite.alpha = dbLayout.barAlpha * 0.52;
                    cache.dbBgSprite.tint = dbLayout.isDenyShaking ? 0xfee2e2 : 0xffffff;
                    const u = cache.dbGaugeMesh.shader.uniforms;
                    u.uCharge = dbLayout.charge;
                    u.uTime = gaugeTime;
                    u.uAlpha = dbLayout.effectiveFade;
                    u.uDenyFlash = dbLayout.denyFlash;
                    u.uCharging = dbLayout.isCharging;
                    cache.dbFrameSprite.alpha = dbLayout.barAlpha;
                    cache.dbFrameSprite.tint = dbLayout.isDenyShaking ? 0xdc2626 : 0x000000;
                } else if (this.hudGraphics) {
                    if (cache.dbGroup) cache.dbGroup.visible = false;
                    this._hasVectorHudContent = true;
                    this._drawDodgeballEnergyHUD(this.hudGraphics, ent, dbLayout);
                }
            } else if (cache.dbGroup) {
                cache.dbGroup.visible = false;
            }
        }

        /**
         * Resolve position, opacity, and charge state for the horizontal Dodgeball Energy Gauge.
         * Anchors horizontally above the held dodgeball (or follows the thrown ball while fading out).
         */
        _resolveDodgeballGaugeLayout(ent) {
            const isDenyShaking = Boolean(ent.dodgeballDenyShakeTimer && ent.dodgeballDenyShakeTimer > 0.001);
            const held = ent.heldDodgeball || ent.heldItem;
            const effectiveFade = isDenyShaking
                ? Math.max(ent.dodgeballBarFade || 0, Math.min(1.0, ent.dodgeballDenyShakeTimer / 0.25))
                : (ent.dodgeballBarFade || 0);
            if (effectiveFade <= 0.001) return null;

            const clampedFade = Math.max(0, Math.min(1.0, effectiveFade));
            const rawCharge = held ? (held.spinCharge || 0) : (ent.lastDodgeballCharge || 0);

            let ballRx, ballRy, ballR;
            const lastThrown = ent.lastThrownDodgeball || ent.lastThrownItem;
            const thrown = (!held && lastThrown && !lastThrown.isDead &&
                (!lastThrown.carrier || lastThrown.carrier === ent))
                ? lastThrown
                : null;
            const trackedBall = held || thrown;
            const maxChargeSource = trackedBall || ((!held && !ent.lastThrownDodgeball && ent.lastThrownItem) ? ent.lastThrownItem : null);
            const maxChargeCap = (maxChargeSource && typeof maxChargeSource.getMaxCharge === 'function')
                ? (maxChargeSource.getMaxCharge() || 1.0)
                : 1.0;
            const charge = Math.max(0, Math.min(1.0, maxChargeCap > 0 ? (rawCharge / maxChargeCap) : rawCharge));

            if (trackedBall && typeof trackedBall.x === 'number' && typeof trackedBall.y === 'number') {
                const elev = (held && typeof trackedBall.getShadowElevation === 'function')
                    ? trackedBall.getShadowElevation()
                    : ((typeof trackedBall.getElevation === 'function') ? trackedBall.getElevation() : 0.38);
                const renderScale = 1.0 + 0.18 * elev;
                ballR = (trackedBall.radius || 21) * renderScale;
                ballRx = trackedBall.x - 4.0 * elev;
                ballRy = trackedBall.y - 8.0 * elev;
                ent._lastDbAnchorX = ballRx;
                ent._lastDbAnchorY = ballRy;
                ent._lastDbAnchorR = ballR;
            } else if (ent._lastDbAnchorX !== undefined && ent._lastDbAnchorY !== undefined) {
                ballR = ent._lastDbAnchorR || (21 * (1.0 + 0.18 * 0.38));
                ballRx = ent._lastDbAnchorX;
                ballRy = ent._lastDbAnchorY;
            } else {
                const tusk = (typeof ent.getTuskLine === 'function') ? ent.getTuskLine() : null;
                const elev = 0.38;
                ballR = ent._lastDbAnchorR || (21 * (1.0 + 0.18 * elev));
                if (tusk) {
                    ballRx = tusk.tipX - 4.0 * elev;
                    ballRy = tusk.tipY - 8.0 * elev;
                } else {
                    ballRx = ent.x + Math.cos(ent.angle || 0) * 52 - 4.0 * elev;
                    ballRy = ent.y + Math.sin(ent.angle || 0) * 52 - 8.0 * elev;
                }
            }

            let shakeOffX = 0.0;
            let shakeOffY = 0.0;
            let denyFlash = 0.0;
            if (isDenyShaking) {
                const dtEl = (ent.dodgeballDenyShakeElapsed !== undefined) ? ent.dodgeballDenyShakeElapsed : (0.7 - ent.dodgeballDenyShakeTimer);
                const decay = Math.min(1.0, ent.dodgeballDenyShakeTimer / 0.15);
                shakeOffX = Math.sin(dtEl * Math.PI * 2 * 28.0) * 2.6 * decay;
                shakeOffY = Math.cos(dtEl * Math.PI * 2 * 35.0) * 1.1 * decay;
                denyFlash = decay;
            }

            _dbLayoutScratch.x = ballRx - _DB_BAR_W * 0.5 + shakeOffX;
            _dbLayoutScratch.y = ballRy - ballR - _DB_BAR_H - _DB_BAR_PAD_Y + shakeOffY;
            _dbLayoutScratch.effectiveFade = clampedFade;
            _dbLayoutScratch.barAlpha = clampedFade * 0.90;
            _dbLayoutScratch.contentAlpha = clampedFade * 0.80;
            _dbLayoutScratch.charge = charge;
            _dbLayoutScratch.isDenyShaking = isDenyShaking;
            _dbLayoutScratch.denyFlash = denyFlash;
            _dbLayoutScratch.isCharging = ent.isDodgeballCharging ? 1.0 : 0.0;
            return _dbLayoutScratch;
        }

        /**
         * Vector Graphics fallback for the horizontal Dodgeball Energy Gauge (used when WebGL shader
         * meshes are unavailable, e.g. headless unit-test mocks).
         */
        _drawDodgeballEnergyHUD(hg, ent, layoutOpt) {
            const layout = layoutOpt || this._resolveDodgeballGaugeLayout(ent);
            if (!layout) return;

            const barX = layout.x;
            const barY = layout.y;
            const barW = _DB_BAR_W;
            const barH = _DB_BAR_H;
            const barAlpha = layout.barAlpha;
            const contentAlpha = layout.contentAlpha;
            const charge = layout.charge;
            const isDenyShaking = layout.isDenyShaking;
            const borderCol = isDenyShaking ? 0xdc2626 : 0x000000;

            // 1. Translucent XP-bar interior backdrop (white/frosted so floor shows subtly through)
            hg.lineStyle(0);
            hg.beginFill(isDenyShaking ? 0xfee2e2 : 0xffffff, barAlpha * 0.52);
            hg.drawRect(barX, barY, barW, barH);
            hg.endFill();

            // 2. Blended XP-lime-green -> yellow -> red horizontal energy fill
            const innerPad = 1.2;
            const innerX = barX + innerPad;
            const innerY = barY + innerPad;
            const innerW = barW - innerPad * 2;
            const innerH = barH - innerPad * 2;
            const fillW = innerW * charge;

            if (fillW > 0.5) {
                const slices = 10;
                const sliceW = innerW / slices;
                for (let s = 0; s < slices; s++) {
                    const u0 = s / slices;
                    const u1 = (s + 1) / slices;
                    if (u0 >= charge) break;
                    const sx = innerX + s * sliceW;
                    const sw = Math.min(sliceW + 0.35, innerX + fillW - sx);
                    if (sw <= 0.05) continue;
                    const uMid = Math.min(charge, (u0 + u1) * 0.5);
                    const col = _sampleDbGaugeColorHex(uMid);
                    hg.beginFill(col, contentAlpha);
                    hg.drawRect(sx, innerY, sw, innerH);
                    hg.endFill();
                }
            }

            // 3. Red denial tint overlay if attempting to shoot on enemy side
            if (isDenyShaking) {
                const redOverlayAlpha = Math.max(0.05, barAlpha * 0.50 * layout.denyFlash);
                hg.beginFill(0xef4444, redOverlayAlpha);
                hg.drawRect(innerX, innerY, innerW, innerH);
                hg.endFill();
            }

            // 4. Ruler tick marks along top inner wall (matching reference pic)
            hg.lineStyle(1.1, borderCol, barAlpha * 0.85);
            for (let t = 1; t <= 9; t++) {
                const tx = barX + barW * (t * 0.1);
                const tickLen = (t === 5 || t === 8) ? (barH * 0.48) : (barH * 0.34);
                hg.moveTo(tx, barY + 1.0);
                hg.lineTo(tx, barY + 1.0 + tickLen);
            }

            // 5. Crisp black square outer border (2px)
            hg.lineStyle(2.05, borderCol, barAlpha);
            hg.drawRect(barX, barY, barW, barH);
            hg.lineStyle(0);
        }

        destroy() {
            if (this.dbHudContainer) {
                if (this.whaleLayer && typeof this.whaleLayer.removeChild === 'function') {
                    this.whaleLayer.removeChild(this.dbHudContainer);
                }
                this.dbHudContainer.destroy({ children: true });
                this.dbHudContainer = null;
            }
            if (this._dbGaugeGeom && typeof this._dbGaugeGeom.destroy === 'function') {
                this._dbGaugeGeom.destroy();
            }
            this._dbGaugeGeom = null;
            this._dbGaugeProgram = null;
            if (this._hudSpritePool && PixiUtils && PixiUtils.destroySpritePool) {
                PixiUtils.destroySpritePool(this._hudSpritePool);
                this._hudSpritePool = null;
            }
            if (this.hudSpriteContainer) {
                if (this.whaleLayer && typeof this.whaleLayer.removeChild === 'function') {
                    this.whaleLayer.removeChild(this.hudSpriteContainer);
                }
                this.hudSpriteContainer.destroy({ children: true });
                this.hudSpriteContainer = null;
            }
            if (this._hudTextures) {
                const ht = this._hudTextures;
                if (ht.solid && typeof ht.solid.destroy === 'function') ht.solid.destroy(true);
                if (ht.squareFrame && typeof ht.squareFrame.destroy === 'function') ht.squareFrame.destroy(true);
                if (ht.squidEnergyFrame && typeof ht.squidEnergyFrame.destroy === 'function') ht.squidEnergyFrame.destroy(true);
                if (ht.healthBg && typeof ht.healthBg.destroy === 'function') ht.healthBg.destroy(true);
                if (ht.tankChamberBg && typeof ht.tankChamberBg.destroy === 'function') ht.tankChamberBg.destroy(true);
                if (ht.tankOverlay && typeof ht.tankOverlay.destroy === 'function') ht.tankOverlay.destroy(true);
                if (ht.dbGaugeBg && typeof ht.dbGaugeBg.destroy === 'function') ht.dbGaugeBg.destroy(true);
                if (ht.dbGaugeFrame && typeof ht.dbGaugeFrame.destroy === 'function') ht.dbGaugeFrame.destroy(true);
                this._hudTextures = null;
            }
            if (this.hudGraphics) {
                if (this.whaleLayer && typeof this.whaleLayer.removeChild === 'function') {
                    this.whaleLayer.removeChild(this.hudGraphics);
                }
                this.hudGraphics.destroy();
                this.hudGraphics = null;
            }
            for (const cache of this.activeWhaleCaches.values()) {
                this._destroyWhaleCacheExtras(cache);
                if (cache.nameEl) {
                    if (cache.nameEl.parentNode) cache.nameEl.parentNode.removeChild(cache.nameEl);
                    cache.nameEl = null;
                }
                if (cache.graphics) {
                    if (this.whaleLayer && typeof this.whaleLayer.removeChild === 'function') {
                        this.whaleLayer.removeChild(cache.graphics);
                    }
                    if (typeof cache.graphics.destroy === 'function') {
                        cache.graphics.destroy({ children: true });
                    }
                } else if (cache.sprite && typeof cache.sprite.destroy === 'function') {
                    cache.sprite.destroy({ children: true, texture: true, baseTexture: true });
                }
                if (cache.shadowGraphics) {
                    if (this.shadowLayer && typeof this.shadowLayer.removeChild === 'function') {
                        this.shadowLayer.removeChild(cache.shadowGraphics);
                    }
                    if (typeof cache.shadowGraphics.destroy === 'function') {
                        cache.shadowGraphics.destroy({ children: true });
                    }
                } else if (cache.shadowSprite && typeof cache.shadowSprite.destroy === 'function') {
                    cache.shadowSprite.destroy({ children: true, texture: false, baseTexture: false });
                }
            }
            this.activeWhaleCaches.clear();

            for (const cache of this.activeDepositCaches.values()) {
                if (cache.container) {
                    if (this.whaleLayer && typeof this.whaleLayer.removeChild === 'function') this.whaleLayer.removeChild(cache.container);
                    cache.container.destroy({ children: true, texture: false, baseTexture: false });
                }
            }
            this.activeDepositCaches.clear();

            if (this.mineChainGraphics) {
                if (this.whaleLayer && typeof this.whaleLayer.removeChild === 'function') {
                    this.whaleLayer.removeChild(this.mineChainGraphics);
                }
                this.mineChainGraphics.destroy();
                this.mineChainGraphics = null;
            }
            if (this.mineChainShadowGraphics) {
                if (this.shadowLayer && typeof this.shadowLayer.removeChild === 'function') {
                    this.shadowLayer.removeChild(this.mineChainShadowGraphics);
                }
                this.mineChainShadowGraphics.destroy();
                this.mineChainShadowGraphics = null;
            }
            if (this.dashBlurGraphics) {
                if (this.whaleLayer && typeof this.whaleLayer.removeChild === 'function') {
                    this.whaleLayer.removeChild(this.dashBlurGraphics);
                }
                this.dashBlurGraphics.destroy();
                this.dashBlurGraphics = null;
            }
            if (this.dashBlurShadowGraphics) {
                if (this.shadowLayer && typeof this.shadowLayer.removeChild === 'function') {
                    this.shadowLayer.removeChild(this.dashBlurShadowGraphics);
                }
                this.dashBlurShadowGraphics.destroy();
                this.dashBlurShadowGraphics = null;
            }
            for (const cache of this.activeMineCaches.values()) {
                if (cache.buoyContainer) {
                    if (this.whaleLayer && typeof this.whaleLayer.removeChild === 'function') this.whaleLayer.removeChild(cache.buoyContainer);
                    cache.buoyContainer.destroy({ children: true, texture: false, baseTexture: false });
                }
                if (cache.shadowGfx) {
                    if (this.shadowLayer && typeof this.shadowLayer.removeChild === 'function') this.shadowLayer.removeChild(cache.shadowGfx);
                    cache.shadowGfx.destroy({ children: true });
                }
            }
            this.activeMineCaches.clear();

            if (this.ragdollManager) {
                this.ragdollManager.destroy();
            }
            if (this.meshRenderer) {
                this.meshRenderer.destroy();
                this.meshRenderer = null;
            }
        }
    }

    PixiEntityManager.calculateWhaleBoxSize = calculateWhaleBoxSize;
    return PixiEntityManager;
}));
