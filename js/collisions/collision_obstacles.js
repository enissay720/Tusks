/**
 * js/collisions/collision_obstacles.js
 * Obstacle broadphase pushout and Mineral Deposit collisions.
 */
const _obsSpark = (x, y, vx, vy, color) => (typeof getPooledSpark === 'function') ? getPooledSpark(x, y, vx, vy, color) : new Spark(x, y, vx, vy, color);
const _obsFlipPosScratch = { x: 0, y: 0, sockX: 0, sockY: 0, angle: 0 };
const _obsSlackScratch = {
    overflowRatio: 0,
    slackSaturated: false,
    pressure: 0,
    appliedDelta: 0,
    overflowDelta: 0,
    tauSign: 0
};
const _obsSegScratch = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 1, dirY: 0, length: 0, radius: 8 };
const _obsDeflectOptsActive = { isStatic: true, holdSec: 0, pullingAway: false };
const _obsDeflectOptsIdle = { isStatic: true, holdSec: 0.055, pullingAway: false };
const _obsDeflectOptsAway = { isStatic: true, holdSec: 0, pullingAway: true };

function _isWeaponGrazingContact(relVx, relVy, nx, ny, effSpd) {
    const gSpd = (typeof globalBaseSpeed !== 'undefined' && globalBaseSpeed > 0) ? globalBaseSpeed : 1.0;
    const relVn = Math.abs(relVx * nx + relVy * ny);
    const relSpd = Math.sqrt(relVx * relVx + relVy * relVy);
    const refSpd = Math.max(relSpd, effSpd || 0);
    return (relVn < 120 * gSpd) || (refSpd > 1e-3 && (relVn / refSpd) < 0.38);
}

function _getWeaponSurfaceFXKind(weapon, speed, isGraze) {
    if (!weapon) return 0; // 0=none, 1=scrape, 2=impact
    if (weapon.isFlail) return isGraze ? 1 : 2;
    if (weapon.isAxe) {
        const gSpd = (typeof globalBaseSpeed !== 'undefined' && globalBaseSpeed > 0) ? globalBaseSpeed : 1.0;
        const axeFastThresh = Math.max(260, ((weapon.slashSpeedMax !== undefined ? weapon.slashSpeedMax : 650) * 0.45)) * gSpd;
        return (speed >= axeFastThresh) ? 2 : 1;
    }
    if (weapon.isSword) return 1;
    return 0;
}

function _emitSurfaceFXByKind(kind, x, y, normalX, normalY, speed, color) {
    if (kind === 0) return;
    const outAng = Math.atan2(normalY, normalX);
    const effSpd = Math.max(90, speed || 0);
    if (kind === 2) {
        const fnImpact = (typeof globalThis !== 'undefined' && typeof globalThis.spawnHarpoonImpactFX === 'function')
            ? globalThis.spawnHarpoonImpactFX
            : (typeof window !== 'undefined' && typeof window.spawnHarpoonImpactFX === 'function'
                ? window.spawnHarpoonImpactFX
                : (typeof spawnHarpoonImpactFX === 'function' ? spawnHarpoonImpactFX : null));
        if (fnImpact) {
            // isTusk=false emits full chunks
            fnImpact(x, y, outAng, color || '#6b7280', false);
        }
    } else if (kind === 1) {
        const fnScrape = (typeof globalThis !== 'undefined' && typeof globalThis.spawnDodgeballScrapeFX === 'function')
            ? globalThis.spawnDodgeballScrapeFX
            : (typeof window !== 'undefined' && typeof window.spawnDodgeballScrapeFX === 'function'
                ? window.spawnDodgeballScrapeFX
                : (typeof spawnDodgeballScrapeFX === 'function' ? spawnDodgeballScrapeFX : null));
        if (fnScrape) {
            fnScrape(x, y, outAng, effSpd, 0.95);
        }
    }
}

function _spawnWeaponSurfaceFX(weapon, x, y, normalX, normalY, speed, color, isGraze) {
    const kind = _getWeaponSurfaceFXKind(weapon, speed, isGraze);
    if (kind !== 0) _emitSurfaceFXByKind(kind, x, y, normalX, normalY, speed, color);
}

/**
 * Computes the dot product between the player's/AI's desired flipper angular motion at the contact point
 * and the outward obstacle normal. < 0 = pushing INTO the wall; >= 0 = pulling AWAY or moving ALONG.
 */
