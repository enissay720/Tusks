// Narwhal AI Entry-Point Wrapper — routes whale decisions through AIUtility
// Preserves Dodgeball AI (AIDodgeball), Mothership AI, In-Love ally defense,
// Robo harvesting/defense, Zombie targeting, and per-sim-step O(N) summary cache.
let _aiTickCacheId = -1;
let _aiTickPlayerChasers = 0;
const _aiTickMotherships = [];

function _syncAiTickCache() {
    const tickId = (typeof globalThis !== 'undefined' && globalThis._simStepTick) ? globalThis._simStepTick : 0;
    if (tickId <= 0 || tickId === _aiTickCacheId) return tickId > 0;
    _aiTickCacheId = tickId;
    let chasers = 0;
    _aiTickMotherships.length = 0;
    for (let i = 0; i < entities.length; i++) {
        const e = entities[i];
        if (!e || e.isDead) continue;
        if (!e.isPlayer && e.aiState === 1 && e.aiTarget && e.aiTarget.isPlayer) chasers++;
        if (e.isMothership) _aiTickMotherships.push(e);
    }
    _aiTickPlayerChasers = chasers;
    return true;
}

Narwhal.prototype.getPlayerChaserCount = function() {
    if (_syncAiTickCache()) {
        const selfChasing = (!this.isPlayer && !this.isDead && this.aiState === 1 && this.aiTarget && this.aiTarget.isPlayer) ? 1 : 0;
        return _aiTickPlayerChasers - selfChasing;
    }
    let count = 0;
    for (let i = 0; i < entities.length; i++) {
        const other = entities[i];
        if (other !== this && !other.isPlayer && !other.isDead && other.aiState === 1 && other.aiTarget && other.aiTarget.isPlayer) {
            count++;
        }
    }
    return count;
};

Narwhal.prototype.getClosestMothership = function() {
    const list = _syncAiTickCache() ? _aiTickMotherships : entities;
    const len = list.length;
    if (len === 0) return null;
    let closest = null;
    let minDistSq = Infinity;
    const bx = this.x, by = this.y;
    for (let i = 0; i < len; i++) {
        const other = list[i];
        if (other && other.isMothership && !other.isDead) {
            const dx = other.x - bx;
            const dy = other.y - by;
            const dSq = dx * dx + dy * dy;
            if (dSq < minDistSq) {
                minDistSq = dSq;
                closest = other;
            }
        }
    }
    return closest;
};

Narwhal.prototype.getMothershipDefenderCount = function(targetMothership) {
    if (!targetMothership) return 0;
    let count = 0;
    for (let i = 0; i < entities.length; i++) {
        const other = entities[i];
        if (other !== this && other.isRobo && !other.isDead && other.aiRole === 'ROBO_DEFEND' && other.targetMothership === targetMothership) {
            count++;
        }
    }
    return count;
};

Narwhal.prototype.checkArmedMineEvacuation = function(dt) {
    const aiUtil = (typeof AIUtility !== 'undefined') ? AIUtility : (typeof window !== 'undefined' ? window.AIUtility : null);
    if (aiUtil && typeof aiUtil.checkMineEvacuation === 'function') {
        return aiUtil.checkMineEvacuation(this, dt);
    }
    this._isEvacuatingMine = false;
    this._isScaredOfMiniMine = false;
    return false;
};

Narwhal.prototype.applyIdleMineAvoidance = function() {
    const aiUtil = (typeof AIUtility !== 'undefined') ? AIUtility : (typeof window !== 'undefined' ? window.AIUtility : null);
    if (aiUtil && typeof aiUtil.applyIdleMineAvoidance === 'function') {
        aiUtil.applyIdleMineAvoidance(this);
    }
};

