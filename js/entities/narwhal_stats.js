// Narwhal Spine Sizing, Leveling, XP, Tusk & Blur Helpers
Narwhal.prototype.getMaxCharges = function() {
    if (this.isMothership) return 0;
    if (this.isRobo) return 3;
    if (this.level >= advCharge3Lv) return 3;
    if (this.level >= advCharge2Lv) return 2;
    return 1;
}

Narwhal.prototype.buildInitialSpine = function() {
    const count = Math.floor(this.maxTargetSegments);
    this.nodes = [];
    for (let i = 0; i < count; i++) {
        const ratio = i / Math.max(1, count - 1);
        const radius = this.baseWidth * (1.0 - 0.74 * Math.pow(ratio, 0.88));
        this.nodes.push({
            x: this.x - Math.cos(this.angle) * (i * this.segmentDist),
            y: this.y - Math.sin(this.angle) * (i * this.segmentDist),
            radius: Math.max(6.0, radius),
            angle: this.angle
        });
    }
    // Head thickness constraint: head is no thicker than closest body segment attached to it
    if (this.nodes.length >= 2) {
        this.nodes[0].radius = Math.min(this.nodes[0].radius, this.nodes[1].radius);
    }
    if (typeof generateSegmentProfiles === 'function') {
        this.segmentProfiles = generateSegmentProfiles(
            this.nodes.length,
            Boolean(this.isZombie),
            Boolean(this.isRobo),
            Boolean(this.isMothership),
            this.color,
            this.zombieProfile
        );
    }
}

Narwhal.prototype.updateStats = function(showUpgradeNotice = true) {
    if (this.isMothership) return;
    this.segmentDist = advSegmentSpacing;

    const lvlClamped = Math.min(20, Math.max(1, this.level));
    const bonus = lvlClamped - 1;

    if (this.isRobo) {
        this.maxCharges = 3;
        this.speedMulti = 1.0 + bonus * advSpeedPerLv;
        this.chargeRegenMulti = 1.0 + bonus * advRegenPerLv;
        this.maxTargetSegments = advBaseSegments * (1.0 + bonus * advLengthPerLv);
        this.baseWidth = advBaseBodyWidth * (1.0 + bonus * advWidthPerLv);
        this.tuskLength = advBaseTuskLen * 1.05 * (1.0 + bonus * advTuskPerLv);

        // Robo Dash Upgrades:
        // Dash Upgrade 1 (advCharge2Lv, default Lv 5) increases fuel tank capacity by 10%
        // Dash Upgrade 2 (advCharge3Lv, default Lv 20) increases it again by 10%
        const baseFuelCap = (typeof roboBaseFuelCapacity !== 'undefined' ? roboBaseFuelCapacity : 70);
        let fuelCapMulti = 1.0;
        const c2Lv = (typeof advCharge2Lv !== 'undefined' ? advCharge2Lv : 5);
        const c3Lv = (typeof advCharge3Lv !== 'undefined' ? advCharge3Lv : 20);
        if (lvlClamped >= c2Lv) fuelCapMulti *= 1.10;
        if (lvlClamped >= c3Lv) fuelCapMulti *= 1.10;
        const newMaxFuel = Math.round(baseFuelCap * fuelCapMulti * 10) / 10;
        const oldMaxFuel = this.maxFuel || baseFuelCap;
        this.maxFuel = newMaxFuel;
        if (this.maxFuel > oldMaxFuel) {
            this.fuel = Math.min(this.maxFuel, (typeof this.fuel === 'number' ? this.fuel : oldMaxFuel) + (this.maxFuel - oldMaxFuel));
        } else if (typeof this.fuel !== 'number') {
            this.fuel = this.maxFuel;
        } else {
            this.fuel = Math.min(this.fuel, this.maxFuel);
        }
        this.chargeMeter = (this.fuel / this.maxFuel) * this.maxCharges;

        if (!this.isMothership) {
            const oldMaxHp = this.maxHealth || 1;
            if (lvlClamped >= 20) {
                this.maxHealth = 3;
            } else if (lvlClamped >= 10) {
                this.maxHealth = 2;
            } else {
                this.maxHealth = 1;
            }
            if (this.maxHealth > oldMaxHp) {
                this.health = Math.min(this.maxHealth, (this.health || 1) + (this.maxHealth - oldMaxHp));
            } else {
                this.health = Math.min(this.health, this.maxHealth);
            }
        }

        if (showUpgradeNotice && this.isPlayer && (this.level === c2Lv || this.level === c3Lv)) {
            const upgLabel = this.level === c2Lv ? "Dash Upgrade I (+10% Tank Capacity)!" : "Dash Upgrade II (+10% Tank Capacity)!";
        }

        this.recalculateNodeRadii();
        return;
    }

    this.speedMulti = 1.0 + bonus * advSpeedPerLv;
    this.chargeRegenMulti = 1.0 + bonus * advRegenPerLv;
    this.maxTargetSegments = advBaseSegments * (1.0 + bonus * advLengthPerLv);
    this.baseWidth = advBaseBodyWidth * (1.0 + bonus * advWidthPerLv);

    let tuskBonusMulti = 1.0;
    if (this.level >= 19) tuskBonusMulti = 1.10; // 2nd upgrade: +5% (total +10%)
    else if (this.level >= 10) tuskBonusMulti = 1.05; // 1st upgrade: +5%

    const factionTuskMulti = this.isZombie ? (typeof zombieTuskLengthMulti !== 'undefined' ? zombieTuskLengthMulti : 0.80) : 1.0;
    this.tuskLength = advBaseTuskLen * tuskBonusMulti * (1.0 + bonus * advTuskPerLv) * factionTuskMulti;

    const oldMax = this.maxCharges;
    this.maxCharges = this.getMaxCharges();
    if (this.maxCharges > oldMax) {
        this.chargeMeter = Math.min(this.maxCharges, this.chargeMeter + 1);
    }

    if (showUpgradeNotice && this.isPlayer && (this.level === 10 || this.level === 19)) {
        const upgLabel = this.level === 10 ? "Tusk Upgrade I (+5%)!" : "Tusk Upgrade II (+5%)!";
    }

    this.recalculateNodeRadii();
}