function _getWeaponAimIntentDotNormal(ent, w, slot, sockX, sockY, hitX, hitY, pushNx, pushNy) {
    const rx = hitX - sockX;
    const ry = hitY - sockY;
    const armAng = (rx * rx + ry * ry > 1.0) ? Math.atan2(ry, rx) : (Number.isFinite(w.angle) ? w.angle : (ent.angle || 0));
    let targetAng = armAng;
    let hasAimInput = false;
    if (ent.weaponCursorWorldX !== null && ent.weaponCursorWorldX !== undefined && ent.weaponCursorWorldY !== null && ent.weaponCursorWorldY !== undefined) {
        const dx = ent.weaponCursorWorldX - sockX;
        const dy = ent.weaponCursorWorldY - sockY;
        if (dx * dx + dy * dy > 1.0) {
            targetAng = Math.atan2(dy, dx);
            hasAimInput = true;
        }
    } else if (ent.hasWeaponAimDir) {
        const ax = ent.weaponAimDirX || 0;
        const ay = ent.weaponAimDirY || 0;
        if (ax * ax + ay * ay > 0.0025) {
            targetAng = Math.atan2(ay, ax);
            hasAimInput = true;
        }
    }
    const slotNull = (slot === 'left') ? Boolean(ent.isLeftFlipperAimNull) : Boolean(ent.isRightFlipperAimNull);
    if (!hasAimInput && !slotNull) return 0;

    // Evaluate rear-cursor null-input fallback using face heading instead of the nulled rear cursor.
    const faceAngle = (w && typeof w._computeBodyAngleAtFlipper === 'function')
        ? w._computeBodyAngleAtFlipper(ent)
        : (ent.angle || 0);
    const maxRear = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.MAX_REAR_FLIPPER_ARC_RAD))
        ? Narwhal.MAX_REAR_FLIPPER_ARC_RAD
        : 2.40;
    let dCursor = targetAng - faceAngle;
    while (dCursor > Math.PI) dCursor -= Math.PI * 2;
    while (dCursor < -Math.PI) dCursor += Math.PI * 2;
    if (slotNull || Math.abs(dCursor) > maxRear) {
        targetAng = faceAngle;
    }

    let dAng = targetAng - armAng;
    while (dAng > Math.PI) dAng -= Math.PI * 2;
    while (dAng < -Math.PI) dAng += Math.PI * 2;
    const vIntentX = -dAng * ry;
    const vIntentY = dAng * rx;
    let dotN = vIntentX * pushNx + vIntentY * pushNy;
    // Inside the green cock-back zone, pulling the cursor straight inward (shorter distance
    // than contact point) means retracting the thrust away from the obstacle wall.
    const cockBackActive = (slot === 'left') ? Boolean(ent._leftFlipperCockBackActive) : Boolean(ent._rightFlipperCockBackActive);
    if (cockBackActive && ent.weaponCursorWorldX !== null && ent.weaponCursorWorldX !== undefined
        && ent.weaponCursorWorldY !== null && ent.weaponCursorWorldY !== undefined) {
        const curDx = ent.weaponCursorWorldX - sockX;
        const curDy = ent.weaponCursorWorldY - sockY;
        const curDist = Math.hypot(curDx, curDy);
        const hitDist = Math.hypot(rx, ry);
        if (hitDist > 1.0 && curDist < hitDist - 4.0) {
            const pullDotN = -(rx / hitDist) * pushNx - (ry / hitDist) * pushNy;
            if (pullDotN > 0) dotN = Math.max(dotN, pullDotN * (hitDist - curDist));
        }
    }
    return dotN;
}

function _registerObstacleFlipperBlock(ent, w, hitX, hitY, pushNx, pushNy, overlap = 0) {
    if (!ent || !w || !w.attachedFlipper) return 0;
    const slot = (w.attachedFlipper === 'left') ? 'left' : 'right';
    const sideSign = (slot === 'left') ? -1 : 1;
    let sockX = ent.x || 0;
    let sockY = ent.y || 0;
    if (typeof getWhaleFlipperWorldPos === 'function') {
        const fp = getWhaleFlipperWorldPos(ent, slot, _obsFlipPosScratch);
        sockX = fp.sockX;
        sockY = fp.sockY;
    }
    const armActive = (typeof w._isArmActiveForCarrier === 'function')
        ? Boolean(w._isArmActiveForCarrier(ent) && !w.isThrownWeapon)
        : false;
    const intentDotN = _getWeaponAimIntentDotNormal(ent, w, slot, sockX, sockY, hitX, hitY, pushNx, pushNy);
    const pullingAwayOrAlong = (intentDotN >= 0);

    const intoX = -pushNx;
    const intoY = -pushNy;
    const rx = hitX - sockX;
    const ry = hitY - sockY;
    const finVel = (slot === 'left') ? (ent.finVelLeft || 0) : (ent.finVelRight || 0);
    const omega = (ent.angularVelocity || 0) - finVel * sideSign;
    const cvx = (ent.vx || 0) - omega * ry;
    const cvy = (ent.vy || 0) + omega * rx;
    const closingSpd = cvx * intoX + cvy * intoY;

    w._lastKnockbackWasDynamic = false;

    // Pulling AWAY from or moving ALONG the obstacle: bypass pressure holding completely so
    // the flipper tracks freely on the very same frame with zero stall/freeze delay.
    if (pullingAwayOrAlong) {
        if (typeof w.releaseObstacleContactHold === 'function') w.releaseObstacleContactHold(0.25);
        if (typeof ent.releaseFlipperContactHold === 'function') ent.releaseFlipperContactHold(slot, 0.25);
        if (overlap > 0.05 && typeof w.applyWristContactDeflection === 'function') {
            w.applyWristContactDeflection(hitX, hitY, pushNx, pushNy, overlap, 0, 0, _obsSlackScratch, _obsDeflectOptsAway);
        }
        return closingSpd;
    }

    // Pushing INTO the obstacle: Stage A yields weapon-in-flipper pivot (wrist slack) smoothly along wall contour
    let slackRes = _obsSlackScratch;
    slackRes.overflowRatio = 0;
    slackRes.slackSaturated = false;
    slackRes.pressure = 0;
    const holdSec = armActive ? 0 : 0.055;
    if (typeof w.applyWristContactDeflection === 'function') {
        const deflectOpts = armActive ? _obsDeflectOptsActive : _obsDeflectOptsIdle;
        slackRes = w.applyWristContactDeflection(hitX, hitY, pushNx, pushNy, overlap, Math.max(0, closingSpd), undefined, _obsSlackScratch, deflectOpts);
    }

    // Stage B: Escalate overflow pressure to the flipper shoulder joint ONLY when slack saturates
    // OR contact pressure exceeds finite flipper strength * muscle efficiency.
    const flipStr = (typeof ent.getFlipperStrength === 'function') ? ent.getFlipperStrength(slot) : 1.0;
    const muscleEff = (typeof ent.getFlipperMuscleEfficiency === 'function') ? ent.getFlipperMuscleEfficiency(slot) : 1.0;
    const strengthCap = Math.max(0.05, flipStr * muscleEff);
    const shouldYieldShoulder = Boolean(slackRes.slackSaturated || slackRes.pressure > strengthCap);

    if (shouldYieldShoulder) {
        const crossInto = rx * intoY - ry * intoX;
        const blockDir = (Math.abs(crossInto) >= 0.01) ? (crossInto >= 0 ? -sideSign : sideSign) : 0;
        const loadP = Math.max(slackRes.pressure, Math.min(1.0, slackRes.overflowRatio));
        if (typeof ent.registerFlipperBlock === 'function' && blockDir !== 0) {
            ent.registerFlipperBlock(slot, blockDir, 1.0, loadP);
        }
        // Compute non-bouncing angular shoulder yield from overflow (armWorld = bodyAng + sideSign * (PI - finAngle))
        // For dead-on axial pushes (blockDir === 0), fold backward/aft relative to the flipper's current side.
        if (typeof ent.applyFlipperStaticYield === 'function' && overlap > 0.15) {
            const rSock = Math.max(12, Math.hypot(rx, ry));
            const yieldMag = Math.min(0.11, overlap / rSock);
            const curFinA = (slot === 'left') ? (ent.finAngleLeft !== undefined ? ent.finAngleLeft : 1.57) : (ent.finAngleRight !== undefined ? ent.finAngleRight : 1.57);
            const aftDir = (Math.abs(curFinA) >= 0.05) ? -(curFinA >= 0 ? 1 : -1) : -1;
            const yieldDir = (blockDir !== 0) ? -blockDir : aftDir;
            ent.applyFlipperStaticYield(slot, yieldDir * yieldMag, blockDir, loadP, holdSec);
        } else if (!armActive && typeof ent.holdFlipperContact === 'function') {
            ent.holdFlipperContact(slot, blockDir, loadP, holdSec);
        } else if (typeof ent.applyFlipperCollisionTorque === 'function' && overlap > 0.25) {
            const overflowScale = Math.max(0.25, Math.min(1.0, slackRes.overflowRatio > 0 ? slackRes.overflowRatio : loadP));
            const holdMag = Math.min(55, (overlap * 4.5 + Math.max(0, closingSpd) * 0.14) * overflowScale);
            ent.applyFlipperCollisionTorque(slot, hitX, hitY, pushNx * holdMag, pushNy * holdMag, 0.65);
        }
    }
    return closingSpd;
}

