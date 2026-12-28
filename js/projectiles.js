// ProjectileManager Coordinator & Global Exports
/**
 * Centralized Projectile Manager
 * High-performance, zero-allocation coordinator for all projectiles, collision passes, and Pixi rendering.
 */
class ProjectileManager {
    constructor() {
        this.projectiles = [];
        this._aliveWhalesScratch = [];
    }

    register(proj) {
        if (!proj) return;
        if (!this.projectiles.includes(proj)) {
            this.projectiles.push(proj);
        }
    }

    unregister(proj) {
        const idx = this.projectiles.indexOf(proj);
        if (idx !== -1) {
            this.projectiles.splice(idx, 1);
        }
    }

    reset() {
        for (let i = 0; i < this.projectiles.length; i++) {
            const p = this.projectiles[i];
            if (typeof p.dock === 'function') p.dock();
            else p.deactivate();
        }
        this.projectiles.length = 0;
    }

    update(dt, entities, obstacles) {
        if (this.projectiles.length === 0) return;

        // Cache alive whales in zero-allocation scratch buffer
        this._aliveWhalesScratch.length = 0;
        if (entities) {
            for (let i = 0; i < entities.length; i++) {
                const e = entities[i];
                if (e && !e.isDead) this._aliveWhalesScratch.push(e);
            }
        }
        const aliveWhales = this._aliveWhalesScratch;
        const aliveCount = aliveWhales.length;

        for (let pIdx = this.projectiles.length - 1; pIdx >= 0; pIdx--) {
            const proj = this.projectiles[pIdx];
            if (!proj) {
                this.projectiles.splice(pIdx, 1);
                continue;
            }

            proj.update(dt, obstacles);

            // Active collision sweeps for airborne or unanchored dragged harpoons
            if (proj.type === 'HARPOON' && (proj.state === 'FLYING' || proj.state === 'UNANCHORED')) {
                this.checkHarpoonCollisions(proj, aliveWhales, aliveCount, obstacles);
            } else if ((proj.type === 'TRIDENT' || proj.type === 'JAVELIN' || proj.isTrident || proj.isJavelin) && proj.state === 'projectile') {
                // Milestone 5: Ballistic Trident / Javelin collision & armor penetration (NO impact FX)
                this.checkThrownWeaponCollisions(proj, aliveWhales, aliveCount, obstacles);
            }
        }
    }