Narwhal.prototype.levelUp = function() {
    if (this.isMothership) return;
    if (this.level < 20) {
        this.level++;
        this.updateStats(true);
        // When leveling up, whales instantly get all new segments
        const targetLen = Math.floor(this.maxTargetSegments);
        while (this.nodes.length < targetLen) {
            this.regrowSingleSegment();
        }
        this.recalculateNodeRadii();
        if (this.isPlayer && typeof levelDisplay !== 'undefined' && levelDisplay) {
            levelDisplay.innerText = this.level === 20 ? '20 (MAX)' : this.level;
        }
    }
}

Narwhal.getXpForLevel = function(lvl) {
    // Level 1 -> Level 2: 10 orbs. Each subsequent level requires 50% more XP up to Level 5 -> 6 (51 orbs).
    // After Level 5, each subsequent level requires the same amount as Level 5 -> 6 (51 orbs).
    const effectiveLevel = Math.min(5, Math.max(1, lvl));
    return Math.max(10, Math.round(10 * Math.pow(1.5, effectiveLevel - 1)));
}

Narwhal.prototype.getXpForNextLevel = function() {
    return Narwhal.getXpForLevel(this.level);
}

Narwhal.getTotalXpForState = function(level, xp = 0) {
    let total = 0;
    const curLvl = Math.max(1, Math.min(20, Math.floor(level || 1)));
    for (let l = 1; l < curLvl; l++) {
        total += Narwhal.getXpForLevel(l);
    }
    return total + Math.max(0, xp || 0);
}

Narwhal.prototype.getTotalXpGained = function() {
    return Narwhal.getTotalXpForState(this.level, this.xp);
}

Narwhal.getLevelAndXpFromTotal = function(totalXp) {
    let remaining = Math.max(0, Math.round(totalXp));
    let lvl = 1;
    while (lvl < 20) {
        const needed = Narwhal.getXpForLevel(lvl);
        if (remaining >= needed) {
            remaining -= needed;
            lvl++;
        } else {
            break;
        }
    }
    return {
        level: lvl,
        xp: lvl >= 20 ? 0 : remaining
    };
}

Narwhal.prototype.consumeXpOrb = function() {
    if (this.isDead) return false;
    if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return false;
    this.totalXpConsumed = (this.totalXpConsumed || 0) + 1;

    const targetLen = Math.floor(this.maxTargetSegments);
    const hasMissingSegments = (this.nodes.length < targetLen);

    if (hasMissingSegments) {
        // When a whale with missing segments eats XP orbs, its level bar won't increase;
        // instead, it consumes XP to regrow its segments!
        this.regrowSingleSegment();
        return true;
    }

    // Full body: XP increases level progress!
    if (this.level < 20) {
        this.xp = (this.xp || 0) + 1;
        const needed = this.getXpForNextLevel();
        if (this.xp >= needed) {
            this.xp -= needed;
            this.levelUp();
        }
    }
    return true;
}

