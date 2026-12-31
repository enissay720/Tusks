/**
 * js/collisions/collision_combat_helpers.js
 * Shared scratch buffers, contact velocity, impulse physics, seg-seg geometry,
 * weapon-vs-weapon / weapon-vs-tusk helpers, and solid tusk-body collision.
 * Split from js/collisions/collision_combat.js.
 */
const _hitNodeIdxScratch = new Int32Array(64);
const _hitNodeSeenScratch = new Int32Array(64);
const _hitNodeDistSqScratch = new Float32Array(64);
const _primarySegsScratch = new Int32Array(4);
const _primaryDistSqScratch = new Float32Array(4);
const _neighborCandScratch = new Int32Array(8);
const _neighborDistSqScratch = new Float32Array(8);
const _sliceSegsScratch = new Int32Array(4);
const _shieldSliceSegsScratch = new Int32Array([-1]);
const _clashSliceSegsScratch = new Int32Array([-2]);
let _hitNodeStamp = 1;
const _flipperPosScratch = { x: 0, y: 0 };
const _weaponLineScratchA = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 1, dirY: 0, length: 0, radius: 8 };
const _weaponLineScratchB = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 1, dirY: 0, length: 0, radius: 8 };
const _weaponSlotsScratchA = [null, null];
const _weaponSlotsScratchB = [null, null];
const _closestSegScratch = { x: 0, y: 0, dSq: 0 };
const _segSegScratch = { x1: 0, y1: 0, x2: 0, y2: 0, dSq: 0 };
const _wepTuskHitScratch = { x: 0, y: 0, nx: 1, ny: 0, overlap: 0 };
const _wepPrimsScratchA = [
    { x1: 0, y1: 0, x2: 0, y2: 0, r: 6 },
    { x1: 0, y1: 0, x2: 0, y2: 0, r: 6 }
];
const _wepPrimsScratchB = [
    { x1: 0, y1: 0, x2: 0, y2: 0, r: 6 },
    { x1: 0, y1: 0, x2: 0, y2: 0, r: 6 }
];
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

function _fillWeaponCollisionPrims(weapon, line, outPrims) {
    if (weapon.isFlail) {
        const p0 = outPrims[0];
        p0.x1 = line.tipX;
        p0.y1 = line.tipY;
        p0.x2 = line.tipX;
        p0.y2 = line.tipY;
        p0.r = Math.max(10.0, weapon.radius || line.radius || 13.5);
        return 1;
    }
    if (weapon.isAxe) {
        const sc = Math.min(1.54, (weapon.levelScale || 1.0) * 1.10);
        const ux = line.dirX;
        const uy = line.dirY;
        const px = -uy;
        const py = ux;
        const headCX = line.rootX + ux * (line.length * 0.855);
        const headCY = line.rootY + uy * (line.length * 0.855);
        const bladeW = 23.0 * sc;
        const bladeH = 12.2 * sc;
        const p0 = outPrims[0];
        p0.x1 = headCX - px * bladeW;
        p0.y1 = headCY - py * bladeW;
        p0.x2 = headCX + px * bladeW;
        p0.y2 = headCY + py * bladeW;
        p0.r = Math.max(6.0, bladeH * 0.72);
        return 1;
    }
    const p0 = outPrims[0];
    p0.x1 = line.rootX;
    p0.y1 = line.rootY;
    p0.x2 = line.tipX;
    p0.y2 = line.tipY;
    p0.r = Math.max(4.5, (line.radius || 7.5) * 0.65);
    return 1;
}

function _testWeaponVsWeapon(wA, lineA, wB, lineB, out) {
    const nA = _fillWeaponCollisionPrims(wA, lineA, _wepPrimsScratchA);
    const nB = _fillWeaponCollisionPrims(wB, lineB, _wepPrimsScratchB);
    let bestOverlap = -1;
    let bestX1 = 0, bestY1 = 0, bestX2 = 0, bestY2 = 0;
    for (let i = 0; i < nA; i++) {
        const pA = _wepPrimsScratchA[i];
        const aMinX = (pA.x1 < pA.x2 ? pA.x1 : pA.x2) - pA.r;
        const aMaxX = (pA.x1 > pA.x2 ? pA.x1 : pA.x2) + pA.r;
        const aMinY = (pA.y1 < pA.y2 ? pA.y1 : pA.y2) - pA.r;
        const aMaxY = (pA.y1 > pA.y2 ? pA.y1 : pA.y2) + pA.r;
        for (let j = 0; j < nB; j++) {
            const pB = _wepPrimsScratchB[j];
            const sumR = pA.r + pB.r;
            if ((pB.x1 < pB.x2 ? pB.x1 : pB.x2) - pB.r > aMaxX) continue;
            if ((pB.x1 > pB.x2 ? pB.x1 : pB.x2) + pB.r < aMinX) continue;
            if ((pB.y1 < pB.y2 ? pB.y1 : pB.y2) - pB.r > aMaxY) continue;
            if ((pB.y1 > pB.y2 ? pB.y1 : pB.y2) + pB.r < aMinY) continue;
            _closestPointsSegSeg(pA.x1, pA.y1, pA.x2, pA.y2, pB.x1, pB.y1, pB.x2, pB.y2, _segSegScratch);
            if (_segSegScratch.dSq <= sumR * sumR) {
                const ov = sumR - Math.sqrt(_segSegScratch.dSq);
                if (ov > bestOverlap) {
                    bestOverlap = ov;
                    bestX1 = _segSegScratch.x1;
                    bestY1 = _segSegScratch.y1;
                    bestX2 = _segSegScratch.x2;
                    bestY2 = _segSegScratch.y2;
                }
            }
        }
    }
    if (bestOverlap < 0) return false;
    out.x = (bestX1 + bestX2) * 0.5;
    out.y = (bestY1 + bestY2) * 0.5;
    out.overlap = bestOverlap;
    const dx = bestX2 - bestX1;
    const dy = bestY2 - bestY1;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len > 0.001) {
        out.nx = dx / len;
        out.ny = dy / len;
    } else {
        out.nx = 0;
        out.ny = 0;
    }
    return true;
}

