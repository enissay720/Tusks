// Narwhal Faction Multipliers, Mothership, Robo, Harpoon & Zombie Setup
Narwhal.prototype.getFactionTurnSpeedMultiplier = function() {
    if (this.isZombie) return (typeof zombieTurnSpeedMulti !== 'undefined' ? zombieTurnSpeedMulti : 0.85);
    if (this.isRobo || this.isMothership) return (typeof roboTurnSpeedMulti !== 'undefined' ? roboTurnSpeedMulti : 1.10);
    return (typeof organicTurnSpeedMulti !== 'undefined' ? organicTurnSpeedMulti : 0.95);
}

Narwhal.prototype.getFactionAccelMultiplier = function() {
    if (this.isZombie) return (typeof zombieAccelMulti !== 'undefined' ? zombieAccelMulti : 0.85);
    if (this.isRobo || this.isMothership) return (typeof roboAccelMulti !== 'undefined' ? roboAccelMulti : 1.10);
    return (typeof organicAccelMulti !== 'undefined' ? organicAccelMulti : 0.95);
}

Narwhal.prototype.getFactionDashSpeedMultiplier = function() {
    if (this.isZombie) return (typeof zombieDashSpeedMulti !== 'undefined' ? zombieDashSpeedMulti : 0.85);
    return 1.0;
}

Narwhal.prototype.getFactionRegenMultiplier = function() {
    if (this.isZombie) return (typeof zombieRegenMulti !== 'undefined' ? zombieRegenMulti : 0.68);
    return 1.0;
}

Narwhal.prototype.getFactionDashTurnLockRatio = function() {
    if (this.isZombie) return (typeof zombieDashTurnLockRatio !== 'undefined' ? zombieDashTurnLockRatio : 0.25);
    if (this.isRobo || this.isMothership) return (typeof roboDashTurnLockRatio !== 'undefined' ? roboDashTurnLockRatio : 0.25);
    return (typeof organicDashTurnLockRatio !== 'undefined' ? organicDashTurnLockRatio : 0.25);
}

Narwhal.prototype.getFactionDashTurnLateMultiplier = function() {
    if (this.isZombie) return (typeof zombieDashTurnLateMulti !== 'undefined' ? zombieDashTurnLateMulti : 0.85);
    if (this.isRobo || this.isMothership) return (typeof roboDashTurnLateMulti !== 'undefined' ? roboDashTurnLateMulti : 1.0);
    return (typeof organicDashTurnLateMulti !== 'undefined' ? organicDashTurnLateMulti : 0.85);
}

Narwhal.prototype.getDashTurnMultiplier = function() {
    if (!this.isDashing && !this.isRetracting) return 1.0;
    const totalDuration = (typeof advDashDuration !== 'undefined' && advDashDuration > 0) ? advDashDuration : 0.35;
    const curTimer = this.isDashing ? this.dashTimer : this.retractTimer;
    const elapsed = Math.max(0, totalDuration - curTimer);
    const ratio = Math.min(1.0, elapsed / totalDuration);
    const lockRatio = this.getFactionDashTurnLockRatio();
    if (ratio < lockRatio) {
        return 0.0;
    }
    return this.getFactionDashTurnLateMultiplier();
}

Narwhal.prototype.getDynamicSpeedTurnMultiplier = function() {
    // Robotics and Mothership are immune to speed-based turn slowdown and level turn penalties
    if (this.isRobo || this.isMothership) return 1.0;

    // Dynamic Speed Turn System: As speed increases, turn radius and turn speed reduce smoothly
    const curSpd = Math.hypot(this.vx, this.vy);
    const baseSpd = (typeof globalBaseSpeed !== 'undefined' ? globalBaseSpeed : 160);
    const speedPenalty = (curSpd > baseSpd) ? (1.0 / (1.0 + (curSpd - baseSpd) * 0.0016)) : 1.0;

    // Level Penalty: Each level gained applies a 0.5% (0.005) penalty to turn radius and speed
    const lvl = Math.max(1, this.level || 1);
    const levelPenalty = Math.max(0.60, 1.0 - (lvl - 1) * 0.005);

    return Math.max(0.18, speedPenalty * levelPenalty);
}

