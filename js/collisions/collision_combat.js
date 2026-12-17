/**
 * js/collisions/collision_combat.js
 * Tusk-vs-tusk clashing and dynamic tusk-to-body slicing resolution.
 */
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
                if (typeof sfx !== 'undefined' && sfx) {
                    if (typeof sfx.playClashAt === 'function') sfx.playClashAt(hit.x, hit.y);
                    else if (typeof sfx.playClash === 'function') sfx.playClash();
                }

                // 1. Calculate speeds and total impact closing velocity
                const speedA = Math.hypot(a.vx, a.vy);
                const speedB = Math.hypot(b.vx, b.vy);
                const relVx = a.vx - b.vx;
                const relVy = a.vy - b.vy;
                const totalImpactSpeed = Math.max(80, Math.hypot(relVx, relVy));

                // Trigger tusk clash slipstream crescent surge on both whales on collision (active for 2 seconds)
                a.clashSurgeTimer = 2.0;
                b.clashSurgeTimer = 2.0;
                if (typeof a.triggerReflexBlink === 'function') a.triggerReflexBlink(0.2);
                if (typeof b.triggerReflexBlink === 'function') b.triggerReflexBlink(0.2);
                if (typeof a.updateSlashHistory === 'function') a.updateSlashHistory(0.016, true);
                if (typeof b.updateSlashHistory === 'function') b.updateSlashHistory(0.016, true);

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

                    // Dedicated Tusk-to-Tusk Collision Strike FX: Swooping crescent like the Nike logo with motion trail (lasts 1.4s, exactly 1 rendered)
                    const fnClashStrikeFX = (typeof globalThis !== 'undefined' && typeof globalThis.spawnTuskClashStrikeFX === 'function')
                        ? globalThis.spawnTuskClashStrikeFX
                        : (typeof window !== 'undefined' && typeof window.spawnTuskClashStrikeFX === 'function'
                            ? window.spawnTuskClashStrikeFX
                            : (typeof spawnTuskClashStrikeFX === 'function' ? spawnTuskClashStrikeFX : null));
                    if (fnClashStrikeFX) {
                        const clashAngle = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI * 0.5;
                        fnClashStrikeFX(hit.x, hit.y, clashAngle, totalImpactSpeed);
                    }

                    // PixiJS & GSAP Remastered Clash Integration
                    if (typeof rendererPixi !== 'undefined' && rendererPixi) {
                        if (rendererPixi.viewportManager) rendererPixi.viewportManager.triggerShake(1.25);
                        if (rendererPixi.overlayManager) rendererPixi.overlayManager.triggerShockwave(hit.x, hit.y, 25, 140, 500, 380);
                        if (rendererPixi.particlesManager) rendererPixi.particlesManager.emitSparks(hit.x, hit.y, 16);
                    }
                    // Physical velocity recoil impulse on both whales (zero-allocation physics response)
                    const ang = Math.atan2(b.y - a.y, b.x - a.x);
                    const recoilImpulse = 42;
                    a.vx -= Math.cos(ang) * recoilImpulse;
                    a.vy -= Math.sin(ang) * recoilImpulse;
                    b.vx += Math.cos(ang) * recoilImpulse;
                    b.vy += Math.sin(ang) * recoilImpulse;
                }

                const bounceAngleA = Math.atan2(a.y - hit.y, a.x - hit.x);
                const bounceAngleB = Math.atan2(b.y - hit.y, b.x - hit.x);

                // Asymmetric Dynamic Recoil:
                // Slower narwhal absorbs more of the total impact velocity recoil
                const avgSpeed = (speedA + speedB) * 0.5;
                let speedRatioDiff = 0;
                if (avgSpeed > 5) {
                    speedRatioDiff = Math.max(-0.85, Math.min(0.85, (speedA - speedB) / (avgSpeed + 10)));
                }

                const factorA = Math.max(0.15, Math.min(1.85, 1.0 - speedRatioDiff));
                const factorB = Math.max(0.15, Math.min(1.85, 1.0 + speedRatioDiff));

                const densA = (typeof a.getDensity === 'function') ? a.getDensity() : 1.0;
                const densB = (typeof b.getDensity === 'function') ? b.getDensity() : 1.0;

                // Density-weighted Velocity & Momentum Transfer:
                // Higher density whales inflict more velocity on opponents and resist recoil themselves
                let massRatioA = 1.0;
                let massRatioB = 1.0;
                if (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled) {
                    const kbExp = Math.max(0.2, Math.min(2.0, (typeof densityKnockbackMulti !== 'undefined' ? densityKnockbackMulti : 1.0)));
                    massRatioA = Math.max(0.18, Math.min(3.5, Math.pow(densB / densA, kbExp)));
                    massRatioB = Math.max(0.18, Math.min(3.5, Math.pow(densA / densB, kbExp)));
                }

                const baseRecoil = (180 + totalImpactSpeed * 0.35) * globalBounce * combatRecoilMulti;
                const recoilA = baseRecoil * factorA * massRatioA;
                const recoilB = baseRecoil * factorB * massRatioB;

                a.vx += Math.cos(bounceAngleA) * recoilA;
                a.vy += Math.sin(bounceAngleA) * recoilA;
                b.vx += Math.cos(bounceAngleB) * recoilB;
                b.vy += Math.sin(bounceAngleB) * recoilB;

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

                // Overhauled Daze System: Exactly 1 narwhal gets dazed in a clash.
                // If a narwhal is dashing, they are guaranteed NOT to be dazed,
                // unless the other whale is dashing and has higher total velocity (incorporating density).
                const effVelA = speedA * densA;
                const effVelB = speedB * densB;

                let dazedWhale = null;
                if (wasDashingA && wasDashingB) {
                    // Both dashing: whale with lower effective velocity gets dazed
                    if (effVelA > effVelB) {
                        dazedWhale = b;
                    } else if (effVelB > effVelA) {
                        dazedWhale = a;
                    } else {
                        dazedWhale = (Math.random() < 0.5) ? a : b;
                    }
                } else if (wasDashingA && !wasDashingB) {
                    // A is dashing, B is not: A is guaranteed not to be dazed
                    dazedWhale = b;
                } else if (!wasDashingA && wasDashingB) {
                    // B is dashing, A is not: B is guaranteed not to be dazed
                    dazedWhale = a;
                } else {
                    // Neither is dashing: whale with lower effective velocity gets dazed
                    if (effVelA > effVelB) {
                        dazedWhale = b;
                    } else if (effVelB > effVelA) {
                        dazedWhale = a;
                    } else {
                        dazedWhale = (Math.random() < 0.5) ? a : b;
                    }
                }

                const baseStunA = a.isRobo ? advRoboClashStun : advClashStun;
                const baseStunB = b.isRobo ? advRoboClashStun : advClashStun;
                const impactScale = Math.max(0.65, Math.min(1.65, totalImpactSpeed / 320));
                const dazeReducExp = (typeof densityDazeDurationMulti !== 'undefined') ? densityDazeDurationMulti : 1.0;

                if (dazedWhale === a) {
                    const durationScaleA = (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled)
                        ? Math.max(0.18, 1.0 / Math.pow(densA, dazeReducExp))
                        : 1.0;
                    a.disorientTimer = Math.max(0.06, Math.min(2.0, baseStunA * factorA * impactScale * durationScaleA));
                    b.disorientTimer = 0;
                    particles.push(_spawnSpark(hit.x, hit.y, (Math.random() - 0.5) * 80, (Math.random() - 0.5) * 80, '#fef08a'));
                } else {
                    const durationScaleB = (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled)
                        ? Math.max(0.18, 1.0 / Math.pow(densB, dazeReducExp))
                        : 1.0;
                    b.disorientTimer = Math.max(0.06, Math.min(2.0, baseStunB * factorB * impactScale * durationScaleB));
                    a.disorientTimer = 0;
                    particles.push(_spawnSpark(hit.x, hit.y, (Math.random() - 0.5) * 80, (Math.random() - 0.5) * 80, '#fef08a'));
                }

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

            const totalNodes = victim.nodes.length;
            let cutIndex = -1;
            let hitSegIndex = 0;
            let hitSegUb = 0;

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
                            cutIndex = seg + 1;
                            hitSegIndex = seg;
                            hitSegUb = (intersect.ub !== undefined) ? intersect.ub : 0.5;
                            break;
                        }
                    }
                }
                const r = p1.radius;
                if (Math.abs(tusk.tipX - p1.x) <= r && Math.abs(tusk.tipY - p1.y) <= r) {
                    const dTip2 = distSq(tusk.tipX, tusk.tipY, p1.x, p1.y);
                    if (dTip2 < r * r) {
                        cutIndex = seg;
                        hitSegIndex = Math.min(seg, Math.max(0, totalNodes - 2));
                        hitSegUb = 0;
                        break;
                    }
                }
            }

            if (cutIndex !== -1) {
                // Protection Status: Prevents all damage WITHOUT causing knockback!
                if (victim.protectionTimer > 0) {
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playProtectionDeflectAt === 'function') {
                        sfx.playProtectionDeflectAt(tusk.tipX, tusk.tipY);
                    }
                    break;
                }

                // Boss hit grace / spawn invulnerability shield
                const isVictimInvulnerable = victim.invulnTimer > 0 || (victim.isPlayer && (cheatInvincible || isSettingsOpen()));
                if (victim.hitGraceTimer > 0 || isVictimInvulnerable) {
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playProtectionDeflectAt === 'function') {
                        sfx.playProtectionDeflectAt(tusk.tipX, tusk.tipY);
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
                    attacker.disorientTimer = 0.35;
                    particles.push(_spawnSpark(tusk.tipX, tusk.tipY, (Math.random() - 0.5) * 80, (Math.random() - 0.5) * 80, '#ffffff'));
                    break;
                }

                // Dodgeball Mode Rule: Tusks can no longer damage whales in dodgeball mode
                const isDodgeball = (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') ||
                    Boolean((attacker.isDodgeballAI || attacker.jerseyNumber) && (victim.isDodgeballAI || victim.jerseyNumber));
                if (isDodgeball) {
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
                    const fromHeadDist = Math.hypot(fromHeadX, fromHeadY);
                    const rootFrontDot = fromHeadDist > 1.0 ? ((fromHeadX * vhx + fromHeadY * vhy) / fromHeadDist) : headOnDot;
                    if (headOnDot >= 0.7071 && rootFrontDot >= 0.45) {
                        let nx = attacker.x - headNode.x;
                        let ny = attacker.y - headNode.y;
                        const cDist = Math.hypot(nx, ny);
                        if (cDist > 0.001) {
                            nx /= cDist;
                            ny /= cDist;
                        } else {
                            nx = -atkFx;
                            ny = -atkFy;
                        }

                        const densA = (typeof attacker.getDensity === 'function') ? attacker.getDensity() : 1.0;
                        const densV = (typeof victim.getDensity === 'function') ? victim.getDensity() : 1.0;
                        let massRatioA = 1.0;
                        let massRatioV = 1.0;
                        if (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled) {
                            const kbExp = Math.max(0.2, Math.min(2.0, (typeof densityKnockbackMulti !== 'undefined' ? densityKnockbackMulti : 1.0)));
                            massRatioA = Math.max(0.18, Math.min(3.5, Math.pow(densV / densA, kbExp)));
                            massRatioV = Math.max(0.18, Math.min(3.5, Math.pow(densA / densV, kbExp)));
                        }
                        const invMassSum = Math.max(0.01, massRatioA + massRatioV);
                        const gBounce = (typeof globalBounce !== 'undefined' ? globalBounce : 1.0);
                        const recoilMult = (typeof combatRecoilMulti !== 'undefined' ? combatRecoilMulti : 1.0);

                        const relVx = attacker.vx - victim.vx;
                        const relVy = attacker.vy - victim.vy;
                        const totalImpactSpeed = Math.max(80, Math.hypot(relVx, relVy));
                        const vn = relVx * nx + relVy * ny;
                        const elasticImpulse = (vn < 0) ? (-(1.45 * vn) / invMassSum) : 0;
                        const jImpulse = Math.max(140 * gBounce * recoilMult, elasticImpulse * gBounce * recoilMult);

                        attacker.vx += nx * jImpulse * massRatioA;
                        attacker.vy += ny * jImpulse * massRatioA;
                        victim.vx -= nx * jImpulse * massRatioV;
                        victim.vy -= ny * jImpulse * massRatioV;

                        const tipDist = Math.hypot(tusk.tipX - headNode.x, tusk.tipY - headNode.y);
                        const headR = headNode.radius || victim.baseWidth || 28;
                        const sep = Math.max(4, Math.min(18, headR - tipDist + 2));
                        const sepA = sep * (massRatioA / invMassSum);
                        const sepV = sep - sepA;
                        attacker.x += nx * sepA;
                        attacker.y += ny * sepA;
                        if (attacker.nodes && attacker.nodes[0]) {
                            attacker.nodes[0].x += nx * sepA;
                            attacker.nodes[0].y += ny * sepA;
                        }
                        victim.x -= nx * sepV;
                        victim.y -= ny * sepV;
                        headNode.x -= nx * sepV;
                        headNode.y -= ny * sepV;

                        if (attacker.isDashing) {
                            attacker.isDashing = false;
                            attacker.postDashBubbleTimer = (typeof postDashBubbleDuration !== 'undefined' ? postDashBubbleDuration : 0.35);
                            if (typeof siltDisturbanceEnabled !== 'undefined' && siltDisturbanceEnabled && typeof siltTriggerDashEnd !== 'undefined' && siltTriggerDashEnd) {
                                spawnSiltBurst(attacker.x, attacker.y, Math.round((typeof siltAmount !== 'undefined' ? siltAmount : 8) * 0.8), null, Math.PI * 2, 0.9, true);
                            }
                        }

                        attacker.bumpMemoryTimer = 1.5;
                        attacker.lastBumpedEntity = victim;
                        victim.bumpMemoryTimer = 1.5;
                        victim.lastBumpedEntity = attacker;
                        if (typeof attacker.triggerReflexBlink === 'function') attacker.triggerReflexBlink(0.2);
                        if (typeof victim.triggerReflexBlink === 'function') victim.triggerReflexBlink(0.2);

                        for (let s = 0; s < 3; s++) {
                            particles.push(_spawnSpark(tusk.tipX, tusk.tipY, (Math.random() - 0.5) * 90, (Math.random() - 0.5) * 90, '#ffffff'));
                        }
                        if (typeof sfx !== 'undefined' && sfx) {
                            const isRoboCollision = Boolean(attacker.isRobo || victim.isRobo);
                            if (typeof sfx.playBodyBumpAt === 'function') {
                                sfx.playBodyBumpAt(tusk.tipX, tusk.tipY, totalImpactSpeed, isRoboCollision);
                            } else if (typeof sfx.playClashAt === 'function') {
                                sfx.playClashAt(tusk.tipX, tusk.tipY);
                            }
                        }
                        break;
                    }
                }

                const isHeadHit = (cutIndex === 0) || (cutIndex === 1 && hitSegIndex === 0 && hitSegUb < 0.5);
                const requireDashForHeadshot = (typeof headshotRequireDash === 'undefined' || headshotRequireDash);
                const isHeadshot = isHeadHit && !victim.isMothership && !(victim.isRobo && victim.health > 1) && (!requireDashForHeadshot || attackerIsDashing);

                // 25° Angle Gate (Reject parallel strikes < 25 degrees, unless striking head from front/side)
                if (!isHeadshot && totalNodes >= 2 && minAngleRad > 0.001) {
                    const sA = victim.nodes[hitSegIndex];
                    const sB = victim.nodes[Math.min(totalNodes - 1, hitSegIndex + 1)];
                    const segAngle = Math.atan2(sB.y - sA.y, sB.x - sA.x);
                    const deltaTheta = Math.abs(normalizeAngle(attacker.angle - segAngle));
                    const strikeAngle = Math.min(deltaTheta, Math.PI - deltaTheta);

                    if (strikeAngle < minAngleRad) {
                        for (let s = 0; s < 3; s++) {
                            particles.push(_spawnSpark(tusk.tipX, tusk.tipY, (Math.random() - 0.5) * 90, (Math.random() - 0.5) * 90, '#ffffff'));
                        }
                        break;
                    }
                }

                const attackerSpeed = Math.hypot(attacker.vx, attacker.vy);
                const hasMomentum = attacker.isDashing || attackerSpeed > sliceSpeedThresholdSetting * globalBaseSpeed;

                if (!hasMomentum) {
                    const pushAngle = attacker.angle;
                    let pushMulti = 1.0;
                    if (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled) {
                        const densAtk = (typeof attacker.getDensity === 'function') ? attacker.getDensity() : 1.0;
                        const densVic = (typeof victim.getDensity === 'function') ? victim.getDensity() : 1.0;
                        const kbExp = Math.max(0.2, Math.min(2.0, (typeof densityKnockbackMulti !== 'undefined' ? densityKnockbackMulti : 1.0)));
                        pushMulti = Math.max(0.20, Math.min(3.5, Math.pow(densAtk / densVic, kbExp)));
                    }
                    victim.vx += Math.cos(pushAngle) * 160 * globalBounce * pushMulti;
                    victim.vy += Math.sin(pushAngle) * 160 * globalBounce * pushMulti;
                    particles.push(_spawnSpark(tusk.tipX, tusk.tipY, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60, '#ffffff'));
                    break;
                }

                // Slicer Momentum Drag (30% penalty on headshot, 15% on standard cut)
                if (isHeadshot) {
                    const penalty = (typeof headshotMomentumPenalty !== 'undefined') ? headshotMomentumPenalty : 0.30;
                    attacker.vx *= (1.0 - penalty);
                    attacker.vy *= (1.0 - penalty);
                } else {
                    const retentionFactor = Math.max(0.10, 1.0 - advSliceMomentumPenalty);
                    attacker.vx *= retentionFactor;
                    attacker.vy *= retentionFactor;
                }

                const hitNode = isHeadshot ? victim.nodes[0] : (victim.nodes[Math.min(cutIndex, totalNodes - 1)] || victim.nodes[0]);
                const isRoboVictim = !!(victim.isRobo || victim.isMothership);

                if (typeof sfx !== 'undefined' && sfx) {
                    if (isRoboVictim) {
                        if (typeof sfx.playMetalRipAt === 'function') sfx.playMetalRipAt(hitNode.x, hitNode.y);
                        else if (typeof sfx.playSliceAt === 'function') sfx.playSliceAt(hitNode.x, hitNode.y);
                    } else {
                        if (typeof sfx.playMeatySliceAt === 'function') sfx.playMeatySliceAt(hitNode.x, hitNode.y);
                        else if (typeof sfx.playSliceAt === 'function') sfx.playSliceAt(hitNode.x, hitNode.y);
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

                if (bloodyEffectEnabled && !isHeadshot) {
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

                // Remastered WebGL & GPU Particles Hook on Slice
                if (typeof rendererPixi !== 'undefined' && rendererPixi) {
                    if (rendererPixi.viewportManager) rendererPixi.viewportManager.triggerShake(1.5);
                    if (rendererPixi.overlayManager) rendererPixi.overlayManager.triggerShockwave(hitNode.x, hitNode.y, 32, 160, 560, 420);
                    if (rendererPixi.particlesManager) {
                        if (isRoboVictim) rendererPixi.particlesManager.emitSparks(hitNode.x, hitNode.y, 22);
                        else if (bloodyEffectEnabled) rendererPixi.particlesManager.emitBlood(hitNode.x, hitNode.y, 25, victim.color);
                    }
                }

                // Organic Tusk Decal Transmission: impaling or slicing another whale stains the organic tusk
                if (typeof attacker.applyTuskStain === 'function') {
                    attacker.applyTuskStain(victim.color || '#ef4444');
                }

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
                    } else {
                        // Deflect/bump if not having attack momentum, preventing any segment severing
                        const pushAngle = attacker.angle;
                        victim.vx += Math.cos(pushAngle) * 160 * globalBounce;
                        victim.vy += Math.sin(pushAngle) * 160 * globalBounce;
                        particles.push(_spawnSpark(tusk.tipX, tusk.tipY, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60, '#ffffff'));
                    }
                    break;
                }

                // Head struck from the front or side: fatal headshot kills instantly without severing, emits blood/sparks from the head, and intact ragdoll retains flippers
                if (isHeadshot) {
                    const headNode = (victim.nodes && victim.nodes.length > 0) ? victim.nodes[0] : hitNode;

                    if (isRoboVictim) {
                        for (let k = 0; k < 20; k++) {
                            const spd = 60 + Math.random() * 180;
                            const ang = Math.random() * Math.PI * 2;
                            const col = Math.random() < 0.65 ? '#facc15' : (Math.random() < 0.85 ? '#38bdf8' : '#ffffff');
                            particles.push(_spawnSpark(headNode.x, headNode.y, Math.cos(ang) * spd, Math.sin(ang) * spd, col));
                        }
                        if (electricEffectEnabled) {
                            for (let z = 0; z < Math.max(6, electricAmountSetting || 6); z++) {
                                const zap = (typeof getPooledElectricZap === 'function')
                                    ? getPooledElectricZap(headNode.x, headNode.y, (Math.random() - 0.5) * 100, (Math.random() - 0.5) * 100)
                                    : new ElectricZap(headNode.x, headNode.y, (Math.random() - 0.5) * 100, (Math.random() - 0.5) * 100);
                                electricSparks.push(zap);
                            }
                        }
                    }

                    const bloodCount = Math.max(16, bloodAmountSetting || 18);
                    const dropColor = isRoboVictim ? '#171717' : (victim.color || '#ef4444');
                    for (let k = 0; k < bloodCount; k++) {
                        const spd = 45 + Math.random() * 180;
                        const ang = attacker.angle + (Math.random() - 0.5) * 1.8;
                        bloodDroplets.push(_spawnBlood(
                            headNode.x,
                            headNode.y,
                            Math.cos(ang) * spd + attacker.vx * 0.25,
                            Math.sin(ang) * spd + attacker.vy * 0.25,
                            dropColor
                        ));
                    }

                    const fnSliceFX = (typeof globalThis !== 'undefined' && typeof globalThis.spawnSliceSwoopFX === 'function')
                        ? globalThis.spawnSliceSwoopFX
                        : (typeof window !== 'undefined' && typeof window.spawnSliceSwoopFX === 'function'
                            ? window.spawnSliceSwoopFX
                            : (typeof spawnSliceSwoopFX === 'function' ? spawnSliceSwoopFX : null));
                    if (fnSliceFX) {
                        const sliceCol = (headNode && headNode.color) ? headNode.color : (victim.color || '#ef4444');
                        fnSliceFX(headNode.x, headNode.y, attacker.angle, sliceCol, false, 2, attackerSpeed);
                    }

                    attacker.addKill();
                    victim.health = 0;
                    victim.die();

                    const hadTailBeforeCut = (victim.isHealing === 0 && !victim.hasPermanentStump);
                    const intactBody = new SeveredPart(
                        victim.nodes.slice(0),
                        victim.color,
                        {
                            x: victim.vx + Math.cos(attacker.angle) * 50,
                            y: victim.vy + Math.sin(attacker.angle) * 50
                        },
                        (Math.random() - 0.5) * 4.5,
                        true,
                        hadTailBeforeCut,
                        victim.tuskLength,
                        victim.baseWidth,
                        victim.isRobo,
                        victim.isMothership,
                        victim.aiRole,
                        victim.segmentDist,
                        victim.isPlayer,
                        null,
                        cloneVisualVariantForPart(victim, true),
                        true,  // hasFins: TRUE
                        true   // isHeadshot: TRUE
                    );
                    intactBody.isHeadshot = true;
                    intactBody.hasFins = true;
                    intactBody.wasInjured = Boolean(intactBody.wasInjured || (typeof victim.isInjured === 'function' ? victim.isInjured() : false));
                    if (!hadTailBeforeCut && victim.stumpGibProfile) {
                        intactBody.backGibProfile = victim.stumpGibProfile;
                    }
                    intactBody.pinnedToWhale = attacker;
                    intactBody.pinnedTimer = (typeof headshotPinDuration !== 'undefined') ? headshotPinDuration : 0.5;
                    intactBody.ownerWhale = victim;
                    intactBody.ownerName = victim.name;
                    intactBody.ownerTagText = (typeof victim.getTagText === 'function') ? victim.getTagText() : (victim.name || '');
                    intactBody.chargeMeter = victim.chargeMeter;
                    intactBody.maxCharges = victim.maxCharges;
                    intactBody.team = victim.team;
                    intactBody.isRobo = victim.isRobo;
                    intactBody.isPlayer = victim.isPlayer;
                    intactBody.xpOrbCount = (typeof calculateSeveredPartXpOrbs === 'function')
                        ? calculateSeveredPartXpOrbs(victim, victim.nodes.length, victim.nodes.length)
                        : 0;
                    ragdollPieces.push(intactBody);

                    if (victim.isPlayer) {
                        playerHeadRagdoll = intactBody;
                    }
                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('whale:killed', { attacker, victim, isHeadshot: true });
                    }
                    break;
                }

                if (victim.health > 1) {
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
                    attacker.disorientTimer = 0.40;
                    break;
                }

                // Swooping sliding motion particle FX with the color of the segment being sliced
                const fnSliceFX = (typeof globalThis !== 'undefined' && typeof globalThis.spawnSliceSwoopFX === 'function')
                    ? globalThis.spawnSliceSwoopFX
                    : (typeof window !== 'undefined' && typeof window.spawnSliceSwoopFX === 'function'
                        ? window.spawnSliceSwoopFX
                        : (typeof spawnSliceSwoopFX === 'function' ? spawnSliceSwoopFX : null));
                if (fnSliceFX) {
                    const sliceCol = (hitNode && hitNode.color) ? hitNode.color : (victim.color || '#ef4444');
                    fnSliceFX(hitNode.x, hitNode.y, attacker.angle, sliceCol, false, 2, attackerSpeed);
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
                    attacker.addKill();
                    victim.die();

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
                            cloneVisualVariantForPart(victim, false),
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
                            cloneVisualVariantForPart(victim, false),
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
