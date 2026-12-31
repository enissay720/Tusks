// Narwhal Spine Sizing, Leveling, XP, Tusk & Blur Helpers
Narwhal.SEGMENT_MAX_HP = 100;
Narwhal.FLIPPER_MAX_HP = 100;
Narwhal.ARMOR_MAX_HP = 100;
Narwhal.HEAD_ARMOR_MAX_HP = 150;
Narwhal.XP_HEAL_AMOUNT = 25;
Narwhal.REGROW_ANIM_SPEED = 2.2; // ~0.45s regrowth animation duration

Narwhal.prototype.initPartHealth = function() {
    if (!this.flippers) {
        this.flippers = {
            left: { hp: Narwhal.FLIPPER_MAX_HP, maxHp: Narwhal.FLIPPER_MAX_HP, severed: false, regrowAnim: 1.0, damageFlash: 0.0 },
            right: { hp: Narwhal.FLIPPER_MAX_HP, maxHp: Narwhal.FLIPPER_MAX_HP, severed: false, regrowAnim: 1.0, damageFlash: 0.0 }
        };
    } else {
        if (!this.flippers.left) {
            this.flippers.left = { hp: Narwhal.FLIPPER_MAX_HP, maxHp: Narwhal.FLIPPER_MAX_HP, severed: false, regrowAnim: 1.0, damageFlash: 0.0 };
        }
        if (!this.flippers.right) {
            this.flippers.right = { hp: Narwhal.FLIPPER_MAX_HP, maxHp: Narwhal.FLIPPER_MAX_HP, severed: false, regrowAnim: 1.0, damageFlash: 0.0 };
        }
    }
    if (this.nodes) {
        for (let i = 0; i < this.nodes.length; i++) {
            const n = this.nodes[i];
            if (!n) continue;
            if (typeof n.maxHp !== 'number' || !Number.isFinite(n.maxHp) || n.maxHp <= 0) {
                n.maxHp = Narwhal.SEGMENT_MAX_HP;
            }
            if (typeof n.hp !== 'number' || !Number.isFinite(n.hp)) {
                n.hp = n.maxHp;
            } else {
                n.hp = Math.max(0, Math.min(n.maxHp, n.hp));
            }
            if (typeof n.regrowAnim !== 'number' || !Number.isFinite(n.regrowAnim)) {
                n.regrowAnim = 1.0;
            }
            if (typeof n.damageFlash !== 'number' || !Number.isFinite(n.damageFlash)) {
                n.damageFlash = 0.0;
            }
        }
    }
};

Narwhal.prototype._normFlipperSide = function(side) {
    return (side === 'left' || side === -1 || side === 'L') ? 'left' : 'right';
};

Narwhal.prototype.getFlipperState = function(side) {
    const key = this._normFlipperSide(side);
    if (!this.flippers || !this.flippers[key]) {
        this.initPartHealth();
    }
    return this.flippers[key];
};

Narwhal.prototype.getSegmentMaxHp = function(index) {
    if (!this.nodes || index < 0 || index >= this.nodes.length) return Narwhal.SEGMENT_MAX_HP;
    const n = this.nodes[index];
    return (n && typeof n.maxHp === 'number' && n.maxHp > 0) ? n.maxHp : Narwhal.SEGMENT_MAX_HP;
};

Narwhal.prototype.getSegmentHp = function(index) {
    if (!this.nodes || index < 0 || index >= this.nodes.length) return 0;
    const n = this.nodes[index];
    if (!n) return 0;
    if (typeof n.hp !== 'number' || !Number.isFinite(n.hp)) return this.getSegmentMaxHp(index);
    return Math.max(0, Math.min(this.getSegmentMaxHp(index), n.hp));
};

Narwhal.prototype.getFlipperHp = function(side) {
    const f = this.getFlipperState(side);
    if (f.severed) return 0;
    return Math.max(0, Math.min(f.maxHp || Narwhal.FLIPPER_MAX_HP, typeof f.hp === 'number' ? f.hp : Narwhal.FLIPPER_MAX_HP));
};

Narwhal.prototype.isFlipperSevered = function(side) {
    const f = this.getFlipperState(side);
    return Boolean(f.severed || f.hp <= 0);
};

Narwhal.prototype.hasUsableFlipper = function(side) {
    if (side !== undefined && side !== null) {
        return !this.isFlipperSevered(side);
    }
    return !this.isFlipperSevered('left') || !this.isFlipperSevered('right');
};

Narwhal.prototype.getClosestUsableFlipper = function(x, y) {
    const canL = !this.isFlipperSevered('left');
    const canR = !this.isFlipperSevered('right');
    if (!canL && !canR) return null;
    if (canL && !canR) return 'left';
    if (canR && !canL) return 'right';
    if (typeof getWhaleFlipperWorldPos === 'function') {
        const lPos = getWhaleFlipperWorldPos(this, 'left');
        const rPos = getWhaleFlipperWorldPos(this, 'right');
        const dL = (x - lPos.x) * (x - lPos.x) + (y - lPos.y) * (y - lPos.y);
        const dR = (x - rPos.x) * (x - rPos.x) + (y - rPos.y) * (y - rPos.y);
        return (dL <= dR) ? 'left' : 'right';
    }
    return 'right';
};