Narwhal.prototype.getDazedMovementMultiplier = function() {
    const daze = Math.max(0, Math.min(100, Number(this.dazeValue) || 0));
    return Math.max(0.0, 1.0 - daze * 0.005);
}

Narwhal.prototype.getDazedTurnMultiplier = function() {
    const daze = Math.max(0, Math.min(100, Number(this.dazeValue) || 0));
    return Math.max(0.0, 1.0 - daze * 0.005);
}

Narwhal.prototype.getDazedDashRegenMultiplier = function() {
    const daze = Math.max(0, Math.min(100, Number(this.dazeValue) || 0));
    return Math.max(0.0, 1.0 - daze * 0.007);
}

Narwhal.prototype.getDodgeballChargeSpeedMultiplier = function() {
    if (!this.heldDodgeball || this.heldDodgeball.isDead) return 1.0;
    const charge = this.heldDodgeball.spinCharge || 0;
    if (charge > 0.80) return 0.60; // Red energy bar: whale slows 40%
    if (charge > 0.50) return 0.80; // Yellow energy bar: whale slows 20%
    return 1.0;
}

Narwhal.prototype.applyTuskStain = function(victimColor) {
    if (typeof tuskStainingEnabled !== 'undefined' && !tuskStainingEnabled) return;
    if (this.isRobo || this.isMothership || this.isZombie) return;
    const col = victimColor || '#ef4444';
    if (!this.tuskStainColors) this.tuskStainColors = [];

    // Trigger dynamic impact splatter animation (~0.35s)
    this.tuskSplatterAnimTimer = 0.35;

    if (this.tuskDecalLevel === 0) {
        this.tuskDecalLevel = 1;
        this.tuskDecalTimer = 5.0;
        this.tuskStainColors = [col];
        this.tuskFadingColor = null;
        this.latestPlasteredColor = null;
    } else if (this.tuskDecalLevel === 1) {
        this.tuskDecalLevel = 2;
        this.tuskDecalTimer = 5.0;
        this.tuskStainColors.push(col);
        if (this.tuskStainColors.length > 3) {
            this.tuskStainColors = this.tuskStainColors.slice(-3);
        }
        this.tuskFadingColor = null;
        this.latestPlasteredColor = null;
    } else if (this.tuskDecalLevel === 2) {
        this.tuskDecalLevel = 3;
        this.tuskDecalTimer = 5.0;
        this.tuskStainColors.push(col);
        if (this.tuskStainColors.length > 3) {
            this.tuskStainColors = this.tuskStainColors.slice(-3);
        }
        this.tuskFadingColor = null;
        this.latestPlasteredColor = col;
    } else {
        // Already at level 3: keep level at 3, reset 5s timer
        // 3-tier shift register:
        // Capture the oldest color about to be shifted off so it fades out in tandem with new color splattering
        if (this.tuskStainColors.length >= 3) {
            this.tuskFadingColor = this.tuskStainColors[0];
        }
        this.tuskDecalLevel = 3;
        this.tuskDecalTimer = 5.0;
        this.tuskStainColors.push(col);
        if (this.tuskStainColors.length > 3) {
            this.tuskStainColors = this.tuskStainColors.slice(-3);
        }
        this.latestPlasteredColor = col;
    }
}

Narwhal.prototype.setupMothership = function() {
    this.isMothership = true;
    this.health = advMothershipHP;
    this.maxHealth = advMothershipHP;
    this.color = '#6b7280';
    this.name = "MOTHERSHIP";
    this.team = 3;
    this.archetype = { id: 'DRIFTER', label: 'Mothership', dashChance: 0, jitter: 0, windup: 0, engageDist: 0 };
    this.baseWidth = 62;
    this.maxTargetSegments = 22;
    this.segmentDist = 14;
    this.speedMulti = advMothershipSpeed;
    this.tuskLength = 0;
    this.maxCharges = 0;
    this.chargeMeter = 0;
    this.totalRobosSpawned = 0;
    this.maxTotalRobosSpawned = advMothershipActiveCap;

    this.buildInitialSpine();

    this.antennaNodes = [];
    const backDir = this.angle + Math.PI;
    const rootX = this.x + Math.cos(backDir) * (this.baseWidth * 0.25);
    const rootY = this.y + Math.sin(backDir) * (this.baseWidth * 0.25);
    for (let i = 0; i < 5; i++) {
        this.antennaNodes.push({
            x: rootX + Math.cos(backDir) * (i * 15),
            y: rootY + Math.sin(backDir) * (i * 15),
            vx: 0,
            vy: 0
        });
    }
}

