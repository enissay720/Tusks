// HarpoonProjectile PixiJS WebGL Rendering Methods
// HarpoonProjectile PixiJS WebGL Rendering Methods
var _harpoonSpriteTextures = null;
function _ensureHarpoonSpriteTextures() {
    if (_harpoonSpriteTextures) return _harpoonSpriteTextures;
    if (typeof PIXI === 'undefined' || !PIXI.Graphics || typeof PixiUtils === 'undefined' || !PixiUtils.getRenderer()) {
        return null;
    }
    const aaScale = 4;
    const texOpts = (PIXI.SCALE_MODES && PIXI.SCALE_MODES.LINEAR !== undefined) ? { scaleMode: PIXI.SCALE_MODES.LINEAR } : null;
    const spearW = 68;
    const spearH = 34;
    const ox = 28;
    const oy = 17;

    // 1. Detailed Primary Harpoon Spear
    const g = new PIXI.Graphics();
    g.lineStyle(1.8, 0x1e293b, 1.0);
    g.beginFill(0x334155, 1.0);
    g.drawPolygon([-22, -4, -18, -4, -18, 4, -22, 4]);
    g.endFill();

    g.lineStyle(0.8, 0x2b1508, 1.0);
    g.beginFill(0x8c5028, 1.0);
    g.drawPolygon([-19, -2.6, 6, -2.6, 6, 2.6, -19, 2.6]);
    g.endFill();

    g.lineStyle(1.8, 0x331c0d, 1.0);
    const wrapX = [-14, -9, -4, 1, 5.5];
    for (let i = 0; i < wrapX.length; i++) {
        g.moveTo(wrapX[i], -3.0);
        g.lineTo(wrapX[i], 3.0);
    }

    g.lineStyle(0.6, 0x334155, 1.0);
    g.beginFill(0x64748b, 1.0);
    g.drawPolygon([6, -1.6, 17, -1.6, 17, 1.6, 6, 1.6]);
    g.endFill();

    g.lineStyle(0.8, 0x94a3b8, 1.0);
    g.moveTo(6, -1.4);
    g.lineTo(17, -1.4);

    g.lineStyle(1.0, 0x334155, 1.0);
    g.beginFill(0xcbd5e1, 1.0);
    g.drawPolygon([31, 0, 17, -2.2, 18, 1.8, 14, 11.0, 24, 7.2]);
    g.endFill();

    g.lineStyle(0);
    g.beginFill(0x475569, 1.0);
    g.drawPolygon([18, 1.8, 14, 11.0, 18, 5.0]);
    g.endFill();

    g.lineStyle(1.0, 0x94a3b8, 1.0);
    g.moveTo(17, 0);
    g.lineTo(30, 0);

    // 2. Motion-Blur Ghost Harpoon Spear
    const gg = new PIXI.Graphics();
    gg.lineStyle(1.0, 0x331c0d, 0.7);
    gg.beginFill(0x8c5028, 0.75);
    gg.drawPolygon([-19, -2.6, 6, -2.6, 6, 2.6, -19, 2.6]);
    gg.endFill();
    gg.lineStyle(1.0, 0x475569, 0.85);
    gg.beginFill(0xcbd5e1, 1.0);
    gg.drawPolygon([31, 0, 17, -2.2, 18, 1.8, 14, 11.0, 24, 7.2]);
    gg.endFill();

    // 3. Shadow Harpoon Silhouette
    const sg = new PIXI.Graphics();
    sg.lineStyle(0);
    sg.beginFill(0x0f172a, 1.0);
    sg.drawPolygon([-19, -2.6, 6, -2.6, 6, 2.6, -19, 2.6]);
    sg.drawPolygon([31, 0, 17, -2.2, 18, 1.8, 14, 11.0, 24, 7.2]);
    sg.endFill();

    // 4. Harpoon Reticle Bar (15x3.2 + 1px black border, white interior for tinting)
    const rg = new PIXI.Graphics();
    rg.lineStyle(1.0, 0x000000, 1.0);
    rg.beginFill(0xffffff, 1.0);
    rg.drawRect(0, 0, 15.0, 3.2);
    rg.endFill();

    // 5. Cavitation Wake Streak (1px height unit line)
    const wg = new PIXI.Graphics();
    wg.lineStyle(0);
    wg.beginFill(0x93c5fd, 1.0);
    wg.drawRect(0, 0, 32, 2);
    wg.endFill();

    _harpoonSpriteTextures = {
        aaScale,
        anchorX: ox / spearW,
        anchorY: oy / spearH,
        spear: PixiUtils.bakeGraphicsTexture(g, spearW * aaScale, spearH * aaScale, ox * aaScale, oy * aaScale, aaScale, aaScale, texOpts),
        ghost: PixiUtils.bakeGraphicsTexture(gg, spearW * aaScale, spearH * aaScale, ox * aaScale, oy * aaScale, aaScale, aaScale, texOpts),
        shadow: PixiUtils.bakeGraphicsTexture(sg, spearW * aaScale, spearH * aaScale, ox * aaScale, oy * aaScale, aaScale, aaScale, texOpts),
        reticleBar: PixiUtils.bakeGraphicsTexture(rg, 20 * aaScale, 8 * aaScale, 2.5 * aaScale, 2.4 * aaScale, aaScale, aaScale, texOpts),
        wake: PixiUtils.bakeGraphicsTexture(wg, 32, 2, 0, 0, 1, 1)
    };
    return _harpoonSpriteTextures;
}