Narwhal.prototype.severFlipper = function(side) {
    const key = this._normFlipperSide(side);
    const f = this.getFlipperState(key);
    const wasSevered = Boolean(f.severed);
    f.hp = 0;
    f.severed = true;
    f.regrowAnim = 0.0;
    f.damageFlash = 1.0;
    if (key === 'left') this.finVelLeft = 0;
    else this.finVelRight = 0;

    // Severed flipper immediately drops any held item attached to it
    if (this.heldItem && this.heldItemFlipper === key) {
        const dropped = this.heldItem;
        this.heldItem = null;
        this.heldItemFlipper = null;
        this.heldItemCharge = 0.0;
        this._heldItemInputSource = null;
        if (typeof dropped.drop === 'function') {
            dropped.drop();
        }
    }
    if (this.heldItemThrowFlipper === key) {
        this.heldItemThrowAnimTimer = 0.0;
        this.heldItemThrowAnimStrength = 0.0;
        this.heldItemThrowFlipper = null;
        this.heldItemThrowMode = null;
    }
    // If both flippers are now severed, drop any held dodgeball too (cannot hold/use grabbables)
    if (this.heldDodgeball && this.isFlipperSevered('left') && this.isFlipperSevered('right')) {
        const ball = this.heldDodgeball;
        this.heldDodgeball = null;
        this.isDodgeballCharging = false;
        this.dodgeballBarFade = 0.0;
        ball.carrier = null;
        ball.state = 'NEUTRAL';
        ball.team = 0;
        ball.spinCharge = 0;
        ball.vx = (this.vx || 0) * 0.5;
        ball.vy = (this.vy || 0) * 0.5;
        ball.hasTouchedGround = true;
    }
    if (!wasSevered && !this.isMothership && typeof ragdollPieces !== 'undefined' && Array.isArray(ragdollPieces) && typeof SeveredPart === 'function') {
        const sizeMulti = (typeof finSizeMultiplier !== 'undefined') ? finSizeMultiplier : 1.0;
        const baseW = this.baseWidth || 28;
        const finLen = Math.max(18, baseW * 1.15 * sizeMulti);
        const finW = Math.max(8, baseW * 0.44 * sizeMulti);
        const sideSign = (key === 'left') ? -1 : 1;
        let sockX = this.x || 0;
        let sockY = this.y || 0;
        let finAng = (this.angle || 0) + sideSign * 1.65;
        if (typeof getWhaleFlipperWorldPos === 'function') {
            const fp = getWhaleFlipperWorldPos(this, key, { x: 0, y: 0, sockX: 0, sockY: 0, angle: 0 });
            if (fp) {
                sockX = (typeof fp.sockX === 'number' && Number.isFinite(fp.sockX)) ? fp.sockX : fp.x;
                sockY = (typeof fp.sockY === 'number' && Number.isFinite(fp.sockY)) ? fp.sockY : fp.y;
                if (typeof fp.angle === 'number' && Number.isFinite(fp.angle)) finAng = fp.angle;
            }
        } else if (this.nodes && this.nodes.length > 0) {
            const fIdx = Math.min(this.nodes.length - 1, (typeof finSegmentIndex !== 'undefined') ? finSegmentIndex : 2);
            const fn = this.nodes[fIdx];
            sockX = fn.x;
            sockY = fn.y;
        }
        const ejectSpd = 95 + Math.random() * 55;
        const vx = (this.vx || 0) + Math.cos(finAng) * ejectSpd;
        const vy = (this.vy || 0) + Math.sin(finAng) * ejectSpd;
        const node = {
            x: sockX + Math.cos(finAng) * (finLen * 0.25),
            y: sockY + Math.sin(finAng) * (finLen * 0.25),
            radius: Math.max(6, finW * 0.72),
            vx,
            vy
        };
        const spin = sideSign * (2.6 + Math.random() * 2.2);
        const flipPart = new SeveredPart(
            [node],
            this.color || '#3b82f6',
            { x: vx, y: vy },
            spin,
            false,
            false,
            0,
            baseW,
            Boolean(this.isRobo),
            false,
            '',
            10.9,
            Boolean(this.isPlayer),
            null,
            { isZombie: Boolean(this.isZombie), hasTusk: false, isFlipperRagdoll: true },
            false,
            false
        );
        flipPart.isFlipperRagdoll = true;
        flipPart.flipperSide = key;
        flipPart.flipperLen = finLen;
        flipPart.flipperWidth = finW;
        flipPart.x = node.x;
        flipPart.y = node.y;
        flipPart.angle = finAng;
        flipPart.angularVel = spin;
        flipPart.ownerWhale = this;
        flipPart.team = this.team || 0;
        if (typeof bloodDurationSetting !== 'undefined') {
            flipPart.bleedTimer = Math.max(0.5, bloodDurationSetting * 0.65);
        }
        ragdollPieces.push(flipPart);
    }
    if (!wasSevered && typeof this.triggerReflexBlink === 'function') {
        this.triggerReflexBlink(0.28);
    }
    if (!wasSevered && typeof bloodDurationSetting !== 'undefined') {
        this.bleedTimer = Math.max(this.bleedTimer || 0, bloodDurationSetting * 0.65);
    }
    return !wasSevered;
};