Narwhal.prototype.assignZombieProfile = function() {
    const palette = ZOMBIE_PALETTES[Math.floor(Math.random() * ZOMBIE_PALETTES.length)];
    const cysts = [];
    const cystCount = 3 + Math.floor(Math.random() * 4);
    for (let i = 0; i < cystCount; i++) {
        cysts.push({
            segIndex: 1 + Math.floor(Math.random() * 6),
            angle: Math.random() * Math.PI * 2,
            offset: (Math.random() - 0.5) * 8,
            radius: 2.2 + Math.random() * 3.2,
            color: Math.random() < 0.6 ? palette.eye : '#a3e635'
        });
    }
    const lacerations = [];
    const lacCount = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < lacCount; i++) {
        lacerations.push({
            segIndex: 1 + Math.floor(Math.random() * 8),
            dx1: (Math.random() - 0.5) * 16,
            dy1: (Math.random() - 0.5) * 16,
            dx2: (Math.random() - 0.5) * 16,
            dy2: (Math.random() - 0.5) * 16
        });
    }
    const sores = [];
    const soreCount = 3 + Math.floor(Math.random() * 4);
    for (let i = 0; i < soreCount; i++) {
        sores.push({
            segIndex: 1 + Math.floor(Math.random() * 7),
            offsetLat: (Math.random() - 0.5) * 1.2,
            angle: Math.random() * Math.PI * 2,
            radius: 1.8 + Math.random() * 2.2
        });
    }
    this.zombieProfile = { palette, cysts, lacerations, sores };
    this.initVisceraNodes();
}

Narwhal.prototype.initVisceraNodes = function() {
    this.visceraNodes = [];
    const count = 3 + Math.floor(Math.random() * 3);
    const startX = this.x;
    const startY = this.y;
    for (let i = 0; i < count; i++) {
        this.visceraNodes.push({
            x: startX - Math.cos(this.angle) * (i * 9),
            y: startY - Math.sin(this.angle) * (i * 9),
            oldX: startX - Math.cos(this.angle) * (i * 9),
            oldY: startY - Math.sin(this.angle) * (i * 9),
            radius: 2.2 + Math.random() * 2.0
        });
    }
}

Narwhal.prototype.makeZombie = function(isPatientZero = false) {
    this.isZombie = true;
    this.isRobo = false;
    this.isMothership = false;
    this.team = 4;
    this.aiRole = 'ZOMBIE';
    this.archetype = AI_ARCHETYPES.ZOMBIE;
    this.hasPermanentStump = false;
    if (this.zombieTuskStyle === undefined) this.zombieTuskStyle = Math.floor(Math.random() * 6);
    if (!this.zombieProfile) this.assignZombieProfile();
    this.color = this.zombieProfile.palette.dorsal;
    if (!this.visualVariant) {
        ensureEntityVisualVariant(this);
    } else {
        this.visualVariant.isZombie = true;
        this.visualVariant.zombieProfile = this.zombieProfile;
        this.visualVariant.zombieTuskStyle = this.zombieTuskStyle;
    }
    if (isPatientZero) {
        this.level = 1;
        this.isPatientZero = true;
    }
    this.updateStats(false);
    if (!this.nodes || this.nodes.length === 0) {
        this.buildInitialSpine();
    }
}

