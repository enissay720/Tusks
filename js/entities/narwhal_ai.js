// Narwhal AI Targeting, Mine Evacuation & Decision Loop
// Per-sim-step O(N) summary cache to eliminate O(N^2) chaser/mothership scans across 24+ bots
let _aiTickCacheId = -1;
let _aiTickPlayerChasers = 0;
let _aiTickPlayerChasersMinusSelf = false;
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
}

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
}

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
}

Narwhal.prototype.checkArmedMineEvacuation = function(dt) {
    const hasNaval = (typeof navalMines !== 'undefined' && navalMines && navalMines.length > 0);
    const hasItems = (typeof grabbableItems !== 'undefined' && grabbableItems && grabbableItems.length > 0);
    if (!hasNaval && !hasItems) {
        this._isEvacuatingMine = false;
        return false;
    }

    const threatRadius = 720;
    const threatRadiusSq = threatRadius * threatRadius;
    const miniThreatRadius = 600;
    const miniThreatRadiusSq = miniThreatRadius * miniThreatRadius;
    const inkBlindThreshold = 0.15;
    const headInkStrength = (typeof this.getHeadInkEffectStrength === 'function') ? this.getHeadInkEffectStrength() : 0.0;
    const isInkBlind = headInkStrength > inkBlindThreshold;
    let fleeVx = 0;
    let fleeVy = 0;
    let armedCount = 0;
    let minDistArmed = Infinity;
    let shouldEmergencyDash = false;
    let sawMiniMine = false;
    let sawNavalMine = false;

    const bx = this.x;
    const by = this.y;

    if (hasNaval) {
        for (let i = 0; i < navalMines.length; i++) {
            const mine = navalMines[i];
            if (!mine || !mine.isArmed || mine.isDead || mine.isExploded) continue;

            const dx = bx - mine.x;
            const dy = by - mine.y;

            // Coarse AABB broadphase pruning before distance math
            if (Math.abs(dx) >= threatRadius || Math.abs(dy) >= threatRadius) continue;

            const dSq = dx * dx + dy * dy;
            if (dSq < threatRadiusSq) {
                const d = Math.sqrt(dSq);
                if (d < minDistArmed) minDistArmed = d;
                if (d < 480) shouldEmergencyDash = true;

                // Stronger repulsion the closer the mine is
                const weight = (threatRadius - d) / threatRadius;
                const invD = d > 0.001 ? (1.0 / d) : 1.0;
                fleeVx += dx * invD * weight;
                fleeVy += dy * invD * weight;
                armedCount++;
                sawNavalMine = true;
            }
        }
    }

    // Inked-face whales cannot detect MiniMines at all (no fleeing or steering away)
    if (hasItems && !isInkBlind) {
        for (let i = 0; i < grabbableItems.length; i++) {
            const item = grabbableItems[i];
            if (!item || item.isDead || item.isExploded) continue;
            if (!item.isArmed && item.state !== 'armed') continue;

            const dx = bx - item.x;
            const dy = by - item.y;

            // Coarse AABB broadphase pruning before distance math
            if (dx >= miniThreatRadius || dx <= -miniThreatRadius || dy >= miniThreatRadius || dy <= -miniThreatRadius) continue;

            const dSq = dx * dx + dy * dy;
            if (dSq < miniThreatRadiusSq) {
                const d = Math.sqrt(dSq);
                if (d < minDistArmed) minDistArmed = d;
                // Swim only when scared of an armed MiniMine — never trigger dash for MiniMines

                const weight = (miniThreatRadius - d) / miniThreatRadius;
                const invD = d > 0.001 ? (1.0 / d) : 1.0;
                fleeVx += dx * invD * weight;
                fleeVy += dy * invD * weight;
                armedCount++;
                sawMiniMine = true;
            }
        }
    }

    if (armedCount === 0) {
        this._isEvacuatingMine = false;
        this._isScaredOfMiniMine = false;
        return false;
    }

    this._isEvacuatingMine = true;
    this._isScaredOfMiniMine = sawMiniMine;
    this.aiState = 2; // Flee state
    this.aiTarget = null;

    // Cushion against arena walls so fleeing bot doesn't get cornered against boundary
    const wallMargin = 260;
    const maxArenaX = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
    const maxArenaY = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
    if (bx < wallMargin) fleeVx += (wallMargin - bx) / wallMargin * 1.5;
    else if (bx > maxArenaX - wallMargin) fleeVx -= (bx - (maxArenaX - wallMargin)) / wallMargin * 1.5;

    if (by < wallMargin) fleeVy += (wallMargin - by) / wallMargin * 1.5;
    else if (by > maxArenaY - wallMargin) fleeVy -= (by - (maxArenaY - wallMargin)) / wallMargin * 1.5;

    const fleeMag = Math.sqrt(fleeVx * fleeVx + fleeVy * fleeVy);
    if (fleeMag > 0.001) {
        this.targetAngle = Math.atan2(fleeVy, fleeVx);
    }

    // Emergency omnidirectional dash escape only for NavalMines (strictly swim-only for MiniMine fear)
    const hasCharges = this.isRobo ? ((this.fuel !== undefined ? this.fuel : this.chargeMeter * 33.3) > 5) : (this.chargeMeter >= 1.0);
    if (sawNavalMine && shouldEmergencyDash && hasCharges && !this.isDashing && !this.isBoosting && this.dashWindupTimer <= 0 && this.retractWindupTimer <= 0) {
        if (typeof this.dashInDirection === 'function' && !this.isRobo) {
            this.dashInDirection(Math.cos(this.targetAngle), Math.sin(this.targetAngle));
        } else {
            const angleDiff = Math.abs(normalizeAngle(this.targetAngle - this.angle));
            if (angleDiff < 1.05) { // Facing outward away from mine (~60 deg)
                this.startBotDashWindup();
            }
        }
    }

    return true;
}