Narwhal.prototype.applyFlipperDamage = function(side, amount) {
    if (this.isDead || !(amount > 0)) {
        const key = this._normFlipperSide(side);
        const f = this.getFlipperState(key);
        return { side: key, hp: f.hp, prevHp: f.hp, depleted: f.hp <= 0, severed: Boolean(f.severed) };
    }
    const key = this._normFlipperSide(side);
    const f = this.getFlipperState(key);
    const maxHp = f.maxHp || Narwhal.FLIPPER_MAX_HP;
    if (f.severed) {
        return { side: key, hp: 0, prevHp: 0, depleted: true, severed: true };
    }
    let remAmount = amount;
    if (this.flipperArmor && this.flipperArmor[key] && this.flipperArmor[key].hp > 0) {
        const aRes = this.applyFlipperArmorDamage(key, remAmount, 1.0);
        remAmount = aRes.overflow;
        if (remAmount <= 0) {
            return { side: key, hp: f.hp, prevHp: f.hp, depleted: false, severed: false, armorHit: true, armorShattered: aRes.shattered };
        }
    }
    const prevHp = (typeof f.hp === 'number' && Number.isFinite(f.hp)) ? f.hp : maxHp;
    const nextHp = Math.max(0, Math.min(maxHp, prevHp - remAmount));
    f.hp = nextHp;
    f.damageFlash = 1.0;
    if (typeof this.triggerReflexBlink === 'function') this.triggerReflexBlink(0.18);
    if (nextHp <= 0) {
        this.severFlipper(key);
        return { side: key, hp: 0, prevHp, depleted: true, severed: true };
    }
    return { side: key, hp: nextHp, prevHp, depleted: false, severed: false };
};

// Milestone 7 — Segment & Flipper Armor (0–100 HP per segment + both flippers)
Narwhal.prototype._spawnArmorShatterSparks = function(x, y, count = 8) {
    if (typeof particles === 'undefined' || !particles) return;
    const spawnFn = (typeof getPooledSpark === 'function') ? getPooledSpark : (typeof Spark === 'function' ? (sx, sy, vx, vy, c) => new Spark(sx, sy, vx, vy, c) : null);
    if (!spawnFn) return;
    for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 75 + Math.random() * 175;
        const col = (i % 3 === 0) ? '#e2e8f0' : ((i % 3 === 1) ? '#94a3b8' : '#38bdf8');
        particles.push(spawnFn(x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, col));
    }
};

Narwhal.prototype._syncArmorSummary = function() {
    if (typeof syncEntityArmorSummary === 'function') {
        return syncEntityArmorSummary(this);
    }
    let total = 0;
    let active = 0;
    if (Array.isArray(this.segmentArmor)) {
        for (let i = 0; i < this.segmentArmor.length; i++) {
            const a = this.segmentArmor[i];
            if (!a) continue;
            if (a.hp > 0) { total += a.hp; active++; }
            a.wearRatio = a.maxHp > 0 ? Math.max(0, Math.min(1, 1 - a.hp / a.maxHp)) : 1;
        }
    }
    if (this.flipperArmor) {
        if (this.flipperArmor.left) {
            const la = this.flipperArmor.left;
            if (la.hp > 0) { total += la.hp; active++; }
            la.wearRatio = la.maxHp > 0 ? Math.max(0, Math.min(1, 1 - la.hp / la.maxHp)) : 1;
        }
        if (this.flipperArmor.right) {
            const ra = this.flipperArmor.right;
            if (ra.hp > 0) { total += ra.hp; active++; }
            ra.wearRatio = ra.maxHp > 0 ? Math.max(0, Math.min(1, 1 - ra.hp / ra.maxHp)) : 1;
        }
    }
    this.hasArmor = active > 0;
    this.isArmored = active > 0;
    this.armor = active > 0 ? (total / active) : 0;
    return active > 0;
};

