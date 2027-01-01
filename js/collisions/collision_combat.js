/**
 * js/collisions/collision_combat.js
 * resolveWeaponCombatCollisions: held weapon combat vs shields, armor, bodies.
 * Helpers live in collision_combat_helpers.js, collision_combat_shields.js,
 * and collision_combat_tusk.js.
 */
function resolveWeaponCombatCollisions(alive, count) {
    if (!alive || count <= 0) return;
    _wepSubstepStamp = (_wepSubstepStamp + 1) | 0;
    if (_wepSubstepStamp <= 0) _wepSubstepStamp = 1;

    // 0. Active offensive Shield Bash collisions (vs opposing raised shields, enemy flippers, direct face hits)
    _resolveShieldBashCollisions(alive, count);

    // 0b. Solid physical collision for ALL held shields (vs enemy whale bodies, tusks & weapons)
    _resolveHeldShieldSolidCollisions(alive, count);

    // 1. Held Weapon vs Held Weapon Clashing (covers BOTH flippers & passive/active pairs)
    _resolveWeaponVsWeaponClashes(alive, count);

    // 2. Held Weapon vs Victim Body (Whales & Squids, BOTH flippers, active strikes AND passive deflection)
    _resolveWeaponVsBodyCollisions(alive, count);
}

function _resolveWeaponVsWeaponClashes(alive, count) {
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
            if (typeof areFriendlyNonHostile === 'function' ? areFriendlyNonHostile(a, b) : (a.team !== 0 && a.team === b.team)) continue;
            if (typeof areInLoveProtected === 'function' && areInLoveProtected(a, b)) continue;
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

                        if (!_testWeaponVsWeapon(wA, lineA, wB, lineB, _wepTuskHitScratch)) continue;
                        const hit = _wepTuskHitScratch;

                        const sepDx = b.x - a.x;
                        const sepDy = b.y - a.y;
                        const sepLen = Math.max(0.001, Math.sqrt(sepDx * sepDx + sepDy * sepDy));
                        let nx = hit.nx;
                        let ny = hit.ny;
                        if (nx === 0 && ny === 0) {
                            nx = sepDx / sepLen;
                            ny = sepDy / sepLen;
                        } else if (nx * sepDx + ny * sepDy < 0) {
                            // Keep normal oriented strictly from whale A toward whale B so _computeTwoBodyClashImpulse never flips negative
                            nx = -nx;
                            ny = -ny;
                        }

                        const massA = (wA.effectiveMass || wA.baseMass || 1.0);
                        const massB = (wB.effectiveMass || wB.baseMass || 1.0);
                        const bodySpdA = Math.sqrt((a.vx || 0) * (a.vx || 0) + (a.vy || 0) * (a.vy || 0));
                        const bodySpdB = Math.sqrt((b.vx || 0) * (b.vx || 0) + (b.vy || 0) * (b.vy || 0));
                        const tipSpdA = (wA.isFlail && wA.chain && typeof wA.chain.getHeadSpeed === 'function')
                            ? wA.chain.getHeadSpeed()
                            : (wA.tipSpeed || 0);
                        const tipSpdB = (wB.isFlail && wB.chain && typeof wB.chain.getHeadSpeed === 'function')
                            ? wB.chain.getHeadSpeed()
                            : (wB.tipSpeed || 0);
                        const forceA = (Math.max(60, tipSpdA) + bodySpdA) * massA * (wA.clashForceMult || 1.0);
                        const forceB = (Math.max(60, tipSpdB) + bodySpdB) * massB * (wB.clashForceMult || 1.0);
                        const totalForce = Math.max(1, forceA + forceB);

                        const isDynA = Boolean(wA.isSword || wA.isAxe);
                        const isDynB = Boolean(wB.isSword || wB.isAxe);
                        const canClipPair = Boolean(isDynA && isDynB && !wA.isFlail && !wB.isFlail);
                        const clipA = Boolean(canClipPair && typeof wA.isSlicingSegment === 'function' && wA.isSlicingSegment(b, -2));
                        const clipB = Boolean(canClipPair && typeof wB.isSlicingSegment === 'function' && wB.isSlicingSegment(a, -2));
                        const bladeVsBladeClip = clipA || clipB;
                        const isHeavyClash = bladeVsBladeClip || activeA || activeB || bodySpdA > 140 || bodySpdB > 140 || tipSpdA > 110 || tipSpdB > 110;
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

                        // Skip separating passive brushes; active weapon swings always register when overlapping
                        if (!activeA && !activeB && wwImp.closingVn < -10) {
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
                        if (!bladeVsBladeClip) {
                            _registerWeaponFlipperContactBlock(a, wA, hit.x, hit.y, nx, ny, resistA, Math.min(1.0, resistA));
                            _registerWeaponFlipperContactBlock(b, wB, hit.x, hit.y, -nx, -ny, resistB, Math.min(1.0, resistB));
                        }

                        if (typeof wA.canHitTarget === 'function' && !wA.canHitTarget(wB, 0.22)) {
                            // Keep sword/axe physically blocked by maces during clash cooldown (never clip through)
                            if ((wA.isFlail || wB.isFlail) && hit.overlap > 0.25) {
                                const cdSep = Math.min(8.0, hit.overlap * 0.45);
                                const cdShareA = forceB / totalForce;
                                const cdShareB = forceA / totalForce;
                                if (!a.isMothership) {
                                    a.x -= nx * cdSep * cdShareA;
                                    a.y -= ny * cdSep * cdShareA;
                                    if (a.nodes && a.nodes[0]) { a.nodes[0].x -= nx * cdSep * cdShareA; a.nodes[0].y -= ny * cdSep * cdShareA; }
                                }
                                if (!b.isMothership) {
                                    b.x += nx * cdSep * cdShareB;
                                    b.y += ny * cdSep * cdShareB;
                                    if (b.nodes && b.nodes[0]) { b.nodes[0].x += nx * cdSep * cdShareB; b.nodes[0].y += ny * cdSep * cdShareB; }
                                }
                                if (wA.isFlail) _applyFlailHeadRecoil(wA, -nx * 140, -ny * 140);
                                else if (isDynA) _applyBladeDynamicRecoil(wA, hit.x, hit.y, -nx * 180, -ny * 180, 1.0);
                                if (wB.isFlail) _applyFlailHeadRecoil(wB, nx * 140, ny * 140);
                                else if (isDynB) _applyBladeDynamicRecoil(wB, hit.x, hit.y, nx * 180, ny * 180, 1.0);
                            }
                            continue;
                        }
                        if (typeof wA.recordHitTarget === 'function') wA.recordHitTarget(wB);
                        if (typeof wB.recordHitTarget === 'function') wB.recordHitTarget(wA);

                        const hasDensW = (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled);
                        const bodyMassA = (hasDensW && typeof a.getDensity === 'function') ? a.getDensity() : 1.0;
                        const bodyMassB = (hasDensW && typeof b.getDensity === 'function') ? b.getDensity() : 1.0;
                        const ekA = forceA * bodyMassA;
                        const ekB = forceB * bodyMassB;

                        // Dynamic clash impulse: always push overlapping weapons & wielders cleanly apart
                        const effJn = (activeA || activeB)
                            ? Math.max(wwImp.jn, Math.max(120, Math.min(480, (forceA + forceB) * 0.22)))
                            : wwImp.jn;
                        if (!bladeVsBladeClip && effJn > 0.01) {
                            const jxWW = nx * effJn;
                            const jyWW = ny * effJn;
                            const kbShareA = forceB / totalForce;
                            const kbShareB = forceA / totalForce;
                            const bodyKbA = isDynA ? 0.52 : 1.0;
                            const bodyKbB = isDynB ? 0.52 : 1.0;
                            const dvMagA = Math.min(280, effJn * (0.48 + 0.52 * kbShareA) * bodyKbA / Math.max(0.45, bodyMassA));
                            const dvMagB = Math.min(280, effJn * (0.48 + 0.52 * kbShareB) * bodyKbB / Math.max(0.45, bodyMassB));
                            if (!a.isMothership) {
                                a.vx = (a.vx || 0) - nx * dvMagA;
                                a.vy = (a.vy || 0) - ny * dvMagA;
                            }
                            if (!b.isMothership) {
                                b.vx = (b.vx || 0) + nx * dvMagB;
                                b.vy = (b.vy || 0) + ny * dvMagB;
                            }
                            // Gentle positional separation so clashing axe blades don't phase through each other
                            const pushSep = Math.min(10.0, Math.max(0, hit.overlap * 0.45));
                            if (pushSep > 0.25) {
                                if (!a.isMothership) {
                                    a.x -= nx * pushSep * kbShareA;
                                    a.y -= ny * pushSep * kbShareA;
                                    if (a.nodes && a.nodes[0]) { a.nodes[0].x -= nx * pushSep * kbShareA; a.nodes[0].y -= ny * pushSep * kbShareA; }
                                }
                                if (!b.isMothership) {
                                    b.x += nx * pushSep * kbShareB;
                                    b.y += ny * pushSep * kbShareB;
                                    if (b.nodes && b.nodes[0]) { b.nodes[0].x += nx * pushSep * kbShareB; b.nodes[0].y += ny * pushSep * kbShareB; }
                                }
                            }

                            if (wA.isFlail) {
                                _applyFlailHeadRecoil(wA, -nx * Math.max(220, effJn * 0.78), -ny * Math.max(220, effJn * 0.78));
                            } else if (typeof wA.applyAngularImpulse === 'function' && Math.abs(wwImp.dOmegaA) >= 0.25) {
                                wA.applyAngularImpulse(wwImp.dOmegaA, { isStatic: false });
                            } else if (isDynA) {
                                _applyBladeDynamicRecoil(wA, hit.x, hit.y, -jxWW, -jyWW, 1.35);
                            }
                            if (wB.isFlail) {
                                _applyFlailHeadRecoil(wB, nx * Math.max(220, effJn * 0.78), ny * Math.max(220, effJn * 0.78));
                            } else if (typeof wB.applyAngularImpulse === 'function' && Math.abs(wwImp.dOmegaB) >= 0.25) {
                                wB.applyAngularImpulse(wwImp.dOmegaB, { isStatic: false });
                            } else if (isDynB) {
                                _applyBladeDynamicRecoil(wB, hit.x, hit.y, jxWW, jyWW, 1.35);
                            }

                            if (typeof a.applyCollisionTorque === 'function') {
                                a.applyCollisionTorque(hit.x, hit.y, -jxWW * bodyKbA, -jyWW * bodyKbA, 1.0, 'knockback');
                            }
                            if (typeof b.applyCollisionTorque === 'function') {
                                b.applyCollisionTorque(hit.x, hit.y, jxWW * bodyKbB, jyWW * bodyKbB, 1.0, 'knockback');
                            }
                            if (typeof a.applyFlipperCollisionTorque === 'function' && wA.attachedFlipper) {
                                a.applyFlipperCollisionTorque(wA.attachedFlipper, hit.x, hit.y, -jxWW, -jyWW, 1.15);
                            }
                            if (typeof b.applyFlipperCollisionTorque === 'function' && wB.attachedFlipper) {
                                b.applyFlipperCollisionTorque(wB.attachedFlipper, hit.x, hit.y, jxWW, jyWW, 1.15);
                            }
                        }

                        // Clear metallic clash audio & steel sparks
                        try {
                            if (typeof sfx !== 'undefined' && sfx) {
                                if (typeof sfx.playClashAt === 'function') sfx.playClashAt(hit.x, hit.y);
                                else if (typeof sfx.playTuskClash === 'function') sfx.playTuskClash();
                                else if (typeof sfx.playClash === 'function') sfx.playClash();
                            }
                        } catch (e) {}
                        if (typeof particles !== 'undefined' && particles && typeof _spawnSpark === 'function') {
                            const sparkCount = effJn >= 260 ? 8 : 5;
                            for (let sk = 0; sk < sparkCount; sk++) {
                                particles.push(_spawnSpark(hit.x, hit.y, (Math.random() - 0.5) * 180, (Math.random() - 0.5) * 180, sk % 2 === 0 ? '#fef08a' : '#e0f2fe'));
                            }
                        }
                        {
                            const wwFxType = (wA.isFlail && wB.isFlail) ? 'bash' : 'clash';
                            const wwFxAng = (wwFxType === 'bash') ? Math.atan2(ny, nx) : (Math.atan2(ny, nx) + Math.PI * 0.5);
                            const wwFxSpd = Math.max(effJn, tipSpdA, tipSpdB, 180);
                            const wwFxBlow = Math.max(0.25, Math.min(1.0, effJn / 420));
                            _spawnWeaponCombatFX(hit.x, hit.y, wwFxType, wwFxAng, wwFxSpd, wwFxBlow, null, false);
                            const wwRelVx = cVelAh.vx - cVelBh.vx;
                            const wwRelVy = cVelAh.vy - cVelBh.vy;
                            const wwRelSpd = Math.sqrt(wwRelVx * wwRelVx + wwRelVy * wwRelVy);
                            const wwGraze = _isWeaponGrazingContact(wwRelVx, wwRelVy, nx, ny, wwRelSpd);
                            const wwSpdA = Math.max(tipSpdA, bodySpdA * 0.6, wwRelSpd);
                            const wwSpdB = Math.max(tipSpdB, bodySpdB * 0.6, wwRelSpd);
                            const kindA = _getWeaponSurfaceFXKind(wA, wwSpdA, wwGraze);
                            const kindB = _getWeaponSurfaceFXKind(wB, wwSpdB, wwGraze);
                            if (kindA === 2 || kindB === 2) {
                                const useA = (kindA === 2 && (kindB !== 2 || wwSpdA >= wwSpdB));
                                _emitSurfaceFXByKind(2, hit.x, hit.y, useA ? -nx : nx, useA ? -ny : ny, useA ? wwSpdA : wwSpdB, '#6b7280');
                            }
                            if (kindA === 1 || kindB === 1) {
                                const useA = (kindA === 1 && (kindB !== 1 || wwSpdA >= wwSpdB));
                                _emitSurfaceFXByKind(1, hit.x, hit.y, useA ? -nx : nx, useA ? -ny : ny, useA ? wwSpdA : wwSpdB, '#6b7280');
                            }
                        }

                        // Weapon-to-weapon clashes no longer deplete stamina or deal concussive daze to bearers

                        // Weapon durability wear (Case B, reduced to 1/4): 1/4 * (1/8 dealt + 1/4 received * multOther)
                        const gSpdWW = (typeof globalBaseSpeed !== 'undefined' && globalBaseSpeed > 0) ? globalBaseSpeed : 1.0;
                        const minSpdWWA = (wA.clashSpeedMin !== undefined ? wA.clashSpeedMin : (wA.minStrikeSpeed || 70)) * gSpdWW;
                        const maxSpdWWA = Math.max(minSpdWWA + 1, (wA.clashSpeedMax !== undefined ? wA.clashSpeedMax : (wA.hitSpeedMax || 520)) * gSpdWW);
                        const minSpdWWB = (wB.clashSpeedMin !== undefined ? wB.clashSpeedMin : (wB.minStrikeSpeed || 70)) * gSpdWW;
                        const maxSpdWWB = Math.max(minSpdWWB + 1, (wB.clashSpeedMax !== undefined ? wB.clashSpeedMax : (wB.hitSpeedMax || 520)) * gSpdWW);
                        const sWWA = _computeBlowStrength(Math.max(Math.max(0, wwImp.closingVn), tipSpdA + bodySpdA * 0.5), minSpdWWA, maxSpdWWA);
                        const sWWB = _computeBlowStrength(Math.max(Math.max(0, wwImp.closingVn), tipSpdB + bodySpdB * 0.5), minSpdWWB, maxSpdWWB);
                        const multWWA = (typeof wA.weaponDamageMult === 'number' && Number.isFinite(wA.weaponDamageMult)) ? wA.weaponDamageMult : 1.0;
                        const multWWB = (typeof wB.weaponDamageMult === 'number' && Number.isFinite(wB.weaponDamageMult)) ? wB.weaponDamageMult : 1.0;
                        const aiMultWWA = (a && !a.isPlayer) ? (wA.isFlail ? 0.50 : (wA.isAxe ? 0.70 : 1.0)) : 1.0;
                        const aiMultWWB = (b && !b.isPlayer) ? (wB.isFlail ? 0.50 : (wB.isAxe ? 0.70 : 1.0)) : 1.0;
                        const dealtWWA = _getWeaponMaxArmorDamage(wA, 'clash') * sWWA * aiMultWWA;
                        const dealtWWB = _getWeaponMaxArmorDamage(wB, 'clash') * sWWB * aiMultWWB;
                        if (canClipPair && !bladeVsBladeClip) {
                            // Sword/axe blade-on-blade clip-through scaled by velocity (50%) and damage (50%); never against maces
                            const clipStrA = _clamp01(sWWA * 0.50 + _clamp01(dealtWWA / 40.0) * 0.50);
                            const clipStrB = _clamp01(sWWB * 0.50 + _clamp01(dealtWWB / 40.0) * 0.50);
                            if (clipStrA >= 0.25) _enterBladeSlice(wA, b, _clashSliceSegsScratch, 1, clipStrA, hit.x, hit.y, null, -1);
                            if (clipStrB >= 0.25) _enterBladeSlice(wB, a, _clashSliceSegsScratch, 1, clipStrB, hit.x, hit.y, null, -1);
                        }
                        if (typeof wA.applyDurabilityDamage === 'function') {
                            wA.applyDurabilityDamage((dealtWWA * 0.125 + dealtWWB * 0.25 * multWWB) * 0.25);
                        }
                        if (typeof wB.applyDurabilityDamage === 'function') {
                            wB.applyDurabilityDamage((dealtWWB * 0.125 + dealtWWA * 0.25 * multWWA) * 0.25);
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
            if (typeof areFriendlyNonHostile === 'function' ? areFriendlyNonHostile(a, b) : (a.team !== 0 && a.team === b.team)) continue;
            if (typeof areInLoveProtected === 'function' && areInLoveProtected(a, b)) continue;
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

}

function _resolveWeaponVsBodyCollisions(alive, count) {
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
                if (typeof areFriendlyNonHostile === 'function' ? areFriendlyNonHostile(attacker, victim) : (attacker.team !== 0 && attacker.team === victim.team)) continue;
                if (typeof areInLoveProtected === 'function' && areInLoveProtected(attacker, victim)) continue;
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
                    // Rigid flipper weapons (Sword 75%, Axe 66%, Trident 62%)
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

                // Unified 80 ms contact & counter-hit buffer (original weapon behavior):
                // Blocks non-high-velocity return hits for 80 ms after the opponent touched/hit you.
                const gSpeedWBuf = (typeof globalBaseSpeed !== 'undefined' && globalBaseSpeed > 0) ? globalBaseSpeed : 1.0;
                const _profW = (typeof Narwhal !== 'undefined' && Narwhal.TUSK_WEAPON_PROFILE) ? Narwhal.TUSK_WEAPON_PROFILE : null;
                const highVelThreshW = (_profW ? _profW.highVelocityCounterSpeed : 380) * gSpeedWBuf;
                const counterBufSecW = 0.08;
                const isHighVelocityWepHit = Boolean((attacker.isDashing && effectiveSpd >= highVelThreshW * 0.85) || effectiveSpd >= highVelThreshW);
                if (!victim.isSquid && !isHighVelocityWepHit && typeof attacker.isCounterHitLockedBy === 'function' && attacker.isCounterHitLockedBy(victim)) {
                    if (!_trySwordSliceDeflectionBypass(attacker, victim, primaryHitX, primaryHitY, nodes, hitSegIndex, wLine, weapon)) {
                        _applyWeaponSolidDeflection(attacker, victim, primaryHitX, primaryHitY, nodes[hitSegIndex], wLine, weapon, 0.55);
                    }
                    continue;
                }

                if (!victim.isSquid && typeof weapon.isShieldBlockLocked === 'function' && weapon.isShieldBlockLocked(victim)) {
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
                        || (victim.isPlayer && ((typeof cheatInvincible !== 'undefined' && cheatInvincible) || (typeof isSettingsOpen === 'function' && isSettingsOpen()) || (typeof isPlacementMode !== 'undefined' && isPlacementMode)));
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

                // Passive fast lunge / held trident jab collision (deals solid knockback + moderate jab damage)
                if (canDealJabDamage) {
                    if (!_trySwordSliceDeflectionBypass(attacker, victim, primaryHitX, primaryHitY, nodes, hitSegIndex, wLine, weapon)) {
                        _applyWeaponSolidDeflection(attacker, victim, primaryHitX, primaryHitY, nodes[hitSegIndex], wLine, weapon, 1.0);
                    }
                    // Battle axe cannot deal damage on a straight-on poke/lunge — must be a sideways edge swing
                    if (weapon.isAxe && !_isAxeSidewaysHit(attacker, victim, weapon, wLine, 85)) {
                        continue;
                    }
                    if (!victim.isSquid && typeof victim.recordCounterHitLock === 'function') {
                        victim.recordCounterHitLock(attacker, counterBufSecW);
                    }
                    const massFavor = weapon.combatMassFavor || 1.0;
                    const jabDmg = (weapon.stabBaseDamage || weapon.baseDamage || 30) * 0.42 * Math.min(1.3, effectiveSpd / 320) * massFavor * (weapon.isAxe && attacker && !attacker.isPlayer ? 0.70 : 1.0);
                    let jabArmorHit = false;
                    let jabDealt = 0;
                    if (victim.isSquid && typeof killSquidWithTusk === 'function') {
                        killSquidWithTusk(victim, attacker);
                    } else if (typeof victim.applySegmentDamage === 'function') {
                        let effJabDmg = jabDmg;
                        if (_getSegmentArmorHp(victim, hitSegIndex) > 0) {
                            const jabARes = _applyArmorHitDamage(victim, hitSegIndex, jabDmg, (typeof weapon.armorBreakMult === 'number' ? weapon.armorBreakMult : 1.0), weapon.armorDamageMult || 0.70);
                            jabArmorHit = jabARes.hit;
                            jabDealt += jabARes.absorbed;
                            effJabDmg = jabARes.overflow;
                        }
                        if (effJabDmg > 0) {
                            const res = victim.applySegmentDamage(hitSegIndex, effJabDmg);
                            jabDealt += effJabDmg;
                            if (res && res.depleted && !victim.isDead) {
                                _severDepletedSegmentNoFx(attacker, victim, hitSegIndex, wLine.dirX, wLine.dirY);
                            }
                        }
                        if (jabDealt > 0 && typeof weapon.applyDurabilityDamage === 'function') {
                            weapon.applyDurabilityDamage(jabDealt * 0.125);
                        }
                    }
                    if (jabDealt > 0) {
                        _applyWeaponHitstop(victim);
                    }
                    if (weapon.isFlail) {
                        _dampFlailHeadMomentum(weapon, jabArmorHit ? 0.32 : 0.45);
                    } else if (weapon.isAxe) {
                        _dampAxeSwingMomentum(weapon, attacker, jabArmorHit ? 0.66 : 0.725);
                    }
                    if (jabArmorHit) {
                        const jabGraze = weapon.isFlail ? (effectiveSpd < 120 * gSpeedWBuf) : false;
                        _spawnWeaponSurfaceFX(weapon, primaryHitX, primaryHitY, -wLine.dirX, -wLine.dirY, effectiveSpd, '#94a3b8', jabGraze);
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
                // Record 80 ms counter-hit buffer on unblocked weapon hits.
                if (!shieldBlocked && typeof victim.recordCounterHitLock === 'function') {
                    victim.recordCounterHitLock(attacker, counterBufSecW);
                }
                // Stamina is only spent when losing a clash (or via active hold drain configured per weapon).
                let damageDealt = 0;
                let earliestDepletedIdx = -1;
                let strikeKind = 'slash';
                let blowStrength = 0;
                let enteredSlice = false;
                let neighborSegmentsHit = 0;
                const totalNodes = nodes.length;

                if (weapon.isSword) {
                    if (shieldBlocked || hasArmor) {
                        // Swords can stab (0-100), slice (0-40), or clash (0-20) armored segments and shields
                        const _profSWP = (typeof Narwhal !== 'undefined' && Narwhal.TUSK_WEAPON_PROFILE) ? Narwhal.TUSK_WEAPON_PROFILE : null;
                        const sliceThreshBaseP = (typeof sliceSpeedThresholdSetting !== 'undefined' ? sliceSpeedThresholdSetting : 220) * gSpeedW;
                        const stabImpaleThreshP = Math.max(sliceThreshBaseP * 0.85, (weapon.impaleSpeedThreshold || (_profSWP ? _profSWP.impaleSpeedThreshold : 190)) * gSpeedW);
                        const isSwordRotWhipP = Math.abs(weapon.swingAngVel || 0) >= 2.7 || Math.abs(attacker.angularVelocity || 0) >= 2.7;
                        const vSliceMinP = (weapon.sliceMinSpeed !== undefined ? weapon.sliceMinSpeed : 110) * gSpeedW;
                        const isDirectStabP = Boolean(
                            weapon.canImpale
                            && strikeAngleW >= minAngleRadW
                            && absDot <= 0.55
                            && !isSwordRotWhipP
                            && ((vEffStab >= stabImpaleThreshP && vEffStab >= vEffSlash) || (attacker.isDashing && vEffStab >= vEffSlash))
                        );
                        let swordSubKind = 'clash';
                        let rawDmg = 0;
                        if (isDirectStabP) {
                            const stabMinSpdP = (weapon.stabSpeedMin !== undefined ? weapon.stabSpeedMin : stabImpaleThreshP) * gSpeedW;
                            const stabMaxSpdP = Math.max(stabMinSpdP + 1, (weapon.stabSpeedMax !== undefined ? weapon.stabSpeedMax : 680) * gSpeedW);
                            const stabMinDmgP = (weapon.stabDmgMin !== undefined) ? weapon.stabDmgMin : 50;
                            const stabMaxDmgP = (weapon.stabDmgMax !== undefined) ? weapon.stabDmgMax : 150;
                            blowStrength = _computeBlowStrength(vEffStab, stabMinSpdP, stabMaxSpdP);
                            rawDmg = stabMinDmgP + (stabMaxDmgP - stabMinDmgP) * blowStrength;
                            swordSubKind = 'stab';
                        } else if (strikeAngleW >= minAngleRadW && vEffSlash >= vSliceMinP) {
                            const slashMinSpdS = (weapon.slashSpeedMin !== undefined ? weapon.slashSpeedMin : vSliceMinP) * gSpeedW;
                            const slashMaxSpdS = Math.max(slashMinSpdS + 1, (weapon.slashSpeedMax !== undefined ? weapon.slashSpeedMax : 680) * gSpeedW);
                            const sSliceP = _computeBlowStrength(vEffSlash, slashMinSpdS, slashMaxSpdS);
                            const minSliceStrP = (weapon.sliceMinStrength !== undefined) ? weapon.sliceMinStrength : 0.0;
                            if (sSliceP >= minSliceStrP) {
                                const slashMinDmgP = (weapon.slashDmgMin !== undefined) ? weapon.slashDmgMin : 30;
                                const slashMaxDmgP = (weapon.slashDmgMax !== undefined) ? weapon.slashDmgMax : 70;
                                blowStrength = sSliceP;
                                rawDmg = slashMinDmgP + (slashMaxDmgP - slashMinDmgP) * blowStrength;
                                swordSubKind = 'slash';
                            } else {
                                const clashMinSpdP = (weapon.clashSpeedMin !== undefined ? weapon.clashSpeedMin : 70) * gSpeedW;
                                const clashMaxSpdP = Math.max(clashMinSpdP + 1, (weapon.clashSpeedMax !== undefined ? weapon.clashSpeedMax : 520) * gSpeedW);
                                const clashMinDmgP = (weapon.clashDmgMin !== undefined) ? weapon.clashDmgMin : 20;
                                const clashMaxDmgP = (weapon.clashDmgMax !== undefined) ? weapon.clashDmgMax : 50;
                                blowStrength = _computeBlowStrength(vEffClash, clashMinSpdP, clashMaxSpdP);
                                rawDmg = clashMinDmgP + (clashMaxDmgP - clashMinDmgP) * blowStrength;
                                swordSubKind = 'clash';
                            }
                        } else {
                            const clashMinSpdP = (weapon.clashSpeedMin !== undefined ? weapon.clashSpeedMin : 70) * gSpeedW;
                            const clashMaxSpdP = Math.max(clashMinSpdP + 1, (weapon.clashSpeedMax !== undefined ? weapon.clashSpeedMax : 520) * gSpeedW);
                            const clashMinDmgP = (weapon.clashDmgMin !== undefined) ? weapon.clashDmgMin : 20;
                            const clashMaxDmgP = (weapon.clashDmgMax !== undefined) ? weapon.clashDmgMax : 50;
                            blowStrength = _computeBlowStrength(vEffClash, clashMinSpdP, clashMaxSpdP);
                            rawDmg = clashMinDmgP + (clashMaxDmgP - clashMinDmgP) * blowStrength;
                            swordSubKind = 'clash';
                        }
                        if (shieldBlocked) {
                            const shieldDmg = rawDmg * (weapon.shieldDamageMult || 0.70);
                            const sRes = _applyShieldDurabilityHit(victim.heldShield, shieldDmg);
                            damageDealt += sRes.absorbed;
                            strikeKind = 'shield_blocked';
                            enteredSlice = _enterBladeSlice(weapon, victim, _shieldSliceSegsScratch, 1, blowStrength, primaryHitX, primaryHitY, null, -1);
                            if (sRes.overflow > 0 && typeof victim.applySegmentDamage === 'function') {
                                const res = victim.applySegmentDamage(hitSegIndex, sRes.overflow);
                                damageDealt += sRes.overflow;
                                if (res && res.depleted) earliestDepletedIdx = hitSegIndex;
                            }
                        } else {
                            // Armor blocks sword impale instant-kills; applies 70% of normal damage
                            const aResS = _applyArmorHitDamage(victim, hitSegIndex, rawDmg, 1.0, weapon.armorDamageMult || 0.70);
                            hitArmorAbsorbed = aResS.hit;
                            damageDealt += aResS.absorbed;
                            strikeKind = swordSubKind === 'stab' ? 'sword_stab_armor' : (swordSubKind === 'clash' ? 'sword_clash_armor' : 'armor_hit');
                            // Allow sword clip-through on struck armored segment (damage stays gated by canHitTarget)
                            _sliceSegsScratch[0] = hitSegIndex;
                            enteredSlice = _enterBladeSlice(weapon, victim, _sliceSegsScratch, 1, blowStrength, primaryHitX, primaryHitY, nodes, hitSegIndex);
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
                        let dmg = (axeMinDmg + (axeMaxDmg - axeMinDmg) * blowStrength) * (attacker && !attacker.isPlayer ? 0.70 : 1.0);
                        if (shieldBlocked) {
                            // Axe strike against shield: 80% of normal damage
                            const shieldDmg = dmg * (weapon.shieldDamageMult || 0.80);
                            const sRes = _applyShieldDurabilityHit(victim.heldShield, shieldDmg);
                            damageDealt += sRes.absorbed;
                            strikeKind = 'axe_shield_bash';
                            enteredSlice = _enterBladeSlice(weapon, victim, _shieldSliceSegsScratch, 1, blowStrength, primaryHitX, primaryHitY, null, -1);
                            if (sRes.overflow > 0 && typeof victim.applySegmentDamage === 'function') {
                                const res = victim.applySegmentDamage(hitSegIndex, sRes.overflow);
                                damageDealt += sRes.overflow;
                                if (res && res.depleted) earliestDepletedIdx = hitSegIndex;
                            }
                        } else if (hasArmor) {
                            // Axe strike against armor: 80% of normal damage
                            const aResA = _applyArmorHitDamage(victim, hitSegIndex, dmg, 1.0, weapon.armorDamageMult || 0.80);
                            hitArmorAbsorbed = aResA.hit;
                            damageDealt += aResA.absorbed;
                            strikeKind = 'axe_armor_bash';
                            // Allow axe clip-through on struck armored segment (damage stays gated by canHitTarget)
                            _sliceSegsScratch[0] = hitSegIndex;
                            enteredSlice = _enterBladeSlice(weapon, victim, _sliceSegsScratch, 1, blowStrength, primaryHitX, primaryHitY, nodes, hitSegIndex);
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
                    const maceMinSpd = (weapon.hitSpeedMin !== undefined ? weapon.hitSpeedMin : 123.5) * gSpeedW;
                    const maceMaxSpd = Math.max(maceMinSpd + 1, (weapon.hitSpeedMax !== undefined ? weapon.hitSpeedMax : 884) * gSpeedW);
                    const maceMinDmg = (weapon.hitDmgMin !== undefined) ? weapon.hitDmgMin : 30;
                    const maceMaxDmg = (weapon.hitDmgMax !== undefined) ? weapon.hitDmgMax : 200;
                    const secMult = (weapon.secondaryMult !== undefined) ? weapon.secondaryMult : (1 / 3);
                    blowStrength = _computeBlowStrength(headSpd, maceMinSpd, maceMaxSpd);
                    let unitDmg = (maceMinDmg + (maceMaxDmg - maceMinDmg) * blowStrength) * (attacker && !attacker.isPlayer ? 0.50 : 1.0);
                    if (shieldBlocked && victim.heldShield) {
                        // Mace strike against shield: 80% of normal damage
                        const shieldDmg = unitDmg * (weapon.shieldDamageMult || 0.80);
                        const sRes = _applyShieldDurabilityHit(victim.heldShield, shieldDmg);
                        damageDealt += sRes.absorbed;
                        unitDmg = sRes.overflow;
                    } else if (hasArmor) {
                        // Mace strike against armor: 80% of normal damage
                        const aResM = _applyArmorHitDamage(victim, hitSegIndex, unitDmg, 1.0, weapon.armorDamageMult || 0.80);
                        hitArmorAbsorbed = aResM.hit;
                        damageDealt += aResM.absorbed;
                        unitDmg = aResM.overflow;
                    }

                    // Multi-segment distribution (up to 3 segments): primary = full, up to 2 adjacent = 1/3 each
                    if (typeof victim.applySegmentDamage === 'function' && unitDmg > 0) {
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

                // Weapon durability wear (Case A): 1/8 of damage dealt on body, armor, or shield hits
                if (damageDealt > 0 && typeof weapon.applyDurabilityDamage === 'function') {
                    weapon.applyDurabilityDamage(damageDealt * 0.125);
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
                    // Shield clip-through overrides default mace penalty (70% raised / 35% unraised, non-stacking)
                    if (shieldBlocked) {
                        _applyShieldClipPenalty(weapon, attacker, victimActiveShield, victim);
                    } else {
                        const retainFrac = hasArmor ? 0.26 : 0.38;
                        _dampFlailHeadMomentum(weapon, retainFrac);
                    }
                    const headMass = (weapon.chain && weapon.chain.headBody && weapon.chain.headBody.mass > 0.1)
                        ? weapon.chain.headBody.mass : Math.max(0.5, weapon.effectiveMass || weapon.baseMass || 2.85);
                    const baseRecoil = shieldBlocked ? 0.52 : (hasArmor ? 0.42 : 0.30);
                    const recoilRatio = Math.min(1.6, (hitMassB / headMass) * baseRecoil);
                    const headRecoilMag = kbMag * recoilRatio;
                    _applyFlailHeadRecoil(weapon, -kbNx * headRecoilMag, -kbNy * headRecoilMag);
                } else if (isDynBladeHit) {
                    // Shield clip-through overrides default axe penalty (70% raised / 35% unraised, non-stacking)
                    if (shieldBlocked) {
                        _applyShieldClipPenalty(weapon, attacker, victimActiveShield, victim);
                    } else if (weapon.isAxe && (enteredSlice || hasArmor)) {
                        const retainAxe = hasArmor ? 0.63 : 0.69;
                        _dampAxeSwingMomentum(weapon, attacker, retainAxe);
                    }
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
                // Concussive daze applies ONLY when hitting the head (segment 0) and not blocked by a shield
                const allowDazeTarget = Boolean(!shieldBlocked && hitSegIndex === 0);
                if (strikeKind !== 'axe_straight_on_no_dmg' && allowDazeTarget) {
                    const rawDaze = Math.min(90, 18 * (weapon.concussiveMult || 1.0));
                    if (typeof victim.addDazeHit === 'function') victim.addDazeHit(rawDaze);
                    else if (typeof victim.addDaze === 'function') victim.addDaze(rawDaze * 0.80);
                }
                if (strikeKind !== 'axe_straight_on_no_dmg' && damageDealt > 0) {
                    _applyWeaponHitstop(victim);
                }
                if (typeof victim.triggerReflexBlink === 'function') {
                    victim.triggerReflexBlink(0.22);
                }

                {
                    let wFxType = null;
                    if (strikeKind === 'sword_slash' || strikeKind === 'armor_hit' || strikeKind === 'axe_slice' || strikeKind === 'axe_armor_bash' || strikeKind === 'axe_shield_bash') {
                        wFxType = 'slice';
                    } else if (strikeKind === 'sword_stab' || strikeKind === 'sword_stab_armor' || strikeKind === 'flail_aoe_crush' || strikeKind === 'flail_shield_bypass' || strikeKind === 'flail_shield_crush') {
                        wFxType = 'bash';
                    } else if (strikeKind === 'sword_clash' || strikeKind === 'sword_clash_armor' || strikeKind === 'shield_blocked' || strikeKind === 'axe_straight_on_no_dmg') {
                        wFxType = 'clash';
                    }
                    if (wFxType) {
                        const hitNodeW = nodes[hitSegIndex];
                        const baseFxAng = Math.atan2((hitNodeW ? hitNodeW.y : primaryHitY) - attacker.y, (hitNodeW ? hitNodeW.x : primaryHitX) - attacker.x);
                        const fxAng = (wFxType === 'bash') ? baseFxAng : (baseFxAng + Math.PI * 0.5);
                        const fxSpd = (wFxType === 'bash') ? Math.max(vEffStab, effectiveSpd) : Math.max(vEffSlash, effectiveSpd);
                        const isSegCut = !shieldBlocked;
                        const segCol = shieldBlocked ? null : (hitArmorAbsorbed ? 0x94a3b8 : ((hitNodeW && hitNodeW.color) ? hitNodeW.color : (victim.color || null)));
                        _spawnWeaponCombatFX(primaryHitX, primaryHitY, wFxType, fxAng, fxSpd, blowStrength, segCol, isSegCut);
                    }
                    if (shieldBlocked || hasArmor || hitArmorAbsorbed) {
                        let surfGraze = false;
                        if (weapon.isFlail) {
                            const hb = (weapon.chain && weapon.chain.headBody && weapon.chain.headBody.velocity) ? weapon.chain.headBody.velocity : null;
                            const hVx = (hb ? hb.x : wepCV.vx) - (victim.vx || 0);
                            const hVy = (hb ? hb.y : wepCV.vy) - (victim.vy || 0);
                            surfGraze = _isWeaponGrazingContact(hVx, hVy, kbNx, kbNy, effectiveSpd);
                        }
                        const surfSpd = weapon.isFlail ? Math.max(effectiveSpd, (weapon.chain && typeof weapon.chain.getHeadSpeed === 'function') ? weapon.chain.getHeadSpeed() : 0) : Math.max(vEffSlash, effectiveSpd);
                        const surfCol = shieldBlocked ? '#6b7280' : '#94a3b8';
                        _spawnWeaponSurfaceFX(weapon, primaryHitX, primaryHitY, -kbNx, -kbNy, surfSpd, surfCol, surfGraze);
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