Narwhal.prototype.applyIdleMineAvoidance = function() {
    if (typeof navalMines === 'undefined' || !navalMines || navalMines.length === 0) return;
    if (this.dashWindupTimer > 0 || this.isDashing) return;

    const avoidDist = 115;
    const avoidDistSq = avoidDist * avoidDist;
    const bx = this.x;
    const by = this.y;

    for (let i = 0; i < navalMines.length; i++) {
        const mine = navalMines[i];
        // Skip armed, dead, or exploded mines (armed mines handled in checkArmedMineEvacuation)
        if (!mine || mine.isArmed || mine.isDead || mine.isExploded) continue;

        const dx = mine.x - bx;
        const dy = mine.y - by;

        // Coarse AABB broadphase pruning before distance math
        if (Math.abs(dx) >= avoidDist || Math.abs(dy) >= avoidDist) continue;

        const dSq = dx * dx + dy * dy;
        if (dSq < avoidDistSq) {
            const d = Math.sqrt(dSq);
            if (d < 1) continue;

            // Critical contact proximity (< 80px): immediate radial push away from prongs
            if (d < 80) {
                const awayAng = Math.atan2(by - mine.y, bx - mine.x);
                const pushFactor = Math.min(0.85, (80 - d) / 40 + 0.45);
                this.targetAngle = lerpAngle(this.targetAngle, awayAng, pushFactor);
            } else {
                // Forward collision projection check
                const angToMine = Math.atan2(dy, dx);
                const relBearing = normalizeAngle(angToMine - this.targetAngle);

                if (Math.abs(relBearing) < 1.45) { // Mine in forward hemisphere (~83 deg)
                    const dForward = d * Math.cos(relBearing);
                    const dPerp = Math.abs(d * Math.sin(relBearing));

                    // Check if path intersects clearance envelope (~72px width)
                    if (dForward > 0 && dPerp < 72) {
                        let divertSide = relBearing >= 0 ? -1 : 1;

                        // Prevent diverting directly into an arena wall
                        const margin = 220;
                        const maxArenaX = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
                        const maxArenaY = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
                        const testAng = this.targetAngle + divertSide * 0.8;
                        if ((bx < margin && Math.cos(testAng) < 0) ||
                            (bx > maxArenaX - margin && Math.cos(testAng) > 0) ||
                            (by < margin && Math.sin(testAng) < 0) ||
                            (by > maxArenaY - margin && Math.sin(testAng) > 0)) {
                            divertSide = -divertSide;
                        }

                        const clearanceDeficit = (72 - dPerp) / 72;
                        const divertAmount = divertSide * (0.45 + clearanceDeficit * 0.75);
                        this.targetAngle = normalizeAngle(this.targetAngle + divertAmount);
                    }
                }
            }
        }
    }
}

