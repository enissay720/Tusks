/**
 * js/collisions/collision_combat.js
 * Tusk-vs-tusk clashing (with 120 ms tusk dash parry & stamina cost)
 * and non-lethal tusk-to-body strike resolution (stab/slash/clash into segment & flipper HP).
 */
const _hitNodeIdxScratch = new Int32Array(64);
const _hitNodeSeenScratch = new Int32Array(64);
const _hitNodeDistSqScratch = new Float32Array(64);
const _primarySegsScratch = new Int32Array(4);
const _primaryDistSqScratch = new Float32Array(4);
const _neighborCandScratch = new Int32Array(8);
const _neighborDistSqScratch = new Float32Array(8);
const _sliceSegsScratch = new Int32Array(4);
let _hitNodeStamp = 1;
const _flipperPosScratch = { x: 0, y: 0 };
const _weaponLineScratchA = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 1, dirY: 0, length: 0, radius: 8 };
const _weaponLineScratchB = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 1, dirY: 0, length: 0, radius: 8 };
const _weaponSlotsScratchA = [null, null];
const _weaponSlotsScratchB = [null, null];
const _closestSegScratch = { x: 0, y: 0, dSq: 0 };
const _segSegScratch = { x1: 0, y1: 0, x2: 0, y2: 0, dSq: 0 };
const _wepTuskHitScratch = { x: 0, y: 0, nx: 1, ny: 0, overlap: 0 };
const _wepContactVelScratch = { vx: 0, vy: 0, bodyVx: 0, bodyVy: 0, muscleVx: 0, muscleVy: 0 };
const _wepContactVelScratchB = { vx: 0, vy: 0, bodyVx: 0, bodyVy: 0, muscleVx: 0, muscleVy: 0 };
const _tuskContactVelScratch = { vx: 0, vy: 0 };
const _clashImpScratch = {
    jn: 0,
    closingVn: 0,
    rAxN: 0,
    rBxN: 0,
    mA: 1,
    mB: 1,
    invMA: 1,
    invMB: 1,
    iA: 1000,
    iB: 1000,
    invIA: 0.001,
    invIB: 0.001,
    dvAx: 0,
    dvAy: 0,
    dvBx: 0,
    dvBy: 0,
    dOmegaA: 0,
    dOmegaB: 0,
    reboundCapped: false,
    excessSpd: 0
};
let _wepSubstepStamp = 1;
const _wepFlipBlockPosScratch = { x: 0, y: 0, sockX: 0, sockY: 0, angle: 0 };
const _wepSlackScratch = { overflowRatio: 0, slackSaturated: false, pressure: 0, appliedDelta: 0, overflowDelta: 0, tauSign: 0 };
const _groundedImpScratch = {
    jMomentum: 0,
    jMuscle: 0,
    jTotal: 0,
    jOverflow: 0,
    leverageFactor: 1,
    fMuscle: 0,
    relBodyVn: 0,
    relMuscleVn: 0,
    invMassA: 1,
    invMassB: 1
};
const _LEVER_ARM_FALLOFF = 0.032; // c_L per px from weapon grip to contact point
const _MUSCLE_FORCE_SCALE = 360.0; // grounded muscle push force scale (mass * px/s^2)

function _getWeaponContactVelocity(owner, weapon, hitX, hitY, out) {
    const oVx = (owner && owner.vx) ? owner.vx : 0;
    const oVy = (owner && owner.vy) ? owner.vy : 0;
    if (weapon && weapon.isFlail && weapon.chain && weapon.chain.headBody && weapon.chain.headBody.velocity) {
        const hvx = weapon.chain.headBody.velocity.x || 0;
        const hvy = weapon.chain.headBody.velocity.y || 0;
        out.bodyVx = oVx;
        out.bodyVy = oVy;
        out.muscleVx = hvx - oVx;
        out.muscleVy = hvy - oVy;
        out.vx = hvx;
        out.vy = hvy;
        return out;
    }
    if (owner && weapon && weapon.attachedFlipper && typeof getWhaleFlipperWorldPos === 'function') {
        const slot = (weapon.attachedFlipper === 'left') ? 'left' : 'right';
        const sideSign = (slot === 'left') ? -1 : 1;
        const fp = getWhaleFlipperWorldPos(owner, slot, _wepFlipBlockPosScratch);
        const rx = hitX - fp.sockX;
        const ry = hitY - fp.sockY;
        const bodyOmega = owner.angularVelocity || 0;
        const finVel = (slot === 'left') ? (owner.finVelLeft || 0) : (owner.finVelRight || 0);
        const recoilVel = (slot === 'left')
            ? (Number.isFinite(owner.flipperRecoilVelLeft) ? owner.flipperRecoilVelLeft : 0)
            : (Number.isFinite(owner.flipperRecoilVelRight) ? owner.flipperRecoilVelRight : 0);
        const muscleOmega = -(finVel + recoilVel) * sideSign;
        const extVel = (slot === 'left') ? (owner.finExtensionVelLeft || 0) : (owner.finExtensionVelRight || 0);
        const sizeMulti = (typeof finSizeMultiplier !== 'undefined') ? finSizeMultiplier : 1.0;
        const gripDistBase = (owner.baseWidth || 28) * 0.90 * sizeMulti * 0.88;
        const radExtVx = Math.cos(fp.angle) * (extVel * gripDistBase);
        const radExtVy = Math.sin(fp.angle) * (extVel * gripDistBase);
        out.bodyVx = oVx - bodyOmega * ry;
        out.bodyVy = oVy + bodyOmega * rx;
        if (!weapon.isFlail) {
            // Exact two-link weapon velocity: grip linear muscle velocity (arm swing + recoil + radial extension)
            // plus the blade's own rotation about the grip. Reduces identically to the rigid-arm formula when
            // bladeMuscleOmega === muscleOmega, and reports true axial stab speed when cocking back or thrusting forward.
            const rsgX = fp.x - fp.sockX;
            const rsgY = fp.y - fp.sockY;
            const rgwX = hitX - fp.x;
            const rgwY = hitY - fp.y;
            const bladeMuscleOmega = (Number.isFinite(weapon.swingAngVel) ? weapon.swingAngVel : 0) - bodyOmega;
            out.muscleVx = -muscleOmega * rsgY + radExtVx - bladeMuscleOmega * rgwY;
            out.muscleVy = muscleOmega * rsgX + radExtVy + bladeMuscleOmega * rgwX;
        } else {
            out.muscleVx = -muscleOmega * ry + radExtVx;
            out.muscleVy = muscleOmega * rx + radExtVy;
        }
        out.vx = out.bodyVx + out.muscleVx;
        out.vy = out.bodyVy + out.muscleVy;
        return out;
    }
    out.bodyVx = oVx;
    out.bodyVy = oVy;
    out.muscleVx = 0;
    out.muscleVy = 0;
    out.vx = oVx;
    out.vy = oVy;
    return out;
}

/**
 * Computes true world-space contact velocity on a tusk (linear + angular omega x r).
 */
function _getTuskContactVelocity(owner, hitX, hitY, out) {
    if (!owner) {
        out.vx = 0;
        out.vy = 0;
        return out;
    }
    const rx = hitX - (owner.x || 0);
    const ry = hitY - (owner.y || 0);
    const omega = owner.angularVelocity || 0;
    out.vx = (owner.vx || 0) - omega * ry;
    out.vy = (owner.vy || 0) + omega * rx;
    return out;
}

/**
 * Unified two-body rigid clash normal impulse solver (weapon-vs-tusk & weapon-vs-weapon).
 * `nx, ny` points from A -> B. Distributes linear and angular impulses strictly by true
 * mass, rotational inertia I, and lever arm r, with a post-clash rebound velocity cap.
 */
function _computeTwoBodyClashImpulse(bodyA, wepA, bodyB, wepB, hitX, hitY, nx, ny, vAx, vAy, vBx, vBy, restitution, out) {
    const res = out || _clashImpScratch;
    res.jn = 0;
    res.closingVn = 0;
    res.rAxN = 0;
    res.rBxN = 0;
    res.dvAx = 0;
    res.dvAy = 0;
    res.dvBx = 0;
    res.dvBy = 0;
    res.dOmegaA = 0;
    res.dOmegaB = 0;
    res.reboundCapped = false;
    res.excessSpd = 0;

    const closingVn = (vAx - vBx) * nx + (vAy - vBy) * ny;
    res.closingVn = closingVn;
    if (closingVn <= 0.001) return res;

    const hasDensity = (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled);
    const densA = (hasDensity && bodyA && typeof bodyA.getDensity === 'function') ? Math.max(0.25, bodyA.getDensity()) : 1.0;
    const densB = (hasDensity && bodyB && typeof bodyB.getDensity === 'function') ? Math.max(0.25, bodyB.getDensity()) : 1.0;
    const wMassA = wepA ? Math.max(0.35, wepA.effectiveMass || wepA.baseMass || 1.0) : 1.0;
    const wMassB = wepB ? Math.max(0.35, wepB.effectiveMass || wepB.baseMass || 1.0) : 1.0;
    const mA = wepA ? (densA * (0.65 + 0.35 * wMassA)) : densA;
    const mB = wepB ? (densB * (0.65 + 0.35 * wMassB)) : densB;
    const invMA = (bodyA && bodyA.isMothership) ? 0.0 : (1.0 / mA);
    const invMB = (bodyB && bodyB.isMothership) ? 0.0 : (1.0 / mB);

    // Pivot points for lever-arm torque: weapon grip point or owner CoM for tusks
    const pivAx = (wepA && Number.isFinite(wepA.x)) ? wepA.x : ((bodyA && bodyA.x) ? bodyA.x : hitX);
    const pivAy = (wepA && Number.isFinite(wepA.y)) ? wepA.y : ((bodyA && bodyA.y) ? bodyA.y : hitY);
    const pivBx = (wepB && Number.isFinite(wepB.x)) ? wepB.x : ((bodyB && bodyB.x) ? bodyB.x : hitX);
    const pivBy = (wepB && Number.isFinite(wepB.y)) ? wepB.y : ((bodyB && bodyB.y) ? bodyB.y : hitY);

    const rAx = hitX - pivAx;
    const rAy = hitY - pivAy;
    const rBx = hitX - pivBx;
    const rBy = hitY - pivBy;
    const rAxN = rAx * ny - rAy * nx;
    const rBxN = rBx * ny - rBy * nx;

    let iA;
    if (wepA) {
        const wLenA = Math.max(12, wepA.worldLength || wepA.baseWorldLength || 72);
        const wInA = Math.max(0.35, Number(wepA.inertia) || Number(wepA.swingInertia) || 1.1);
        iA = Math.max(280, wInA * (wLenA * 0.48) * (wLenA * 0.48));
    } else {
        const bLenA = Math.max(40, (bodyA && bodyA.nodes ? bodyA.nodes.length : 11) * ((bodyA && bodyA.segmentDist) || 12) * 0.55);
        iA = Math.max(600, densA * bLenA * bLenA * 0.42);
    }

    let iB;
    if (wepB) {
        const wLenB = Math.max(12, wepB.worldLength || wepB.baseWorldLength || 72);
        const wInB = Math.max(0.35, Number(wepB.inertia) || Number(wepB.swingInertia) || 1.1);
        iB = Math.max(280, wInB * (wLenB * 0.48) * (wLenB * 0.48));
    } else {
        const bLenB = Math.max(40, (bodyB && bodyB.nodes ? bodyB.nodes.length : 11) * ((bodyB && bodyB.segmentDist) || 12) * 0.55);
        iB = Math.max(600, densB * bLenB * bLenB * 0.42);
    }

    const invIA = (bodyA && bodyA.isMothership) ? 0.0 : (1.0 / iA);
    const invIB = (bodyB && bodyB.isMothership) ? 0.0 : (1.0 / iB);
    const angTermA = rAxN * rAxN * invIA;
    const angTermB = rBxN * rBxN * invIB;
    const denom = Math.max(0.001, invMA + invMB + angTermA + angTermB);

    const e = Math.max(0.0, Math.min(0.28, restitution));
    const jn = ((1.0 + e) * closingVn) / denom;

    let dvAx = -nx * jn * invMA;
    let dvAy = -ny * jn * invMA;
    let dvBx = nx * jn * invMB;
    let dvBy = ny * jn * invMB;
    let dOmegaA = -(rAxN * jn) * invIA;
    let dOmegaB = (rBxN * jn) * invIB;

    // Post-clash rebound cap on weapon A so light blades never whip backward faster than incoming swing
    const maxRebound = Math.max(0.35 * closingVn, 28.0);
    const contactDeltaA = jn * (invMA + angTermA);
    const reboundSpdA = contactDeltaA - closingVn;
    if (wepA && reboundSpdA > maxRebound && contactDeltaA > 0.001) {
        const capScaleA = (closingVn + maxRebound) / contactDeltaA;
        dvAx *= capScaleA;
        dvAy *= capScaleA;
        dOmegaA *= capScaleA;
        res.reboundCapped = true;
        res.excessSpd += (reboundSpdA - maxRebound);
    }
    const contactDeltaB = jn * (invMB + angTermB);
    const reboundSpdB = contactDeltaB - closingVn;
    if (wepB && reboundSpdB > maxRebound && contactDeltaB > 0.001) {
        const capScaleB = (closingVn + maxRebound) / contactDeltaB;
        dvBx *= capScaleB;
        dvBy *= capScaleB;
        dOmegaB *= capScaleB;
        res.reboundCapped = true;
        res.excessSpd += (reboundSpdB - maxRebound);
    }

    res.jn = jn;
    res.rAxN = rAxN;
    res.rBxN = rBxN;
    res.mA = mA;
    res.mB = mB;
    res.invMA = invMA;
    res.invMB = invMB;
    res.iA = iA;
    res.iB = iB;
    res.invIA = invIA;
    res.invIB = invIB;
    res.dvAx = dvAx;
    res.dvAy = dvAy;
    res.dvBx = dvBx;
    res.dvBy = dvBy;
    res.dOmegaA = dOmegaA;
    res.dOmegaB = dOmegaB;
    return res;
}

/**
 * Computes Newton's-3rd-law combined impulse from separated torso momentum and
 * finite lever-arm-capped flipper muscle force. `nx, ny` points from attacker to victim.
 */
function _computeGroundedImpulse(attacker, victim, weapon, hitX, hitY, nx, ny, contactVel, restitution, dtSec, out) {
    const res = out || _groundedImpScratch;
    const hasDensity = (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled);
    const massA = (hasDensity && attacker && typeof attacker.getDensity === 'function') ? Math.max(0.25, attacker.getDensity()) : 1.0;
    const massB = (hasDensity && victim && typeof victim.getDensity === 'function') ? Math.max(0.25, victim.getDensity()) : 1.0;
    const invMassA = (attacker && attacker.isMothership) ? 0.0 : (1.0 / massA);
    const invMassB = (victim && victim.isMothership) ? 0.0 : (1.0 / massB);
    const invSum = Math.max(0.001, invMassA + invMassB);

    const vBodyAx = contactVel.bodyVx;
    const vBodyAy = contactVel.bodyVy;
    const vBodyBx = (victim && victim.vx) ? victim.vx : 0;
    const vBodyBy = (victim && victim.vy) ? victim.vy : 0;
    const relBodyVn = (vBodyAx - vBodyBx) * nx + (vBodyAy - vBodyBy) * ny;
    const relMuscleVn = contactVel.muscleVx * nx + contactVel.muscleVy * ny;

    const e = Math.max(0, Math.min(0.65, restitution));
    const jMomentum = (relBodyVn > 0) ? (((1.0 + e) * relBodyVn) / invSum) : 0;

    // Lever arm from grip point G to contact point P reduces transmitted muscle push near the tip
    let rGrip = 20;
    if (weapon) {
        const gx = Number.isFinite(weapon.x) ? weapon.x : (attacker ? attacker.x : hitX);
        const gy = Number.isFinite(weapon.y) ? weapon.y : (attacker ? attacker.y : hitY);
        rGrip = Math.sqrt((hitX - gx) * (hitX - gx) + (hitY - gy) * (hitY - gy));
    }
    const leverageFactor = 1.0 / (1.0 + _LEVER_ARM_FALLOFF * rGrip);

    let flipStr = massA;
    let muscleEff = 1.0;
    if (attacker && weapon && weapon.attachedFlipper) {
        if (typeof attacker.getFlipperStrength === 'function') flipStr = attacker.getFlipperStrength(weapon.attachedFlipper);
        if (typeof attacker.getFlipperMuscleEfficiency === 'function') muscleEff = attacker.getFlipperMuscleEfficiency(weapon.attachedFlipper);
    }
    const fMuscle = flipStr * muscleEff * leverageFactor * _MUSCLE_FORCE_SCALE;
    const safeDt = (dtSec > 0.001 && dtSec <= 0.05) ? dtSec : 0.016;
    const jDesiredMuscle = (relMuscleVn > 0) ? (relMuscleVn / invSum) : 0;
    const jMuscle = Math.min(jDesiredMuscle, fMuscle * safeDt);
    const jOverflow = Math.max(0, jDesiredMuscle - jMuscle);

    res.jMomentum = jMomentum;
    res.jMuscle = jMuscle;
    res.jTotal = jMomentum + jMuscle;
    res.jOverflow = jOverflow;
    res.leverageFactor = leverageFactor;
    res.fMuscle = fMuscle;
    res.relBodyVn = relBodyVn;
    res.relMuscleVn = relMuscleVn;
    res.invMassA = invMassA;
    res.invMassB = invMassB;
    return res;
}

function _registerWeaponFlipperContactBlock(holder, weapon, hitX, hitY, intoX, intoY, resistRatio, pressureLoad) {
    if (!holder || !weapon || !weapon.attachedFlipper || weapon.isFlail) return;
    if (typeof holder.registerFlipperBlock !== 'function') return;
    const slot = (weapon.attachedFlipper === 'left') ? 'left' : 'right';
    const sideSign = (slot === 'left') ? -1 : 1;
    let sockX = holder.x || 0;
    let sockY = holder.y || 0;
    if (typeof getWhaleFlipperWorldPos === 'function') {
        const fp = getWhaleFlipperWorldPos(holder, slot, _wepFlipBlockPosScratch);
        sockX = fp.sockX;
        sockY = fp.sockY;
    }
    const rx = hitX - sockX;
    const ry = hitY - sockY;
    const crossInto = rx * intoY - ry * intoX;
    if (Math.abs(crossInto) < 0.01) return;
    const blockDir = (crossInto >= 0) ? -sideSign : sideSign;
    holder.registerFlipperBlock(slot, blockDir, resistRatio, pressureLoad);
}

function _closestPointsSegSeg(p1x, p1y, q1x, q1y, p2x, p2y, q2x, q2y, out) {
    const d1x = q1x - p1x;
    const d1y = q1y - p1y;
    const d2x = q2x - p2x;
    const d2y = q2y - p2y;
    const rx = p1x - p2x;
    const ry = p1y - p2y;
    const a = d1x * d1x + d1y * d1y;
    const e = d2x * d2x + d2y * d2y;
    const f = d2x * rx + d2y * ry;
    const EPS = 1e-6;
    let s = 0;
    let t = 0;

    if (a <= EPS && e <= EPS) {
        s = 0;
        t = 0;
    } else if (a <= EPS) {
        s = 0;
        t = f / e;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
    } else {
        const c = d1x * rx + d1y * ry;
        if (e <= EPS) {
            t = 0;
            s = -c / a;
            if (s < 0) s = 0;
            else if (s > 1) s = 1;
        } else {
            const b = d1x * d2x + d1y * d2y;
            const denom = a * e - b * b;
            if (denom > EPS) {
                s = (b * f - c * e) / denom;
                if (s < 0) s = 0;
                else if (s > 1) s = 1;
            } else {
                s = 0;
            }
            t = (b * s + f) / e;
            if (t < 0) {
                t = 0;
                s = -c / a;
                if (s < 0) s = 0;
                else if (s > 1) s = 1;
            } else if (t > 1) {
                t = 1;
                s = (b - c) / a;
                if (s < 0) s = 0;
                else if (s > 1) s = 1;
            }
        }
    }

    const x1 = p1x + d1x * s;
    const y1 = p1y + d1y * s;
    const x2 = p2x + d2x * t;
    const y2 = p2y + d2y * t;
    const dx = x2 - x1;
    const dy = y2 - y1;
    out.x1 = x1;
    out.y1 = y1;
    out.x2 = x2;
    out.y2 = y2;
    out.dSq = dx * dx + dy * dy;
    return out;
}

function _testWeaponVsTusk(holder, tuskOwner, weapon, wLine, tusk, out) {
    const tuskHalfW = Math.max(3.5, (tusk.baseWidth || tuskOwner.baseWidth || 26) * 0.16);
    const haftR = Math.max(5.5, (wLine.radius || 8) * 0.72);
    const sc = weapon.isAxe ? Math.min(1.4, weapon.levelScale || 1.0) : 1.0;
    const axePad = weapon.isAxe ? (20.0 * sc + 15.2 * sc) : 0;
    const maxPad = Math.max(haftR + tuskHalfW, axePad + tuskHalfW);

    const wMinX = (wLine.rootX < wLine.tipX ? wLine.rootX : wLine.tipX) - maxPad;
    const wMaxX = (wLine.rootX > wLine.tipX ? wLine.rootX : wLine.tipX) + maxPad;
    const tMinX = (tusk.rootX < tusk.tipX ? tusk.rootX : tusk.tipX);
    const tMaxX = (tusk.rootX > tusk.tipX ? tusk.rootX : tusk.tipX);
    if (tMaxX < wMinX || tMinX > wMaxX) return false;

    const wMinY = (wLine.rootY < wLine.tipY ? wLine.rootY : wLine.tipY) - maxPad;
    const wMaxY = (wLine.rootY > wLine.tipY ? wLine.rootY : wLine.tipY) + maxPad;
    const tMinY = (tusk.rootY < tusk.tipY ? tusk.rootY : tusk.tipY);
    const tMaxY = (tusk.rootY > tusk.tipY ? tusk.rootY : tusk.tipY);
    if (tMaxY < wMinY || tMinY > wMaxY) return false;

    let bestOverlap = -1;
    let bestX1 = 0, bestY1 = 0, bestX2 = 0, bestY2 = 0;

    // 1. Haft / shaft segment vs tusk segment (thick capsule-to-capsule)
    _closestPointsSegSeg(
        wLine.rootX, wLine.rootY, wLine.tipX, wLine.tipY,
        tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY,
        _segSegScratch
    );
    const shaftHitR = tuskHalfW + haftR;
    if (_segSegScratch.dSq <= shaftHitR * shaftHitR) {
        bestOverlap = shaftHitR - Math.sqrt(_segSegScratch.dSq);
        bestX1 = _segSegScratch.x1;
        bestY1 = _segSegScratch.y1;
        bestX2 = _segSegScratch.x2;
        bestY2 = _segSegScratch.y2;
    }

    // 2. Broad double-edged axe head crossbar (matches _renderWeaponItemPixi geometry)
    if (weapon.isAxe) {
        const ux = wLine.dirX;
        const uy = wLine.dirY;
        const px = -uy;
        const py = ux;
        const headBaseX = wLine.rootX + ux * (wLine.length * 0.78);
        const headBaseY = wLine.rootY + uy * (wLine.length * 0.78);
        const bladeW = 18.8 * sc;
        const bladeH = 15.2 * sc;
        const headCX = headBaseX + ux * (bladeH * 0.65);
        const headCY = headBaseY + uy * (bladeH * 0.65);
        const headHitR = tuskHalfW + Math.max(5.5, bladeH * 0.70);
        _closestPointsSegSeg(
            headCX - px * bladeW, headCY - py * bladeW,
            headCX + px * bladeW, headCY + py * bladeW,
            tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY,
            _segSegScratch
        );
        if (_segSegScratch.dSq <= headHitR * headHitR) {
            const ov = headHitR - Math.sqrt(_segSegScratch.dSq);
            if (ov > bestOverlap) {
                bestOverlap = ov;
                bestX1 = _segSegScratch.x1;
                bestY1 = _segSegScratch.y1;
                bestX2 = _segSegScratch.x2;
                bestY2 = _segSegScratch.y2;
            }
        }
    }

    if (bestOverlap < 0) return false;

    const dx = bestX2 - bestX1;
    const dy = bestY2 - bestY1;
    const d = Math.sqrt(dx * dx + dy * dy);
    let nx = 0;
    let ny = 0;
    if (d > 0.001) {
        nx = dx / d;
        ny = dy / d;
    } else {
        const sdx = tuskOwner.x - holder.x;
        const sdy = tuskOwner.y - holder.y;
        const sd = Math.sqrt(sdx * sdx + sdy * sdy);
        if (sd > 0.001) {
            nx = sdx / sd;
            ny = sdy / sd;
        } else {
            nx = wLine.dirX;
            ny = wLine.dirY;
        }
    }

    out.x = (bestX1 + bestX2) * 0.5;
    out.y = (bestY1 + bestY2) * 0.5;
    out.nx = nx;
    out.ny = ny;
    out.overlap = bestOverlap;
    return true;
}

function _resolveWeaponVsTusk(holder, tuskOwner, weapon, wLine, tusk) {
    if (!_testWeaponVsTusk(holder, tuskOwner, weapon, wLine, tusk, _wepTuskHitScratch)) return false;
    const hitX = _wepTuskHitScratch.x;
    const hitY = _wepTuskHitScratch.y;
    const nx = _wepTuskHitScratch.nx;
    const ny = _wepTuskHitScratch.ny;
    const overlap = _wepTuskHitScratch.overlap;

    const hasDensity = (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled);
    const bodyMassA = (hasDensity && typeof holder.getDensity === 'function') ? holder.getDensity() : 1.0;
    const bodyMassB = (hasDensity && typeof tuskOwner.getDensity === 'function') ? tuskOwner.getDensity() : 1.0;
    const wMass = (weapon.effectiveMass || weapon.baseMass || 1.0);
    const holderSpd = Math.sqrt((holder.vx || 0) * (holder.vx || 0) + (holder.vy || 0) * (holder.vy || 0));
    const tuskOwnerSpd = Math.sqrt((tuskOwner.vx || 0) * (tuskOwner.vx || 0) + (tuskOwner.vy || 0) * (tuskOwner.vy || 0));
    const stepDt = (typeof dt !== 'undefined' && dt > 0.001 && dt <= 0.05) ? dt : 0.016;
    const gBounce = (typeof globalBounce !== 'undefined' ? globalBounce : 1.0);
    const wepRest = (typeof weapon.clashRestitution === 'number') ? weapon.clashRestitution : 0.18;
    const clashRest = Math.max(0.0, Math.min(0.28, wepRest * gBounce));
    const contactVel = _getWeaponContactVelocity(holder, weapon, hitX, hitY, _wepContactVelScratch);
    const tuskVel = _getTuskContactVelocity(tuskOwner, hitX, hitY, _tuskContactVelScratch);
    const clashImp = _computeTwoBodyClashImpulse(
        holder, weapon, tuskOwner, null,
        hitX, hitY, nx, ny,
        contactVel.vx, contactVel.vy, tuskVel.vx, tuskVel.vy,
        clashRest, _clashImpScratch
    );
    const relContactVn = clashImp.closingVn;
    const flipStr = (typeof holder.getFlipperStrength === 'function' && weapon.attachedFlipper)
        ? holder.getFlipperStrength(weapon.attachedFlipper) : bodyMassA;
    const muscleEff = (typeof holder.getFlipperMuscleEfficiency === 'function' && weapon.attachedFlipper)
        ? holder.getFlipperMuscleEfficiency(weapon.attachedFlipper) : 1.0;
    const tuskResist = bodyMassB * (tuskOwner.isDashing ? 1.65 : 1.0) * (tuskOwner.isMothership ? 3.5 : 1.0);
    const blockResist = Math.max(0.25, Math.min(1.0, tuskResist / Math.max(0.05, flipStr + tuskResist)));

    // Record substep stamp so _applyWeaponSolidDeflection never double-bounces this pair on the same substep
    weapon._lastTuskClashVictim = tuskOwner;
    weapon._lastTuskClashStamp = _wepSubstepStamp;
    if (!weapon.isFlail) {
        weapon._wristSlackHoldTimer = 0;
        weapon._lastKnockbackWasDynamic = true;
    }

    const parryActive = (typeof tuskOwner.isTuskParryActive === 'function') ? tuskOwner.isTuskParryActive() : ((tuskOwner.tuskParryTimer || 0) > 0);
    // Phantom multi-frame re-clash guard (parity with tusk-to-tusk combat)
    const alreadyDazedPairWT = ((holder.dazeValue || 0) > 0 || (tuskOwner.dazeValue || 0) > 0)
        && (holder.tuskClashFxCooldown > 0 && tuskOwner.tuskClashFxCooldown > 0);
    if (!parryActive && !holder.isDashing && !tuskOwner.isDashing && (relContactVn < -5 || alreadyDazedPairWT)) {
        return true;
    }

    // Stage B: Escalate to flipper block / shoulder yield when clash pressure exceeds flipper strength cap
    // (Do NOT overwrite wristSlackAngle in a single frame; clash momentum flows through applyAngularImpulse below.)
    const strengthCap = Math.max(0.05, flipStr * muscleEff);
    const clashPressure = Math.min(1.0, Math.max(blockResist * 0.65, (clashImp.jn * 0.0025) + (clashImp.excessSpd / 220.0)));
    const shoulderEscalated = Boolean(clashImp.reboundCapped || clashPressure > strengthCap);
    if (shoulderEscalated) {
        _registerWeaponFlipperContactBlock(holder, weapon, hitX, hitY, nx, ny, relContactVn <= 15 ? Math.min(1.0, blockResist * 1.25) : blockResist, clashPressure);
    }

    const tuskRotForce = 1.0 + Math.min(2.5, Math.abs(tuskOwner.angularVelocity || 0) * ((tuskOwner.tuskLength || 52) / 52.0) * 0.35);
    const ekW = (Math.max(80, weapon.tipSpeed || 0) + holderSpd) * bodyMassA * wMass * (weapon.clashForceMult || 1.0);
    const ekT = Math.max(80, tuskOwnerSpd) * bodyMassB * tuskRotForce;
    const tot = Math.max(1, ekW + ekT);
    const shareA = ekT / tot;

    // Unified Newton's 3rd law linear + symmetrical rotational impulse exchange (zero double-bounce, no 1-frame snap)
    // For Swords & Axes, route knockback dynamically into the weapon itself rather than the wielder.
    const isDynBlade = Boolean(weapon.isSword || weapon.isAxe);
    if (clashImp.jn > 0.01) {
        if (!isDynBlade) {
            holder.vx = (holder.vx || 0) + clashImp.dvAx;
            holder.vy = (holder.vy || 0) + clashImp.dvAy;
        }
        tuskOwner.vx = (tuskOwner.vx || 0) + clashImp.dvBx;
        tuskOwner.vy = (tuskOwner.vy || 0) + clashImp.dvBy;

        // Weapon rotational recoil routed purely through damped angular velocity integration
        const jx = nx * clashImp.jn;
        const jy = ny * clashImp.jn;
        if (typeof weapon.applyAngularImpulse === 'function' && Math.abs(clashImp.dOmegaA) > 1e-4 && (!isDynBlade || Math.abs(clashImp.dOmegaA) >= 0.25)) {
            weapon.applyAngularImpulse(clashImp.dOmegaA, { isStatic: false });
        } else if (isDynBlade) {
            _applyBladeDynamicRecoil(weapon, hitX, hitY, -jx, -jy, 1.0);
        }
        // Symmetrical lever-arm torque on tusk owner (skipped for sword/axe wielders)
        if (typeof tuskOwner.applyCollisionTorque === 'function') {
            tuskOwner.applyCollisionTorque(hitX, hitY, jx, jy, 1.0, 'knockback');
        }
        if (!isDynBlade && typeof holder.applyCollisionTorque === 'function') {
            holder.applyCollisionTorque(hitX, hitY, -jx, -jy, 1.0, 'knockback');
        }
        if (typeof holder.applyFlipperCollisionTorque === 'function' && weapon.attachedFlipper) {
            holder.applyFlipperCollisionTorque(weapon.attachedFlipper, hitX, hitY, -jx, -jy, 1.0);
        }
    }

    if (typeof weapon.canHitTarget === 'function' && !weapon.canHitTarget(tusk, 0.22)) {
        if (shoulderEscalated && typeof holder.applyFlipperCollisionTorque === 'function' && weapon.attachedFlipper && overlap > 0.25 && clashImp.jn <= 0.01) {
            const holdMag = Math.min(72, overlap * 5);
            holder.applyFlipperCollisionTorque(weapon.attachedFlipper, hitX, hitY, -nx * holdMag, -ny * holdMag, 0.65);
        }
        return true;
    }
    if (typeof weapon.recordHitTarget === 'function') weapon.recordHitTarget(tusk);

    const _profWT = (typeof Narwhal !== 'undefined' && Narwhal.TUSK_WEAPON_PROFILE) ? Narwhal.TUSK_WEAPON_PROFILE : null;
    // Match tusk-to-tusk parry rule: defender parries when inside 120 ms dash parry window on the losing/equal side of E_k
    if (parryActive && ekT <= ekW) {
        const pairReadyW = (typeof tuskOwner.canParryTuskPair === 'function') ? tuskOwner.canParryTuskPair(holder) : true;
        const pairReadyH = (typeof holder.canParryTuskPair === 'function') ? holder.canParryTuskPair(tuskOwner) : true;
        if (!pairReadyW || !pairReadyH) {
            return true;
        }
        if (typeof tuskOwner.recordTuskParryPair === 'function') tuskOwner.recordTuskParryPair(holder, 0.20);
        if (typeof holder.recordTuskParryPair === 'function') holder.recordTuskParryPair(tuskOwner, 0.20);
        const deflectImpulse = 260 * gBounce;
        tuskOwner.clashSurgeTimer = 2.0;
        if (typeof tuskOwner.triggerTuskParryFlash === 'function') tuskOwner.triggerTuskParryFlash(0.24);
        if (isDynBlade) {
            _applyBladeDynamicRecoil(weapon, hitX, hitY, -nx * deflectImpulse * wMass, -ny * deflectImpulse * wMass, 1.0);
            if (typeof holder.applyFlipperCollisionTorque === 'function' && weapon.attachedFlipper) {
                holder.applyFlipperCollisionTorque(weapon.attachedFlipper, hitX, hitY, -nx * deflectImpulse * 1.1, -ny * deflectImpulse * 1.1, 1.8);
            }
        } else {
            holder.x -= nx * 6.5;
            holder.y -= ny * 6.5;
            holder.vx = (holder.vx || 0) - nx * deflectImpulse;
            holder.vy = (holder.vy || 0) - ny * deflectImpulse;
            if (typeof holder.applyCollisionTorque === 'function') holder.applyCollisionTorque(hitX, hitY, -nx * deflectImpulse, -ny * deflectImpulse, 1.5);
            if (typeof holder.applyFlipperCollisionTorque === 'function' && weapon.attachedFlipper) {
                holder.applyFlipperCollisionTorque(weapon.attachedFlipper, hitX, hitY, -nx * deflectImpulse * 1.1, -ny * deflectImpulse * 1.1, 1.8);
            }
        }
        // Milestone 7: Hits landing on held weapons/tusks deal NO stamina drain or concussive daze to the weapon bearer
        if (typeof GameEvents !== 'undefined') {
            GameEvents.emit('tusk:parried', { parrier: tuskOwner, parried: holder, x: hitX, y: hitY, mutual: false });
        }
        return true;
    }

    // Single-winner clash continuum matching resolveTuskCombatCollisions: ONLY the loser gains daze (no stamina loss on taking hits)
    const holderFlipperActive = (typeof weapon._isArmActiveForCarrier === 'function')
        ? weapon._isArmActiveForCarrier(holder)
        : Boolean(holder.isWeaponActive && !holder.isShieldRaised);
    if (holderFlipperActive) {
        const cutThresh = Math.max(1, (typeof sliceSpeedThresholdSetting !== 'undefined' ? sliceSpeedThresholdSetting : 220) * (typeof globalBaseSpeed !== 'undefined' ? globalBaseSpeed : 1.0));
        const clashIntensity = Math.max(0, Math.min(1, (Math.max(ekW, ekT) - cutThresh) / (cutThresh * 2.5)));
        const clashDazeGain = (10 + clashIntensity * 70) * 0.80;
        const loser = (ekW >= ekT) ? tuskOwner : holder;
        // Milestone 7: Hits landing on held weapons deal NO concussive force / daze to the weapon bearer
        if (loser && loser === tuskOwner && typeof loser.addDaze === 'function') {
            loser.addDaze(Math.min(80, clashDazeGain * (weapon.concussiveMult || 1.0)));
        }
        if (typeof weapon.applyDurabilityDamage === 'function') {
            weapon.applyDurabilityDamage(6 * shareA);
        }
    }
    holder.tuskClashFxCooldown = 0.35;
    tuskOwner.tuskClashFxCooldown = 0.35;
    if (typeof GameEvents !== 'undefined') {
        GameEvents.emit('weapon:tusk_clash', {
            attacker: holder,
            victim: tuskOwner,
            weapon,
            x: hitX,
            y: hitY,
            clashSpeed: Math.max(0, relContactVn),
            excessEnergy: clashImp.excessSpd
        });
    }
    return true;
}