Narwhal.prototype.regrowSingleSegment = function() {
    if (!this.nodes || this.nodes.length === 0) return;
    const last = this.nodes[this.nodes.length - 1];
    const prev = this.nodes[this.nodes.length - 2] || last;
    const dAngle = Math.atan2(last.y - prev.y, last.x - prev.x);
    this.nodes.push({
        x: last.x + Math.cos(dAngle) * this.segmentDist,
        y: last.y + Math.sin(dAngle) * this.segmentDist,
        radius: 5.5,
        angle: last.angle
    });
    this.recalculateNodeRadii();
    if (this.damagedCutIndex !== null && this.damagedCutIndex < this.nodes.length) {
        this.damagedCutIndex++;
        if (this.damagedCutIndex >= this.nodes.length) {
            this.damagedCutIndex = null;
        }
    }
    if (this.nodes.length >= Math.floor(this.maxTargetSegments) && this.damagedCutIndex === null) {
        this.isHealing = 0;
        this.hasStumpRolled = false;
    } else {
        this.isHealing = 1;
    }
}

Narwhal.prototype.setLevel = function(targetLevel, force = false) {
    if (!force && (this.isRobo || this.isMothership)) return;
    const clamped = Math.min(20, Math.max(1, Math.round(targetLevel)));
    this.level = clamped;
    this.xp = 0;
    this.updateStats(false);
    // When setting level / leveling up, whales instantly get all new segments
    const targetLen = Math.floor(this.maxTargetSegments);
    while (this.nodes.length < targetLen) {
        this.regrowSingleSegment();
    }
    this.recalculateNodeRadii();
    if (this.isPlayer && typeof levelDisplay !== 'undefined' && levelDisplay) {
        levelDisplay.innerText = this.level === 20 ? '20 (MAX)' : this.level;
    }
}

Narwhal.prototype.recalculateNodeRadii = function() {
    if (!this.nodes || this.nodes.length === 0) return;
    const count = this.nodes.length;
    const targetLen = Math.floor(this.maxTargetSegments);
    for (let i = 0; i < count; i++) {
        const ratio = i / Math.max(1, targetLen - 1);
        const r = this.baseWidth * (1.0 - 0.74 * Math.pow(Math.min(1, ratio), 0.88));
        this.nodes[i].radius = Math.max(6.0, r);
    }
    // Head thickness constraint: head is no thicker than closest body segment attached to it
    if (this.nodes.length >= 2) {
        this.nodes[0].radius = Math.min(this.nodes[0].radius, this.nodes[1].radius);
    }
}

Narwhal.prototype.getTuskLine = function() {
    if (!this._tuskLine) {
        this._tuskLine = { rootX: 0, rootY: 0, tipX: 0, tipY: 0 };
    }
    const isDummy = Boolean(this.isMothership || (this.isHarpoonWhale && this.harpoon && !this.harpoon.isDocked));
    if (isDummy) {
        this._tuskLine.rootX = this.x;
        this._tuskLine.rootY = this.y;
        this._tuskLine.tipX = this.x;
        this._tuskLine.tipY = this.y;
        this._tuskLine.isDummy = true;
        this._tuskCacheValid = false;
        return this._tuskLine;
    }
    const headNode = this.nodes[0];
    const hx = headNode ? headNode.x : this.x;
    const hy = headNode ? headNode.y : this.y;
    const hr = headNode ? headNode.radius : this.baseWidth;
    const ang = this.angle;
    const tLen = this.tuskLength;
    if (this._tuskCacheValid && this._tuskHx === hx && this._tuskHy === hy && this._tuskAng === ang && this._tuskHr === hr && this._tuskLen === tLen) {
        return this._tuskLine;
    }
    this._tuskCacheValid = true;
    this._tuskHx = hx;
    this._tuskHy = hy;
    this._tuskAng = ang;
    this._tuskHr = hr;
    this._tuskLen = tLen;
    this._tuskLine.isDummy = false;
    const snoutDist = hr * 0.85;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const rootX = hx + cosA * snoutDist;
    const rootY = hy + sinA * snoutDist;
    this._tuskLine.rootX = rootX;
    this._tuskLine.rootY = rootY;
    this._tuskLine.tipX = rootX + cosA * tLen;
    this._tuskLine.tipY = rootY + sinA * tLen;
    return this._tuskLine;
}

