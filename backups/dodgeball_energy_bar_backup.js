/**
 * BACKUP ARCHIVE: Previous Dodgeball Battery-Shaped Energy Bar & Elbow Hose HUD
 * Archived prior to replacement with the horizontal XP-styled blended fuel gauge.
 *
 * Original source locations:
 * - js/pixi/pixi_entity_manager.js (_DB_TUBE_SAMPLES, scratch buffers, _drawDodgeballEnergyHUD)
 * - js/entities/narwhal_physics.js (hose peristaltic flow & 0.25s post-shot suck-into-ball animation)
 * - js/dodgeball/dodgeball_entity.js (post-shot suck timer & flow direction setup in launch())
 */

/* ============================================================================
 * 1. PixiEntityManager scratch buffers & _drawDodgeballEnergyHUD(hg, ent)
 * ============================================================================ */

const _DB_TUBE_SAMPLES_BACKUP = 19;
const _dbSpineX_BACKUP = new Float32Array(_DB_TUBE_SAMPLES_BACKUP);
const _dbSpineY_BACKUP = new Float32Array(_DB_TUBE_SAMPLES_BACKUP);
const _dbSpineW_BACKUP = new Float32Array(_DB_TUBE_SAMPLES_BACKUP);
const _dbLeftX_BACKUP = new Float32Array(_DB_TUBE_SAMPLES_BACKUP);
const _dbLeftY_BACKUP = new Float32Array(_DB_TUBE_SAMPLES_BACKUP);
const _dbRightX_BACKUP = new Float32Array(_DB_TUBE_SAMPLES_BACKUP);
const _dbRightY_BACKUP = new Float32Array(_DB_TUBE_SAMPLES_BACKUP);
const _dbTubePoly_BACKUP = new Array(_DB_TUBE_SAMPLES_BACKUP * 4);

/**
 * Draw Dodgeball battery-shaped glass energy tank & solid shorter elbow hose connected to the ball.
 * Fluid transfer is shown via traveling peristaltic bulges along the solid hose (ball -> tank on charge,
 * tank -> ball on depletion), alongside enemy-side shot-denial tight red shake.
 */