function _isWeaponItem(it) {
    return Boolean(it && !it.isDead && !it.isBroken && (it.isWeapon || it.category === 'weapon' || it.category === 'trident' || it.category === 'javelin'));
}

function _fillHeldWeapons(ent, outArr) {
    let n = 0;
    const lItem = ent.leftFlipperItem || null;
    const rItem = ent.rightFlipperItem || null;
    if (_isWeaponItem(lItem)) outArr[n++] = lItem;
    if (_isWeaponItem(rItem) && rItem !== lItem) outArr[n++] = rItem;
    if (n === 0) {
        const w = (typeof ent.getActiveWeapon === 'function') ? ent.getActiveWeapon() : ent.heldWeapon;
        if (_isWeaponItem(w)) outArr[n++] = w;
    }
    return n;
}

function _closestPointOnSeg(px, py, ax, ay, bx, by, out) {
    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;
    let cx = ax;
    let cy = ay;
    if (abLenSq > 0.0001) {
        let t = ((px - ax) * abx + (py - ay) * aby) / abLenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        cx = ax + abx * t;
        cy = ay + aby * t;
    }
    const dx = px - cx;
    const dy = py - cy;
    out.x = cx;
    out.y = cy;
    out.dSq = dx * dx + dy * dy;
    return out;
}

function _distPointToSegSq(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;
    if (abLenSq <= 0.0001) {
        const dx = px - ax;
        const dy = py - ay;
        return dx * dx + dy * dy;
    }
    let t = ((px - ax) * abx + (py - ay) * aby) / abLenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const cx = ax + abx * t;
    const cy = ay + aby * t;
    const dx = px - cx;
    const dy = py - cy;
    return dx * dx + dy * dy;
}

// Smooth soft-body tusk-to-body collision response (used whenever the tusk does NOT reach impaling velocity to penetrate).
// Uses true closest-point surface normal, fractional depenetration, and spring-damped knockback matching resolveCollisions().
function _resolveSolidTuskBodyCollision(attacker, victim, hitNode, hitX, hitY, atkDirX, atkDirY, strikeSpeed, atkKbMult) {
    if (!attacker || !victim || victim.isDead) return;
    const effAtkKbMult = (typeof atkKbMult === 'number' && Number.isFinite(atkKbMult)) ? atkKbMult : 1.0;
    const refX = hitNode ? hitNode.x : victim.x;
    const refY = hitNode ? hitNode.y : victim.y;
    const tipX = hitX !== undefined ? hitX : attacker.x;
    const tipY = hitY !== undefined ? hitY : attacker.y;

    // Closest point on tusk segment [root, tip] to the struck body node for a true surface normal & overlap
    const tusk = (typeof attacker.getTuskLine === 'function') ? attacker.getTuskLine() : null;
    let cx = tipX;
    let cy = tipY;
    if (tusk && !tusk.isDummy) {
        const abx = tusk.tipX - tusk.rootX;
        const aby = tusk.tipY - tusk.rootY;
        const abLenSq = abx * abx + aby * aby;
        if (abLenSq > 0.0001) {
            let t = ((refX - tusk.rootX) * abx + (refY - tusk.rootY) * aby) / abLenSq;
            if (t < 0) t = 0;
            else if (t > 1) t = 1;
            cx = tusk.rootX + abx * t;
            cy = tusk.rootY + aby * t;
        }
    }

    let dx = cx - refX;
    let dy = cy - refY;
    let penDist = Math.sqrt(dx * dx + dy * dy);
    const bodyDx = attacker.x - refX;
    const bodyDy = attacker.y - refY;
    const bodyLen = Math.sqrt(bodyDx * bodyDx + bodyDy * bodyDy);
    // Prefer closest-point surface normal when it faces the attacker's body side; otherwise push smoothly
    // out along the node -> attacker axis (or -atkDir) so tusks crossing the centerline never push sideways.
    let nx, ny;
    if (penDist > 1.0 && (bodyLen <= 0.001 || (dx * bodyDx + dy * bodyDy) > 0.25 * penDist * bodyLen)) {
        nx = dx / penDist;
        ny = dy / penDist;
    } else if (bodyLen > 0.001) {
        nx = bodyDx / bodyLen;
        ny = bodyDy / bodyLen;
    } else {
        nx = -atkDirX;
        ny = -atkDirY;
    }

    const hasDens = (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled);
    const mA = (hasDens && typeof attacker.getDensity === 'function') ? attacker.getDensity() : 1.0;
    const mV = (hasDens && typeof victim.getDensity === 'function') ? victim.getDensity() : 1.0;
    const totM = Math.max(0.001, mA + mV);
    const shareA = Math.max(0.20, Math.min(0.85, mV / totM)) * effAtkKbMult;
    const shareV = Math.max(0.20, Math.min(0.85, mA / totM));
    const gBounce = (typeof globalBounce !== 'undefined' ? globalBounce : 1.0);

    // True overlap (zero when barely grazing — no sudden 1.5px snap!)
    const nodeR = (hitNode && hitNode.radius) ? hitNode.radius : (victim.baseWidth || 28) * 0.5;
    const rawOverlap = Math.max(0, nodeR - penDist);

    // Fractional soft depenetration matching resolveCollisions() so bodies separate smoothly over a few frames
    if (rawOverlap > 0.01) {
        const posPush = Math.min(5.0, rawOverlap * 0.24);
        attacker.x += nx * posPush * shareA;
        attacker.y += ny * posPush * shareA;
        victim.x -= nx * posPush * shareV;
        victim.y -= ny * posPush * shareV;
        if (hitNode) {
            const segDisp = Math.min(3.0, rawOverlap * 0.14);
            hitNode.x -= nx * segDisp * shareV;
            hitNode.y -= ny * segDisp * shareV;
        }
        attacker._tuskCacheValid = false;
    }

    // Smooth spring-damper knockback: gradual overlap pressure + damped closing velocity response
    const pressureMag = Math.min(95, rawOverlap * 5.2) * gBounce;
    const relVn = ((attacker.vx || 0) - (victim.vx || 0)) * nx + ((attacker.vy || 0) - (victim.vy || 0)) * ny;
    const dampMag = (relVn < 0) ? Math.min(260, -relVn * 0.52 * gBounce) : 0;
    const totalMag = pressureMag + dampMag;

    if (totalMag > 0.05) {
        const dvAx = nx * totalMag * shareA;
        const dvAy = ny * totalMag * shareA;
        const dvVx = -nx * totalMag * shareV;
        const dvVy = -ny * totalMag * shareV;
        attacker.vx = (attacker.vx || 0) + dvAx;
        attacker.vy = (attacker.vy || 0) + dvAy;
        victim.vx = (victim.vx || 0) + dvVx;
        victim.vy = (victim.vy || 0) + dvVy;
        if (typeof attacker.applyCollisionTorque === 'function') attacker.applyCollisionTorque(cx, cy, dvAx, dvAy, 1.8);
        if (typeof victim.applyCollisionTorque === 'function') victim.applyCollisionTorque(cx, cy, dvVx, dvVy, 2.0);
    } else if (strikeSpeed > 25 && rawOverlap > 0.01) {
        const nudge = Math.min(40, strikeSpeed * 0.09 * gBounce);
        attacker.vx = (attacker.vx || 0) + nx * nudge * shareA;
        attacker.vy = (attacker.vy || 0) + ny * nudge * shareA;
        victim.vx = (victim.vx || 0) - nx * nudge * shareV;
        victim.vy = (victim.vy || 0) - ny * nudge * shareV;
    }
}