Narwhal.prototype.equipArmorClump = function(armorHp = Narwhal.ARMOR_MAX_HP) {
    if (this.isDead || !this.nodes || this.nodes.length === 0) return false;
    const bodyMaxHp = Narwhal.ARMOR_MAX_HP;
    const headMaxHp = Narwhal.HEAD_ARMOR_MAX_HP || 150;
    const targetBodyHp = Math.max(0, Math.min(bodyMaxHp, (typeof armorHp === 'number' && Number.isFinite(armorHp)) ? armorHp : bodyMaxHp));
    const ratio = bodyMaxHp > 0 ? Math.max(0, Math.min(1, targetBodyHp / bodyMaxHp)) : 0;
    if (typeof ensureEntityArmorSlots === 'function') {
        ensureEntityArmorSlots(this);
    } else {
        if (!Array.isArray(this.segmentArmor)) this.segmentArmor = [];
        while (this.segmentArmor.length < this.nodes.length) {
            const idx = this.segmentArmor.length;
            const slotMax = idx === 0 ? headMaxHp : bodyMaxHp;
            this.segmentArmor.push({ hp: 0, maxHp: slotMax, wearRatio: 1, damageFlash: 0, seed: Math.random(), inkSlot: { active: false, holdTimer: 0, dissolveTimer: 0, variant: 0, seed: 0, angleOffset: 0, slideDir: 1, bleedSpawned: false, bleedEmittedCount: 0 } });
        }
        this.segmentArmor.length = this.nodes.length;
        if (!this.flipperArmor) {
            this.flipperArmor = {
                left: { hp: 0, maxHp: bodyMaxHp, wearRatio: 1, damageFlash: 0, seed: Math.random(), inkSlot: { active: false, holdTimer: 0, dissolveTimer: 0, variant: 0, seed: 0, angleOffset: 0, slideDir: -1, bleedSpawned: false, bleedEmittedCount: 0 } },
                right: { hp: 0, maxHp: bodyMaxHp, wearRatio: 1, damageFlash: 0, seed: Math.random(), inkSlot: { active: false, holdTimer: 0, dissolveTimer: 0, variant: 0, seed: 0, angleOffset: 0, slideDir: 1, bleedSpawned: false, bleedEmittedCount: 0 } }
            };
        }
    }
    for (let i = 0; i < this.nodes.length; i++) {
        const slot = this.segmentArmor[i];
        const segMaxHp = (i === 0) ? headMaxHp : bodyMaxHp;
        const segTargetHp = (i === 0) ? (headMaxHp * ratio) : targetBodyHp;
        slot.maxHp = segMaxHp;
        slot.hp = segTargetHp;
        slot.wearRatio = segMaxHp > 0 ? Math.max(0, Math.min(1, 1 - segTargetHp / segMaxHp)) : 1;
        slot.damageFlash = 0;
        if (slot.inkSlot) {
            slot.inkSlot.active = false;
            slot.inkSlot.holdTimer = 0;
            slot.inkSlot.dissolveTimer = 0;
        }
    }
    if (this.flipperArmor) {
        const lf = this.flipperArmor.left;
        const rf = this.flipperArmor.right;
        if (lf) {
            lf.maxHp = bodyMaxHp; lf.hp = targetBodyHp; lf.wearRatio = 1 - targetBodyHp / bodyMaxHp; lf.damageFlash = 0;
            if (lf.inkSlot) { lf.inkSlot.active = false; lf.inkSlot.holdTimer = 0; lf.inkSlot.dissolveTimer = 0; }
        }
        if (rf) {
            rf.maxHp = bodyMaxHp; rf.hp = targetBodyHp; rf.wearRatio = 1 - targetBodyHp / bodyMaxHp; rf.damageFlash = 0;
            if (rf.inkSlot) { rf.inkSlot.active = false; rf.inkSlot.holdTimer = 0; rf.inkSlot.dissolveTimer = 0; }
        }
    }
    this._tuskCacheValid = false;
    if (this.hasHeadArmor()) {
        if (typeof this.clearTuskImpalement === 'function') this.clearTuskImpalement();
        if (typeof this.clearTuskSlice === 'function') this.clearTuskSlice();
    }
    this._syncArmorSummary();
    return true;
};

Narwhal.prototype.getSegmentArmorState = function(index) {
    if (!Array.isArray(this.segmentArmor) || index < 0 || index >= this.segmentArmor.length) return null;
    return this.segmentArmor[index] || null;
};

Narwhal.prototype.getSegmentArmorHp = function(index) {
    const slot = this.getSegmentArmorState(index);
    return (slot && slot.hp > 0) ? slot.hp : 0;
};

Narwhal.prototype.hasSegmentArmor = function(index) {
    return this.getSegmentArmorHp(index) > 0;
};

Narwhal.prototype.hasHeadArmor = function() {
    return this.hasSegmentArmor(0);
};

Narwhal.prototype.getFlipperArmorState = function(side) {
    if (!this.flipperArmor) return null;
    const key = this._normFlipperSide(side);
    return this.flipperArmor[key] || null;
};

Narwhal.prototype.getFlipperArmorHp = function(side) {
    const slot = this.getFlipperArmorState(side);
    return (slot && slot.hp > 0) ? slot.hp : 0;
};

Narwhal.prototype.hasFlipperArmor = function(side) {
    return this.getFlipperArmorHp(side) > 0;
};

