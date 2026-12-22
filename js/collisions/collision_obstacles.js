/**
 * js/collisions/collision_obstacles.js
 * Obstacle broadphase pushout and Mineral Deposit collisions.
 */
const _obsSpark = (x, y, vx, vy, color) => (typeof getPooledSpark === 'function') ? getPooledSpark(x, y, vx, vy, color) : new Spark(x, y, vx, vy, color);
function resolveObstacleCollisions(alive, count) {
    // 0. Obstacle Collisions (Accelerated via Flatbush Spatial Index)
    const isHarvestObs = (typeof currentMode !== 'undefined' && currentMode === 'HARVEST');
    const obstaclesActive = isHarvestObs || (typeof obstacleSetting === 'undefined' || obstacleSetting !== 'off');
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