function resolveTuskCombatCollisions(alive, count) {
const _spawnSpark = (x, y, vx, vy, color) => (typeof getPooledSpark === 'function') ? getPooledSpark(x, y, vx, vy, color) : new Spark(x, y, vx, vy, color);
const _spawnBubble = (x, y, vx, vy, impactSpd, isDash) => (typeof getPooledBubbleParticle === 'function') ? getPooledBubbleParticle(x, y, vx, vy, impactSpd, isDash) : new BubbleParticle(x, y, vx, vy, impactSpd, isDash);
const _spawnBlood = (x, y, vx, vy, color) => (typeof getPooledBloodDroplet === 'function') ? getPooledBloodDroplet(x, y, vx, vy, color) : new BloodDroplet(x, y, vx, vy, color);
    // 2. Tusk vs Tusk Clashing
    for (let i = 0; i < count; i++) {
        const a = alive[i];
        if (a.isMothership || a.isSquid) continue;
        const tuskA = a.getTuskLine();

        for (let j = i + 1; j < count; j++) {
            const b = alive[j];
            const dxClash = b.x - a.x;
            if (dxClash > 300) break;
            if (b.isMothership || b.isSquid) continue;
            if (a.team !== 0 && a.team === b.team) continue;
            if (Math.abs(a.y - b.y) > 300) continue;

            const tuskB = b.getTuskLine();
            const hit = (typeof lineIntersectScratch === 'function')
                ? lineIntersectScratch(tuskA.rootX, tuskA.rootY, tuskA.tipX, tuskA.tipY, tuskB.rootX, tuskB.rootY, tuskB.tipX, tuskB.tipY)
                : lineIntersect(tuskA.rootX, tuskA.rootY, tuskA.tipX, tuskA.tipY, tuskB.rootX, tuskB.rootY, tuskB.tipX, tuskB.tipY);

            if (hit) {
                // Separation normal (a -> b) & relative closing velocity along collision axis
                const sepDx = b.x - a.x;
                const sepDy = b.y - a.y;
                const sepLen = Math.max(0.001, Math.sqrt(sepDx * sepDx + sepDy * sepDy));
                const sepNx = sepDx / sepLen;
                const sepNy = sepDy / sepLen;
                const relClosing = (a.vx - b.vx) * sepNx + (a.vy - b.vy) * sepNy;

                // 120 ms Tusk Dash Parry Flags (evaluated against E_k below so a whale on the positive/winning side does NOT parry)
                const parryA = (typeof a.isTuskParryActive === 'function') ? a.isTuskParryActive() : ((a.tuskParryTimer || 0) > 0);
                const parryB = (typeof b.isTuskParryActive === 'function') ? b.isTuskParryActive() : ((b.tuskParryTimer || 0) > 0);
                const hasDensity = (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled);
                const massA = (hasDensity && typeof a.getDensity === 'function') ? a.getDensity() : 1.0;
                const massB = (hasDensity && typeof b.getDensity === 'function') ? b.getDensity() : 1.0;

                // Prevent phantom multi-frame re-clash:
                // 1) while overlapping tusks are already separating from knockback, OR
                // 2) immediately after one whale was dazed by the pair's recent clash
                const alreadyDazedPair = ((a.dazeValue || 0) > 0 || (b.dazeValue || 0) > 0) &&
                    (a.tuskClashFxCooldown > 0 && b.tuskClashFxCooldown > 0);
                if (!parryA && !parryB && !a.isDashing && !b.isDashing && (relClosing < -5 || alreadyDazedPair)) {
                    const totM = Math.max(0.001, massA + massB);
                    const sepDist = 3.5;
                    a.x -= sepNx * sepDist * (massB / totM);
                    a.y -= sepNy * sepDist * (massB / totM);
                    b.x += sepNx * sepDist * (massA / totM);
                    b.y += sepNy * sepDist * (massA / totM);
                    continue;
                }

                // 1. Compute Kinetic Energy for each whale: E_k = speed * mass * tuskRotationalForce
                const cutSpeedThresh = Math.max(1, (typeof sliceSpeedThresholdSetting !== 'undefined' ? sliceSpeedThresholdSetting : 220) * (typeof globalBaseSpeed !== 'undefined' ? globalBaseSpeed : 1.0));
                const cutThreshold = cutSpeedThresh; // Baseline energy required to cut a standard segment (mass=1, rotForce=1)

                const speedA = Math.sqrt((a.vx) * (a.vx) + (a.vy) * (a.vy));
                const speedB = Math.sqrt((b.vx) * (b.vx) + (b.vy) * (b.vy));
                const relVx = a.vx - b.vx;
                const relVy = a.vy - b.vy;
                const totalImpactSpeed = Math.max(80, Math.sqrt(relVx * relVx + relVy * relVy));

                // Exclude retreating/recoil velocity moving away from the contact point from offensive E_k
                const toHitAX = hit.x - a.x;
                const toHitAY = hit.y - a.y;
                const toHitALen = Math.max(0.001, Math.sqrt(toHitAX * toHitAX + toHitAY * toHitAY));
                const towardHitA = (a.vx * toHitAX + a.vy * toHitAY) / toHitALen;

                const toHitBX = hit.x - b.x;
                const toHitBY = hit.y - b.y;
                const toHitBLen = Math.max(0.001, Math.sqrt(toHitBX * toHitBX + toHitBY * toHitBY));
                const towardHitB = (b.vx * toHitBX + b.vy * toHitBY) / toHitBLen;

                // Daze-locked whales and non-dashing whales moving away from the contact contribute zero offensive speed
                const effSpeedA = a.isAiDazeLocked ? 0 : (a.isDashing ? Math.max(speedA, cutSpeedThresh) : (towardHitA >= -5 ? speedA : 0));
                const effSpeedB = b.isAiDazeLocked ? 0 : (b.isDashing ? Math.max(speedB, cutSpeedThresh) : (towardHitB >= -5 ? speedB : 0));

                // Daze-locked whales tumbling from prior knockback do not gain offensive rotational E_k bonus
                const angVelA = a.isAiDazeLocked ? 0 : Math.abs(a.angularVelocity || 0);
                const angVelB = b.isAiDazeLocked ? 0 : Math.abs(b.angularVelocity || 0);
                const tuskRotForceA = 1.0 + Math.min(2.5, angVelA * ((a.tuskLength || 52) / 52.0) * 0.35);
                const tuskRotForceB = 1.0 + Math.min(2.5, angVelB * ((b.tuskLength || 52) / 52.0) * 0.35);

                const ekA = effSpeedA * massA * tuskRotForceA;
                const ekB = effSpeedB * massB * tuskRotForceB;

                // If a dashing whale in its 120 ms parry window is on the positive (winning) side of the impact (ek > oppEk),
                // it does NOT parry — normal tusk-to-tusk clash resolution proceeds with it winning.
                const canParryA = parryA && (ekA <= ekB);
                const canParryB = parryB && (ekB <= ekA);

                if (canParryA || canParryB) {
                    const pairReadyA = (typeof a.canParryTuskPair === 'function') ? a.canParryTuskPair(b) : true;
                    const pairReadyB = (typeof b.canParryTuskPair === 'function') ? b.canParryTuskPair(a) : true;
                    if (pairReadyA && pairReadyB) {
                        if (typeof a.recordTuskParryPair === 'function') a.recordTuskParryPair(b, 0.20);
                        if (typeof b.recordTuskParryPair === 'function') b.recordTuskParryPair(a, 0.20);
                        const gBounceP = (typeof globalBounce !== 'undefined' ? globalBounce : 1.0);
                        const recoilMultP = (typeof combatRecoilMulti !== 'undefined' ? combatRecoilMulti : 1.0);
                        const deflectImpulse = 260 * gBounceP * recoilMultP;

                        if (typeof a.triggerReflexBlink === 'function') a.triggerReflexBlink(0.18);
                        if (typeof b.triggerReflexBlink === 'function') b.triggerReflexBlink(0.18);

                        if (typeof sfx !== 'undefined' && sfx) {
                            if (typeof sfx.playProtectionDeflectAt === 'function') sfx.playProtectionDeflectAt(hit.x, hit.y);
                            else if (typeof sfx.playClashAt === 'function') sfx.playClashAt(hit.x, hit.y);
                            else if (typeof sfx.playClash === 'function') sfx.playClash();
                        }
                        if (typeof rendererPixi !== 'undefined' && rendererPixi) {
                            if (rendererPixi.viewportManager) rendererPixi.viewportManager.triggerShake(1.6);
                            if (rendererPixi.overlayManager) rendererPixi.overlayManager.triggerShockwave(hit.x, hit.y, 28, 165, 580, 380);
                            if (rendererPixi.particlesManager) rendererPixi.particlesManager.emitSparks(hit.x, hit.y, 20);
                        }
                        for (let s = 0; s < 4; s++) {
                            particles.push(_spawnSpark(hit.x, hit.y, (Math.random() - 0.5) * 140, (Math.random() - 0.5) * 140, '#e0f2fe'));
                        }

                        if (canParryA && canParryB) {
                            // Mutual parry: clean symmetric deflection, zero stamina or daze loss; both parrying tusks flash
                            a.clashSurgeTimer = 2.0;
                            b.clashSurgeTimer = 2.0;
                            if (typeof a.triggerTuskParryFlash === 'function') a.triggerTuskParryFlash(0.24);
                            if (typeof b.triggerTuskParryFlash === 'function') b.triggerTuskParryFlash(0.24);
                            const sepD = 5.0;
                            a.x -= sepNx * sepD; a.y -= sepNy * sepD;
                            b.x += sepNx * sepD; b.y += sepNy * sepD;
                            a.vx -= sepNx * deflectImpulse * 0.65; a.vy -= sepNy * deflectImpulse * 0.65;
                            b.vx += sepNx * deflectImpulse * 0.65; b.vy += sepNy * deflectImpulse * 0.65;
                            if (typeof GameEvents !== 'undefined') {
                                GameEvents.emit('tusk:parried', { parrier: a, parried: b, x: hit.x, y: hit.y, mutual: true });
                            }
                        } else {
                            const parrier = canParryA ? a : b;
                            const parried = canParryA ? b : a;
                            const pNx = canParryA ? sepNx : -sepNx; // parrier -> parried
                            const pNy = canParryA ? sepNy : -sepNy;

                            // Only the whale who parried gets the tusk parry flash and slipstream surge
                            parrier.clashSurgeTimer = 2.0;
                            if (typeof parrier.triggerTuskParryFlash === 'function') parrier.triggerTuskParryFlash(0.24);
                            parried.tuskParryFlashTimer = 0;

                            // Deflect the parried attacker; parrier takes zero stamina & zero daze and keeps its 120 ms window active
                            parried.x += pNx * 6.5;
                            parried.y += pNy * 6.5;
                            parried.vx += pNx * deflectImpulse;
                            parried.vy += pNy * deflectImpulse;
                            if (typeof parried.applyCollisionTorque === 'function') {
                                parried.applyCollisionTorque(hit.x, hit.y, pNx * deflectImpulse, pNy * deflectImpulse, 1.5);
                            }
                            parried.isDashing = false;
                            parried.dashWindupTimer = 0;
                            parried.retractWindupTimer = 0;
                            parried.tuskParryTimer = 0;
                            parried.postDashBubbleTimer = (typeof postDashBubbleDuration !== 'undefined' ? postDashBubbleDuration : 0.35);
                            if (typeof parried.clearTuskImpalement === 'function') parried.clearTuskImpalement();
                            // Taking hits/parries on tusks no longer depletes stamina
                            if (typeof parried.addDaze === 'function') parried.addDaze(45);
                            if (typeof GameEvents !== 'undefined') {
                                GameEvents.emit('tusk:parried', { parrier, parried, x: hit.x, y: hit.y, mutual: false });
                            }
                        }
                        continue;
                    }
                }

                // Re-apply phantom re-clash guard when parry was suppressed because the parrying whale was on the positive side
                if (!a.isDashing && !b.isDashing && (relClosing < -5 || alreadyDazedPair)) {
                    const totM = Math.max(0.001, massA + massB);
                    const sepDist = 3.5;
                    a.x -= sepNx * sepDist * (massB / totM);
                    a.y -= sepNy * sepDist * (massB / totM);
                    b.x += sepNx * sepDist * (massA / totM);
                    b.y += sepNy * sepDist * (massA / totM);
                    continue;
                }

                const impactEnergy = Math.max(ekA, ekB);

                if (typeof a.triggerReflexBlink === 'function') a.triggerReflexBlink(0.2);
                if (typeof b.triggerReflexBlink === 'function') b.triggerReflexBlink(0.2);

                // Combat Hit Gating: neither whale meets the segment-cut threshold -> pure elastic/positional separation
                const isCombatHit = (a.isDashing || ekA >= cutThreshold) || (b.isDashing || ekB >= cutThreshold);
                if (!isCombatHit) {
                    const sepAng = Math.atan2(b.y - a.y, b.x - a.x);
                    const nx = Math.cos(sepAng);
                    const ny = Math.sin(sepAng);
                    const totalMass = Math.max(0.001, massA + massB);
                    const shareA = massB / totalMass;
                    const shareB = massA / totalMass;
                    const sepDist = 3.5;

                    a.x -= nx * sepDist * shareA;
                    a.y -= ny * sepDist * shareA;
                    b.x += nx * sepDist * shareB;
                    b.y += ny * sepDist * shareB;

                    const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
                    if (vn < 0) {
                        const imp = -vn * 1.15;
                        const dvAx = -nx * imp * shareA;
                        const dvAy = -ny * imp * shareA;
                        const dvBx = nx * imp * shareB;
                        const dvBy = ny * imp * shareB;
                        a.vx += dvAx;
                        a.vy += dvAy;
                        b.vx += dvBx;
                        b.vy += dvBy;
                        if (typeof a.applyCollisionTorque === 'function') a.applyCollisionTorque(hit.x, hit.y, dvAx, dvAy, 2.4);
                        if (typeof b.applyCollisionTorque === 'function') b.applyCollisionTorque(hit.x, hit.y, dvBx, dvBy, 2.4);
                    } else {
                        const nudge = 18;
                        a.vx -= nx * nudge * shareA;
                        a.vy -= ny * nudge * shareA;
                        b.vx += nx * nudge * shareB;
                        b.vy += ny * nudge * shareB;
                        if (typeof a.applyCollisionTorque === 'function') a.applyCollisionTorque(hit.x, hit.y, -nx * nudge * shareA, -ny * nudge * shareA, 2.0);
                        if (typeof b.applyCollisionTorque === 'function') b.applyCollisionTorque(hit.x, hit.y, nx * nudge * shareB, ny * nudge * shareB, 2.0);
                    }

                    // Physical contact electric SFX still fires when touching a robo tusk
                    if ((a.isRobo || b.isRobo) && electricEffectEnabled) {
                        if (typeof sfx !== 'undefined' && sfx && typeof sfx.playElectricZapAt === 'function') {
                            sfx.playElectricZapAt(hit.x, hit.y, 1.0, true);
                        }
                    }
                    continue;
                }

                if (typeof sfx !== 'undefined' && sfx) {
                    if (typeof sfx.playClashAt === 'function') sfx.playClashAt(hit.x, hit.y);
                    else if (typeof sfx.playClash === 'function') sfx.playClash();
                }

                // Trigger tusk clash slipstream crescent surge on both whales on combat collision (active for 2 seconds)
                a.clashSurgeTimer = 2.0;
                b.clashSurgeTimer = 2.0;
                if (typeof a.updateSlashHistory === 'function') a.updateSlashHistory(0.016, true);
                if (typeof b.updateSlashHistory === 'function') b.updateSlashHistory(0.016, true);

                // Compute unit tusk vectors for FX classification & orientation
                const tAx = tuskA.tipX - tuskA.rootX;
                const tAy = tuskA.tipY - tuskA.rootY;
                const tALen = Math.max(0.001, Math.sqrt(tAx * tAx + tAy * tAy));
                const dirAX = tAx / tALen;
                const dirAY = tAy / tALen;

                const tBx = tuskB.tipX - tuskB.rootX;
                const tBy = tuskB.tipY - tuskB.rootY;
                const tBLen = Math.max(0.001, Math.sqrt(tBx * tBx + tBy * tBy));
                const dirBX = tBx / tBLen;
                const dirBY = tBy / tBLen;

                // Debounce clash FX per whale pair to strictly eliminate duplicate multi-frame stacking (only 1 strike FX per clash)
                const canSpawnClashFX = (!a.tuskClashFxCooldown || a.tuskClashFxCooldown <= 0) && (!b.tuskClashFxCooldown || b.tuskClashFxCooldown <= 0);
                if (canSpawnClashFX) {
                    a.tuskClashFxCooldown = 0.35;
                    b.tuskClashFxCooldown = 0.35;

                    // 2. Spawn clash bubbles directly proportional to velocity (reduced by half)
                    const baselineClashSpeed = 260;
                    const speedScale = Math.max(0.4, totalImpactSpeed / baselineClashSpeed);
                    const dynamicBubbleCount = Math.max(1, Math.round(clashBubbleAmount * speedScale * 0.5));
                    for (let k = 0; k < dynamicBubbleCount; k++) {
                        const bAngle = Math.random() * Math.PI * 2;
                        const bSpd = 15 + Math.random() * 55;
                        bubbleParticles.push(_spawnBubble(
                            hit.x + (Math.random() - 0.5) * 12,
                            hit.y + (Math.random() - 0.5) * 12,
                            Math.cos(bAngle) * bSpd,
                            -clashBubbleRiseSpeed * (0.6 + Math.random() * 0.7),
                            totalImpactSpeed
                        ));
                    }

                    // Select Tusk Combat FX Category ('slice', 'clash', or 'bash'), Variant, and Power Scale (max 1.0x)
                    const fnClashStrikeFX = (typeof globalThis !== 'undefined' && typeof globalThis.spawnTuskClashStrikeFX === 'function')
                        ? globalThis.spawnTuskClashStrikeFX
                        : (typeof window !== 'undefined' && typeof window.spawnTuskClashStrikeFX === 'function'
                            ? window.spawnTuskClashStrikeFX
                            : (typeof spawnTuskClashStrikeFX === 'function' ? spawnTuskClashStrikeFX : null));
                    const fnSelectFX = (typeof selectTuskCombatFXType === 'function') ? selectTuskCombatFXType : null;
                    const fxChoice = fnSelectFX
                        ? fnSelectFX(dirAX, dirAY, dirBX, dirBY, tuskRotForceA, tuskRotForceB, impactEnergy, cutThreshold)
                        : { fxType: 'slice', variant: 0, powerScale: Math.max(0.42, Math.min(1.0, impactEnergy / (cutThreshold * 2.6))) };
                    const clashPowerScale = (fxChoice && typeof fxChoice.powerScale === 'number')
                        ? fxChoice.powerScale
                        : Math.max(0.42, Math.min(1.0, impactEnergy / (cutThreshold * 2.6)));
                    const clashIntensity = (fxChoice && typeof fxChoice.fxIntensity === 'number')
                        ? fxChoice.fxIntensity
                        : Math.max(0.0, Math.min(1.0, (clashPowerScale - 0.42) / (1.0 - 0.42)));
                    const clashDazeGain = (fxChoice && typeof fxChoice.dazeGain === 'number')
                        ? fxChoice.dazeGain
                        : ((10 + clashIntensity * 70) * 0.80);

                    if (fnClashStrikeFX) {

                        let fxAngle = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI * 0.5;
                        if (fxChoice.fxType === 'bash') {
                            // Bash FX runs along the struck (lower-E_k) tusk, perpendicular to the incoming rammer (matches sketch)
                            fxAngle = (ekA >= ekB) ? Math.atan2(dirBY, dirBX) : Math.atan2(dirAY, dirAX);
                        } else if (fxChoice.fxType === 'clash') {
                            // Clash FX wings flare horizontally perpendicular to the converging tusks' bisector (matches sketch)
                            const bisX = dirAX + dirBX;
                            const bisY = dirAY + dirBY;
                            const bisLen = Math.sqrt(bisX * bisX + bisY * bisY);
                            if (bisLen > 0.05) {
                                fxAngle = Math.atan2(bisY, bisX) + Math.PI * 0.5;
                            }
                        }
                        fnClashStrikeFX(hit.x, hit.y, fxAngle, totalImpactSpeed, fxChoice);
                    }

                    // PixiJS & GSAP Remastered Clash Integration
                    if (typeof rendererPixi !== 'undefined' && rendererPixi) {
                        if (rendererPixi.viewportManager) rendererPixi.viewportManager.triggerShake(1.25);
                        if (rendererPixi.overlayManager) rendererPixi.overlayManager.triggerShockwave(hit.x, hit.y, 25, 140, 500, 380);
                        if (rendererPixi.particlesManager) rendererPixi.particlesManager.emitSparks(hit.x, hit.y, 16);
                    }

                    // Daze Continuum Resolution (Single-Winner Rule, debounced per clash via canSpawnClashFX):
                    // Maps normalized tusk clash FX intensity [0, 1] linearly onto [10, 80] daze points.
                    let dazedWhale = null;
                    let dazeWinner = null;
                    if (ekA > ekB) {
                        dazedWhale = b;
                        dazeWinner = a;
                    } else if (ekB > ekA) {
                        dazedWhale = a;
                        dazeWinner = b;
                    } else if (Math.random() < 0.5) {
                        dazedWhale = a;
                        dazeWinner = b;
                    } else {
                        dazedWhale = b;
                        dazeWinner = a;
                    }
                    if (dazedWhale && typeof dazedWhale.addDaze === 'function') {
                        dazedWhale.addDaze(clashDazeGain);
                    }
                    // Taking hits/clashes on tusks no longer depletes stamina
                    // Notify Advanced AI winner that it successfully dazed the opponent so it can chain concussive follow-ups before going for the body
                    if (dazeWinner && !dazeWinner.isPlayer && !dazeWinner.isDead && dazedWhale && !dazedWhale.isDead && dazeWinner.archetype && (dazeWinner.archetype.id === 'DEFAULT' || dazeWinner.archetype.id === 'FLANKER')) {
                        if (dazeWinner._aiConcussTarget === dazedWhale && (dazeWinner._aiConcussFollowupsLeft || 0) > 0) {
                            // Landed a follow-up concussive strike! Decrement remaining follow-ups (or go straight for body if target is heavily dazed >= 80 / tone-lost)
                            dazeWinner._aiConcussFollowupsLeft = (dazedWhale.dazeValue >= 80 || dazedWhale.isAiDazeLocked) ? 0 : Math.max(0, dazeWinner._aiConcussFollowupsLeft - 1);
                            dazeWinner._aiConcussWindowTimer = dazeWinner._aiConcussFollowupsLeft > 0 ? 2.4 : 0;
                        } else if ((dazedWhale.dazeValue || 0) >= 80 || dazedWhale.isAiDazeLocked) {
                            // Target already heavily stunned/closed-eyes: skip extra tusk hits and go straight for the body finish
                            dazeWinner._aiConcussTarget = dazedWhale;
                            dazeWinner._aiConcussFollowupsLeft = 0;
                            dazeWinner._aiConcussWindowTimer = 0;
                        } else if ((dazedWhale.dazeValue || 0) >= 15) {
                            dazeWinner._aiConcussTarget = dazedWhale;
                            dazeWinner._aiConcussFollowupsLeft = ((dazedWhale.dazeValue || 0) >= 50) ? 1 : 2;
                            dazeWinner._aiConcussWindowTimer = 2.6;
                        }
                    }
                    particles.push(_spawnSpark(hit.x, hit.y, (Math.random() - 0.5) * 80, (Math.random() - 0.5) * 80, '#fef08a'));
                }

                // Asymmetric Kinetic Energy Knockback Distribution:
                // Scales purely from each whale's share of total E_k so hitting a stationary whale (ek=0) imparts ZERO knockback to the rammer
                const totalEk = Math.max(0.001, ekA + ekB);
                const factorA = (ekB / totalEk) * 2.0;
                const factorB = (ekA / totalEk) * 2.0;

                if (canSpawnClashFX) {
                    // Physical velocity recoil impulse scaled by E_k share (zero recoil on attacker vs stationary target)
                    const ang = Math.atan2(b.y - a.y, b.x - a.x);
                    const recoilImpulse = 42;
                    a.vx -= Math.cos(ang) * recoilImpulse * factorA;
                    a.vy -= Math.sin(ang) * recoilImpulse * factorA;
                    b.vx += Math.cos(ang) * recoilImpulse * factorB;
                    b.vy += Math.sin(ang) * recoilImpulse * factorB;
                }

                const bounceAngleA = Math.atan2(a.y - hit.y, a.x - hit.x);
                const bounceAngleB = Math.atan2(b.y - hit.y, b.x - hit.x);

                const baseRecoil = (180 + totalImpactSpeed * 0.35) * globalBounce * combatRecoilMulti;
                const recoilA = baseRecoil * factorA;
                const recoilB = baseRecoil * factorB;

                const dvAx = Math.cos(bounceAngleA) * recoilA;
                const dvAy = Math.sin(bounceAngleA) * recoilA;
                const dvBx = Math.cos(bounceAngleB) * recoilB;
                const dvBy = Math.sin(bounceAngleB) * recoilB;

                a.vx += dvAx;
                a.vy += dvAy;
                b.vx += dvBx;
                b.vy += dvBy;

                // Separate overlapping tusks proportionally to asymmetric knockback share
                const combatSepDist = 4.0;
                a.x -= sepNx * combatSepDist * factorA;
                a.y -= sepNy * combatSepDist * factorA;
                b.x += sepNx * combatSepDist * factorB;
                b.y += sepNy * combatSepDist * factorB;

                // Apply rotational collision torque impulse using true relative impact force direction
                // (using radial bounceAngle = a - hit produces (hit - a) x (a - hit) === 0!)
                const relSpeedLen = Math.sqrt(relVx * relVx + relVy * relVy);
                const impNx = (relSpeedLen > 1.0) ? (relVx / relSpeedLen) : sepNx;
                const impNy = (relSpeedLen > 1.0) ? (relVy / relSpeedLen) : sepNy;
                if (typeof a.applyCollisionTorque === 'function') {
                    a.applyCollisionTorque(hit.x, hit.y, -impNx * recoilA, -impNy * recoilA, 1.15);
                }
                if (typeof b.applyCollisionTorque === 'function') {
                    b.applyCollisionTorque(hit.x, hit.y, impNx * recoilB, impNy * recoilB, 1.15);
                }

                const wasDashingA = a.isDashing;
                const wasDashingB = b.isDashing;
                a.isDashing = false;
                b.isDashing = false;
                a.postDashBubbleTimer = postDashBubbleDuration;
                b.postDashBubbleTimer = postDashBubbleDuration;
                if (wasDashingA && siltDisturbanceEnabled && siltTriggerDashEnd) {
                    spawnSiltBurst(a.x, a.y, Math.round(siltAmount * 0.8), null, Math.PI * 2, 0.9);
                }
                if (wasDashingB && siltDisturbanceEnabled && siltTriggerDashEnd) {
                    spawnSiltBurst(b.x, b.y, Math.round(siltAmount * 0.8), null, Math.PI * 2, 0.9);
                }

                // Daze continuum applied once per clash inside canSpawnClashFX block above.

                a.dashWindupTimer = 0;
                a.retractWindupTimer = 0;
                if (a.isRobo && electricEffectEnabled) {
                    const zapA = (typeof getPooledElectricZap === 'function')
                        ? getPooledElectricZap(a.x, a.y, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60)
                        : new ElectricZap(a.x, a.y, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60);
                    electricSparks.push(zapA);
                }

                b.dashWindupTimer = 0;
                b.retractWindupTimer = 0;
                if (b.isRobo && electricEffectEnabled) {
                    const zapB = (typeof getPooledElectricZap === 'function')
                        ? getPooledElectricZap(b.x, b.y, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60)
                        : new ElectricZap(b.x, b.y, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60);
                    electricSparks.push(zapB);
                }

                // Electric SFX always plays (100% chance, bypassChance=true) when a tusk strikes a robo tusk
                if ((a.isRobo || b.isRobo) && electricEffectEnabled) {
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playElectricZapAt === 'function') {
                        sfx.playElectricZapAt(hit.x, hit.y, 1.0, true);
                    }
                }
            }
        }
    }

    // 3. Dynamic Tusk Slicing with Protection Status (Zero Damage, Zero Knockback)
    // `alive` is X-sorted; sliding window [winStart..winEnd] gives O(1) local broadphase without RBush allocations.
    const minAngleRad = (advMinSliceAngleDeg * Math.PI) / 180;
    let winStart = 0;

    for (let i = 0; i < count; i++) {
        const attacker = alive[i];
        if (attacker.isDead || attacker.isMothership || attacker.isSquid) continue;
        const ax = attacker.x;
        const ay = attacker.y;
        while (winStart < count && alive[winStart].x < ax - 320) winStart++;

        const tusk = attacker.getTuskLine();
        if (!tusk || tusk.isDummy) continue;
        const tuskMinX = Math.min(tusk.rootX, tusk.tipX);
        const tuskMaxX = Math.max(tusk.rootX, tusk.tipX);
        const tuskMinY = Math.min(tusk.rootY, tusk.tipY);
        const tuskMaxY = Math.max(tusk.rootY, tusk.tipY);

        for (let j = winStart; j < count; j++) {
            const victim = alive[j];
            if (victim.x - ax > 320) break;
            if (attacker === victim || victim.isDead || victim.isSquid) continue;
            if (attacker.team !== 0 && attacker.team === victim.team) continue;
            if (attacker.isTransforming || victim.isTransforming) continue;
            if (Math.abs(ay - victim.y) > 320) continue;
            if (victim._bbMinX !== undefined) {
                if (tuskMaxX < victim._bbMinX || tuskMinX > victim._bbMaxX || tuskMaxY < victim._bbMinY || tuskMinY > victim._bbMaxY) continue;
            }

            // Skip re-damaging while the attacker's tusk is actively stuck inside this victim from a direct stab
            if (attacker.tuskImpaleState && attacker.tuskImpaleState.active && attacker.tuskImpaleState.victim === victim) {
                continue;
            }

            const totalNodes = victim.nodes.length;
            let cutIndex = -1;
            let hitSegIndex = 0;
            let hitSegUb = 0;
            let primaryHitX = tusk.tipX;
            let primaryHitY = tusk.tipY;
            let hitNodeCount = 0;
            _hitNodeStamp++;
            if (_hitNodeStamp > 1073741824) {
                _hitNodeStamp = 1;
                _hitNodeSeenScratch.fill(0);
            }
            const curStamp = _hitNodeStamp;

            for (let seg = 0; seg < totalNodes; seg++) {
                const p1 = victim.nodes[seg];
                if (seg < totalNodes - 1) {
                    const p2 = victim.nodes[seg + 1];
                    const sMinX = p1.x < p2.x ? p1.x : p2.x;
                    const sMaxX = p1.x > p2.x ? p1.x : p2.x;
                    const sMinY = p1.y < p2.y ? p1.y : p2.y;
                    const sMaxY = p1.y > p2.y ? p1.y : p2.y;

                    if (sMaxX >= tuskMinX && sMinX <= tuskMaxX && sMaxY >= tuskMinY && sMinY <= tuskMaxY) {
                        const intersect = (typeof lineIntersectScratch === 'function')
                            ? lineIntersectScratch(tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY, p1.x, p1.y, p2.x, p2.y)
                            : lineIntersect(tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY, p1.x, p1.y, p2.x, p2.y);
                        if (intersect) {
                            const ubVal = (intersect.ub !== undefined) ? intersect.ub : 0.5;
                            if (cutIndex === -1) {
                                cutIndex = seg + 1;
                                hitSegIndex = seg;
                                hitSegUb = ubVal;
                                primaryHitX = (intersect.x !== undefined) ? intersect.x : (p1.x + (p2.x - p1.x) * ubVal);
                                primaryHitY = (intersect.y !== undefined) ? intersect.y : (p1.y + (p2.y - p1.y) * ubVal);
                            }
                            if (hitNodeCount < 64 && seg < 64 && _hitNodeSeenScratch[seg] !== curStamp) {
                                _hitNodeSeenScratch[seg] = curStamp;
                                _hitNodeIdxScratch[hitNodeCount++] = seg;
                            }
                            const segNext = seg + 1;
                            if (hitNodeCount < 64 && segNext < totalNodes && segNext < 64 && _hitNodeSeenScratch[segNext] !== curStamp) {
                                _hitNodeSeenScratch[segNext] = curStamp;
                                _hitNodeIdxScratch[hitNodeCount++] = segNext;
                            }
                        }
                    }
                }
                const r = p1.radius || 14;
                if (p1.x + r >= tuskMinX && p1.x - r <= tuskMaxX && p1.y + r >= tuskMinY && p1.y - r <= tuskMaxY) {
                    const dSegSq = _distPointToSegSq(p1.x, p1.y, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY);
                    if (dSegSq <= r * r) {
                        if (cutIndex === -1) {
                            cutIndex = seg;
                            hitSegIndex = Math.min(seg, Math.max(0, totalNodes - 2));
                            hitSegUb = 0;
                            primaryHitX = p1.x;
                            primaryHitY = p1.y;
                        }
                        if (hitNodeCount < 64 && seg < 64 && _hitNodeSeenScratch[seg] !== curStamp) {
                            _hitNodeSeenScratch[seg] = curStamp;
                            _hitNodeIdxScratch[hitNodeCount++] = seg;
                        }
                    }
                }
            }

            // Flipper hit checks (zero allocation using _flipperPosScratch)
            let hitLeftFlipper = false;
            let hitRightFlipper = false;
            if (!victim.isMothership && typeof getWhaleFlipperWorldPos === 'function') {
                const flipR = (victim.baseWidth || 28) * 0.52;
                const flipRSq = flipR * flipR;
                if (typeof victim.isFlipperSevered === 'function' ? !victim.isFlipperSevered('left') : true) {
                    const lPos = getWhaleFlipperWorldPos(victim, 'left', _flipperPosScratch);
                    if (lPos && _distPointToSegSq(lPos.x, lPos.y, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY) <= flipRSq) {
                        hitLeftFlipper = true;
                        if (cutIndex === -1) {
                            cutIndex = Math.min(2, totalNodes - 1);
                            hitSegIndex = Math.min(cutIndex, Math.max(0, totalNodes - 2));
                            hitSegUb = 0;
                            primaryHitX = lPos.x;
                            primaryHitY = lPos.y;
                        }
                    }
                }
                if (typeof victim.isFlipperSevered === 'function' ? !victim.isFlipperSevered('right') : true) {
                    const rPos = getWhaleFlipperWorldPos(victim, 'right', _flipperPosScratch);
                    if (rPos && _distPointToSegSq(rPos.x, rPos.y, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY) <= flipRSq) {
                        hitRightFlipper = true;
                        if (cutIndex === -1) {
                            cutIndex = Math.min(2, totalNodes - 1);
                            hitSegIndex = Math.min(cutIndex, Math.max(0, totalNodes - 2));
                            hitSegUb = 0;
                            primaryHitX = rPos.x;
                            primaryHitY = rPos.y;
                        }
                    }
                }
            }

            if (cutIndex !== -1) {
                const _canSegChk = (typeof attacker.canHitTuskSegment === 'function');
                const _canSegRec = (typeof attacker.recordTuskSegmentHit === 'function');

                // Protection Status: Prevents all damage WITHOUT causing knockback (debounced!)
                if (victim.protectionTimer > 0) {
                    if (!_canSegChk || attacker.canHitTuskSegment(victim, -21)) {
                        if (_canSegRec) attacker.recordTuskSegmentHit(victim, -21, 0.25);
                        if (typeof sfx !== 'undefined' && sfx && typeof sfx.playProtectionDeflectAt === 'function') {
                            sfx.playProtectionDeflectAt(tusk.tipX, tusk.tipY);
                        }
                    }
                    break;
                }

                // Boss hit grace / spawn invulnerability shield
                const isVictimInvulnerable = victim.invulnTimer > 0 || (victim.isPlayer && (cheatInvincible || isSettingsOpen()));
                if (victim.hitGraceTimer > 0 || isVictimInvulnerable) {
                    if (!_canSegChk || attacker.canHitTuskSegment(victim, -23)) {
                        if (_canSegRec) attacker.recordTuskSegmentHit(victim, -23, 0.25);
                        if (typeof sfx !== 'undefined' && sfx && typeof sfx.playProtectionDeflectAt === 'function') {
                            sfx.playProtectionDeflectAt(tusk.tipX, tusk.tipY);
                        }
                    }
                    const recoilAngle = Math.atan2(attacker.y - victim.y, attacker.x - victim.x);
                    attacker.x += Math.cos(recoilAngle) * 16;
                    attacker.y += Math.sin(recoilAngle) * 16;
                    attacker.vx = Math.cos(recoilAngle) * advMothershipRecoil;
                    attacker.vy = Math.sin(recoilAngle) * advMothershipRecoil;
                    if (attacker.isDashing) {
                        attacker.isDashing = false;
                        attacker.postDashBubbleTimer = postDashBubbleDuration;
                        if (siltDisturbanceEnabled && siltTriggerDashEnd) {
                            spawnSiltBurst(attacker.x, attacker.y, Math.round(siltAmount * 0.8), null, Math.PI * 2, 0.9, true);
                        }
                    }
                    if (typeof attacker.addDazeHit === 'function') attacker.addDazeHit(20);
                    else if (typeof attacker.addDaze === 'function') attacker.addDaze(20 * 0.80);
                    particles.push(_spawnSpark(tusk.tipX, tusk.tipY, (Math.random() - 0.5) * 80, (Math.random() - 0.5) * 80, '#ffffff'));
                    break;
                }

                // Milestone 6: Raised Shield Blocking & 120 ms Parry against incoming Tusk Strikes
                // Note: Shield Bash is offensive only and does NOT protect against incoming blows.
                const _tuskVicShield = (victim && !victim.isDead && victim.isShieldRaised && !victim.isShieldBashing)
                    ? (victim.heldShield || null) : null;
                if (_tuskVicShield && !_tuskVicShield.isBroken && !_tuskVicShield.isDead && !_tuskVicShield.isBashing) {
                    const _tvAng = victim.angle || 0;
                    const _tvDx = tusk.tipX - victim.x;
                    const _tvDy = tusk.tipY - victim.y;
                    const _tvLen = Math.sqrt(_tvDx * _tvDx + _tvDy * _tvDy);
                    const _tvDot = _tvLen > 0.001 ? ((_tvDx / _tvLen) * Math.cos(_tvAng) + (_tvDy / _tvLen) * Math.sin(_tvAng)) : 1.0;
                    if (_tvDot > -0.15) {
                        if (!_canSegChk || attacker.canHitTuskSegment(victim, -24)) {
                            if (_canSegRec) attacker.recordTuskSegmentHit(victim, -24, 0.25);
                            const _tAtkSpd = Math.sqrt((attacker.vx || 0) * (attacker.vx || 0) + (attacker.vy || 0) * (attacker.vy || 0));
                            const _tBlowS = Math.max(0, Math.min(1, (_tAtkSpd - 90) / 560));
                            const _tBaseForce = 180 + _tAtkSpd * 0.65;
                            const _tNx = _tvLen > 0.001 ? (_tvDx / _tvLen) : Math.cos(_tvAng);
                            const _tNy = _tvLen > 0.001 ? (_tvDy / _tvLen) : Math.sin(_tvAng);
                            const _isTuskParry = (typeof _tuskVicShield.isParryActive === 'function')
                                ? _tuskVicShield.isParryActive()
                                : ((_tuskVicShield.parryTimer || 0) > 0);
                            if (_isTuskParry) {
                                _resolveShieldParry(victim, attacker, _tuskVicShield, _tBaseForce, _tNx, _tNy, tusk.tipX, tusk.tipY, null);
                // Milestone 6 & 7: Blocked tusk blows wear shield durability and deal ZERO daze to defender
                            } else {
                                const _tDurBase = _getShieldStaminaDamage('tusk', _tBlowS);
                                if (typeof _tuskVicShield.applyDurabilityDamage === 'function') {
                                    _tuskVicShield.applyDurabilityDamage(Math.max(4, _tDurBase * 0.45));
                                }
                                const _kbMult = (typeof SHIELD_CONFIG !== 'undefined' && SHIELD_CONFIG.blockKnockbackMult) ? SHIELD_CONFIG.blockKnockbackMult : 0.40;
                                if (!victim.isMothership) {
                                    victim.vx = (victim.vx || 0) - _tNx * _tBaseForce * _kbMult;
                                    victim.vy = (victim.vy || 0) - _tNy * _tBaseForce * _kbMult;
                                }
                                if (!attacker.isMothership) {
                                    attacker.vx = (attacker.vx || 0) + _tNx * _tBaseForce * 0.35;
                                    attacker.vy = (attacker.vy || 0) + _tNy * _tBaseForce * 0.35;
                                }
                                if (typeof GameEvents !== 'undefined') {
                                    GameEvents.emit('shield:blocked', { defender: victim, attacker, shield: _tuskVicShield, kind: 'tusk', staminaDamage: 0, x: tusk.tipX, y: tusk.tipY });
                                }
                            }
                            if (attacker.isDashing) {
                                attacker.isDashing = false;
                                attacker.postDashBubbleTimer = (typeof postDashBubbleDuration !== 'undefined' ? postDashBubbleDuration : 0.35);
                            }
                            if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
                                sfx.playClashAt(tusk.tipX, tusk.tipY);
                            }
                        }
                        break;
                    }
                }

                // Dodgeball Mode Rule: Tusks can no longer damage whales in dodgeball mode
                const isDodgeball = (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') ||
                    Boolean((attacker.isDodgeballAI || attacker.jerseyNumber) && (victim.isDodgeballAI || victim.jerseyNumber));
                if (isDodgeball) {
                    if (_canSegChk && !attacker.canHitTuskSegment(victim, -20)) {
                        break;
                    }
                    if (_canSegRec) attacker.recordTuskSegmentHit(victim, -20, 0.25);
                    const pushAngle = attacker.angle;
                    let pushMulti = 1.0;
                    if (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled) {
                        const densAtk = (typeof attacker.getDensity === 'function') ? attacker.getDensity() : 1.0;
                        const densVic = (typeof victim.getDensity === 'function') ? victim.getDensity() : 1.0;
                        const kbExp = Math.max(0.2, Math.min(2.0, (typeof densityKnockbackMulti !== 'undefined' ? densityKnockbackMulti : 1.0)));
                        pushMulti = Math.max(0.20, Math.min(3.5, Math.pow(densAtk / densVic, kbExp)));
                    }
                    const pushImpulse = (attacker.isDashing || attacker.isRmbDashing) ? 200 : 140;
                    const gBounce = (typeof globalBounce !== 'undefined' ? globalBounce : 1.0);
                    victim.vx += Math.cos(pushAngle) * pushImpulse * gBounce * pushMulti;
                    victim.vy += Math.sin(pushAngle) * pushImpulse * gBounce * pushMulti;
                    attacker.vx -= Math.cos(pushAngle) * (pushImpulse * 0.35) * gBounce;
                    attacker.vy -= Math.sin(pushAngle) * (pushImpulse * 0.35) * gBounce;
                    if (attacker.isDashing) {
                        attacker.isDashing = false;
                        attacker.postDashBubbleTimer = (typeof postDashBubbleDuration !== 'undefined' ? postDashBubbleDuration : 0.35);
                    }
                    if (typeof particles !== 'undefined' && typeof _spawnSpark === 'function') {
                        particles.push(_spawnSpark(tusk.tipX, tusk.tipY, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60, '#ffffff'));
                    }
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
                        sfx.playClashAt(tusk.tipX, tusk.tipY);
                    }
                    break;
                }

                const attackerIsDashing = Boolean(attacker.isDashing || attacker.isRmbDashing);
                const isCranialImpact = (cutIndex === 0) || (cutIndex === 1 && hitSegIndex === 0);
                if (isCranialImpact && !victim.isMothership && victim.nodes && victim.nodes.length > 0) {
                    const headNode = victim.nodes[0];
                    const vHeadAng = (headNode.angle !== undefined) ? headNode.angle : (victim.angle || 0);
                    const vhx = Math.cos(vHeadAng);
                    const vhy = Math.sin(vHeadAng);
                    const atkFx = Math.cos(attacker.angle);
                    const atkFy = Math.sin(attacker.angle);
                    // Front-facing cone: attacker tusk directed against the front face of victim's head
                    const headOnDot = -(atkFx * vhx + atkFy * vhy);
                    const fromHeadX = tusk.rootX - headNode.x;
                    const fromHeadY = tusk.rootY - headNode.y;
                    const fromHeadDist = Math.sqrt(fromHeadX * fromHeadX + fromHeadY * fromHeadY);
                    const rootFrontDot = fromHeadDist > 1.0 ? ((fromHeadX * vhx + fromHeadY * vhy) / fromHeadDist) : headOnDot;
                    if (headOnDot >= 0.7071 && rootFrontDot >= 0.45) {
                        // Straight frontal strikes to the front face of a whale's head do not slice or trigger headshots;
                        // apply no artificial knockback or dash momentum loss so normal soft-body whale collision governs contact.
                        break;
                    }
                }

                // Brief victim hurt cooldown: still physically collide solidly, just block back-to-back damage & SFX
                const atkTDx = tusk.tipX - tusk.rootX;
                const atkTDy = tusk.tipY - tusk.rootY;
                const atkTLen = Math.max(0.001, Math.sqrt(atkTDx * atkTDx + atkTDy * atkTDy));
                const atkDirX = atkTDx / atkTLen;
                const atkDirY = atkTDy / atkTLen;
                const hitNodeRef = victim.nodes[Math.min(cutIndex, totalNodes - 1)] || victim.nodes[0];

                if ((victim.tuskHurtCooldown || 0) > 0) {
                    _resolveSolidTuskBodyCollision(attacker, victim, hitNodeRef, primaryHitX, primaryHitY, atkDirX, atkDirY, Math.sqrt((attacker.vx || 0) * (attacker.vx || 0) + (attacker.vy || 0) * (attacker.vy || 0)));
                    break;
                }

                // Tusk headshots are disabled: head hits fall through to non-lethal tusk strike damage.
                const isHeadshot = false;

                // Compute strike angle & velocity metrics (no turning/length/power buff!)
                let segDirX = Math.cos(victim.angle || 0);
                let segDirY = Math.sin(victim.angle || 0);
                let strikeAngle = Math.PI * 0.5;
                if (totalNodes >= 2) {
                    const sA = victim.nodes[hitSegIndex];
                    const sB = victim.nodes[Math.min(totalNodes - 1, hitSegIndex + 1)];
                    segDirX = sB.x - sA.x;
                    segDirY = sB.y - sA.y;
                    const segAngle = Math.atan2(segDirY, segDirX);
                    const deltaTheta = Math.abs(normalizeAngle(attacker.angle - segAngle));
                    strikeAngle = Math.min(deltaTheta, Math.PI - deltaTheta);
                }

                const attackerSpeed = Math.sqrt((attacker.vx) * (attacker.vx) + (attacker.vy) * (attacker.vy));
                const relHitSpeed = Math.sqrt(((attacker.vx || 0) - (victim.vx || 0)) * ((attacker.vx || 0) - (victim.vx || 0)) + ((attacker.vy || 0) - (victim.vy || 0)) * ((attacker.vy || 0) - (victim.vy || 0)));
                const tipLinearSpeed = (typeof attacker.tipSpeed === 'number' && Number.isFinite(attacker.tipSpeed)) ? attacker.tipSpeed : attackerSpeed;
                const toHitX = primaryHitX - (attacker.x || 0);
                const toHitY = primaryHitY - (attacker.y || 0);
                const toHitLen = Math.max(0.001, Math.sqrt(toHitX * toHitX + toHitY * toHitY));
                const atkTowardHit = ((attacker.vx || 0) * toHitX + (attacker.vy || 0) * toHitY) / toHitLen;
                const atkActive = Boolean(attacker.isDashing || attacker.isRmbDashing || Math.abs(attacker.angularVelocity || 0) >= 1.2 || atkTowardHit > 15);
                const totalStrikeSpeed = atkActive ? Math.max(relHitSpeed, attackerSpeed, tipLinearSpeed) : Math.max(attackerSpeed, tipLinearSpeed);
                const hasMomentum = attacker.isDashing || attackerSpeed > sliceSpeedThresholdSetting * globalBaseSpeed;

                const _profB = (typeof Narwhal !== 'undefined' && Narwhal.TUSK_WEAPON_PROFILE) ? Narwhal.TUSK_WEAPON_PROFILE : null;
                const gSpeedB = (typeof globalBaseSpeed !== 'undefined' && globalBaseSpeed > 0) ? globalBaseSpeed : 1.0;
                const highVelThresh = (_profB ? _profB.highVelocityCounterSpeed : 380) * gSpeedB;
                const counterBufSec = _profB ? _profB.counterHitBufferSec : 0.08;
                const isHighVelocityHit = Boolean((attacker.isDashing && totalStrikeSpeed >= highVelThresh * 0.85) || totalStrikeSpeed >= highVelThresh);

                // Unified 80 ms tusk-contact & counter-hit buffer:
                // When a whale touches OR validly hits another whale with its tusk, the touched/hit whale
                // cannot hurt the touching/attacking whale for 80 ms unless it lands a high-velocity hit.
                if (!isHighVelocityHit && typeof attacker.isCounterHitLockedBy === 'function' && attacker.isCounterHitLockedBy(victim)) {
                    _resolveSolidTuskBodyCollision(attacker, victim, hitNodeRef, primaryHitX, primaryHitY, atkDirX, atkDirY, totalStrikeSpeed);
                    break;
                }
                if (typeof victim.recordCounterHitLock === 'function') {
                    victim.recordCounterHitLock(attacker, counterBufSec);
                }

                // Classify contact into 'stab' (impale/penetrate), 'slash', 'clash' (even minor), or null (passive touch)
                let strikeType = (typeof attacker.classifyTuskStrike === 'function')
                    ? attacker.classifyTuskStrike(atkDirX, atkDirY, segDirX, segDirY, totalStrikeSpeed, tipLinearSpeed, hasMomentum, strikeAngle, minAngleRad)
                    : (hasMomentum ? 'slash' : (totalStrikeSpeed >= 75 * gSpeedB ? 'clash' : null));
                // Milestone 7: Armor blocks direct tusk impalement (downgrades 'stab' to armored hit)
                if (strikeType === 'stab' && _getSegmentArmorHp(victim, hitSegIndex) > 0) {
                    strikeType = 'clash';
                }

                // Passive touching a whale body with a tusk deals NO damage — only solid physical tusk-to-body collision!
                if (strikeType === null) {
                    _resolveSolidTuskBodyCollision(attacker, victim, hitNodeRef, primaryHitX, primaryHitY, atkDirX, atkDirY, totalStrikeSpeed);
                    if (!_canSegChk || attacker.canHitTuskSegment(victim, -22)) {
                        if (_canSegRec) attacker.recordTuskSegmentHit(victim, -22, 0.25);
                        if (totalStrikeSpeed > 25) {
                            particles.push(_spawnSpark(primaryHitX, primaryHitY, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60, '#ffffff'));
                        }
                    }
                    break;
                }

                const hitNode = isHeadshot ? victim.nodes[0] : hitNodeRef;
                const isRoboVictim = !!(victim.isRobo || victim.isMothership);

                // Zombie Infection Transmission: Suppresses die(), clamps HP to 1, triggers staged mutation
                // Dashing / attacking zombies always infect targets; zombies never sever infectable whale segments
                const isInfectableTarget = !victim.isZombie && !victim.isRobo && !victim.isMothership && !victim.isMineral && !victim.isTransforming;
                const zombieCanInfect = Boolean(attacker.isDashing || attacker.isRmbDashing || attacker.dashSettleTimer > 0 || attacker.postDashBubbleTimer > 0 || hasMomentum);
                if (attacker.isZombie && isInfectableTarget) {
                    if (zombieCanInfect) {
                        victim.health = 1;
                        victim.isTransforming = true;
                        victim.transformTimer = 2.4;
                        victim.transformDuration = 2.4;
                        victim.transformOriginalColor = victim.color;
                        victim.assignZombieProfile();
                        victim.isDashing = false;
                        victim.vx = 0;
                        victim.vy = 0;
                        if (siltDisturbanceEnabled && siltTriggerDashEnd) {
                            spawnSiltBurst(victim.x, victim.y, Math.round(siltAmount * 0.8), null, Math.PI * 2, 0.9, true);
                        }
                        spawnSporeBurst(hitNode.x, hitNode.y, 25);
                        attacker.addKill();
                    } else if (!_canSegChk || attacker.canHitTuskSegment(victim, -22)) {
                        if (_canSegRec) attacker.recordTuskSegmentHit(victim, -22, 0.25);
                        // Deflect/bump if not having attack momentum, preventing any segment severing
                        const pushAngle = attacker.angle;
                        victim.vx += Math.cos(pushAngle) * 160 * globalBounce;
                        victim.vy += Math.sin(pushAngle) * 160 * globalBounce;
                        particles.push(_spawnSpark(tusk.tipX, tusk.tipY, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60, '#ffffff'));
                    }
                    break;
                }

                // Mothership multi-HP boss hit path preserved
                if (victim.isMothership && victim.health > 1) {
                    victim.health--;
                    victim.hitGraceTimer = advMothershipGrace;
                    if (typeof victim.onDamaged === 'function') {
                        victim.onDamaged();
                    } else if (typeof victim.emitStateSound === 'function') {
                        victim.emitStateSound('damaged');
                    }
                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('whale:damaged', { attacker, victim });
                    }

                    const recoilAngle = Math.atan2(attacker.y - victim.y, attacker.x - victim.x);
                    attacker.x += Math.cos(recoilAngle) * 20;
                    attacker.y += Math.sin(recoilAngle) * 20;
                    attacker.vx = Math.cos(recoilAngle) * advMothershipRecoil;
                    attacker.vy = Math.sin(recoilAngle) * advMothershipRecoil;
                    if (attacker.isDashing) {
                        attacker.isDashing = false;
                        attacker.postDashBubbleTimer = postDashBubbleDuration;
                        if (siltDisturbanceEnabled && siltTriggerDashEnd) {
                            spawnSiltBurst(attacker.x, attacker.y, Math.round(siltAmount * 0.8), null, Math.PI * 2, 0.9, true);
                        }
                    }
                    if (typeof attacker.addDazeHit === 'function') attacker.addDazeHit(25);
                    else if (typeof attacker.addDaze === 'function') attacker.addDaze(25 * 0.80);
                    break;
                }

                // Route non-lethal strike damage ('stab' | 'slash' | 'clash') BEFORE firing SFX/VFX/blood/shake
                // so debounced overlapping frames never spam infinite collisions, sparks, blood, or audio!
                let strikeRes = null;
                if (typeof attacker.applyTuskStrikeDamage === 'function') {
                    strikeRes = attacker.applyTuskStrikeDamage(
                        victim,
                        strikeType,
                        _hitNodeIdxScratch,
                        hitNodeCount,
                        hitSegIndex,
                        hitLeftFlipper,
                        hitRightFlipper,
                        totalStrikeSpeed,
                        null
                    );

                    // Debounced: all contacted segments are currently on cooldown -> still collide solidly (no FX/SFX spam)
                    if (strikeRes.hitCount === 0 && !strikeRes.leftFlipperHit && !strikeRes.rightFlipperHit) {
                        _resolveSolidTuskBodyCollision(attacker, victim, hitNode, primaryHitX, primaryHitY, atkDirX, atkDirY, totalStrikeSpeed);
                        break;
                    }
                } else if (victim.health > 1) {
                    victim.health--;
                    victim.hitGraceTimer = advMothershipGrace;
                    break;
                }

                if (typeof sfx !== 'undefined' && sfx) {
                    if (isRoboVictim) {
                        if (typeof sfx.playMetalRipAt === 'function') sfx.playMetalRipAt(hitNode.x, hitNode.y);
                        else if (typeof sfx.playSliceAt === 'function') sfx.playSliceAt(hitNode.x, hitNode.y);
                    } else if (strikeType !== 'clash') {
                        if (typeof sfx.playMeatySliceAt === 'function') sfx.playMeatySliceAt(hitNode.x, hitNode.y);
                        else if (typeof sfx.playSliceAt === 'function') sfx.playSliceAt(hitNode.x, hitNode.y);
                    } else if (typeof sfx.playClashAt === 'function') {
                        sfx.playClashAt(primaryHitX, primaryHitY);
                    }
                }

                if (isRoboVictim) {
                    for (let k = 0; k < 15; k++) {
                        const spd = 70 + Math.random() * 190;
                        const ang = Math.random() * Math.PI * 2;
                        const col = Math.random() < 0.7 ? '#facc15' : '#38bdf8';
                        particles.push(_spawnSpark(hitNode.x, hitNode.y, Math.cos(ang) * spd, Math.sin(ang) * spd, col));
                    }
                    if (electricEffectEnabled && !victim.isDead) {
                        if (typeof sfx !== 'undefined' && sfx && typeof sfx.playElectricZapAt === 'function') {
                            sfx.playElectricZapAt(hitNode.x, hitNode.y);
                        }
                        for (let z = 0; z < electricAmountSetting; z++) {
                            const zap = (typeof getPooledElectricZap === 'function')
                                ? getPooledElectricZap(hitNode.x, hitNode.y, (Math.random() - 0.5) * 90, (Math.random() - 0.5) * 90)
                                : new ElectricZap(hitNode.x, hitNode.y, (Math.random() - 0.5) * 90, (Math.random() - 0.5) * 90);
                            electricSparks.push(zap);
                        }
                    }
                }

                if (bloodyEffectEnabled && !isHeadshot && strikeType !== 'clash') {
                    const bloodCount = victim.isMothership ? Math.floor(bloodAmountSetting * 0.5) : bloodAmountSetting;
                    const dropColor = (victim.isRobo || victim.isMothership) ? '#171717' : victim.color;
                    for (let k = 0; k < bloodCount; k++) {
                        const spd = 40 + Math.random() * 160;
                        const ang = Math.random() * Math.PI * 2;
                        bloodDroplets.push(_spawnBlood(
                            hitNode.x,
                            hitNode.y,
                            Math.cos(ang) * spd + attacker.vx * 0.2,
                            Math.sin(ang) * spd + attacker.vy * 0.2,
                            dropColor
                        ));
                    }
                }

                // Remastered WebGL & GPU Particles Hook on Hit (fires once per debounced strike)
                if (typeof rendererPixi !== 'undefined' && rendererPixi && strikeType !== 'clash') {
                    if (rendererPixi.viewportManager) rendererPixi.viewportManager.triggerShake(1.5);
                    if (rendererPixi.overlayManager) rendererPixi.overlayManager.triggerShockwave(hitNode.x, hitNode.y, 32, 160, 560, 420);
                    if (rendererPixi.particlesManager) {
                        if (isRoboVictim) rendererPixi.particlesManager.emitSparks(hitNode.x, hitNode.y, 22);
                        else if (bloodyEffectEnabled) rendererPixi.particlesManager.emitBlood(hitNode.x, hitNode.y, 25, victim.color);
                    }
                }

                // Organic Tusk Decal Transmission: impaling or slicing another whale stains the organic tusk
                if (strikeType !== 'clash' && typeof attacker.applyTuskStain === 'function') {
                    attacker.applyTuskStain(victim.color || '#ef4444');
                }

                if (strikeRes) {
                    const willSever = (strikeRes.earliestDepletedIdx !== -1);
                    const atkKbMult = willSever ? 0.5 : 1.0;
                    const sliceCol = (hitNode && hitNode.color) ? hitNode.color : (victim.color || '#ef4444');
                    if (strikeType === 'stab') {
                        // Direct impalement sticks tusk inside victim body while applying normal entity-to-entity
                        // knockback so the victim is driven back and the stabber doesn't just bounce off.
                        const hasDensS = (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled);
                        const densAtkS = (hasDensS && typeof attacker.getDensity === 'function') ? attacker.getDensity() : 1.0;
                        const densVicS = (hasDensS && typeof victim.getDensity === 'function') ? victim.getDensity() : 1.0;
                        const totDensS = Math.max(0.001, densAtkS + densVicS);
                        const shareVic = Math.max(0.35, Math.min(2.2, (densAtkS / totDensS) * 2.0));
                        const shareAtk = Math.max(0.10, Math.min(0.85, (densVicS / totDensS) * 0.65));
                        const gBounceS = (typeof globalBounce !== 'undefined' ? globalBounce : 1.0);
                        const relVxS = (attacker.vx || 0) - (victim.vx || 0);
                        const relVyS = (attacker.vy || 0) - (victim.vy || 0);
                        const closingAlongTusk = relVxS * atkDirX + relVyS * atkDirY;
                        const impactMag = Math.max(180, Math.min(620, Math.max(totalStrikeSpeed * 0.65, closingAlongTusk * 0.85)));
                        const kbX = atkDirX * impactMag * gBounceS;
                        const kbY = atkDirY * impactMag * gBounceS;

                        // Normal entity-to-entity knockback + rotational torque on the stabbed victim
                        victim.vx = (victim.vx || 0) + kbX * shareVic;
                        victim.vy = (victim.vy || 0) + kbY * shareVic;
                        if (typeof victim.applyCollisionTorque === 'function') {
                            victim.applyCollisionTorque(primaryHitX, primaryHitY, kbX * shareVic, kbY * shareVic, 2.2);
                        }
                        victim.bumpMemoryTimer = 1.5;
                        victim.lastBumpedEntity = attacker;
                        attacker.bumpMemoryTimer = 1.5;
                        attacker.lastBumpedEntity = victim;

                        const stickDur = (typeof Narwhal !== 'undefined' && Narwhal.TUSK_IMPALE_STICK_DURATION) ? Narwhal.TUSK_IMPALE_STICK_DURATION : 0.16;
                        if (typeof attacker.startTuskImpalement === 'function') {
                            attacker.startTuskImpalement(victim, hitSegIndex, hitSegUb, primaryHitX, primaryHitY, stickDur);
                        }
                        attacker.isDashing = false;
                        attacker.postDashBubbleTimer = (typeof postDashBubbleDuration !== 'undefined' ? postDashBubbleDuration : 0.35);
                        const baseAtkKeep = Math.max(0.35, 0.72 - shareAtk * 0.20);
                        const atkKeep = 1.0 - (1.0 - baseAtkKeep) * atkKbMult;
                        attacker.vx *= atkKeep;
                        attacker.vy *= atkKeep;
                        const fnStabFX = (typeof globalThis !== 'undefined' && typeof globalThis.spawnTuskClashStrikeFX === 'function')
                            ? globalThis.spawnTuskClashStrikeFX
                            : (typeof window !== 'undefined' && typeof window.spawnTuskClashStrikeFX === 'function'
                                ? window.spawnTuskClashStrikeFX
                                : (typeof spawnTuskClashStrikeFX === 'function' ? spawnTuskClashStrikeFX : null));
                        if (fnStabFX) {
                            const segAng = Math.atan2(segDirY, segDirX);
                            fnStabFX(primaryHitX, primaryHitY, segAng, totalStrikeSpeed, { fxType: 'bash', variant: 0, powerScale: 0.90 });
                        }
                        const fnSplatterStab = (typeof globalThis !== 'undefined' && typeof globalThis.spawnBodyMatterSplatterFX === 'function')
                            ? globalThis.spawnBodyMatterSplatterFX
                            : (typeof window !== 'undefined' && typeof window.spawnBodyMatterSplatterFX === 'function'
                                ? window.spawnBodyMatterSplatterFX
                                : (typeof spawnBodyMatterSplatterFX === 'function' ? spawnBodyMatterSplatterFX : null));
                        if (fnSplatterStab) {
                            fnSplatterStab(primaryHitX, primaryHitY, attacker.angle, sliceCol, attacker.vx, attacker.vy, totalStrikeSpeed, { isMechanical: isRoboVictim });
                        }
                    } else if (strikeType === 'slash') {
                        // Non-impaling slash still collides solidly with the whale body (no penetration); half attacker knockback when severing
                        _resolveSolidTuskBodyCollision(attacker, victim, hitNode, primaryHitX, primaryHitY, atkDirX, atkDirY, totalStrikeSpeed, atkKbMult);
                        const retentionFactor = Math.max(0.10, 1.0 - advSliceMomentumPenalty * atkKbMult);
                        attacker.vx *= retentionFactor;
                        attacker.vy *= retentionFactor;
                        const fnSegCutSlash = (typeof globalThis !== 'undefined' && typeof globalThis.spawnSegmentCutCombatFX === 'function')
                            ? globalThis.spawnSegmentCutCombatFX
                            : (typeof window !== 'undefined' && typeof window.spawnSegmentCutCombatFX === 'function'
                                ? window.spawnSegmentCutCombatFX
                                : (typeof spawnSegmentCutCombatFX === 'function' ? spawnSegmentCutCombatFX : null));
                        if (fnSegCutSlash) {
                            const cutThresh = Math.max(1, sliceSpeedThresholdSetting * globalBaseSpeed);
                            const fallbackAng = Math.atan2(hitNode.y - attacker.y, hitNode.x - attacker.x) + Math.PI * 0.5;
                            fnSegCutSlash(primaryHitX, primaryHitY, attacker.angle, segDirX, segDirY, 1.0, 1.0, totalStrikeSpeed, sliceCol, cutThresh, fallbackAng);
                        }
                    } else {
                        // 'clash' contact (including steep thrusts below impale threshold): solid collision, no penetration; half attacker knockback when severing
                        _resolveSolidTuskBodyCollision(attacker, victim, hitNode, primaryHitX, primaryHitY, atkDirX, atkDirY, totalStrikeSpeed, atkKbMult);
                        for (let s = 0; s < 3; s++) {
                            particles.push(_spawnSpark(primaryHitX, primaryHitY, (Math.random() - 0.5) * 95, (Math.random() - 0.5) * 95, '#fef08a'));
                        }
                        if (typeof victim.applyCollisionTorque === 'function') {
                            victim.applyCollisionTorque(primaryHitX, primaryHitY, atkDirX * 110, atkDirY * 110, 2.0);
                        }
                    }

                    if (typeof victim.onDamaged === 'function' && strikeRes.earliestDepletedIdx === -1) {
                        victim.onDamaged();
                    }
                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('whale:tusk_hit', {
                            attacker,
                            victim,
                            strikeType: strikeRes.strikeType,
                            damageDealt: strikeRes.damageDealt,
                            hitCount: strikeRes.hitCount
                        });
                    }

                    // Non-lethal hit: if no segment HP reached 0, stop here without severing or killing!
                    if (strikeRes.earliestDepletedIdx === -1) {
                        break;
                    }
                    // A struck segment reached 0 HP -> proceed to sever/death split at that segment
                    cutIndex = Math.max(0, strikeRes.earliestDepletedIdx);
                    if (typeof attacker.clearTuskImpalement === 'function') {
                        attacker.clearTuskImpalement();
                    }
                }

                // Physics-driven body matter splatter FX inheriting the exact color of the sliced segment
                const fnSplatterFX = (typeof globalThis !== 'undefined' && typeof globalThis.spawnBodyMatterSplatterFX === 'function')
                    ? globalThis.spawnBodyMatterSplatterFX
                    : (typeof window !== 'undefined' && typeof window.spawnBodyMatterSplatterFX === 'function'
                        ? window.spawnBodyMatterSplatterFX
                        : (typeof spawnBodyMatterSplatterFX === 'function' ? spawnBodyMatterSplatterFX : null));
                const sliceCol = (hitNode && hitNode.color) ? hitNode.color : (victim.color || '#ef4444');
                if (fnSplatterFX) {
                    fnSplatterFX(hitNode.x, hitNode.y, attacker.angle, sliceCol, attacker.vx, attacker.vy, attackerSpeed, { isMechanical: isRoboVictim });
                }
                const fnSegCutFX = (typeof globalThis !== 'undefined' && typeof globalThis.spawnSegmentCutCombatFX === 'function')
                    ? globalThis.spawnSegmentCutCombatFX
                    : (typeof window !== 'undefined' && typeof window.spawnSegmentCutCombatFX === 'function'
                        ? window.spawnSegmentCutCombatFX
                        : (typeof spawnSegmentCutCombatFX === 'function' ? spawnSegmentCutCombatFX : null));
                if (fnSegCutFX) {
                    let segDirX = Math.cos(victim.angle || 0);
                    let segDirY = Math.sin(victim.angle || 0);
                    if (totalNodes >= 2) {
                        const sIdxA = Math.min(hitSegIndex, totalNodes - 2);
                        const sA = victim.nodes[sIdxA];
                        const sB = victim.nodes[sIdxA + 1];
                        if (sA && sB) {
                            segDirX = sB.x - sA.x;
                            segDirY = sB.y - sA.y;
                        }
                    }
                    const rotAtk = 1.0 + Math.min(2.5, Math.abs(attacker.angularVelocity || 0) * ((attacker.tuskLength || 52) / 52.0) * 0.35);
                    const rotVic = 1.0 + Math.min(2.5, Math.abs(victim.angularVelocity || 0) * 0.25);
                    const cutThresh = Math.max(1, sliceSpeedThresholdSetting * globalBaseSpeed);
                    const fallbackAng = Math.atan2(hitNode.y - attacker.y, hitNode.x - attacker.x) + Math.PI * 0.5;
                    fnSegCutFX(hitNode.x, hitNode.y, attacker.angle, segDirX, segDirY, rotAtk, rotVic, attackerSpeed, sliceCol, cutThresh, fallbackAng);
                }
                if (typeof victim.applyCollisionTorque === 'function') {
                    const sFx = Math.cos(attacker.angle) * Math.max(180, attackerSpeed * 0.5);
                    const sFy = Math.sin(attacker.angle) * Math.max(180, attackerSpeed * 0.5);
                    victim.applyCollisionTorque(hitNode.x, hitNode.y, sFx, sFy, 3.0);
                }

                const splitIdx = Math.max(2, Math.min(totalNodes - 1, cutIndex));
                const severedCount = totalNodes - cutIndex;
                const percentCut = severedCount / Math.max(1, totalNodes);
                const frontNodes = victim.nodes.slice(0, splitIdx);
                const backNodes = victim.nodes.slice(splitIdx);

                const originalMaxSegments = Math.max(1, Math.floor(victim.maxTargetSegments));
                const remainingBodyRatio = frontNodes.length / originalMaxSegments;
                const isFatalByIntegrity = remainingBodyRatio < advIntegrityDeathThreshold;

                const hadTailBeforeCut = (victim.isHealing === 0 && !victim.hasPermanentStump);

                // Projectile damage check: If the cut hits already-damaged segments, they sever at NO penalty!
                const hasDamagedSegs = (victim.damagedCutIndex !== null && victim.damagedCutIndex !== undefined && victim.damagedCutIndex < totalNodes);
                const isCuttingAlreadyDamaged = hasDamagedSegs && (cutIndex >= victim.damagedCutIndex);

                let isFatalCut = (cutIndex <= 2 || percentCut > advFatalCutPercent || isFatalByIntegrity || victim.isMothership || frontNodes.length < 3);
                if (isCuttingAlreadyDamaged) {
                    // Severing already damaged segments incurs NO penalty and NO fatal death to the injured whale
                    isFatalCut = false;
                }

                if (isFatalCut) {
                    const activeCapFatal = (typeof fpsCap !== 'undefined' && Number.isFinite(fpsCap)) ? fpsCap : 120;
                    const effectiveFpsFatal = activeCapFatal > 0 ? activeCapFatal : 120;
                    const fatalHitstop = 2 + Math.max(0, Math.floor((effectiveFpsFatal - 60) / 20));
                    attacker.addKill();
                    victim.die();
                    victim.hitstopFrames = fatalHitstop;

                    const headHasFins = cutIndex > 2;
                    const tailHasFins = cutIndex <= 2;
                    const headFinNodeIdx = 2;
                    const tailFinNodeIdx = Math.max(0, 2 - cutIndex);

                    const headPart = new SeveredPart(
                        frontNodes,
                        victim.color,
                        {
                            x: victim.vx + Math.cos(attacker.angle) * 50,
                            y: victim.vy + Math.sin(attacker.angle) * 50
                        },
                        (Math.random() - 0.5) * 4.5,
                        true,
                        false,
                        victim.tuskLength,
                        victim.baseWidth,
                        victim.isRobo,
                        victim.isMothership,
                        victim.aiRole,
                        victim.segmentDist,
                        victim.isPlayer,
                        null,
                        cloneVisualVariantForPart(victim, true),
                        headHasFins,
                        false,
                        headFinNodeIdx
                    );
                    headPart.ownerWhale = victim;
                    headPart.wasInjured = Boolean(headPart.wasInjured || (typeof victim.isInjured === 'function' ? victim.isInjured() : false));
                    headPart.ownerName = victim.name;
                    headPart.ownerTagText = (typeof victim.getTagText === 'function') ? victim.getTagText() : (victim.name || '');
                    headPart.chargeMeter = victim.chargeMeter;
                    headPart.maxCharges = victim.maxCharges;
                    headPart.team = victim.team;
                    headPart.isRobo = victim.isRobo;
                    headPart.isPlayer = victim.isPlayer;
                    headPart.xpOrbCount = (typeof calculateSeveredPartXpOrbs === 'function')
                        ? calculateSeveredPartXpOrbs(victim, frontNodes.length, totalNodes)
                        : 0;
                    headPart.hitstopFrames = fatalHitstop;
                    ragdollPieces.push(headPart);

                    if (victim.isPlayer) {
                        playerHeadRagdoll = headPart;
                    }

                    if (backNodes.length >= 1) {
                        const tailPart = new SeveredPart(
                            backNodes,
                            victim.color,
                            {
                                x: victim.vx - Math.cos(attacker.angle) * 40,
                                y: victim.vy - Math.sin(attacker.angle) * 40
                            },
                            (Math.random() - 0.5) * 4.5,
                            false,
                            hadTailBeforeCut,
                            victim.tuskLength,
                            victim.baseWidth,
                            victim.isRobo,
                            victim.isMothership,
                            victim.aiRole,
                            victim.segmentDist,
                            victim.isPlayer,
                            null,
                            cloneVisualVariantForPart(victim, false, splitIdx),
                            tailHasFins,
                            false,
                            tailFinNodeIdx
                        );
                        tailPart.xpOrbCount = (typeof calculateSeveredPartXpOrbs === 'function')
                            ? calculateSeveredPartXpOrbs(victim, backNodes.length, totalNodes)
                            : 0;
                        if (!hadTailBeforeCut && victim.stumpGibProfile) {
                            tailPart.backGibProfile = victim.stumpGibProfile;
                        }
                        tailPart.hitstopFrames = fatalHitstop;
                        ragdollPieces.push(tailPart);
                    }
                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('whale:killed', { attacker, victim, isHeadshot: false });
                    }
                } else {
                    victim.nodes = frontNodes;
                    victim.isHealing = 1;
                    if (isCuttingAlreadyDamaged || (victim.damagedCutIndex !== null && victim.damagedCutIndex >= frontNodes.length)) {
                        victim.damagedCutIndex = null;
                    }
                    if (typeof victim.triggerReflexBlink === 'function') victim.triggerReflexBlink(0.3);
                    victim.bleedTimer = bloodDurationSetting;
                    victim.recalculateNodeRadii();
                    victim.protectionTimer = advProtectionDuration;
                    // FPS-scaled hitstop: 2 frames at 60 FPS, +1 frame per 20 FPS above 60 (uncapped 0 falls back to 120 FPS)
                    const activeCap = (typeof fpsCap !== 'undefined' && Number.isFinite(fpsCap)) ? fpsCap : 120;
                    const effectiveFps = activeCap > 0 ? activeCap : 120;
                    victim.hitstopFrames = 2 + Math.max(0, Math.floor((effectiveFps - 60) / 20));
                    if (victim.isZombie) {
                        victim.hasPermanentStump = false;
                    }

                    if (typeof victim.onDamaged === 'function') {
                        victim.onDamaged();
                    } else if (typeof victim.emitStateSound === 'function') {
                        victim.emitStateSound('damaged');
                    }

                    if (backNodes.length >= 1) {
                        const severedTail = new SeveredPart(
                            backNodes,
                            victim.color,
                            {
                                x: victim.vx + Math.cos(attacker.angle) * 75,
                                y: victim.vy + Math.sin(attacker.angle) * 75
                            },
                            (Math.random() - 0.5) * 5.0,
                            false,
                            hadTailBeforeCut,
                            victim.tuskLength,
                            victim.baseWidth,
                            victim.isRobo,
                            false,
                            victim.aiRole,
                            victim.segmentDist,
                            victim.isPlayer,
                            null,
                            cloneVisualVariantForPart(victim, false, splitIdx),
                            false
                        );
                        severedTail.xpOrbCount = (typeof calculateSeveredPartXpOrbs === 'function')
                            ? calculateSeveredPartXpOrbs(victim, backNodes.length, totalNodes)
                            : 0;
                        if (!hadTailBeforeCut && victim.stumpGibProfile) {
                            severedTail.backGibProfile = victim.stumpGibProfile;
                        }
                        victim.stumpGibProfile = null;
                        const cutFraction = backNodes.length / totalNodes;
                        victim.totalXpConsumed = Math.max(0, Math.round((victim.totalXpConsumed || 0) * (1.0 - cutFraction)));
                        ragdollPieces.push(severedTail);
                    }
                    attacker.addKill();
                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('whale:sliced', { attacker, victim, percentCut, cutIndex });
                    }
                }

                break;
            }
        }
    }
}