function _drawDodgeballEnergyHUD_BACKUP(hg, ent) {
    const isDenyShaking = Boolean(ent.dodgeballDenyShakeTimer && ent.dodgeballDenyShakeTimer > 0.001);
    const held = ent.heldDodgeball;
    const suckDur = ent.dodgeballSuckDuration || 0.25;
    const isSucking = Boolean(!held && ent.dodgeballSuckTimer && ent.dodgeballSuckTimer > 0.001);
    const suckT = isSucking ? (1.0 - Math.max(0.0, Math.min(1.0, ent.dodgeballSuckTimer / suckDur))) : 0.0;
    const suckFadeFallback = isSucking ? ((ent._dbSuckStartFade || 1.0) * Math.max(0.0, 1.0 - Math.pow(suckT, 2.2))) : 0.0;
    const effectiveFade = isDenyShaking
        ? Math.max(ent.dodgeballBarFade || 0, Math.min(1.0, ent.dodgeballDenyShakeTimer / 0.25))
        : Math.max(ent.dodgeballBarFade || 0, suckFadeFallback);
    if (effectiveFade <= 0.001) return;

    const barAlpha = Math.max(0, Math.min(1.0, effectiveFade)) * 0.90;
    const contentAlpha = Math.max(0, Math.min(1.0, effectiveFade)) * 0.80;
    const rawCharge = Math.max(0, Math.min(1.0, held ? (held.spinCharge || 0) : (ent.lastDodgeballCharge || 0)));
    const charge = isSucking ? (rawCharge * Math.max(0.0, 1.0 - suckT * 1.45)) : rawCharge;

    // Resolve visual ball center & radius matching renderPixiDodgeballs projection (track shot ball during suck)
    const trackBall = held || (isSucking && ent._dbSuckBall && !ent._dbSuckBall.isDead ? ent._dbSuckBall : null);
    let ballRx, ballRy, ballR;
    if (trackBall && typeof trackBall.x === 'number' && typeof trackBall.y === 'number') {
        const elev = (typeof trackBall.getShadowElevation === 'function')
            ? trackBall.getShadowElevation()
            : ((typeof trackBall.getElevation === 'function') ? trackBall.getElevation() : 0.38);
        const renderScale = 1.0 + 0.18 * elev;
        ballR = (trackBall.radius || 21) * renderScale;
        ballRx = trackBall.x - 4.0 * elev;
        ballRy = trackBall.y - 8.0 * elev;
        ent._lastDbAnchorX = ballRx;
        ent._lastDbAnchorY = ballRy;
        ent._lastDbAnchorR = ballR;
    } else if (ent._lastDbAnchorX !== undefined && ent._lastDbAnchorY !== undefined) {
        ballRx = ent._lastDbAnchorX;
        ballRy = ent._lastDbAnchorY;
        ballR = ent._lastDbAnchorR || 22.4;
    } else {
        const tusk = (typeof ent.getTuskLine === 'function') ? ent.getTuskLine() : null;
        const elev = 0.38;
        ballR = 21 * (1.0 + 0.18 * elev);
        const tx = tusk ? tusk.tipX : (ent.x + Math.cos(ent.angle || 0) * 52);
        const ty = tusk ? tusk.tipY : (ent.y + Math.sin(ent.angle || 0) * 52);
        ballRx = tx - 4.0 * elev;
        ballRy = ty - 8.0 * elev;
    }

    // Enemy-side shot-denial tight shake only (no tier-based reticle jitter)
    let shakeOffX = 0.0;
    let shakeOffY = 0.0;
    if (isDenyShaking) {
        const dtEl = (ent.dodgeballDenyShakeElapsed !== undefined) ? ent.dodgeballDenyShakeElapsed : (0.7 - ent.dodgeballDenyShakeTimer);
        const decay = Math.min(1.0, ent.dodgeballDenyShakeTimer / 0.15);
        shakeOffX += Math.sin(dtEl * Math.PI * 2 * 28.0) * 2.6 * decay;
        shakeOffY += Math.cos(dtEl * Math.PI * 2 * 35.0) * 1.1 * decay;
    }

    // Post-shot 0.25s suction transform: both energy tank & connecting hose pull and shrink straight into the ball
    const pullEase = isSucking ? (0.30 * suckT + 0.70 * suckT * suckT) : 0.0;
    const remain = isSucking ? Math.max(0.05, 1.0 - pullEase) : 1.0;
    const tankScale = isSucking ? Math.max(0.05, 1.0 - Math.pow(suckT, 1.35)) : 1.0;

    const barW = 16 * tankScale;
    const barH = 54 * tankScale;
    const posX = ballRx + (ballR + 15.0) * remain + shakeOffX;
    const barBottomY = ballRy - 7.5 * remain + shakeOffY;
    const startY = barBottomY - barH;
    const borderCol = isDenyShaking ? 0xdc2626 : 0x000000;
    const hoseFillCol = isDenyShaking ? 0x991b1b : 0x0f172a;

    // Shorter solid hose with rounded elbow connecting ball upper-right edge -> tank bottom-left collar
    const p0x = ballRx + ballR * 0.76 * remain + shakeOffX;
    const p0y = ballRy - 2.0 * remain + shakeOffY;
    const elbowX = ballRx + (ballR + 4.5) * remain + shakeOffX;
    const elbowY = barBottomY - 3.5 * Math.min(remain, tankScale);
    const p2x = posX + 1.0 * tankScale;
    const p2y = elbowY;

    const entryX = p0x + (elbowX - p0x) * 0.70;
    const entryY = p0y + (elbowY - p0y) * 0.70;
    const exitX = elbowX + (p2x - elbowX) * 0.30;
    const exitY = elbowY;

    const flowPhase = (ent.dodgeballFlowPhase !== undefined) ? ent.dodgeballFlowPhase : 0.0;
    const flowDir = isSucking ? -1 : ((ent.dodgeballFlowDir !== undefined) ? ent.dodgeballFlowDir : 0);

    let tubePoly = _dbTubePoly_BACKUP;
    if (this._dbPolyPool) {
        const pIdx = this._dbPolyPoolIdx++;
        tubePoly = this._dbPolyPool[pIdx];
        if (!tubePoly) {
            tubePoly = new Array(_DB_TUBE_SAMPLES_BACKUP * 4);
            this._dbPolyPool[pIdx] = tubePoly;
        }
    }

    const lastIdx = _DB_TUBE_SAMPLES_BACKUP - 1;
    for (let i = 0; i < _DB_TUBE_SAMPLES_BACKUP; i++) {
        const u = i / lastIdx;
        let sx, sy;
        if (u < 0.30) {
            const t = u / 0.30;
            sx = p0x + (entryX - p0x) * t;
            sy = p0y + (entryY - p0y) * t;
        } else if (u <= 0.62) {
            const t = (u - 0.30) / 0.32;
            const inv = 1.0 - t;
            sx = inv * inv * entryX + 2.0 * inv * t * elbowX + t * t * exitX;
            sy = inv * inv * entryY + 2.0 * inv * t * elbowY + t * t * exitY;
        } else {
            const t = (u - 0.62) / 0.38;
            sx = exitX + (p2x - exitX) * t;
            sy = exitY + (p2y - exitY) * t;
        }
        _dbSpineX_BACKUP[i] = sx;
        _dbSpineY_BACKUP[i] = sy;

        let hw = 1.45 * remain;
        if (flowDir !== 0) {
            let bulge = 0.0;
            for (let k = 0; k < 2; k++) {
                const p = (k * 0.5 + flowPhase) % 1.0;
                const center = -0.16 + p * 1.32;
                const d = (u - center) / 0.115;
                bulge += Math.exp(-d * d);
            }
            const endTaper = Math.min(1.0, u / 0.10, (1.0 - u) / 0.10);
            hw += bulge * 1.85 * endTaper * remain;
        }
        _dbSpineW_BACKUP[i] = hw;
    }
    for (let i = 0; i < _DB_TUBE_SAMPLES_BACKUP; i++) {
        const iPrev = i > 0 ? i - 1 : 0;
        const iNext = i < lastIdx ? i + 1 : lastIdx;
        const tx = _dbSpineX_BACKUP[iNext] - _dbSpineX_BACKUP[iPrev];
        const ty = _dbSpineY_BACKUP[iNext] - _dbSpineY_BACKUP[iPrev];
        const tLen = Math.hypot(tx, ty) || 1.0;
        const nx = ty / tLen;
        const ny = -tx / tLen;
        const hw = _dbSpineW_BACKUP[i];
        _dbLeftX_BACKUP[i] = _dbSpineX_BACKUP[i] + nx * hw;
        _dbLeftY_BACKUP[i] = _dbSpineY_BACKUP[i] + ny * hw;
        _dbRightX_BACKUP[i] = _dbSpineX_BACKUP[i] - nx * hw;
        _dbRightY_BACKUP[i] = _dbSpineY_BACKUP[i] - ny * hw;
        const fOff = i * 2;
        const rOff = (_DB_TUBE_SAMPLES_BACKUP * 2 - 1 - i) * 2;
        tubePoly[fOff] = _dbLeftX_BACKUP[i];
        tubePoly[fOff + 1] = _dbLeftY_BACKUP[i];
        tubePoly[rOff] = _dbRightX_BACKUP[i];
        tubePoly[rOff + 1] = _dbRightY_BACKUP[i];
    }

    const hasPoly = (typeof hg.drawPolygon === 'function');
    if (hasPoly) {
        hg.lineStyle(0);
        hg.beginFill(hoseFillCol, barAlpha);
        hg.drawPolygon(tubePoly);
        hg.endFill();

        hg.lineStyle(Math.max(0.35, 0.9 * remain), borderCol, barAlpha);
        hg.moveTo(_dbLeftX_BACKUP[0], _dbLeftY_BACKUP[0]);
        for (let i = 1; i < _DB_TUBE_SAMPLES_BACKUP; i++) {
            hg.lineTo(_dbLeftX_BACKUP[i], _dbLeftY_BACKUP[i]);
        }
        hg.moveTo(_dbRightX_BACKUP[0], _dbRightY_BACKUP[0]);
        for (let i = 1; i < _DB_TUBE_SAMPLES_BACKUP; i++) {
            hg.lineTo(_dbRightX_BACKUP[i], _dbRightY_BACKUP[i]);
        }
    } else {
        hg.lineStyle(2.9 * remain, borderCol, barAlpha);
        hg.moveTo(p0x, p0y);
        hg.lineTo(elbowX, elbowY);
        hg.lineTo(p2x, p2y);
    }

    let meniscusCol = 0x86efac;
    if (charge > 0.80) {
        meniscusCol = 0xfca5a5;
    } else if (charge > 0.50) {
        meniscusCol = 0xfef08a;
    }

    hg.lineStyle(0);
    hg.beginFill(0x0f172a, barAlpha * 0.34);
    hg.drawRect(posX, startY, barW, barH);
    hg.endFill();

    hg.beginFill(0xe0f2fe, barAlpha * 0.14);
    hg.drawRect(posX + 1.5 * tankScale, startY + 2.0 * tankScale, barW - 3.0 * tankScale, barH - 4.0 * tankScale);
    hg.endFill();

    const fillH = barH * charge;
    const fillY = startY + barH - fillH;
    const innerFillX = posX + 1.4 * tankScale;
    const innerFillW = barW - 2.8 * tankScale;

    if (fillH > 0.5 * tankScale) {
        const greenTop = startY + barH * 0.5;
        const greenFillTop = Math.max(greenTop, fillY);
        const greenFillH = barBottomY - greenFillTop;
        if (greenFillH > 0) {
            hg.beginFill(0x22c55e, contentAlpha);
            hg.drawRect(innerFillX, greenFillTop, innerFillW, greenFillH);
            hg.endFill();
        }

        const yellowTop = startY + barH * 0.2;
        if (fillY < greenTop) {
            const yellowFillTop = Math.max(yellowTop, fillY);
            const yellowFillH = greenTop - yellowFillTop;
            if (yellowFillH > 0) {
                hg.beginFill(0xfacc15, contentAlpha);
                hg.drawRect(innerFillX, yellowFillTop, innerFillW, yellowFillH);
                hg.endFill();
            }
        }

        if (fillY < yellowTop) {
            const redFillH = yellowTop - fillY;
            if (redFillH > 0) {
                hg.beginFill(0xef4444, contentAlpha);
                hg.drawRect(innerFillX, fillY, innerFillW, redFillH);
                hg.endFill();
            }
        }

        hg.lineStyle(Math.max(0.4, 1.5 * tankScale), meniscusCol, contentAlpha);
        hg.moveTo(posX + 1.6 * tankScale, fillY + 0.6 * tankScale);
        hg.lineTo(posX + barW - 1.6 * tankScale, fillY + 0.6 * tankScale);
    }

    if (isDenyShaking) {
        const redOverlayAlpha = Math.max(0.05, barAlpha * 0.58 * Math.min(1.0, ent.dodgeballDenyShakeTimer / 0.15));
        hg.lineStyle(0);
        hg.beginFill(0xef4444, redOverlayAlpha);
        hg.drawRect(posX + 0.8 * tankScale, startY + 0.8 * tankScale, barW - 1.6 * tankScale, barH - 1.6 * tankScale);
        hg.endFill();
    }

    hg.lineStyle(0);
    hg.beginFill(0xffffff, barAlpha * 0.22);
    hg.drawRect(posX + 2.4 * tankScale, startY + 3.5 * tankScale, 2.8 * tankScale, barH - 7.0 * tankScale);
    hg.endFill();

    hg.lineStyle(Math.max(0.35, 1.0 * tankScale), 0xffffff, barAlpha * 0.34);
    hg.moveTo(posX + barW - 2.4 * tankScale, startY + 3.5 * tankScale);
    hg.lineTo(posX + barW - 2.4 * tankScale, barBottomY - 3.5 * tankScale);

    hg.lineStyle(Math.max(0.4, 1.4 * tankScale), 0x0f172a, barAlpha * 0.85);
    hg.moveTo(posX + 1.0 * tankScale, startY + barH * 0.2);
    hg.lineTo(posX + 5.5 * tankScale, startY + barH * 0.2);
    hg.moveTo(posX + 1.0 * tankScale, startY + barH * 0.5);
    hg.lineTo(posX + 5.5 * tankScale, startY + barH * 0.5);
    hg.moveTo(posX + 1.0 * tankScale, startY + barH * 0.75);
    hg.lineTo(posX + 5.5 * tankScale, startY + barH * 0.75);

    hg.lineStyle(Math.max(0.6, 2.4 * tankScale), borderCol, barAlpha);
    hg.drawRect(posX, startY, barW, barH);

    const capFillCol = isDenyShaking ? 0x991b1b : 0x111827;
    hg.lineStyle(Math.max(0.4, 1.2 * tankScale), borderCol, barAlpha);
    hg.beginFill(capFillCol, barAlpha);
    hg.drawRect(posX - 1.2 * tankScale, barBottomY - 5.5 * tankScale, barW + 2.4 * tankScale, 6.0 * tankScale);
    hg.drawRect(posX - 1.2 * tankScale, startY - 2.0 * tankScale, barW + 2.4 * tankScale, 5.2 * tankScale);
    hg.drawRect(posX + barW * 0.5 - 4.0 * tankScale, startY - 5.4 * tankScale, 8.0 * tankScale, 3.6 * tankScale);
    hg.endFill();

    hg.lineStyle(Math.max(0.35, 1.0 * tankScale), 0x94a3b8, barAlpha * 0.45);
    hg.moveTo(posX + 0.5 * tankScale, startY - 0.6 * tankScale);
    hg.lineTo(posX + barW - 0.5 * tankScale, startY - 0.6 * tankScale);
    hg.moveTo(posX + 0.5 * tankScale, barBottomY - 4.2 * tankScale);
    hg.lineTo(posX + barW - 0.5 * tankScale, barBottomY - 4.2 * tankScale);
}