Narwhal.prototype.hasAnyArmor = function() {
    if (Array.isArray(this.segmentArmor)) {
        for (let i = 0; i < this.segmentArmor.length; i++) {
            if (this.segmentArmor[i] && this.segmentArmor[i].hp > 0) return true;
        }
    }
    if (this.flipperArmor) {
        if (this.flipperArmor.left && this.flipperArmor.left.hp > 0) return true;
        if (this.flipperArmor.right && this.flipperArmor.right.hp > 0) return true;
    }
    return Boolean(typeof this.armor === 'number' && this.armor > 0);
};

Narwhal.prototype.getArmorIntegrityRatio = function() {
    let hpSum = 0;
    let maxSum = 0;
    if (Array.isArray(this.segmentArmor)) {
        for (let i = 0; i < this.segmentArmor.length; i++) {
            const a = this.segmentArmor[i];
            if (!a) continue;
            hpSum += Math.max(0, a.hp || 0);
            maxSum += (a.maxHp || (i === 0 ? (Narwhal.HEAD_ARMOR_MAX_HP || 150) : Narwhal.ARMOR_MAX_HP));
        }
    }
    if (this.flipperArmor) {
        if (this.flipperArmor.left) {
            hpSum += Math.max(0, this.flipperArmor.left.hp || 0);
            maxSum += (this.flipperArmor.left.maxHp || Narwhal.ARMOR_MAX_HP);
        }
        if (this.flipperArmor.right) {
            hpSum += Math.max(0, this.flipperArmor.right.hp || 0);
            maxSum += (this.flipperArmor.right.maxHp || Narwhal.ARMOR_MAX_HP);
        }
    }
    return maxSum > 0 ? Math.max(0, Math.min(1, hpSum / maxSum)) : 0;
};

Narwhal.prototype.applySegmentArmorDamage = function(index, amount, breakMult = 1.0) {
    const slot = this.getSegmentArmorState(index);
    if (!slot || !(slot.hp > 0) || !(amount > 0)) {
        return { hit: false, absorbed: 0, overflow: Math.max(0, amount || 0), hp: 0, shattered: false };
    }
    const mult = (typeof breakMult === 'number' && Number.isFinite(breakMult) && breakMult >= 0) ? breakMult : 1.0;
    const armorDmg = amount * mult;
    const prevHp = slot.hp;
    const absorbedRaw = Math.min(prevHp, armorDmg);
    slot.hp = Math.max(0, prevHp - armorDmg);
    slot.wearRatio = slot.maxHp > 0 ? Math.max(0, Math.min(1, 1 - slot.hp / slot.maxHp)) : 1;
    slot.damageFlash = 1.0;
    const shattered = (slot.hp <= 0);
    const overflow = shattered ? Math.max(0, (armorDmg - prevHp) / Math.max(0.01, mult)) : 0;
    if (shattered) {
        slot.hp = 0;
        slot.wearRatio = 1;
        if (index === 0) {
            this._tuskCacheValid = false;
        }
        if (slot.inkSlot) {
            slot.inkSlot.active = false;
            slot.inkSlot.holdTimer = 0;
            slot.inkSlot.dissolveTimer = 0;
        }
        const nd = (this.nodes && this.nodes[index]) ? this.nodes[index] : this;
        if (typeof spawnWornArmorBreakDebris === 'function') {
            spawnWornArmorBreakDebris(nd.x, nd.y, this.vx || 0, this.vy || 0, nd.angle !== undefined ? nd.angle : (this.angle || 0), nd.radius || (this.baseWidth ? this.baseWidth * 0.5 : 15), index === 0 ? 'helmet' : 'segment');
        }
        this._spawnArmorShatterSparks(nd.x, nd.y, 10);
        if (typeof sfx !== 'undefined' && sfx && typeof sfx.playMetalRipAt === 'function') {
            sfx.playMetalRipAt(nd.x, nd.y);
        }
        if (typeof GameEvents !== 'undefined') {
            GameEvents.emit('armor:shattered', { whale: this, part: 'segment', index });
        }
    }
    this._syncArmorSummary();
    return { hit: true, absorbed: absorbedRaw, overflow, hp: slot.hp, shattered };
};