const _shieldLineScratchA = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 0, dirY: 1, normalX: 1, normalY: 0, length: 0, radius: 0, thickness: 12 };
const _shieldLineScratchB = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 0, dirY: 1, normalX: 1, normalY: 0, length: 0, radius: 0, thickness: 12 };
const _shieldFlipperPosScratch = { x: 0, y: 0, sockX: 0, sockY: 0, angle: 0 };

/**
 * Returns the victim's active raised shield ONLY if raised AND not currently shield-bashing.
 * Shield Bash is strictly offensive and provides zero defensive protection.
 */
function _getActiveBlockingShield(victim) {
    if (!victim || victim.isDead || !victim.isShieldRaised || victim.isShieldBashing) return null;
    const shield = victim.heldShield || (
        typeof victim.getEquippedShieldSlot === 'function'
        && victim.getEquippedShieldSlot()
        && typeof victim.getFlipperItem === 'function'
            ? victim.getFlipperItem(victim.getEquippedShieldSlot())
            : null
    );
    if (!shield || shield.isBroken || shield.isDead || shield.isBashing) return null;
    return shield;
}

/**
 * Computes stamina damage dealt to a blocking shield scaled by strike strength:
 * Maces (most) > Axes (moderate) > Swords/Tusks (least).
 */
function _getShieldStaminaDamage(weaponOrKind, blowStrength) {
    const s = Math.max(0, Math.min(1, Number(blowStrength) || 0));
    const cfg = (typeof SHIELD_CONFIG !== 'undefined' && SHIELD_CONFIG) ? SHIELD_CONFIG : null;
    let key = 'sword';
    if (typeof weaponOrKind === 'string') {
        key = weaponOrKind;
    } else if (weaponOrKind) {
        if (weaponOrKind.isFlail) key = 'mace';
        else if (weaponOrKind.isAxe) key = 'axe';
        else if (weaponOrKind.isSword) key = 'sword';
        else if (weaponOrKind.isThrownWeapon) key = 'projectile';
    }
    const minMap = (cfg && cfg.staminaDmgMin) ? cfg.staminaDmgMin : { sword: 8, tusk: 8, axe: 18, mace: 34, projectile: 12 };
    const maxMap = (cfg && cfg.staminaDmgMax) ? cfg.staminaDmgMax : { sword: 20, tusk: 20, axe: 38, mace: 68, projectile: 28 };
    const dMin = (minMap[key] !== undefined) ? minMap[key] : 8;
    const dMax = (maxMap[key] !== undefined) ? maxMap[key] : 20;
    return dMin + (dMax - dMin) * s;
}

/**
 * Resolves a successful 120 ms Shield Parry:
 * - Zero stamina damage to defender (and zero HP/daze/disarm).
 * - 80% of all incoming force is reflected back to the attacker.
 * - Triggers the 1.0 s yellow flashing glow on the shield.
 */
function _resolveShieldParry(defender, attacker, shield, incomingForce, reflectDirX, reflectDirY, hitX, hitY, weaponOpt) {
    const cfg = (typeof SHIELD_CONFIG !== 'undefined' && SHIELD_CONFIG) ? SHIELD_CONFIG : null;
    const glowDur = (cfg && cfg.parryGlowDurationSec > 0) ? cfg.parryGlowDurationSec : 1.0;
    const reflectRatio = (cfg && cfg.parryReflectRatio > 0) ? cfg.parryReflectRatio : 0.80;
    const reflectedForce = Math.max(0, Number(incomingForce) || 0) * reflectRatio;

    if (shield) {
        if (typeof shield.triggerParryGlow === 'function') shield.triggerParryGlow(glowDur);
        else {
            shield.parryGlowDuration = glowDur;
            shield.parryGlowTimer = Math.max(shield.parryGlowTimer || 0, glowDur);
        }
    }

    if (attacker && !attacker.isDead) {
        const isDynBlade = Boolean(weaponOpt && (weaponOpt.isSword || weaponOpt.isAxe));
        if (weaponOpt && weaponOpt.isFlail) {
            _applyFlailHeadRecoil(weaponOpt, reflectDirX * reflectedForce, reflectDirY * reflectedForce);
            if (!attacker.isMothership) {
                attacker.vx = (attacker.vx || 0) + reflectDirX * reflectedForce * 0.25;
                attacker.vy = (attacker.vy || 0) + reflectDirY * reflectedForce * 0.25;
            }
        } else if (isDynBlade) {
            const wMass = Math.max(0.35, weaponOpt.effectiveMass || weaponOpt.baseMass || 1.0);
            _applyBladeDynamicRecoil(weaponOpt, hitX, hitY, reflectDirX * reflectedForce * wMass, reflectDirY * reflectedForce * wMass, 1.0);
        } else if (!attacker.isMothership) {
            attacker.vx = (attacker.vx || 0) + reflectDirX * reflectedForce;
            attacker.vy = (attacker.vy || 0) + reflectDirY * reflectedForce;
        }
        if (!isDynBlade && typeof attacker.applyCollisionTorque === 'function') {
            attacker.applyCollisionTorque(hitX, hitY, reflectDirX * reflectedForce, reflectDirY * reflectedForce, 1.5);
        }
        if (weaponOpt && weaponOpt.attachedFlipper && !weaponOpt.isFlail && typeof attacker.applyFlipperCollisionTorque === 'function') {
            attacker.applyFlipperCollisionTorque(weaponOpt.attachedFlipper, hitX, hitY, reflectDirX * reflectedForce * 0.9, reflectDirY * reflectedForce * 0.9, 1.6);
        }
    }
    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
        sfx.playClashAt(hitX, hitY);
    }
    if (typeof GameEvents !== 'undefined') {
        GameEvents.emit('shield:parried', {
            defender,
            attacker,
            shield,
            incomingForce,
            reflectedForce,
            x: hitX,
            y: hitY
        });
    }
    return reflectedForce;
}

/**
 * Resolves active offensive Shield Bash collisions:
 * - Can be blocked by an opposing raised shield (considerable stamina dmg & knockback, or parried!).
 * - Knocks the held item out of any enemy flipper it strikes.
 * - Concusses / dazes enemies on direct face hits.
 */