HarpoonProjectile.prototype.renderPixiShadow = function(shadowG, globalShadowOpacity = 0.45) {
    if (!shadowG || this.isDocked || (typeof harpoonShadowEnabled !== 'undefined' && !harpoonShadowEnabled)) return;
    const sunOffX = 10;
    const sunOffY = 14;
    const floorRatio = 0.38;
    const currentElev = floorRatio + (1.0 - floorRatio) * Math.max(0, Math.min(1.0, this.elevation));
    const offX = sunOffX * currentElev;
    const offY = sunOffY * currentElev;
    const contactDarken = 1.0 + (1.0 - this.elevation) * 0.25;
    const alpha = Math.max(0.04, Math.min(0.55, globalShadowOpacity * 0.70 * contactDarken));
    const shooterElev = (this.shooter && typeof this.shooter.elevation === 'number') ? this.shooter.elevation : 1.0;

    // 1. Draw Rope Tether Shadow
    if (this.tether && typeof this.tether.renderPixiShadow === 'function') {
        this.tether.renderPixiShadow(shadowG, sunOffX, sunOffY, floorRatio, this.elevation, shooterElev, alpha * 0.85);
        shadowG._hasVectorContent = true;
    }

    // 2. Draw Harpoon Spear Shadow
    const sc = (0.88 + 0.12 * Math.max(0, Math.min(1.0, this.elevation))) * 0.95;
    const sx = this.x + offX;
    const sy = this.y + offY;

    const pool = shadowG._projShadowPool;
    const texPack = pool ? _ensureHarpoonSpriteTextures() : null;
    if (pool && texPack && texPack.shadow && typeof PixiUtils !== 'undefined' && PixiUtils.acquirePooledSprite) {
        const spScale = sc / (texPack.aaScale || 1);
        const sp = PixiUtils.acquirePooledSprite(pool, texPack.shadow);
        if (sp) {
            sp.anchor.set(texPack.anchorX, texPack.anchorY);
            sp.position.set(sx, sy);
            sp.rotation = this.angle;
            sp.scale.set(spScale, spScale);
            sp.alpha = alpha;
            return;
        }
    }

    const cosA = Math.cos(this.angle) * sc;
    const sinA = Math.sin(this.angle) * sc;

    shadowG.lineStyle(0);
    shadowG.beginFill(0x0f172a, alpha);
    // Shaft
    shadowG.drawPolygon([
        sx + (-19) * cosA - (-2.6) * sinA, sy + (-19) * sinA + (-2.6) * cosA,
        sx + (6) * cosA - (-2.6) * sinA,   sy + (6) * sinA + (-2.6) * cosA,
        sx + (6) * cosA - (2.6) * sinA,    sy + (6) * sinA + (2.6) * cosA,
        sx + (-19) * cosA - (2.6) * sinA,  sy + (-19) * sinA + (2.6) * cosA
    ]);
    // Head
    shadowG.drawPolygon([
        sx + (31) * cosA - (0) * sinA,    sy + (31) * sinA + (0) * cosA,
        sx + (17) * cosA - (-2.2) * sinA, sy + (17) * sinA + (-2.2) * cosA,
        sx + (18) * cosA - (1.8) * sinA,  sy + (18) * sinA + (1.8) * cosA,
        sx + (14) * cosA - (11.0) * sinA, sy + (14) * sinA + (11.0) * cosA,
        sx + (24) * cosA - (7.2) * sinA,  sy + (24) * sinA + (7.2) * cosA
    ]);
    shadowG.endFill();
}