/**
 * Resolves a held rigid weapon against a static obstacle or mineral deposit with zero self-propulsion:
 * 1. Picks the SINGLE deepest overlapping contact point (zero intra-frame sample tug-of-war).
 * 2. Yields wrist slack (Stage A) and smooth non-bouncing shoulder pivot (Stage B).
 * 3. Maintains a narrow resting contact-skin hold so sliding weapons don't bounce-twitch.
 * 4. Applies passive positional separation ONLY if the grip base itself is forced inside.
 * 5. Only damps whale velocity INTO the wall (never reverses into outward launch velocity).
 */
function _resolveWeaponVsStaticSolid(ent, w, solid, solidExt) {
    const wLine = getWeaponSegmentLine(w, _obsSegScratch);
    const wRad = Math.max(4, wLine.radius || 7);

    // Find the single deepest overlapping sample (tip, upper shaft, mid shaft, hilt)
    let bestOverlap = 0;
    let bestFrac = 1.0;
    let bestPx = 0, bestPy = 0, bestNx = 0, bestNy = 0;
    for (let s = 3; s >= 0; s--) {
        const frac = (s === 3) ? 1.0 : ((s === 2) ? 0.68 : ((s === 1) ? 0.40 : 0.14));
        const px = wLine.rootX + (wLine.tipX - wLine.rootX) * frac;
        const py = wLine.rootY + (wLine.tipY - wLine.rootY) * frac;
        if (Math.abs(px - solid.x) > solidExt + wRad || Math.abs(py - solid.y) > solidExt + wRad) continue;
        const wHit = solid.resolveCircleCollision(px, py, wRad);
        if (!wHit) continue;
        if (wHit.overlap > bestOverlap) {
            bestOverlap = wHit.overlap;
            bestFrac = frac;
            bestPx = px;
            bestPy = py;
            bestNx = wHit.nx;
            bestNy = wHit.ny;
        }
    }

    const hitAny = bestOverlap > 0;
    let lastNx = bestNx;
    let lastNy = bestNy;
    if (hitAny) {
        const gSpd = (typeof globalBaseSpeed !== 'undefined' && globalBaseSpeed > 0) ? globalBaseSpeed : 1.0;
        const baseVx = Number.isFinite(w.vx) ? w.vx : (ent.vx || 0);
        const baseVy = Number.isFinite(w.vy) ? w.vy : (ent.vy || 0);
        const tipVx = Number.isFinite(w.tipVx) ? w.tipVx : baseVx;
        const tipVy = Number.isFinite(w.tipVy) ? w.tipVy : baseVy;
        const cvx = baseVx + (tipVx - baseVx) * bestFrac;
        const cvy = baseVy + (tipVy - baseVy) * bestFrac;
        const cSpd = Math.sqrt(cvx * cvx + cvy * cvy);
        const effSpd = Math.max(cSpd, (w.tipSpeed || 0) * (0.45 + 0.55 * bestFrac));
        if (effSpd > 85 * gSpd) {
            const rawKind = _getWeaponSurfaceFXKind(w, effSpd, false);
            // Keep heavy impact chunks to axe blade strikes rather than handle rubs
            const kind = (w.isAxe && bestFrac < 0.60 && rawKind === 2) ? 1 : rawKind;
            if (kind !== 0) {
                const fxCd = (kind === 2) ? 0.18 : 0.12;
                if (typeof w.canHitTarget !== 'function' || w.canHitTarget(solid, fxCd)) {
                    if (typeof w.recordHitTarget === 'function') w.recordHitTarget(solid);
                    const surfaceOff = Math.max(0, wRad - bestOverlap);
                    const fxX = bestPx - bestNx * surfaceOff;
                    const fxY = bestPy - bestNy * surfaceOff;
                    const obsCol = solid.baseColor || solid.woodColor || solid.ironColor || solid.gemColor || solid.color || '#6b7280';
                    _emitSurfaceFXByKind(kind, fxX, fxY, bestNx, bestNy, effSpd, obsCol);
                }
            }
        }
        _registerObstacleFlipperBlock(ent, w, bestPx, bestPy, bestNx, bestNy, bestOverlap);
        getWeaponSegmentLine(w, wLine);
    }

    // Narrow resting contact-skin check: active weapons and pull-away/along intent bypass freeze holds completely;
    // only idle/non-active weapons still pressed into the wall refresh contact-skin holds.
    if (!hitAny && Math.abs(w.wristSlackAngle || 0) > 0.015 && typeof w.holdWristSlackContact === 'function') {
        const armActive = (typeof w._isArmActiveForCarrier === 'function')
            ? Boolean(w._isArmActiveForCarrier(ent) && !w.isThrownWeapon)
            : false;
        const slot = (w.attachedFlipper === 'left') ? 'left' : 'right';
        if (armActive) {
            if (typeof w.releaseObstacleContactHold === 'function') w.releaseObstacleContactHold(0.25);
            if (w.attachedFlipper && typeof ent.releaseFlipperContactHold === 'function') ent.releaseFlipperContactHold(slot, 0.25);
            return false;
        }
        const skinRad = wRad + 3.5;
        for (let s = 3; s >= 0; s--) {
            const frac = (s === 3) ? 1.0 : ((s === 2) ? 0.68 : ((s === 1) ? 0.40 : 0.14));
            const px = wLine.rootX + (wLine.tipX - wLine.rootX) * frac;
            const py = wLine.rootY + (wLine.tipY - wLine.rootY) * frac;
            if (Math.abs(px - solid.x) > solidExt + skinRad || Math.abs(py - solid.y) > solidExt + skinRad) continue;
            const skinHit = solid.resolveCircleCollision(px, py, skinRad);
            if (!skinHit) continue;
            const fp = (typeof getWhaleFlipperWorldPos === 'function') ? getWhaleFlipperWorldPos(ent, slot, _obsFlipPosScratch) : null;
            const sockX = fp ? fp.sockX : (ent.x || 0);
            const sockY = fp ? fp.sockY : (ent.y || 0);
            const intentDotN = _getWeaponAimIntentDotNormal(ent, w, slot, sockX, sockY, px, py, skinHit.nx, skinHit.ny);
            if (intentDotN >= 0) {
                if (typeof w.releaseObstacleContactHold === 'function') w.releaseObstacleContactHold(0.25);
                if (w.attachedFlipper && typeof ent.releaseFlipperContactHold === 'function') ent.releaseFlipperContactHold(slot, 0.25);
                break;
            }
            w.holdWristSlackContact(0.92, 0.055);
            const maxSlack = Math.max(0.2, w.wristMaxSlackRad || 1.05);
            if (w.attachedFlipper && (Math.abs(w.wristSlackAngle || 0) >= 0.80 * maxSlack || (ent._leftFlipYieldAngle && w.attachedFlipper === 'left') || (ent._rightFlipYieldAngle && w.attachedFlipper === 'right'))) {
                const sideSign = (slot === 'left') ? -1 : 1;
                const rx = px - sockX;
                const ry = py - sockY;
                const crossInto = rx * (-skinHit.ny) - ry * (-skinHit.nx);
                const blockDir = (Math.abs(crossInto) >= 0.01) ? (crossInto >= 0 ? -sideSign : sideSign) : 0;
                if (typeof ent.holdFlipperContact === 'function') {
                    ent.holdFlipperContact(slot, blockDir, 0.92, 0.055);
                } else if (blockDir !== 0 && typeof ent.registerFlipperBlock === 'function') {
                    ent.registerFlipperBlock(slot, blockDir, 1.0, 0.92);
                }
            }
            break;
        }
        return false;
    }

    if (!hitAny) return false;

    // Passive depenetration ONLY if the flipper grip base itself is forced inside the static solid
    const gripR = Math.max(4, wRad * 0.55);
    const gx = Number.isFinite(w.x) ? w.x : wLine.rootX;
    const gy = Number.isFinite(w.y) ? w.y : wLine.rootY;
    let gripHit = null;
    if (Math.abs(gx - solid.x) <= solidExt + gripR && Math.abs(gy - solid.y) <= solidExt + gripR) {
        gripHit = solid.resolveCircleCollision(gx, gy, gripR);
        if (gripHit && gripHit.overlap > 0.05) {
            const sep = Math.min(8, gripHit.overlap * 0.75);
            ent.x += gripHit.nx * sep;
            ent.y += gripHit.ny * sep;
            if (ent.nodes && ent.nodes[0]) {
                ent.nodes[0].x = ent.x;
                ent.nodes[0].y = ent.y;
            }
            lastNx = gripHit.nx;
            lastNy = gripHit.ny;
        }
    }

    // Cancel outward recoil on static walls: only damp velocity component INTO the wall (v·n < 0 -> closer to 0)
    if (gripHit || _obsSlackScratch.slackSaturated) {
        const cdx = ent.x - solid.x;
        const cdy = ent.y - solid.y;
        const cLen = Math.hypot(cdx, cdy);
        const cNx = cLen > 0.001 ? (cdx / cLen) : lastNx;
        const cNy = cLen > 0.001 ? (cdy / cLen) : lastNy;
        const vnBefore = (ent.vx || 0) * cNx + (ent.vy || 0) * cNy;
        if (vnBefore < 0) {
            const dampFrac = gripHit ? 0.65 : 0.25;
            const cancelVn = -vnBefore * dampFrac;
            ent.vx = (ent.vx || 0) + cNx * cancelVn;
            ent.vy = (ent.vy || 0) + cNy * cancelVn;
        }
    }
    return true;
}
const _obsShieldLineScratch = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 0, dirY: 1, normalX: 1, normalY: 0, length: 0, radius: 0, thickness: 12 };