Narwhal.prototype.makeRobo = function() {
    this.isRobo = true;
    this.isZombie = false;
    this.isMothership = false;
    this.team = 3;
    this.color = '#9ca3af';
    this.aiRole = 'ROBO';
    this.visceraNodes = [];
    this.maxCharges = 3;
    const baseFuelCap = (typeof roboBaseFuelCapacity !== 'undefined' ? roboBaseFuelCapacity : 70);
    let fuelCapMulti = 1.0;
    const c2Lv = (typeof advCharge2Lv !== 'undefined' ? advCharge2Lv : 5);
    const c3Lv = (typeof advCharge3Lv !== 'undefined' ? advCharge3Lv : 20);
    const curLvl = Math.max(1, this.level || 1);
    if (curLvl >= c2Lv) fuelCapMulti *= 1.10;
    if (curLvl >= c3Lv) fuelCapMulti *= 1.10;
    this.maxFuel = Math.round(baseFuelCap * fuelCapMulti * 10) / 10;
    this.fuel = (typeof this.fuel === 'number') ? Math.min(this.fuel, this.maxFuel) : this.maxFuel;
    this.isBoosting = false;
    this.isRetroBoosting = false;
    this.isRoboProtecting = false;
    this.boostDrainRate = (typeof roboBoostDrainRate !== 'undefined' ? roboBoostDrainRate : 35);
    this.boostRechargeRate = (typeof roboBoostRechargeRate !== 'undefined' ? roboBoostRechargeRate : 19.6);
    this.boostThrust = (typeof roboBoostThrust !== 'undefined' ? roboBoostThrust : 1008);
    this.boostBurnTimer = 0;
    this.retroBurnTimer = 0;
    this.boostLockoutTimer = 0;
    this.boostIdleTimer = 0;
    this.tankFade = 1.0;
    this.continuousBoostDrain = 0;
    this.boosterSputterTimer = 0;
    this.wasRoboBoosting = false;
    this.chargeMeter = (this.fuel / this.maxFuel) * this.maxCharges;
    this._lastSyncedRoboFuel = this.fuel;
    this.stamina = (this.fuel / this.maxFuel) * (this.staminaMax || 100);
    if (typeof this.syncStaminaExhaustion === 'function') this.syncStaminaExhaustion();
    if (!this.visualVariant) {
        ensureEntityVisualVariant(this);
    } else {
        this.visualVariant.isRobo = true;
        this.visualVariant.isZombie = false;
    }
    this.updateStats(false);
    if (!this.nodes || this.nodes.length === 0) {
        this.buildInitialSpine();
    }
}

Narwhal.prototype.makeHarpoonRobo = function() {
    this.makeRobo();
    this.isHarpoonWhale = true;
    this.harpoonMode = 'SHOOT';
    if (this.isPlayer) {
        playerModelType = 'HARPOON';
    }
    if (typeof HarpoonProjectile === 'function') {
        if (!this.harpoon) {
            this.harpoon = new HarpoonProjectile(this);
        } else {
            this.harpoon.dock();
        }
        if (typeof projectileManager !== 'undefined' && projectileManager) {
            projectileManager.register(this.harpoon);
        }
    }
}

Narwhal.prototype.updateViscera = function(dt) {
    if (!this.visceraNodes || this.visceraNodes.length < 2) return;
    const totalNodes = (this.nodes && this.nodes.length > 0) ? this.nodes.length : 0;
    let anchorX = this.x;
    let anchorY = this.y;
    if (totalNodes >= 2) {
        // Mid-body ventral belly segment (around 40% to 50% along the spine, never tail)
        const midIdx = Math.min(totalNodes - 2, Math.max(1, Math.floor(totalNodes * 0.42)));
        const midNode = this.nodes[midIdx];
        const nodeAngle = midNode.angle !== undefined ? midNode.angle : this.angle;
        // Ventral belly offset
        const normX = -Math.sin(nodeAngle);
        const normY = Math.cos(nodeAngle);
        anchorX = midNode.x + normX * (midNode.radius * 0.65);
        anchorY = midNode.y + normY * (midNode.radius * 0.65);
    }
    this.visceraNodes[0].x = anchorX;
    this.visceraNodes[0].y = anchorY;

    const segDist = 8.5;
    for (let i = 1; i < this.visceraNodes.length; i++) {
        const node = this.visceraNodes[i];
        const prev = this.visceraNodes[i - 1];

        const vx = (node.x - node.oldX) * 0.88;
        const vy = (node.y - node.oldY) * 0.88;
        node.oldX = node.x;
        node.oldY = node.y;
        node.x += vx;
        node.y += vy;

        const dx = node.x - prev.x;
        const dy = node.y - prev.y;
        const d = Math.hypot(dx, dy) || 1;
        const diff = (d - segDist) / d;
        node.x -= dx * diff * 0.85;
        node.y -= dy * diff * 0.85;
    }
}