function _resolveShieldBashCollisions(alive, count) {
    const cfg = (typeof SHIELD_CONFIG !== 'undefined' && SHIELD_CONFIG) ? SHIELD_CONFIG : null;
    const vsShieldKb = (cfg && cfg.bashVsShieldKnockback > 0) ? cfg.bashVsShieldKnockback : 540.0;
    const concussDaze = (cfg && cfg.bashConcussDaze > 0) ? cfg.bashConcussDaze : 65.0;
    const distSeg = (typeof distToSegment === 'function') ? distToSegment : null;

    for (let i = 0; i < count; i++) {
        const a = alive[i];
        if (!a || a.isDead || a.isMothership || a.isSquid) continue;
        const shdA = a.heldShield;
        if (!shdA || shdA.isBroken || shdA.isDead) continue;
        const bashingA = Boolean((shdA.isBashing && (shdA.bashTimer || 0) > 0) || (a.isShieldBashing && (a.shieldBashTimer || 0) > 0));
        if (!bashingA) continue;

        const lineA = (typeof shdA.getSegmentLine === 'function') ? shdA.getSegmentLine(_shieldLineScratchA)
            : (typeof getShieldSegmentLine === 'function' ? getShieldSegmentLine(shdA, _shieldLineScratchA) : null);
        if (!lineA) continue;
        const bashHitR = Math.max(18, (shdA.thickness || 12) + 8);
        const midAX = (lineA.rootX + lineA.tipX) * 0.5;
        const midAY = (lineA.rootY + lineA.tipY) * 0.5;

        for (let j = 0; j < count; j++) {
            if (i === j) continue;
            const b = alive[j];
            if (!b || b.isDead || b.isMothership || b.isSquid) continue;
            if (a.team !== 0 && a.team === b.team) continue;
            const broadDx = b.x - midAX;
            const broadDy = b.y - midAY;
            if (Math.abs(broadDx) > 220 || Math.abs(broadDy) > 220) continue;
            if (typeof shdA.canBashHitTarget === 'function' && !shdA.canBashHitTarget(b)) continue;

            // Check opposing raised (non-bashing) shield first
            const shdB = _getActiveBlockingShield(b);
            let blockedByShieldB = false;
            if (shdB) {
                const lineB = (typeof shdB.getSegmentLine === 'function') ? shdB.getSegmentLine(_shieldLineScratchB)
                    : (typeof getShieldSegmentLine === 'function' ? getShieldSegmentLine(shdB, _shieldLineScratchB) : null);
                if (lineB) {
                    const bMidX = (lineB.rootX + lineB.tipX) * 0.5;
                    const bMidY = (lineB.rootY + lineB.tipY) * 0.5;
                    const sDist = distSeg
                        ? distSeg(bMidX, bMidY, lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY)
                        : Math.sqrt((bMidX - midAX) * (bMidX - midAX) + (bMidY - midAY) * (bMidY - midAY));
                    const bAng = b.angle || 0;
                    const toADx = a.x - b.x;
                    const toADy = a.y - b.y;
                    const toALen = Math.sqrt(toADx * toADx + toADy * toADy);
                    const faceDot = toALen > 0.001 ? ((toADx / toALen) * Math.cos(bAng) + (toADy / toALen) * Math.sin(bAng)) : 1.0;
                    if (sDist <= bashHitR + (shdB.thickness || 12) + 18 && faceDot > -0.15) {
                        blockedByShieldB = true;
                        if (typeof shdA.recordBashHitTarget === 'function') shdA.recordBashHitTarget(b, 0.35);
                        const sepLen = Math.max(0.001, Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y)));
                        const nx = (b.x - a.x) / sepLen;
                        const ny = (b.y - a.y) / sepLen;
                        const isParryB = (typeof shdB.isParryActive === 'function') ? shdB.isParryActive() : ((shdB.parryTimer || 0) > 0);
                        if (isParryB) {
                            _resolveShieldParry(b, a, shdB, vsShieldKb, -nx, -ny, bMidX, bMidY, null);
                        } else {
                            // Taking hits on raised shields no longer depletes stamina
                            b.vx = (b.vx || 0) + nx * vsShieldKb;
                            b.vy = (b.vy || 0) + ny * vsShieldKb;
                            a.vx = (a.vx || 0) - nx * (vsShieldKb * 0.25);
                            a.vy = (a.vy || 0) - ny * (vsShieldKb * 0.25);
                            if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
                                sfx.playClashAt(bMidX, bMidY);
                            }
                            if (typeof GameEvents !== 'undefined') {
                                GameEvents.emit('shield:bash_blocked', { attacker: a, defender: b, shieldA: shdA, shieldB: shdB, staminaDamage: 0, knockback: vsShieldKb });
                            }
                        }
                    }
                }
            }
            if (blockedByShieldB) continue;

            // Check enemy flipper hits (disarm) & head/body hits (concuss direct face hit)
            let hitAnyPart = false;
            const disarmedSides = [];
            const sepLen = Math.max(0.001, Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y)));
            const nx = (b.x - a.x) / sepLen;
            const ny = (b.y - a.y) / sepLen;

            if (typeof getWhaleFlipperWorldPos === 'function' && typeof b.dropFlipperItem === 'function') {
                for (let fIdx = 0; fIdx < 2; fIdx++) {
                    const side = (fIdx === 0) ? 'left' : 'right';
                    const fItem = (typeof b.getFlipperItem === 'function') ? b.getFlipperItem(side) : (side === 'left' ? b.leftFlipperItem : b.rightFlipperItem);
                    if (!fItem) continue;
                    const fp = getWhaleFlipperWorldPos(b, side, _shieldFlipperPosScratch);
                    if (!fp) continue;
                    const fDist = distSeg
                        ? distSeg(fp.x, fp.y, lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY)
                        : Math.sqrt((fp.x - midAX) * (fp.x - midAX) + (fp.y - midAY) * (fp.y - midAY));
                    const fItemDist = distSeg
                        ? distSeg(fItem.x, fItem.y, lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY)
                        : Math.sqrt((fItem.x - midAX) * (fItem.x - midAX) + (fItem.y - midAY) * (fItem.y - midAY));
                    const disarmThresh = bashHitR + Math.max(20, (b.baseWidth || 28) * 0.65);
                    if (fDist <= disarmThresh || fItemDist <= disarmThresh + 14) {
                        const sideSign = (side === 'left') ? -1 : 1;
                        b.dropFlipperItem(side, nx * 260 + (-ny * sideSign) * 110, ny * 260 + (nx * sideSign) * 110);
                        disarmedSides.push(side);
                        hitAnyPart = true;
                    }
                }
            }

            let concussed = false;
            const bNodes = b.nodes;
            if (bNodes && bNodes.length > 0) {
                for (let nIdx = 0; nIdx < bNodes.length; nIdx++) {
                    const nd = bNodes[nIdx];
                    const nR = (nd.radius || 14) + bashHitR;
                    const ndDist = distSeg
                        ? distSeg(nd.x, nd.y, lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY)
                        : Math.sqrt((nd.x - midAX) * (nd.x - midAX) + (nd.y - midAY) * (nd.y - midAY));
                    if (ndDist <= nR) {
                        hitAnyPart = true;
                        const bashArmorHit = _getSegmentArmorHp(b, nIdx) > 0;
                        if (nIdx === 0) {
                            // Direct face hit check: shield strikes head from front arc
                            const bAng = (nd.angle !== undefined) ? nd.angle : (b.angle || 0);
                            const toShieldX = midAX - nd.x;
                            const toShieldY = midAY - nd.y;
                            const toShieldLen = Math.sqrt(toShieldX * toShieldX + toShieldY * toShieldY);
                            const faceDot = toShieldLen > 0.001
                                ? ((toShieldX / toShieldLen) * Math.cos(bAng) + (toShieldY / toShieldLen) * Math.sin(bAng))
                                : 1.0;
                            if (faceDot > 0.15 || bashArmorHit) {
                                concussed = true;
                                if (typeof b.addDazeHit === 'function') b.addDazeHit(concussDaze);
                                else if (typeof b.addDaze === 'function') b.addDaze(concussDaze * 0.80);
                                if (typeof b.triggerReflexBlink === 'function') b.triggerReflexBlink(0.28);
                            }
                        } else if (bashArmorHit) {
                            // Milestone 7: Hits landing on armor deal concussive daze even outside head
                            concussed = true;
                            if (typeof b.addDazeHit === 'function') b.addDazeHit(concussDaze * 0.75);
                            else if (typeof b.addDaze === 'function') b.addDaze(concussDaze * 0.60);
                        }
                        break;
                    }
                }
            }

            if (hitAnyPart) {
                if (typeof shdA.recordBashHitTarget === 'function') shdA.recordBashHitTarget(b, 0.35);
                const kbMag = concussed ? 380 : 300;
                b.vx = (b.vx || 0) + nx * kbMag;
                b.vy = (b.vy || 0) + ny * kbMag;
                if (typeof b.applyCollisionTorque === 'function') {
                    b.applyCollisionTorque(midAX, midAY, nx * kbMag, ny * kbMag, 1.4);
                }
                if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
                    sfx.playClashAt(midAX, midAY);
                }
                if (typeof GameEvents !== 'undefined') {
                    GameEvents.emit('shield:bash_hit', {
                        attacker: a,
                        victim: b,
                        shield: shdA,
                        disarmedSides,
                        concussed,
                        x: midAX,
                        y: midAY
                    });
                }
            }
        }
    }
}

/**
 * Helper: checks whether a victim has an active raised shield guarding against an incoming strike point (hitX, hitY).
 * Mace / Flail weapons can swing around shields (bypass when approaching from flank/behind shield arc).
 * Shield Bash is strictly offensive and does NOT block incoming blows.
 */
function _isWeaponBlockedByShield(attacker, victim, weapon, hitX, hitY, headX, headY) {
    const shield = _getActiveBlockingShield(victim);
    if (!shield) return false;

    const vAng = victim.angle || 0;
    const vfx = Math.cos(vAng);
    const vfy = Math.sin(vAng);

    // Direction from victim center toward incoming weapon contact
    const refX = (weapon && weapon.isFlail && headX !== undefined) ? headX : hitX;
    const refY = (weapon && weapon.isFlail && headY !== undefined) ? headY : hitY;
    const dx = refX - victim.x;
    const dy = refY - victim.y;
    const dLen = Math.sqrt(dx * dx + dy * dy);
    const inDot = dLen > 0.001 ? ((dx / dLen) * vfx + (dy / dLen) * vfy) : 1.0;

    // If Mace / Flail swings around the shield frontal arc, it bypasses the shield completely
    if (weapon && weapon.canBypassShieldOnFlank) {
        const arcThresh = weapon.shieldBypassArcDot !== undefined ? weapon.shieldBypassArcDot : 0.42;
        if (inDot < arcThresh) {
            return false;
        }
        // Also allow flail to wrap around if tangential head velocity curves behind the raised shield
        if (weapon.chain && weapon.chain.headBody) {
            const hvx = weapon.chain.headBody.velocity.x || 0;
            const hvy = weapon.chain.headBody.velocity.y || 0;
            const hSpd = Math.sqrt(hvx * hvx + hvy * hvy);
            if (hSpd > 60 && dLen > 0.001) {
                const tang = Math.abs((-dy / dLen) * (hvx / hSpd) + (dx / dLen) * (hvy / hSpd));
                if (tang > 0.65 && inDot < 0.85) {
                    return false;
                }
            }
        }
    }

    // Standard frontal guard arc for raised shield
    return inDot > -0.15;
}

/**
 * Milestone 7 helpers:
 * - Upper body / head daze gating
 * - Segment armor HP lookup & damage absorption (vulnerability hierarchy: Maces/Flails > Axes > Swords/Tusks)
 */
const _armorHitResScratch = { hit: false, absorbed: 0, overflow: 0, hp: 0, shattered: false };

function _isUpperBodyOrHeadSegment(victim, segIdx) {
    if (!victim || !victim.nodes || victim.nodes.length === 0) return segIdx === 0;
    const total = victim.nodes.length;
    // Head (0) + upper body / shoulders (1..2), scaled down for short whales
    const maxUpper = Math.min(2, Math.max(0, Math.floor((total - 1) * 0.35)));
    return (segIdx >= 0 && segIdx <= maxUpper);
}

function _getSegmentArmorHp(victim, segIdx) {
    if (!victim) return 0;
    if (typeof victim.getSegmentArmorHp === 'function' && Array.isArray(victim.segmentArmor)) {
        return victim.getSegmentArmorHp(segIdx);
    }
    if (Array.isArray(victim.segmentArmor) && segIdx >= 0 && segIdx < victim.segmentArmor.length) {
        const slot = victim.segmentArmor[segIdx];
        return (slot && slot.hp > 0) ? slot.hp : 0;
    }
    if (typeof victim.armor === 'number' && victim.armor > 0) return victim.armor;
    return 0;
}

function _applyArmorHitDamage(victim, segIdx, rawDmg, armorBreakMult, armorDmgMult) {
    const out = _armorHitResScratch;
    out.hit = false;
    out.absorbed = 0;
    out.overflow = Math.max(0, rawDmg || 0);
    out.hp = 0;
    out.shattered = false;
    if (!victim || !(rawDmg > 0)) return out;
    const effBreakMult = (typeof armorBreakMult === 'number' && Number.isFinite(armorBreakMult)) ? armorBreakMult : 1.0;
    if (Array.isArray(victim.segmentArmor) && typeof victim.applySegmentArmorDamage === 'function') {
        if (victim.hasSegmentArmor && victim.hasSegmentArmor(segIdx)) {
            const res = victim.applySegmentArmorDamage(segIdx, rawDmg * (armorDmgMult || 1.0), effBreakMult);
            out.hit = res.hit;
            out.absorbed = res.absorbed;
            out.overflow = res.overflow;
            out.hp = res.hp;
            out.shattered = res.shattered;
            return out;
        }
        return out;
    }
    if (typeof victim.armor === 'number' && victim.armor > 0) {
        const prev = victim.armor;
        const scaled = rawDmg * (armorDmgMult || 1.0) * effBreakMult;
        victim.armor = Math.max(0, prev - scaled);
        out.hit = true;
        out.absorbed = Math.min(prev, scaled);
        out.hp = victim.armor;
        out.shattered = (victim.armor <= 0);
        out.overflow = out.shattered ? Math.max(0, (scaled - prev) / Math.max(0.01, effBreakMult)) : 0;
        if (out.shattered) {
            victim.hasArmor = false;
            victim.isArmored = false;
            if (typeof GameEvents !== 'undefined') {
                GameEvents.emit('armor:shattered', { whale: victim, part: 'legacy', index: segIdx });
            }
        }
    }
    return out;
}

/**
 * Helper: resolves lethal sever / instant death on a victim when an unarmored segment is depleted
 * by a weapon strike (e.g. Sword direct impale instant kill, Axe exposed segment slice).
 * Strictly NO impact FX in Milestone 5.
 */
function _severDepletedSegmentNoFx(attacker, victim, cutIndex, hitDirX, hitDirY) {
    if (!victim || victim.isDead || !victim.nodes || victim.nodes.length === 0) return;
    const totalNodes = victim.nodes.length;
    const splitIdx = (totalNodes <= 2) ? totalNodes : Math.max(2, Math.min(totalNodes - 1, cutIndex));
    const frontNodes = victim.nodes.slice(0, splitIdx);
    const backNodes = victim.nodes.slice(splitIdx);
    const severedCount = totalNodes - cutIndex;
    const percentCut = severedCount / Math.max(1, totalNodes);
    const originalMaxSegments = Math.max(1, Math.floor(victim.maxTargetSegments || totalNodes));
    const remainingBodyRatio = frontNodes.length / originalMaxSegments;
    const fatalPct = (typeof advFatalCutPercent !== 'undefined') ? advFatalCutPercent : 0.5;
    const integThresh = (typeof advIntegrityDeathThreshold !== 'undefined') ? advIntegrityDeathThreshold : 0.4;
    const hasDamagedSegs = (victim.damagedCutIndex !== null && victim.damagedCutIndex !== undefined && victim.damagedCutIndex < totalNodes);
    const isCuttingAlreadyDamaged = hasDamagedSegs && (cutIndex >= victim.damagedCutIndex);
    const isFatal = !isCuttingAlreadyDamaged && (cutIndex <= 2 || percentCut > fatalPct || remainingBodyRatio < integThresh || victim.isMothership || frontNodes.length < 3);
    const hasFullSpine = !victim.maxTargetSegments || (victim.nodes && victim.nodes.length >= Math.floor(victim.maxTargetSegments));
    const hadTailBeforeCut = (victim.isHealing === 0 && !victim.hasPermanentStump && hasFullSpine);
    const canSpawnRagdoll = (typeof ragdollPieces !== 'undefined' && Array.isArray(ragdollPieces) && typeof SeveredPart === 'function');
    const cloneVariant = (typeof cloneVisualVariantForPart === 'function') ? cloneVisualVariantForPart : null;
    const calcXp = (typeof calculateSeveredPartXpOrbs === 'function') ? calculateSeveredPartXpOrbs : null;
    const dirX = Number.isFinite(hitDirX) ? hitDirX : Math.cos((attacker && attacker.angle) || 0);
    const dirY = Number.isFinite(hitDirY) ? hitDirY : Math.sin((attacker && attacker.angle) || 0);

    if (isFatal) {
        const activeCapFatal = (typeof fpsCap !== 'undefined' && Number.isFinite(fpsCap)) ? fpsCap : 120;
        const effectiveFpsFatal = activeCapFatal > 0 ? activeCapFatal : 120;
        const fatalHitstop = 2 + Math.max(0, Math.floor((effectiveFpsFatal - 60) / 20));
        if (attacker && typeof attacker.addKill === 'function') attacker.addKill();
        if (typeof victim.die === 'function') victim.die();
        victim.hitstopFrames = fatalHitstop;

        if (canSpawnRagdoll) {
            const headHasFins = splitIdx > 2;
            const tailHasFins = splitIdx <= 2;
            const headFinNodeIdx = 2;
            const tailFinNodeIdx = Math.max(0, 2 - splitIdx);

            const headPart = new SeveredPart(
                frontNodes,
                victim.color,
                {
                    x: (victim.vx || 0) + dirX * 50,
                    y: (victim.vy || 0) + dirY * 50
                },
                (Math.random() - 0.5) * 4.5,
                true,
                false,
                victim.tuskLength,
                victim.baseWidth,
                victim.isRobo,
                victim.isMothership,
                victim.aiRole,
                victim.segmentDist,
                victim.isPlayer,
                null,
                cloneVariant ? cloneVariant(victim, true) : null,
                headHasFins,
                false,
                headFinNodeIdx
            );
            headPart.ownerWhale = victim;
            headPart.wasInjured = Boolean(headPart.wasInjured || (typeof victim.isInjured === 'function' ? victim.isInjured() : false));
            if (!hadTailBeforeCut && backNodes.length === 0 && victim.stumpGibProfile) {
                headPart.backGibProfile = victim.stumpGibProfile;
            }
            headPart.ownerName = victim.name;
            headPart.ownerTagText = (typeof victim.getTagText === 'function') ? victim.getTagText() : (victim.name || '');
            headPart.chargeMeter = victim.chargeMeter;
            headPart.maxCharges = victim.maxCharges;
            headPart.team = victim.team;
            headPart.isRobo = victim.isRobo;
            headPart.isPlayer = victim.isPlayer;
            headPart.xpOrbCount = calcXp ? calcXp(victim, frontNodes.length, totalNodes) : 0;
            headPart.hitstopFrames = fatalHitstop;
            ragdollPieces.push(headPart);

            if (victim.isPlayer && typeof playerHeadRagdoll !== 'undefined') {
                playerHeadRagdoll = headPart;
            }

            if (backNodes.length >= 1) {
                const tailPart = new SeveredPart(
                    backNodes,
                    victim.color,
                    {
                        x: (victim.vx || 0) - dirX * 40,
                        y: (victim.vy || 0) - dirY * 40
                    },
                    (Math.random() - 0.5) * 4.5,
                    false,
                    hadTailBeforeCut,
                    victim.tuskLength,
                    victim.baseWidth,
                    victim.isRobo,
                    victim.isMothership,
                    victim.aiRole,
                    victim.segmentDist,
                    victim.isPlayer,
                    null,
                    cloneVariant ? cloneVariant(victim, false, splitIdx) : null,
                    tailHasFins,
                    false,
                    tailFinNodeIdx
                );
                tailPart.xpOrbCount = calcXp ? calcXp(victim, backNodes.length, totalNodes) : 0;
                if (!hadTailBeforeCut && victim.stumpGibProfile) {
                    tailPart.backGibProfile = victim.stumpGibProfile;
                }
                tailPart.hitstopFrames = fatalHitstop;
                ragdollPieces.push(tailPart);
            }
        }
        if (typeof GameEvents !== 'undefined') {
            GameEvents.emit('whale:killed', { attacker, victim, isHeadshot: false });
        }
    } else {
        const activeCap = (typeof fpsCap !== 'undefined' && Number.isFinite(fpsCap)) ? fpsCap : 120;
        const effectiveFps = activeCap > 0 ? activeCap : 120;
        victim.nodes = frontNodes;
        victim.isHealing = 1;
        if (isCuttingAlreadyDamaged || (victim.damagedCutIndex !== null && victim.damagedCutIndex >= frontNodes.length)) {
            victim.damagedCutIndex = null;
        }
        if (typeof victim.triggerReflexBlink === 'function') victim.triggerReflexBlink(0.3);
        if (typeof bloodDurationSetting !== 'undefined') victim.bleedTimer = bloodDurationSetting;
        if (typeof advProtectionDuration !== 'undefined') victim.protectionTimer = advProtectionDuration;
        victim.hitstopFrames = 2 + Math.max(0, Math.floor((effectiveFps - 60) / 20));
        if (victim.isZombie) victim.hasPermanentStump = false;
        if (typeof victim.recalculateNodeRadii === 'function') victim.recalculateNodeRadii();
        if (typeof victim.onDamaged === 'function') victim.onDamaged();
        if (canSpawnRagdoll && backNodes.length >= 1) {
            const tailPart = new SeveredPart(
                backNodes,
                victim.color,
                {
                    x: (victim.vx || 0) + dirX * 70,
                    y: (victim.vy || 0) + dirY * 70
                },
                (Math.random() - 0.5) * 4.5,
                false,
                hadTailBeforeCut,
                victim.tuskLength,
                victim.baseWidth,
                victim.isRobo,
                false,
                victim.aiRole,
                victim.segmentDist,
                victim.isPlayer,
                null,
                cloneVariant ? cloneVariant(victim, false, splitIdx) : null,
                false
            );
            tailPart.xpOrbCount = calcXp ? calcXp(victim, backNodes.length, totalNodes) : 0;
            if (!hadTailBeforeCut && victim.stumpGibProfile) {
                tailPart.backGibProfile = victim.stumpGibProfile;
            }
            victim.stumpGibProfile = null;
            const cutFraction = backNodes.length / totalNodes;
            victim.totalXpConsumed = Math.max(0, Math.round((victim.totalXpConsumed || 0) * (1.0 - cutFraction)));
            ragdollPieces.push(tailPart);
        }
        if (attacker && typeof attacker.addKill === 'function') attacker.addKill();
        if (typeof GameEvents !== 'undefined') {
            GameEvents.emit('whale:sliced', { attacker, victim, percentCut, cutIndex });
        }
    }
}

/**
 * Milestone 5: Weapon-vs-Weapon Clashing and Weapon-vs-Body Strike Resolution.
 * Supports Sword (75%, impale instant-kills unarmored, reduced vs armor/shield, low KB/daze),
 * Axe (66%, top-heavy bash/KB, slices exposed segments, poor head-on stab), and
 * Mace/Flail (60% Matter.js chain, no head-on slash/bash, immense KB/concussive/clash,
 * wide-area multi-segment HP damage, excels at breaking weapons/armor/shields, flank shield bypass).
 *
 * Strictly NO weapon impact FX (no sparks, blood, splatter, shockwaves, shake, or slash ribbons).
 */
function _isAxeSidewaysHit(attacker, victim, weapon, wLine, minSideSpd) {
    if (!weapon || !weapon.isAxe) return true;
    const ux = wLine.dirX;
    const uy = wLine.dirY;
    const px = -uy;
    const py = ux;
    let tipVx = 0;
    let tipVy = 0;
    if (Number.isFinite(weapon.tipVx) && Number.isFinite(weapon.tipVy)) {
        tipVx = weapon.tipVx;
        tipVy = weapon.tipVy;
    } else {
        const len = wLine.length || 72;
        const w = weapon.swingAngVel || 0;
        tipVx = (attacker.vx || 0) + px * (w * len * 0.8);
        tipVy = (attacker.vy || 0) + py * (w * len * 0.8);
    }
    const rvx = tipVx - (victim.vx || 0);
    const rvy = tipVy - (victim.vy || 0);
    const axialSpd = Math.abs(rvx * ux + rvy * uy);
    const sideSpd = Math.abs(rvx * px + rvy * py);
    // Reject straight-on pokes (~39° cone around haft); require genuine sideways blade swing
    return sideSpd >= (minSideSpd !== undefined ? minSideSpd : 60) && sideSpd >= axialSpd * 0.80;
}

function _clamp01(v) {
    return v <= 0 ? 0 : (v >= 1 ? 1 : v);
}

function _computeBlowStrength(vEff, vMin, vMax) {
    const span = Math.max(1e-3, vMax - vMin);
    return _clamp01((vEff - vMin) / span);
}

function _isInIntArray(arr, len, val) {
    for (let i = 0; i < len; i++) {
        if (arr[i] === val) return true;
    }
    return false;
}

/**
 * Selects up to `maxCount` closest unique segment indices from _hitNodeIdxScratch/_hitNodeDistSqScratch.
 * Zero allocations; outputs ascending distance order.
 */
function _pickClosestPrimarySegments(hitCount, maxCount, outSegs, outDistSq) {
    const limit = Math.min(maxCount, hitCount, outSegs.length);
    let chosen = 0;
    for (let k = 0; k < limit; k++) {
        let bestIdx = -1;
        let bestDistSq = Infinity;
        for (let i = 0; i < hitCount; i++) {
            const sIdx = _hitNodeIdxScratch[i];
            if (_isInIntArray(outSegs, chosen, sIdx)) continue;
            const dSq = _hitNodeDistSqScratch[i];
            if (dSq < bestDistSq) {
                bestDistSq = dSq;
                bestIdx = sIdx;
            }
        }
        if (bestIdx === -1) break;
        outSegs[chosen] = bestIdx;
        if (outDistSq) outDistSq[chosen] = bestDistSq;
        chosen++;
    }
    return chosen;
}

/**
 * Collects unique valid adjacent (index - 1 or index + 1) segments around `primarySegs`,
 * strictly excluding any segment already in `primarySegs`, sorted ascending by squared distance to (refX, refY).
 * Zero allocations.
 */
function _collectAdjacentNonPrimaryNeighbors(primarySegs, primaryCount, totalNodes, nodes, refX, refY, outCands, outDistSq) {
    let count = 0;
    const maxCands = outCands.length;
    for (let p = 0; p < primaryCount; p++) {
        const idx = primarySegs[p];
        for (let dir = -1; dir <= 1; dir += 2) {
            const nb = idx + dir;
            if (nb < 0 || nb >= totalNodes) continue;
            if (_isInIntArray(primarySegs, primaryCount, nb)) continue;
            if (_isInIntArray(outCands, count, nb)) continue;
            if (count >= maxCands) break;
            const nd = nodes[nb];
            const dx = (nd ? nd.x : refX) - refX;
            const dy = (nd ? nd.y : refY) - refY;
            outCands[count] = nb;
            outDistSq[count] = dx * dx + dy * dy;
            count++;
        }
    }
    // Insertion sort ascending by distance (tiny count <= 4)
    for (let i = 1; i < count; i++) {
        const cIdx = outCands[i];
        const cDist = outDistSq[i];
        let j = i - 1;
        while (j >= 0 && outDistSq[j] > cDist) {
            outCands[j + 1] = outCands[j];
            outDistSq[j + 1] = outDistSq[j];
            j--;
        }
        outCands[j + 1] = cIdx;
        outDistSq[j + 1] = cDist;
    }
    return count;
}

/**
 * Suppresses hard solid-wall deflection for sword/axe segments actively inside a Slice clip-through window,
 * allowing penetration up to `sliceClipFraction` of segment width before softly resisting deeper travel.
 */
function _trySwordSliceDeflectionBypass(attacker, victim, hitX, hitY, nodes, hitSegIndex, wLine, weapon) {
    if (!weapon || (!weapon.isSword && !weapon.isAxe) || !(weapon.sliceTimer > 0) || weapon.activeSliceTarget !== victim) {
        return false;
    }
    if (typeof weapon._isArmActiveForCarrier === 'function' && attacker && !weapon._isArmActiveForCarrier(attacker)) {
        return false;
    }
    if (typeof weapon.isSlicingSegment !== 'function' || !weapon.isSlicingSegment(victim, hitSegIndex)) {
        return false;
    }
    const nd = nodes[hitSegIndex];
    if (!nd) return false;
    const segR = nd.radius || 14;
    const cMin = (typeof weapon.sliceClipMin === 'number') ? weapon.sliceClipMin : (1 / 6);
    const cMax = (typeof weapon.sliceClipMax === 'number') ? weapon.sliceClipMax : (1 / 2);
    const clipFrac = Math.max(cMin, Math.min(cMax, weapon.sliceClipFraction || cMin));
    const maxClipDepth = (segR * 2.0) * clipFrac;
    const minAllowedDist = Math.max(0, segR - maxClipDepth);
    const dist = Math.sqrt((nd.x - hitX) * (nd.x - hitX) + (nd.y - hitY) * (nd.y - hitY));
    if (dist > minAllowedDist) {
        // Inside allowed clip depth — bypass solid deflection so blade cuts smoothly through flesh
        return true;
    }
    // Reached clip depth limit — softly damp further inward travel without hard bounce
    _applyWeaponSolidDeflection(attacker, victim, hitX, hitY, nd, wLine, weapon, 0.35);
    return true;
}

/**
 * Applies collision recoil strictly to the Mace/Flail spiked ball (MatterFlailChain.headBody),
 * updating both velocity and Verlet positionPrev so the bounce persists into the next step.
 */
function _applyFlailHeadRecoil(weapon, dvx, dvy) {
    if (!weapon || !weapon.isFlail || !weapon.chain || !weapon.chain.headBody) return;
    const hb = weapon.chain.headBody;
    const stepDt = (typeof dt !== 'undefined' && dt > 0.001 && dt <= 0.05) ? dt : 0.016;
    const curVx = (hb.velocity && Number.isFinite(hb.velocity.x)) ? hb.velocity.x : 0;
    const curVy = (hb.velocity && Number.isFinite(hb.velocity.y)) ? hb.velocity.y : 0;
    let nextVx = curVx + dvx;
    let nextVy = curVy + dvy;
    const maxSpd = 1200;
    const spd = Math.sqrt(nextVx * nextVx + nextVy * nextVy);
    if (spd > maxSpd && spd > 1e-6) {
        const s = maxSpd / spd;
        nextVx *= s;
        nextVy *= s;
    }
    if (hb.velocity) {
        hb.velocity.x = nextVx;
        hb.velocity.y = nextVy;
    }
    if (hb.position && hb.positionPrev) {
        hb.positionPrev.x = hb.position.x - nextVx * stepDt;
        hb.positionPrev.y = hb.position.y - nextVy * stepDt;
    }
}

/**
 * Applies collision recoil dynamically to a held Sword or Axe around its grip point
 * via damped angular velocity (wristSlackVel), mirroring _applyFlailHeadRecoil so
 * hit/clash knockback drives the blade instead of directly shoving the wielder.
 */
function _applyBladeDynamicRecoil(weapon, hitX, hitY, jx, jy, forceScale) {
    if (!weapon || (!weapon.isSword && !weapon.isAxe)) return 0;
    if (typeof weapon.applyAngularImpulse !== 'function') return 0;
    const jMag = Math.sqrt(jx * jx + jy * jy);
    if (!Number.isFinite(jMag) || jMag < 0.01) return 0;

    const gx = Number.isFinite(weapon.x) ? weapon.x : hitX;
    const gy = Number.isFinite(weapon.y) ? weapon.y : hitY;
    const rx = hitX - gx;
    const ry = hitY - gy;
    const wLen = Math.max(12, weapon.worldLength || weapon.baseWorldLength || 72);
    const wIn = Math.max(0.35, Number(weapon.inertia) || Number(weapon.swingInertia) || 1.1);
    const iWep = Math.max(280, wIn * (wLen * 0.48) * (wLen * 0.48));
    const rCrossJ = rx * jy - ry * jx;

    // Keep collinear / near-grip / axial strikes straight in the flipper instead of forcing an
    // artificial sideways wrist twist; the shoulder recoil spring absorbs the direct blow instead.
    const leverNorm = Math.abs(rCrossJ) / Math.max(1e-4, jMag * wLen * 0.35);
    const straightnessGate = leverNorm <= 0.12 ? 0.0 : (leverNorm >= 0.45 ? 1.0 : (leverNorm - 0.12) / 0.33);
    const effTauJ = rCrossJ * straightnessGate;
    const scale = (typeof forceScale === 'number' && Number.isFinite(forceScale)) ? forceScale : 1.0;
    const dOmega = (effTauJ * scale) / iWep;
    if (!Number.isFinite(dOmega) || Math.abs(dOmega) < 1e-4) return 0;
    weapon._wristSlackHoldTimer = 0;
    weapon._lastKnockbackWasDynamic = true;
    return weapon.applyAngularImpulse(dOmega, { isStatic: false });
}