/**
 * Resolves a held ShieldItem against a static obstacle or mineral deposit using the
 * exact same Stage A (wrist slack give) + Stage B (shoulder pivot escalation) +
 * contact-skin hold pipeline as held rigid weapons (zero bounce-twitch / self-propulsion).
 */
function _resolveShieldVsStaticSolid(ent, shd, solid, solidExt) {
    if (!ent || !shd || !solid || shd.isDead || shd.isBroken) return false;
    const sLine = (typeof shd.getSegmentLine === 'function')
        ? shd.getSegmentLine(_obsShieldLineScratch)
        : (typeof getShieldSegmentLine === 'function' ? getShieldSegmentLine(shd, _obsShieldLineScratch) : null);
    if (!sLine || !(sLine.length > 0)) return false;

    const sRad = Math.max(6, (sLine.thickness || shd.thickness || 12) * 0.55);
    let bestOverlap = 0;
    let bestPx = 0, bestPy = 0, bestNx = 0, bestNy = 0;
    for (let s = 0; s <= 4; s++) {
        const frac = s * 0.25;
        const px = sLine.rootX + (sLine.tipX - sLine.rootX) * frac;
        const py = sLine.rootY + (sLine.tipY - sLine.rootY) * frac;
        if (Math.abs(px - solid.x) > solidExt + sRad || Math.abs(py - solid.y) > solidExt + sRad) continue;
        const sHit = solid.resolveCircleCollision(px, py, sRad);
        if (sHit && sHit.overlap > bestOverlap) {
            bestOverlap = sHit.overlap;
            bestPx = px;
            bestPy = py;
            bestNx = sHit.nx;
            bestNy = sHit.ny;
        }
    }

    const hitAny = bestOverlap > 0;
    let lastNx = bestNx;
    let lastNy = bestNy;
    if (hitAny) {
        _registerObstacleFlipperBlock(ent, shd, bestPx, bestPy, bestNx, bestNy, bestOverlap);
        if (typeof shd.getSegmentLine === 'function') shd.getSegmentLine(sLine);
        else if (typeof getShieldSegmentLine === 'function') getShieldSegmentLine(shd, sLine);
    }

    // Narrow resting contact-skin hold (identical to _resolveWeaponVsStaticSolid)
    if (!hitAny && Math.abs(shd.wristSlackAngle || 0) > 0.015 && typeof shd.holdWristSlackContact === 'function') {
        const armActive = (typeof shd._isArmActiveForCarrier === 'function') ? Boolean(shd._isArmActiveForCarrier(ent)) : false;
        const slot = (shd.attachedFlipper === 'right') ? 'right' : 'left';
        if (armActive) {
            if (typeof shd.releaseObstacleContactHold === 'function') shd.releaseObstacleContactHold(0.25);
            if (shd.attachedFlipper && typeof ent.releaseFlipperContactHold === 'function') ent.releaseFlipperContactHold(slot, 0.25);
            return false;
        }
        const skinRad = sRad + 3.5;
        for (let s = 0; s <= 4; s++) {
            const frac = s * 0.25;
            const px = sLine.rootX + (sLine.tipX - sLine.rootX) * frac;
            const py = sLine.rootY + (sLine.tipY - sLine.rootY) * frac;
            if (Math.abs(px - solid.x) > solidExt + skinRad || Math.abs(py - solid.y) > solidExt + skinRad) continue;
            const skinHit = solid.resolveCircleCollision(px, py, skinRad);
            if (!skinHit) continue;
            const fp = (typeof getWhaleFlipperWorldPos === 'function') ? getWhaleFlipperWorldPos(ent, slot, _obsFlipPosScratch) : null;
            const sockX = fp ? fp.sockX : (ent.x || 0);
            const sockY = fp ? fp.sockY : (ent.y || 0);
            const intentDotN = _getWeaponAimIntentDotNormal(ent, shd, slot, sockX, sockY, px, py, skinHit.nx, skinHit.ny);
            if (intentDotN >= 0) {
                if (typeof shd.releaseObstacleContactHold === 'function') shd.releaseObstacleContactHold(0.25);
                if (shd.attachedFlipper && typeof ent.releaseFlipperContactHold === 'function') ent.releaseFlipperContactHold(slot, 0.25);
                break;
            }
            shd.holdWristSlackContact(0.92, 0.055);
            const maxSlack = Math.max(0.2, shd.wristMaxSlackRad || 1.05);
            if (shd.attachedFlipper && Math.abs(shd.wristSlackAngle || 0) >= 0.80 * maxSlack) {
                const sideSign = (slot === 'left') ? -1 : 1;
                const rx = px - sockX;
                const ry = py - sockY;
                const crossInto = rx * (-skinHit.ny) - ry * (-skinHit.nx);
                const blockDir = (Math.abs(crossInto) >= 0.01) ? (crossInto >= 0 ? -sideSign : sideSign) : 0;
                if (typeof ent.holdFlipperContact === 'function') ent.holdFlipperContact(slot, blockDir, 0.92, 0.055);
                else if (blockDir !== 0 && typeof ent.registerFlipperBlock === 'function') ent.registerFlipperBlock(slot, blockDir, 1.0, 0.92);
            }
            break;
        }
        return false;
    }

    if (!hitAny) return false;

    // Passive positional separation ONLY when the shield grip center itself is forced inside the solid
    const gripR = Math.max(5, sRad * 0.65);
    const gx = Number.isFinite(shd.x) ? shd.x : (sLine.rootX + sLine.tipX) * 0.5;
    const gy = Number.isFinite(shd.y) ? shd.y : (sLine.rootY + sLine.tipY) * 0.5;
    let gripHit = null;
    if (Math.abs(gx - solid.x) <= solidExt + gripR && Math.abs(gy - solid.y) <= solidExt + gripR) {
        gripHit = solid.resolveCircleCollision(gx, gy, gripR);
        if (gripHit && gripHit.overlap > 0.05) {
            const sep = Math.min(10, gripHit.overlap * 0.78);
            ent.x += gripHit.nx * sep;
            ent.y += gripHit.ny * sep;
            if (ent.nodes && ent.nodes[0]) {
                ent.nodes[0].x += gripHit.nx * sep;
                ent.nodes[0].y += gripHit.ny * sep;
            }
            shd.x += gripHit.nx * sep;
            shd.y += gripHit.ny * sep;
            if (typeof shd._syncEndpointsFromPose === 'function') shd._syncEndpointsFromPose();
            lastNx = gripHit.nx;
            lastNy = gripHit.ny;
        }
    }

    // Cancel outward recoil on static walls: only damp velocity component INTO the wall (v·n < 0)
    if (gripHit || _obsSlackScratch.slackSaturated) {
        const cdx = ent.x - solid.x;
        const cdy = ent.y - solid.y;
        const cLen = Math.hypot(cdx, cdy);
        const cNx = cLen > 0.001 ? (cdx / cLen) : lastNx;
        const cNy = cLen > 0.001 ? (cdy / cLen) : lastNy;
        const vnBefore = (ent.vx || 0) * cNx + (ent.vy || 0) * cNy;
        if (vnBefore < 0) {
            const dampFrac = gripHit ? 0.65 : 0.25;
            const cancelVn = -vnBefore * dampFrac;
            ent.vx = (ent.vx || 0) + cNx * cancelVn;
            ent.vy = (ent.vy || 0) + cNy * cancelVn;
        }
    }
    return true;
}