Narwhal.prototype.getTuskColor = function() {
    if (this.tuskColor) return this.tuskColor;
    if (this.isRobo) return '#9ca3af'; // Reinforced metallic saw lance
    if (this.isZombie) return '#d6d3d1'; // Necrotic bone shard
    return '#ece3d4'; // Organic polished ivory
}

Narwhal.prototype.updateSlashHistory = function(dt, forcePush = false) {
    if (this.clashSurgeTimer > 0) {
        this.clashSurgeTimer = Math.max(0, this.clashSurgeTimer - dt);
    }
    if (this.tuskClashFxCooldown > 0) {
        this.tuskClashFxCooldown = Math.max(0, this.tuskClashFxCooldown - dt);
    }

    if (this.isDead || !this.nodes || this.nodes.length === 0) {
        this._decaySlashHistory(dt);
        return;
    }

    const tusk = this.getTuskLine();
    const tipX = tusk.tipX;
    const tipY = tusk.tipY;
    const baseX = (tusk.rootX + tipX) * 0.5;
    const baseY = (tusk.rootY + tipY) * 0.5;

    // Calculate instantaneous tusk tip speed
    if (this.prevTipX !== 0 || this.prevTipY !== 0) {
        const dist = Math.hypot(tipX - this.prevTipX, tipY - this.prevTipY);
        this.tipSpeed = dt > 0.0001 ? (dist / dt) : 0;
    } else {
        this.tipSpeed = 0;
    }
    this.prevTipX = tipX;
    this.prevTipY = tipY;

    // Swoosh effect strictly requires a tusk-to-tusk clash to activate (lasting 2 seconds)
    const isClashActive = (this.clashSurgeTimer > 0);
    const whipThreshold = (typeof tuskSlashWhipThreshold !== 'undefined' ? tuskSlashWhipThreshold : 140);
    const isTurningOrMoving = (this.tipSpeed >= whipThreshold) || (Math.abs(this.angularVelocity) > 0.08) || this.isDashing || forcePush;
    const isActive = isClashActive && isTurningOrMoving;

    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());

    if (isActive) {
        // Sample at ~60Hz cadence on high-refresh displays (120Hz+) so slash ribbon length matches 60 FPS
        this._slashSampleAccum = (this._slashSampleAccum || 0) + dt;
        if (dt >= 0.014 || this._slashSampleAccum >= 0.014) {
            if (dt < 0.014) this._slashSampleAccum -= 0.014;
            else this._slashSampleAccum = 0;
            this.slashHistory.unshift({
                tipX,
                tipY,
                baseX,
                baseY,
                rootX: tusk.rootX,
                rootY: tusk.rootY,
                alpha: 1.0,
                timestamp: now
            });
            if (this.slashHistory.length > 24) {
                this.slashHistory.length = 24;
            }
        }
    } else {
        this._slashSampleAccum = 0;
    }

    this._decaySlashHistory(dt, now);
}

Narwhal.prototype._decaySlashHistory = function(dt, now = (typeof performance !== 'undefined' ? performance.now() : Date.now())) {
    const maxAge = (typeof tuskSlashMaxAge !== 'undefined' ? tuskSlashMaxAge : 380);
    for (let i = this.slashHistory.length - 1; i >= 0; i--) {
        const pt = this.slashHistory[i];
        const age = now - pt.timestamp;
        if (age > maxAge) {
            this.slashHistory.splice(i, 1);
        } else {
            pt.alpha = Math.max(0, 1.0 - (age / maxAge));
        }
    }
}

Narwhal.prototype.getBodyIntegrityRatio = function() {
    const targetLen = Math.max(1, Math.floor(this.maxTargetSegments));
    return Math.min(1.0, this.nodes.length / targetLen);
}

Narwhal.prototype.getDashBlurMultiplier = function() {
    if (typeof dashBlurEffectEnabled !== 'undefined' && !dashBlurEffectEnabled) return 0;
    const curSpeed = Math.hypot(this.vx, this.vy);
    const baseCruise = (typeof advCruiseSpeed !== 'undefined' ? advCruiseSpeed : 250) * (this.speedMulti || 1.0);
    if (curSpeed <= baseCruise + 20) return 0;
    const excess = curSpeed - baseCruise;
    // Normalized 0.0 to 1.0 as speed goes from baseCruise to ~700
    const speedRatio = Math.max(0, Math.min(1.0, excess / 450));
    if (this.isDashing || this.isRetracting) {
        return Math.max(0.70, speedRatio);
    }
    return speedRatio;
}