HarpoonProjectile.prototype.renderPixi = function(graphics) {
    if (this.isDocked) {
        // When docked, drawn directly on snout by Narwhal.draw() to avoid duplicate rendering
        return;
    }

    const curSpeed = Math.hypot(this.vx, this.vy);
    const blurMulti = curSpeed > 120 ? Math.min(1.0, (curSpeed - 120) / 600) : 0;
    const dirX = curSpeed > 0.1 ? (this.vx / curSpeed) : Math.cos(this.angle);
    const dirY = curSpeed > 0.1 ? (this.vy / curSpeed) : Math.sin(this.angle);
    const drawScale = 0.88 + 0.12 * Math.max(0, Math.min(1.0, this.elevation));

    // 1. Draw Rope Tether with Speed-Proportional Motion Blur
    if (this.tether && typeof this.tether.renderPixi === 'function') {
        this.tether.renderPixi(graphics, blurMulti, dirX, dirY);
        graphics._hasVectorContent = true;
    }

    const pool = graphics._projSpritePool;
    const texPack = pool ? _ensureHarpoonSpriteTextures() : null;
    if (pool && texPack && texPack.spear && typeof PixiUtils !== 'undefined' && PixiUtils.acquirePooledSprite) {
        const hx = this.x;
        const hy = this.y;
        const spScale = drawScale / (texPack.aaScale || 1);
        if (blurMulti > 0.05 && (typeof harpoonMotionBlurEnabled === 'undefined' || harpoonMotionBlurEnabled)) {
            const ghostDistances = [18.0, 36.0, 56.0];
            const ghostAlphas = [0.48, 0.30, 0.16];
            for (let pass = 0; pass < 3; pass++) {
                const spGhost = PixiUtils.acquirePooledSprite(pool, texPack.ghost);
                if (spGhost) {
                    spGhost.anchor.set(texPack.anchorX, texPack.anchorY);
                    spGhost.position.set(hx - dirX * ghostDistances[pass] * blurMulti, hy - dirY * ghostDistances[pass] * blurMulti);
                    spGhost.rotation = this.angle;
                    spGhost.scale.set(spScale, spScale);
                    spGhost.alpha = ghostAlphas[pass] * blurMulti;
                }
            }
            if (texPack.wake) {
                const cosA = Math.cos(this.angle) * drawScale;
                const sinA = Math.sin(this.angle) * drawScale;
                const streakLen = 42.0 * blurMulti;
                const wakeAng = Math.atan2(-dirY, -dirX);
                const wakeAlpha = 0.45 * blurMulti;

                const spW1 = PixiUtils.acquirePooledSprite(pool, texPack.wake);
                if (spW1) {
                    spW1.anchor.set(0, 0.5);
                    spW1.position.set(hx + 14 * cosA - 11.0 * sinA, hy + 14 * sinA + 11.0 * cosA);
                    spW1.rotation = wakeAng;
                    spW1.scale.set(streakLen / 32.0, (1.6 * drawScale) / 2.0);
                    spW1.alpha = wakeAlpha;
                }
                const spW2 = PixiUtils.acquirePooledSprite(pool, texPack.wake);
                if (spW2) {
                    spW2.anchor.set(0, 0.5);
                    spW2.position.set(hx + 17 * cosA - (-2.2) * sinA, hy + 17 * sinA + (-2.2) * cosA);
                    spW2.rotation = wakeAng;
                    spW2.scale.set((streakLen * 0.75) / 32.0, (1.6 * drawScale) / 2.0);
                    spW2.alpha = wakeAlpha;
                }
            }
        }

        const sp = PixiUtils.acquirePooledSprite(pool, texPack.spear);
        if (sp) {
            sp.anchor.set(texPack.anchorX, texPack.anchorY);
            sp.position.set(hx, hy);
            sp.rotation = this.angle;
            sp.scale.set(spScale, spScale);
            return;
        }
    }

    const cosA = Math.cos(this.angle) * drawScale;
    const sinA = Math.sin(this.angle) * drawScale;
    const hx = this.x;
    const hy = this.y;

    // 2. Harpoon Motion Blur (3 ghost passes)
    if (blurMulti > 0.05 && (typeof harpoonMotionBlurEnabled === 'undefined' || harpoonMotionBlurEnabled)) {
        const ghostDistances = [18.0, 36.0, 56.0];
        const ghostAlphas = [0.48, 0.30, 0.16];
        for (let pass = 0; pass < 3; pass++) {
            const gx = hx - dirX * ghostDistances[pass] * blurMulti;
            const gy = hy - dirY * ghostDistances[pass] * blurMulti;
            const gAlpha = ghostAlphas[pass] * blurMulti;

            // Shaft ghost
            graphics.lineStyle(1.0 * drawScale, 0x331c0d, gAlpha * 0.7);
            graphics.beginFill(0x8c5028, gAlpha * 0.75);
            graphics.drawPolygon([
                gx + (-19) * cosA - (-2.6) * sinA, gy + (-19) * sinA + (-2.6) * cosA,
                gx + (6) * cosA - (-2.6) * sinA,   gy + (6) * sinA + (-2.6) * cosA,
                gx + (6) * cosA - (2.6) * sinA,    gy + (6) * sinA + (2.6) * cosA,
                gx + (-19) * cosA - (2.6) * sinA,  gy + (-19) * sinA + (2.6) * cosA
            ]);
            graphics.endFill();

            // Head ghost
            graphics.lineStyle(1.0 * drawScale, 0x475569, gAlpha * 0.85);
            graphics.beginFill(0xcbd5e1, gAlpha);
            graphics.drawPolygon([
                gx + (31) * cosA - (0) * sinA,    gy + (31) * sinA + (0) * cosA,
                gx + (17) * cosA - (-2.2) * sinA, gy + (17) * sinA + (-2.2) * cosA,
                gx + (18) * cosA - (1.8) * sinA,  gy + (18) * sinA + (1.8) * cosA,
                gx + (14) * cosA - (11.0) * sinA, gy + (14) * sinA + (11.0) * cosA,
                gx + (24) * cosA - (7.2) * sinA,  gy + (24) * sinA + (7.2) * cosA
            ]);
            graphics.endFill();
        }

        // High-speed aquatic cavitation wake streaks from the sharp steel barb tip and head edges
        const streakLen = 42.0 * blurMulti;
        const barbTipX = hx + (14) * cosA - (11.0) * sinA;
        const barbTipY = hy + (14) * sinA + (11.0) * cosA;
        const topJunctX = hx + (17) * cosA - (-2.2) * sinA;
        const topJunctY = hy + (17) * sinA + (-2.2) * cosA;

        graphics.lineStyle(1.6 * drawScale, 0x93c5fd, 0.45 * blurMulti);
        graphics.moveTo(barbTipX, barbTipY);
        graphics.lineTo(barbTipX - dirX * streakLen, barbTipY - dirY * streakLen);
        graphics.moveTo(topJunctX, topJunctY);
        graphics.lineTo(topJunctX - dirX * (streakLen * 0.75), topJunctY - dirY * (streakLen * 0.75));
    }

    // 3. Render Primary Harpoon (scaled by drawScale)
    // 1. Mounting Socket Clamp / Eyelet
    graphics.lineStyle(1.8 * drawScale, 0x1e293b, 1.0);
    graphics.beginFill(0x334155, 1.0);
    graphics.drawPolygon([
        hx + (-22) * cosA - (-4) * sinA, hy + (-22) * sinA + (-4) * cosA,
        hx + (-18) * cosA - (-4) * sinA, hy + (-18) * sinA + (-4) * cosA,
        hx + (-18) * cosA - (4) * sinA,  hy + (-18) * sinA + (4) * cosA,
        hx + (-22) * cosA - (4) * sinA,  hy + (-22) * sinA + (4) * cosA
    ]);
    graphics.endFill();

    // 2. Banded Wooden Shaft
    graphics.lineStyle(0.8 * drawScale, 0x2b1508, 1.0);
    graphics.beginFill(0x8c5028, 1.0);
    graphics.drawPolygon([
        hx + (-19) * cosA - (-2.6) * sinA, hy + (-19) * sinA + (-2.6) * cosA,
        hx + (6) * cosA - (-2.6) * sinA,   hy + (6) * sinA + (-2.6) * cosA,
        hx + (6) * cosA - (2.6) * sinA,    hy + (6) * sinA + (2.6) * cosA,
        hx + (-19) * cosA - (2.6) * sinA,  hy + (-19) * sinA + (2.6) * cosA
    ]);
    graphics.endFill();

    // 5 Segmented Wrapping Bands
    graphics.lineStyle(1.8 * drawScale, 0x331c0d, 1.0);
    const wrapX = [-14, -9, -4, 1, 5.5];
    for (let i = 0; i < wrapX.length; i++) {
        const bx = wrapX[i];
        graphics.moveTo(hx + bx * cosA - (-3.0) * sinA, hy + bx * sinA + (-3.0) * cosA);
        graphics.lineTo(hx + bx * cosA - (3.0) * sinA,  hy + bx * sinA + (3.0) * cosA);
    }

    // 3. Forged Steel Shank
    graphics.lineStyle(0.6 * drawScale, 0x334155, 1.0);
    graphics.beginFill(0x64748b, 1.0);
    graphics.drawPolygon([
        hx + (6) * cosA - (-1.6) * sinA,  hy + (6) * sinA + (-1.6) * cosA,
        hx + (17) * cosA - (-1.6) * sinA, hy + (17) * sinA + (-1.6) * cosA,
        hx + (17) * cosA - (1.6) * sinA,  hy + (17) * sinA + (1.6) * cosA,
        hx + (6) * cosA - (1.6) * sinA,   hy + (6) * sinA + (1.6) * cosA
    ]);
    graphics.endFill();

    // Shank highlight edge
    graphics.lineStyle(0.8 * drawScale, 0x94a3b8, 1.0);
    graphics.moveTo(hx + (6) * cosA - (-1.4) * sinA, hy + (6) * sinA + (-1.4) * cosA);
    graphics.lineTo(hx + (17) * cosA - (-1.4) * sinA, hy + (17) * sinA + (-1.4) * cosA);

    // 4. Single-Flue Harpoon Head (Images 1 & 2)
    graphics.lineStyle(1.0 * drawScale, 0x334155, 1.0);
    graphics.beginFill(0xcbd5e1, 1.0);
    graphics.drawPolygon([
        hx + (31) * cosA - (0) * sinA,    hy + (31) * sinA + (0) * cosA,    // acute tip
        hx + (17) * cosA - (-2.2) * sinA, hy + (17) * sinA + (-2.2) * cosA, // top shank junction
        hx + (18) * cosA - (1.8) * sinA,  hy + (18) * sinA + (1.8) * cosA,  // inner barb return
        hx + (14) * cosA - (11.0) * sinA, hy + (14) * sinA + (11.0) * cosA, // backward barb tip!
        hx + (24) * cosA - (7.2) * sinA,  hy + (24) * sinA + (7.2) * cosA   // outer cutting curve
    ]);
    graphics.endFill();

    // Inner barb shadow
    graphics.lineStyle(0);
    graphics.beginFill(0x475569, 1.0);
    graphics.drawPolygon([
        hx + (18) * cosA - (1.8) * sinA,  hy + (18) * sinA + (1.8) * cosA,
        hx + (14) * cosA - (11.0) * sinA, hy + (14) * sinA + (11.0) * cosA,
        hx + (18) * cosA - (5.0) * sinA,  hy + (18) * sinA + (5.0) * cosA
    ]);
    graphics.endFill();

    // Centerline forged bevel line
    graphics.lineStyle(1.0 * drawScale, 0x94a3b8, 1.0);
    graphics.moveTo(hx + (17) * cosA, hy + (17) * sinA);
    graphics.lineTo(hx + (30) * cosA, hy + (30) * sinA);
}