Narwhal.prototype.applyFlipperArmorDamage = function(side, amount, breakMult = 1.0) {
    const key = this._normFlipperSide(side);
    const slot = this.getFlipperArmorState(key);
    if (!slot || !(slot.hp > 0) || !(amount > 0)) {
        return { hit: false, absorbed: 0, overflow: Math.max(0, amount || 0), hp: 0, shattered: false };
    }
    const mult = (typeof breakMult === 'number' && Number.isFinite(breakMult) && breakMult >= 0) ? breakMult : 1.0;
    const armorDmg = amount * mult;
    const prevHp = slot.hp;
    const absorbedRaw = Math.min(prevHp, armorDmg);
    slot.hp = Math.max(0, prevHp - armorDmg);
    slot.wearRatio = slot.maxHp > 0 ? Math.max(0, Math.min(1, 1 - slot.hp / slot.maxHp)) : 1;
    slot.damageFlash = 1.0;
    const shattered = (slot.hp <= 0);
    const overflow = shattered ? Math.max(0, (armorDmg - prevHp) / Math.max(0.01, mult)) : 0;
    if (shattered) {
        slot.hp = 0;
        slot.wearRatio = 1;
        if (slot.inkSlot) {
            slot.inkSlot.active = false;
            slot.inkSlot.holdTimer = 0;
            slot.inkSlot.dissolveTimer = 0;
        }
        let fxX = this.x, fxY = this.y;
        if (typeof getWhaleFlipperWorldPos === 'function') {
            const fp = getWhaleFlipperWorldPos(this, key);
            if (fp) { fxX = fp.x; fxY = fp.y; }
        }
        if (typeof spawnWornArmorBreakDebris === 'function') {
            spawnWornArmorBreakDebris(fxX, fxY, this.vx || 0, this.vy || 0, this.angle || 0, Math.max(10, (this.baseWidth || 26) * 0.45), 'flipper');
        }
        this._spawnArmorShatterSparks(fxX, fxY, 8);
        if (typeof GameEvents !== 'undefined') {
            GameEvents.emit('armor:shattered', { whale: this, part: 'flipper', side: key });
        }
    }
    this._syncArmorSummary();
    return { hit: true, absorbed: absorbedRaw, overflow, hp: slot.hp, shattered };
};

Narwhal.prototype.applySegmentDamage = function(index, amount) {
    if (this.isDead || !this.nodes || index < 0 || index >= this.nodes.length) {
        return { index, hp: 0, prevHp: 0, depleted: false };
    }
    const n = this.nodes[index];
    const maxHp = (typeof n.maxHp === 'number' && n.maxHp > 0) ? n.maxHp : Narwhal.SEGMENT_MAX_HP;
    n.maxHp = maxHp;
    const prevHp = (typeof n.hp === 'number' && Number.isFinite(n.hp)) ? n.hp : maxHp;
    if (!(amount > 0)) {
        n.hp = Math.max(0, Math.min(maxHp, prevHp));
        return { index, hp: n.hp, prevHp, depleted: n.hp <= 0 };
    }
    const nextHp = Math.max(0, Math.min(maxHp, prevHp - amount));
    n.hp = nextHp;
    n.damageFlash = 1.0;
    if (typeof this.triggerReflexBlink === 'function') this.triggerReflexBlink(0.18);
    if (typeof bloodDurationSetting !== 'undefined') {
        this.bleedTimer = Math.max(this.bleedTimer || 0, bloodDurationSetting * 0.4);
    }
    return { index, hp: nextHp, prevHp, depleted: nextHp <= 0 };
};

Narwhal.prototype.hasDamagedParts = function() {
    if (this.flippers) {
        const fl = this.flippers.left;
        const fr = this.flippers.right;
        if (fl && !fl.severed && fl.hp < (fl.maxHp || Narwhal.FLIPPER_MAX_HP)) return true;
        if (fr && !fr.severed && fr.hp < (fr.maxHp || Narwhal.FLIPPER_MAX_HP)) return true;
    }
    if (this.nodes) {
        for (let i = 0; i < this.nodes.length; i++) {
            const n = this.nodes[i];
            if (!n) continue;
            const maxHp = (typeof n.maxHp === 'number' && n.maxHp > 0) ? n.maxHp : Narwhal.SEGMENT_MAX_HP;
            const hp = (typeof n.hp === 'number' && Number.isFinite(n.hp)) ? n.hp : maxHp;
            if (hp < maxHp) return true;
        }
    }
    return false;
};

Narwhal.prototype.hasSeveredFlipper = function() {
    if (!this.flippers) return false;
    return Boolean((this.flippers.left && this.flippers.left.severed) || (this.flippers.right && this.flippers.right.severed));
};

Narwhal.prototype.hasLostParts = function() {
    const targetLen = Math.floor(this.maxTargetSegments || 0);
    const missingSegs = Boolean(this.nodes && this.nodes.length < targetLen);
    return missingSegs || this.hasSeveredFlipper();
};

Narwhal.prototype.isRegrowEligible = function() {
    return !this.hasDamagedParts() && this.hasLostParts();
};