function _applyWeaponSolidDeflection(attacker, victim, hitX, hitY, refNode, wLine, weapon, strengthScale) {
    // Prevent double-bouncing if _resolveWeaponVsTusk already resolved this pair on the same substep
    if (weapon && weapon._lastTuskClashVictim === victim && weapon._lastTuskClashStamp === _wepSubstepStamp) {
        return;
    }
    const refX = refNode ? refNode.x : victim.x;
    const refY = refNode ? refNode.y : victim.y;
    const dx = refX - hitX;
    const dy = refY - hitY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const nx = dist > 0.001 ? (dx / dist) : wLine.dirX;
    const ny = dist > 0.001 ? (dy / dist) : wLine.dirY;
    const targetR = (refNode ? (refNode.radius || 14) : (victim.baseWidth || 24) * 0.5) + Math.max(6, wLine.radius || 8);
    const overlap = Math.max(0, targetR - dist);
    const stepDt = (typeof dt !== 'undefined' && dt > 0.001 && dt <= 0.05) ? dt : 0.016;
    const hasDensity = (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled);
    const massA = (hasDensity && typeof attacker.getDensity === 'function') ? Math.max(0.25, attacker.getDensity()) : 1.0;
    const massB = (hasDensity && typeof victim.getDensity === 'function') ? Math.max(0.25, victim.getDensity()) : 1.0;
    const gBounce = (typeof globalBounce !== 'undefined' ? globalBounce : 1.0);
    const wepRest = (weapon && typeof weapon.clashRestitution === 'number') ? weapon.clashRestitution : 0.18;
    const clashRest = Math.max(0.0, Math.min(0.26, wepRest * gBounce));

    // 1. Separated velocity terms (torso momentum vs local flipper/weapon muscle sweep)
    const contactVel = _getWeaponContactVelocity(attacker, weapon, hitX, hitY, _wepContactVelScratch);
    const imp = _computeGroundedImpulse(attacker, victim, weapon, hitX, hitY, nx, ny, contactVel, clashRest, stepDt, _groundedImpScratch);
    const relVn = imp.relBodyVn + imp.relMuscleVn;

    const flipStr = (typeof attacker.getFlipperStrength === 'function' && weapon && weapon.attachedFlipper)
        ? attacker.getFlipperStrength(weapon.attachedFlipper) : massA;
    const muscleEff = (typeof attacker.getFlipperMuscleEfficiency === 'function' && weapon && weapon.attachedFlipper)
        ? attacker.getFlipperMuscleEfficiency(weapon.attachedFlipper) : 1.0;
    const vicResist = massB * (victim.isDashing ? 1.65 : 1.0) * (victim.isMothership ? 3.5 : 1.0);
    const strTot = Math.max(0.05, flipStr + vicResist);
    const blockResist = Math.max(0.20, Math.min(1.0, vicResist / strTot));

    // 2. Apply equal-and-opposite Newton's 3rd law impulses (NO phantom positional torso shoving!)
    // For Mace/Flail, Sword, and Axe strikes against a whale, route recoil strictly to the weapon — never the wielder.
    const isFlail = Boolean(weapon && weapon.isFlail);
    const isDynBlade = Boolean(weapon && (weapon.isSword || weapon.isAxe));
    const skipWielderKb = isFlail || isDynBlade;
    const jScale = Math.max(0.5, Math.min(1.35, Number(strengthScale) || 1.0));
    const jApplied = imp.jTotal * (imp.jMomentum > 0 ? jScale : 1.0);
    let bladeRecoiled = false;
    let flipperTookDynamicHit = false;
    if (jApplied > 0.01) {
        if (imp.invMassB > 0) {
            victim.vx = (victim.vx || 0) + nx * (jApplied * imp.invMassB);
            victim.vy = (victim.vy || 0) + ny * (jApplied * imp.invMassB);
        }
        if (isFlail) {
            const headMass = (weapon.chain && weapon.chain.headBody && weapon.chain.headBody.mass > 0.1)
                ? weapon.chain.headBody.mass : Math.max(0.5, weapon.effectiveMass || weapon.baseMass || 2.85);
            const dvBall = jApplied / headMass;
            _applyFlailHeadRecoil(weapon, -nx * dvBall, -ny * dvBall);
        } else if (isDynBlade) {
            bladeRecoiled = Math.abs(_applyBladeDynamicRecoil(weapon, hitX, hitY, -nx * jApplied, -ny * jApplied, 1.0)) > 0.05;
            if (typeof attacker.applyFlipperCollisionTorque === 'function' && weapon.attachedFlipper && jApplied > 0.5) {
                attacker.applyFlipperCollisionTorque(weapon.attachedFlipper, hitX, hitY, -nx * jApplied, -ny * jApplied, 1.0);
                flipperTookDynamicHit = true;
            }
        } else if (imp.invMassA > 0) {
            attacker.vx = (attacker.vx || 0) - nx * (jApplied * imp.invMassA);
            attacker.vy = (attacker.vy || 0) - ny * (jApplied * imp.invMassA);
        }
        if (typeof victim.applyCollisionTorque === 'function' && jApplied > 0.5) {
            victim.applyCollisionTorque(hitX, hitY, nx * jApplied, ny * jApplied, 1.15 * (weapon.rotationalForceMult || 1.0), 'knockback');
        }
        if (!skipWielderKb && typeof attacker.applyCollisionTorque === 'function' && jApplied > 0.5) {
            attacker.applyCollisionTorque(hitX, hitY, -nx * jApplied, -ny * jApplied, 0.85, 'knockback');
        }
    }

    // 3. Stage A: Overflow demand + overlap feed directly into wrist slack yield
    // (Skip on frames where dynamic blade or flipper spring recoil already absorbed the strike
    // so straight-on hits retain blade straightness instead of forcing a sideways twist.)
    let slackRes = _wepSlackScratch;
    slackRes.overflowRatio = 0;
    slackRes.slackSaturated = false;
    slackRes.pressure = blockResist * 0.5;
    if (weapon && !isFlail && !bladeRecoiled && !flipperTookDynamicHit && typeof weapon.applyWristContactDeflection === 'function') {
        const overflowLoad = Math.min(1.0, imp.jOverflow / Math.max(1.0, imp.fMuscle * stepDt * 3.5 + 16.0));
        const pressureLoad = Math.max(overflowLoad, Math.min(1.0, blockResist * (overlap > 0.1 ? 0.65 : 0.35)));
        slackRes = weapon.applyWristContactDeflection(hitX, hitY, -nx, -ny, overlap, Math.max(0, relVn), pressureLoad, _wepSlackScratch);
    }

    // 4. Stage B: Escalate to flipper shoulder pivot ONLY when slack saturates OR pressure exceeds strength cap (skip wielder for flail; avoid double-applying when dynamic recoil already torqued flipper)
    if (!isFlail && !flipperTookDynamicHit && (!isDynBlade || !bladeRecoiled)) {
        const strengthCap = Math.max(0.05, flipStr * muscleEff);
        if (slackRes.slackSaturated || slackRes.pressure > strengthCap) {
            const loadP = Math.max(slackRes.pressure, Math.min(1.0, slackRes.overflowRatio));
            _registerWeaponFlipperContactBlock(attacker, weapon, hitX, hitY, nx, ny, relVn <= 15 ? Math.min(1.0, blockResist * 1.25) : blockResist, loadP);
            if (typeof attacker.applyFlipperCollisionTorque === 'function' && weapon && weapon.attachedFlipper && (imp.jOverflow > 0.1 || overlap > 0.25)) {
                const reactMag = Math.min(95, overlap * 5.0 + imp.jOverflow * 0.75 + jApplied * 0.25) * blockResist;
                attacker.applyFlipperCollisionTorque(weapon.attachedFlipper, hitX, hitY, -nx * reactMag, -ny * reactMag, imp.jOverflow > 4 ? 1.15 : 0.72);
            }
        }
    }
}

/**
 * Resolves solid physical collision for ALL held shields (lowered OR raised OR bashing)
 * against enemy whale body segments, enemy tusks, and enemy held weapons so shields
 * never clip through entities and never pivot loosely on contact.
 */
function _resolveHeldShieldSolidCollisions(alive, count) {
    const distSeg = (typeof distToSegment === 'function') ? distToSegment : null;
    const cfg = (typeof SHIELD_CONFIG !== 'undefined' && SHIELD_CONFIG) ? SHIELD_CONFIG : null;
    const blockKbMult = (cfg && cfg.blockKnockbackMult > 0) ? cfg.blockKnockbackMult : 0.40;

    for (let i = 0; i < count; i++) {
        const a = alive[i];
        if (!a || a.isDead || a.isMothership || a.isSquid) continue;
        const shd = a.heldShield || (
            (a.leftFlipperItem && a.leftFlipperItem.isShield) ? a.leftFlipperItem
                : ((a.rightFlipperItem && a.rightFlipperItem.isShield) ? a.rightFlipperItem : null)
        );
        if (!shd || shd.isDead || shd.isBroken) continue;

        const lineA = (typeof shd.getSegmentLine === 'function') ? shd.getSegmentLine(_shieldLineScratchA)
            : (typeof getShieldSegmentLine === 'function' ? getShieldSegmentLine(shd, _shieldLineScratchA) : null);
        if (!lineA || !(lineA.length > 0)) continue;

        const shdRad = Math.max(7, (lineA.thickness || shd.thickness || 12) * 0.55);
        const midAX = (lineA.rootX + lineA.tipX) * 0.5;
        const midAY = (lineA.rootY + lineA.tipY) * 0.5;
        const segDx = lineA.tipX - lineA.rootX;
        const segDy = lineA.tipY - lineA.rootY;
        const segLenSq = segDx * segDx + segDy * segDy;
        const isBlocking = Boolean(a.isShieldRaised && !a.isShieldBashing && !shd.isBashing);

        for (let j = 0; j < count; j++) {
            if (i === j) continue;
            const b = alive[j];
            if (!b || b.isDead || b.isMothership || b.isSquid) continue;
            if (a.team !== 0 && a.team === b.team) continue;
            if (Math.abs(b.x - midAX) > 260 || Math.abs(b.y - midAY) > 260) continue;

            const densA = (typeof a.getDensity === 'function') ? Math.max(0.25, a.getDensity()) : 1.0;
            const densB = (typeof b.getDensity === 'function') ? Math.max(0.25, b.getDensity()) : 1.0;
            const invA = 1.0 / densA;
            const invB = 1.0 / densB;
            const invSum = Math.max(0.001, invA + invB);

            // A) Held Shield vs Enemy Whale Body Segments (solid separation + closing velocity cancel)
            const bNodes = b.nodes;
            if (bNodes && bNodes.length > 0) {
                let bestOverlap = 0;
                let bestNx = 0;
                let bestNy = 0;
                let bestNodeIdx = -1;
                for (let nIdx = 0; nIdx < bNodes.length; nIdx++) {
                    const nd = bNodes[nIdx];
                    const nR = nd.radius || 14;
                    const sumR = nR + shdRad;
                    // Closest point on shield segment to node center
                    const t = segLenSq > 0.0001
                        ? Math.max(0, Math.min(1, ((nd.x - lineA.rootX) * segDx + (nd.y - lineA.rootY) * segDy) / segLenSq))
                        : 0.5;
                    const cx = lineA.rootX + segDx * t;
                    const cy = lineA.rootY + segDy * t;
                    const dx = nd.x - cx;
                    const dy = nd.y - cy;
                    if (dx > sumR || dx < -sumR || dy > sumR || dy < -sumR) continue;
                    const dSq = dx * dx + dy * dy;
                    if (dSq >= sumR * sumR) continue;
                    const d = Math.sqrt(dSq);
                    const overlap = sumR - d;
                    if (overlap > bestOverlap) {
                        bestOverlap = overlap;
                        bestNodeIdx = nIdx;
                        if (d > 0.001) {
                            bestNx = dx / d;
                            bestNy = dy / d;
                        } else {
                            bestNx = lineA.normalX || Math.cos(a.angle || 0);
                            bestNy = lineA.normalY || Math.sin(a.angle || 0);
                            if ((b.x - a.x) * bestNx + (b.y - a.y) * bestNy < 0) {
                                bestNx = -bestNx;
                                bestNy = -bestNy;
                            }
                        }
                    }
                }

                if (bestOverlap > 0.05) {
                    const shareA = isBlocking ? Math.min(0.45, (invA / invSum) * blockKbMult) : (invA / invSum);
                    const shareB = 1.0 - shareA;
                    const sep = Math.min(20, bestOverlap * 0.85);
                    if (!a.isMothership) {
                        a.x -= bestNx * sep * shareA;
                        a.y -= bestNy * sep * shareA;
                        if (a.nodes && a.nodes[0]) {
                            a.nodes[0].x -= bestNx * sep * shareA;
                            a.nodes[0].y -= bestNy * sep * shareA;
                        }
                    }
                    b.x += bestNx * sep * shareB;
                    b.y += bestNy * sep * shareB;
                    if (bestNodeIdx === 0 && b.nodes[0]) {
                        b.nodes[0].x = b.x;
                        b.nodes[0].y = b.y;
                    } else if (bestNodeIdx > 0 && b.nodes[bestNodeIdx]) {
                        b.nodes[bestNodeIdx].x += bestNx * sep * shareB;
                        b.nodes[bestNodeIdx].y += bestNy * sep * shareB;
                    }

                    // Cancel closing relative velocity along contact normal (restitution 0.18)
                    const relVn = ((b.vx || 0) - (a.vx || 0)) * bestNx + ((b.vy || 0) - (a.vy || 0)) * bestNy;
                    if (relVn < 0) {
                        const jImp = -1.18 * relVn;
                        if (!a.isMothership) {
                            a.vx = (a.vx || 0) - bestNx * jImp * shareA;
                            a.vy = (a.vy || 0) - bestNy * jImp * shareA;
                        }
                        b.vx = (b.vx || 0) + bestNx * jImp * shareB;
                        b.vy = (b.vy || 0) + bestNy * jImp * shareB;
                    }
                    if (typeof a.updateSpine === 'function') a.updateSpine(0);
                    if (typeof b.updateSpine === 'function') b.updateSpine(0);
                }
            }

            // B) Held Shield vs Enemy Tusk Segment (stops tusks from clipping through the shield face!)
            if (typeof b.getTuskLine === 'function') {
                const tusk = b.getTuskLine();
                if (tusk) {
                    const tHit = (typeof lineIntersectScratch === 'function')
                        ? lineIntersectScratch(lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY)
                        : lineIntersect(lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY);
                    const tipClose = (!tHit && distSeg)
                        ? (distSeg(tusk.tipX, tusk.tipY, lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY) <= shdRad + 3)
                        : false;
                    if (tHit || tipClose) {
                        const hx = tHit ? tHit.x : tusk.tipX;
                        const hy = tHit ? tHit.y : tusk.tipY;
                        let snx = lineA.normalX || Math.cos(a.angle || 0);
                        let sny = lineA.normalY || Math.sin(a.angle || 0);
                        if ((b.x - a.x) * snx + (b.y - a.y) * sny < 0) {
                            snx = -snx;
                            sny = -sny;
                        }
                        // Immediate solid separation so tusk cannot poke through the shield
                        b.x += snx * 4.5;
                        b.y += sny * 4.5;
                        if (b.nodes && b.nodes[0]) {
                            b.nodes[0].x += snx * 4.5;
                            b.nodes[0].y += sny * 4.5;
                        }
                        const relVn = ((b.vx || 0) - (a.vx || 0)) * snx + ((b.vy || 0) - (a.vy || 0)) * sny;
                        if (relVn < 0) {
                            const jImp = -1.25 * relVn;
                            b.vx = (b.vx || 0) + snx * jImp * 0.72;
                            b.vy = (b.vy || 0) + sny * jImp * 0.72;
                            a.vx = (a.vx || 0) - snx * jImp * (isBlocking ? 0.28 * blockKbMult : 0.28);
                            a.vy = (a.vy || 0) - sny * jImp * (isBlocking ? 0.28 * blockKbMult : 0.28);
                        }
                        const _canChk = (typeof b.canHitTuskSegment === 'function');
                        const _canRec = (typeof b.recordTuskSegmentHit === 'function');
                        if (isBlocking && (!_canChk || b.canHitTuskSegment(a, -24))) {
                            if (_canRec) b.recordTuskSegmentHit(a, -24, 0.25);
                            const atkSpd = Math.sqrt((b.vx || 0) * (b.vx || 0) + (b.vy || 0) * (b.vy || 0));
                            const blowS = Math.max(0, Math.min(1, (atkSpd - 90) / 560));
                            const baseF = 180 + atkSpd * 0.65;
                            const isParry = (typeof shd.isParryActive === 'function') ? shd.isParryActive() : ((shd.parryTimer || 0) > 0);
                            if (isParry) {
                                _resolveShieldParry(a, b, shd, baseF, snx, sny, hx, hy, null);
                            } else {
                                // Taking hits on raised shields no longer depletes stamina
                                if (typeof GameEvents !== 'undefined') {
                                    GameEvents.emit('shield:blocked', { defender: a, attacker: b, shield: shd, kind: 'tusk', staminaDamage: 0, x: hx, y: hy });
                                }
                            }
                            if (b.isDashing) {
                                b.isDashing = false;
                                b.postDashBubbleTimer = (typeof postDashBubbleDuration !== 'undefined' ? postDashBubbleDuration : 0.35);
                            }
                            if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') sfx.playClashAt(hx, hy);
                        }
                    }
                }
            }

            // C) Held Shield vs Enemy Held Weapons (blocks blades directly on the shield face!)
            const wCountB = _fillHeldWeapons(b, _weaponSlotsScratchB);
            for (let wbIdx = 0; wbIdx < wCountB; wbIdx++) {
                const wB = _weaponSlotsScratchB[wbIdx];
                if (!wB || wB.isThrownWeapon) continue;
                const lineB = (typeof wB.getSegmentLine === 'function') ? wB.getSegmentLine(_weaponLineScratchB) : null;
                if (!lineB) continue;
                const wHit = (typeof lineIntersectScratch === 'function')
                    ? lineIntersectScratch(lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY, lineB.rootX, lineB.rootY, lineB.tipX, lineB.tipY)
                    : lineIntersect(lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY, lineB.rootX, lineB.rootY, lineB.tipX, lineB.tipY);
                const flailHit = (!wHit && wB.isFlail && distSeg)
                    ? (distSeg(lineB.tipX, lineB.tipY, lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY) <= shdRad + (lineB.radius || 12))
                    : false;
                if (!wHit && !flailHit) continue;
                if (wB.canBypassShieldOnFlank && isBlocking && !_isWeaponBlockedByShield(b, a, wB, wHit ? wHit.x : lineB.tipX, wHit ? wHit.y : lineB.tipY, lineB.tipX, lineB.tipY)) {
                    continue;
                }

                const hx = wHit ? wHit.x : lineB.tipX;
                const hy = wHit ? wHit.y : lineB.tipY;
                let snx = lineA.normalX || Math.cos(a.angle || 0);
                let sny = lineA.normalY || Math.sin(a.angle || 0);
                if ((b.x - a.x) * snx + (b.y - a.y) * sny < 0) {
                    snx = -snx;
                    sny = -sny;
                }
                const relVn = ((b.vx || 0) - (a.vx || 0)) * snx + ((b.vy || 0) - (a.vy || 0)) * sny;
                if (wB.isFlail) {
                    _applyFlailHeadRecoil(wB, snx * 180, sny * 180);
                } else if (wB.isSword || wB.isAxe) {
                    if (relVn < 0) {
                        const jImp = -1.2 * relVn;
                        a.vx = (a.vx || 0) - snx * jImp * (isBlocking ? 0.28 * blockKbMult : 0.28);
                        a.vy = (a.vy || 0) - sny * jImp * (isBlocking ? 0.28 * blockKbMult : 0.28);
                    }
                    const wMassB = Math.max(0.35, wB.effectiveMass || wB.baseMass || 1.0);
                    const bladeJ = (relVn < 0) ? Math.max(120, -1.2 * relVn * 0.72) : 140;
                    _applyBladeDynamicRecoil(wB, hx, hy, snx * bladeJ * wMassB, sny * bladeJ * wMassB, 1.0);
                    if (typeof b.applyFlipperCollisionTorque === 'function' && wB.attachedFlipper) {
                        b.applyFlipperCollisionTorque(wB.attachedFlipper, hx, hy, snx * bladeJ, sny * bladeJ, 1.0);
                    }
                } else {
                    if (relVn < 0) {
                        const jImp = -1.2 * relVn;
                        b.vx = (b.vx || 0) + snx * jImp * 0.72;
                        b.vy = (b.vy || 0) + sny * jImp * 0.72;
                        a.vx = (a.vx || 0) - snx * jImp * (isBlocking ? 0.28 * blockKbMult : 0.28);
                        a.vy = (a.vy || 0) - sny * jImp * (isBlocking ? 0.28 * blockKbMult : 0.28);
                    }
                    b.x += snx * 3.0;
                    b.y += sny * 3.0;
                    if (b.nodes && b.nodes[0]) { b.nodes[0].x += snx * 3.0; b.nodes[0].y += sny * 3.0; }
                }

                if (isBlocking && (typeof wB.canHitTarget !== 'function' || (wB.canHitTarget(shd, 0.20) && wB.canHitTarget(a, 0.20)))) {
                    if (typeof wB.recordHitTarget === 'function') {
                        wB.recordHitTarget(shd);
                        wB.recordHitTarget(a);
                    }
                    const effSpd = Math.max(Math.sqrt((b.vx || 0) * (b.vx || 0) + (b.vy || 0) * (b.vy || 0)), wB.tipSpeed || 0);
                    const blowS = Math.max(0, Math.min(1, (effSpd - 85) / 580));
                    const massF = wB.combatMassFavor || 1.0;
                    const kbEst = (145 + Math.min(340, effSpd * 0.45)) * (wB.knockbackMult || 1.0) * massF;
                    const isParry = (typeof shd.isParryActive === 'function') ? shd.isParryActive() : ((shd.parryTimer || 0) > 0);
                    if (isParry) {
                        _resolveShieldParry(a, b, shd, kbEst, snx, sny, hx, hy, wB);
                    } else {
                        // Taking hits on raised shields no longer depletes stamina
                        a.vx = (a.vx || 0) - snx * kbEst * blockKbMult;
                        a.vy = (a.vy || 0) - sny * kbEst * blockKbMult;
                        if (typeof GameEvents !== 'undefined') {
                            GameEvents.emit('shield:blocked', {
                                defender: a,
                                attacker: b,
                                shield: shd,
                                kind: wB.isFlail ? 'mace' : (wB.isAxe ? 'axe' : 'sword'),
                                staminaDamage: 0,
                                x: hx,
                                y: hy
                            });
                        }
                    }
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') sfx.playClashAt(hx, hy);
                }
            }
        }
    }
}