/**
 * Raycasts along the whale's current facing angle to find the closest collision surface point
 * against obstacles, living enemy whales (tusks & body spine nodes), and fauna (fish & crabs).
 * Returns the clamped distance (zero allocations).
 */
HarpoonProjectile.prototype.castAimRay = function(snoutX, snoutY, dirX, dirY, maxDist, optObstacles, optEntities, optFish, optCrabs) {
    let closestDist = maxDist;

    // 1. Obstacles (Boulders & Shipwreck Parts)
    const obsList = optObstacles || ((typeof obstacles !== 'undefined' && Array.isArray(obstacles)) ? obstacles : null);
    if (obsList && obsList.length > 0) {
        for (let i = 0; i < obsList.length; i++) {
            const obs = obsList[i];
            if (!obs) continue;

            const isBox = Boolean(obs.width !== undefined && obs.height !== undefined && obs.angle !== undefined && obs.type !== 'ship_anchor' && (!obs.type || !obs.type.startsWith('boulder')));
            const obsR = isBox ? Math.max(obs.width, obs.height) * 0.6 : (obs.radius || 50);

            // AABB broadphase pruning before heavy geometry
            if (Math.abs(obs.x - snoutX) > closestDist + obsR || Math.abs(obs.y - snoutY) > closestDist + obsR) continue;

            let tHit = -1;
            if (isBox) {
                tHit = _rayIntersectOBB(snoutX, snoutY, dirX, dirY, obs.x, obs.y, obs.angle, obs.width, obs.height);
            } else {
                tHit = _rayIntersectCircle(snoutX, snoutY, dirX, dirY, obs.x, obs.y, obs.radius || 50);
            }

            if (tHit >= 0 && tHit < closestDist) {
                closestDist = tHit;
            }
        }
    }

    // 1.1 Mineral Deposits
    const minList = (typeof mineralDeposits !== 'undefined' && Array.isArray(mineralDeposits)) ? mineralDeposits : null;
    if (minList && minList.length > 0) {
        for (let i = 0; i < minList.length; i++) {
            const dep = minList[i];
            if (!dep || dep.isDead) continue;
            const depR = dep.radius || 30;
            if (Math.abs(dep.x - snoutX) > closestDist + depR || Math.abs(dep.y - snoutY) > closestDist + depR) continue;

            const tHit = _rayIntersectCircle(snoutX, snoutY, dirX, dirY, dep.x, dep.y, depR);
            if (tHit >= 0 && tHit < closestDist) {
                closestDist = tHit;
            }
        }
    }

    // 2. Whales (Alive other whales / bots: Tusks & Body Spine Segments)
    // Harpoon only collides with alive whales, not corpses or severed segments
    const whaleList = optEntities || ((typeof entities !== 'undefined' && Array.isArray(entities)) ? entities : ((typeof aliveWhales !== 'undefined' && Array.isArray(aliveWhales)) ? aliveWhales : null));
    if (whaleList && whaleList.length > 0) {
        const shooter = this.shooter;
        for (let i = 0; i < whaleList.length; i++) {
            const other = whaleList[i];
            if (!other || other === shooter || other.isDead) continue;
            if (shooter && shooter.team !== 0 && shooter.team === other.team) continue;

            // AABB pruning on whale center
            if (Math.abs(other.x - snoutX) > closestDist + 220 || Math.abs(other.y - snoutY) > closestDist + 220) continue;

            // 2A. Enemy Tusk Line Segment & Tip
            if (typeof other.getTuskLine === 'function') {
                const tusk = other.getTuskLine();
                if (tusk && !tusk.isDummy) {
                    const tTusk = _rayIntersectSegment(snoutX, snoutY, dirX, dirY, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY);
                    if (tTusk >= 0 && tTusk < closestDist) {
                        closestDist = tTusk;
                    }
                    const tTip = _rayIntersectCircle(snoutX, snoutY, dirX, dirY, tusk.tipX, tusk.tipY, 6);
                    if (tTip >= 0 && tTip < closestDist) {
                        closestDist = tTip;
                    }
                }
            }

            // 2B. Body Spine Segments / Nodes
            const nodes = other.nodes;
            if (nodes && nodes.length > 0) {
                for (let n = 0; n < nodes.length; n++) {
                    const node = nodes[n];
                    if (!node) continue;
                    const nRadius = node.radius || other.baseWidth || 14;
                    if (Math.abs(node.x - snoutX) > closestDist + nRadius || Math.abs(node.y - snoutY) > closestDist + nRadius) continue;

                    const tNode = _rayIntersectCircle(snoutX, snoutY, dirX, dirY, node.x, node.y, nRadius);
                    if (tNode >= 0 && tNode < closestDist) {
                        closestDist = tNode;
                    }
                }
            }
        }
    }

    // 3. Fauna (Fish & Crabs)
    const fishList = (typeof faunaEnabled === 'undefined' || (faunaEnabled && faunaFishEnabled))
        ? (optFish || ((typeof envFish !== 'undefined' && Array.isArray(envFish)) ? envFish : null))
        : null;
    if (fishList && fishList.length > 0) {
        for (let i = 0; i < fishList.length; i++) {
            const fish = fishList[i];
            if (!fish || fish.isDead) continue;
            if (Math.abs(fish.x - snoutX) > closestDist + 50 || Math.abs(fish.y - snoutY) > closestDist + 50) continue;

            if (fish.spine && fish.spine.length > 0) {
                for (let s = 0; s < fish.spine.length; s++) {
                    const sn = fish.spine[s];
                    if (!sn) continue;
                    const snR = (sn.radius || 6) + 4;
                    const tFish = _rayIntersectCircle(snoutX, snoutY, dirX, dirY, sn.x, sn.y, snR);
                    if (tFish >= 0 && tFish < closestDist) {
                        closestDist = tFish;
                    }
                }
            } else {
                const fR = (fish.radius || 9) + 4;
                const tFish = _rayIntersectCircle(snoutX, snoutY, dirX, dirY, fish.x, fish.y, fR);
                if (tFish >= 0 && tFish < closestDist) {
                    closestDist = tFish;
                }
            }
        }
    }

    const crabList = (typeof faunaEnabled === 'undefined' || (faunaEnabled && faunaCrabsEnabled))
        ? (optCrabs || ((typeof envCrabs !== 'undefined' && Array.isArray(envCrabs)) ? envCrabs : null))
        : null;
    if (crabList && crabList.length > 0) {
        for (let i = 0; i < crabList.length; i++) {
            const crab = crabList[i];
            if (!crab || crab.isDead) continue;
            const cR = (crab.radius || 18) + 4;
            if (Math.abs(crab.x - snoutX) > closestDist + cR || Math.abs(crab.y - snoutY) > closestDist + cR) continue;

            const tCrab = _rayIntersectCircle(snoutX, snoutY, dirX, dirY, crab.x, crab.y, cR);
            if (tCrab >= 0 && tCrab < closestDist) {
                closestDist = tCrab;
            }
        }
    }

    return closestDist;
}