Narwhal.prototype.healMostDamagedPart = function(amount = Narwhal.XP_HEAL_AMOUNT) {
    if (!(amount > 0)) return null;
    let bestKind = null;
    let bestKey = null;
    let lowestRatio = 1.0;

    if (this.flippers) {
        const sides = ['left', 'right'];
        for (let s = 0; s < 2; s++) {
            const key = sides[s];
            const f = this.flippers[key];
            if (!f || f.severed) continue;
            const maxHp = f.maxHp || Narwhal.FLIPPER_MAX_HP;
            const hp = (typeof f.hp === 'number' && Number.isFinite(f.hp)) ? f.hp : maxHp;
            const ratio = hp / maxHp;
            if (ratio < lowestRatio) {
                lowestRatio = ratio;
                bestKind = 'flipper';
                bestKey = key;
            }
        }
    }

    if (this.nodes) {
        for (let i = 0; i < this.nodes.length; i++) {
            const n = this.nodes[i];
            if (!n) continue;
            const maxHp = (typeof n.maxHp === 'number' && n.maxHp > 0) ? n.maxHp : Narwhal.SEGMENT_MAX_HP;
            const hp = (typeof n.hp === 'number' && Number.isFinite(n.hp)) ? n.hp : maxHp;
            const ratio = hp / maxHp;
            if (ratio < lowestRatio) {
                lowestRatio = ratio;
                bestKind = 'segment';
                bestKey = i;
            }
        }
    }

    if (!bestKind) return null;

    if (bestKind === 'flipper') {
        const f = this.flippers[bestKey];
        const maxHp = f.maxHp || Narwhal.FLIPPER_MAX_HP;
        const prevHp = f.hp;
        f.hp = Math.min(maxHp, prevHp + amount);
        f.damageFlash = 0.0;
        if (!this.hasDamagedParts() && !this.hasLostParts() && this.damagedCutIndex === null) {
            this.isHealing = 0;
            this.hasStumpRolled = false;
        }
        return { action: 'heal', partType: 'flipper', side: bestKey, healed: f.hp - prevHp, hp: f.hp };
    }

    const n = this.nodes[bestKey];
    const maxHp = n.maxHp || Narwhal.SEGMENT_MAX_HP;
    const prevHp = n.hp;
    n.hp = Math.min(maxHp, prevHp + amount);
    n.damageFlash = 0.0;
    if (!this.hasDamagedParts() && !this.hasLostParts() && this.damagedCutIndex === null) {
        this.isHealing = 0;
        this.hasStumpRolled = false;
    }
    return { action: 'heal', partType: 'segment', index: bestKey, healed: n.hp - prevHp, hp: n.hp };
};

Narwhal.prototype.regrowSeveredFlipper = function(side) {
    let key = side ? this._normFlipperSide(side) : null;
    if (!key) {
        if (this.isFlipperSevered('left')) key = 'left';
        else if (this.isFlipperSevered('right')) key = 'right';
        else return null;
    }
    const f = this.getFlipperState(key);
    if (!f.severed) return null;
    f.severed = false;
    f.hp = f.maxHp || Narwhal.FLIPPER_MAX_HP;
    f.regrowAnim = 0.0;
    f.damageFlash = 0.0;
    this._hasActivePartRegrow = true;
    if (!this.hasDamagedParts() && !this.hasLostParts() && this.damagedCutIndex === null) {
        this.isHealing = 0;
        this.hasStumpRolled = false;
    } else if (this.nodes && this.nodes.length < Math.floor(this.maxTargetSegments || 0)) {
        this.isHealing = 1;
    } else {
        this.isHealing = 0;
    }
    return key;
};