Narwhal.prototype.updateAI = function(dt) {
    if (this.isNoAI || this.isAiDazeLocked) return;

    const aiUtil = (typeof AIUtility !== 'undefined') ? AIUtility : (typeof window !== 'undefined' ? window.AIUtility : null);

    // Keep AI humanization & daze mistake scaling synchronized once per tick
    const stepDt = (dt > 0 && dt < 0.25) ? dt : 0.016;
    if (typeof this.updateTick !== 'number' || this._aiSimTick !== this.updateTick) {
        this._aiSimTime = (this._aiSimTime || 0) + stepDt;
        if (typeof this.updateTick === 'number') this._aiSimTick = this.updateTick;
    }
    if (typeof this.getAiMistakeChanceBonus === 'function') {
        this.aiMistakeChanceBonus = this.getAiMistakeChanceBonus();
        this.aiEffectiveMistakeChance = this.getEffectiveAiMistakeChance();
    }

    // Dedicated Dodgeball AI Hook (kept completely intact)
    const isDodgeballBot = (this.isDodgeballAI !== false) && (
        (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') ||
        Boolean(this.isDodgeballAI) || (this.aiRole === 'DODGEBALL')
    );
    if (isDodgeballBot && !this.isMothership) {
        const aiDodge = (typeof AIDodgeball !== 'undefined') ? AIDodgeball : (typeof window !== 'undefined' ? window.AIDodgeball : null);
        if (aiDodge && typeof aiDodge.updateBot === 'function') {
            aiDodge.updateBot(this, dt);
            return;
        }
    }

    // Mothership Boss AI (harvesting orbit, wall/obstacle avoidance, threat flee)
    if (this.isMothership) {
        let threat = null;
        let minD = advMothershipAlertRad;
        for (let i = 0; i < entities.length; i++) {
            const other = entities[i];
            if (other !== this && !other.isDead && other.team !== 3) {
                const dx = other.x - this.x;
                const dy = other.y - this.y;
                if (dx > minD || dx < -minD || dy > minD || dy < -minD) continue;
                const d = Math.sqrt(dx * dx + dy * dy);
                if (d < minD) { minD = d; threat = other; }
            }
        }

        if (threat || this.graceTimer > 0) {
            this.isHarvesting = false;
        } else if (mineralDeposits && mineralDeposits.length > 0) {
            let closestDep = null;
            let minDDep = harvestScanRadius;
            for (let i = 0; i < mineralDeposits.length; i++) {
                const dep = mineralDeposits[i];
                if (!dep.isDead) {
                    const dx = dep.x - this.x;
                    const dy = dep.y - this.y;
                    if (dx > minDDep || dx < -minDDep || dy > minDDep || dy < -minDDep) continue;
                    const d = Math.sqrt(dx * dx + dy * dy);
                    if (d < minDDep) { minDDep = d; closestDep = dep; }
                }
            }
            if (closestDep) {
                this.isHarvesting = true;
                this.harvestTarget = closestDep;
            } else {
                this.isHarvesting = false;
            }
        } else {
            this.isHarvesting = false;
        }

        if (this.isHarvesting && this.harvestTarget && !this.harvestTarget.isDead) {
            const orbitR = 190;
            const curAng = angleBetween(this.harvestTarget.x, this.harvestTarget.y, this.x, this.y);
            const nextAng = curAng + 0.35 * dt;
            const targetX = this.harvestTarget.x + Math.cos(nextAng) * orbitR;
            const targetY = this.harvestTarget.y + Math.sin(nextAng) * orbitR;
            this.targetAngle = angleBetween(this.x, this.y, targetX, targetY);
            return;
        }

        const wallMargin = 420;
        let avoidX = 0, avoidY = 0;
        const maxArenaX = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        const maxArenaY = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        if (this.x < wallMargin) avoidX += (wallMargin - this.x) / wallMargin;
        else if (this.x > maxArenaX - wallMargin) avoidX -= (this.x - (maxArenaX - wallMargin)) / wallMargin;
        if (this.y < wallMargin) avoidY += (wallMargin - this.y) / wallMargin;
        else if (this.y > maxArenaY - wallMargin) avoidY -= (this.y - (maxArenaY - wallMargin)) / wallMargin;

        const candObs = (typeof getNearbyObstacles === 'function') ? getNearbyObstacles(this.x, this.y, 350) : obstacles;
        for (let i = 0; i < candObs.length; i++) {
            const obs = candObs[i];
            const dObs = dist(this.x, this.y, obs.x, obs.y);
            const safeR = (obs.radius || Math.max(obs.width, obs.height) * 0.6) + 180;
            if (dObs < safeR && dObs > 1) {
                const push = (safeR - dObs) / safeR;
                avoidX += ((this.x - obs.x) / dObs) * push * 1.2;
                avoidY += ((this.y - obs.y) / dObs) * push * 1.2;
            }
        }

        if (Math.sqrt(avoidX * avoidX + avoidY * avoidY) > 0.15) {
            if (threat) {
                const fleeAng = angleBetween(threat.x, threat.y, this.x, this.y);
                avoidX += Math.cos(fleeAng) * 0.55;
                avoidY += Math.sin(fleeAng) * 0.55;
            }
            this.targetAngle = Math.atan2(avoidY, avoidX);
        } else if (threat) {
            this.targetAngle = angleBetween(threat.x, threat.y, this.x, this.y);
        } else if (Math.random() < 0.015) {
            this.targetAngle += (Math.random() - 0.5) * 0.8;
        }
        return;
    }

    // Freeze all AI swimming/attacking while inLove wear-off heart-shatter animation plays
    if (this.inLoveWearOffActive) {
        this.aiTarget = null;
        this.aiState = 0;
        this.isDashing = false;
        this.isBoosting = false;
        this.isRetracting = false;
        this.isWeaponActive = false;
        this.isLeftWeaponActive = false;
        this.isRightWeaponActive = false;
        this.dashWindupTimer = 0;
        this.retractWindupTimer = 0;
        return;
    }

    const isDefaultOrFlanker = Boolean(this.archetype && (this.archetype.id === 'DEFAULT' || this.archetype.id === 'FLANKER'));

    // In-Love ally defense (Ruby Wand effect: stays close to shooter & prioritizes defending them)
    if (this.inLoveTimer > 0 && this.inLoveOwner && !this.inLoveOwner.isDead) {
        // Respect armed mine evacuation and face-ink blindness even while in love
        if ((this.isRobo || isDefaultOrFlanker) && this.checkArmedMineEvacuation(dt)) {
            return;
        }
        if (isDefaultOrFlanker && !this.isZombie && this.isInked) {
            if (aiUtil && typeof aiUtil.updateBot === 'function') {
                aiUtil.updateBot(this, dt, entities);
            }
            return;
        }
        const lover = this.inLoveOwner;
        let threat = null;
        let curBestSq = 640 * 640;
        for (let i = 0; i < entities.length; i++) {
            const other = entities[i];
            if (!other || other === this || other === lover || other.isDead || other.invulnTimer > 0) continue;
            if (other.inLoveTimer > 0 && other.inLoveOwner === lover) continue;
            if (other.isSquid && other.isHiding) continue;
            const dx = other.x - lover.x;
            const dy = other.y - lover.y;
            if (Math.abs(dx) > 640 || Math.abs(dy) > 640) continue;
            const dSq = dx * dx + dy * dy;
            if (dSq < curBestSq) {
                curBestSq = dSq;
                threat = other;
            }
        }
        if (threat) {
            this.aiTarget = threat;
            this.aiState = 1;
            if (aiUtil && typeof aiUtil.updateBot === 'function') {
                aiUtil.updateBot(this, dt, entities);
            } else {
                const angToEnemy = Math.atan2(threat.y - this.y, threat.x - this.x);
                this.targetAngle = angToEnemy;
                const dEnemy = Math.hypot(threat.x - this.x, threat.y - this.y);
                const canTusk = (this.hasTusk !== false && !(typeof this.hasHeadArmor === 'function' && this.hasHeadArmor()));
                if (canTusk && dEnemy < 260 && this.chargeMeter >= 1.0 && !this.isDashing && this.dashWindupTimer <= 0) {
                    if (typeof this.startBotDashWindupInDirection === 'function') {
                        this.startBotDashWindupInDirection(Math.cos(angToEnemy), Math.sin(angToEnemy));
                    } else {
                        this.startBotDashWindup();
                    }
                }
            }
        } else {
            this.aiTarget = null;
            this.aiState = 0;
            const ldx = lover.x - this.x;
            const ldy = lover.y - this.y;
            const dLover = Math.hypot(ldx, ldy);
            const orbitAng = Math.atan2(ldy, ldx);
            if (dLover > 155) {
                this.targetAngle = orbitAng;
                if (dLover > 360 && this.chargeMeter >= 1.0 && !this.isDashing && this.dashWindupTimer <= 0) {
                    this.startBotDashWindup();
                }
            } else {
                this.targetAngle = normalizeAngle(orbitAng + Math.PI * 0.52);
            }
            if (aiUtil && typeof aiUtil.applyIdleMineAvoidance === 'function') {
                aiUtil.applyIdleMineAvoidance(this);
            }
        }
        return;
    }

    // Immediate armed mine evacuation gate (NavalMines dash when critical; MiniMines swim-only, suppressed when face-inked)
    if (this.isRobo || isDefaultOrFlanker) {
        if (this.checkArmedMineEvacuation(dt)) {
            return;
        }
    }

    // Immediate inked-face disorientation gate for non-zombie whales
    if (isDefaultOrFlanker && !this.isZombie && this.isInked) {
        if (aiUtil && typeof aiUtil.updateBot === 'function') {
            aiUtil.updateBot(this, dt, entities);
        }
        return;
    }

    // Robowhale harvesting & mothership defense role updates
    if (this.isRobo) {
        const mother = this.getClosestMothership();
        const motherInDanger = mother && (!mother.isDead && (mother.graceTimer > 0 || mother.isAlert));

        let nearbyThreat = null;
        const bxR = this.x, byR = this.y;
        for (let i = 0; i < entities.length; i++) {
            const other = entities[i];
            if (other !== this && !other.isDead && other.team !== 3 && other.invulnTimer <= 0) {
                const dx = other.x - bxR;
                const dy = other.y - byR;
                if (dx < 400 && dx > -400 && dy < 400 && dy > -400 && (dx * dx + dy * dy) < 160000) {
                    nearbyThreat = other;
                    break;
                }
            }
        }

        if (this.aiRole === 'HARVESTING') {
            const targetDep = this.aiTarget;
            const depValid = targetDep && targetDep.isMineral && !targetDep.isDead && distSq(this.x, this.y, targetDep.x, targetDep.y) <= (harvestScanRadius * harvestScanRadius);
            if (!depValid || nearbyThreat || motherInDanger) {
                this.aiRole = 'ROBO';
                this.aiTarget = null;
                this.harvestStabTimer = 0;
            }
        } else if (!nearbyThreat && !motherInDanger && mineralDeposits && mineralDeposits.length > 0) {
            let closestDep = null;
            let minDSq = harvestScanRadius * harvestScanRadius;
            for (let i = 0; i < mineralDeposits.length; i++) {
                const dep = mineralDeposits[i];
                if (!dep.isDead) {
                    const dx = dep.x - bxR, dy = dep.y - byR;
                    const dSq = dx * dx + dy * dy;
                    if (dSq < minDSq) { minDSq = dSq; closestDep = dep; }
                }
            }
            if (closestDep) {
                this.aiRole = 'HARVESTING';
                this.aiTarget = closestDep;
                this.harvestStabTimer = Math.random() * harvestStabInterval;
            }
        }

        if (this.aiRole !== 'HARVESTING') {
            if (mother) {
                const dMSq = distSq(this.x, this.y, mother.x, mother.y);
                const currentDefenders = this.getMothershipDefenderCount(mother);
                if (this.aiRole === 'ROBO_DEFEND') {
                    if (dMSq > 1210000 || (this.targetMothership && this.targetMothership.isDead)) {
                        this.aiRole = 'ROBO';
                        this.targetMothership = null;
                    }
                } else if (dMSq < 810000 && currentDefenders < 3) {
                    this.aiRole = 'ROBO_DEFEND';
                    this.targetMothership = mother;
                }
            } else {
                this.aiRole = 'ROBO';
                this.targetMothership = null;
            }
        }
    }

    if (this.aiTarget && this.aiTarget.isSquid && this.aiTarget.isHiding) {
        this.aiTarget = null;
        this.aiState = 0;
    }

    // Periodic target acquisition (preserves attention cap, aggro limit, zombie fight-back threshold, robo focus-fire)
    this.aiTimer -= dt;
    if (this.aiTimer <= 0) {
        this.aiTimer = 0.32 + Math.random() * 0.25;

        if (this.aiRole === 'ROBO_DEFEND' && this.targetMothership && !this.targetMothership.isDead) {
            let interceptTarget = null;
            let closestDistToMother = 550;
            const msX = this.targetMothership.x;
            const msY = this.targetMothership.y;
            for (let i = 0; i < entities.length; i++) {
                const other = entities[i];
                if (other !== this && !other.isDead && other.invulnTimer <= 0 && other.team !== 3 && !(other.isSquid && other.isHiding)) {
                    const dx = other.x - msX;
                    const dy = other.y - msY;
                    if (dx > closestDistToMother || dx < -closestDistToMother || dy > closestDistToMother || dy < -closestDistToMother) continue;
                    const dMother = Math.sqrt(dx * dx + dy * dy);
                    if (dMother < closestDistToMother) {
                        closestDistToMother = dMother;
                        interceptTarget = other;
                    }
                }
            }
            if (interceptTarget) {
                this.aiTarget = interceptTarget;
                this.aiState = 1;
                this.checkPlayerDetection(interceptTarget);
            } else {
                this.aiTarget = null;
                this.aiState = 3;
            }
            return;
        }

        let bestTarget = null;
        let bestScore = -Infinity;
        let candidateWhales = entities;
        if (isDefaultOrFlanker && aiUtil && typeof aiUtil.getTrackedThreats === 'function') {
            const cap = (typeof this.aiAttentionCap === 'number' && this.aiAttentionCap > 0) ? this.aiAttentionCap : 3;
            candidateWhales = aiUtil.getTrackedThreats(this, entities, cap);
        }

        const bx = this.x, by = this.y;
        const fightBackLimit = (typeof defaultAiZombieFightBackTime !== 'undefined' ? defaultAiZombieFightBackTime : (typeof flankerZombieFightBackTime !== 'undefined' ? flankerZombieFightBackTime : 5.0));
        const hasPlayerFriendlyBoost = Boolean(this.team === 1 && !this.isPlayer && isDefaultOrFlanker && player && !player.isDead);
        const isChasingPlayerAtCap = (currentMode === 'FFA' && this.getPlayerChaserCount() >= advAggroLimit);

        for (let ci = 0; ci < candidateWhales.length; ci++) {
            const other = candidateWhales[ci];
            if (!other || other === this || other.isDead || other.invulnTimer > 0) continue;
            if (other.isSquid && other.isHiding) continue;
            if (other.isPlayer && typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled) continue;
            if (!this.canSense(other)) continue;
            if (this.team !== 0 && this.team === other.team) continue;

            if (this.isZombie) {
                if (other.isZombie || other.isTransforming || other.isMothership || other.isMineral) continue;
                const d = dist(bx, by, other.x, other.y);
                let score = 2500 - d;
                if (other.isPlayer) score += 300;
                if (score > bestScore) { bestScore = score; bestTarget = other; }
                continue;
            }
            if (other.isTransforming) continue;
            if (other.isZombie && isDefaultOrFlanker && (this.zombieChasedTimer || 0) < fightBackLimit) continue;
            if (other.isPlayer && isChasingPlayerAtCap && this.aiTarget !== other) continue;

            const d = dist(bx, by, other.x, other.y);
            let score = 1000 - d;
            if (other.isPlayer) score += 150;
            if (!this.isZombie && isDefaultOrFlanker) {
                const od = Math.max(0, Math.min(100, Number(other.dazeValue) || 0));
                if (od >= 80 || other.isAiDazeLocked) score += 360;
                else if (other.isDazedFaceActive || od >= 30) score += 240;
            }
            if (hasPlayerFriendlyBoost && distSq(other.x, other.y, player.x, player.y) < 250000) score += 250;
            if (this.isRobo) {
                for (let rIdx = 0; rIdx < entities.length; rIdx++) {
                    const r = entities[rIdx];
                    if (r !== this && r.isRobo && !r.isDead && r.aiTarget === other) {
                        score += 380;
                        break;
                    }
                }
            }
            if (isDefaultOrFlanker && other.nodes.length > 5) score += 120;
            else if (this.archetype.id === 'DRIFTER') score -= 150;
            else if (this.isRobo) score += 200;
            if (other.isMothership) score += 400;

            if (score > bestScore) { bestScore = score; bestTarget = other; }
        }

        if (bestTarget) {
            this.aiTarget = bestTarget;
            this.aiAimJitter = (Math.random() - 0.5) * this.archetype.jitter;
            this.aiState = 1;
            this.checkPlayerDetection(bestTarget);
        } else {
            this.aiTarget = null;
            this.aiState = 0;
        }
    }

    // Specialized non-combat role steering (Mothership guard, Mineral harvesting, Harvest patrol)
    const isSpecialRole = (this.aiRole === 'ROBO_DEFEND' && this.aiState === 3) ||
                          (this.aiRole === 'HARVESTING' && this.aiTarget && this.aiTarget.isMineral && !this.aiTarget.isDead) ||
                          (this.aiRole === 'REINFORCEMENT_HARVEST');
    if (isSpecialRole) {
        const margin = 260;
        const maxArenaX = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        const maxArenaY = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        if (this.x < margin) { this.targetAngle = 0; return; }
        if (this.x > maxArenaX - margin) { this.targetAngle = Math.PI; return; }
        if (this.y < margin) { this.targetAngle = Math.PI / 2; return; }
        if (this.y > maxArenaY - margin) { this.targetAngle = -Math.PI / 2; return; }
    }
    if (this.dashWindupTimer <= 0) {
        if (this.aiRole === 'ROBO_DEFEND' && this.aiState === 3 && this.targetMothership && !this.targetMothership.isDead) {
            const orbitAngle = performance.now() * 0.0015 + (this.team * 2);
            const orbitR = 190;
            const targetOrbitX = this.targetMothership.x + Math.cos(orbitAngle) * orbitR;
            const targetOrbitY = this.targetMothership.y + Math.sin(orbitAngle) * orbitR;
            this.targetAngle = angleBetween(this.x, this.y, targetOrbitX, targetOrbitY);
            return;
        }

        if (this.aiRole === 'HARVESTING' && this.aiTarget && this.aiTarget.isMineral && !this.aiTarget.isDead) {
            const dep = this.aiTarget;
            const dDep = dist(this.x, this.y, dep.x, dep.y);
            this.harvestStabTimer = (this.harvestStabTimer || 0) + dt;
            if (this.harvestStabTimer >= harvestStabInterval && dep.graceTimer <= 0) {
                this.targetAngle = angleBetween(this.x, this.y, dep.x, dep.y);
                if (dDep < 95) {
                    dep.takeDamage(1, this);
                    this.harvestStabTimer = 0;
                    this.vx -= Math.cos(this.angle) * 70;
                    this.vy -= Math.sin(this.angle) * 70;
                } else {
                    this.vx += Math.cos(this.targetAngle) * 140 * dt;
                    this.vy += Math.sin(this.targetAngle) * 140 * dt;
                    if (dDep < 70) {
                        dep.takeDamage(1, this);
                        this.harvestStabTimer = 0;
                    }
                }
            } else {
                const orbitR = 72;
                const curAng = angleBetween(dep.x, dep.y, this.x, this.y);
                const nextOrbitAng = curAng + 1.25 * dt;
                this.targetAngle = angleBetween(this.x, this.y, dep.x + Math.cos(nextOrbitAng) * orbitR, dep.y + Math.sin(nextOrbitAng) * orbitR);
            }
            return;
        }

        if (this.aiRole === 'REINFORCEMENT_HARVEST') {
            let nearbyDep = null;
            let minD = harvestScanRadius;
            if (mineralDeposits) {
                for (let i = 0; i < mineralDeposits.length; i++) {
                    const dep = mineralDeposits[i];
                    if (!dep.isDead) {
                        const dx = dep.x - this.x;
                        const dy = dep.y - this.y;
                        if (dx > minD || dx < -minD || dy > minD || dy < -minD) continue;
                        const d = Math.sqrt(dx * dx + dy * dy);
                        if (d < minD) { minD = d; nearbyDep = dep; }
                    }
                }
            }

            let enemyThreat = null;
            let minThreatDist = 450;
            for (let i = 0; i < entities.length; i++) {
                const other = entities[i];
                if (other !== this && !other.isDead && other.team !== this.team && other.invulnTimer <= 0) {
                    const dxSelf = other.x - this.x;
                    const dySelf = other.y - this.y;
                    if (dxSelf > minThreatDist || dxSelf < -minThreatDist || dySelf > minThreatDist || dySelf < -minThreatDist) continue;
                    const distToSelf = Math.sqrt(dxSelf * dxSelf + dySelf * dySelf);
                    const distToDep = nearbyDep ? dist(nearbyDep.x, nearbyDep.y, other.x, other.y) : 9999;
                    if ((distToDep < 450 || distToSelf < 320) && distToSelf < minThreatDist) {
                        minThreatDist = distToSelf;
                        enemyThreat = other;
                    }
                }
            }

            if (enemyThreat) {
                this.aiTarget = enemyThreat;
            } else if (nearbyDep) {
                const orbitR = 130;
                const curAng = angleBetween(nearbyDep.x, nearbyDep.y, this.x, this.y);
                const nextAng = curAng + 0.9 * dt;
                this.targetAngle = angleBetween(this.x, this.y, nearbyDep.x + Math.cos(nextAng) * orbitR, nearbyDep.y + Math.sin(nextAng) * orbitR);
                return;
            } else if (player && !player.isDead && dist(this.x, this.y, player.x, player.y) > 240) {
                this.targetAngle = angleBetween(this.x, this.y, player.x, player.y);
                return;
            }
        }
    }

    // Route all whale tactical & steering decisions through the decoupled Utility AI brain.
    // Note: Item pickup/use and weapon/shield behaviors are intentionally excluded in this pass;
    // future milestones will register them via AIUtility.extensionHooks.
    if (aiUtil && typeof aiUtil.updateBot === 'function') {
        aiUtil.updateBot(this, dt, entities);
    }
};