    /**
     * Milestone 5: Ballistic Trident / Javelin hit detection & armor penetration.
     * Strictly NO weapon impact VFX in this milestone.
     */
    checkThrownWeaponCollisions(proj, aliveWhales, count, obstacles) {
        if (!proj || proj.isDead || proj.state !== 'projectile') return;
        const speed = Math.sqrt((proj.vx || 0) * (proj.vx || 0) + (proj.vy || 0) * (proj.vy || 0));
        if (speed <= 40) {
            if (typeof proj.deactivate === 'function') proj.deactivate();
            return;
        }
        const tipX = (proj.tipX !== undefined) ? proj.tipX : proj.x;
        const tipY = (proj.tipY !== undefined) ? proj.tipY : proj.y;
        const rootX = (proj.rootX !== undefined) ? proj.rootX : proj.x;
        const rootY = (proj.rootY !== undefined) ? proj.rootY : proj.y;
        const hitRad = Math.max(8, proj.radius || 9);

        // 1. Obstacle collision sweep (tip, mid, and root so narrow pillars cannot be skipped)
        const midX = (rootX + tipX) * 0.5;
        const midY = (rootY + tipY) * 0.5;
        if (obstacles && obstacles.length > 0) {
            for (let o = 0; o < obstacles.length; o++) {
                const obs = obstacles[o];
                if (!obs) continue;
                const obsR = (obs.radius || 30) + hitRad;
                if (Math.abs(tipX - obs.x) > obsR + 48 && Math.abs(proj.x - obs.x) > obsR + 48 && Math.abs(rootX - obs.x) > obsR + 48) continue;
                if (Math.abs(tipY - obs.y) > obsR + 48 && Math.abs(proj.y - obs.y) > obsR + 48 && Math.abs(rootY - obs.y) > obsR + 48) continue;
                let hit = null;
                for (let k = 0; k < 3; k++) {
                    const sx = (k === 0) ? tipX : ((k === 1) ? midX : rootX);
                    const sy = (k === 0) ? tipY : ((k === 1) ? midY : rootY);
                    if (typeof obs.resolveCircleCollision === 'function') {
                        hit = obs.resolveCircleCollision(sx, sy, hitRad);
                    } else {
                        const dx = sx - obs.x;
                        const dy = sy - obs.y;
                        const d = Math.sqrt(dx * dx + dy * dy);
                        if (d < obsR && d > 0.001) {
                            hit = { nx: dx / d, ny: dy / d, overlap: obsR - d };
                        }
                    }
                    if (hit) break;
                }
                if (hit) {
                    proj.x += hit.nx * (hit.overlap || 4);
                    proj.y += hit.ny * (hit.overlap || 4);
                    proj.vx = (proj.vx || 0) * -0.25;
                    proj.vy = (proj.vy || 0) * -0.25;
                    if (typeof proj.deactivate === 'function') proj.deactivate();
                    return;
                }
            }
        }

        // 2. Whale & Squid collision & force-gated armor penetration sweep
        const thrower = proj.thrower || null;
        const penThresh = proj.armorPenetrationSpeedThreshold || 650;
        const chargeThresh = proj.armorPenetrationChargeThreshold || 0.42;
        const penForce = Math.max(speed, proj.lastThrowSpeed || 0);
        const dirX = (speed > 0.001) ? (proj.vx / speed) : Math.cos(proj.angle || 0);
        const dirY = (speed > 0.001) ? (proj.vy / speed) : Math.sin(proj.angle || 0);
        const massFavor = proj.combatMassFavor || (1.0 + (Math.max(1, proj.lastThrowerLevel || 1) - 1) * 0.04);
        const pMinX = Math.min(rootX, tipX) - hitRad;
        const pMaxX = Math.max(rootX, tipX) + hitRad;
        const pMinY = Math.min(rootY, tipY) - hitRad;
        const pMaxY = Math.max(rootY, tipY) + hitRad;
        const abx = tipX - rootX;
        const aby = tipY - rootY;
        const abLenSq = abx * abx + aby * aby;
        const sqList = (typeof envSquids !== 'undefined' && Array.isArray(envSquids)) ? envSquids : null;
        const totalPass = sqList ? (count + sqList.length) : count;

        for (let i = 0; i < totalPass; i++) {
            const victim = (i < count) ? aliveWhales[i] : sqList[i - count];
            if (!victim || victim.isDead) continue;
            if (victim === thrower && (proj.selfGraceTimer || 0) > 0) continue;
            if (thrower && thrower.team !== 0 && thrower.team === victim.team) continue;
            if (proj._projHitWhales && proj._projHitWhales.has(victim)) continue;

            if (victim._bbMinX !== undefined) {
                if (pMaxX < victim._bbMinX || pMinX > victim._bbMaxX || pMaxY < victim._bbMinY || pMinY > victim._bbMaxY) continue;
            }

            const nodes = (victim.isSquid && victim.mantleNodes && victim.mantleNodes.length > 0) ? victim.mantleNodes : victim.nodes;
            if (!nodes || nodes.length === 0) continue;
            let hitSeg = -1;
            let hitX = tipX;
            let hitY = tipY;
            for (let n = 0; n < nodes.length; n++) {
                const nd = nodes[n];
                const r = (nd.radius || 14) + hitRad;
                let cx = rootX;
                let cy = rootY;
                if (abLenSq > 0.0001) {
                    let t = ((nd.x - rootX) * abx + (nd.y - rootY) * aby) / abLenSq;
                    if (t < 0) t = 0;
                    else if (t > 1) t = 1;
                    cx = rootX + abx * t;
                    cy = rootY + aby * t;
                }
                const dx = nd.x - cx;
                const dy = nd.y - cy;
                if (dx * dx + dy * dy <= r * r) {
                    hitSeg = n;
                    hitX = nd.x;
                    hitY = nd.y;
                    break;
                }
            }
            if (hitSeg === -1) continue;

            if (proj._projHitWhales) proj._projHitWhales.add(victim);

            const hasArmor = Boolean(victim.hasArmor || victim.isArmored || (typeof victim.armor === 'number' && victim.armor > 0));
            const victimShield = victim.heldShield || null;
            const hasShield = Boolean(
                !victim.isShieldBashing
                && victimShield && !victimShield.isBroken && !victimShield.isDead && !victimShield.isBashing
            );
            const hasEnoughForce = (penForce >= penThresh) || ((proj.lastThrowCharge || 0) >= chargeThresh && speed >= penThresh * 0.70);

            // Milestone 6: 120 ms Shield Parry reflects projectile force & deals zero stamina damage
            if (hasShield && Boolean(victim.isShieldRaised) && victimShield && (typeof victimShield.isParryActive === 'function' ? victimShield.isParryActive() : ((victimShield.parryTimer || 0) > 0))) {
                const _pAng = victim.angle || 0;
                const _inDotP = ((proj.x - victim.x) * Math.cos(_pAng) + (proj.y - victim.y) * Math.sin(_pAng)) / Math.max(1, Math.sqrt((proj.x - victim.x) * (proj.x - victim.x) + (proj.y - victim.y) * (proj.y - victim.y)));
                if (_inDotP > -0.15) {
                    if (typeof victimShield.triggerParryGlow === 'function') victimShield.triggerParryGlow(1.0);
                    else victimShield.parryGlowTimer = 1.0;
                    const reflRatio = (typeof SHIELD_CONFIG !== 'undefined' && SHIELD_CONFIG.parryReflectRatio) ? SHIELD_CONFIG.parryReflectRatio : 0.80;
                    proj.vx = -(proj.vx || 0) * reflRatio;
                    proj.vy = -(proj.vy || 0) * reflRatio;
                    proj.angle = Math.atan2(proj.vy, proj.vx);
                    proj.lastThrower = victim;
                    proj.selfGraceTimer = 0.25;
                    if (proj._projHitWhales) proj._projHitWhales.clear();
                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('shield:parried', { defender: victim, attacker: thrower, shield: victimShield, reflectedForce: speed * reflRatio, x: hitX, y: hitY });
                    }
                    continue;
                }
            }

            let baseDmg = (proj.baseDamage || 50) * Math.max(0.55, Math.min(2.0, speed / 780)) * massFavor;
            let armorPenetrated = false;
            let projBlockedByShield = false;
            if (hasShield && victimShield && !hasEnoughForce) {
                projBlockedByShield = true;
                baseDmg *= (proj.shieldDamageMult || 0.55);
                // Taking hits on raised shields no longer depletes stamina
                if (typeof victimShield.applyDurabilityDamage === 'function') {
                    victimShield.applyDurabilityDamage(baseDmg * (proj.shieldBreakMult || 0.6));
                }
            } else if (hasArmor) {
                if (hasEnoughForce) {
                    // Thrown with sufficient force: penetrates armor!
                    armorPenetrated = true;
                    proj.hasPenetratedArmor = true;
                    baseDmg *= (proj.armorPenetrationDamageMult || 1.25);
                    if (typeof victim.armor === 'number' && victim.armor > 0) {
                        victim.armor = Math.max(0, victim.armor - (baseDmg * (proj.armorBreakMult || 0.85)));
                    }
                } else {
                    baseDmg *= (proj.armorDamageMult || 0.52);
                }
            }

            if (victim.isSquid && typeof killSquidWithTusk === 'function') {
                killSquidWithTusk(victim, thrower);
            } else if (typeof victim.applySegmentDamage === 'function') {
                victim.applySegmentDamage(hitSeg, baseDmg);
            }
            const _shdKbMultP = projBlockedByShield ? ((typeof SHIELD_CONFIG !== 'undefined' && SHIELD_CONFIG.blockKnockbackMult) ? SHIELD_CONFIG.blockKnockbackMult : 0.40) : 1.0;
            const kbMag = (180 + speed * 0.25) * (proj.knockbackMult || 1.0) * massFavor * _shdKbMultP;
            victim.vx = (victim.vx || 0) + dirX * kbMag;
            victim.vy = (victim.vy || 0) + dirY * kbMag;
            if (typeof victim.applyCollisionTorque === 'function') {
                victim.applyCollisionTorque(hitX, hitY, dirX * kbMag, dirY * kbMag, 2.0);
            }
            if (hitSeg === 0 && typeof victim.addDaze === 'function') {
                victim.addDaze(14 * (proj.concussiveMult || 0.8));
            }
            if (!projBlockedByShield && !victim.isSquid && baseDmg > 0) {
                const activeCapP = (typeof fpsCap !== 'undefined' && Number.isFinite(fpsCap)) ? fpsCap : 120;
                const effectiveFpsP = activeCapP > 0 ? activeCapP : 120;
                const hitstopP = 2 + Math.max(0, Math.floor((effectiveFpsP - 60) / 20));
                if ((victim.hitstopFrames || 0) < hitstopP) victim.hitstopFrames = hitstopP;
            }
            if (typeof victim.triggerReflexBlink === 'function') victim.triggerReflexBlink(0.22);
            if (typeof GameEvents !== 'undefined') {
                GameEvents.emit('weapon:projectile_hit', {
                    projectile: proj,
                    weaponType: proj.weaponType,
                    attacker: thrower,
                    victim,
                    segmentIndex: hitSeg,
                    damageDealt: baseDmg,
                    armorPenetrated,
                    speed
                });
            }

            // Deflect/slow down cleanly into world state for re-grab (NO impact FX)
            proj.vx = (proj.vx || 0) * (armorPenetrated ? 0.18 : -0.18);
            proj.vy = (proj.vy || 0) * (armorPenetrated ? 0.18 : -0.18);
            if (typeof proj.deactivate === 'function') proj.deactivate();
            return;
        }
    }

    checkHarpoonCollisions(harpoon, aliveWhales, count, obstacles) {
        const hTipX = harpoon.tipX;
        const hTipY = harpoon.tipY;
        const hRootX = harpoon.rootX;
        const hRootY = harpoon.rootY;
        const shooter = harpoon.shooter;

        // 1. Obstacle Collision Sweep (Harpoon collides directly with arena obstacles)
        if (obstacles && obstacles.length > 0 && (harpoon.state === 'FLYING' || harpoon.state === 'UNANCHORED')) {
            for (let o = 0; o < obstacles.length; o++) {
                const obs = obstacles[o];
                if (!obs) continue;
                const obsRadius = obs.radius || 30;
                const obsHalfW = (obs.width ? obs.width * 0.5 : obsRadius);
                const obsHalfH = (obs.height ? obs.height * 0.5 : obsRadius);
                const obsMaxDim = Math.max(obsRadius, Math.sqrt(obsHalfW * obsHalfW + obsHalfH * obsHalfH));
                const obsBroadR = obsMaxDim + 36.0;
                if (Math.abs(harpoon.x - obs.x) > obsBroadR && Math.abs(hTipX - obs.x) > obsBroadR) continue;
                if (Math.abs(harpoon.y - obs.y) > obsBroadR && Math.abs(hTipY - obs.y) > obsBroadR) continue;
                let hit = null;
                if (typeof obs.resolveCircleCollision === 'function') {
                    hit = obs.resolveCircleCollision(hTipX, hTipY, 8.0);
                    if (!hit && harpoon.state === 'FLYING' && harpoon.prevTipX !== undefined) {
                        // Continuous swept test at midpoint between previous and current tip to prevent high-speed tunneling
                        hit = obs.resolveCircleCollision((hTipX + harpoon.prevTipX) * 0.5, (hTipY + harpoon.prevTipY) * 0.5, 8.0);
                    }
                    if (!hit && harpoon.state === 'UNANCHORED') {
                        hit = obs.resolveCircleCollision(hRootX, hRootY, 8.0);
                        if (!hit) {
                            hit = obs.resolveCircleCollision((hTipX + hRootX) * 0.5, (hTipY + hRootY) * 0.5, 8.0);
                        }
                    }
                } else if (obs.x !== undefined && obs.y !== undefined) {
                    const r = (obs.radius || 30) + 8.0;
                    const d = Math.sqrt((hTipX - obs.x) * (hTipX - obs.x) + (hTipY - obs.y) * (hTipY - obs.y));
                    if (d < r) {
                        const overlap = r - d;
                        const nx = (hTipX - obs.x) / (d || 1);
                        const ny = (hTipY - obs.y) / (d || 1);
                        hit = { nx, ny, overlap };
                    } else if (harpoon.state === 'FLYING' && harpoon.prevTipX !== undefined) {
                        const midX = (hTipX + harpoon.prevTipX) * 0.5;
                        const midY = (hTipY + harpoon.prevTipY) * 0.5;
                        const midD = Math.sqrt((midX - obs.x) * (midX - obs.x) + (midY - obs.y) * (midY - obs.y));
                        if (midD < r) {
                            const overlap = r - midD;
                            const nx = (midX - obs.x) / (midD || 1);
                            const ny = (midY - obs.y) / (midD || 1);
                            hit = { nx, ny, overlap };
                        }
                    }
                }

                if (hit) {
                    if (harpoon.state === 'FLYING') {
                        // Strike obstacle: stop and anchor/embed into obstacle (must be manually retracted)
                        harpoon.state = 'ANCHORED';
                        harpoon.isLodgedInObstacle = true;
                        harpoon.lodgedObstacle = obs;
                        harpoon.isAnchored = true;
                        harpoon.isUnanchored = false;
                        harpoon.vx = 0;
                        harpoon.vy = 0;
                        harpoon.angularVel = 0;
                        harpoon.isDropping = false;
                        harpoon.hasHitFloor = false;

                        harpoon.x += hit.nx * hit.overlap;
                        harpoon.y += hit.ny * hit.overlap;
                        harpoon.lodgedX = harpoon.x;
                        harpoon.lodgedY = harpoon.y;
                        harpoon.lodgedAngle = harpoon.angle;
                        if (obs.x !== undefined && obs.y !== undefined) {
                            harpoon.lodgedRelX = harpoon.x - obs.x;
                            harpoon.lodgedRelY = harpoon.y - obs.y;
                        }

                        // Recompute tip and root immediately
                        harpoon.rootX = harpoon.x - Math.cos(harpoon.angle) * 20.0;
                        harpoon.rootY = harpoon.y - Math.sin(harpoon.angle) * 20.0;
                        harpoon.tipX = harpoon.x + Math.cos(harpoon.angle) * 31.0;
                        harpoon.tipY = harpoon.y + Math.sin(harpoon.angle) * 31.0;

                        const obsCol = obs.baseColor || obs.woodColor || obs.ironColor || obs.color || '#6b7280';
                        if (typeof spawnHarpoonImpactFX === 'function') {
                            const outwardAngle = (hit && (hit.nx !== 0 || hit.ny !== 0))
                                ? Math.atan2(hit.ny, hit.nx)
                                : (harpoon.angle + Math.PI);
                            spawnHarpoonImpactFX(harpoon.tipX, harpoon.tipY, outwardAngle, obsCol, false);
                        }

                        if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
                            sfx.playClashAt(harpoon.tipX, harpoon.tipY);
                        }
                        if (typeof particles !== 'undefined' && typeof _spawnSpark === 'function') {
                            for (let s = 0; s < 4; s++) {
                                particles.push(_spawnSpark(harpoon.tipX, harpoon.tipY, (Math.random() - 0.5) * 80, (Math.random() - 0.5) * 80, '#facc15'));
                            }
                        }
                        if (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.particlesManager) {
                            rendererPixi.particlesManager.emitSparks(harpoon.tipX, harpoon.tipY, 14);
                        }
                        return;
                    } else if (harpoon.state === 'UNANCHORED') {
                        // Dynamic collision response for unanchored harpoon:
                        // Push out of obstacle so it doesn't lodge or penetrate
                        harpoon.x += hit.nx * hit.overlap;
                        harpoon.y += hit.ny * hit.overlap;

                        // Deflect velocity (elastic bounce + tangential sliding)
                        const dot = harpoon.vx * hit.nx + harpoon.vy * hit.ny;
                        if (dot < 0) {
                            const restitution = 0.35;
                            harpoon.vx -= (1 + restitution) * dot * hit.nx;
                            harpoon.vy -= (1 + restitution) * dot * hit.ny;
                            harpoon.vx *= 0.88;
                            harpoon.vy *= 0.88;
                        }
                        harpoon.angularVel = (Math.random() - 0.5) * 5.0;

                        // Cap collision FX to at most 3 per second (0.33s cooldown) to prevent obscene FX spam
                        if (harpoon.collisionFxTimer <= 0) {
                            harpoon.collisionFxTimer = 0.33;
                            const obsCol = obs.baseColor || obs.woodColor || obs.ironColor || obs.color || '#6b7280';
                            if (typeof spawnHarpoonImpactFX === 'function') {
                                const outwardAngle = (hit && (hit.nx !== 0 || hit.ny !== 0))
                                    ? Math.atan2(hit.ny, hit.nx)
                                    : (harpoon.angle + Math.PI);
                                spawnHarpoonImpactFX(hTipX, hTipY, outwardAngle, obsCol, false);
                            }
                            if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
                                sfx.playClashAt(hTipX, hTipY);
                            }
                            if (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.particlesManager) {
                                rendererPixi.particlesManager.emitSparks(hTipX, hTipY, 6);
                            }
                        }
                    }
                } else {
                    // Harpoon scrape check: passes close to obstacle surface without direct impact
                    const dxSeg = hTipX - hRootX;
                    const dySeg = hTipY - hRootY;
                    const lenSq = dxSeg * dxSeg + dySeg * dySeg;
                    const tSeg = lenSq > 0.0001 ? Math.max(0, Math.min(1, ((obs.x - hRootX) * dxSeg + (obs.y - hRootY) * dySeg) / lenSq)) : 0;
                    const projX = hRootX + tSeg * dxSeg;
                    const projY = hRootY + tSeg * dySeg;
                    const distSq = (obs.x - projX) * (obs.x - projX) + (obs.y - projY) * (obs.y - projY);
                    const scrapeMargin = obsRadius + 20.0;
                    if (distSq <= scrapeMargin * scrapeMargin) {
                        const obsId = obs.id !== undefined ? obs.id : o;
                        const canScrape = (harpoon.state === 'UNANCHORED')
                            ? (harpoon.collisionFxTimer <= 0)
                            : (harpoon._scrapedObsSet && !harpoon._scrapedObsSet.has(obsId));
                        if (canScrape) {
                            if (harpoon._scrapedObsSet) harpoon._scrapedObsSet.add(obsId);
                            if (harpoon.state === 'UNANCHORED') harpoon.collisionFxTimer = 0.33;
                            const distObs = Math.sqrt(distSq) || 1;
                            const scrapeX = obs.x + ((projX - obs.x) / distObs) * obsRadius;
                            const scrapeY = obs.y + ((projY - obs.y) / distObs) * obsRadius;
                            const hAngle = Math.atan2(harpoon.vy, harpoon.vx) || harpoon.angle;
                            const hSpeed = Math.sqrt((harpoon.vx) * (harpoon.vx) + (harpoon.vy) * (harpoon.vy)) || harpoon.speed || 650;
                            const obsCol = obs.baseColor || obs.woodColor || obs.ironColor || obs.color || '#6b7280';
                            if (typeof spawnHarpoonScrapeFX === 'function') {
                                spawnHarpoonScrapeFX(scrapeX, scrapeY, hAngle, obsCol, hSpeed);
                            }
                        }
                    }
                }
            }
        }

        // 2. Fauna Collision Sweep (Fish & Crabs)
        if (harpoon.state === 'FLYING' || harpoon.state === 'UNANCHORED') {
            if ((typeof faunaEnabled === 'undefined' || (faunaEnabled && faunaFishEnabled)) && typeof envFish !== 'undefined' && envFish && envFish.length > 0) {
                const fMinX = Math.min(hRootX, hTipX) - 24;
                const fMaxX = Math.max(hRootX, hTipX) + 24;
                const fMinY = Math.min(hRootY, hTipY) - 24;
                const fMaxY = Math.max(hRootY, hTipY) + 24;

                for (let f = envFish.length - 1; f >= 0; f--) {
                    const fish = envFish[f];
                    if (!fish || fish.isDead) continue;
                    if (fish.x < fMinX - 32 || fish.x > fMaxX + 32 || fish.y < fMinY - 32 || fish.y > fMaxY + 32) continue;

                    let hit = false;
                    let cutIndex = 2;
                    if (fish.spine && fish.spine.length > 0) {
                        for (let s = 0; s < fish.spine.length; s++) {
                            const sn = fish.spine[s];
                            const d = (typeof distToSegment === 'function')
                                ? distToSegment(sn.x, sn.y, hRootX, hRootY, hTipX, hTipY)
                                : Math.sqrt((hTipX - sn.x) * (hTipX - sn.x) + (hTipY - sn.y) * (hTipY - sn.y));
                            if (d < (sn.radius || 6) + 14) {
                                hit = true;
                                cutIndex = Math.max(1, Math.min(fish.spine.length - 1, s));
                                break;
                            }
                        }
                    } else {
                        const d = Math.sqrt((hTipX - fish.x) * (hTipX - fish.x) + (hTipY - fish.y) * (hTipY - fish.y));
                        if (d < (fish.radius || 9) + 14) {
                            hit = true;
                        }
                    }

                    if (hit) {
                        if (typeof sliceFishWithTusk === 'function') {
                            sliceFishWithTusk(fish, harpoon.shooter || harpoon, cutIndex);
                        } else {
                            fish.isDead = true;
                        }
                        if (typeof spawnSliceSwoopFX === 'function') {
                            spawnSliceSwoopFX(fish.x, fish.y, harpoon.angle, '#ef4444', false, 1, harpoon.speed);
                        }
                    }
                }
            }

            if ((typeof faunaEnabled === 'undefined' || (faunaEnabled && faunaCrabsEnabled)) && typeof envCrabs !== 'undefined' && envCrabs && envCrabs.length > 0) {
                const fMinX = Math.min(hRootX, hTipX) - 24;
                const fMaxX = Math.max(hRootX, hTipX) + 24;
                const fMinY = Math.min(hRootY, hTipY) - 24;
                const fMaxY = Math.max(hRootY, hTipY) + 24;
                for (let c = envCrabs.length - 1; c >= 0; c--) {
                    const crab = envCrabs[c];
                    if (!crab || crab.isDead) continue;
                    if (crab.x < fMinX - 32 || crab.x > fMaxX + 32 || crab.y < fMinY - 32 || crab.y > fMaxY + 32) continue;
                    const d = (typeof distToSegment === 'function')
                        ? distToSegment(crab.x, crab.y, hRootX, hRootY, hTipX, hTipY)
                        : Math.sqrt((hTipX - crab.x) * (hTipX - crab.x) + (hTipY - crab.y) * (hTipY - crab.y));
                    if (d < (crab.radius || 18) + 14) {
                        crab.isDead = true;
                        if (typeof sliceCrabWithTusk === 'function') {
                            sliceCrabWithTusk(crab, harpoon.shooter || harpoon);
                        }
                        if (typeof spawnSliceSwoopFX === 'function') {
                            spawnSliceSwoopFX(crab.x, crab.y, harpoon.angle, '#f97316', false, 1, harpoon.speed);
                        }
                    }
                }
            }

            if ((typeof faunaEnabled === 'undefined' || (faunaEnabled && faunaSquidsEnabled)) && typeof envSquids !== 'undefined' && envSquids && envSquids.length > 0) {
                const fMinX = Math.min(hRootX, hTipX) - 24;
                const fMaxX = Math.max(hRootX, hTipX) + 24;
                const fMinY = Math.min(hRootY, hTipY) - 24;
                const fMaxY = Math.max(hRootY, hTipY) + 24;
                for (let s = envSquids.length - 1; s >= 0; s--) {
                    const squid = envSquids[s];
                    if (!squid || squid.isDead) continue;
                    if (squid._bbMaxX < fMinX - 24 || squid._bbMinX > fMaxX + 24 || squid._bbMaxY < fMinY - 24 || squid._bbMinY > fMaxY + 24) continue;
                    const d = (typeof distToSegment === 'function')
                        ? distToSegment(squid.x, squid.y, hRootX, hRootY, hTipX, hTipY)
                        : Math.sqrt((hTipX - squid.x) * (hTipX - squid.x) + (hTipY - squid.y) * (hTipY - squid.y));
                    if (d < (squid.radius || 16) + 14) {
                        if (typeof killSquidWithTusk === 'function') {
                            killSquidWithTusk(squid, harpoon.shooter || harpoon);
                        }
                        if (typeof spawnSliceSwoopFX === 'function') {
                            spawnSliceSwoopFX(squid.x, squid.y, harpoon.angle, squid.palette ? squid.palette.head : '#c2413b', false, 1, harpoon.speed);
                        }
                    }
                }
            }
        }

        // 3. Tusk-on-Tusk Clash Deflection Sweep
        for (let i = 0; i < count; i++) {
            const other = aliveWhales[i];
            if (other === shooter || other.isMothership) continue;
            if (shooter && shooter.team !== 0 && shooter.team === other.team) continue;

            // Fast broadphase distance check
            if (Math.abs(harpoon.x - other.x) > 280 || Math.abs(harpoon.y - other.y) > 280) continue;

            // Get enemy tusk
            if (typeof other.getTuskLine === 'function') {
                const tuskB = other.getTuskLine();
                if (tuskB && !tuskB.isDummy) {
                    const hit = (typeof lineIntersectScratch === 'function')
                        ? lineIntersectScratch(hRootX, hRootY, hTipX, hTipY, tuskB.rootX, tuskB.rootY, tuskB.tipX, tuskB.tipY)
                        : (typeof lineIntersect === 'function' ? lineIntersect(hRootX, hRootY, hTipX, hTipY, tuskB.rootX, tuskB.rootY, tuskB.tipX, tuskB.tipY) : null);

                    if (hit) {
                        // TUSK DEFLECTION! Harpoon ricochets, shooter is dazed
                        const clashNormalX = -(tuskB.tipY - tuskB.rootY);
                        const clashNormalY = (tuskB.tipX - tuskB.rootX);
                        const nLen = Math.sqrt(clashNormalX * clashNormalX + clashNormalY * clashNormalY) || 1;
                        const tuskColor = (other && typeof other.getTuskColor === 'function')
                            ? other.getTuskColor()
                            : (other && other.tuskColor ? other.tuskColor : (tuskB && tuskB.color ? tuskB.color : (other && other.isRobo ? '#9ca3af' : (other && other.isZombie ? '#d6d3d1' : '#ece3d4'))));
                        harpoon.deflect(clashNormalX / nLen, clashNormalY / nLen, hit.x, hit.y, tuskColor);
                        if (typeof other.triggerReflexBlink === 'function') {
                            other.triggerReflexBlink(0.2);
                        }
                        return;
                    } else {
                        // Tusk scrape or direct tip contact check: enemy tusk tip strikes harpoon shaft or tip-to-tip contact
                        const d2 = (typeof distToSegment === 'function')
                            ? distToSegment(tuskB.tipX, tuskB.tipY, hRootX, hRootY, hTipX, hTipY)
                            : 999;
                        const dTipToTip = Math.sqrt((hTipX - tuskB.tipX) * (hTipX - tuskB.tipX) + (hTipY - tuskB.tipY) * (hTipY - tuskB.tipY));
                        const minTuskDist = Math.min(d2, dTipToTip);
                        if (minTuskDist <= 7.0) {
                            // Direct contact on tusk tip without crossing: Harpoon ricochets and falls down!
                            const clashNormalX = -(tuskB.tipY - tuskB.rootY);
                            const clashNormalY = (tuskB.tipX - tuskB.rootX);
                            const nLen = Math.sqrt(clashNormalX * clashNormalX + clashNormalY * clashNormalY) || 1;
                            const tuskColor = (other && typeof other.getTuskColor === 'function')
                                ? other.getTuskColor()
                                : (other && other.tuskColor ? other.tuskColor : (tuskB && tuskB.color ? tuskB.color : (other && other.isRobo ? '#9ca3af' : (other && other.isZombie ? '#d6d3d1' : '#ece3d4'))));
                            harpoon.deflect(clashNormalX / nLen, clashNormalY / nLen, (hTipX + tuskB.tipX) * 0.5, (hTipY + tuskB.tipY) * 0.5, tuskColor);
                            if (typeof other.triggerReflexBlink === 'function') {
                                other.triggerReflexBlink(0.2);
                            }
                            return;
                        } else if (minTuskDist <= 22.0) {
                            const whaleId = other.id !== undefined ? other.id : i;
                            if (harpoon._scrapedWhaleSet && !harpoon._scrapedWhaleSet.has(whaleId)) {
                                harpoon._scrapedWhaleSet.add(whaleId);
                                const scrapeX = (hTipX + tuskB.tipX) * 0.5;
                                const scrapeY = (hTipY + tuskB.tipY) * 0.5;
                                const hAngle = Math.atan2(harpoon.vy, harpoon.vx) || harpoon.angle;
                                const hSpeed = Math.sqrt((harpoon.vx) * (harpoon.vx) + (harpoon.vy) * (harpoon.vy)) || harpoon.speed || 650;
                                const tCol = (other && typeof other.getTuskColor === 'function')
                                    ? other.getTuskColor()
                                    : (other && other.tuskColor ? other.tuskColor : (tuskB && tuskB.color ? tuskB.color : (other && other.isRobo ? '#9ca3af' : (other && other.isZombie ? '#d6d3d1' : '#ece3d4'))));
                                if (typeof spawnHarpoonScrapeFX === 'function') {
                                    spawnHarpoonScrapeFX(scrapeX, scrapeY, hAngle, tCol, hSpeed);
                                }
                            }
                        }
                    }
                }
            }
        }

        // 2. Whale Body Segment Impalement Sweep (Projectile Damage & Normal Tusk Damage)
        for (let i = 0; i < count; i++) {
            const victim = aliveWhales[i];
            if (victim === shooter || victim.isDead) continue;
            if (shooter && shooter.team !== 0 && shooter.team === victim.team) continue;
            if (harpoon._piercedWhales && harpoon._piercedWhales.includes(victim)) continue;
            if (Math.abs(harpoon.x - victim.x) > 260 || Math.abs(harpoon.y - victim.y) > 260) continue;

            const totalNodes = victim.nodes ? victim.nodes.length : 0;
            let hitIndex = -1;
            let hitUb = 0.5;

            // Check segments along victim spine
            for (let seg = 0; seg < totalNodes; seg++) {
                const p1 = victim.nodes[seg];
                if (seg < totalNodes - 1) {
                    const p2 = victim.nodes[seg + 1];
                    const hit = (typeof lineIntersectScratch === 'function')
                        ? lineIntersectScratch(hRootX, hRootY, hTipX, hTipY, p1.x, p1.y, p2.x, p2.y)
                        : (typeof lineIntersect === 'function' ? lineIntersect(hRootX, hRootY, hTipX, hTipY, p1.x, p1.y, p2.x, p2.y) : null);
                    if (hit) {
                        hitIndex = seg;
                        hitUb = hit.ub !== undefined ? hit.ub : 0.5;
                        break;
                    }
                }

                // Tip penetration into node radius
                const r = p1.radius || 12;
                if (Math.sqrt((hTipX - p1.x) * (hTipX - p1.x) + (hTipY - p1.y) * (hTipY - p1.y)) <= r) {
                    hitIndex = seg;
                    hitUb = 0;
                    break;
                }
            }

            if (hitIndex !== -1) {
                // Invulnerability / Protection status check strictly ON PHYSICAL IMPACT
                if (victim.protectionTimer > 0 || victim.invulnTimer > 0 || (victim.isPlayer && (typeof cheatInvincible !== 'undefined' && cheatInvincible))) {
                    // Harpoon bounces harmlessly off invulnerable victim on actual physical contact
                    const normX = -(victim.y - harpoon.y);
                    const normY = (victim.x - harpoon.x);
                    const nLen = Math.sqrt(normX * normX + normY * normY) || 1;
                    harpoon.deflect(normX / nLen, normY / nLen, hTipX, hTipY);
                    return;
                }

                if (victim.isSquid) {
                    if (hitIndex === 0 && typeof killSquidWithTusk === 'function') {
                        killSquidWithTusk(victim, shooter);
                    } else if (typeof sliceSquidMantle === 'function') {
                        sliceSquidMantle(victim, Math.max(0, hitIndex - 1), shooter);
                    }
                    harpoon.state = 'FLYING';
                    harpoon.vx *= 0.72;
                    harpoon.vy *= 0.72;
                    harpoon.speed = Math.sqrt((harpoon.vx) * (harpoon.vx) + (harpoon.vy) * (harpoon.vy));
                    if (!harpoon._piercedWhales) harpoon._piercedWhales = [];
                    harpoon._piercedWhales.push(victim);
                    return;
                }

                const snoutPos = harpoon.getSnoutPosition();
                const hitDist = Math.sqrt((harpoon.x - snoutPos.x) * (harpoon.x - snoutPos.x) + (harpoon.y - snoutPos.y) * (harpoon.y - snoutPos.y));
                const isWithinFirst30Percent = (hitDist <= harpoon.maxRange * 0.30);

                const cutIndex = hitIndex + 1;
                const splitIdx = Math.max(2, Math.min(totalNodes - 1, cutIndex));
                const severedCount = totalNodes - cutIndex;
                const percentCut = severedCount / Math.max(1, totalNodes);

                // Headshot Detection: Harpoon tip strikes cranial node 0 or chord segment 0 near head
                const isHeadHit = (hitIndex === 0) || (cutIndex === 0) || (hitIndex === 0 && hitUb < 0.6) || (victim.nodes && victim.nodes[0] && Math.hypot(hTipX - victim.nodes[0].x, hTipY - victim.nodes[0].y) <= (victim.nodes[0].radius || 14) * 1.15);
                const isHeadshot = isHeadHit && !victim.isMothership && !(victim.isRobo && victim.health > 1);

                const frontNodes = isHeadshot ? victim.nodes.slice(0) : victim.nodes.slice(0, splitIdx);
                const backNodes = isHeadshot ? [] : victim.nodes.slice(splitIdx);

                const originalMaxSegments = Math.max(1, Math.floor(victim.maxTargetSegments || totalNodes));
                const remainingRatio = frontNodes.length / originalMaxSegments;
                const isFatalByIntegrity = remainingRatio < (typeof advIntegrityDeathThreshold !== 'undefined' ? advIntegrityDeathThreshold : 0.40);
                const isFatalPercent = percentCut > (typeof advFatalCutPercent !== 'undefined' ? advFatalCutPercent : 0.65);

                // Projectile damage check: If the cut hits already-damaged segments, they sever at NO penalty!
                const hasDamagedSegs = (victim.damagedCutIndex !== null && victim.damagedCutIndex !== undefined && victim.damagedCutIndex < totalNodes);
                const isCuttingAlreadyDamaged = hasDamagedSegs && (cutIndex >= victim.damagedCutIndex);

                let isFatalCut = isHeadshot || (cutIndex <= 2 || isFatalPercent || isFatalByIntegrity || victim.isMothership || frontNodes.length < 3);
                if (isCuttingAlreadyDamaged && !isHeadshot) {
                    isFatalCut = false;
                }

                // If legacy non-severing projectile damage is explicitly enabled, use it
                if (typeof projectileDamageEnabled !== 'undefined' && projectileDamageEnabled) {
                    if (isWithinFirst30Percent) {
                        applyProjectileDamage(victim, harpoon, cutIndex, hitIndex, hitUb, isFatalCut, false);
                        harpoon.state = 'FLYING';
                        harpoon.vx *= 0.70;
                        harpoon.vy *= 0.70;
                        harpoon.speed = Math.sqrt((harpoon.vx) * (harpoon.vx) + (harpoon.vy) * (harpoon.vy));
                        if (!harpoon._piercedWhales) harpoon._piercedWhales = [];
                        harpoon._piercedWhales.push(victim);
                    } else {
                        const attachNodeIdx = Math.max(0, Math.min(cutIndex - 1, (victim.nodes ? victim.nodes.length : 1) - 1));
                        if (victim.nodes && victim.nodes[attachNodeIdx]) {
                            harpoon.x = victim.nodes[attachNodeIdx].x;
                            harpoon.y = victim.nodes[attachNodeIdx].y;
                        }
                        applyProjectileDamage(victim, harpoon, cutIndex, attachNodeIdx, hitUb, isFatalCut, true);
                    }
                    return;
                }

                // Normal tusk damage resolution: Harpoons hurt whales like normal tusks!
                if (isFatalCut) {
                    if (shooter && typeof shooter.addKill === 'function') {
                        shooter.addKill();
                    }
                    victim.die();

                    const hadTailBeforeCut = (victim.isHealing === 0 && !victim.hasPermanentStump && (!victim.maxTargetSegments || (victim.nodes && victim.nodes.length >= Math.floor(victim.maxTargetSegments))) && (!victim.damagedCutIndex));

                    const totalDeathXp = (typeof calculateSeveredPartXpOrbs === 'function')
                        ? calculateSeveredPartXpOrbs(victim, totalNodes, totalNodes)
                        : 10;
                    const headXp = isHeadshot
                        ? totalDeathXp
                        : ((typeof calculateSeveredPartXpOrbs === 'function')
                            ? calculateSeveredPartXpOrbs(victim, frontNodes.length, totalNodes)
                            : Math.round(totalDeathXp * (frontNodes.length / Math.max(1, totalNodes))));
                    const tailXp = isHeadshot ? 0 : Math.max(0, totalDeathXp - headXp);

                    _spawnImmediateLethalXpOrbs(hTipX, hTipY, harpoon.angle, victim.vx, victim.vy, totalDeathXp);
                    const headPart = _spawnWhaleCorpsePieces(victim, harpoon.angle, frontNodes, backNodes, (isHeadshot ? 0 : cutIndex), totalNodes, hadTailBeforeCut, totalDeathXp, headXp, tailXp, isHeadshot);
                    victim.totalXpConsumed = 0;

                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('whale:killed', { attacker: shooter, victim, isHeadshot: Boolean(isHeadshot) });
                    }

                    // Headshot Spark & Blood FX
                    if (isHeadshot) {
                        const headNode = (victim.nodes && victim.nodes.length > 0) ? victim.nodes[0] : { x: hTipX, y: hTipY };
                        const isRoboVictim = !!(victim.isRobo || victim.isMothership);

                        if (isRoboVictim) {
                            if (typeof particles !== 'undefined' && Array.isArray(particles)) {
                                for (let k = 0; k < 20; k++) {
                                    const spd = 60 + Math.random() * 180;
                                    const ang = Math.random() * Math.PI * 2;
                                    const col = Math.random() < 0.65 ? '#facc15' : (Math.random() < 0.85 ? '#38bdf8' : '#ffffff');
                                    const spark = (typeof _spawnSpark === 'function')
                                        ? _spawnSpark(headNode.x, headNode.y, Math.cos(ang) * spd, Math.sin(ang) * spd, col)
                                        : null;
                                    if (spark) particles.push(spark);
                                }
                            }
                            if (typeof electricEffectEnabled !== 'undefined' && electricEffectEnabled && typeof electricSparks !== 'undefined' && Array.isArray(electricSparks)) {
                                for (let z = 0; z < Math.max(6, (typeof electricAmountSetting !== 'undefined' ? electricAmountSetting : 6)); z++) {
                                    const zap = (typeof getPooledElectricZap === 'function')
                                        ? getPooledElectricZap(headNode.x, headNode.y, (Math.random() - 0.5) * 100, (Math.random() - 0.5) * 100)
                                        : (typeof ElectricZap !== 'undefined' ? new ElectricZap(headNode.x, headNode.y, (Math.random() - 0.5) * 100, (Math.random() - 0.5) * 100) : null);
                                    if (zap) electricSparks.push(zap);
                                }
                            }
                        }

                        const bloodCount = Math.max(16, (typeof bloodAmountSetting !== 'undefined' ? bloodAmountSetting : 18));
                        const dropColor = isRoboVictim ? '#171717' : (victim.color || '#ef4444');
                        if (typeof bloodDroplets !== 'undefined' && Array.isArray(bloodDroplets)) {
                            for (let k = 0; k < bloodCount; k++) {
                                const spd = 45 + Math.random() * 180;
                                const ang = harpoon.angle + (Math.random() - 0.5) * 1.8;
                                const bDrop = (typeof _spawnBlood === 'function')
                                    ? _spawnBlood(headNode.x, headNode.y, Math.cos(ang) * spd + (harpoon.vx || 0) * 0.25, Math.sin(ang) * spd + (harpoon.vy || 0) * 0.25, dropColor)
                                    : null;
                                if (bDrop) bloodDroplets.push(bDrop);
                            }
                        }
                    }

                    // Emit slice & kill VFX
                    if (typeof spawnSliceSwoopFX === 'function') {
                        spawnSliceSwoopFX(hTipX, hTipY, harpoon.angle, victim.color || '#ef4444', false, 2, harpoon.speed);
                    }
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playSliceAt === 'function') {
                        sfx.playSliceAt(hTipX, hTipY);
                    }

                    if (isWithinFirst30Percent) {
                        // First 30%: straight through with 30% momentum penalty
                        harpoon.state = 'FLYING';
                        harpoon.vx *= 0.70;
                        harpoon.vy *= 0.70;
                        harpoon.speed = Math.sqrt((harpoon.vx) * (harpoon.vx) + (harpoon.vy) * (harpoon.vy));
                        if (!harpoon._piercedWhales) harpoon._piercedWhales = [];
                        harpoon._piercedWhales.push(victim);
                    } else {
                        // Fatal cut in last 70%: hooks onto the resulting corpse piece (headPart)!
                        const attachNodeIdx = isHeadshot ? 0 : Math.max(0, frontNodes.length - 1);
                        if (headPart && headPart.nodes && headPart.nodes[attachNodeIdx]) {
                            harpoon.x = headPart.nodes[attachNodeIdx].x;
                            harpoon.y = headPart.nodes[attachNodeIdx].y;
                        }
                        if (headPart) {
                            harpoon.attach(headPart, attachNodeIdx, hitUb);
                        } else {
                            harpoon.state = 'UNANCHORED';
                            harpoon.vx = (shooter ? shooter.vx : 0);
                            harpoon.vy = (shooter ? shooter.vy : 0);
                        }
                    }
                } else {
                    // Non-Fatal Slice: Body segments ARE severed into ragdolls just like normal tusks!
                    const hadTailBeforeCut = (victim.isHealing === 0 && !victim.hasPermanentStump && (!victim.maxTargetSegments || (victim.nodes && victim.nodes.length >= Math.floor(victim.maxTargetSegments))) && (!victim.damagedCutIndex));

                    victim.nodes = frontNodes;
                    victim.isHealing = 1;
                    if (isCuttingAlreadyDamaged || (victim.damagedCutIndex !== null && victim.damagedCutIndex >= frontNodes.length)) {
                        victim.damagedCutIndex = null;
                    }
                    victim.bleedTimer = (typeof bloodDurationSetting !== 'undefined') ? bloodDurationSetting : 3.5;
                    victim.recalculateNodeRadii();
                    victim.protectionTimer = (typeof advProtectionDuration !== 'undefined') ? advProtectionDuration : 1.5;
                    if (victim.isZombie) {
                        victim.hasPermanentStump = false;
                    }

                    if (typeof victim.onDamaged === 'function') {
                        victim.onDamaged();
                    } else if (typeof victim.emitStateSound === 'function') {
                        victim.emitStateSound('damaged');
                    }

                    const SeveredPartClass = (typeof SeveredPart !== 'undefined') ? SeveredPart : (typeof global !== 'undefined' ? global.SeveredPart : null);
                    if (SeveredPartClass && backNodes.length >= 1 && typeof ragdollPieces !== 'undefined' && Array.isArray(ragdollPieces)) {
                        const severedTail = new SeveredPartClass(
                            backNodes,
                            victim.color,
                            {
                                x: victim.vx + Math.cos(harpoon.angle) * 75,
                                y: victim.vy + Math.sin(harpoon.angle) * 75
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
                            (typeof cloneVisualVariantForPart === 'function' ? cloneVisualVariantForPart(victim, false, frontNodes.length) : null),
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

                    if (shooter && typeof shooter.addKill === 'function') {
                        shooter.addKill();
                    }
                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('whale:sliced', { attacker: shooter, victim, percentCut, cutIndex });
                    }

                    // Multi-HP handling (e.g. Robos / Motherships)
                    if (victim.health && victim.health > 1) {
                        victim.health--;
                    }

                    // Pain, blink, and slice effects
                    if (typeof victim.triggerReflexBlink === 'function') {
                        victim.triggerReflexBlink(0.35);
                    }
                    if (typeof spawnBloodAtNode === 'function') {
                        spawnBloodAtNode(victim, Math.min(hitIndex, frontNodes.length - 1));
                    }
                    if (typeof spawnSliceSwoopFX === 'function') {
                        spawnSliceSwoopFX(hTipX, hTipY, harpoon.angle, victim.color || '#ef4444', false, 1, harpoon.speed * 0.7);
                    }
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playSliceAt === 'function') {
                        sfx.playSliceAt(hTipX, hTipY);
                    }

                    victim.harpoonThrashTimer = 2.0;
                    victim.harpoonThrashElapsed = 0;

                    if (isWithinFirst30Percent) {
                        // First 30%: Straight through with 30% momentum penalty!
                        harpoon.state = 'FLYING';
                        harpoon.vx *= 0.70;
                        harpoon.vy *= 0.70;
                        harpoon.speed = Math.sqrt((harpoon.vx) * (harpoon.vx) + (harpoon.vy) * (harpoon.vy));
                        if (!harpoon._piercedWhales) harpoon._piercedWhales = [];
                        harpoon._piercedWhales.push(victim);
                    } else {
                        // Last 70%: Anchors to the segment that wasn't severed, so basically the end of the whale that remains
                        const attachNodeIdx = Math.max(0, frontNodes.length - 1);
                        const n0 = frontNodes[attachNodeIdx];
                        if (n0) {
                            harpoon.x = n0.x;
                            harpoon.y = n0.y;
                        }
                        harpoon.attach(victim, attachNodeIdx, hitUb);
                    }
                }
                return;
            }
        }

        // 4. Note: Harpoons do NOT collide with or hook onto floating corpses or severed segments.
        // They only anchor to whales or segments that were struck while the whale was alive.
    }

    renderPixi(graphics, camera, width, height) {
        if (!graphics) return;
        const len = this.projectiles.length;
        if (len === 0) {
            if (graphics._hasVectorContent) {
                graphics.clear();
                graphics._hasVectorContent = false;
            }
            return;
        }
        graphics.clear();
        graphics._hasVectorContent = false;
        graphics.visible = true;

        const camX = (camera && camera.x !== undefined) ? camera.x : 0;
        const camY = (camera && camera.y !== undefined) ? camera.y : 0;
        const viewW = width || 1920;
        const viewH = height || 1080;
        const pad = 1200; // Generous margin for full rope tether extension (~1020px range)
        const viewL = camX - pad;
        const viewR = camX + viewW + pad;
        const viewT = camY - pad;
        const viewB = camY + viewH + pad;

        for (let i = 0; i < len; i++) {
            const proj = this.projectiles[i];
            if (!proj) continue;
            if (proj.x < viewL || proj.x > viewR || proj.y < viewT || proj.y > viewB) {
                if (!proj.isDocked && proj.shooter) {
                    if (proj.shooter.x < viewL || proj.shooter.x > viewR || proj.shooter.y < viewT || proj.shooter.y > viewB) {
                        continue;
                    }
                } else {
                    continue;
                }
            }
            if (typeof proj.renderPixi === 'function') {
                proj.renderPixi(graphics);
            }
        }
    }

    renderPixiShadows(shadowGraphics, camera, width, height) {
        if (!shadowGraphics) return;
        const len = this.projectiles.length;
        if (len === 0) return;

        const camX = (camera && camera.x !== undefined) ? camera.x : 0;
        const camY = (camera && camera.y !== undefined) ? camera.y : 0;
        const viewW = width || 1920;
        const viewH = height || 1080;
        const pad = 1200; // Generous margin for full rope tether extension (~1020px range)
        const viewL = camX - pad;
        const viewR = camX + viewW + pad;
        const viewT = camY - pad;
        const viewB = camY + viewH + pad;

        const gOpacity = (typeof config !== 'undefined' && config.groundShadowOpacity !== undefined)
            ? config.groundShadowOpacity
            : (typeof globalShadowOpacity !== 'undefined' ? globalShadowOpacity : 0.65);

        for (let i = 0; i < len; i++) {
            const proj = this.projectiles[i];
            if (!proj || proj.isDocked) continue;
            if (proj.x < viewL || proj.x > viewR || proj.y < viewT || proj.y > viewB) {
                if (proj.shooter) {
                    if (proj.shooter.x < viewL || proj.shooter.x > viewR || proj.shooter.y < viewT || proj.shooter.y > viewB) {
                        continue;
                    }
                } else {
                    continue;
                }
            }
            if (typeof proj.renderPixiShadow === 'function') {
                proj.renderPixiShadow(shadowGraphics, gOpacity);
            }
        }
    }

    renderPixiReticle(graphics, camera, width, height) {
        if (!graphics) return;
        const p = (typeof player !== 'undefined' && player) ? player : null;
        if (p && p.isHarpoonWhale && p.harpoon && !p.isDead && typeof p.harpoon.renderPixiReticle === 'function') {
            p.harpoon.renderPixiReticle(graphics, camera);
        } else if (typeof renderPixiDodgeballReticle === 'function') {
            renderPixiDodgeballReticle(graphics, camera, width, height);
        }
    }
}

// Global instance
const projectileManager = new ProjectileManager();
projectileManager.applyProjectileDamage = applyProjectileDamage;
if (typeof window !== 'undefined') {
    window.projectileManager = projectileManager;
    window.Projectile = Projectile;
    window.RopeTether = RopeTether;
    window.HarpoonProjectile = HarpoonProjectile;
    window.ProjectileManager = ProjectileManager;
    window.applyProjectileDamage = applyProjectileDamage;
}
if (typeof globalThis !== 'undefined') {
    globalThis.projectileManager = projectileManager;
    globalThis.Projectile = Projectile;
    globalThis.RopeTether = RopeTether;
    globalThis.HarpoonProjectile = HarpoonProjectile;
    globalThis.ProjectileManager = ProjectileManager;
    globalThis.applyProjectileDamage = applyProjectileDamage;
}