HarpoonProjectile.prototype.getReticleState = function(camera) {
    if (!this.shooter || !this.shooter.isPlayer || this.shooter.isDead || !this.shooter.isHarpoonWhale) {
        return null;
    }
    if (typeof harpoonReticleEnabled !== 'undefined' && !harpoonReticleEnabled) {
        return null;
    }
    if (typeof mouse === 'undefined' || !mouse) {
        return null;
    }

    const cam = camera || (typeof window !== 'undefined' && window.camera ? window.camera : (typeof globalThis !== 'undefined' && globalThis.camera ? globalThis.camera : null));
    const camX = (cam && cam.x !== undefined) ? cam.x : 0;
    const camY = (cam && cam.y !== undefined) ? cam.y : 0;
    const zoom = (cam && cam.zoom !== undefined) ? cam.zoom : 1.0;

    const snout = this.getSnoutPosition();
    const snoutScreenX = (snout.x - camX) * zoom;
    const snoutScreenY = (snout.y - camY) * zoom;

    const mouseX = mouse.x;
    const mouseY = mouse.y;

    const toMouseX = mouseX - snoutScreenX;
    const toMouseY = mouseY - snoutScreenY;
    const dist = Math.hypot(toMouseX, toMouseY);
    const worldDist = dist / zoom;

    // The reticle only goes as far as the max range from the player (stops following mouse past max range)
    const maxRange = this.maxRange || HARPOON_DEFAULT_MAX_RANGE;
    const _advInp = (typeof InputManager !== 'undefined' && InputManager && InputManager.state) ? InputManager.state : null;
    const _useAdvAim = Boolean(
        typeof MovementSystem !== 'undefined' && MovementSystem && MovementSystem.isAdvancedControlMode()
        && _advInp && (_advInp.aimMag || 0) > 0.001
    );
    const targetWorldDist = _useAdvAim ? (maxRange * Math.max(0.25, Math.min(1.0, _advInp.aimMag))) : Math.min(worldDist, maxRange);

    // Reticle position is along the current facing angle (or Right Stick aimAngle in Advanced mode),
    // clamped so it doesn't go past an obstacle, whale, or fauna that the harpoon can collide with.
    const facingAngle = _useAdvAim ? _advInp.aimAngle : this.shooter.angle;
    const dirX = Math.cos(facingAngle);
    const dirY = Math.sin(facingAngle);

    const clampedWorldDist = this.castAimRay(snout.x, snout.y, dirX, dirY, targetWorldDist);
    const finalDist = Math.max(15 * zoom, clampedWorldDist * zoom);

    const cx = snoutScreenX + dirX * finalDist;
    const cy = snoutScreenY + dirY * finalDist;

    // Expansion animation: expands for 0.4s (20% faster) before coming back to baseline
    const baseGap = 6.0;
    const maxExpansion = 13.0;
    let expansion = 0.0;
    const expandDuration = 0.40;
    if (this.reticleExpandTimer > 0) {
        const progress = 1.0 - (this.reticleExpandTimer / expandDuration);
        expansion = Math.sin(Math.max(0, Math.min(1.0, progress)) * Math.PI) * maxExpansion;
    }
    const currentGap = baseGap + expansion;
    const lineLength = 15.0;
    const lineThickness = 3.2;

    // Color calculation:
    // Flashes a darker hue 2 times a second for 1.5 seconds, then remains darker hue while outside shaft
    let fillColorHex = 0xffffff;
    let fillColorCss = '#ffffff';

    if (this.reticleFlashTimer > 0) {
        // 2 flashes per second (period = 0.5s)
        const flashPhase = this.reticleFlashElapsed * 2.0;
        const isDarkPhase = (flashPhase - Math.floor(flashPhase)) < 0.5;
        if (isDarkPhase) {
            fillColorHex = 0x334155; // Darker slate flash
            fillColorCss = '#334155';
        } else {
            fillColorHex = 0xffffff;
            fillColorCss = '#ffffff';
        }
    } else if (!this.isDocked) {
        // Remains darker hue while harpoon is outside the whale's shaft
        fillColorHex = 0x94a3b8; // Darker hue (slate-400, matches image 1)
        fillColorCss = '#94a3b8';
    } else {
        // Baseline white
        fillColorHex = 0xffffff;
        fillColorCss = '#ffffff';
    }

    return {
        cx,
        cy,
        currentGap,
        lineLength,
        lineThickness,
        fillColorHex,
        fillColorCss,
        opacity: 0.90
    };
}