function _testWeaponVsTusk(holder, tuskOwner, weapon, wLine, tusk, out) {
    const tuskHalfW = Math.max(3.5, (tusk.baseWidth || tuskOwner.baseWidth || 26) * 0.16);
    const haftR = Math.max(5.5, (wLine.radius || 8) * 0.72);
    const sc = weapon.isAxe ? Math.min(1.54, (weapon.levelScale || 1.0) * 1.10) : 1.0;
    const axePad = weapon.isAxe ? (23.0 * sc + 12.2 * sc) : 0;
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

    // 2. Broad double-edged axe head crossbar (matches _renderWeaponItemPixi labrys geometry)
    if (weapon.isAxe) {
        const ux = wLine.dirX;
        const uy = wLine.dirY;
        const px = -uy;
        const py = ux;
        const headCX = wLine.rootX + ux * (wLine.length * 0.855);
        const headCY = wLine.rootY + uy * (wLine.length * 0.855);
        const bladeW = 23.0 * sc;
        const bladeH = 12.2 * sc;
        const headHitR = tuskHalfW + Math.max(5.5, bladeH * 0.72);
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
    if (tuskOwner && (
        tuskOwner.invulnTimer > 0
        || tuskOwner.hitGraceTimer > 0
        || tuskOwner.protectionTimer > 0
        || (tuskOwner.isPlayer && (
            (typeof cheatInvincible !== 'undefined' && cheatInvincible)
            || (typeof isSettingsOpen === 'function' && isSettingsOpen())
            || (typeof isPlacementMode !== 'undefined' && isPlacementMode)
        ))
    )) return false;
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

    // Phantom multi-frame re-clash guard (parity with tusk-to-tusk combat)
    const alreadyDazedPairWT = ((holder.dazeValue || 0) > 0 || (tuskOwner.dazeValue || 0) > 0)
        && (holder.tuskClashFxCooldown > 0 && tuskOwner.tuskClashFxCooldown > 0);
    if (!holder.isDashing && !tuskOwner.isDashing && (relContactVn < -5 || alreadyDazedPairWT)) {
        return true;
    }

    const isDynBlade = Boolean(weapon.isSword || weapon.isAxe);
    const canClipWT = Boolean(!weapon.isFlail);
    const bladeClashClipping = Boolean(isDynBlade && canClipWT && typeof weapon.isSlicingSegment === 'function' && weapon.isSlicingSegment(tuskOwner, -2));
    const tuskClashClipping = Boolean(canClipWT && typeof tuskOwner.isTuskSlicingSegment === 'function' && tuskOwner.isTuskSlicingSegment(holder, -2));
    const clashClipping = bladeClashClipping || tuskClashClipping;

    // Stage B: Escalate to flipper block / shoulder yield when clash pressure exceeds flipper strength cap
    // (Do NOT overwrite wristSlackAngle in a single frame; clash momentum flows through applyAngularImpulse below.)
    const strengthCap = Math.max(0.05, flipStr * muscleEff);
    const clashPressure = Math.min(1.0, Math.max(blockResist * 0.65, (clashImp.jn * 0.0025) + (clashImp.excessSpd / 220.0)));
    const shoulderEscalated = Boolean(clashImp.reboundCapped || clashPressure > strengthCap);
    if (!clashClipping && shoulderEscalated) {
        _registerWeaponFlipperContactBlock(holder, weapon, hitX, hitY, nx, ny, relContactVn <= 15 ? Math.min(1.0, blockResist * 1.25) : blockResist, clashPressure);
    }

    const tuskRotForce = 1.0 + Math.min(2.5, Math.abs(tuskOwner.angularVelocity || 0) * ((tuskOwner.tuskLength || 52) / 52.0) * 0.35);
    const ekW = (Math.max(80, weapon.tipSpeed || 0) + holderSpd) * bodyMassA * wMass * (weapon.clashForceMult || 1.0);
    const ekT = Math.max(80, tuskOwnerSpd) * bodyMassB * tuskRotForce;
    const tot = Math.max(1, ekW + ekT);
    const shareA = ekT / tot;

    // Unified Newton's 3rd law linear + symmetrical rotational impulse exchange (zero double-bounce, no 1-frame snap)
    // For Swords & Axes, route knockback dynamically into the weapon itself rather than the wielder.
    if (!clashClipping && clashImp.jn > 0.01) {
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
        if (!clashClipping && overlap > 0.25) {
            if (weapon.isFlail) {
                _applyFlailHeadRecoil(weapon, -nx * 140, -ny * 140);
            } else if (shoulderEscalated && typeof holder.applyFlipperCollisionTorque === 'function' && weapon.attachedFlipper && clashImp.jn <= 0.01) {
                const holdMag = Math.min(72, overlap * 5);
                holder.applyFlipperCollisionTorque(weapon.attachedFlipper, hitX, hitY, -nx * holdMag, -ny * holdMag, 0.65);
            }
        }
        return true;
    }
    if (typeof weapon.recordHitTarget === 'function') weapon.recordHitTarget(tusk);

    // Velocity + damage-scaled clash clip-through matching weapon-vs-weapon clashes (never against maces)
    const gSpdWT = (typeof globalBaseSpeed !== 'undefined' && globalBaseSpeed > 0) ? globalBaseSpeed : 1.0;
    const minSpdWT = (weapon.clashSpeedMin !== undefined ? weapon.clashSpeedMin : (weapon.minStrikeSpeed || 70)) * gSpdWT;
    const maxSpdWT = Math.max(minSpdWT + 1, (weapon.clashSpeedMax !== undefined ? weapon.clashSpeedMax : (weapon.hitSpeedMax || 520)) * gSpdWT);
    const sWT = _computeBlowStrength(Math.max(Math.max(0, relContactVn), (weapon.tipSpeed || 0) + holderSpd * 0.5), minSpdWT, maxSpdWT);
    const sTusk = _computeBlowStrength(Math.max(Math.max(0, relContactVn), tuskOwnerSpd), minSpdWT, maxSpdWT);
    const aiMultWT = (holder && !holder.isPlayer) ? (weapon.isFlail ? 0.50 : (weapon.isAxe ? 0.70 : 1.0)) : 1.0;
    const dealtWT = _getWeaponMaxArmorDamage(weapon, 'clash') * sWT * aiMultWT;
    const recvTusk = 20 * sTusk;
    if (canClipWT) {
        const clipStrWT = _clamp01(sWT * 0.50 + _clamp01(dealtWT / 40.0) * 0.50);
        const clipStrTusk = _clamp01(sTusk * 0.50 + _clamp01(recvTusk / 40.0) * 0.50);
        if (isDynBlade && !bladeClashClipping && clipStrWT >= 0.25) {
            _enterBladeSlice(weapon, tuskOwner, _clashSliceSegsScratch, 1, clipStrWT, hitX, hitY, null, -1);
            if (weapon.isAxe) _dampAxeSwingMomentum(weapon, holder, 0.63);
        }
        if (!tuskClashClipping && clipStrTusk >= 0.25) {
            _enterTuskSlice(tuskOwner, holder, _clashSliceSegsScratch, 1, clipStrTusk, hitX, hitY, null, -1);
        }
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
            weapon.applyDurabilityDamage(dealtWT * 0.125 + recvTusk * 0.25);
        }
    }
    holder.tuskClashFxCooldown = 0.35;
    tuskOwner.tuskClashFxCooldown = 0.35;
    {
        const wtRelVx = contactVel.vx - tuskVel.vx;
        const wtRelVy = contactVel.vy - tuskVel.vy;
        const wtEffSpd = Math.max(Math.abs(relContactVn), Math.sqrt(wtRelVx * wtRelVx + wtRelVy * wtRelVy), weapon.tipSpeed || 0);
        const wtGraze = weapon.isFlail ? _isWeaponGrazingContact(wtRelVx, wtRelVy, nx, ny, wtEffSpd) : false;
        _spawnWeaponSurfaceFX(weapon, hitX, hitY, -nx, -ny, wtEffSpd, tuskOwner.tuskColor || tuskOwner.color || '#ece3d4', wtGraze);
    }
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
    return Boolean(it && !it.isDead && !it.isBroken && (it.isWeapon || it.category === 'weapon' || it.category === 'trident'));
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