function resolveWeaponCombatCollisions(alive, count) {
    if (!alive || count <= 0) return;
    _wepSubstepStamp = (_wepSubstepStamp + 1) | 0;
    if (_wepSubstepStamp <= 0) _wepSubstepStamp = 1;

    // 0. Active offensive Shield Bash collisions (vs opposing raised shields, enemy flippers, direct face hits)
    _resolveShieldBashCollisions(alive, count);

    // 0b. Solid physical collision for ALL held shields (vs enemy whale bodies, tusks & weapons)
    _resolveHeldShieldSolidCollisions(alive, count);

    // 1. Held Weapon vs Held Weapon Clashing (covers BOTH flippers & passive/active pairs)
    for (let i = 0; i < count; i++) {
        const a = alive[i];
        if (!a || a.isDead || a.isMothership || a.isSquid) continue;
        const wCountA = _fillHeldWeapons(a, _weaponSlotsScratchA);
        if (wCountA === 0) continue;

        for (let j = i + 1; j < count; j++) {
            const b = alive[j];
            if (!b || b.isDead || b.isMothership || b.isSquid) continue;
            if (b.x - a.x > 480) break;
            if (a.team !== 0 && a.team === b.team) continue;
            if (Math.abs(a.y - b.y) > 480) continue;
            const wCountB = _fillHeldWeapons(b, _weaponSlotsScratchB);

            // 1a. Weapon vs Weapon
            if (wCountB > 0) {
                for (let waIdx = 0; waIdx < wCountA; waIdx++) {
                    const wA = _weaponSlotsScratchA[waIdx];
                    const lineA = (typeof wA.getSegmentLine === 'function') ? wA.getSegmentLine(_weaponLineScratchA) : null;
                    if (!lineA) continue;
                    const activeA = (typeof wA._isArmActiveForCarrier === 'function')
                        ? Boolean(wA._isArmActiveForCarrier(a) && !wA.isThrownWeapon)
                        : Boolean(a.isWeaponActive && !wA.isThrownWeapon
                            && (wA.attachedFlipper === 'left' && a.isLeftWeaponActive !== undefined ? a.isLeftWeaponActive
                                : (wA.attachedFlipper === 'right' && a.isRightWeaponActive !== undefined ? a.isRightWeaponActive : true)));

                    for (let wbIdx = 0; wbIdx < wCountB; wbIdx++) {
                        const wB = _weaponSlotsScratchB[wbIdx];
                        const lineB = (typeof wB.getSegmentLine === 'function') ? wB.getSegmentLine(_weaponLineScratchB) : null;
                        if (!lineB) continue;
                        const activeB = (typeof wB._isArmActiveForCarrier === 'function')
                            ? Boolean(wB._isArmActiveForCarrier(b) && !wB.isThrownWeapon)
                            : Boolean(b.isWeaponActive && !wB.isThrownWeapon
                                && (wB.attachedFlipper === 'left' && b.isLeftWeaponActive !== undefined ? b.isLeftWeaponActive
                                    : (wB.attachedFlipper === 'right' && b.isRightWeaponActive !== undefined ? b.isRightWeaponActive : true)));

                        const hit = (typeof lineIntersectScratch === 'function')
                            ? lineIntersectScratch(lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY, lineB.rootX, lineB.rootY, lineB.tipX, lineB.tipY)
                            : lineIntersect(lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY, lineB.rootX, lineB.rootY, lineB.tipX, lineB.tipY);
                        if (!hit) continue;

                        const sepDx = b.x - a.x;
                        const sepDy = b.y - a.y;
                        const sepLen = Math.max(0.001, Math.sqrt(sepDx * sepDx + sepDy * sepDy));
                        const nx = sepDx / sepLen;
                        const ny = sepDy / sepLen;

                        const massA = (wA.effectiveMass || wA.baseMass || 1.0);
                        const massB = (wB.effectiveMass || wB.baseMass || 1.0);
                        const bodySpdA = Math.sqrt((a.vx || 0) * (a.vx || 0) + (a.vy || 0) * (a.vy || 0));
                        const bodySpdB = Math.sqrt((b.vx || 0) * (b.vx || 0) + (b.vy || 0) * (b.vy || 0));
                        const forceA = (Math.max(60, wA.tipSpeed || 0) + bodySpdA) * massA * (wA.clashForceMult || 1.0);
                        const forceB = (Math.max(60, wB.tipSpeed || 0) + bodySpdB) * massB * (wB.clashForceMult || 1.0);
                        const totalForce = Math.max(1, forceA + forceB);

                        const isHeavyClash = activeA || activeB || bodySpdA > 140 || bodySpdB > 140;
                        const flipStrA = (typeof a.getFlipperStrength === 'function' && wA.attachedFlipper)
                            ? a.getFlipperStrength(wA.attachedFlipper) : ((typeof a.getDensity === 'function') ? a.getDensity() : 1.0);
                        const flipStrB = (typeof b.getFlipperStrength === 'function' && wB.attachedFlipper)
                            ? b.getFlipperStrength(wB.attachedFlipper) : ((typeof b.getDensity === 'function') ? b.getDensity() : 1.0);
                        const musEffA = (typeof a.getFlipperMuscleEfficiency === 'function' && wA.attachedFlipper)
                            ? a.getFlipperMuscleEfficiency(wA.attachedFlipper) : 1.0;
                        const musEffB = (typeof b.getFlipperMuscleEfficiency === 'function' && wB.attachedFlipper)
                            ? b.getFlipperMuscleEfficiency(wB.attachedFlipper) : 1.0;
                        const totFlipStr = Math.max(0.05, flipStrA + flipStrB);
                        const resistA = Math.max(0.25, Math.min(1.0, flipStrB / totFlipStr * 1.15));
                        const resistB = Math.max(0.25, Math.min(1.0, flipStrA / totFlipStr * 1.15));

                        const isDynA = Boolean(wA.isSword || wA.isAxe);
                        const isDynB = Boolean(wB.isSword || wB.isAxe);
                        if (!isHeavyClash) {
                            const cVelA = _getWeaponContactVelocity(a, wA, hit.x, hit.y, _wepContactVelScratch);
                            const cVelB = _getWeaponContactVelocity(b, wB, hit.x, hit.y, _wepContactVelScratchB);
                            const relClose = (cVelA.vx - cVelB.vx) * nx + (cVelA.vy - cVelB.vy) * ny;
                            const stepDt = (typeof dt !== 'undefined' && dt > 0.001 && dt <= 0.05) ? dt : 0.016;
                            const impW = _computeGroundedImpulse(a, b, wA, hit.x, hit.y, nx, ny, cVelA, 0.25, stepDt, _groundedImpScratch);
                            let recoiledA = false;
                            let recoiledB = false;
                            if (impW.jTotal > 0.01) {
                                if (isDynA) {
                                    recoiledA = Math.abs(_applyBladeDynamicRecoil(wA, hit.x, hit.y, -nx * impW.jTotal, -ny * impW.jTotal, 1.0)) > 0.05;
                                    if (typeof a.applyFlipperCollisionTorque === 'function' && wA.attachedFlipper) {
                                        a.applyFlipperCollisionTorque(wA.attachedFlipper, hit.x, hit.y, -nx * impW.jTotal, -ny * impW.jTotal, 0.75);
                                    }
                                } else {
                                    a.vx = (a.vx || 0) - nx * (impW.jTotal * impW.invMassA);
                                    a.vy = (a.vy || 0) - ny * (impW.jTotal * impW.invMassA);
                                }
                                if (isDynB) {
                                    recoiledB = Math.abs(_applyBladeDynamicRecoil(wB, hit.x, hit.y, nx * impW.jTotal, ny * impW.jTotal, 1.0)) > 0.05;
                                    if (typeof b.applyFlipperCollisionTorque === 'function' && wB.attachedFlipper) {
                                        b.applyFlipperCollisionTorque(wB.attachedFlipper, hit.x, hit.y, nx * impW.jTotal, ny * impW.jTotal, 0.75);
                                    }
                                } else {
                                    b.vx = (b.vx || 0) + nx * (impW.jTotal * impW.invMassB);
                                    b.vy = (b.vy || 0) + ny * (impW.jTotal * impW.invMassB);
                                }
                            }
                            let slackSatA = false, pA = resistA * 0.4;
                            if (!wA.isFlail && !recoiledA && typeof wA.applyWristContactDeflection === 'function') {
                                const sA = wA.applyWristContactDeflection(hit.x, hit.y, -nx, -ny, 3.0, Math.max(0, relClose), resistA * 0.55, _wepSlackScratch);
                                slackSatA = sA.slackSaturated;
                                pA = sA.pressure;
                            }
                            let slackSatB = false, pB = resistB * 0.4;
                            if (!wB.isFlail && !recoiledB && typeof wB.applyWristContactDeflection === 'function') {
                                const sB = wB.applyWristContactDeflection(hit.x, hit.y, nx, ny, 3.0, Math.max(0, relClose), resistB * 0.55, _wepSlackScratch);
                                slackSatB = sB.slackSaturated;
                                pB = sB.pressure;
                            }
                            if ((!isDynA || !recoiledA) && (slackSatA || pA > Math.max(0.05, flipStrA * musEffA))) {
                                _registerWeaponFlipperContactBlock(a, wA, hit.x, hit.y, nx, ny, resistA, pA);
                                if (typeof a.applyFlipperCollisionTorque === 'function' && wA.attachedFlipper && relClose > 4) {
                                    const fmA = Math.min(48, relClose * 0.35 + impW.jOverflow * 0.5);
                                    a.applyFlipperCollisionTorque(wA.attachedFlipper, hit.x, hit.y, -nx * fmA, -ny * fmA, 0.75);
                                }
                            }
                            if ((!isDynB || !recoiledB) && (slackSatB || pB > Math.max(0.05, flipStrB * musEffB))) {
                                _registerWeaponFlipperContactBlock(b, wB, hit.x, hit.y, -nx, -ny, resistB, pB);
                                if (typeof b.applyFlipperCollisionTorque === 'function' && wB.attachedFlipper && relClose > 4) {
                                    const fmB = Math.min(48, relClose * 0.35 + impW.jOverflow * 0.5);
                                    b.applyFlipperCollisionTorque(wB.attachedFlipper, hit.x, hit.y, nx * fmB, ny * fmB, 0.75);
                                }
                            }
                            continue;
                        }

                        // Heavy weapon clash: unified two-body rotational impulse with low metallic restitution & rebound cap
                        const gBounceWW = (typeof globalBounce !== 'undefined' ? globalBounce : 1.0);
                        const restA = (typeof wA.clashRestitution === 'number') ? wA.clashRestitution : 0.18;
                        const restB = (typeof wB.clashRestitution === 'number') ? wB.clashRestitution : 0.18;
                        const clashRestWW = Math.max(0.0, Math.min(0.28, 0.5 * (restA + restB) * gBounceWW));
                        const cVelAh = _getWeaponContactVelocity(a, wA, hit.x, hit.y, _wepContactVelScratch);
                        const cVelBh = _getWeaponContactVelocity(b, wB, hit.x, hit.y, _wepContactVelScratchB);
                        const wwImp = _computeTwoBodyClashImpulse(
                            a, wA, b, wB,
                            hit.x, hit.y, nx, ny,
                            cVelAh.vx, cVelAh.vy, cVelBh.vx, cVelBh.vy,
                            clashRestWW, _clashImpScratch
                        );

                        // Phantom multi-frame re-clash guard (parity with tusk-to-tusk combat)
                        const alreadyDazedPairWW = ((a.dazeValue || 0) > 0 || (b.dazeValue || 0) > 0)
                            && (a.tuskClashFxCooldown > 0 && b.tuskClashFxCooldown > 0);
                        if (!a.isDashing && !b.isDashing && (wwImp.closingVn < -5 || alreadyDazedPairWW)) {
                            continue;
                        }

                        // Route weapon clash recoil through damped angular velocity integration (zero 1-frame snap)
                        if (!wA.isFlail) {
                            wA._wristSlackHoldTimer = 0;
                            wA._lastKnockbackWasDynamic = true;
                        }
                        if (!wB.isFlail) {
                            wB._wristSlackHoldTimer = 0;
                            wB._lastKnockbackWasDynamic = true;
                        }
                        _registerWeaponFlipperContactBlock(a, wA, hit.x, hit.y, nx, ny, resistA, Math.min(1.0, resistA));
                        _registerWeaponFlipperContactBlock(b, wB, hit.x, hit.y, -nx, -ny, resistB, Math.min(1.0, resistB));

                        if (typeof wA.canHitTarget === 'function' && !wA.canHitTarget(wB, 0.22)) continue;
                        if (typeof wA.recordHitTarget === 'function') wA.recordHitTarget(wB);
                        if (typeof wB.recordHitTarget === 'function') wB.recordHitTarget(wA);
                        a.tuskClashFxCooldown = 0.35;
                        b.tuskClashFxCooldown = 0.35;

                        const hasDensW = (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled);
                        const bodyMassA = (hasDensW && typeof a.getDensity === 'function') ? a.getDensity() : 1.0;
                        const bodyMassB = (hasDensW && typeof b.getDensity === 'function') ? b.getDensity() : 1.0;
                        const ekA = forceA * bodyMassA;
                        const ekB = forceB * bodyMassB;

                        if (wwImp.jn > 0.01) {
                            const jxWW = nx * wwImp.jn;
                            const jyWW = ny * wwImp.jn;
                            if (!isDynA) {
                                a.vx = (a.vx || 0) + wwImp.dvAx;
                                a.vy = (a.vy || 0) + wwImp.dvAy;
                            }
                            if (!isDynB) {
                                b.vx = (b.vx || 0) + wwImp.dvBx;
                                b.vy = (b.vy || 0) + wwImp.dvBy;
                            }

                            if (typeof wA.applyAngularImpulse === 'function' && Math.abs(wwImp.dOmegaA) > 1e-4 && (!isDynA || Math.abs(wwImp.dOmegaA) >= 0.25)) {
                                wA.applyAngularImpulse(wwImp.dOmegaA, { isStatic: false });
                            } else if (isDynA) {
                                _applyBladeDynamicRecoil(wA, hit.x, hit.y, -jxWW, -jyWW, 1.0);
                            }
                            if (typeof wB.applyAngularImpulse === 'function' && Math.abs(wwImp.dOmegaB) > 1e-4 && (!isDynB || Math.abs(wwImp.dOmegaB) >= 0.25)) {
                                wB.applyAngularImpulse(wwImp.dOmegaB, { isStatic: false });
                            } else if (isDynB) {
                                _applyBladeDynamicRecoil(wB, hit.x, hit.y, jxWW, jyWW, 1.0);
                            }

                            if (!isDynA && typeof a.applyCollisionTorque === 'function') {
                                a.applyCollisionTorque(hit.x, hit.y, -jxWW, -jyWW, 1.0, 'knockback');
                            }
                            if (!isDynB && typeof b.applyCollisionTorque === 'function') {
                                b.applyCollisionTorque(hit.x, hit.y, jxWW, jyWW, 1.0, 'knockback');
                            }
                            if (typeof a.applyFlipperCollisionTorque === 'function' && wA.attachedFlipper) {
                                a.applyFlipperCollisionTorque(wA.attachedFlipper, hit.x, hit.y, -jxWW, -jyWW, 1.0);
                            }
                            if (typeof b.applyFlipperCollisionTorque === 'function' && wB.attachedFlipper) {
                                b.applyFlipperCollisionTorque(wB.attachedFlipper, hit.x, hit.y, jxWW, jyWW, 1.0);
                            }
                        }

                        // Weapon-to-weapon clashes no longer deplete stamina or deal concussive daze to bearers

                        // Mace / Flail excels at breaking opposing weapons
                        if (typeof wA.applyDurabilityDamage === 'function') {
                            wA.applyDurabilityDamage(10 * (wB.weaponBreakMult || 0.8) * (forceB / totalForce) * 1.6);
                        }
                        if (typeof wB.applyDurabilityDamage === 'function') {
                            wB.applyDurabilityDamage(10 * (wA.weaponBreakMult || 0.8) * (forceA / totalForce) * 1.6);
                        }

                        if (typeof GameEvents !== 'undefined') {
                            GameEvents.emit('weapon:clash', {
                                a, b, weaponA: wA, weaponB: wB,
                                x: hit.x, y: hit.y, forceA, forceB,
                                clashSpeed: Math.max(0, wwImp.closingVn),
                                excessEnergy: wwImp.excessSpd
                            });
                        }
                    }
                }
            }

            // 1b. Held Weapon on A vs Tusk on B (thick capsule + axe head blade, with continuous separation)
            const tuskB = (typeof b.getTuskLine === 'function') ? b.getTuskLine() : null;
            if (tuskB && !tuskB.isDummy) {
                for (let waIdx = 0; waIdx < wCountA; waIdx++) {
                    const wA = _weaponSlotsScratchA[waIdx];
                    const lineA = (typeof wA.getSegmentLine === 'function') ? wA.getSegmentLine(_weaponLineScratchA) : null;
                    if (!lineA) continue;
                    _resolveWeaponVsTusk(a, b, wA, lineA, tuskB);
                }
            }
        }
    }

    // 1c. Held Weapon on B (when i > j order skipped above) vs Tusk on A
    for (let i = 0; i < count; i++) {
        const a = alive[i];
        if (!a || a.isDead || a.isMothership || a.isSquid) continue;
        const tuskA = (typeof a.getTuskLine === 'function') ? a.getTuskLine() : null;
        if (!tuskA || tuskA.isDummy) continue;
        for (let j = i + 1; j < count; j++) {
            const b = alive[j];
            if (!b || b.isDead || b.isMothership || b.isSquid) continue;
            if (b.x - a.x > 480) break;
            if (a.team !== 0 && a.team === b.team) continue;
            if (Math.abs(a.y - b.y) > 480) continue;
            const wCountB = _fillHeldWeapons(b, _weaponSlotsScratchB);
            if (wCountB === 0) continue;
            for (let wbIdx = 0; wbIdx < wCountB; wbIdx++) {
                const wB = _weaponSlotsScratchB[wbIdx];
                const lineB = (typeof wB.getSegmentLine === 'function') ? wB.getSegmentLine(_weaponLineScratchB) : null;
                if (!lineB) continue;
                _resolveWeaponVsTusk(b, a, wB, lineB, tuskA);
            }
        }
    }

    // 2. Held Weapon vs Victim Body (Whales & Squids, BOTH flippers, active strikes AND passive deflection)
    const sqList = (typeof envSquids !== 'undefined' && Array.isArray(envSquids)) ? envSquids : null;
    const totalVictims = sqList ? (count + sqList.length) : count;

    for (let i = 0; i < count; i++) {
        const attacker = alive[i];
        if (!attacker || attacker.isDead || attacker.isMothership || attacker.isSquid) continue;
        const wCount = _fillHeldWeapons(attacker, _weaponSlotsScratchA);
        if (wCount === 0) continue;

        const atkBodySpd = Math.sqrt((attacker.vx || 0) * (attacker.vx || 0) + (attacker.vy || 0) * (attacker.vy || 0));

        for (let wIdx = 0; wIdx < wCount; wIdx++) {
            const weapon = _weaponSlotsScratchA[wIdx];
            const wLine = (typeof weapon.getSegmentLine === 'function') ? weapon.getSegmentLine(_weaponLineScratchA) : null;
            if (!wLine) continue;

            const wTipSpd = weapon.isFlail && weapon.chain ? weapon.chain.getHeadSpeed() : (weapon.tipSpeed || 0);
            const effectiveSpd = Math.max(atkBodySpd, wTipSpd);
            const minSpd = weapon.minStrikeSpeed || 70;
            const isFlipperActive = (typeof weapon._isArmActiveForCarrier === 'function')
                ? Boolean(weapon._isArmActiveForCarrier(attacker))
                : Boolean(attacker.isWeaponActive && !attacker.isShieldRaised
                    && ((weapon.attachedFlipper === 'left' && attacker.isLeftWeaponActive !== undefined) ? attacker.isLeftWeaponActive
                        : ((weapon.attachedFlipper === 'right' && attacker.isRightWeaponActive !== undefined) ? attacker.isRightWeaponActive : true)));
            const isActiveMelee = Boolean(isFlipperActive && !weapon.isThrownWeapon);
            const canDealStrikeDamage = isActiveMelee && (effectiveSpd >= minSpd || attacker.isDashing);
            const canDealJabDamage = isFlipperActive && Boolean(weapon.isThrownWeapon) && (effectiveSpd >= Math.max(115, minSpd * 1.4) || attacker.isDashing);

            const pad = Math.max(weapon.aoeRadius || 0, wLine.radius || 10);
            const wMinX = Math.min(wLine.rootX, wLine.tipX) - pad;
            const wMaxX = Math.max(wLine.rootX, wLine.tipX) + pad;
            const wMinY = Math.min(wLine.rootY, wLine.tipY) - pad;
            const wMaxY = Math.max(wLine.rootY, wLine.tipY) + pad;

            for (let j = 0; j < totalVictims; j++) {
                const victim = (j < count) ? alive[j] : sqList[j - count];
                if (!victim || victim === attacker || victim.isDead) continue;
                if (attacker.team !== 0 && attacker.team === victim.team) continue;
                if (Math.abs(attacker.x - victim.x) > 380 || Math.abs(attacker.y - victim.y) > 380) continue;
                if (victim._bbMinX !== undefined) {
                    if (wMaxX < victim._bbMinX || wMinX > victim._bbMaxX || wMaxY < victim._bbMinY || wMinY > victim._bbMaxY) continue;
                }

                const nodes = (victim.isSquid && victim.mantleNodes && victim.mantleNodes.length > 0) ? victim.mantleNodes : victim.nodes;
                if (!nodes || nodes.length === 0) continue;

                // Mace / Flail strictly uses Matter.js head body radius & cannot slash/bash head-on (but still deflects physically!)
                let hitSegIndex = -1;
                let bestHitDistSq = Infinity;
                let hitCount = 0;
                let primaryHitX = wLine.tipX;
                let primaryHitY = wLine.tipY;
                let flailHeadOnBlocked = false;
                _hitNodeStamp++;
                if (_hitNodeStamp > 1073741824) {
                    _hitNodeStamp = 1;
                    _hitNodeSeenScratch.fill(0);
                }
                const curStamp = _hitNodeStamp;

                if (weapon.isFlail && weapon.chain && weapon.chain.headBody) {
                    const head = weapon.chain.headBody.position;
                    const headR = weapon.chain.headBody.circleRadius || weapon.radius || 13.5;
                    const aoeR = Math.max(headR, weapon.aoeRadius || 42);
                    const headDx = head.x - attacker.x;
                    const headDy = head.y - attacker.y;
                    const headDist = Math.sqrt(headDx * headDx + headDy * headDy);
                    const afx = Math.cos(attacker.angle || 0);
                    const afy = Math.sin(attacker.angle || 0);
                    const headOnDot = headDist > 0.001 ? ((headDx / headDist) * afx + (headDy / headDist) * afy) : 1.0;

                    const hvx = weapon.chain.headBody.velocity.x || 0;
                    const hvy = weapon.chain.headBody.velocity.y || 0;
                    const latWhip = Math.abs(hvx * -afy + hvy * afx);
                    flailHeadOnBlocked = (headOnDot > 0.72 && latWhip < 95);

                    const queryR = flailHeadOnBlocked ? headR : aoeR;
                    for (let s = 0; s < nodes.length; s++) {
                        const nd = nodes[s];
                        const r = (nd.radius || 14) + queryR;
                        const dx = nd.x - head.x;
                        const dy = nd.y - head.y;
                        const dSq = dx * dx + dy * dy;
                        if (dSq <= r * r) {
                            if (dSq < bestHitDistSq) {
                                bestHitDistSq = dSq;
                                hitSegIndex = s;
                                primaryHitX = head.x;
                                primaryHitY = head.y;
                            }
                            if (hitCount < 64 && s < 64 && _hitNodeSeenScratch[s] !== curStamp) {
                                _hitNodeSeenScratch[s] = curStamp;
                                _hitNodeDistSqScratch[hitCount] = dSq;
                                _hitNodeIdxScratch[hitCount++] = s;
                            }
                        }
                    }
                    if (hitSegIndex !== -1 && flailHeadOnBlocked) {
                        // Solid physical deflection only — no head-on slash/bash damage for Mace / Flail
                        const nd = nodes[hitSegIndex];
                        const dx = head.x - nd.x;
                        const dy = head.y - nd.y;
                        const d = Math.sqrt(dx * dx + dy * dy);
                        const minR = (nd.radius || 14) + headR;
                        if (d > 0.001 && d < minR) {
                            const push = (minR - d) / d;
                            head.x += dx * push * 0.7;
                            head.y += dy * push * 0.7;
                            weapon.chain.headBody.x = head.x;
                            weapon.chain.headBody.y = head.y;
                        }
                        _applyWeaponSolidDeflection(attacker, victim, primaryHitX, primaryHitY, nd, wLine, weapon, 0.75);
                        continue;
                    }
                } else {
                    // Rigid flipper weapons (Sword 75%, Axe 66%, Trident 62%, Javelin 66%)
                    for (let s = 0; s < nodes.length; s++) {
                        const nd = nodes[s];
                        const r = (nd.radius || 14) + (wLine.radius || 8);
                        _closestPointOnSeg(nd.x, nd.y, wLine.rootX, wLine.rootY, wLine.tipX, wLine.tipY, _closestSegScratch);
                        const dSq = _closestSegScratch.dSq;
                        if (dSq <= r * r) {
                            if (dSq < bestHitDistSq) {
                                bestHitDistSq = dSq;
                                hitSegIndex = s;
                                primaryHitX = _closestSegScratch.x;
                                primaryHitY = _closestSegScratch.y;
                            }
                            if (hitCount < 64 && s < 64 && _hitNodeSeenScratch[s] !== curStamp) {
                                _hitNodeSeenScratch[s] = curStamp;
                                _hitNodeDistSqScratch[hitCount] = dSq;
                                _hitNodeIdxScratch[hitCount++] = s;
                            }
                        }
                    }
                }

                if (hitSegIndex === -1 || hitCount === 0) continue;

                // Active-Flipper Damage Gate: unactivated held weapons may still physically deflect/yield
                // with wrist slack, but never deal HP damage, enter sword slice clip-through, or sever segments.
                if (!isFlipperActive) {
                    _applyWeaponSolidDeflection(attacker, victim, primaryHitX, primaryHitY, nodes[hitSegIndex], wLine, weapon, 0.55);
                    continue;
                }

                // Passive / slow contact or held weapon touching another entity: ALWAYS deflect physically unless sword is actively slicing this segment!
                if (!canDealStrikeDamage && !canDealJabDamage) {
                    if (!_trySwordSliceDeflectionBypass(attacker, victim, primaryHitX, primaryHitY, nodes, hitSegIndex, wLine, weapon)) {
                        _applyWeaponSolidDeflection(attacker, victim, primaryHitX, primaryHitY, nodes[hitSegIndex], wLine, weapon, 0.55);
                    }
                    continue;
                }

                // Unified 80 ms contact & counter-hit buffer (parity with tusk-to-body combat):
                // Blocks non-high-velocity return hits for 80 ms after the opponent touched/hit you.
                const _profW = (typeof Narwhal !== 'undefined' && Narwhal.TUSK_WEAPON_PROFILE) ? Narwhal.TUSK_WEAPON_PROFILE : null;
                const gSpeedWBuf = (typeof globalBaseSpeed !== 'undefined' && globalBaseSpeed > 0) ? globalBaseSpeed : 1.0;
                const highVelThreshW = (_profW ? _profW.highVelocityCounterSpeed : 380) * gSpeedWBuf;
                const counterBufSecW = _profW ? _profW.counterHitBufferSec : 0.08;
                const isHighVelocityWepHit = Boolean((attacker.isDashing && effectiveSpd >= highVelThreshW * 0.85) || effectiveSpd >= highVelThreshW);
                if (!victim.isSquid && !isHighVelocityWepHit && typeof attacker.isCounterHitLockedBy === 'function' && attacker.isCounterHitLockedBy(victim)) {
                    if (!_trySwordSliceDeflectionBypass(attacker, victim, primaryHitX, primaryHitY, nodes, hitSegIndex, wLine, weapon)) {
                        _applyWeaponSolidDeflection(attacker, victim, primaryHitX, primaryHitY, nodes[hitSegIndex], wLine, weapon, 0.55);
                    }
                    continue;
                }

                if (typeof weapon.canHitTarget === 'function' && !weapon.canHitTarget(victim, 0.28)) {
                    if (!_trySwordSliceDeflectionBypass(attacker, victim, primaryHitX, primaryHitY, nodes, hitSegIndex, wLine, weapon)) {
                        _applyWeaponSolidDeflection(attacker, victim, primaryHitX, primaryHitY, nodes[hitSegIndex], wLine, weapon, 0.45);
                    }
                    continue;
                }
                if (typeof weapon.recordHitTarget === 'function') weapon.recordHitTarget(victim);

                // Continuity with tusk-to-body combat: honor protection, invulnerability/grace, and Dodgeball rules
                if (!victim.isSquid) {
                    if (victim.protectionTimer > 0) {
                        _applyWeaponSolidDeflection(attacker, victim, primaryHitX, primaryHitY, nodes[hitSegIndex], wLine, weapon, 0.45);
                        if (typeof sfx !== 'undefined' && sfx && typeof sfx.playProtectionDeflectAt === 'function') {
                            sfx.playProtectionDeflectAt(primaryHitX, primaryHitY);
                        }
                        continue;
                    }
                    const isVictimInvuln = (victim.invulnTimer > 0) || (victim.hitGraceTimer > 0)
                        || (victim.isPlayer && ((typeof cheatInvincible !== 'undefined' && cheatInvincible) || (typeof isSettingsOpen === 'function' && isSettingsOpen())));
                    if (isVictimInvuln) {
                        _applyWeaponSolidDeflection(attacker, victim, primaryHitX, primaryHitY, nodes[hitSegIndex], wLine, weapon, 0.65);
                        if (typeof sfx !== 'undefined' && sfx && typeof sfx.playProtectionDeflectAt === 'function') {
                            sfx.playProtectionDeflectAt(primaryHitX, primaryHitY);
                        }
                        continue;
                    }
                    const isDodgeballPair = (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL')
                        || Boolean((attacker.isDodgeballAI || attacker.jerseyNumber) && (victim.isDodgeballAI || victim.jerseyNumber));
                    if (isDodgeballPair) {
                        _applyWeaponSolidDeflection(attacker, victim, primaryHitX, primaryHitY, nodes[hitSegIndex], wLine, weapon, 0.90);
                        continue;
                    }
                }

                // Passive fast lunge / held trident or javelin jab collision (deals solid knockback + moderate jab damage)
                if (canDealJabDamage) {
                    _applyWeaponSolidDeflection(attacker, victim, primaryHitX, primaryHitY, nodes[hitSegIndex], wLine, weapon, 1.0);
                    // Battle axe cannot deal damage on a straight-on poke/lunge — must be a sideways edge swing
                    if (weapon.isAxe && !_isAxeSidewaysHit(attacker, victim, weapon, wLine, 85)) {
                        continue;
                    }
                    if (!victim.isSquid && typeof victim.recordCounterHitLock === 'function') {
                        victim.recordCounterHitLock(attacker, counterBufSecW);
                    }
                    const massFavor = weapon.combatMassFavor || 1.0;
                    const jabDmg = (weapon.stabBaseDamage || weapon.baseDamage || 30) * 0.42 * Math.min(1.3, effectiveSpd / 320) * massFavor;
                    let jabArmorHit = false;
                    if (victim.isSquid && typeof killSquidWithTusk === 'function') {
                        killSquidWithTusk(victim, attacker);
                    } else if (typeof victim.applySegmentDamage === 'function') {
                        let effJabDmg = jabDmg;
                        if (_getSegmentArmorHp(victim, hitSegIndex) > 0) {
                            const jabARes = _applyArmorHitDamage(victim, hitSegIndex, jabDmg, weapon.armorBreakMult || 0.80, weapon.armorDamageMult || 0.55);
                            jabArmorHit = jabARes.hit;
                            effJabDmg = jabARes.overflow;
                        }
                        if (typeof weapon.applyDurabilityDamage === 'function') {
                            weapon.applyDurabilityDamage(Math.max(1.5, jabDmg * 0.08));
                        }
                        if (effJabDmg > 0) {
                            const res = victim.applySegmentDamage(hitSegIndex, effJabDmg);
                            if (res && res.depleted && !victim.isDead) {
                                _severDepletedSegmentNoFx(attacker, victim, hitSegIndex, wLine.dirX, wLine.dirY);
                            }
                        }
                    }
                    if (typeof victim.triggerReflexBlink === 'function') victim.triggerReflexBlink(0.18);
                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('weapon:hit', {
                            weapon,
                            weaponType: weapon.weaponType,
                            attacker,
                            victim,
                            strikeKind: weapon.isThrownWeapon ? 'thrown_weapon_jab' : 'passive_lunge_hit',
                            hitCount: 1,
                            damageDealt: jabDmg,
                            shieldBlocked: false,
                            shieldBypassed: false,
                            armorHit: jabArmorHit
                        });
                    }
                    continue;
                }

                // Active Squid Strike
                if (victim.isSquid) {
                    _applyWeaponSolidDeflection(attacker, victim, primaryHitX, primaryHitY, nodes[hitSegIndex], wLine, weapon, 1.15);
                    if (weapon.isAxe && !_isAxeSidewaysHit(attacker, victim, weapon, wLine, 60)) {
                        continue;
                    }
                    if (typeof killSquidWithTusk === 'function') {
                        killSquidWithTusk(victim, attacker);
                    } else {
                        victim.isDead = true;
                    }
                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('weapon:hit', {
                            weapon,
                            weaponType: weapon.weaponType,
                            attacker,
                            victim,
                            strikeKind: 'squid_strike',
                            hitCount,
                            damageDealt: 100,
                            shieldBlocked: false,
                            shieldBypassed: false,
                            armorHit: false
                        });
                    }
                    continue;
                }

                const massFavor = weapon.combatMassFavor || 1.0;
                const segArmorHp = _getSegmentArmorHp(victim, hitSegIndex);
                const hasArmor = segArmorHp > 0;
                let hitArmorAbsorbed = false;
                const victimActiveShield = _getActiveBlockingShield(victim);
                const shieldBlocked = _isWeaponBlockedByShield(attacker, victim, weapon, primaryHitX, primaryHitY,
                    weapon.isFlail && weapon.chain ? weapon.chain.headBody.position.x : undefined,
                    weapon.isFlail && weapon.chain ? weapon.chain.headBody.position.y : undefined);
                const shieldBypassed = Boolean(victimActiveShield && !shieldBlocked);

                // Milestone 6: 120 ms Shield Parry — zero stamina/HP damage to defender, 80% force reflected back to attacker
                if (shieldBlocked && victimActiveShield && (typeof victimActiveShield.isParryActive === 'function' ? victimActiveShield.isParryActive() : ((victimActiveShield.parryTimer || 0) > 0))) {
                    const pKbEst = (145 + Math.min(340, effectiveSpd * 0.45)) * (weapon.knockbackMult || 1.0) * massFavor;
                    const pDx = attacker.x - victim.x;
                    const pDy = attacker.y - victim.y;
                    const pDl = Math.sqrt(pDx * pDx + pDy * pDy);
                    const pNx = pDl > 0.001 ? pDx / pDl : -wLine.dirX;
                    const pNy = pDl > 0.001 ? pDy / pDl : -wLine.dirY;
                    _resolveShieldParry(victim, attacker, victimActiveShield, pKbEst, pNx, pNy, primaryHitX, primaryHitY, weapon);
                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('weapon:hit', {
                            weapon,
                            weaponType: weapon.weaponType,
                            attacker,
                            victim,
                            strikeKind: 'shield_parried',
                            hitCount,
                            damageDealt: 0,
                            blowStrength: 0,
                            neighborSegmentsHit: 0,
                            sliceClipFraction: 0,
                            shieldBlocked: true,
                            shieldParried: true,
                            shieldBypassed: false,
                            armorHit: hasArmor
                        });
                    }
                    continue;
                }

                // Classify head-on stab vs slash/slice vs clash using normalized blow strength s in [0, 1]
                let segDirX = Math.cos(victim.angle || 0);
                let segDirY = Math.sin(victim.angle || 0);
                if (nodes.length >= 2) {
                    const sA = nodes[Math.min(hitSegIndex, nodes.length - 2)];
                    const sB = nodes[Math.min(hitSegIndex + 1, nodes.length - 1)];
                    if (sA && sB) {
                        const sdLen = Math.sqrt((sB.x - sA.x) * (sB.x - sA.x) + (sB.y - sA.y) * (sB.y - sA.y)) || 1;
                        segDirX = (sB.x - sA.x) / sdLen;
                        segDirY = (sB.y - sA.y) / sdLen;
                    }
                }
                const gSpeedW = (typeof globalBaseSpeed !== 'undefined' && globalBaseSpeed > 0) ? globalBaseSpeed : 1.0;
                const minAngleRadW = ((typeof advMinSliceAngleDeg !== 'undefined' ? advMinSliceAngleDeg : 25) * Math.PI) / 180;
                const absDot = Math.abs(wLine.dirX * segDirX + wLine.dirY * segDirY);
                const strikeAngleW = Math.acos(Math.min(1, absDot));
                const wepCV = _getWeaponContactVelocity(attacker, weapon, primaryHitX, primaryHitY, _wepContactVelScratch);
                const relVxW = wepCV.vx - (victim.vx || 0);
                const relVyW = wepCV.vy - (victim.vy || 0);
                const bladePx = -wLine.dirY;
                const bladePy = wLine.dirX;
                const tipRvxW = (Number.isFinite(weapon.tipVx) ? weapon.tipVx : wepCV.vx) - (victim.vx || 0);
                const tipRvyW = (Number.isFinite(weapon.tipVy) ? weapon.tipVy : wepCV.vy) - (victim.vy || 0);
                const vEffSlash = Math.max(
                    Math.abs(relVxW * bladePx + relVyW * bladePy),
                    Math.abs(tipRvxW * bladePx + tipRvyW * bladePy)
                );
                const vEffStab = Math.max(
                    Math.max(0, relVxW * wLine.dirX + relVyW * wLine.dirY),
                    Math.max(0, (attacker.vx || 0) * wLine.dirX + (attacker.vy || 0) * wLine.dirY)
                );
                const vEffClash = Math.max(Math.sqrt(relVxW * relVxW + relVyW * relVyW), effectiveSpd);

                // Matches tusk-to-body combat: landing a weapon strike on a whale body does NOT drain attacker stamina.
                // Record 80 ms counter-hit buffer on unblocked hits (parity with tusk-to-body combat).
                if (!shieldBlocked && typeof victim.recordCounterHitLock === 'function') {
                    victim.recordCounterHitLock(attacker, counterBufSecW);
                }
                // Stamina is only spent when losing a clash/parry (or via active hold drain configured per weapon).
                let damageDealt = 0;
                let earliestDepletedIdx = -1;
                let strikeKind = 'slash';
                let blowStrength = 0;
                let enteredSlice = false;
                let neighborSegmentsHit = 0;
                const totalNodes = nodes.length;

                if (weapon.isSword) {
                    if (shieldBlocked || hasArmor) {
                        // Shield blocks and armor clumps route through existing mitigation/deflection pipelines
                        const slashMinDmgS = (weapon.slashDmgMin !== undefined) ? weapon.slashDmgMin : (weapon.slashBaseDamage || 30);
                        const slashMaxDmgS = (weapon.slashDmgMax !== undefined) ? weapon.slashDmgMax : (weapon.slashMaxDamage || 70);
                        const slashMinSpdS = (weapon.slashSpeedMin !== undefined ? weapon.slashSpeedMin : 110) * gSpeedW;
                        const slashMaxSpdS = Math.max(slashMinSpdS + 1, (weapon.slashSpeedMax !== undefined ? weapon.slashSpeedMax : 680) * gSpeedW);
                        blowStrength = _computeBlowStrength(Math.max(vEffSlash, effectiveSpd), slashMinSpdS, slashMaxSpdS);
                        let dmg = (slashMinDmgS + (slashMaxDmgS - slashMinDmgS) * blowStrength) * massFavor;
                        if (shieldBlocked) {
                            dmg *= (weapon.shieldDamageMult || 0.50);
                            if (victim.heldShield && typeof victim.heldShield.applyDurabilityDamage === 'function') {
                                victim.heldShield.applyDurabilityDamage(Math.max(4, dmg * (weapon.shieldBreakMult || 0.45)));
                            }
                            if (typeof weapon.applyDurabilityDamage === 'function') {
                                weapon.applyDurabilityDamage(Math.max(1.5, dmg * 0.08));
                            }
                            strikeKind = 'shield_blocked';
                            if (typeof victim.applySegmentDamage === 'function' && dmg > 0 && (!victim.heldShield || victim.heldShield.isBroken)) {
                                const res = victim.applySegmentDamage(hitSegIndex, dmg);
                                damageDealt += dmg;
                                if (res && res.depleted) earliestDepletedIdx = hitSegIndex;
                            }
                        } else {
                            // Milestone 7: Armor blocks sword impale instant-kills and absorbs damage (sword = low/resistant mult)
                            const aResS = _applyArmorHitDamage(victim, hitSegIndex, dmg, weapon.armorBreakMult || 0.45, weapon.armorDamageMult || 0.55);
                            hitArmorAbsorbed = aResS.hit;
                            damageDealt += aResS.absorbed;
                            if (typeof weapon.applyDurabilityDamage === 'function') {
                                weapon.applyDurabilityDamage(Math.max(2.0, dmg * 0.12));
                            }
                            strikeKind = 'armor_hit';
                            if (aResS.overflow > 0 && typeof victim.applySegmentDamage === 'function') {
                                const res = victim.applySegmentDamage(hitSegIndex, aResS.overflow);
                                damageDealt += aResS.overflow;
                                if (res && res.depleted) earliestDepletedIdx = hitSegIndex;
                            }
                        }
                    } else {
                        // Bare flesh sword equations: Stab [50..150], Clash [20..50], Slash [30..70] + 0.5x single neighbor + Slice clip
                        const _profSW = (typeof Narwhal !== 'undefined' && Narwhal.TUSK_WEAPON_PROFILE) ? Narwhal.TUSK_WEAPON_PROFILE : null;
                        const sliceThreshBase = (typeof sliceSpeedThresholdSetting !== 'undefined' ? sliceSpeedThresholdSetting : 220) * gSpeedW;
                        const stabImpaleThresh = Math.max(sliceThreshBase * 0.85, (weapon.impaleSpeedThreshold || (_profSW ? _profSW.impaleSpeedThreshold : 190)) * gSpeedW);
                        const isSwordRotWhip = Math.abs(weapon.swingAngVel || 0) >= 2.7 || Math.abs(attacker.angularVelocity || 0) >= 2.7;
                        const vSliceMin = (weapon.sliceMinSpeed !== undefined ? weapon.sliceMinSpeed : 110) * gSpeedW;
                        const isDirectStab = Boolean(
                            weapon.canImpale
                            && strikeAngleW >= minAngleRadW
                            && absDot <= 0.55
                            && !isSwordRotWhip
                            && ((vEffStab >= stabImpaleThresh && vEffStab >= vEffSlash) || (attacker.isDashing && vEffStab >= vEffSlash))
                        );

                        if (isDirectStab) {
                            strikeKind = 'sword_stab';
                            const stabMinSpd = (weapon.stabSpeedMin !== undefined ? weapon.stabSpeedMin : stabImpaleThresh) * gSpeedW;
                            const stabMaxSpd = Math.max(stabMinSpd + 1, (weapon.stabSpeedMax !== undefined ? weapon.stabSpeedMax : 680) * gSpeedW);
                            const stabMinDmg = (weapon.stabDmgMin !== undefined) ? weapon.stabDmgMin : 50;
                            const stabMaxDmg = (weapon.stabDmgMax !== undefined) ? weapon.stabDmgMax : 150;
                            blowStrength = _computeBlowStrength(vEffStab, stabMinSpd, stabMaxSpd);
                            const stabDmg = stabMinDmg + (stabMaxDmg - stabMinDmg) * blowStrength;
                            if (typeof victim.applySegmentDamage === 'function') {
                                const res = victim.applySegmentDamage(hitSegIndex, stabDmg);
                                damageDealt += stabDmg;
                                if (res && res.depleted) earliestDepletedIdx = hitSegIndex;
                            }
                        } else if (strikeAngleW >= minAngleRadW && vEffSlash >= vSliceMin) {
                            const slashMinSpd = (weapon.slashSpeedMin !== undefined ? weapon.slashSpeedMin : vSliceMin) * gSpeedW;
                            const slashMaxSpd = Math.max(slashMinSpd + 1, (weapon.slashSpeedMax !== undefined ? weapon.slashSpeedMax : 680) * gSpeedW);
                            const sSlice = _computeBlowStrength(vEffSlash, slashMinSpd, slashMaxSpd);
                            const minSliceStr = (weapon.sliceMinStrength !== undefined) ? weapon.sliceMinStrength : 0.0;
                            if (sSlice >= minSliceStr) {
                                strikeKind = 'sword_slash';
                                blowStrength = sSlice;
                                const slashMinDmg = (weapon.slashDmgMin !== undefined) ? weapon.slashDmgMin : 30;
                                const slashMaxDmg = (weapon.slashDmgMax !== undefined) ? weapon.slashDmgMax : 70;
                                const nbMult = (weapon.slashNeighborMult !== undefined) ? weapon.slashNeighborMult : 0.5;
                                const slashDmg = slashMinDmg + (slashMaxDmg - slashMinDmg) * sSlice;
                                const primaryCount = _pickClosestPrimarySegments(hitCount, 2, _primarySegsScratch, _primaryDistSqScratch);
                                let sliceSegCount = 0;

                                if (typeof victim.applySegmentDamage === 'function') {
                                    for (let p = 0; p < primaryCount; p++) {
                                        const sIdx = _primarySegsScratch[p];
                                        const res = victim.applySegmentDamage(sIdx, slashDmg);
                                        damageDealt += slashDmg;
                                        if (res && res.depleted && (earliestDepletedIdx === -1 || sIdx < earliestDepletedIdx)) {
                                            earliestDepletedIdx = sIdx;
                                        }
                                        if (sliceSegCount < _sliceSegsScratch.length) _sliceSegsScratch[sliceSegCount++] = sIdx;
                                    }
                                    // Neighbor splash: at most 1 closest valid adjacent segment NOT already in primary
                                    const nbCount = _collectAdjacentNonPrimaryNeighbors(
                                        _primarySegsScratch, primaryCount, totalNodes, nodes,
                                        primaryHitX, primaryHitY, _neighborCandScratch, _neighborDistSqScratch
                                    );
                                    if (nbCount > 0) {
                                        const nbIdx = _neighborCandScratch[0];
                                        const nbDmg = slashDmg * nbMult;
                                        const nbRes = victim.applySegmentDamage(nbIdx, nbDmg);
                                        damageDealt += nbDmg;
                                        neighborSegmentsHit = 1;
                                        if (nbRes && nbRes.depleted && (earliestDepletedIdx === -1 || nbIdx < earliestDepletedIdx)) {
                                            earliestDepletedIdx = nbIdx;
                                        }
                                        if (sliceSegCount < _sliceSegsScratch.length) _sliceSegsScratch[sliceSegCount++] = nbIdx;
                                    }
                                }

                                // Enter Sword Slice Clip-Through State: clipFraction in [1/6, 1/2]
                                if (sliceSegCount > 0 && typeof weapon.startSlice === 'function') {
                                    const cMin = (weapon.sliceClipMin !== undefined) ? weapon.sliceClipMin : (1 / 6);
                                    const cMax = (weapon.sliceClipMax !== undefined) ? weapon.sliceClipMax : (1 / 2);
                                    const clipFrac = cMin + (cMax - cMin) * sSlice;
                                    const dMin = (weapon.sliceDurationMin !== undefined) ? weapon.sliceDurationMin : 0.08;
                                    const dMax = (weapon.sliceDurationMax !== undefined) ? weapon.sliceDurationMax : 0.18;
                                    const sliceDur = dMin + (dMax - dMin) * sSlice;
                                    const primaryNd = nodes[hitSegIndex];
                                    const ndx = (primaryNd ? primaryNd.x : victim.x) - primaryHitX;
                                    const ndy = (primaryNd ? primaryNd.y : victim.y) - primaryHitY;
                                    const ndl = Math.sqrt(ndx * ndx + ndy * ndy) || 1;
                                    enteredSlice = weapon.startSlice(
                                        victim, _sliceSegsScratch, sliceSegCount, clipFrac, sliceDur,
                                        primaryHitX, primaryHitY, ndx / ndl, ndy / ndl
                                    );
                                }
                            } else {
                                // Below minimum slice strength -> clash
                                strikeKind = 'sword_clash';
                                const clashMinSpd = (weapon.clashSpeedMin !== undefined ? weapon.clashSpeedMin : 70) * gSpeedW;
                                const clashMaxSpd = Math.max(clashMinSpd + 1, (weapon.clashSpeedMax !== undefined ? weapon.clashSpeedMax : 520) * gSpeedW);
                                const clashMinDmg = (weapon.clashDmgMin !== undefined) ? weapon.clashDmgMin : 20;
                                const clashMaxDmg = (weapon.clashDmgMax !== undefined) ? weapon.clashDmgMax : 50;
                                blowStrength = _computeBlowStrength(vEffClash, clashMinSpd, clashMaxSpd);
                                const clashDmg = clashMinDmg + (clashMaxDmg - clashMinDmg) * blowStrength;
                                const primaryCount = _pickClosestPrimarySegments(hitCount, 2, _primarySegsScratch, _primaryDistSqScratch);
                                if (typeof victim.applySegmentDamage === 'function') {
                                    for (let p = 0; p < primaryCount; p++) {
                                        const sIdx = _primarySegsScratch[p];
                                        const res = victim.applySegmentDamage(sIdx, clashDmg);
                                        damageDealt += clashDmg;
                                        if (res && res.depleted && (earliestDepletedIdx === -1 || sIdx < earliestDepletedIdx)) {
                                            earliestDepletedIdx = sIdx;
                                        }
                                    }
                                }
                            }
                        } else {
                            // Sword Clash [20..50 HP] strictly to the 1 or 2 directly struck segments, ZERO neighbor splash
                            strikeKind = 'sword_clash';
                            const clashMinSpd = (weapon.clashSpeedMin !== undefined ? weapon.clashSpeedMin : 70) * gSpeedW;
                            const clashMaxSpd = Math.max(clashMinSpd + 1, (weapon.clashSpeedMax !== undefined ? weapon.clashSpeedMax : 520) * gSpeedW);
                            const clashMinDmg = (weapon.clashDmgMin !== undefined) ? weapon.clashDmgMin : 20;
                            const clashMaxDmg = (weapon.clashDmgMax !== undefined) ? weapon.clashDmgMax : 50;
                            blowStrength = _computeBlowStrength(vEffClash, clashMinSpd, clashMaxSpd);
                            const clashDmg = clashMinDmg + (clashMaxDmg - clashMinDmg) * blowStrength;
                            const primaryCount = _pickClosestPrimarySegments(hitCount, 2, _primarySegsScratch, _primaryDistSqScratch);
                            if (typeof victim.applySegmentDamage === 'function') {
                                for (let p = 0; p < primaryCount; p++) {
                                    const sIdx = _primarySegsScratch[p];
                                    const res = victim.applySegmentDamage(sIdx, clashDmg);
                                    damageDealt += clashDmg;
                                    if (res && res.depleted && (earliestDepletedIdx === -1 || sIdx < earliestDepletedIdx)) {
                                        earliestDepletedIdx = sIdx;
                                    }
                                }
                            }
                        }
                    }
                } else if (weapon.isAxe) {
                    const isSidewaysHit = _isAxeSidewaysHit(attacker, victim, weapon, wLine, 60);
                    if (!isSidewaysHit) {
                        // Straight-on axe hit deals zero damage — solid physical deflection only
                        _applyWeaponSolidDeflection(attacker, victim, primaryHitX, primaryHitY, nodes[hitSegIndex], wLine, weapon, 0.85);
                        strikeKind = 'axe_straight_on_no_dmg';
                        damageDealt = 0;
                    } else {
                        // Axe slash/cleave shares sword tangential blow strength pathway: [40..150 HP]
                        const axeMinSpd = (weapon.slashSpeedMin !== undefined ? weapon.slashSpeedMin : 85) * gSpeedW;
                        const axeMaxSpd = Math.max(axeMinSpd + 1, (weapon.slashSpeedMax !== undefined ? weapon.slashSpeedMax : 650) * gSpeedW);
                        const axeMinDmg = (weapon.slashDmgMin !== undefined) ? weapon.slashDmgMin : 40;
                        const axeMaxDmg = (weapon.slashDmgMax !== undefined) ? weapon.slashDmgMax : 150;
                        blowStrength = _computeBlowStrength(vEffSlash, axeMinSpd, axeMaxSpd);
                        let dmg = axeMinDmg + (axeMaxDmg - axeMinDmg) * blowStrength;
                        if (shieldBlocked) {
                            dmg = dmg * massFavor * (weapon.shieldDamageMult || 0.85);
                            if (victim.heldShield && typeof victim.heldShield.applyDurabilityDamage === 'function') {
                                victim.heldShield.applyDurabilityDamage(Math.max(6, dmg * (weapon.shieldBreakMult || 1.10)));
                            }
                            if (typeof weapon.applyDurabilityDamage === 'function') {
                                weapon.applyDurabilityDamage(Math.max(1.5, dmg * 0.06));
                            }
                            strikeKind = 'axe_shield_bash';
                            if (typeof victim.applySegmentDamage === 'function' && (!victim.heldShield || victim.heldShield.isBroken)) {
                                const res = victim.applySegmentDamage(hitSegIndex, dmg);
                                damageDealt += dmg;
                                if (res && res.depleted) earliestDepletedIdx = hitSegIndex;
                            }
                        } else if (hasArmor) {
                            // Milestone 7: Axe deals moderate armor damage
                            const axeRawDmg = dmg * massFavor;
                            const aResA = _applyArmorHitDamage(victim, hitSegIndex, axeRawDmg, weapon.armorBreakMult || 1.15, weapon.armorDamageMult || 0.90);
                            hitArmorAbsorbed = aResA.hit;
                            damageDealt += aResA.absorbed;
                            if (typeof weapon.applyDurabilityDamage === 'function') {
                                weapon.applyDurabilityDamage(Math.max(2.0, axeRawDmg * 0.08));
                            }
                            strikeKind = 'axe_armor_bash';
                            if (aResA.overflow > 0 && typeof victim.applySegmentDamage === 'function') {
                                const res = victim.applySegmentDamage(hitSegIndex, aResA.overflow);
                                damageDealt += aResA.overflow;
                                if (res && res.depleted) earliestDepletedIdx = hitSegIndex;
                            }
                        } else {
                            // Bare flesh: 1-2 primary segments + up to 2 adjacent non-primary neighbors (1/4 then 1/8)
                            strikeKind = 'axe_slice';
                            const maxDirect = (weapon.maxDirectSegments !== undefined) ? weapon.maxDirectSegments : 2;
                            const splash1Mult = (weapon.splashFirstMult !== undefined) ? weapon.splashFirstMult : 0.25;
                            const splash2Mult = (weapon.splashSecondMult !== undefined) ? weapon.splashSecondMult : 0.125;
                            const primaryCount = _pickClosestPrimarySegments(hitCount, maxDirect, _primarySegsScratch, _primaryDistSqScratch);
                            const baseDist = (primaryCount > 0) ? Math.sqrt(Math.max(0, _primaryDistSqScratch[0])) : 0;
                            let axeSliceSegCount = 0;

                            if (typeof victim.applySegmentDamage === 'function') {
                                for (let p = 0; p < primaryCount; p++) {
                                    const sIdx = _primarySegsScratch[p];
                                    let pDmg = dmg;
                                    if (p === 1) {
                                        const d2 = Math.sqrt(Math.max(0, _primaryDistSqScratch[1]));
                                        const weight2 = (d2 > 1e-3 && baseDist > 0) ? Math.max(0.55, Math.min(1.0, baseDist / d2)) : 1.0;
                                        pDmg = dmg * weight2;
                                    }
                                    const res = victim.applySegmentDamage(sIdx, pDmg);
                                    damageDealt += pDmg;
                                    if (res && res.depleted && (earliestDepletedIdx === -1 || sIdx < earliestDepletedIdx)) {
                                        earliestDepletedIdx = sIdx;
                                    }
                                    if (axeSliceSegCount < _sliceSegsScratch.length) _sliceSegsScratch[axeSliceSegCount++] = sIdx;
                                }
                                // Neighbor splash transfer: 1st eligible neighbor gets 1/4, 2nd eligible gets 1/8
                                const nbCount = _collectAdjacentNonPrimaryNeighbors(
                                    _primarySegsScratch, primaryCount, totalNodes, nodes,
                                    primaryHitX, primaryHitY, _neighborCandScratch, _neighborDistSqScratch
                                );
                                if (nbCount >= 1) {
                                    const nb1Idx = _neighborCandScratch[0];
                                    const nb1Dmg = dmg * splash1Mult;
                                    const nb1Res = victim.applySegmentDamage(nb1Idx, nb1Dmg);
                                    damageDealt += nb1Dmg;
                                    neighborSegmentsHit++;
                                    if (nb1Res && nb1Res.depleted && (earliestDepletedIdx === -1 || nb1Idx < earliestDepletedIdx)) {
                                        earliestDepletedIdx = nb1Idx;
                                    }
                                    if (axeSliceSegCount < _sliceSegsScratch.length) _sliceSegsScratch[axeSliceSegCount++] = nb1Idx;
                                }
                                if (nbCount >= 2) {
                                    const nb2Idx = _neighborCandScratch[1];
                                    const nb2Dmg = dmg * splash2Mult;
                                    const nb2Res = victim.applySegmentDamage(nb2Idx, nb2Dmg);
                                    damageDealt += nb2Dmg;
                                    neighborSegmentsHit++;
                                    if (nb2Res && nb2Res.depleted && (earliestDepletedIdx === -1 || nb2Idx < earliestDepletedIdx)) {
                                        earliestDepletedIdx = nb2Idx;
                                    }
                                    if (axeSliceSegCount < _sliceSegsScratch.length) _sliceSegsScratch[axeSliceSegCount++] = nb2Idx;
                                }
                            }

                            // Enter half-strength Axe Slice Clip-Through State: clipFraction in [1/12, 1/4]
                            if (axeSliceSegCount > 0 && typeof weapon.startSlice === 'function') {
                                const cMin = (weapon.sliceClipMin !== undefined) ? weapon.sliceClipMin : (1 / 12);
                                const cMax = (weapon.sliceClipMax !== undefined) ? weapon.sliceClipMax : (1 / 4);
                                const clipFrac = cMin + (cMax - cMin) * blowStrength;
                                const dMin = (weapon.sliceDurationMin !== undefined) ? weapon.sliceDurationMin : 0.04;
                                const dMax = (weapon.sliceDurationMax !== undefined) ? weapon.sliceDurationMax : 0.09;
                                const sliceDur = dMin + (dMax - dMin) * blowStrength;
                                const primaryNd = nodes[hitSegIndex];
                                const ndx = (primaryNd ? primaryNd.x : victim.x) - primaryHitX;
                                const ndy = (primaryNd ? primaryNd.y : victim.y) - primaryHitY;
                                const ndl = Math.sqrt(ndx * ndx + ndy * ndy) || 1;
                                enteredSlice = weapon.startSlice(
                                    victim, _sliceSegsScratch, axeSliceSegCount, clipFrac, sliceDur,
                                    primaryHitX, primaryHitY, ndx / ndl, ndy / ndl
                                );
                            }
                        }
                    }
                } else if (weapon.isFlail) {
                    // Mace / Flail: [30..200 HP] scaled strictly by MatterFlailChain.getHeadSpeed()
                    strikeKind = shieldBypassed ? 'flail_shield_bypass' : (shieldBlocked ? 'flail_shield_crush' : 'flail_aoe_crush');
                    const headSpd = (weapon.chain && typeof weapon.chain.getHeadSpeed === 'function')
                        ? weapon.chain.getHeadSpeed()
                        : (weapon.tipSpeed || effectiveSpd);
                    const maceMinSpd = (weapon.hitSpeedMin !== undefined ? weapon.hitSpeedMin : 95) * gSpeedW;
                    const maceMaxSpd = Math.max(maceMinSpd + 1, (weapon.hitSpeedMax !== undefined ? weapon.hitSpeedMax : 680) * gSpeedW);
                    const maceMinDmg = (weapon.hitDmgMin !== undefined) ? weapon.hitDmgMin : 30;
                    const maceMaxDmg = (weapon.hitDmgMax !== undefined) ? weapon.hitDmgMax : 200;
                    const secMult = (weapon.secondaryMult !== undefined) ? weapon.secondaryMult : (1 / 3);
                    blowStrength = _computeBlowStrength(headSpd, maceMinSpd, maceMaxSpd);
                    let unitDmg = maceMinDmg + (maceMaxDmg - maceMinDmg) * blowStrength;
                    if (shieldBlocked && victim.heldShield) {
                        if (typeof victim.heldShield.applyDurabilityDamage === 'function') {
                            victim.heldShield.applyDurabilityDamage(Math.max(10, unitDmg * massFavor * (weapon.shieldBreakMult || 2.35)));
                        }
                        unitDmg *= 0.65;
                    } else if (hasArmor) {
                        // Milestone 7: Mace / Flail deals highest armor vulnerability damage
                        const maceRawDmg = unitDmg * massFavor;
                        const aResM = _applyArmorHitDamage(victim, hitSegIndex, maceRawDmg, weapon.armorBreakMult || 2.15, weapon.armorDamageMult || 1.65);
                        hitArmorAbsorbed = aResM.hit;
                        damageDealt += aResM.absorbed;
                        unitDmg = aResM.overflow;
                    }
                    if (typeof weapon.applyDurabilityDamage === 'function') {
                        weapon.applyDurabilityDamage(Math.max(1.0, (maceMinDmg + (maceMaxDmg - maceMinDmg) * blowStrength) * 0.04));
                    }
                    if (victim.heldWeapon && typeof victim.heldWeapon.applyDurabilityDamage === 'function') {
                        victim.heldWeapon.applyDurabilityDamage((maceMinDmg + (maceMaxDmg - maceMinDmg) * blowStrength) * massFavor * (weapon.weaponBreakMult || 2.25) * 0.45);
                    }

                    // Multi-segment distribution (up to 3 segments): primary = full, up to 2 adjacent = 1/3 each
                    if (typeof victim.applySegmentDamage === 'function' && unitDmg > 0 && !(shieldBlocked && victim.heldShield && !victim.heldShield.isBroken)) {
                        const pRes = victim.applySegmentDamage(hitSegIndex, unitDmg);
                        damageDealt += unitDmg;
                        if (pRes && pRes.depleted && (earliestDepletedIdx === -1 || hitSegIndex < earliestDepletedIdx)) {
                            earliestDepletedIdx = hitSegIndex;
                        }
                        const secDmg = unitDmg * secMult;
                        for (let dir = -1; dir <= 1; dir += 2) {
                            const adjIdx = hitSegIndex + dir;
                            if (adjIdx < 0 || adjIdx >= totalNodes) continue;
                            const sRes = victim.applySegmentDamage(adjIdx, secDmg);
                            damageDealt += secDmg;
                            neighborSegmentsHit++;
                            if (sRes && sRes.depleted && (earliestDepletedIdx === -1 || adjIdx < earliestDepletedIdx)) {
                                earliestDepletedIdx = adjIdx;
                            }
                        }
                    }
                }

                // Milestone 6: Taking hits on raised shields no longer depletes stamina
                if (shieldBlocked && victimActiveShield && strikeKind !== 'axe_straight_on_no_dmg') {
                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('shield:blocked', {
                            defender: victim,
                            attacker,
                            shield: victimActiveShield,
                            kind: weapon.isFlail ? 'mace' : (weapon.isAxe ? 'axe' : 'sword'),
                            staminaDamage: 0,
                            x: primaryHitX,
                            y: primaryHitY
                        });
                    }
                }

                // Apply knockback with Newton's 3rd law recoil, rotational torque & wrist/flipper yield
                const _shieldKbMult = shieldBlocked ? ((typeof SHIELD_CONFIG !== 'undefined' && SHIELD_CONFIG.blockKnockbackMult) ? SHIELD_CONFIG.blockKnockbackMult : 0.40) : 1.0;
                const kbMag = (145 + Math.min(340, effectiveSpd * 0.45)) * (weapon.knockbackMult || 1.0) * massFavor;
                const dX = victim.x - primaryHitX;
                const dY = victim.y - primaryHitY;
                const dL = Math.sqrt(dX * dX + dY * dY);
                const kbNx = dL > 0.001 ? dX / dL : wLine.dirX;
                const kbNy = dL > 0.001 ? dY / dL : wLine.dirY;
                const hasDensHit = (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled);
                const hitMassA = (hasDensHit && typeof attacker.getDensity === 'function') ? Math.max(0.25, attacker.getDensity()) : 1.0;
                const hitMassB = (hasDensHit && typeof victim.getDensity === 'function') ? Math.max(0.25, victim.getDensity()) : 1.0;
                if (!victim.isMothership) {
                    victim.vx = (victim.vx || 0) + kbNx * kbMag * _shieldKbMult;
                    victim.vy = (victim.vy || 0) + kbNy * kbMag * _shieldKbMult;
                }
                const isDynBladeHit = Boolean(weapon.isSword || weapon.isAxe);
                if (weapon.isFlail) {
                    // Only the spiked ball receives recoil knockback on mace-vs-whale strikes — never the wielder
                    const headMass = (weapon.chain && weapon.chain.headBody && weapon.chain.headBody.mass > 0.1)
                        ? weapon.chain.headBody.mass : Math.max(0.5, weapon.effectiveMass || weapon.baseMass || 2.85);
                    const baseRecoil = shieldBlocked ? 0.52 : (hasArmor ? 0.42 : 0.30);
                    const recoilRatio = Math.min(1.6, (hitMassB / headMass) * baseRecoil);
                    const headRecoilMag = kbMag * recoilRatio;
                    _applyFlailHeadRecoil(weapon, -kbNx * headRecoilMag, -kbNy * headRecoilMag);
                } else if (isDynBladeHit) {
                    // Only the Sword/Axe blade & holding flipper receive dynamic proportional recoil — never the wielder torso
                    const wMass = Math.max(0.35, weapon.effectiveMass || weapon.baseMass || 1.0);
                    const baseRecoil = shieldBlocked ? 0.52 : (hasArmor ? 0.42 : (enteredSlice ? 0.12 : 0.30));
                    const recoilRatio = Math.min(1.6, (hitMassB / wMass) * baseRecoil);
                    const bladeRecoilMag = kbMag * recoilRatio * wMass;
                    const forceScale = enteredSlice ? 1.0 : 2.0;
                    _applyBladeDynamicRecoil(weapon, primaryHitX, primaryHitY, -kbNx * bladeRecoilMag, -kbNy * bladeRecoilMag, forceScale);
                    if (weapon.attachedFlipper && typeof attacker.applyFlipperCollisionTorque === 'function') {
                        const flipResist = shieldBlocked ? 1.50 : (hasArmor ? 1.25 : (enteredSlice ? 0.25 : 0.85));
                        const flipForceMag = kbMag * flipResist * 0.55;
                        attacker.applyFlipperCollisionTorque(weapon.attachedFlipper, primaryHitX, primaryHitY, -kbNx * flipForceMag, -kbNy * flipForceMag, 1.0);
                    }
                } else if (!attacker.isMothership) {
                    const baseRecoil = shieldBlocked ? 0.52 : (hasArmor ? 0.42 : (enteredSlice ? 0.12 : 0.30));
                    const recoilRatio = Math.min(1.6, (hitMassB / hitMassA) * baseRecoil);
                    attacker.vx = (attacker.vx || 0) - kbNx * kbMag * recoilRatio;
                    attacker.vy = (attacker.vy || 0) - kbNy * kbMag * recoilRatio;
                }

                if (typeof victim.applyCollisionTorque === 'function') {
                    const rotScale = 2.0 * (weapon.rotationalForceMult || 1.0);
                    victim.applyCollisionTorque(primaryHitX, primaryHitY, kbNx * kbMag, kbNy * kbMag, rotScale, 'knockback');
                }
                // Stage A + B recoil on the attacker's weapon wrist/flipper against body/armor/shield
                // Bypassed on sword/axe/flail (recoil already routed dynamically to the weapon) and on slice entry
                if (weapon.attachedFlipper && !weapon.isFlail && !isDynBladeHit && !enteredSlice) {
                    const resistMult = shieldBlocked ? 1.50 : (hasArmor ? 1.25 : 0.85);
                    let slackHit = _wepSlackScratch;
                    slackHit.slackSaturated = false;
                    slackHit.pressure = Math.min(1.0, resistMult * 0.55);
                    if (typeof weapon.applyWristContactDeflection === 'function') {
                        slackHit = weapon.applyWristContactDeflection(primaryHitX, primaryHitY, -kbNx, -kbNy, 4.0 * resistMult, effectiveSpd, Math.min(1.0, resistMult * 0.65), _wepSlackScratch);
                    }
                    if (typeof attacker.applyFlipperCollisionTorque === 'function' && (slackHit.slackSaturated || shieldBlocked || hasArmor)) {
                        attacker.applyFlipperCollisionTorque(weapon.attachedFlipper, primaryHitX, primaryHitY, -kbNx * kbMag * resistMult * 0.55, -kbNy * kbMag * resistMult * 0.55, 1.0);
                    }
                }
                // Dynamically knock back the victim's flipper if the strike hits near it
                if (typeof victim.applyFlipperCollisionTorque === 'function' && typeof getWhaleFlipperWorldPos === 'function') {
                    for (let fSide = 0; fSide < 2; fSide++) {
                        const sName = fSide === 0 ? 'left' : 'right';
                        const fp = getWhaleFlipperWorldPos(victim, sName, _weaponLineScratchB);
                        const fdx = primaryHitX - fp.x;
                        const fdy = primaryHitY - fp.y;
                        if (fdx * fdx + fdy * fdy <= 48 * 48) {
                            victim.applyFlipperCollisionTorque(sName, primaryHitX, primaryHitY, kbNx * kbMag, kbNy * kbMag, 1.4);
                        }
                    }
                }
                // Milestone 7: Strict Concussive Daze Gating
                // - Hits landing on shields or held weapons deal NO daze to the bearer
                // - ONLY hits landing on armor or the upper body / head deal daze
                const allowDazeTarget = Boolean(!shieldBlocked && (hitArmorAbsorbed || _isUpperBodyOrHeadSegment(victim, hitSegIndex)));
                if (strikeKind !== 'axe_straight_on_no_dmg' && allowDazeTarget) {
                    const rawDaze = Math.min(90, 18 * (weapon.concussiveMult || 1.0));
                    if (typeof victim.addDazeHit === 'function') victim.addDazeHit(rawDaze);
                    else if (typeof victim.addDaze === 'function') victim.addDaze(rawDaze * 0.80);
                }
                if (typeof victim.triggerReflexBlink === 'function') {
                    victim.triggerReflexBlink(0.22);
                }

                if ((weapon.isSword || weapon.isAxe) && (enteredSlice || strikeKind === 'sword_slash' || strikeKind === 'axe_slice')) {
                    const fnSliceFX = (typeof globalThis !== 'undefined' && typeof globalThis.spawnTuskClashStrikeFX === 'function')
                        ? globalThis.spawnTuskClashStrikeFX
                        : (typeof window !== 'undefined' && typeof window.spawnTuskClashStrikeFX === 'function'
                            ? window.spawnTuskClashStrikeFX
                            : (typeof spawnTuskClashStrikeFX === 'function' ? spawnTuskClashStrikeFX : null));
                    if (fnSliceFX) {
                        const hitNodeW = nodes[hitSegIndex];
                        const fxAng = Math.atan2((hitNodeW ? hitNodeW.y : primaryHitY) - attacker.y, (hitNodeW ? hitNodeW.x : primaryHitX) - attacker.x) + Math.PI * 0.5;
                        const pwrScale = Math.max(0.42, Math.min(1.0, 0.42 + 0.58 * Math.max(0, Math.min(1, blowStrength || 0))));
                        const variantRoll = Math.floor(Math.random() * 3);
                        const segCol = (hitNodeW && hitNodeW.color) ? hitNodeW.color : (victim.color || null);
                        fnSliceFX(primaryHitX, primaryHitY, fxAng, Math.max(vEffSlash, effectiveSpd), {
                            fxType: 'slice',
                            variant: variantRoll,
                            powerScale: pwrScale,
                            alphaScale: 0.85,
                            tintColor: segCol,
                            tintStrength: segCol ? 0.25 : 0.0,
                            isSegmentCutFX: true
                        });
                    }
                }

                if (typeof GameEvents !== 'undefined') {
                    GameEvents.emit('weapon:hit', {
                        weapon,
                        weaponType: weapon.weaponType,
                        attacker,
                        victim,
                        strikeKind,
                        hitCount,
                        damageDealt,
                        blowStrength,
                        neighborSegmentsHit,
                        sliceClipFraction: enteredSlice ? weapon.sliceClipFraction : 0,
                        shieldBlocked,
                        shieldBypassed,
                        armorHit: hasArmor
                    });
                }

                if (earliestDepletedIdx !== -1 && !victim.isDead && !(shieldBlocked && !victim.isStaminaExhausted)) {
                    _severDepletedSegmentNoFx(attacker, victim, earliestDepletedIdx, kbNx, kbNy);
                }
            }
        }
    }
}