HarpoonProjectile.prototype.renderPixiReticle = function(graphics, camera) {
    if (!graphics) return;
    const ret = this.getReticleState(camera);
    if (!ret) return;

    const cx = ret.cx;
    const cy = ret.cy;
    const gap = ret.currentGap;
    const len = ret.lineLength;
    const th = ret.lineThickness;
    const ht = th * 0.5;

    const pool = graphics._reticleSpritePool;
    const texPack = pool ? _ensureHarpoonSpriteTextures() : null;
    if (pool && texPack && texPack.reticleBar && typeof PixiUtils !== 'undefined' && PixiUtils.acquirePooledSprite) {
        const invAA = 1.0 / (texPack.aaScale || 1);
        const sxBar = (len / 15.0) * invAA;
        const syBar = (th / 3.2) * invAA;
        const spTop = PixiUtils.acquirePooledSprite(pool, texPack.reticleBar);
        if (spTop) {
            spTop.position.set(cx, cy - gap - len * 0.5);
            spTop.rotation = Math.PI * 0.5;
            spTop.scale.set(sxBar, syBar);
            spTop.tint = ret.fillColorHex;
            spTop.alpha = ret.opacity;
        }
        const spLeft = PixiUtils.acquirePooledSprite(pool, texPack.reticleBar);
        if (spLeft) {
            spLeft.position.set(cx - gap - len * 0.5, cy);
            spLeft.scale.set(sxBar, syBar);
            spLeft.tint = ret.fillColorHex;
            spLeft.alpha = ret.opacity;
        }
        const spRight = PixiUtils.acquirePooledSprite(pool, texPack.reticleBar);
        if (spRight) {
            spRight.position.set(cx + gap + len * 0.5, cy);
            spRight.scale.set(sxBar, syBar);
            spRight.tint = ret.fillColorHex;
            spRight.alpha = ret.opacity;
        }
        return;
    }

    graphics.lineStyle(1.0, 0x000000, ret.opacity);
    graphics.beginFill(ret.fillColorHex, ret.opacity);

    // 1. Top Line (pointing UP)
    graphics.drawRect(cx - ht, cy - gap - len, th, len);

    // 2. Left Line (pointing LEFT)
    graphics.drawRect(cx - gap - len, cy - ht, len, th);

    // 3. Right Line (pointing RIGHT)
    graphics.drawRect(cx + gap, cy - ht, len, th);

    graphics.endFill();
}