Narwhal.prototype.updateAI = function(dt) {
    if (this.isNoAI || this.isAiDazeLocked) return;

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

    // Dedicated Dodgeball AI Hook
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

        // Mothership Harvesting State & Interruption Gate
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
            // Slow orbital circumnavigation around the deposit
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
        for (let obs of candObs) {
            const dObs = dist(this.x, this.y, obs.x, obs.y);
            const safeR = (obs.radius || Math.max(obs.width, obs.height) * 0.6) + 180;
            if (dObs < safeR && dObs > 1) {
                const push = (safeR - dObs) / safeR;
                avoidX += ((this.x - obs.x) / dObs) * push * 1.2;
                avoidY += ((this.y - obs.y) / dObs) * push * 1.2;
            }
        }

        // (threat was determined above)

        if (Math.sqrt(avoidX * avoidX + avoidY * avoidY) > 0.15) {
            if (threat) {
                const fleeAng = angleBetween(threat.x, threat.y, this.x, this.y);
                avoidX += Math.cos(fleeAng) * 0.55;
                avoidY += Math.sin(fleeAng) * 0.55;
            }
            this.targetAngle = Math.atan2(avoidY, avoidX);
        } else if (threat) {
            this.targetAngle = angleBetween(threat.x, threat.y, this.x, this.y);
        } else {
            if (Math.random() < 0.015) this.targetAngle += (Math.random() - 0.5) * 0.8;
        }
        return;
    }

    // Naval Mine Armed Evacuation: defaultAI and Robo bots run for their lives if a mine is triggered!
    if (this.isRobo || (this.archetype && (this.archetype.id === 'DEFAULT' || this.archetype.id === 'FLANKER'))) {
        if (this.checkArmedMineEvacuation(dt)) {
            return; // Evacuating armed mine; bypasses standard combat/harvesting
        }
    }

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

        // Harvesting State Interruption Gates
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
                } else {
                    if (dMSq < 810000 && currentDefenders < 3) {
                        this.aiRole = 'ROBO_DEFEND';
                        this.targetMothership = mother;
                    }
                }
            } else {
                this.aiRole = 'ROBO';
                this.targetMothership = null;
            }
        }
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

    // In-Love ally defense (Ruby Wand effect: stays close to shooter & prioritizes defending them)
    if (this.inLoveTimer > 0 && this.inLoveOwner && !this.inLoveOwner.isDead) {
        const lover = this.inLoveOwner;
        let threat = null;
        let bestThreatDist = 640;
        const bestThreatDistSq = bestThreatDist * bestThreatDist;
        let curBestSq = bestThreatDistSq;
        for (let i = 0; i < entities.length; i++) {
            const other = entities[i];
            if (!other || other === this || other === lover || other.isDead || other.invulnTimer > 0) continue;
            if (other.inLoveTimer > 0 && other.inLoveOwner === lover) continue;
            if (other.isSquid && other.isHiding) continue;
            const dx = other.x - lover.x;
            const dy = other.y - lover.y;
            if (Math.abs(dx) > bestThreatDist || Math.abs(dy) > bestThreatDist) continue;
            const dSq = dx * dx + dy * dy;
            if (dSq < curBestSq) {
                curBestSq = dSq;
                threat = other;
            }
        }
        if (threat) {
            this.aiTarget = threat;
            this.aiState = 1;
            const angToEnemy = Math.atan2(threat.y - this.y, threat.x - this.x);
            this.targetAngle = angToEnemy;
            const dEnemy = Math.hypot(threat.x - this.x, threat.y - this.y);
            if (dEnemy < 260 && this.chargeMeter >= 1.0 && !this.isDashing && this.dashWindupTimer <= 0) {
                if (typeof this.startBotDashWindupInDirection === 'function') {
                    this.startBotDashWindupInDirection(Math.cos(angToEnemy), Math.sin(angToEnemy));
                } else {
                    this.startBotDashWindup();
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
                // Affectionately orbit close to the shooter
                this.targetAngle = normalizeAngle(orbitAng + Math.PI * 0.52);
            }
        }
        return;
    }

    // Default / Flanker AI: Inked Disorientation, Pre-Ink Evasion, Predictive Dodging & Zombie Avoidance
    if ((this.archetype.id === 'DEFAULT' || this.archetype.id === 'FLANKER') && !this.isZombie) {
        const aiModule = (typeof AIDefault !== 'undefined') ? AIDefault : (typeof AIFlanker !== 'undefined' ? AIFlanker : null);
        if (this.isInked) {
            if (aiModule && typeof aiModule.updateInkedBehavior === 'function') {
                aiModule.updateInkedBehavior(this, dt);
            } else {
                this.aiTarget = null;
                this.aiState = 0;
                this._inkShakePhase = (this._inkShakePhase || 0) + (dt || 0.016) * 7.6;
                this.targetAngle = normalizeAngle((this._inkShakeBaseAngle || this.angle) + Math.sin(this._inkShakePhase) * 0.95);
            }
            return;
        }
        if (aiModule) {
            if (typeof aiModule.checkSquidInkAvoidance === 'function' && aiModule.checkSquidInkAvoidance(this, dt)) {
                if (typeof aiModule.applyInkCloudAvoidance === 'function') aiModule.applyInkCloudAvoidance(this, dt);
                return; // Spotted squid priming ink: turning around / steering clear
            }
            const dodge = aiModule.checkDefensiveDodge(this, dt, entities);
            if (dodge && dodge.dashed) {
                return; // Dodged incoming charge with a timed evasive dash
            }
            const isAvoidingZombie = aiModule.checkZombieAvoidance(this, dt, entities);
            if (isAvoidingZombie) {
                if (typeof aiModule.applyInkCloudAvoidance === 'function') aiModule.applyInkCloudAvoidance(this, dt);
                return; // Avoided zombie; skips normal aggression/steering
            }
            if (typeof aiModule.checkDamagedPriority === 'function') {
                const isPrioritizingXp = aiModule.checkDamagedPriority(this, dt, entities);
                if (isPrioritizingXp) {
                    if (typeof aiModule.applyInkCloudAvoidance === 'function') aiModule.applyInkCloudAvoidance(this, dt);
                    return; // Damaged: prioritized XP orbs / hunting fish over fighting!
                }
            }
        } else {
            // Fallback zombie avoidance if module not loaded
            let closestZombie = null;
            let minDistZombie = 480;

            for (let i = 0; i < entities.length; i++) {
                const other = entities[i];
                if (!other.isDead && (other.isZombie || other.isTransforming)) {
                    const dx = other.x - this.x;
                    const dy = other.y - this.y;
                    if (dx > minDistZombie || dx < -minDistZombie || dy > minDistZombie || dy < -minDistZombie) continue;
                    const d = Math.sqrt(dx * dx + dy * dy);
                    if (d < minDistZombie) {
                        minDistZombie = d;
                        closestZombie = other;
                    }
                }
            }

            const fightBackLimit = (typeof defaultAiZombieFightBackTime !== 'undefined' ? defaultAiZombieFightBackTime : (typeof flankerZombieFightBackTime !== 'undefined' ? flankerZombieFightBackTime : 5.0));

            if (closestZombie) {
                this.zombieChasedTimer = (this.zombieChasedTimer || 0) + dt;

                if (this.zombieChasedTimer < fightBackLimit) {
                    // Avoids zombies: actively flee!
                    this.aiTarget = null;
                    this.aiState = 2; // Flee state
                    const awayAng = angleBetween(closestZombie.x, closestZombie.y, this.x, this.y);
                    this.targetAngle = awayAng;

                    // Dash away if zombie is pressing too close
                    if (minDistZombie < 220 && this.chargeMeter >= 1.0 && !this.isDashing && this.dashWindupTimer <= 0) {
                        this.startBotDashWindup();
                    }
                    return; // Avoided zombie; skips normal aggression/steering
                } else {
                    // Chased for >= 5s: stands ground and fights back!
                    this.aiTarget = closestZombie;
                    this.aiState = 1; // Combat state
                }
            } else {
                this.zombieChasedTimer = Math.max(0, (this.zombieChasedTimer || 0) - dt * 1.5);
            }
        }
    }

    if (this.aiTarget && this.aiTarget.isSquid && this.aiTarget.isHiding) {
        this.aiTarget = null;
        this.aiState = 0;
    }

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
        if ((this.archetype.id === 'DEFAULT' || this.archetype.id === 'FLANKER') && typeof AIDefault !== 'undefined') {
            const cap = (typeof this.aiAttentionCap === 'number' && this.aiAttentionCap > 0) ? this.aiAttentionCap : 3;
            candidateWhales = AIDefault.getTrackedThreats(this, entities, cap);
        }

        const bx = this.x, by = this.y;
        const fightBackLimit = (typeof defaultAiZombieFightBackTime !== 'undefined' ? defaultAiZombieFightBackTime : (typeof flankerZombieFightBackTime !== 'undefined' ? flankerZombieFightBackTime : 5.0));
        const hasPlayerFriendlyBoost = Boolean(this.team === 1 && !this.isPlayer && (this.archetype.id === 'DEFAULT' || this.archetype.id === 'FLANKER') && player && !player.isDead);
        const isChasingPlayerAtCap = (currentMode === 'FFA' && this.getPlayerChaserCount() >= advAggroLimit);

        for (let ci = 0; ci < candidateWhales.length; ci++) {
            const other = candidateWhales[ci];
            if (other === this || other.isDead || other.invulnTimer > 0) continue;
            if (other.isSquid && other.isHiding) continue;
            if (other.isPlayer && typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled) continue;
            if (!this.canSense(other)) continue;
            if (this.team !== 0 && this.team === other.team) continue;

            if (this.isZombie) {
                if (other.isZombie || other.isTransforming || other.isMothership || other.isMineral) continue;
                const d = dist(bx, by, other.x, other.y);
                let score = 2500 - d;
                if (other.isPlayer) score += 300;
                if (score > bestScore) {
                    bestScore = score;
                    bestTarget = other;
                }
                continue;
            }
            if (other.isTransforming) continue;
            if (other.isZombie && (this.archetype.id === 'DEFAULT' || this.archetype.id === 'FLANKER') && (this.zombieChasedTimer || 0) < fightBackLimit) {
                continue; // Avoid zombies until 5s chased threshold
            }

            if (other.isPlayer && isChasingPlayerAtCap && this.aiTarget !== other) {
                continue;
            }

            const d = dist(bx, by, other.x, other.y);
            let score = 1000 - d;
            if (other.isPlayer) score += 150;
            // Opportunistically notice and prioritize any nearby dazed whale (even dazed by another source)
            if (!this.isZombie && (this.archetype.id === 'DEFAULT' || this.archetype.id === 'FLANKER')) {
                const od = Math.max(0, Math.min(100, Number(other.dazeValue) || 0));
                if (od >= 80 || other.isAiDazeLocked) score += 360;
                else if (other.isDazedFaceActive || od >= 30) score += 240;
            }
            if (hasPlayerFriendlyBoost && distSq(other.x, other.y, player.x, player.y) < 250000) {
                score += 250;
            }
            if (this.isRobo && other) {
                for (let rIdx = 0; rIdx < entities.length; rIdx++) {
                    const r = entities[rIdx];
                    if (r !== this && r.isRobo && !r.isDead && r.aiTarget === other) {
                        score += 380;
                        break;
                    }
                }
            }
            if ((this.archetype.id === 'DEFAULT' || this.archetype.id === 'FLANKER') && other.nodes.length > 5) score += 120;
            else if (this.archetype.id === 'DRIFTER') score -= 150;
            else if (this.isRobo) score += 200;

            if (other.isMothership) score += 400;

            if (score > bestScore) {
                bestScore = score;
                bestTarget = other;
            }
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

    const margin = 260;
    let steerWall = false;
    const maxArenaX = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
    const maxArenaY = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
    if (this.x < margin) { this.targetAngle = 0; steerWall = true; }
    else if (this.x > maxArenaX - margin) { this.targetAngle = Math.PI; steerWall = true; }
    else if (this.y < margin) { this.targetAngle = Math.PI / 2; steerWall = true; }
    else if (this.y > maxArenaY - margin) { this.targetAngle = -Math.PI / 2; steerWall = true; }

    if (!steerWall && this.dashWindupTimer <= 0) {
        if (this.aiRole === 'ROBO_DEFEND' && this.aiState === 3 && this.targetMothership && !this.targetMothership.isDead) {
            const orbitAngle = performance.now() * 0.0015 + (this.team * 2);
            const orbitR = 190;
            const targetOrbitX = this.targetMothership.x + Math.cos(orbitAngle) * orbitR;
            const targetOrbitY = this.targetMothership.y + Math.sin(orbitAngle) * orbitR;
            this.targetAngle = angleBetween(this.x, this.y, targetOrbitX, targetOrbitY);
            return;
        }

        // Robowhale Harvesting Movement: Orbital Cruise & Periodic Forward Stabs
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
                const targetX = dep.x + Math.cos(nextOrbitAng) * orbitR;
                const targetY = dep.y + Math.sin(nextOrbitAng) * orbitR;
                this.targetAngle = angleBetween(this.x, this.y, targetX, targetY);
            }
            return;
        }

        // ReinforcementHarvest AI: Patrol Mineral Deposits & Engage Encroaching Threats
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
                    if (distToDep < 450 || distToSelf < 320) {
                        if (distToSelf < minThreatDist) {
                            minThreatDist = distToSelf;
                            enemyThreat = other;
                        }
                    }
                }
            }

            if (enemyThreat) {
                this.aiTarget = enemyThreat;
                // Proceed to flanker combat routines below
            } else if (nearbyDep) {
                const orbitR = 130;
                const curAng = angleBetween(nearbyDep.x, nearbyDep.y, this.x, this.y);
                const nextAng = curAng + 0.9 * dt;
                const ox = nearbyDep.x + Math.cos(nextAng) * orbitR;
                const oy = nearbyDep.y + Math.sin(nextAng) * orbitR;
                this.targetAngle = angleBetween(this.x, this.y, ox, oy);
                return;
            } else if (player && !player.isDead) {
                const distP = dist(this.x, this.y, player.x, player.y);
                if (distP > 240) {
                    this.targetAngle = angleBetween(this.x, this.y, player.x, player.y);
                    return;
                }
            }
        }

        if (this.aiState === 0) {
            if (typeof AIDefault !== 'undefined' && typeof AIDefault.updateEquipmentIdleOrGuard === 'function') {
                AIDefault.updateEquipmentIdleOrGuard(this, dt);
            }
            let wanderHandled = false;
            if ((this.archetype.id === 'DEFAULT' || this.archetype.id === 'FLANKER') && typeof AIDefault !== 'undefined' && typeof AIDefault.updateWanderOrHunt === 'function') {
                wanderHandled = AIDefault.updateWanderOrHunt(this, dt);
            }
            if (!wanderHandled && Math.random() < 0.03) {
                this.targetAngle += (Math.random() - 0.5) * 1.4;
            }
        } else if (this.aiTarget && !this.aiTarget.isDead) {
            const d = dist(this.x, this.y, this.aiTarget.x, this.aiTarget.y);
            const directAngleToEnemy = angleBetween(this.x, this.y, this.aiTarget.x, this.aiTarget.y);
            const facingDiff = Math.abs(normalizeAngle(this.angle - this.aiTarget.angle));
            const isHeadOnClosing = facingDiff > (135 * Math.PI / 180) && d < 320;
            const isDefaultAi = (this.archetype.id === 'DEFAULT' || this.archetype.id === 'FLANKER');

            if (isHeadOnClosing && !isDefaultAi && !this.aiTarget.isMothership && (this._tuskSwipeTimer || 0) <= 0) {
                const divertSide = (Math.sin(this.swimPhase) >= 0 ? 1 : -1) * 1.15;
                this.targetAngle = directAngleToEnemy + divertSide;
            } else if (this.isRobo) {
                const roboAiMod = (typeof AIDefault !== 'undefined') ? AIDefault : null;
                if (roboAiMod && typeof roboAiMod.updateWeaponAndShieldCombat === 'function' && roboAiMod.updateWeaponAndShieldCombat(this, dt, directAngleToEnemy, directAngleToEnemy, d, this.aiTarget)) {
                    // Weapon/shield combat handled organically
                } else {
                const isSimple = (typeof aiDifficulty !== 'undefined' && aiDifficulty === 'simple');
                if (isSimple) {
                    this.targetAngle = directAngleToEnemy;
                    const angleDiff = Math.abs(normalizeAngle(this.targetAngle - this.angle));
                    if (d < this.archetype.engageDist && angleDiff < 0.40 && Math.random() < this.archetype.dashChance) {
                        this.startBotDashWindup();
                    }
                } else {
                    const leadTime = Math.min(0.55, d / 620);
                    const predX = this.aiTarget.x + (this.aiTarget.vx || 0) * leadTime;
                    const predY = this.aiTarget.y + (this.aiTarget.vy || 0) * leadTime;
                    this.targetAngle = angleBetween(this.x, this.y, predX, predY);

                    const angleDiff = Math.abs(normalizeAngle(this.targetAngle - this.angle));
                    if (d < this.archetype.engageDist && angleDiff < 0.40 && Math.random() < this.archetype.dashChance) {
                        this.startBotDashWindup();
                    }
                }
                }
            } else if (this.archetype.id === 'DEFAULT' || this.archetype.id === 'FLANKER') {
                const aiModule = (typeof AIDefault !== 'undefined') ? AIDefault : (typeof AIFlanker !== 'undefined' ? AIFlanker : null);
                if (aiModule) {
                    aiModule.updateCombatTactics(this, dt, directAngleToEnemy, d);
                } else {
                    // Fallback combat against organic / robotic opponents
                    const isSimple = (typeof aiDifficulty !== 'undefined' && aiDifficulty === 'simple');
                    if (isSimple) {
                        this.isPrimingFlank = false;
                        this.targetAngle = directAngleToEnemy + this.aiAimJitter;
                        const headingDiff = Math.abs(normalizeAngle(this.targetAngle - this.angle));
                        if (d < this.archetype.engageDist && headingDiff < 0.45 && Math.random() < this.archetype.dashChance) {
                            this.startBotDashWindup();
                        }
                    } else {
                        const spineIdx = Math.min(this.aiTarget.nodes.length - 1, Math.floor(this.aiTarget.nodes.length * 0.65));
                        const targetNode = this.aiTarget.nodes[spineIdx] || this.aiTarget;
                        const perpDir = (Math.sin(this.swimPhase) >= 0 ? 1 : -1) * (Math.PI / 2);
                        const flankAimX = targetNode.x + Math.cos(this.aiTarget.angle + perpDir) * 75;
                        const flankAimY = targetNode.y + Math.sin(this.aiTarget.angle + perpDir) * 75;
                        const relApproachAngle = Math.abs(normalizeAngle(directAngleToEnemy - this.aiTarget.angle));

                        // Mutual head-on approach check: bot and target facing each other
                        const angleTargetToBot = Math.atan2(this.y - this.aiTarget.y, this.x - this.aiTarget.x);
                        const targetPointingAtBot = Math.abs(normalizeAngle(this.aiTarget.angle - angleTargetToBot));
                        const botPointingAtTarget = Math.abs(normalizeAngle(this.angle - directAngleToEnemy));
                        const isMutualHeadOn = (targetPointingAtBot < 0.60) && (botPointingAtTarget < 0.60);

                        if (isMutualHeadOn && d < 480 && !this.aiTarget.isMothership) {
                            // Turn slightly (~32°) away from direct collision to slip past tusk and prime flank
                            const flankSide = (Math.sin(this.swimPhase) >= 0 ? 1 : -1);
                            this.targetAngle = directAngleToEnemy + flankSide * 0.55;
                            this.isPrimingFlank = true;
                            if (d < 240 && this.chargeMeter >= 1.0 && !this.isDashing && this.dashWindupTimer <= 0 && Math.random() < 0.70) {
                                this.startBotDashWindup();
                            }
                        } else {
                            this.isPrimingFlank = false;
                            this.targetAngle = angleBetween(this.x, this.y, flankAimX, flankAimY) + this.aiAimJitter;
                            if (relApproachAngle >= (45 * Math.PI / 180) && relApproachAngle <= (135 * Math.PI / 180)) {
                                const headingDiff = Math.abs(normalizeAngle(this.targetAngle - this.angle));
                                if (d < this.archetype.engageDist && headingDiff < 0.45 && Math.random() < this.archetype.dashChance) {
                                    this.startBotDashWindup();
                                }
                            }
                        }
                    }
                }
            } else if (this.archetype.id === 'ZOMBIE' || this.isZombie) {
                const zAiMod = (typeof AIDefault !== 'undefined') ? AIDefault : null;
                if (zAiMod && typeof zAiMod.updateWeaponAndShieldCombat === 'function' && zAiMod.updateWeaponAndShieldCombat(this, dt, directAngleToEnemy, directAngleToEnemy, d, this.aiTarget)) {
                    // Weapon/shield combat handled organically
                } else {
                // Midsection / Tail Interception Steering
                const totalTargetNodes = this.aiTarget.nodes ? this.aiTarget.nodes.length : 1;
                const minSeg = Math.min(2, totalTargetNodes - 1);
                const maxSeg = Math.max(minSeg, totalTargetNodes - 1);
                const targetSegIdx = minSeg + Math.floor((maxSeg - minSeg) * 0.5);
                const targetNode = (this.aiTarget.nodes && this.aiTarget.nodes[targetSegIdx]) ? this.aiTarget.nodes[targetSegIdx] : this.aiTarget;

                // Interception lead point: P_intercept = P_node + V_victim * (dist / 450)
                const dTarget = dist(this.x, this.y, targetNode.x, targetNode.y);
                const isSimple = (typeof aiDifficulty !== 'undefined' && aiDifficulty === 'simple');
                const leadFactor = isSimple ? 0 : (dTarget / 450);
                const interceptX = targetNode.x + (this.aiTarget.vx || 0) * leadFactor;
                const interceptY = targetNode.y + (this.aiTarget.vy || 0) * leadFactor;

                // Zero-flank direct pursuit
                this.targetAngle = angleBetween(this.x, this.y, interceptX, interceptY);

                // Predictive tusk lunge cone (+- 25 degrees)
                const angleDiff = Math.abs(normalizeAngle(this.targetAngle - this.angle));
                if (dTarget < 380 && angleDiff <= (25 * Math.PI / 180) && Math.random() < this.archetype.dashChance) {
                    this.startBotDashWindup();
                }
                }
            } else if (this.aiState === 1) {
                this.targetAngle = directAngleToEnemy + this.aiAimJitter;
                const angleDiff = Math.abs(normalizeAngle(this.targetAngle - this.angle));
                if (d < this.archetype.engageDist && angleDiff < 0.48 && Math.random() < this.archetype.dashChance) {
                    this.startBotDashWindup();
                }
            }
        }
    }

    if (!steerWall && !this.isZombie && !this.isInked && (this.archetype.id === 'DEFAULT' || this.archetype.id === 'FLANKER')) {
        const aiMod = (typeof AIDefault !== 'undefined') ? AIDefault : (typeof AIFlanker !== 'undefined' ? AIFlanker : null);
        if (aiMod && typeof aiMod.applyInkCloudAvoidance === 'function') {
            aiMod.applyInkCloudAvoidance(this, dt);
        }
    }
}