Narwhal.prototype.updatePartHealthAnimations = function(dt) {
    if (!(dt > 0)) return;
    const step = dt * Narwhal.REGROW_ANIM_SPEED;
    const flashDecay = dt * 4.5;
    let anyActive = false;

    if (this.flippers) {
        const fl = this.flippers.left;
        if (fl) {
            if (!fl.severed && fl.regrowAnim < 1.0) {
                fl.regrowAnim = Math.min(1.0, fl.regrowAnim + step);
                if (fl.regrowAnim < 1.0) anyActive = true;
            }
            if (fl.damageFlash > 0) {
                fl.damageFlash = Math.max(0.0, fl.damageFlash - flashDecay);
                if (fl.damageFlash > 0) anyActive = true;
            }
        }
        const fr = this.flippers.right;
        if (fr) {
            if (!fr.severed && fr.regrowAnim < 1.0) {
                fr.regrowAnim = Math.min(1.0, fr.regrowAnim + step);
                if (fr.regrowAnim < 1.0) anyActive = true;
            }
            if (fr.damageFlash > 0) {
                fr.damageFlash = Math.max(0.0, fr.damageFlash - flashDecay);
                if (fr.damageFlash > 0) anyActive = true;
            }
        }
    }

    if (this.nodes) {
        for (let i = 0; i < this.nodes.length; i++) {
            const n = this.nodes[i];
            if (!n) continue;
            if (typeof n.regrowAnim === 'number' && n.regrowAnim < 1.0) {
                n.regrowAnim = Math.min(1.0, n.regrowAnim + step);
                if (n.regrowAnim < 1.0) anyActive = true;
            }
            if (typeof n.damageFlash === 'number' && n.damageFlash > 0) {
                n.damageFlash = Math.max(0.0, n.damageFlash - flashDecay);
                if (n.damageFlash > 0) anyActive = true;
            }
        }
    }

    this._hasActivePartRegrow = anyActive;
};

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
            angle: this.angle,
            hp: Narwhal.SEGMENT_MAX_HP,
            maxHp: Narwhal.SEGMENT_MAX_HP,
            regrowAnim: 1.0,
            damageFlash: 0.0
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
        this.tuskLength = (this.hasTusk === false) ? 0 : (advBaseTuskLen * 1.05 * (1.0 + bonus * advTuskPerLv));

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
    this.tuskLength = (this.hasTusk === false) ? 0 : (advBaseTuskLen * tuskBonusMulti * (1.0 + bonus * advTuskPerLv) * factionTuskMulti);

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
            this.regrowSingleSegment(false);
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

    // Priority 1: Restore HP to damaged remaining body segments and flippers first (healing bruises & cuts toward 100 HP)
    if (this.hasDamagedParts()) {
        const healResult = this.healMostDamagedPart(Narwhal.XP_HEAL_AMOUNT);
        this.lastXpAction = healResult;
        return true;
    }

    // Priority 2: Once all remaining segments & flippers are at 100 HP, regrow severed flippers and lost segments
    if (this.hasSeveredFlipper()) {
        const regrownSide = this.regrowSeveredFlipper();
        this.lastXpAction = { action: 'regrow', partType: 'flipper', side: regrownSide };
        return true;
    }

    const targetLen = Math.floor(this.maxTargetSegments);
    const hasMissingSegments = (this.nodes.length < targetLen);

    if (hasMissingSegments) {
        // When a whale with missing segments eats XP orbs, its level bar won't increase;
        // instead, it consumes XP to regrow its segments!
        this.regrowSingleSegment();
        this.lastXpAction = { action: 'regrow', partType: 'segment', index: this.nodes.length - 1 };
        return true;
    }

    // Full body & all parts healthy: XP increases level progress!
    if (this.level < 20) {
        this.xp = (this.xp || 0) + 1;
        const needed = this.getXpForNextLevel();
        if (this.xp >= needed) {
            this.xp -= needed;
            this.levelUp();
        }
    }
    this.lastXpAction = { action: 'xp' };
    return true;
}

Narwhal.prototype.regrowSingleSegment = function(animateRegrow = true) {
    if (!this.nodes || this.nodes.length === 0) return;
    const last = this.nodes[this.nodes.length - 1];
    const prev = this.nodes[this.nodes.length - 2] || last;
    const dAngle = Math.atan2(last.y - prev.y, last.x - prev.x);
    this.nodes.push({
        x: last.x + Math.cos(dAngle) * this.segmentDist,
        y: last.y + Math.sin(dAngle) * this.segmentDist,
        radius: 5.5,
        angle: last.angle,
        hp: Narwhal.SEGMENT_MAX_HP,
        maxHp: Narwhal.SEGMENT_MAX_HP,
        regrowAnim: animateRegrow ? 0.0 : 1.0,
        damageFlash: 0.0
    });
    if (animateRegrow) {
        this._hasActivePartRegrow = true;
    }
    this.recalculateNodeRadii();
    if (this.damagedCutIndex !== null && this.damagedCutIndex < this.nodes.length) {
        this.damagedCutIndex++;
        if (this.damagedCutIndex >= this.nodes.length) {
            this.damagedCutIndex = null;
        }
    }
    if (this.nodes.length >= Math.floor(this.maxTargetSegments) && this.damagedCutIndex === null && !this.hasDamagedParts() && !this.hasSeveredFlipper()) {
        this.isHealing = 0;
        this.hasStumpRolled = false;
    } else if (this.nodes.length < Math.floor(this.maxTargetSegments)) {
        this.isHealing = 1;
    } else {
        this.isHealing = 0;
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
    const hasHelmet = (typeof this.hasHeadArmor === 'function')
        ? this.hasHeadArmor()
        : Boolean(Array.isArray(this.segmentArmor) && this.segmentArmor[0] && this.segmentArmor[0].hp > 0);
    const isDummy = Boolean(this.isMothership || this.hasTusk === false || !(this.tuskLength > 0) || hasHelmet || (this.isHarpoonWhale && this.harpoon && !this.harpoon.isDocked));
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
        (typeof this.hasDamagedParts === 'function' && this.hasDamagedParts()) ||
        (typeof this.hasSeveredFlipper === 'function' && this.hasSeveredFlipper()) ||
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

    // 3. Combined Density: size + segment weight + held weapon/equipment mass
    const segWeight = typeof densitySegmentWeight !== 'undefined' ? densitySegmentWeight : 0.65;
    const density = sizeMass * ((1.0 - segWeight) + segWeight * segRatio);
    const heldMass = (typeof this.getHeldWeaponMass === 'function') ? this.getHeldWeaponMass() : 0;
    const equipMassAdd = heldMass > 0 ? (heldMass * 0.08 * scale) : 0;

    return Math.max(0.20, density * scale + equipMassAdd);
}