function resolveObstacleCollisions(alive, count) {
    // 0. Obstacle Collisions (Accelerated via Flatbush Spatial Index)
    const isHarvestObs = (typeof currentMode !== 'undefined' && currentMode === 'HARVEST');
    const hasManualObs = (typeof obstacleIndexedList !== 'undefined' && obstacleIndexedList.length > 0);
    const obstaclesActive = isHarvestObs || hasManualObs || (typeof obstacleSetting === 'undefined' || obstacleSetting !== 'off');
    if (obstaclesActive && obstacles && obstacles.length > 0) {
        for (let eIdx = 0; eIdx < count; eIdx++) {
            const ent = alive[eIdx];
            let hitObstacle = false;
            const entRadius = (ent.baseWidth || 28) * 2.0 + (ent.nodes.length * 11) + 60;
            const nearbyObs = (typeof getNearbyObstacles === 'function')
                ? getNearbyObstacles(ent.x, ent.y, entRadius)
                : obstacles;

            if (nearbyObs.length === 0) continue;

            const tusk = !ent.isMothership ? ent.getTuskLine() : null;
            const eMinX = ent._bbMinX !== undefined ? ent._bbMinX : -Infinity;
            const eMaxX = ent._bbMaxX !== undefined ? ent._bbMaxX : Infinity;
            const eMinY = ent._bbMinY !== undefined ? ent._bbMinY : -Infinity;
            const eMaxY = ent._bbMaxY !== undefined ? ent._bbMaxY : Infinity;

            for (let oIdx = 0; oIdx < nearbyObs.length; oIdx++) {
                const obs = nearbyObs[oIdx];
                const obsExt = obs.radius || (Math.max(obs.width || 60, obs.height || 60) * 0.72);
                const bodyOverlap = !(obs.x + obsExt < eMinX || obs.x - obsExt > eMaxX || obs.y + obsExt < eMinY || obs.y - obsExt > eMaxY);
                if (bodyOverlap) {
                    for (let nIdx = 0; nIdx < ent.nodes.length; nIdx++) {
                        const node = ent.nodes[nIdx];
                        if (Math.abs(node.x - obs.x) > obsExt + node.radius || Math.abs(node.y - obs.y) > obsExt + node.radius) continue;
                        const hit = obs.resolveCircleCollision(node.x, node.y, node.radius);
                        if (hit) {
                            hitObstacle = true;
                            const pushMulti = (nIdx === 0) ? 1.0 : 0.65;
                            node.x += hit.nx * hit.overlap * pushMulti;
                            node.y += hit.ny * hit.overlap * pushMulti;
                            if (nIdx === 0) {
                                ent.x = node.x;
                                ent.y = node.y;
                                const dot = ent.vx * hit.nx + ent.vy * hit.ny;
                                const impactSpd = Math.abs(dot);
                                if (typeof sfx !== 'undefined' && sfx) {
                                    const isRobo = (ent.archetype === 'ROBO' || ent.isRobo);
                                    if (impactSpd > 60) {
                                        sfx.playBodyBumpAt(node.x, node.y, impactSpd, isRobo);
                                    } else if (impactSpd > 12 && hit.overlap > 1.2) {
                                        sfx.playBodyRubAt(node.x, node.y, impactSpd, isRobo);
                                    }
                                }
                                ent.vx = (ent.vx - 1.4 * dot * hit.nx) * 0.75;
                                ent.vy = (ent.vy - 1.4 * dot * hit.ny) * 0.75;
                            }
                        }
                    }
                }

                if (tusk && Math.abs(tusk.tipX - obs.x) <= obsExt + 6 && Math.abs(tusk.tipY - obs.y) <= obsExt + 6) {
                    const tuskHit = obs.resolveCircleCollision(tusk.tipX, tusk.tipY, 4);
                    if (tuskHit) {
                        ent.vx += tuskHit.nx * 90;
                        ent.vy += tuskHit.ny * 90;
                        if (Math.random() < 0.4) {
                            particles.push(_spawnSpark(tusk.tipX, tusk.tipY, tuskHit.nx * 60, tuskHit.ny * 60, '#ffffff'));
                        }
                    }
                }

                // Held rigid weapons yield smoothly along obstacles via wrist slack & shoulder pivot (no wall-vault self-propulsion)
                if (!ent.isMothership) {
                    const wL = ent.leftFlipperItem;
                    const wR = ent.rightFlipperItem;
                    for (let wi = 0; wi < 2; wi++) {
                        const w = (wi === 0) ? wL : wR;
                        if (!w || w.isDead || w.isBroken || (wi === 1 && w === wL)) continue;
                        if (w.isShield || w.category === 'shield') {
                            if (_resolveShieldVsStaticSolid(ent, w, obs, obsExt)) hitObstacle = true;
                            continue;
                        }
                        if (w.isFlail || typeof getWeaponSegmentLine !== 'function') continue;
                        if (!w.isWeapon && w.category !== 'weapon' && w.category !== 'trident') continue;
                        if (_resolveWeaponVsStaticSolid(ent, w, obs, obsExt)) {
                            hitObstacle = true;
                        }
                    }
                }
            }
            if (hitObstacle) ent.updateSpine(0);
        }
    }
}
function resolveMineralDepositCollisions(alive, count) {
    const _spawnSpark = _obsSpark;
    // 5.1 Mineral Deposit Collisions (Body Repulsion & Tusk Strike / Invulnerability Deflection)
    if (mineralDeposits && mineralDeposits.length > 0) {
        for (let dIdx = 0; dIdx < mineralDeposits.length; dIdx++) {
            const dep = mineralDeposits[dIdx];
            if (dep.isDead) continue;
            const depR = dep.radius || 30;
            for (let eIdx = 0; eIdx < count; eIdx++) {
                const ent = alive[eIdx];
                if (ent._bbMinX !== undefined) {
                    if (dep.x + depR < ent._bbMinX - 80 || dep.x - depR > ent._bbMaxX + 80 || dep.y + depR < ent._bbMinY - 80 || dep.y - depR > ent._bbMaxY + 80) continue;
                } else {
                    const reach = depR + ((ent.nodes ? ent.nodes.length * 14 : 140)) + (ent.baseWidth || 28) + 80;
                    if (Math.abs(dep.x - ent.x) > reach || Math.abs(dep.y - ent.y) > reach) continue;
                }
                // Body-vs-Deposit pushout so narwhals don't clip through mineral deposits
                let hitDeposit = false;
                if (ent._bbMinX === undefined || !(dep.x + depR < ent._bbMinX || dep.x - depR > ent._bbMaxX || dep.y + depR < ent._bbMinY || dep.y - depR > ent._bbMaxY)) {
                    for (let nIdx = 0; nIdx < ent.nodes.length; nIdx++) {
                        const node = ent.nodes[nIdx];
                        if (Math.abs(node.x - dep.x) > depR + node.radius || Math.abs(node.y - dep.y) > depR + node.radius) continue;
                        const hit = dep.resolveCircleCollision(node.x, node.y, node.radius);
                        if (hit) {
                            hitDeposit = true;
                            const pushMulti = (nIdx === 0) ? 1.0 : 0.65;
                            node.x += hit.nx * hit.overlap * pushMulti;
                            node.y += hit.ny * hit.overlap * pushMulti;
                            if (nIdx === 0) {
                                ent.x = node.x;
                                ent.y = node.y;
                                const dot = ent.vx * hit.nx + ent.vy * hit.ny;
                                ent.vx = (ent.vx - 1.4 * dot * hit.nx) * 0.75;
                                ent.vy = (ent.vy - 1.4 * dot * hit.ny) * 0.75;
                            }
                        }
                    }
                }
                if (hitDeposit) ent.updateSpine(0);

                // Held rigid weapons & shields collide solidly with mineral deposits
                if (!ent.isMothership) {
                    const wL = ent.leftFlipperItem;
                    const wR = ent.rightFlipperItem;
                    for (let wi = 0; wi < 2; wi++) {
                        const w = (wi === 0) ? wL : wR;
                        if (!w || w.isDead || w.isBroken || (wi === 1 && w === wL)) continue;
                        if (w.isShield || w.category === 'shield') {
                            if (_resolveShieldVsStaticSolid(ent, w, dep, depR)) {
                                if (!hitDeposit && typeof ent.updateSpine === 'function') ent.updateSpine(0);
                            }
                            continue;
                        }
                        if (w.isFlail || typeof getWeaponSegmentLine !== 'function') continue;
                        if (!w.isWeapon && w.category !== 'weapon' && w.category !== 'trident') continue;
                        _resolveWeaponVsStaticSolid(ent, w, dep, depR);
                    }
                }

                if (ent.mineralHitCooldown > 0) continue;
                const tusk = ent.getTuskLine();
                const dTipSq = (tusk.tipX - dep.x) * (tusk.tipX - dep.x) + (tusk.tipY - dep.y) * (tusk.tipY - dep.y);
                const hitRad = dep.radius + 8;
                if (dTipSq < hitRad * hitRad) {
                    const isMechanical = Boolean(ent.isRobo || ent.isMothership);
                    const recoilAngle = Math.atan2(tusk.tipY - dep.y, tusk.tipX - dep.x);

                    // 1. Invulnerability Phase Knockback: Any tusk touching an invulnerable deposit is violently deflected
                    if (dep.graceTimer > 0) {
                        ent.mineralHitCooldown = 0.28;
                        ent.vx = Math.cos(recoilAngle) * harvestMineralRecoil;
                        ent.vy = Math.sin(recoilAngle) * harvestMineralRecoil;
                        ent.x += Math.cos(recoilAngle) * 14;
                        ent.y += Math.sin(recoilAngle) * 14;
                        if (ent.isDashing) {
                            ent.isDashing = false;
                            ent.postDashBubbleTimer = postDashBubbleDuration;
                        }
                        if (typeof ent.addDazeHit === 'function') ent.addDazeHit(15);
                        else if (typeof ent.addDaze === 'function') ent.addDaze(15 * 0.80);

                        try {
                            if (typeof sfx !== 'undefined' && sfx) {
                                if (typeof sfx.playClashAt === 'function') sfx.playClashAt(tusk.tipX, tusk.tipY);
                                else if (typeof sfx.playTuskClash === 'function') sfx.playTuskClash();
                                else if (typeof sfx.playClash === 'function') sfx.playClash();
                            }
                        } catch (e) {}

                        for (let k = 0; k < 6; k++) {
                            const sAng = recoilAngle + (Math.random() - 0.5) * 1.6;
                            const sSpd = 70 + Math.random() * 110;
                            particles.push(_spawnSpark(tusk.tipX, tusk.tipY, Math.cos(sAng) * sSpd, Math.sin(sAng) * sSpd, '#38bdf8'));
                        }
                        break;
                    }

                    // 2. Robot-Only Restriction: If enabled, non-robots cannot damage deposits and are repelled
                    if (harvestOnlyRobosMine && !isMechanical) {
                        ent.mineralHitCooldown = 0.32;
                        ent.vx = Math.cos(recoilAngle) * harvestMineralRecoil;
                        ent.vy = Math.sin(recoilAngle) * harvestMineralRecoil;
                        ent.x += Math.cos(recoilAngle) * 14;
                        ent.y += Math.sin(recoilAngle) * 14;
                        if (ent.isDashing) {
                            ent.isDashing = false;
                            ent.postDashBubbleTimer = postDashBubbleDuration;
                            if (siltDisturbanceEnabled && siltTriggerDashEnd) {
                                spawnSiltBurst(ent.x, ent.y, Math.round(siltAmount * 0.8), null, Math.PI * 2, 0.9);
                            }
                        }
                        if (typeof ent.addDazeHit === 'function') ent.addDazeHit(15);
                        else if (typeof ent.addDaze === 'function') ent.addDaze(15 * 0.80);

                        try {
                            if (typeof sfx !== 'undefined' && sfx) {
                                if (typeof sfx.playClashAt === 'function') sfx.playClashAt(tusk.tipX, tusk.tipY);
                                else if (typeof sfx.playTuskClash === 'function') sfx.playTuskClash();
                                else if (typeof sfx.playClash === 'function') sfx.playClash();
                            }
                        } catch (e) {}

                        for (let k = 0; k < 5; k++) {
                            const sAng = recoilAngle + (Math.random() - 0.5) * 1.6;
                            const sSpd = 60 + Math.random() * 100;
                            particles.push(_spawnSpark(tusk.tipX, tusk.tipY, Math.cos(sAng) * sSpd, Math.sin(sAng) * sSpd, '#f59e0b'));
                        }
                        break;
                    }

                    // 3. Vulnerable Strike: Damage deposit and apply hit recoil
                    dep.takeDamage(1, ent);
                    ent.mineralHitCooldown = 0.35;
                    const hitRecoil = Math.max(180, harvestMineralRecoil * 0.5);
                    ent.vx = Math.cos(recoilAngle) * hitRecoil;
                    ent.vy = Math.sin(recoilAngle) * hitRecoil;
                    if (ent.isDashing) {
                        ent.isDashing = false;
                        ent.postDashBubbleTimer = postDashBubbleDuration;
                        if (siltDisturbanceEnabled && siltTriggerDashEnd) {
                            spawnSiltBurst(ent.x, ent.y, Math.round(siltAmount * 0.8), null, Math.PI * 2, 0.9);
                        }
                    }
                    break;
                }
            }
        }
    }
}