/* ============================================================================
 * 2. Narwhal.update physics block (suck-into-ball & hose flow)
 * ============================================================================ */
/*
    if (this.heldDodgeball) {
        this.dodgeballSuckTimer = 0.0;
        this._dbSuckBall = null;
        ...
        if (angularSpeed >= 1.8) {
            ...
            this.dodgeballFlowDir = 1;
            this.dodgeballTubeFill = Math.min(1.0, (this.dodgeballTubeFill || 0) + dt * 7.5);
            this.dodgeballFlowPhase = ((this.dodgeballFlowPhase || 0) + dt * (2.6 + (this.heldDodgeball.spinCharge || 0) * 1.4)) % 1.0;
        } else {
            ...
        }
    } else if (this.dodgeballSuckTimer > 0) {
        const dur = this.dodgeballSuckDuration || 0.25;
        this._dbHudAnimElapsed = (this._dbHudAnimElapsed || 0) + dt;
        this.dodgeballSuckTimer = Math.max(0.0, this.dodgeballSuckTimer - dt);
        const suckT = 1.0 - Math.max(0.0, Math.min(1.0, this.dodgeballSuckTimer / dur));
        const startFade = (this._dbSuckStartFade !== undefined && this._dbSuckStartFade > 0.001) ? this._dbSuckStartFade : 1.0;
        this.dodgeballBarFade = startFade * Math.max(0.0, 1.0 - Math.pow(suckT, 2.2));
        this.dodgeballFlowDir = -1;
        this.dodgeballFlowPhase = (((this.dodgeballFlowPhase || 0) - dt * 3.8) % 1.0 + 1.0) % 1.0;
        this.dodgeballTubeFill = Math.max(0.0, 1.0 - suckT);
        if (this.dodgeballSuckTimer <= 0.001) {
            this.dodgeballSuckTimer = 0.0;
            this.dodgeballBarFade = 0.0;
            this._dbSuckStartFade = 0.0;
            this.dodgeballFlowDir = 0;
            this.dodgeballTubeFill = 0.0;
            this._dbSuckBall = null;
            this._lastDbAnchorX = undefined;
            this._lastDbAnchorY = undefined;
        }
    }
*/

/* ============================================================================
 * 3. Dodgeball.prototype.launch (suck-into-ball trigger)
 * ============================================================================ */
/*
        carrier.heldDodgeball = null;
        carrier.lastDodgeballCharge = charge;
        carrier.dodgeballChargeHoldTimer = 0.0;
        carrier._dbSuckBall = this;
        carrier.dodgeballSuckDuration = 0.25;
        carrier.dodgeballSuckTimer = 0.25;
        carrier._dbSuckStartFade = (carrier.dodgeballBarFade && carrier.dodgeballBarFade > 0.001) ? carrier.dodgeballBarFade : 1.0;
        carrier.dodgeballBarFade = carrier._dbSuckStartFade;
        carrier.dodgeballFlowDir = -1;
*/