Narwhal.prototype.getNodeDashBlurStrength = function(nodeIndex) {
    const blurMulti = this.getDashBlurMultiplier();
    if (blurMulti <= 0 || !this.nodes || this.nodes.length === 0) return 0;
    const u = nodeIndex / Math.max(1, this.nodes.length - 1);
    // Head (node 0) has 100% full strength; decaying down the spine to 18% at the tail
    const atten = Math.max(0.18, 1.0 - 0.82 * u);
    return blurMulti * atten;
}

Narwhal.prototype.getDynamicHealingMultiplier = function() {
    if (this.isMothership) return 1.0;
    if (this.isZombie && undeadIgnoreIntegrity) return 1.0;
    const targetLen = Math.max(1, Math.floor(this.maxTargetSegments));
    // Projectile damage: damaged segments do not sever, but reduce effective intact body
    const effectiveLen = (this.damagedCutIndex !== null && this.damagedCutIndex !== undefined)
        ? Math.min(this.nodes.length, this.damagedCutIndex)
        : this.nodes.length;
    const missingSegments = Math.max(0, targetLen - effectiveLen);
    if (missingSegments === 0) return 1.0;
    if (this.isRobo) return advWoundedPenaltyRobo;
    return Math.max(0.15, 1.0 - (missingSegments * advSlowPerMissingSeg));
}

Narwhal.prototype.triggerReflexBlink = function(duration = 0.16) {
    if (!this.isBlinking || this.blinkElapsed > this.blinkDuration * 0.5) {
        this.isBlinking = true;
        this.blinkElapsed = 0;
        this.blinkDuration = duration;
    }
}

Narwhal.prototype.isDashTowardsWhale = function() {
    if (!this.isDashing) return false;
    if (!this.isPlayer && this.aiTarget && !this.aiTarget.isDead) {
        const dx = this.aiTarget.x - this.x;
        const dy = this.aiTarget.y - this.y;
        if (dx * dx + dy * dy < 422500) {
            const targetAngle = Math.atan2(dy, dx);
            let angleDiff = Math.abs(this.angle - targetAngle);
            while (angleDiff > Math.PI) angleDiff = Math.abs(angleDiff - Math.PI * 2);
            if (angleDiff < 0.9) return true;
        }
    }
    if (typeof entities !== 'undefined' && entities) {
        for (let i = 0; i < entities.length; i++) {
            const e = entities[i];
            if (e === this || e.isDead) continue;
            const dx = e.x - this.x;
            const dy = e.y - this.y;
            if (dx * dx + dy * dy < 422500) {
                const targetAngle = Math.atan2(dy, dx);
                let angleDiff = Math.abs(this.angle - targetAngle);
                while (angleDiff > Math.PI) angleDiff = Math.abs(angleDiff - Math.PI * 2);
                if (angleDiff < 0.9) return true;
            }
        }
    }
    return false;
}

Narwhal.prototype.isInjured = function() {
    return Boolean(
        this.isHealing === 1 ||
        (this.damagedCutIndex !== null && this.damagedCutIndex !== undefined && this.damagedCutIndex < (this.nodes ? this.nodes.length : 0)) ||
        (this.maxHealth > 1 && this.health < this.maxHealth) ||
        (this.maxTargetSegments && this.nodes && this.nodes.length < Math.floor(this.maxTargetSegments)) ||
        this.isHurt ||
        this.wasInjured ||
        this._isInjured
    );
}

Narwhal.prototype.getDensity = function() {
    if (typeof densitySystemEnabled !== 'undefined' && !densitySystemEnabled) return 1.0;
    const scale = typeof densityMassScale !== 'undefined' ? densityMassScale : 1.0;
    if (this.isMothership) return 3.8 * scale;

    // 1. Base width cross-sectional area ratio relative to default 27.8px
    const baseW = this.baseWidth || 27.8;
    const widthRatio = baseW / 27.8;
    const sizeMass = widthRatio * widthRatio;

    // 2. Body segments ratio relative to baseline 11 segments
    const segCount = (this.nodes && this.nodes.length > 0) ? this.nodes.length : (this.maxTargetSegments || 11);
    const segRatio = segCount / 11.0;

    // 3. Combined Density: size + segment weight
    const segWeight = typeof densitySegmentWeight !== 'undefined' ? densitySegmentWeight : 0.65;
    const density = sizeMass * ((1.0 - segWeight) + segWeight * segRatio);

    return Math.max(0.20, density * scale);
}

