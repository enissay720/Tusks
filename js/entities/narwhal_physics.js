// Narwhal Tick Physics Update, Antenna & Spine Kinematics
const _advIntentScratch = {
    active: false,
    moveX: 0, moveY: 0, moveMag: 0, moveAngle: 0,
    hasMove: false, hasAim: false, aimAngle: 0,
    alignDot: 1, swimAlignMulti: 1, dashAlignMulti: 1,
    shouldRotateInPlace: false, shouldRealignToMove: false,
    isStrafing: false, isBacktracking: false, isPivoting: false, isClassicSteer: false,
    dashPressed: false, dashJustPressed: false,
    primaryPressed: false, secondaryPressed: false
};
const _grabOverrideScratch = {
    activeDevice: 'kbm',
    mouseX: null,
    mouseY: null,
    mouseWorldX: null,
    mouseWorldY: null,
    aimX: 0,
    aimY: 0,
    aimMag: 0
};

Narwhal.prototype.update = function(dt) {
    this.updateTick = (this.updateTick || 0) + 1;
    if (this.hitstopFrames > 0) {
        this.hitstopFrames--;
        return;
    }
    if (this.isRobo && (typeof this.fuel !== 'number' || typeof this.maxFuel !== 'number')) {
        this.makeRobo();
    }
    if (this.shieldBashTimer > 0) {
        this.shieldBashTimer = Math.max(0.0, this.shieldBashTimer - dt);
        if (this.shieldBashTimer <= 0.0) this.isShieldBashing = false;
    }
    if (this.isPlayer) {
        const _wepInp = (typeof InputManager !== 'undefined' && InputManager && InputManager.state) ? InputManager.state : null;
        if (_wepInp && _wepInp.activeDevice === 'gamepad' && _wepInp.connected && (_wepInp.aimMag || 0) > 0.05) {
            this.weaponCursorWorldX = null;
            this.weaponCursorWorldY = null;
            this.weaponAimDirX = _wepInp.aimX || 0;
            this.weaponAimDirY = _wepInp.aimY || 0;
            this.hasWeaponAimDir = true;
        } else {
            this.hasWeaponAimDir = false;
            if (_wepInp && Number.isFinite(_wepInp.mouseWorldX) && Number.isFinite(_wepInp.mouseWorldY)) {
                this.weaponCursorWorldX = _wepInp.mouseWorldX;
                this.weaponCursorWorldY = _wepInp.mouseWorldY;
            } else if (typeof mouse !== 'undefined' && mouse && Number.isFinite(mouse.x) && Number.isFinite(mouse.y)
                && typeof camera !== 'undefined' && camera && Number.isFinite(camera.x) && Number.isFinite(camera.y)) {
                this.weaponCursorWorldX = mouse.x + camera.x;
                this.weaponCursorWorldY = mouse.y + camera.y;
            } else {
                this.weaponCursorWorldX = null;
                this.weaponCursorWorldY = null;
            }
        }
    }
    this.updateFinPhysics(dt);
    if (typeof this.updatePartHealthAnimations === 'function') {
        this.updatePartHealthAnimations(dt);
    }

    if (this.isDead) {
        // Dead narwhal emits a steady stream of bubbles from blowhole (organic only, robots don't have blowhole bubbles)
        if (!this.isMothership && !this.isRobo && deathBubblesEnabled && this.deathBubbleTimer > 0 && (!this.isPlayer || !playerHeadRagdoll)) {
            this.deathBubbleTimer -= dt;
            this.deathBubbleAccum = (this.deathBubbleAccum || 0) + dt;
            const deathInterval = 1 / Math.max(0.5, deathBubbleFrequency);
            if (this.deathBubbleAccum >= deathInterval) {
                this.deathBubbleAccum -= deathInterval;
                const bh = this.getBlowholePosition();
                const bSpd = 10 + Math.random() * 20;
                const bx = bh.x + (Math.random() - 0.5) * 4;
                const by = bh.y + (Math.random() - 0.5) * 4;
                const bvx = Math.cos(bh.angle) * bSpd + (Math.random() - 0.5) * 15;
                const bvy = -clashBubbleRiseSpeed * (0.5 + Math.random() * 0.45);
                bubbleParticles.push((typeof getPooledBubbleParticle === 'function')
                    ? getPooledBubbleParticle(bx, by, bvx, bvy, 0)
                    : new BubbleParticle(bx, by, bvx, bvy, 0));
            }
        }
        return;
    }

    ensureEntityVisualVariant(this);
    if (this.isPlayer && this.visualVariant) {
        this.visualVariant.hatType = cosmeticsPlayerHat;
        this.visualVariant.capeType = (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') ? 0 : cosmeticsPlayerCape;
    }

    if (this.isTransforming) {
        this.transformTimer -= dt;
        const progress = Math.max(0, Math.min(1.0, 1.0 - (this.transformTimer / this.transformDuration)));
        const elapsed = this.transformDuration - this.transformTimer;

        // "The Death Wiggle" convulsion spin: theta = sin(t * 26.0) * 0.70
        const convulsionAngle = Math.sin(elapsed * 26.0) * 0.70;
        this.angle = normalizeAngle(this.angle + convulsionAngle * dt * 8.0);
        this.vx += (Math.random() - 0.5) * 80 * dt;
        this.vy += (Math.random() - 0.5) * 80 * dt;

        // Violent Flipper Convulsions: Rapid involuntary spasms, erratic twitching, and thrashing during mutation
        const convulseSpeed1 = 34.0;
        const convulseSpeed2 = 52.0;
        const spasmAmp = 0.55 + progress * 0.40; // Spasms intensify as mutation approaches peak
        const jitterL = (Math.random() - 0.5) * 0.35;
        const jitterR = (Math.random() - 0.5) * 0.35;
        const spasmL = Math.sin(elapsed * convulseSpeed1) * (0.60 * spasmAmp) + Math.sin(elapsed * convulseSpeed2) * 0.25 + jitterL;
        const spasmR = Math.sin(elapsed * convulseSpeed1 + 2.3) * (0.60 * spasmAmp) + Math.sin(elapsed * convulseSpeed2 + 1.2) * 0.25 + jitterR;

        this.finAngleLeft = Math.max(0.44, Math.min(2.70, 1.57 + spasmL));
        this.finAngleRight = Math.max(0.44, Math.min(2.70, 1.57 + spasmR));
        this.finVelLeft = spasmL * 30.0;
        this.finVelRight = spasmR * 30.0;

        // Spore spark bursts (framerate-invariant probability)
        const transformD60 = (dt || 0.016) * 60;
        if (Math.random() < (1 - Math.pow(0.75, transformD60))) {
            spawnSporeBurst(this.x, this.y, 2);
        }

        // Progressive color fade to necrotic palette
        if (this.zombieProfile && this.zombieProfile.palette) {
            this.color = lerpColor(this.transformOriginalColor || '#1e88e5', this.zombieProfile.palette.dorsal, progress);
        }

        this.updateSpine(dt);
    if (this.harpoonThrashTimer > 0) {
        this.harpoonThrashTimer = Math.max(0, this.harpoonThrashTimer - dt);
        if (Math.random() < (1 - Math.pow(0.75, transformD60)) && typeof bubbleParticles !== 'undefined' && typeof _spawnBubble === 'function') {
            const rndNode = (this.nodes && this.nodes.length > 0) ? this.nodes[Math.floor(Math.random() * this.nodes.length)] : this;
            bubbleParticles.push(_spawnBubble(rndNode.x, rndNode.y, (Math.random() - 0.5) * 40, -40 - Math.random() * 40, 100));
        }
    }
    this.updateSlashHistory(dt);

        if (this.transformTimer <= 0) {
            this.isTransforming = false;
            this.makeZombie(false);
            spawnSporeBurst(this.x, this.y, 35);
        }
        return;
    }

    if (this.isReinforcementAI && this.despawnTimer !== null) {
        this.despawnTimer -= dt;
        if (this.despawnTimer <= 3.0) this.fadeAlpha = Math.max(0, this.despawnTimer / 3.0);
        if (this.despawnTimer <= 0) {
            this.isDead = true;
            return;
        }
    }

    if (this.hitGraceTimer > 0) this.hitGraceTimer -= dt;
    if (this.protectionTimer > 0) this.protectionTimer = Math.max(0, this.protectionTimer - dt);
    if (this.inkDisorientCooldown > 0) this.inkDisorientCooldown = Math.max(0, this.inkDisorientCooldown - dt);
    if (typeof this.updateNearMissTimers === 'function') this.updateNearMissTimers(dt);
    if (typeof this.updateTuskCombatTimers === 'function') this.updateTuskCombatTimers(dt);
    if (typeof this.syncStaminaExhaustion === 'function') this.syncStaminaExhaustion();

    this._updateBlinkState(dt);

    this._updateTuskDecals(dt);

    // Update per-segment squid ink splotches (4s hold -> 1s slide-off/dissolve -> black blood FX)
    this.updateSegmentInk(dt);
    if (typeof this.updateInLoveAndRubyDecals === 'function') this.updateInLoveAndRubyDecals(dt);
    if (this._inkAvoidTimer > 0) {
        this._inkAvoidTimer = Math.max(0, this._inkAvoidTimer - dt);
    }

    const wasRequireNewClickToThrow = this._updateDodgeballChargeState(dt);

    if (this.dodgeballPossessInvulnTimer > 0) {
        this.dodgeballPossessInvulnTimer = Math.max(0.0, this.dodgeballPossessInvulnTimer - dt);
    }

    if (this.isPlayer && cheatInfiniteDashes) this.chargeMeter = this.maxCharges;

    if (this.invulnTimer > 0) {
        this.invulnTimer -= dt;
        if (!this.isPlayer) {
            this.vx = 0;
            this.vy = 0;
            this.updateSpine(dt);
    if (this.harpoonThrashTimer > 0) {
        this.harpoonThrashTimer = Math.max(0, this.harpoonThrashTimer - dt);
        if (Math.random() < (1 - Math.pow(0.75, (dt || 0.016) * 60)) && typeof bubbleParticles !== 'undefined' && typeof _spawnBubble === 'function') {
            const rndNode = (this.nodes && this.nodes.length > 0) ? this.nodes[Math.floor(Math.random() * this.nodes.length)] : this;
            bubbleParticles.push(_spawnBubble(rndNode.x, rndNode.y, (Math.random() - 0.5) * 40, -40 - Math.random() * 40, 100));
        }
    }
    this.updateSlashHistory(dt);
            if (this.isMothership) this.updateAntenna(dt);
            return;
        }
    }

    if (this.bumpMemoryTimer > 0) {
        this.bumpMemoryTimer -= dt;
        if (this.bumpMemoryTimer <= 0) this.lastBumpedEntity = null;
    }

    if (typeof this.updateDaze === 'function') {
        this.updateDaze(dt);
    }
    if (this._dbTuskScrapeCooldown > 0) this._dbTuskScrapeCooldown = Math.max(0, this._dbTuskScrapeCooldown - dt);

    if (this.dashWindupTimer > 0) {
        this.dashWindupTimer -= dt;
        const wDur = Math.max(0.01, this.dashWindupDuration || (this.archetype && this.archetype.windup) || 0.14);
        this.dashTelegraphProgress = Math.max(0.0, Math.min(1.0, 1.0 - (Math.max(0, this.dashWindupTimer) / wDur)));
        if (!this.dashTelegraphType || this.dashTelegraphType === 'none') {
            this.dashTelegraphType = 'forward';
            this.dashTelegraphSide = 0;
        }
        this.targetAngle = this.dashLockedHeading;
        if (this.dashWindupTimer <= 0) {
            if (this._hasPendingDashDir && typeof this.dashInDirection === 'function') {
                const pdx = this._pendingDashDirX;
                const pdy = this._pendingDashDirY;
                if (typeof this.clearDashTelegraph === 'function') this.clearDashTelegraph();
                this.dashInDirection(pdx, pdy);
            } else {
                if (typeof this.clearDashTelegraph === 'function') this.clearDashTelegraph();
                this.dash();
            }
        }
    } else if (this.retractWindupTimer > 0) {
        this.retractWindupTimer -= dt;
        const rDur = Math.max(0.01, this.retractWindupDuration || (this.archetype && this.archetype.windup) || 0.14);
        this.dashTelegraphProgress = Math.max(0.0, Math.min(1.0, 1.0 - (Math.max(0, this.retractWindupTimer) / rDur)));
        this.dashTelegraphType = 'reverse';
        this.dashTelegraphSide = 0;
        this.targetAngle = this.retractLockedHeading;
        if (this.retractWindupTimer <= 0) {
            if (this._hasPendingDashDir && typeof this.dashInDirection === 'function') {
                const pdx = this._pendingDashDirX;
                const pdy = this._pendingDashDirY;
                if (typeof this.clearDashTelegraph === 'function') this.clearDashTelegraph();
                this.dashInDirection(pdx, pdy);
            } else {
                if (typeof this.clearDashTelegraph === 'function') this.clearDashTelegraph();
                this.retract();
            }
        }
    } else if (this.dashTelegraphType && this.dashTelegraphType !== 'none') {
        if (typeof this.clearDashTelegraph === 'function') this.clearDashTelegraph();
    }

    if (!this.isMothership) {
        const targetLen = Math.floor(this.maxTargetSegments);
        if (this.nodes.length < targetLen) {
            if (this.isZombie) {
                this.hasPermanentStump = false;
            }
            this.isHealing = 1;
            // Segment regrowth is no longer auto: whales must consume XP to regrow missing segments
            if (typeof advAutoRegenEnabled !== 'undefined' && advAutoRegenEnabled) {
                const baseRegrow = this.isZombie ? advRegrowUndead : (this.isRobo ? advRegrowRobo : advRegrowOrganic);
                const factionRegenMulti = this.getFactionRegenMultiplier();
                const regrowThreshold = baseRegrow / Math.max(0.01, factionRegenMulti);
                this.regrowTimer += dt;
                if (this.regrowTimer > regrowThreshold) {
                    this.regrowTimer = 0;
                    this.regrowSingleSegment();
                }
            }
        } else {
            // Keep tail fluke intact when the full spine is present; segment/flipper HP damage
            // and lacerations are tracked independently via hasDamagedParts()/hasSeveredFlipper().
            this.isHealing = 0;
            this.hasStumpRolled = false;
        }
    }

    if (electricEffectEnabled && this.isRobo && this.isHealing === 1 && this.nodes.length > 0 && Math.random() < 0.22) {
        const wound = this.nodes[this.nodes.length - 1];
        const zap = (typeof getPooledElectricZap === 'function')
            ? getPooledElectricZap(
                wound.x + (Math.random() - 0.5) * wound.radius,
                wound.y + (Math.random() - 0.5) * wound.radius,
                (Math.random() - 0.5) * 50,
                (Math.random() - 0.5) * 50
            )
            : new ElectricZap(
                wound.x + (Math.random() - 0.5) * wound.radius,
                wound.y + (Math.random() - 0.5) * wound.radius,
                (Math.random() - 0.5) * 50,
                (Math.random() - 0.5) * 50
            );
        electricSparks.push(zap);
        if (typeof sfx !== 'undefined' && sfx && typeof sfx.playElectricZapAt === 'function') {
            sfx.playElectricZapAt(wound.x, wound.y, 0.4);
        }
    }

    const bleedRateLimit = this.isMothership ? 0.16 : 0.08;
    if (bloodyEffectEnabled && (this.bleedTimer > 0 || this.isHealing === 1) && this.nodes.length > 0) {
        if (this.bleedTimer > 0) this.bleedTimer -= dt;
        this.bleedEmitInterval += dt;
        if (this.bleedEmitInterval >= bleedRateLimit) {
            this.bleedEmitInterval = 0;
            const tailNode = this.nodes[this.nodes.length - 1];
            const baseCount = Math.max(1, Math.floor(bloodAmountSetting * 0.12));
            const count = this.isMothership ? Math.max(1, Math.floor(baseCount * 0.5)) : baseCount;
            const dropColor = (this.isRobo || this.isMothership) ? '#171717' : this.color;
            for (let k = 0; k < count; k++) {
                const spd = 20 + Math.random() * 65;
                const ang = Math.random() * Math.PI * 2;
                bloodDroplets.push(new BloodDroplet(
                    tailNode.x + (Math.random() - 0.5) * tailNode.radius,
                    tailNode.y + (Math.random() - 0.5) * tailNode.radius,
                    Math.cos(ang) * spd + this.vx * 0.25,
                    Math.sin(ang) * spd + this.vy * 0.25,
                    dropColor
                ));
            }
        }
    }

    const dynamicHealingMulti = this.getDynamicHealingMultiplier();
    const factionRegenMulti = this.getFactionRegenMultiplier();
    const dazedRegenMulti = this.getDazedDashRegenMultiplier();
    let regenRate = advStaminaRegen * this.chargeRegenMulti * dynamicHealingMulti * factionRegenMulti * dazedRegenMulti;
    if (this.fastRechargePool > 0) regenRate *= advRetractBonus;
    if (!this.isRobo && this.chargeMeter < this.maxCharges) {
        const added = dt * regenRate;
        this.chargeMeter = Math.min(this.maxCharges, this.chargeMeter + added);
        if (this.fastRechargePool > 0) {
            this.fastRechargePool = Math.max(0, this.fastRechargePool - added);
        }
    }

    if (this.isRobo) {
        if (this.tankFade === undefined) this.tankFade = 1.0;
        if (this.boostIdleTimer === undefined) this.boostIdleTimer = 0;
        if (this.boostLockoutTimer === undefined) this.boostLockoutTimer = 0;

        if (this.boostLockoutTimer > 0) {
            this.boostLockoutTimer = Math.max(0, this.boostLockoutTimer - dt);
        }

        if (!this.isPlayer && this.boostBurnTimer > 0) {
            this.boostBurnTimer -= dt;
            if (this.fuel > 0 && this.boostLockoutTimer <= 0) {
                this.isBoosting = true;
                this.isDashing = true;
                const healingPenalty = this.getDynamicHealingMultiplier();
                const thrust = (typeof roboBoostThrust !== 'undefined' ? roboBoostThrust : 1008) * this.speedMulti * globalBaseSpeed * healingPenalty;
                this.vx += Math.cos(this.angle) * thrust * dt;
                this.vy += Math.sin(this.angle) * thrust * dt;

                const maxSpd = (typeof roboMaxBoostSpeed !== 'undefined' ? roboMaxBoostSpeed : 820);
                const curSpd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                if (curSpd > maxSpd) {
                    const s = maxSpd / curSpd;
                    this.vx *= s;
                    this.vy *= s;
                }

                this.fuel = Math.max(0, this.fuel - this.boostDrainRate * dt);
                this.chargeMeter = (this.fuel / this.maxFuel) * this.maxCharges;
                this._staminaDrainedThisTick = true;
                this.stamina = (this.fuel / this.maxFuel) * (this.staminaMax || 200);
                if (this.fuel <= 0) {
                    this.fuel = 0;
                    this.stamina = 0;
                    this.isStaminaExhausted = true;
                    this.boostLockoutTimer = 2.0;
                    this.isBoosting = false;
                    this.isDashing = false;
                    this.boostBurnTimer = 0;
                }
            }
            if (this.boostBurnTimer <= 0 || this.fuel <= 0 || this.boostLockoutTimer > 0) {
                this.isBoosting = false;
                this.isDashing = false;
                this.boostBurnTimer = 0;
            }
        } else if (!this.isPlayer && !this.isBoosting) {
            if (this.fuel < this.maxFuel) {
                const regen = this.boostRechargeRate * dynamicHealingMulti * factionRegenMulti * dazedRegenMulti;
                this.fuel = Math.min(this.maxFuel, this.fuel + dt * regen);
                this.chargeMeter = (this.fuel / this.maxFuel) * this.maxCharges;
                this.stamina = (this.fuel / this.maxFuel) * (this.staminaMax || 200);
                if (typeof this.syncStaminaExhaustion === 'function') this.syncStaminaExhaustion();
            }
        }
    }

    if (this.isDashing && !this.isRobo) {
        this.dashTimer -= dt;
        if (this.dashTimer <= 0) {
            this.isDashing = false;
            this.dashSettleTimer = (typeof advDashSettleDuration !== 'undefined' ? advDashSettleDuration : 0.28);
            this.postDashBubbleTimer = postDashBubbleDuration;
            if (siltDisturbanceEnabled && siltTriggerDashEnd) {
                spawnSiltBurst(this.x, this.y, Math.round(siltAmount * 0.8), null, Math.PI * 2, 0.9, true, this.vx, this.vy);
            }
        }
    }

    this._updateDashAndPostDashBubbles(dt);
    if (this.isRetracting) {
        this.retractTimer -= dt;
        if (this.retractTimer <= 0) {
            this.isRetracting = false;
            this.isRmbDashing = false;
            this._hasAdvDashVector = false;
            this.retractSettleTimer = (typeof advRetractSettleDuration !== 'undefined' ? advRetractSettleDuration : 0.28);
            this.postDashBubbleTimer = postDashBubbleDuration;
            if (siltDisturbanceEnabled && siltTriggerDashEnd) {
                spawnSiltBurst(this.x, this.y, Math.round(siltAmount * 0.8), null, Math.PI * 2, 0.9, true, this.vx, this.vy);
            }
        }
    }

    if (this.dashSettleTimer > 0) {
        this.dashSettleTimer = Math.max(0, this.dashSettleTimer - dt);
    }
    if (this.retractSettleTimer > 0) {
        this.retractSettleTimer = Math.max(0, this.retractSettleTimer - dt);
    }
    if (this.lmbDashBufferTimer > 0) {
        this.lmbDashBufferTimer = Math.max(0, this.lmbDashBufferTimer - dt);
    }
    if (this.rmbDashBufferTimer > 0) {
        this.rmbDashBufferTimer = Math.max(0, this.rmbDashBufferTimer - dt);
    }

    this._isActivatingNonWeaponFlipper = false;
    if (this.isPlayer) {
        const inp = (typeof InputManager !== 'undefined' && InputManager && InputManager.state) ? InputManager.state : null;
        const advIntent = (typeof MovementSystem !== 'undefined' && MovementSystem)
            ? MovementSystem.resolvePlayerMovementIntent(this, inp, _advIntentScratch)
            : null;
        const isAdvPlayer = Boolean(advIntent && advIntent.active);

        if (isAdvPlayer) {
            this._advMoveActive = true;
            this._advMoveMag = advIntent.moveMag;
            this._advMoveX = advIntent.moveX;
            this._advMoveY = advIntent.moveY;
            this._advMoveAngle = advIntent.moveAngle;
            this._advAlignDot = advIntent.alignDot;
            this._advSwimAlignMulti = advIntent.swimAlignMulti;
            this._advDashAlignMulti = advIntent.dashAlignMulti;
            this._advIsPivoting = advIntent.isPivoting;
            this._advIsStrafing = advIntent.isStrafing;
            this._advIsBacktracking = advIntent.isBacktracking;
            this._advIsClassicSteer = advIntent.isClassicSteer;

            const _leftItemAlive = Boolean(this.leftFlipperItem && !this.leftFlipperItem.isDead && !this.leftFlipperItem.isBroken);
            const _rightItemAlive = Boolean(this.rightFlipperItem && !this.rightFlipperItem.isDead && !this.rightFlipperItem.isBroken);
            const _leftArmWepSteer = Boolean(_leftItemAlive && (this.leftFlipperItem.isWeapon || this.leftFlipperItem.category === 'weapon') && !this.leftFlipperItem.isTrident && this.leftFlipperItem.category !== 'trident');
            const _rightArmWepSteer = Boolean(_rightItemAlive && (this.rightFlipperItem.isWeapon || this.rightFlipperItem.category === 'weapon') && !this.rightFlipperItem.isTrident && this.rightFlipperItem.category !== 'trident');
            const _leftArmShdSteer = Boolean(_leftItemAlive && (this.leftFlipperItem.isShield || this.leftFlipperItem.category === 'shield'));
            const _rightArmShdSteer = Boolean(_rightItemAlive && (this.rightFlipperItem.isShield || this.rightFlipperItem.category === 'shield'));
            const _isHoldingWeaponSteer = Boolean(!this.heldDodgeball && (
                _leftArmWepSteer
                || _rightArmWepSteer
                || _leftArmShdSteer
                || _rightArmShdSteer
                || (this.heldWeapon && !this.heldWeapon.isDead && !this.heldWeapon.isBroken)
                || (this.heldShield && !this.heldShield.isDead && !this.heldShield.isBroken)
            ));
            this._isHoldingWeaponSteer = _isHoldingWeaponSteer;
            const _leftBtnHeld = Boolean(inp && (inp.lmbPressed || inp.ltPressed));
            const _rightBtnHeld = Boolean(inp && (inp.rmbPressed || inp.rtPressed));
            const _actionBtnHeld = Boolean(_leftBtnHeld || _rightBtnHeld);
            const _leftWepHeldDown = Boolean(!this.heldDodgeball && _leftArmWepSteer && _leftBtnHeld);
            const _rightWepHeldDown = Boolean(!this.heldDodgeball && _rightArmWepSteer && _rightBtnHeld);
            const _leftNonWepHeldDown = Boolean(!this.heldDodgeball && _leftItemAlive && !_leftArmWepSteer && !_leftArmShdSteer && _leftBtnHeld);
            const _rightNonWepHeldDown = Boolean(!this.heldDodgeball && _rightItemAlive && !_rightArmWepSteer && !_rightArmShdSteer && _rightBtnHeld);
            // When activating a non-weapon throwable flipper (e.g. minimine) while dual-wielding a weapon on the other flipper,
            // bypass all weapon free-arc/deadzone turn thresholds and off-hand weapon turn multipliers.
            this._isActivatingNonWeaponFlipper = Boolean((_leftNonWepHeldDown || _rightNonWepHeldDown) && !_leftWepHeldDown && !_rightWepHeldDown);
            const _weaponArmHeldDown = Boolean(
                _leftWepHeldDown
                || _rightWepHeldDown
                || (!this.heldDodgeball && !_leftItemAlive && !_rightItemAlive && this.heldWeapon && !this.heldWeapon.isDead && !this.heldWeapon.isBroken && _actionBtnHeld)
            );
            const _isGamepadActive = Boolean(inp && inp.activeDevice === 'gamepad' && inp.connected);
            const _hasMouseWorldPos = Boolean(
                !_isGamepadActive && (
                    (inp && Number.isFinite(inp.mouseWorldX) && Number.isFinite(inp.mouseWorldY))
                    || (typeof mouse !== 'undefined' && mouse && Number.isFinite(mouse.x) && Number.isFinite(mouse.y)
                        && typeof camera !== 'undefined' && camera && Number.isFinite(camera.x) && Number.isFinite(camera.y))
                )
            );
            const _hasMouseAimHist = Boolean(inp && inp.mouseX !== null);
            const _mouseAimSteerOk = _hasMouseAimHist
                ? Boolean(inp.activeDevice === 'kbm' && typeof InputManager !== 'undefined' && InputManager && typeof InputManager.isMouseAimActive === 'function' && InputManager.isMouseAimActive())
                : Boolean(inp && !_isGamepadActive);
            // Asymmetric free arc before body rotates:
            // Left flipper: 90 deg left (-PI/2), 40 deg right (+40 deg); Right flipper: 40 deg left (-40 deg), 90 deg right (+PI/2)
            const _crossBodyArc = (40 * Math.PI) / 180;
            const _minFreeArc = (_leftWepHeldDown || (!_leftWepHeldDown && !_rightWepHeldDown)) ? (-Math.PI * 0.5) : (-_crossBodyArc);
            const _maxFreeArc = (_rightWepHeldDown || (!_leftWepHeldDown && !_rightWepHeldDown)) ? (Math.PI * 0.5) : (_crossBodyArc);
            if (_actionBtnHeld && advIntent.hasAim) {
                // Pressing LMB / RMB / LT / RT: keep body still inside the flipper's asymmetric free arc (and raised 50% stick deadzone)
                let _allowStickTurn = true;
                if (_weaponArmHeldDown) {
                    const _baseAimDz = (typeof InputManager !== 'undefined' && InputManager && typeof InputManager.getDeadzones === 'function')
                        ? (InputManager.getDeadzones().aim || 0.18)
                        : ((typeof gamepadAimDeadzone === 'number') ? gamepadAimDeadzone : 0.18);
                    const _raisedAimDz = Math.min(0.95, _baseAimDz * 1.50);
                    const _normAimMag = Math.max(0, Math.min(1, inp ? (inp.aimMag || 0) : 0));
                    const _rawAimMag = _baseAimDz + _normAimMag * (1.0 - _baseAimDz);
                    const _stickRelAng = normalizeAngle(advIntent.aimAngle - this.angle);
                    _allowStickTurn = (_rawAimMag >= _raisedAimDz && (_stickRelAng < _minFreeArc || _stickRelAng > _maxFreeArc));
                }
                if (_allowStickTurn) {
                    this.targetAngle = advIntent.aimAngle;
                } else {
                    // Only the flipper moves around while activating a weapon arm below the turning threshold
                    this.targetAngle = _weaponArmHeldDown ? this.angle : (advIntent.hasMove ? advIntent.moveAngle : this.angle);
                }
            } else if (_actionBtnHeld && _hasMouseWorldPos) {
                const wx = (inp && Number.isFinite(inp.mouseWorldX)) ? inp.mouseWorldX : (mouse.x + camera.x);
                const wy = (inp && Number.isFinite(inp.mouseWorldY)) ? inp.mouseWorldY : (mouse.y + camera.y);
                const _mouseAimAng = angleBetween(this.x, this.y, wx, wy);
                // Allow the flipper to sweep 90 deg outward / 40 deg across before the body rotates
                let _allowMouseTurn = true;
                if (_weaponArmHeldDown) {
                    const _mouseDist = Math.sqrt((wx - this.x) * (wx - this.x) + (wy - this.y) * (wy - this.y));
                    const _minMouseDist = Math.max(24, (this.baseWidth || 28) * 1.50);
                    const _mouseRelAng = normalizeAngle(_mouseAimAng - this.angle);
                    _allowMouseTurn = (_mouseDist >= _minMouseDist && (_mouseRelAng < _minFreeArc || _mouseRelAng > _maxFreeArc));
                }
                if (_allowMouseTurn) {
                    this.targetAngle = _mouseAimAng;
                } else {
                    // Only the flipper moves around while activating a weapon arm below the turning threshold
                    this.targetAngle = _weaponArmHeldDown ? this.angle : (advIntent.hasMove ? advIntent.moveAngle : this.angle);
                }
            } else if (_isHoldingWeaponSteer) {
                // Passively holding weapons (no trigger/button held): still follow controller right stick when deflected,
                // while ignoring passive mouse cursor so KB/M keeps normal WASD steering.
                this.targetAngle = (_isGamepadActive && advIntent.hasAim)
                    ? advIntent.aimAngle
                    : (advIntent.hasMove ? advIntent.moveAngle : this.angle);
            } else if (advIntent.hasAim) {
                this.targetAngle = advIntent.aimAngle;
            } else if (_mouseAimSteerOk && (Boolean(this.heldDodgeball || this.heldItem) || !inp || inp.cursorAlpha === undefined || inp.cursorAlpha > 0.0) && typeof mouse !== 'undefined' && typeof camera !== 'undefined') {
                this.targetAngle = angleBetween(this.x, this.y, mouse.x + camera.x, mouse.y + camera.y);
            } else if (advIntent.hasMove) {
                // Smoothly realign head and body to Left Stick when Right Stick is released
                this.targetAngle = advIntent.moveAngle;
            } else {
                // Both sticks neutral: hold current heading while drifting to a stop
                this.targetAngle = this.angle;
            }
        } else {
            this._advMoveActive = false;
            this._advMoveMag = 1.0;
            this._advAlignDot = 1.0;
            this._advSwimAlignMulti = 1.0;
            this._advDashAlignMulti = 1.0;
            this._advIsPivoting = false;
            this._advIsStrafing = false;
            this._advIsBacktracking = false;
            this._advIsClassicSteer = false;
            this._hasAdvDashVector = false;

            const worldMouseX = mouse.x + camera.x;
            const worldMouseY = mouse.y + camera.y;
            this.targetAngle = angleBetween(this.x, this.y, worldMouseX, worldMouseY);
        }

        const isAdvGamepad = Boolean(isAdvPlayer && inp && inp.activeDevice === 'gamepad' && inp.connected);
        const effectiveDashPressed = isAdvPlayer ? Boolean(isInputDashing || advIntent.dashPressed) : Boolean(isInputDashing); // LT / Space / LMB = Boost / Dash
        const effectiveUsePressed = isAdvPlayer ? Boolean(advIntent.primaryPressed) : false; // RT = Use / Shoot
        const effectiveRetractPressed = isAdvPlayer ? Boolean(isInputRetracting || advIntent.secondaryPressed) : Boolean(isInputRetracting);

        // Universal side-locked grabbable item pickup:
        // Left flipper <-> LMB (KB/M) or LT (Gamepad)
        // Right flipper <-> RMB (KB/M) or RT (Gamepad)
        // LT, RT, LMB, and RMB have ZERO dash functionality.
        const rtGrabHeldNow = inp ? Boolean(inp.rtPressed) : false;
        const ltGrabHeldNow = inp ? Boolean(inp.ltPressed) : false;
        const lmbGrabHeldNow = inp ? Boolean(inp.lmbPressed) : false;
        const rmbGrabHeldNow = inp ? Boolean(inp.rmbPressed) : false;
        const rtGrabTapNow = inp ? Boolean(inp.rtJustPressed) : false;
        const ltGrabTapNow = inp ? Boolean(inp.ltJustPressed) : false;
        const lmbGrabTapNow = inp ? Boolean(inp.lmbJustPressed) : false;
        const rmbGrabTapNow = inp ? Boolean(inp.rmbJustPressed) : false;
        const justPressedRtGrab = Boolean((rtGrabHeldNow && !this._prevRtGrabDown) || rtGrabTapNow);
        const justPressedLtGrab = Boolean((ltGrabHeldNow && !this._prevLtGrabDown) || ltGrabTapNow);
        let justPressedLmbGrab = Boolean((lmbGrabHeldNow && !this._prevLmbGrabDown) || lmbGrabTapNow);
        const justPressedRmbGrab = Boolean((rmbGrabHeldNow && !this._prevRmbGrabDown) || rmbGrabTapNow);
        if (this._suppressLmbGrabThisClick) {
            justPressedLmbGrab = false;
            if (!lmbGrabHeldNow) this._suppressLmbGrabThisClick = false;
        }
        this._prevRtGrabDown = rtGrabHeldNow;
        this._prevLtGrabDown = ltGrabHeldNow;
        this._prevLmbGrabDown = lmbGrabHeldNow;
        this._prevRmbGrabDown = rmbGrabHeldNow;
        const padTriggerHeldNow = Boolean(rtGrabHeldNow || ltGrabHeldNow);
        const kbmBtnHeldNow = Boolean(lmbGrabHeldNow || rmbGrabHeldNow);
        const grabBtnHeldNow = inp
            ? Boolean(isAdvGamepad ? padTriggerHeldNow : (kbmBtnHeldNow || padTriggerHeldNow))
            : false;
        this._prevItemGrabDown = Boolean(padTriggerHeldNow || kbmBtnHeldNow);
        const menuOpenNow = (typeof isSettingsOpen === 'function' && isSettingsOpen());
        const placementActiveNow = (typeof isPlacementMode !== 'undefined' && isPlacementMode);
        // Milestone 4: Drop Left (Q / L3) & Drop Right (E / R3) flipper items independently
        if (this.isPlayer && !this.isDead && !menuOpenNow && !(typeof isGameOver !== 'undefined' && isGameOver) && inp) {
            if (inp.dropLeftJustPressed && this.leftFlipperItem && typeof this.dropFlipperItem === 'function') {
                this.dropFlipperItem('left');
            }
            if (inp.dropRightJustPressed && this.rightFlipperItem && typeof this.dropFlipperItem === 'function') {
                this.dropFlipperItem('right');
            }
        }

        let grabbedItemThisTick = false;
        let grabbedSource = null;
        const canGrabMore = (typeof this.areBothFlippersOccupied === 'function')
            ? !this.areBothFlippersOccupied()
            : (!this.leftFlipperItem || !this.rightFlipperItem);
        if (this.isPlayer && !this.heldDodgeball && canGrabMore && !this.isDead && !menuOpenNow
            && (typeof this.hasUsableFlipper !== 'function' || this.hasUsableFlipper())
            && typeof tryPlayerGrabActiveItem === 'function') {
            const makePadGrabInp = () => {
                if (inp && inp.activeDevice !== 'gamepad') {
                    _grabOverrideScratch.activeDevice = 'gamepad';
                    _grabOverrideScratch.aimX = inp.aimX || 0;
                    _grabOverrideScratch.aimY = inp.aimY || 0;
                    _grabOverrideScratch.aimMag = inp.aimMag || 0;
                    _grabOverrideScratch.mouseX = null;
                    _grabOverrideScratch.mouseY = null;
                    _grabOverrideScratch.mouseWorldX = null;
                    _grabOverrideScratch.mouseWorldY = null;
                    return _grabOverrideScratch;
                }
                return inp;
            };
            const makeKbmGrabInp = () => {
                if (inp && inp.activeDevice === 'gamepad') {
                    _grabOverrideScratch.activeDevice = 'kbm';
                    _grabOverrideScratch.mouseX = Number.isFinite(inp.mouseX) ? inp.mouseX : ((typeof mouse !== 'undefined' && mouse && Number.isFinite(mouse.x)) ? mouse.x : null);
                    _grabOverrideScratch.mouseY = Number.isFinite(inp.mouseY) ? inp.mouseY : ((typeof mouse !== 'undefined' && mouse && Number.isFinite(mouse.y)) ? mouse.y : null);
                    _grabOverrideScratch.mouseWorldX = Number.isFinite(inp.mouseWorldX) ? inp.mouseWorldX : null;
                    _grabOverrideScratch.mouseWorldY = Number.isFinite(inp.mouseWorldY) ? inp.mouseWorldY : null;
                    return _grabOverrideScratch;
                }
                return inp;
            };

            // Gamepad LT -> ONLY left flipper item; RT -> ONLY right flipper item
            if (!grabbedItemThisTick && justPressedLtGrab) {
                grabbedItemThisTick = Boolean(tryPlayerGrabActiveItem(this, makePadGrabInp(), 'left'));
                if (grabbedItemThisTick) grabbedSource = 'lt';
            }
            if (!grabbedItemThisTick && justPressedRtGrab) {
                grabbedItemThisTick = Boolean(tryPlayerGrabActiveItem(this, makePadGrabInp(), 'right'));
                if (grabbedItemThisTick) grabbedSource = 'rt';
            }
            // KB/M LMB -> ONLY left flipper item; RMB -> ONLY right flipper item
            if (!grabbedItemThisTick && justPressedLmbGrab && !placementActiveNow) {
                grabbedItemThisTick = Boolean(tryPlayerGrabActiveItem(this, makeKbmGrabInp(), 'left'));
                if (grabbedItemThisTick) grabbedSource = 'lmb';
            }
            if (!grabbedItemThisTick && justPressedRmbGrab && !placementActiveNow) {
                grabbedItemThisTick = Boolean(tryPlayerGrabActiveItem(this, makeKbmGrabInp(), 'right'));
                if (grabbedItemThisTick) grabbedSource = 'rmb';
            }

            if (grabbedItemThisTick && grabbedSource) {
                this._heldItemInputSource = grabbedSource;
                this._dbThrowDashLock = true;
                this._prevRtDown = (grabbedSource === 'lt') ? ltGrabHeldNow
                    : (grabbedSource === 'rt') ? rtGrabHeldNow
                    : (grabbedSource === 'rmb') ? rmbGrabHeldNow
                    : lmbGrabHeldNow;
                if (typeof isInputDashing !== 'undefined') isInputDashing = false;
            }
        }
        if (!this.heldItem && !grabbedItemThisTick) {
            this._heldItemInputSource = null;
        }

        // Ruby Wand activation (Left: LMB/LT, Right: RMB/RT) — sharp cursor snap + 250ms wind-up!
        if (this.isPlayer && !this.isDead && !menuOpenNow && !placementActiveNow) {
            const leftWand = (this.leftFlipperItem && this.leftFlipperItem.isRubyWand && !this.leftFlipperItem.isDead && !this.leftFlipperItem.isBroken && !this.leftFlipperItem.gemBroken) ? this.leftFlipperItem : null;
            const rightWand = (this.rightFlipperItem && this.rightFlipperItem.isRubyWand && !this.rightFlipperItem.isDead && !this.rightFlipperItem.isBroken && !this.rightFlipperItem.gemBroken) ? this.rightFlipperItem : null;
            const grabbedLeftW = Boolean(grabbedItemThisTick && (grabbedSource === 'lmb' || grabbedSource === 'lt'));
            const grabbedRightW = Boolean(grabbedItemThisTick && (grabbedSource === 'rmb' || grabbedSource === 'rt'));
            if (leftWand && !grabbedLeftW && (justPressedLmbGrab || justPressedLtGrab)) {
                leftWand.triggerShot(this);
            }
            if (rightWand && !grabbedRightW && (justPressedRmbGrab || justPressedRtGrab)) {
                rightWand.triggerShot(this);
            }
        }

        // Symmetric per-flipper activation (Left: LMB / LT, Right: RMB / RT) — supports dual-wielding independently!
        const _isMeleeWep = (it) => Boolean(it && !it.isDead && !it.isBroken && (it.isWeapon || it.category === 'weapon')
            && !it.isTrident && it.category !== 'trident' && !it.isRubyWand);
        const _leftMeleeWep = _isMeleeWep(this.leftFlipperItem);
        const _rightMeleeWep = _isMeleeWep(this.rightFlipperItem);
        const equippedWeaponSlot = (typeof this.getEquippedWeaponSlot === 'function') ? this.getEquippedWeaponSlot() : null;
        const equippedShieldSlot = (typeof this.getEquippedShieldSlot === 'function') ? this.getEquippedShieldSlot() : null;
        const equippedWeaponItem = (equippedWeaponSlot && typeof this.getFlipperItem === 'function') ? this.getFlipperItem(equippedWeaponSlot) : null;
        const equippedWeaponIsThrowable = Boolean(equippedWeaponItem && (equippedWeaponItem.isTrident || equippedWeaponItem.category === 'trident'));
        if (this.isPlayer && !this.isDead && !menuOpenNow && (_leftMeleeWep || _rightMeleeWep || (equippedWeaponSlot && !equippedWeaponIsThrowable) || equippedShieldSlot)) {
            const leftHeld = Boolean(lmbGrabHeldNow || ltGrabHeldNow);
            const rightHeld = Boolean(rmbGrabHeldNow || rtGrabHeldNow);
            const leftJust = Boolean(justPressedLmbGrab || justPressedLtGrab);
            const rightJust = Boolean(justPressedRmbGrab || justPressedRtGrab);
            const grabbedLeft = Boolean(grabbedItemThisTick && (grabbedSource === 'lmb' || grabbedSource === 'lt'));
            const grabbedRight = Boolean(grabbedItemThisTick && (grabbedSource === 'rmb' || grabbedSource === 'rt'));
            const wantsLeftWep = Boolean(_leftMeleeWep && leftHeld && !grabbedLeft);
            const wantsRightWep = Boolean(_rightMeleeWep && rightHeld && !grabbedRight);
            const wantsWeapon = Boolean(wantsLeftWep || wantsRightWep);
            const shdHeld = (equippedShieldSlot === 'left') ? leftHeld : (equippedShieldSlot === 'right' ? rightHeld : false);
            const shdJustRaw = (equippedShieldSlot === 'left') ? leftJust : (equippedShieldSlot === 'right' ? rightJust : false);
            const wantsShield = Boolean(equippedShieldSlot && shdHeld && !(equippedShieldSlot === 'left' ? grabbedLeft : grabbedRight));
            const weaponJust = Boolean((wantsLeftWep && leftJust) || (wantsRightWep && rightJust) || (wantsWeapon && !this._prevWeaponHeldDown));
            const shieldJust = Boolean(shdJustRaw || (wantsShield && !this._prevShieldHeldDown));
            this._prevWeaponHeldDown = wantsWeapon;
            this._prevShieldHeldDown = wantsShield;

            const canUseWepStamina = (typeof this.canUseStaminaAbility === 'function') ? this.canUseStaminaAbility() : true;
            const effectiveWantsWeapon = Boolean(wantsWeapon && (canUseWepStamina || (this.isPlayer && cheatInfiniteDashes)));
            const effectiveWantsShield = Boolean(wantsShield && (canUseWepStamina || (this.isPlayer && cheatInfiniteDashes)));

            if (effectiveWantsWeapon && effectiveWantsShield) {
                if (this.activeEquipmentAction === 'shield') this.setActiveEquipmentAction('shield');
                else if (this.activeEquipmentAction === 'weapon') this.setActiveEquipmentAction('weapon');
                else if (shieldJust && !weaponJust) this.setActiveEquipmentAction('shield');
                else this.setActiveEquipmentAction('weapon');
            } else if (effectiveWantsWeapon) {
                this.setActiveEquipmentAction('weapon');
            } else if (effectiveWantsShield) {
                this.setActiveEquipmentAction('shield');
            } else {
                this.setActiveEquipmentAction(null);
            }

            this.isLeftWeaponActive = Boolean(this.isWeaponActive && wantsLeftWep);
            this.isRightWeaponActive = Boolean(this.isWeaponActive && wantsRightWep);

            // Milestone 5: Continuous stamina drain while engaging melee weapon (sum across active flippers)
            if (this.isWeaponActive && !(this.isPlayer && cheatInfiniteDashes) && typeof this.consumeStamina === 'function') {
                let perSec = 0;
                if (this.isLeftWeaponActive && this.leftFlipperItem) perSec += (Number(this.leftFlipperItem.staminaCostPerSec) || 0);
                if (this.isRightWeaponActive && this.rightFlipperItem && this.rightFlipperItem !== this.leftFlipperItem) perSec += (Number(this.rightFlipperItem.staminaCostPerSec) || 0);
                if (perSec <= 0) perSec = (typeof this.getWeaponStaminaCost === 'function') ? this.getWeaponStaminaCost('perSec') : 0;
                if (perSec > 0) {
                    this.consumeStamina(perSec * dt);
                    if (this.isStaminaExhausted) {
                        this.isLeftWeaponActive = false;
                        this.isRightWeaponActive = false;
                        this.setActiveEquipmentAction(null);
                    }
                }
            }

            // Milestone 6: Slow continuous stamina drain while holding shield raised (lowering allows passive recovery)
            if (this.isShieldRaised && !this.isShieldBashing && !(this.isPlayer && cheatInfiniteDashes) && typeof this.consumeStamina === 'function') {
                const shdDrainPerSec = (typeof this.getShieldStaminaDrainPerSec === 'function') ? this.getShieldStaminaDrainPerSec() : 6.0;
                if (shdDrainPerSec > 0) {
                    this.consumeStamina(shdDrainPerSec * dt);
                    if (this.isStaminaExhausted) {
                        this.setActiveEquipmentAction(null);
                    }
                }
            }
        } else if (!this.isPlayer && !this.isDead && !this.isNoAI && !this.isAiDazeLocked && (_leftMeleeWep || _rightMeleeWep || (equippedWeaponSlot && !equippedWeaponIsThrowable) || equippedShieldSlot)) {
            // Preserve AI-driven active weapon/shield state and apply the same stamina exhaustion lockout & drain gates as players
            if ((typeof this.canUseStaminaAbility === 'function' ? !this.canUseStaminaAbility() : this.isStaminaExhausted)) {
                this.isLeftWeaponActive = false;
                this.isRightWeaponActive = false;
                if (typeof this.setActiveEquipmentAction === 'function') this.setActiveEquipmentAction(null);
            } else {
                if (this.isWeaponActive && !this.isShieldRaised && typeof this.consumeStamina === 'function') {
                    let perSec = 0;
                    const lActive = Boolean(this.isLeftWeaponActive !== undefined ? this.isLeftWeaponActive : (equippedWeaponSlot === 'left'));
                    const rActive = Boolean(this.isRightWeaponActive !== undefined ? this.isRightWeaponActive : (equippedWeaponSlot === 'right'));
                    if (lActive && this.leftFlipperItem && _isMeleeWep(this.leftFlipperItem)) perSec += (Number(this.leftFlipperItem.staminaCostPerSec) || 0);
                    if (rActive && this.rightFlipperItem && this.rightFlipperItem !== this.leftFlipperItem && _isMeleeWep(this.rightFlipperItem)) perSec += (Number(this.rightFlipperItem.staminaCostPerSec) || 0);
                    if (perSec <= 0) perSec = (typeof this.getWeaponStaminaCost === 'function') ? this.getWeaponStaminaCost('perSec') : 0;
                    if (perSec > 0) {
                        this.consumeStamina(perSec * dt);
                        if (this.isStaminaExhausted) {
                            this.isLeftWeaponActive = false;
                            this.isRightWeaponActive = false;
                            this.setActiveEquipmentAction(null);
                        }
                    }
                }
                if (this.isShieldRaised && !this.isShieldBashing && typeof this.consumeStamina === 'function') {
                    const shdDrainPerSec = (typeof this.getShieldStaminaDrainPerSec === 'function') ? this.getShieldStaminaDrainPerSec() : 6.0;
                    if (shdDrainPerSec > 0) {
                        this.consumeStamina(shdDrainPerSec * dt);
                        if (this.isStaminaExhausted) {
                            this.setActiveEquipmentAction(null);
                        }
                    }
                }
            }
        } else if (typeof this.setActiveEquipmentAction === 'function') {
            this._prevWeaponHeldDown = false;
            this._prevShieldHeldDown = false;
            this.isLeftWeaponActive = false;
            this.isRightWeaponActive = false;
            this.setActiveEquipmentAction(null);
        }

        // Dash or Shield Bash on Space / RB when shield is raised (requires high stamina)
        const rawDashKeyNow = inp ? Boolean(inp.rbPressed || inp.dashPressed) : effectiveDashPressed;
        const rawDashJustNow = inp ? Boolean(inp.rbJustPressed || inp.dashJustPressed) : false;
        const _activeShieldForBash = this.heldShield;
        const _canShieldBashNow = Boolean(
            _activeShieldForBash && typeof _activeShieldForBash.canStartBash === 'function'
                ? _activeShieldForBash.canStartBash(this)
                : ((this.stamina || 0) >= 45 || (this.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes))
        );
        const triggerShieldBashNow = Boolean(this.isPlayer && !this.isDead && !menuOpenNow && this.isShieldRaised && rawDashJustNow && _canShieldBashNow);
        if (triggerShieldBashNow) {
            if (_activeShieldForBash && typeof _activeShieldForBash.startBash === 'function') {
                _activeShieldForBash.startBash(this);
                this.shieldBashTimer = _activeShieldForBash.bashTimer || 0.28;
            } else {
                this.shieldBashTimer = 0.28;
                if (typeof this.consumeStamina === 'function') this.consumeStamina(22);
            }
            this.isShieldBashing = true;
            this.rmbDashBufferTimer = 0;
            this.dash(true);
        }
        const _activeHeldIsThrowable = Boolean(this.heldItem && (this.heldItem.isTrident
            || this.heldItem.category === 'trident'
            || (!this.heldItem.isWeapon && !this.heldItem.isShield && !this.heldItem.isRubyWand
                && this.heldItem.category !== 'weapon' && this.heldItem.category !== 'shield' && this.heldItem.category !== 'wand')));

        if (grabbedItemThisTick) {
            // Consume grab click cleanly without firing harpoon, boosting, or dashing
            this._prevLmbDown = lmbGrabHeldNow;
        } else if (this.isHarpoonWhale && isAdvGamepad) {
            // Advanced Gamepad Harpoon Controls: RT = Shoot / Retract Harpoon, LT = Boost Thrusters (no mode toggle needed)
            const rtPressed = effectiveUsePressed;
            const harpStaminaOk = (typeof this.canUseStaminaAbility === 'function') ? this.canUseStaminaAbility() : true;
            if (rtPressed && !this._prevRtDown && !this.isDead && (this.isPlayer || !this.isAiDazeLocked)) {
                if (this.harpoon) {
                    if (this.harpoon.isDocked) {
                        if (harpStaminaOk) this.harpoon.fire();
                    } else if (typeof this.harpoon.canRetract === 'function' ? this.harpoon.canRetract() : true) {
                        this.harpoon.retract();
                    }
                }
            }
            this._prevRtDown = rtPressed;
            this._prevRmbDown = effectiveRetractPressed;
            this._prevLmbDown = effectiveDashPressed;

            const wantsBoost = Boolean(effectiveDashPressed && this.rmbDashBufferTimer <= 0);
            if (wantsBoost && harpStaminaOk && !this.isDead && (this.isPlayer || !this.isAiDazeLocked) && (!this.boostLockoutTimer || this.boostLockoutTimer <= 0) && ((this.isPlayer && cheatInfiniteDashes) || this.fuel > 0)) {
                this.isBoosting = true;
                this.isDashing = true;
                this.isRetroBoosting = false;
                this.isRoboProtecting = false;

                const healingPenalty = this.getDynamicHealingMultiplier();
                const thrust = (typeof roboBoostThrust !== 'undefined' ? roboBoostThrust : 1008) * this.speedMulti * globalBaseSpeed * healingPenalty;
                this.vx += Math.cos(this.angle) * thrust * dt;
                this.vy += Math.sin(this.angle) * thrust * dt;

                const maxSpd = (typeof roboMaxBoostSpeed !== 'undefined' ? roboMaxBoostSpeed : 820);
                const curSpd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                if (curSpd > maxSpd) {
                    const s = maxSpd / curSpd;
                    this.vx *= s;
                    this.vy *= s;
                }

                if (!(this.isPlayer && cheatInfiniteDashes)) {
                    this.fuel = Math.max(0, this.fuel - this.boostDrainRate * dt);
                    this.chargeMeter = (this.fuel / this.maxFuel) * this.maxCharges;
                    this._staminaDrainedThisTick = true;
                    this.stamina = (this.fuel / this.maxFuel) * (this.staminaMax || 200);
                    if (this.fuel <= 0) {
                        this.fuel = 0;
                        this.stamina = 0;
                        this.isStaminaExhausted = true;
                        this.boostLockoutTimer = 2.0;
                        this.isBoosting = false;
                        this.isDashing = false;
                    }
                }

                if (typeof sfx !== 'undefined' && sfx && typeof sfx.playRoboBoost === 'function') {
                    sfx.playRoboBoost();
                }
            } else {
                this.isBoosting = false;
                this.isDashing = false;
                this.isRoboProtecting = false;
                if (this.fuel < this.maxFuel) {
                    const dynamicHealingMulti = this.getDynamicHealingMultiplier();
                    const factionRegenMulti = this.getFactionRegenMultiplier();
                    const dazedRegenMulti = this.getDazedDashRegenMultiplier();
                    const regen = this.boostRechargeRate * dynamicHealingMulti * factionRegenMulti * dazedRegenMulti;
                    this.fuel = Math.min(this.maxFuel, this.fuel + dt * regen);
                    this.chargeMeter = (this.fuel / this.maxFuel) * this.maxCharges;
                    this.stamina = (this.fuel / this.maxFuel) * (this.staminaMax || 200);
                    if (typeof this.syncStaminaExhaustion === 'function') this.syncStaminaExhaustion();
                }
            }
        } else if (this.isHarpoonWhale) {
            // Harpoon Whale Controls:
            // RMB: switches between 'BOOST' and 'SHOOT' mode
            const rmbPressed = effectiveRetractPressed;
            if (rmbPressed && !this._prevRmbDown && !this.isDead) {
                this.harpoonMode = (this.harpoonMode === 'SHOOT' ? 'BOOST' : 'SHOOT');
                if (typeof sfx !== 'undefined' && sfx && typeof sfx.playTuskLock === 'function') {
                    sfx.playTuskLock();
                }
            }
            this._prevRmbDown = rmbPressed;

            if (this.harpoonMode === 'SHOOT') {
                // Shoot Mode:
                // LMB click / primary: fires harpoon if docked; retracts harpoon if away!
                this.isBoosting = false;
                this.isDashing = false;
                this.isRoboProtecting = false;

                const lmbPressed = effectiveDashPressed;
                const harpFireOk = (typeof this.canUseStaminaAbility === 'function') ? this.canUseStaminaAbility() : true;
                if (lmbPressed && !this._prevLmbDown && !this.isDead && (this.isPlayer || !this.isAiDazeLocked)) {
                    if (this.harpoon) {
                        if (this.harpoon.isDocked) {
                            if (harpFireOk) this.harpoon.fire();
                        } else if (typeof this.harpoon.canRetract === 'function' ? this.harpoon.canRetract() : true) {
                            this.harpoon.retract();
                        }
                    }
                }
                this._prevLmbDown = lmbPressed;

                // Fuel passively recharges while in shoot mode
                if (this.fuel < this.maxFuel) {
                    const dynamicHealingMulti = this.getDynamicHealingMultiplier();
                    const factionRegenMulti = this.getFactionRegenMultiplier();
                    const dazedRegenMulti = this.getDazedDashRegenMultiplier();
                    const regen = this.boostRechargeRate * dynamicHealingMulti * factionRegenMulti * dazedRegenMulti;
                    this.fuel = Math.min(this.maxFuel, this.fuel + dt * regen);
                    this.chargeMeter = (this.fuel / this.maxFuel) * this.maxCharges;
                    this.stamina = (this.fuel / this.maxFuel) * (this.staminaMax || 200);
                    if (typeof this.syncStaminaExhaustion === 'function') this.syncStaminaExhaustion();
                }
            } else {
                // Boost Mode:
                // LMB / Dash triggers Robo boost thrusters! Harpoon stays docked as active tusk.
                this._prevLmbDown = effectiveDashPressed;
                const wantsBoost = Boolean(effectiveDashPressed && this.rmbDashBufferTimer <= 0);
                const harpStaminaOk = (typeof this.canUseStaminaAbility === 'function') ? this.canUseStaminaAbility() : true;

                // If harpoon was away when switching to boost mode, clicking LMB also retracts it (if ready)
                if (effectiveDashPressed && this.harpoon && !this.harpoon.isDocked && (typeof this.harpoon.canRetract === 'function' ? this.harpoon.canRetract() : true)) {
                    this.harpoon.retract();
                }

                if (wantsBoost && harpStaminaOk && !this.isDead && (this.isPlayer || !this.isAiDazeLocked) && (!this.boostLockoutTimer || this.boostLockoutTimer <= 0) && ((this.isPlayer && cheatInfiniteDashes) || this.fuel > 0)) {
                    this.isBoosting = true;
                    this.isDashing = true;
                    this.isRetroBoosting = false;
                    this.isRoboProtecting = false;

                    const healingPenalty = this.getDynamicHealingMultiplier();
                    const thrust = (typeof roboBoostThrust !== 'undefined' ? roboBoostThrust : 1008) * this.speedMulti * globalBaseSpeed * healingPenalty;
                    this.vx += Math.cos(this.angle) * thrust * dt;
                    this.vy += Math.sin(this.angle) * thrust * dt;

                    const maxSpd = (typeof roboMaxBoostSpeed !== 'undefined' ? roboMaxBoostSpeed : 820);
                    const curSpd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                    if (curSpd > maxSpd) {
                        const s = maxSpd / curSpd;
                        this.vx *= s;
                        this.vy *= s;
                    }

                    if (!(this.isPlayer && cheatInfiniteDashes)) {
                        this.fuel = Math.max(0, this.fuel - this.boostDrainRate * dt);
                        this.chargeMeter = (this.fuel / this.maxFuel) * this.maxCharges;
                        this._staminaDrainedThisTick = true;
                        this.stamina = (this.fuel / this.maxFuel) * (this.staminaMax || 200);
                        if (this.fuel <= 0) {
                            this.fuel = 0;
                            this.stamina = 0;
                            this.isStaminaExhausted = true;
                            this.boostLockoutTimer = 2.0;
                            this.isBoosting = false;
                            this.isDashing = false;
                        }
                    }

                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playRoboBoost === 'function') {
                        sfx.playRoboBoost();
                    }
                } else {
                    this.isBoosting = false;
                    this.isDashing = false;
                    this.isRoboProtecting = false;
                    if (this.fuel < this.maxFuel) {
                        const dynamicHealingMulti = this.getDynamicHealingMultiplier();
                        const factionRegenMulti = this.getFactionRegenMultiplier();
                        const dazedRegenMulti = this.getDazedDashRegenMultiplier();
                        const regen = this.boostRechargeRate * dynamicHealingMulti * factionRegenMulti * dazedRegenMulti;
                        this.fuel = Math.min(this.maxFuel, this.fuel + dt * regen);
                        this.chargeMeter = (this.fuel / this.maxFuel) * this.maxCharges;
                        this.stamina = (this.fuel / this.maxFuel) * (this.staminaMax || 200);
                        if (typeof this.syncStaminaExhaustion === 'function') this.syncStaminaExhaustion();
                    }
                }
            }
        } else if (this.isRobo) {
            const wantsBoost = Boolean(effectiveDashPressed && this.rmbDashBufferTimer <= 0);
            const wantsRetro = Boolean(effectiveRetractPressed && this.lmbDashBufferTimer <= 0);
            const staminaOk = (typeof this.canUseStaminaAbility === 'function') ? this.canUseStaminaAbility() : true;

            if (wantsBoost && staminaOk && !this.isDead && (this.isPlayer || !this.isAiDazeLocked) && (!this.boostLockoutTimer || this.boostLockoutTimer <= 0) && ((this.isPlayer && cheatInfiniteDashes) || this.fuel > 0)) {
                this.isBoosting = true;
                this.isDashing = true;
                this.isRetroBoosting = false;
                this.isRetracting = false;

                const healingPenalty = this.getDynamicHealingMultiplier();
                const thrust = (typeof roboBoostThrust !== 'undefined' ? roboBoostThrust : 1008) * this.speedMulti * globalBaseSpeed * healingPenalty;
                this.vx += Math.cos(this.angle) * thrust * dt;
                this.vy += Math.sin(this.angle) * thrust * dt;

                const maxSpd = (typeof roboMaxBoostSpeed !== 'undefined' ? roboMaxBoostSpeed : 820);
                const curSpd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                if (curSpd > maxSpd) {
                    const s = maxSpd / curSpd;
                    this.vx *= s;
                    this.vy *= s;
                }

                if (!(this.isPlayer && cheatInfiniteDashes)) {
                    this.fuel = Math.max(0, this.fuel - this.boostDrainRate * dt);
                    this.chargeMeter = (this.fuel / this.maxFuel) * this.maxCharges;
                    this._staminaDrainedThisTick = true;
                    this.stamina = (this.fuel / this.maxFuel) * (this.staminaMax || 200);
                    if (this.fuel <= 0) {
                        this.fuel = 0;
                        this.stamina = 0;
                        this.isStaminaExhausted = true;
                        this.boostLockoutTimer = 2.0;
                        this.isBoosting = false;
                        this.isDashing = false;
                    }
                }

                if (typeof sfx !== 'undefined' && sfx && typeof sfx.playRoboBoost === 'function') {
                    sfx.playRoboBoost();
                }
            } else if (wantsRetro && staminaOk && !this.isDead && (this.isPlayer || !this.isAiDazeLocked) && (!this.boostLockoutTimer || this.boostLockoutTimer <= 0) && ((this.isPlayer && cheatInfiniteDashes) || this.fuel > 0)) {
                // Player Robo RMB: Stops swimming, enters protection status, and actively depletes fuel tank
                this.isRoboProtecting = true;
                this.isBoosting = false;
                this.isRetroBoosting = false;
                this.isDashing = false;
                this.isRetracting = false;
                this.protectionTimer = Math.max(this.protectionTimer || 0, (typeof rmbProtectionDuration !== 'undefined') ? rmbProtectionDuration : 0.50);
                this.vx = 0;
                this.vy = 0;
                if (this.nodes) {
                    for (let n of this.nodes) { n.vx = 0; n.vy = 0; }
                }

                if (!(this.isPlayer && cheatInfiniteDashes)) {
                    this.fuel = Math.max(0, this.fuel - this.boostDrainRate * dt);
                    this.chargeMeter = (this.fuel / this.maxFuel) * this.maxCharges;
                    this._staminaDrainedThisTick = true;
                    this.stamina = (this.fuel / this.maxFuel) * (this.staminaMax || 200);
                    if (this.fuel <= 0) {
                        this.fuel = 0;
                        this.stamina = 0;
                        this.isStaminaExhausted = true;
                        this.boostLockoutTimer = 2.0;
                        this.protectionTimer = 0;
                        this.isRoboProtecting = false;
                    }
                }
            } else {
                this.isRoboProtecting = false;
                this.isBoosting = false;
                this.isRetroBoosting = false;
                this.isDashing = false;
                this.isRetracting = false;

                if (this.fuel < this.maxFuel) {
                    const dynamicHealingMulti = this.getDynamicHealingMultiplier();
                    const factionRegenMulti = this.getFactionRegenMultiplier();
                    const dazedRegenMulti = this.getDazedDashRegenMultiplier();
                    const regen = this.boostRechargeRate * dynamicHealingMulti * factionRegenMulti * dazedRegenMulti;
                    this.fuel = Math.min(this.maxFuel, this.fuel + dt * regen);
                    this.chargeMeter = (this.fuel / this.maxFuel) * this.maxCharges;
                    this.stamina = (this.fuel / this.maxFuel) * (this.staminaMax || 200);
                    if (typeof this.syncStaminaExhaustion === 'function') this.syncStaminaExhaustion();
                }
            }
        } else {
            const hasThrowableHeld = Boolean(this.heldDodgeball || _activeHeldIsThrowable);
            const weaponEngaged = Boolean(this.isWeaponActive && equippedWeaponSlot);
            const shieldEngaged = Boolean(this.isShieldRaised && equippedShieldSlot);
            if (isAdvGamepad && hasThrowableHeld) {
                // Dodgeball / Held Throwable on Gamepad: pair KBM grab sources with their flipper trigger
                // (Left: LMB/LT, Right: RMB/RT), and allow either trigger if the opposite flipper is empty.
                const heldSrc = this._heldItemInputSource;
                const padHoldNow = (heldSrc === 'lmb' || heldSrc === 'lt')
                    ? Boolean(ltGrabHeldNow || lmbGrabHeldNow || (heldSrc === 'lmb' && !this.rightFlipperItem && rtGrabHeldNow))
                    : (heldSrc === 'rmb' || heldSrc === 'rt')
                        ? Boolean(rtGrabHeldNow || rmbGrabHeldNow || (heldSrc === 'rmb' && !this.leftFlipperItem && ltGrabHeldNow))
                        : padTriggerHeldNow;
                const lbCancelNow = Boolean(inp && (inp.lbPressed || inp.cancelChargeJustPressed));
                const activeHeld = this.heldDodgeball || this.heldItem;
                if (this._prevRtDown && !padHoldNow && !this.isDead && !wasRequireNewClickToThrow && !this.requireNewClickToThrow) {
                    if (!activeHeld.isCancelDecaying && !activeHeld.chargeDepleted && !activeHeld._suppressReleaseThrow && !this._dbWasCancelOrDepleted) {
                        if (this.heldDodgeball) this.throwHeldDodgeball();
                        else this.throwHeldItem();
                    } else {
                        activeHeld.chargeDepleted = false;
                        if (!activeHeld.isCancelDecaying) {
                            activeHeld._suppressReleaseThrow = false;
                        }
                    }
                }
                this._dbWasCancelOrDepleted = false;
                this._prevRtDown = padHoldNow;
                this._prevRtGrabDown = rtGrabHeldNow;
                this._prevLtGrabDown = ltGrabHeldNow;
                this._prevItemGrabDown = Boolean(padTriggerHeldNow || kbmBtnHeldNow);
                const padNonCancelDash = Boolean(rawDashKeyNow && !(lbCancelNow && (activeHeld.isCancelDecaying || activeHeld.spinCharge > 0 || activeHeld.isChargingHeld)));
                if (padNonCancelDash && !triggerShieldBashNow && this.rmbDashBufferTimer <= 0) {
                    this.dash(true);
                }
            } else {
                const hadHeldBallAtInput = hasThrowableHeld;
                const heldSrc = this._heldItemInputSource;
                const chargeHeldNow = (_activeHeldIsThrowable && (heldSrc === 'lmb' || heldSrc === 'lt'))
                    ? Boolean(lmbGrabHeldNow || ltGrabHeldNow)
                    : (_activeHeldIsThrowable && (heldSrc === 'rmb' || heldSrc === 'rt'))
                        ? Boolean(rmbGrabHeldNow || rtGrabHeldNow)
                        : grabBtnHeldNow;
                if (!rawDashKeyNow && !chargeHeldNow) {
                    this._dbThrowDashLock = false;
                }
                if (hasThrowableHeld && this._prevRtDown && !chargeHeldNow && !this.isDead && !wasRequireNewClickToThrow && !this.requireNewClickToThrow) {
                    const b = this.heldDodgeball || this.heldItem;
                    if (!b.isCancelDecaying && !b.chargeDepleted && !b._suppressReleaseThrow && !this._dbWasCancelOrDepleted) {
                        const threw = this.heldDodgeball ? this.throwHeldDodgeball() : this.throwHeldItem();
                        if (threw && !isAdvGamepad) {
                            this._dbThrowDashLock = true;
                        }
                    } else {
                        b.chargeDepleted = false;
                        if (!b.isCancelDecaying) {
                            b._suppressReleaseThrow = false;
                        }
                    }
                }
                this._dbWasCancelOrDepleted = false;
                this._prevRtDown = chargeHeldNow;
                // LT, RT, LMB, and RMB have zero dash functionality; only Space / RB / LB / A dash.
                // When shield is raised, Space / RB is reserved for Shield Bash (requires high stamina).
                const blockLowStamShieldDash = Boolean(shieldEngaged && rawDashJustNow && !_canShieldBashNow);
                if (rawDashKeyNow && !triggerShieldBashNow && !blockLowStamShieldDash && this.rmbDashBufferTimer <= 0 && !grabbedItemThisTick) {
                    this.dash(Boolean(hasThrowableHeld || weaponEngaged || shieldEngaged));
                }
            }
            if (effectiveRetractPressed && this.lmbDashBufferTimer <= 0 && !shieldEngaged) {
                if (isAdvPlayer && !isAdvGamepad && hasThrowableHeld) {
                    this.dash(true);
                } else if (!equippedShieldSlot) {
                    this.retract();
                }
            }
        }

        const factionTurnMulti = this.getFactionTurnSpeedMultiplier();
        let dashTurnMulti = this.getDashTurnMultiplier();
        if (this.isDashing && this._advIsClassicSteer && this._hasAdvDashVector && dashTurnMulti < 1.0) {
            const dashAngle = Math.atan2(this._dashDirY || 0, this._dashDirX !== undefined ? this._dashDirX : 1);
            if (Math.abs(normalizeAngle(dashAngle - this.angle)) > 0.15) {
                dashTurnMulti = 1.0;
            }
        }
        const dazedTurnMulti = this.getDazedTurnMultiplier();
        const dynamicSpeedMulti = this.getDynamicSpeedTurnMultiplier();
        const weaponTurnMulti = this._isActivatingNonWeaponFlipper
            ? 1.0
            : ((typeof this.getWeaponTurnMultiplier === 'function') ? this.getWeaponTurnMultiplier() : 1.0);

        const iBody = (typeof this.getBodyInertia === 'function') ? this.getBodyInertia() : (this.bodyInertia || 1827);
        this._activeSteerAngDrag = 3.2;
        this._activeIsSteering = false;
        if (dashTurnMulti <= 0) {
            this.omegaSteer = 0;
            this.omegaSwing = 0;
            this.omegaKnockback = 0;
            this.angularVelocity = 0;
            this.bodyAngVel = 0;
        } else {
            const I_REF = 1827.0;
            const baseTurn = (typeof advTurnSpeedNormal === 'number' && Number.isFinite(advTurnSpeedNormal)) ? advTurnSpeedNormal : 5.4;
            const turnSpeed = baseTurn * factionTurnMulti * dashTurnMulti * dazedTurnMulti * dynamicSpeedMulti * weaponTurnMulti;
            const speedRatio = Math.max(0.15, turnSpeed / 5.4);
            // Fin torque scales slower than rotational inertia so larger whales turn with believable weight
            const sizeTorqueScale = Math.pow(Math.max(0.25, iBody / I_REF), 0.72);
            const kP = 64.0 * I_REF * speedRatio * speedRatio * sizeTorqueScale;
            const kD = 10.6 * I_REF * speedRatio * sizeTorqueScale;
            const tauMax = 62.0 * I_REF * speedRatio * sizeTorqueScale;
            const waterDrag = 3.2;

            this.turnStiffness = kP;
            this.turnDamping = kD;
            this.turnTorqueMax = tauMax;
            this.turnWaterDrag = waterDrag;
            this._activeSteerAngDrag = waterDrag;
            this._activeIsSteering = true;

            // Scale steering torque by right-stick deflection so small nudges allow precise feathering
            const usingStickAim = Boolean(isAdvPlayer && isAdvGamepad && advIntent.hasAim && inp && (inp.aimMag || 0) > 0);
            const steerAuthority = usingStickAim ? Math.max(0.05, Math.min(1.0, inp.aimMag || 0)) : 1.0;

            const diff = normalizeAngle(this.targetAngle - this.angle);
            let wSteer = Number.isFinite(this.omegaSteer) ? this.omegaSteer : 0;

            let tauSteer = (kP * diff * steerAuthority) - (kD * wSteer);
            const effTauMax = tauMax * (usingStickAim ? Math.max(0.25, steerAuthority) : 1.0);
            if (tauSteer > effTauMax) tauSteer = effTauMax;
            else if (tauSteer < -effTauMax) tauSteer = -effTauMax;

            // Step 1: update omegaSteer independently so external knockback spin does not corrupt steering PD feel
            wSteer += (tauSteer / Math.max(600, iBody)) * dt;
            if (wSteer > 12.0) wSteer = 12.0;
            else if (wSteer < -12.0) wSteer = -12.0;
            if (Math.abs(wSteer) < 0.001 && Math.abs(diff) < 0.001) wSteer = 0;
            this.omegaSteer = wSteer;

            // Step 4: sum source-tagged buckets and integrate heading
            const wSwing = Number.isFinite(this.omegaSwing) ? this.omegaSwing : 0;
            const wKb = Number.isFinite(this.omegaKnockback) ? this.omegaKnockback : 0;
            let omega = wSteer + wSwing + wKb;
            if (omega > 12.0) omega = 12.0;
            else if (omega < -12.0) omega = -12.0;

            this.angularVelocity = omega;
            this.bodyAngVel = omega;
            this.angle = normalizeAngle(this.angle + omega * dt);
        }
        // Clear legacy separate spin accumulator now that collisions & swing pull share angularVelocity
        this._impactSpinVel = 0;
    } else {
        this._advMoveActive = false;
        this._advMoveMag = 0;
        this._advIsPivoting = false;
        this._advIsStrafing = false;
        this._advIsBacktracking = false;
        this._advIsClassicSteer = false;
        if (!this.isDashing && !this.isRetracting) {
            this._hasAdvDashVector = false;
        }
        this.updateAI(dt);

        if (!this._isEvacuatingMine && (this.isRobo || (this.archetype && (this.archetype.id === 'DEFAULT' || this.archetype.id === 'FLANKER')))) {
            this.applyIdleMineAvoidance();
        }

        this._activeSteerAngDrag = 6.0;
        this._activeIsSteering = false;
        if (!this.isNoAI && !this.isAiDazeLocked && !this.inLoveWearOffActive && this.dashWindupTimer <= 0 && this.retractWindupTimer <= 0) {
            {
                let diff = normalizeAngle(this.targetAngle - this.angle);
                if (Math.abs(diff) > 0.45 && !this.isRobo && !this.isMothership && !this.isDodgeballAI) {
                    diff += Math.sign(diff) * (0.22 + (Math.random() - 0.5) * 0.08);
                }
                const factionTurnMulti = this.getFactionTurnSpeedMultiplier();
                const dashTurnMulti = this.getDashTurnMultiplier();
                const dazedTurnMulti = this.getDazedTurnMultiplier();
                const dynamicSpeedMulti = this.getDynamicSpeedTurnMultiplier();
                const weaponTurnMulti = this._isActivatingNonWeaponFlipper
            ? 1.0
            : ((typeof this.getWeaponTurnMultiplier === 'function') ? this.getWeaponTurnMultiplier() : 1.0);
                if (dashTurnMulti <= 0) {
                    this.omegaSteer = 0;
                    this.omegaSwing = 0;
                    this.omegaKnockback = 0;
                    this.angularVelocity = 0;
                    this.bodyAngVel = 0;
                } else {
                    const isDodgeball = Boolean(this.isDodgeballAI);
                    const isConcussSweep = Boolean(this._aiConcussTarget && (this._aiConcussFollowupsLeft || 0) > 0 && this._aiConcussStyle === 'SWEEP');
                    const isSwiping = (!this.isDashing && ((this._tuskSwipeTimer || 0) > 0 || isConcussSweep));
                    const baseSteerTorque = this.isDashing ? 20.0 : (this.isMothership ? 8.5 : (this.isRobo ? 18.0 : (isDodgeball ? 32.0 : (isSwiping ? 34.0 : 14.0))));
                    const steerTorque = baseSteerTorque * factionTurnMulti * dashTurnMulti * dazedTurnMulti * dynamicSpeedMulti * weaponTurnMulti;
                    const maxDiffClamped = isDodgeball ? 2.8 : (isSwiping ? 2.2 : 1.2);
                    const angDamp = isSwiping ? 6.0 : 7.5;
                    this._activeSteerAngDrag = angDamp;
                    this._activeIsSteering = true;

                    let wSteer = (Number.isFinite(this.omegaSteer) ? this.omegaSteer : 0)
                        + Math.sign(diff) * Math.min(Math.abs(diff), maxDiffClamped) * steerTorque * dt;
                    if (wSteer > 12.0) wSteer = 12.0;
                    else if (wSteer < -12.0) wSteer = -12.0;
                    this.omegaSteer = wSteer;

                    const wSwing = Number.isFinite(this.omegaSwing) ? this.omegaSwing : 0;
                    const wKb = Number.isFinite(this.omegaKnockback) ? this.omegaKnockback : 0;
                    let omega = wSteer + wSwing + wKb;
                    if (omega > 12.0) omega = 12.0;
                    else if (omega < -12.0) omega = -12.0;
                    this.angularVelocity = omega;
                    this.bodyAngVel = omega;
                    this.angle = normalizeAngle(this.angle + omega * dt);
                }
            }
        } else {
            // Passive / no-AI / dazed whales integrate total angular velocity from source buckets
            const wSteer = Number.isFinite(this.omegaSteer) ? this.omegaSteer : 0;
            const wSwing = Number.isFinite(this.omegaSwing) ? this.omegaSwing : 0;
            const wKb = Number.isFinite(this.omegaKnockback) ? this.omegaKnockback : 0;
            let omega = wSteer + wSwing + wKb;
            if (omega > 12.0) omega = 12.0;
            else if (omega < -12.0) omega = -12.0;
            if (Math.abs(omega) > 0.005) {
                this.angle = normalizeAngle(this.angle + omega * dt);
            } else {
                omega = 0;
            }
            this.angularVelocity = omega;
            this.bodyAngVel = omega;
            this._activeSteerAngDrag = 4.6;
        }
    }

    // Sharp turn ground silt disturbance (carving wakes into lake floor)
    if (siltDisturbanceEnabled && siltTriggerSharpTurn && dt > 0.0001 && !this.isDead) {
        const angleDelta = Math.abs(normalizeAngle(this.angle - (this.lastAngle !== undefined ? this.lastAngle : this.angle)));
        const angularSpeed = angleDelta / dt;
        const curSpeed = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));

        if (angularSpeed >= (typeof siltTurnThreshold !== 'undefined' ? siltTurnThreshold : 3.6) && curSpeed > 80) {
            this.siltTurnAccum = (this.siltTurnAccum || 0) + dt;
            if (this.siltTurnAccum >= 0.08) {
                this.siltTurnAccum = 0;
                const tailNode = (this.nodes && this.nodes.length > 0) ? this.nodes[this.nodes.length - 1] : { x: this.x, y: this.y };
                const turnSign = Math.sign(normalizeAngle(this.angle - (this.lastAngle !== undefined ? this.lastAngle : this.angle)));
                const skidAngle = this.angle + Math.PI + turnSign * 0.6;
                const isDashTurn = Boolean(this.isDashing || this.isRetracting);
                spawnSiltBurst(tailNode.x, tailNode.y, Math.max(2, Math.floor(siltAmount * 0.35)), skidAngle, 0.7, 0.75, isDashTurn, this.vx, this.vy);
            }
        } else {
            this.siltTurnAccum = 0;
        }
    }
    this.lastAngle = this.angle;

    const fxD60 = (dt || 0.016) * 60;
    this._updateRoboFuelAndThrusterFX(dt, fxD60);

    if (this.zombiePostDashSlowTimer > 0) {
        this.zombiePostDashSlowTimer = Math.max(0, this.zombiePostDashSlowTimer - dt);
    }
    if (this.wasDashing && !this.isDashing && this.isZombie) {
        this.zombiePostDashSlowTimer = (typeof zombiePostDashSlowDuration !== 'undefined' ? zombiePostDashSlowDuration : 3.0);
    }
    this.wasDashing = this.isDashing;

    const factionAccelMulti = this.getFactionAccelMultiplier();
    const factionDashMulti = this.getFactionDashSpeedMultiplier();
    const isZombieSlowed = this.isZombie && !this.isDashing && this.zombiePostDashSlowTimer > 0;
    const zombieSlowMulti = isZombieSlowed ? (typeof zombiePostDashSlowMulti !== 'undefined' ? zombiePostDashSlowMulti : 0.85) : 1.0;

    const dazedSpeedMulti = this.getDazedMovementMultiplier();
    const dbChargeSpeedMulti = (typeof this.getDodgeballChargeSpeedMultiplier === 'function') ? this.getDodgeballChargeSpeedMultiplier() : 1.0;
    const weaponMobilityMulti = (typeof this.getWeaponMobilityMultiplier === 'function') ? this.getWeaponMobilityMultiplier() : 1.0;

    const cruiseMaxSpeed = advCruiseSpeed * this.speedMulti * globalBaseSpeed * dynamicHealingMulti * factionAccelMulti * zombieSlowMulti * dazedSpeedMulti * dbChargeSpeedMulti * weaponMobilityMulti;
    const curSpeed = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
    const forwardThrust = (this.isDashing ? (advDashThrust * factionDashMulti) : advSwimThrust) * this.speedMulti * globalBaseSpeed * dynamicHealingMulti * factionAccelMulti * zombieSlowMulti * dazedSpeedMulti * dbChargeSpeedMulti * weaponMobilityMulti;

    const isPlayerRoboProtecting = Boolean(this.isPlayer && this.isRobo && this.isRoboProtecting);
    const isCountdownFrozen = (typeof dodgeballCountdownTimer === 'number' && dodgeballCountdownTimer > 0 && typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL');

    // Steps 5-7: Body rotation-to-movement propulsion transfer (steering carve, weapon swing oar/recoil, knockback curved slip)
    // followed by independent decay of the three angular velocity buckets before normal swim/dash/drag.
    const _tpFwdGain = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.TURN_PROPULSION_FWD_GAIN)) ? Narwhal.TURN_PROPULSION_FWD_GAIN : 18.0;
    const _tpLatGain = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.TURN_PROPULSION_LAT_GAIN)) ? Narwhal.TURN_PROPULSION_LAT_GAIN : 10.0;
    const _tpMinOmega = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.TURN_PROPULSION_MIN_OMEGA)) ? Narwhal.TURN_PROPULSION_MIN_OMEGA : 0.65;
    const _tpMaxAdd = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.TURN_PROPULSION_MAX_SPEED_ADD)) ? Narwhal.TURN_PROPULSION_MAX_SPEED_ADD : 95.0;
    const _tpDecay = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.TURN_PROPULSION_COOLDOWN_DECAY)) ? Narwhal.TURN_PROPULSION_COOLDOWN_DECAY : 5.5;
    const _tpRefOmega = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.TURN_PROPULSION_REF_OMEGA)) ? Narwhal.TURN_PROPULSION_REF_OMEGA : 6.0;
    const _maxSwingCarve = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.MAX_SWING_CARVE_SPEED)) ? Narwhal.MAX_SWING_CARVE_SPEED : 65.0;
    const _swingMinImp = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.SWING_MIN_IMPULSE_THRESHOLD)) ? Narwhal.SWING_MIN_IMPULSE_THRESHOLD : 0.35;
    const _kbDriftGain = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.KB_CURVE_DRIFT_GAIN)) ? Narwhal.KB_CURVE_DRIFT_GAIN : 0.42;
    const _kbSuppressThresh = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.KB_STEER_SUPPRESS_THRESHOLD)) ? Narwhal.KB_STEER_SUPPRESS_THRESHOLD : 2.0;

    const isImpaled = Boolean((this.tuskImpaleState && this.tuskImpaleState.active) || (this.tuskImpaleTimer || 0) > 0);
    const isInLoveWearOffFrozen = Boolean(this.inLoveWearOffActive);
    const isStunnedForPropulsion = Boolean(this.isAiDazeLocked || isInLoveWearOffFrozen || (Number(this.dazeValue) || 0) >= 80);
    const skipRotPropulsion = Boolean(this.isDead || this.isMothership || isPlayerRoboProtecting || isCountdownFrozen || isImpaled || isInLoveWearOffFrozen || isStunnedForPropulsion);

    let _wSteerCur = Number.isFinite(this.omegaSteer) ? this.omegaSteer : 0;
    let _wSwingCur = Number.isFinite(this.omegaSwing) ? this.omegaSwing : 0;
    let _wKbCur = Number.isFinite(this.omegaKnockback) ? this.omegaKnockback : 0;

    if (!skipRotPropulsion && dt > 0) {
        const fx = Math.cos(this.angle);
        const fy = Math.sin(this.angle);
        const rx = -fy;
        const ry = fx;
        const mEff = (typeof this.getDensity === 'function') ? Math.max(0.6, this.getDensity()) : 1.0;
        const integrityScale = (typeof this.getDynamicHealingMultiplier === 'function') ? this.getDynamicHealingMultiplier() : 1.0;

        // A. Steering Turn Carving (omegaSteer)
        let turnBonus = Number.isFinite(this._turnPropulsionBonus) ? this._turnPropulsionBonus : 0;
        turnBonus *= Math.exp(-Math.max(0.5, globalFriction * 42) * dt);
        const absSteer = Math.abs(_wSteerCur);
        const wEff = absSteer > _tpMinOmega ? Math.min(_tpRefOmega, absSteer - _tpMinOmega) : 0;
        if (wEff > 0) {
            const absKb = Math.abs(_wKbCur);
            const controlRecovery = absKb <= _kbSuppressThresh
                ? 1.0
                : Math.max(0.0, 1.0 - (absKb - _kbSuppressThresh) / 4.0);
            const steerCarveAuth = 0.35 + 0.65 * controlRecovery;
            const maxTurnFwdSpeed = cruiseMaxSpeed + _tpMaxAdd;
            const vFwd = this.vx * fx + this.vy * fy;
            const fwdCapFactor = vFwd >= maxTurnFwdSpeed
                ? 0
                : (vFwd <= cruiseMaxSpeed
                    ? 1.0
                    : Math.max(0, 1.0 - (vFwd - cruiseMaxSpeed) / _tpMaxAdd));
            const turnScale = (wEff / mEff) * steerCarveAuth * integrityScale * dazedSpeedMulti * dt;
            const dvFwdRaw = _tpFwdGain * turnScale * fwdCapFactor;
            const dvFwdAllow = Math.max(0, Math.min(dvFwdRaw, _tpMaxAdd - turnBonus));
            const dvLat = (_wSteerCur >= 0 ? 1 : -1) * _tpLatGain * turnScale;
            this.vx += fx * dvFwdAllow + rx * dvLat;
            this.vy += fy * dvFwdAllow + ry * dvLat;
            turnBonus = Math.min(_tpMaxAdd, turnBonus + dvFwdAllow);

            // Blend 5%-10% of lateral velocity drop into the new forward vector during active carving
            const vLat = this.vx * rx + this.vy * ry;
            if (Math.abs(vLat) > 2.0 && typeof MovementSystem !== 'undefined' && MovementSystem && typeof MovementSystem.computeAlignmentDot === 'function') {
                const alignDot = MovementSystem.computeAlignmentDot(this.vx, this.vy, this.angle);
                if (alignDot > -0.25) {
                    const turnNorm = Math.min(1.0, wEff / _tpRefOmega);
                    const redirectFrac = (0.05 + 0.05 * turnNorm) * Math.min(1.0, dt * 12.0) * steerCarveAuth * integrityScale;
                    const dropLat = vLat * redirectFrac;
                    this.vx -= rx * dropLat;
                    this.vy -= ry * dropLat;
                    const redirectFwd = Math.min(Math.abs(dropLat) * 0.85, Math.max(0, _tpMaxAdd - turnBonus));
                    if (redirectFwd > 0) {
                        this.vx += fx * redirectFwd;
                        this.vy += fy * redirectFwd;
                        turnBonus = Math.min(_tpMaxAdd, turnBonus + redirectFwd * 0.5);
                    }
                }
            }
        } else {
            turnBonus *= Math.exp(-_tpDecay * dt);
            if (turnBonus < 0.05) turnBonus = 0;
        }
        this._turnPropulsionBonus = turnBonus;

        // B. Weapon-Swing Dynamic Propulsion (omegaSwing, gated by wristPressure & threshold)
        // Decay tracker at hydrodynamic water drag rate so wiggle-spam cannot outpace real velocity decay
        const _waterDragRate = Math.max(0.5, globalFriction * 42);
        let swingSpeed = Number.isFinite(this._swingCarveSpeed) ? this._swingCarveSpeed : 0;
        swingSpeed *= Math.exp(-_waterDragRate * dt);
        if (swingSpeed < 0.05) swingSpeed = 0;
        if (!this._swingPropulsionBlocked && this._pendingSwingActive && Math.abs(_wSwingCur) >= _swingMinImp) {
            const swingAllow = Math.max(0, _maxSwingCarve - swingSpeed);
            if (swingAllow > 0.01) {
                const dvSwingFwd = Math.max(0, this._pendingSwingFwd || 0) * integrityScale / mEff;
                const dvSwingLat = (this._pendingSwingLat || 0) * integrityScale / mEff;
                const dvSwingMag = Math.sqrt(dvSwingFwd * dvSwingFwd + dvSwingLat * dvSwingLat);
                if (dvSwingMag > 0.001) {
                    const sc = Math.min(1.0, swingAllow / dvSwingMag);
                    this.vx += fx * (dvSwingFwd * sc) + rx * (dvSwingLat * sc);
                    this.vy += fy * (dvSwingFwd * sc) + ry * (dvSwingLat * sc);
                    swingSpeed = Math.min(_maxSwingCarve, swingSpeed + dvSwingMag * sc);
                }
            }
        }
        this._swingCarveSpeed = swingSpeed;

        // C. Knockback Curved Hydrodynamic Slip (omegaKnockback — strictly perpendicular, ZERO forward thrust)
        if (Math.abs(_wKbCur) > 0.05) {
            const rTorso = Math.max(10, (this.baseWidth || 28) * 0.5);
            const targetSlipLat = _kbDriftGain * _wKbCur * rTorso;
            const slipRate = Math.min(1.0, 4.6 * dt);
            const curLat = this.vx * rx + this.vy * ry;
            const deltaSlip = (targetSlipLat - curLat) * slipRate;
            if (deltaSlip * targetSlipLat > 0) {
                const maxKbSlipAdd = 160 * dt;
                const clampedSlip = deltaSlip > maxKbSlipAdd ? maxKbSlipAdd : (deltaSlip < -maxKbSlipAdd ? -maxKbSlipAdd : deltaSlip);
                this.vx += rx * clampedSlip;
                this.vy += ry * clampedSlip;
            }
        }
    } else if (dt > 0) {
        this._turnPropulsionBonus = (this._turnPropulsionBonus || 0) * Math.exp(-_tpDecay * dt);
        this._swingCarveSpeed = (this._swingCarveSpeed || 0) * Math.exp(-_tpDecay * dt);
    }

    // Clear single-tick queued weapon swing propulsion impulses
    this._pendingSwingFwd = 0;
    this._pendingSwingLat = 0;
    this._pendingSwingActive = false;
    this._swingPropulsionBlocked = false;

    // Step 7a: Decay each angular velocity bucket independently
    if (dt > 0) {
        const steerDrag = Number.isFinite(this._activeSteerAngDrag) ? this._activeSteerAngDrag : 3.2;
        _wSteerCur *= Math.exp(-steerDrag * dt);
        _wSwingCur *= Math.exp(-5.2 * dt);
        _wKbCur *= Math.exp(-4.6 * dt);
        if (Math.abs(_wSteerCur) <= 0.002) _wSteerCur = 0;
        if (Math.abs(_wSwingCur) <= 0.002) _wSwingCur = 0;
        if (Math.abs(_wKbCur) <= 0.002) _wKbCur = 0;
        this.omegaSteer = _wSteerCur;
        this.omegaSwing = _wSwingCur;
        this.omegaKnockback = _wKbCur;
        let _wTot = _wSteerCur + _wSwingCur + _wKbCur;
        if (_wTot > 12.0) _wTot = 12.0;
        else if (_wTot < -12.0) _wTot = -12.0;
        this.angularVelocity = _wTot;
        this.bodyAngVel = _wTot;
    }

    if (isCountdownFrozen) {
        this.vx = 0;
        this.vy = 0;
        this.isDashing = false;
        this.dashWindupTimer = 0;
        this.retractWindupTimer = 0;
        if (typeof this.clearDashTelegraph === 'function') this.clearDashTelegraph();
    } else if (isInLoveWearOffFrozen) {
        // Stop swimming while the heart-shatter & blink wear-off animation plays
        const stopDrag = Math.exp(-5.5 * dt);
        this.vx *= stopDrag;
        this.vy *= stopDrag;
        this.isDashing = false;
        this.isBoosting = false;
        this.isRetracting = false;
        this.dashWindupTimer = 0;
        this.retractWindupTimer = 0;
        if (typeof this.clearDashTelegraph === 'function') this.clearDashTelegraph();
    } else if ((this._advMoveActive || this._hasAdvDashVector) && this.isRetracting && this._hasAdvDashVector && !isPlayerRoboProtecting && (this.isPlayer || !this.isAiDazeLocked)) {
        // Universal dash rework: remove all facing-relative dash speed/distance penalties.
        const revMulti = 1.0;
        const revDashThrust = advDashThrust * factionDashMulti * revMulti * this.speedMulti * globalBaseSpeed * dynamicHealingMulti * factionAccelMulti * zombieSlowMulti * dazedSpeedMulti * dbChargeSpeedMulti * weaponMobilityMulti;
        this.vx += (this._dashDirX || -Math.cos(this.angle)) * revDashThrust * dt;
        this.vy += (this._dashDirY || -Math.sin(this.angle)) * revDashThrust * dt;
    } else if (!this.isRetracting && !this.isNoAI && !isPlayerRoboProtecting && (this.isPlayer || !this.isAiDazeLocked)) {
        if (this._advMoveActive || (this.isDashing && this._hasAdvDashVector)) {
            if (this.isDashing) {
                const useClassicFwd = !this._hasAdvDashVector;
                const ddx = useClassicFwd ? Math.cos(this.angle) : (this._dashDirX !== undefined ? this._dashDirX : Math.cos(this.angle));
                const ddy = useClassicFwd ? Math.sin(this.angle) : (this._dashDirY !== undefined ? this._dashDirY : Math.sin(this.angle));
                const dMulti = 1.0;
                this.vx += ddx * forwardThrust * dMulti * dt;
                this.vy += ddy * forwardThrust * dMulti * dt;
            } else if (this._advMoveMag > 0.001) {
                if (this._isHoldingWeaponSteer) {
                    // Holding a weapon: swim strictly in WASD / Left Stick direction (never toward cursor),
                    // while preserving full strafe/backtrack alignment penalties relative to current whale facing AND weaponMobilityMulti!
                    let alignMulti = 1.0;
                    if (typeof MovementSystem !== 'undefined' && MovementSystem && typeof MovementSystem.computeAlignmentDot === 'function' && typeof MovementSystem.getSwimSpeedMultiplier === 'function') {
                        const aDot = MovementSystem.computeAlignmentDot(this._advMoveX, this._advMoveY, this.angle);
                        alignMulti = MovementSystem.getSwimSpeedMultiplier(aDot, this);
                        this._advAlignDot = aDot;
                        this._advSwimAlignMulti = alignMulti;
                        this._advIsBacktracking = (aDot < -0.25);
                        this._advIsStrafing = (Math.abs(aDot) <= 0.65);
                    }
                    const advMaxSpeed = cruiseMaxSpeed * this._advMoveMag * alignMulti;
                    if (curSpeed < advMaxSpeed) {
                        const moveThrust = forwardThrust * this._advMoveMag * alignMulti;
                        this.vx += this._advMoveX * moveThrust * dt;
                        this.vy += this._advMoveY * moveThrust * dt;
                    }
                } else if (this._advIsClassicSteer) {
                    // Left Stick only: behave strictly like classic forward steering along this.angle (zero strafing)
                    const advMaxSpeed = cruiseMaxSpeed * this._advMoveMag;
                    if (curSpeed < advMaxSpeed) {
                        const moveThrust = forwardThrust * this._advMoveMag;
                        this.vx += Math.cos(this.angle) * moveThrust * dt;
                        this.vy += Math.sin(this.angle) * moveThrust * dt;
                    }
                } else {
                    const advMaxSpeed = cruiseMaxSpeed * this._advMoveMag * (this._advSwimAlignMulti || 1.0);
                    if (curSpeed < advMaxSpeed) {
                        const moveThrust = forwardThrust * this._advMoveMag * (this._advSwimAlignMulti || 1.0);
                        this.vx += this._advMoveX * moveThrust * dt;
                        this.vy += this._advMoveY * moveThrust * dt;
                    }
                }
            }
            // When neutral in Advanced Mode, apply zero propulsion thrust so waterDrag glides whale to idle drift.
        } else if (this.isDashing || curSpeed < cruiseMaxSpeed) {
            this.vx += Math.cos(this.angle) * forwardThrust * dt;
            this.vy += Math.sin(this.angle) * forwardThrust * dt;
        }
    }
    if (isPlayerRoboProtecting) {
        this.vx = 0;
        this.vy = 0;
        if (this.nodes) {
            for (let n of this.nodes) { n.vx = 0; n.vy = 0; }
        }
    }

    const waterDrag = Math.exp(-globalFriction * dt * 42);
    this.vx *= waterDrag;
    this.vy *= waterDrag;

    if (this.isRobo && this.isHealing === 1) {
        this.vx *= Math.exp(-0.18 * dt * 45);
        this.vy *= Math.exp(-0.18 * dt * 45);
    }

    const absoluteSpeedCap = advSpeedCap * this.speedMulti * globalBaseSpeed * zombieSlowMulti * dazedSpeedMulti * dbChargeSpeedMulti * weaponMobilityMulti;
    const postDragSpeed = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
    if (postDragSpeed > absoluteSpeedCap) {
        this.vx = (this.vx / postDragSpeed) * absoluteSpeedCap;
        this.vy = (this.vy / postDragSpeed) * absoluteSpeedCap;
    }

    this._applyDodgeballPushAndArenaBounds(dt);

    this.updateSpine(dt);
    if (typeof this.applyTuskImpalementConstraint === 'function') this.applyTuskImpalementConstraint(dt);
    if (this.harpoonThrashTimer > 0) {
        this.harpoonThrashTimer = Math.max(0, this.harpoonThrashTimer - dt);
        if (Math.random() < (1 - Math.pow(0.75, fxD60)) && typeof bubbleParticles !== 'undefined' && typeof _spawnBubble === 'function') {
            const rndNode = (this.nodes && this.nodes.length > 0) ? this.nodes[Math.floor(Math.random() * this.nodes.length)] : this;
            bubbleParticles.push(_spawnBubble(rndNode.x, rndNode.y, (Math.random() - 0.5) * 40, -40 - Math.random() * 40, 100));
        }
    }
    this.updateSlashHistory(dt);
    if (this.isMothership) this.updateAntenna(dt);
    if (this.isRobo && !this.isDead) updateRoboAnglerStalk(this, dt);
    if (this.isZombie && !this.isDead) this.updateViscera(dt);

    // Universal Shared Stamina Bar passive recovery (only when no draining action is active)
    const _isStaminaDraining = Boolean(
        this.isDashing || this.isRetracting || this.isBoosting || this.isRetroBoosting || this.isRoboProtecting || this._staminaDrainedThisTick
    );
    if (!this.isRobo && !_isStaminaDraining && typeof this.stamina === 'number') {
        const maxS = (typeof this.staminaMax === 'number' && this.staminaMax > 0) ? this.staminaMax : 200;
        if (this.stamina < maxS) {
            const baseSRegen = (typeof this.staminaRegenRate === 'number' ? this.staminaRegenRate : 25.0);
            const effSRegen = baseSRegen * (this.chargeRegenMulti || 1.0) * dynamicHealingMulti * factionRegenMulti * dazedRegenMulti;
            this.stamina = Math.min(maxS, this.stamina + dt * effSRegen);
        }
    }
    if (typeof this.syncStaminaExhaustion === 'function') this.syncStaminaExhaustion();
    this._staminaDrainedThisTick = false;

    // Near-miss dodge reward (refunds stamina + triggers yellow reverse-dash flash glow, no invincibility)
    if (typeof this.checkNearMissDodges === 'function') this.checkNearMissDodges();

    if (this.isPlayer && !this.isDead && typeof sfx !== 'undefined' && sfx) {
        if (typeof sfx.updateAmbientMotion === 'function') {
            sfx.updateAmbientMotion(postDragSpeed / advCruiseSpeed);
        }
        if (typeof sfx.updateSwimming === 'function') {
            sfx.updateSwimming(postDragSpeed, this.isDashing, this.swimPhase);
        }
        if (typeof sfx.updateDazeSFX === 'function') {
            const dazeStrength = (typeof this.getDazeEffectStrength === 'function')
                ? this.getDazeEffectStrength()
                : Math.max(0.0, Math.min(1.0, (Number(this.dazeValue) || 0) / 100.0));
            sfx.updateDazeSFX(dazeStrength, dt);
        }
    }
}

Narwhal.prototype.updateAntenna = function(dt) {
    if (!this.antennaNodes || this.antennaNodes.length === 0) return;
    const headNode = this.nodes[0] || { x: this.x, y: this.y, radius: this.baseWidth };
    const backNode = this.nodes[3] || this.nodes[this.nodes.length - 1] || headNode;
    const backAngle = Math.atan2(backNode.y - headNode.y, backNode.x - headNode.x);

    const rootX = headNode.x + Math.cos(backAngle) * (headNode.radius * 0.28);
    const rootY = headNode.y + Math.sin(backAngle) * (headNode.radius * 0.28);
    this.antennaNodes[0].x = rootX;
    this.antennaNodes[0].y = rootY;

    const segLen = 15;
    const antDamp = Math.pow(0.86, (dt || 0.016) * 60);
    for (let i = 1; i < this.antennaNodes.length; i++) {
        const prev = this.antennaNodes[i - 1];
        const curr = this.antennaNodes[i];

        curr.x += curr.vx * dt;
        curr.y += curr.vy * dt;
        curr.vx *= antDamp;
        curr.vy *= antDamp;

        const targetNode = this.nodes[Math.min(this.nodes.length - 1, i + 1)] || backNode;
        const curveOffset = Math.sin(i * 0.7) * 6;
        const normX = -Math.sin(backAngle);
        const normY = Math.cos(backAngle);
        const goalX = targetNode.x + normX * curveOffset;
        const goalY = targetNode.y + normY * curveOffset;

        curr.vx += (goalX - curr.x) * 18 * dt;
        curr.vy += (goalY - curr.y) * 18 * dt;

        let dx = curr.x - prev.x;
        let dy = curr.y - prev.y;
        let d = Math.sqrt(dx * dx + dy * dy);
        if (d > 0.001) {
            const diff = (d - segLen) / d;
            curr.x -= dx * diff * 0.88;
            curr.y -= dy * diff * 0.88;
        }
    }

    let threatFound = false;
    const alertRadSq = advMothershipAlertRad * advMothershipAlertRad;
    for (let i = 0; i < entities.length; i++) {
        const other = entities[i];
        if (other !== this && !other.isDead && other.team !== this.team) {
            const dx = other.x - this.x;
            if (Math.abs(dx) >= advMothershipAlertRad) continue;
            const dy = other.y - this.y;
            if (Math.abs(dy) >= advMothershipAlertRad) continue;
            if (dx * dx + dy * dy < alertRadSq) {
                threatFound = true;
                break;
            }
        }
    }
    this.isAlert = threatFound;

    if (this.isAlert) {
        this.alertPulseTimer += dt;
        if (Math.random() < 0.35 * ((dt || 0.016) * 60)) {
            const tip = this.antennaNodes[this.antennaNodes.length - 1];
            antennaRays.push(new AntennaRayParticle(tip.x, tip.y, Math.random() * Math.PI * 2));
        }
    }
}

Narwhal.prototype.updateSpine = function(dt) {
    if (this.nodes.length === 0) return;
    this.nodes[0].x = this.x;
    this.nodes[0].y = this.y;
    this.nodes[0].angle = this.angle;

    const currentSpeed = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
    const isAdvAnim = Boolean(this.isPlayer && this._advMoveActive);
    const advMoveMag = isAdvAnim ? Math.max(0, Math.min(1, this._advMoveMag || 0)) : 1.0;
    const advAlign = isAdvAnim ? (this._advAlignDot !== undefined ? this._advAlignDot : 1.0) : 1.0;
    const waveDir = (isAdvAnim && advAlign < -0.15) ? -0.65 : 1.0;
    if (dt > 0) {
        const phaseRate = isAdvAnim
            ? (currentSpeed * 0.04 + 0.8 + advMoveMag * 2.2) * waveDir
            : (currentSpeed * 0.04 + 3.0);
        this.swimPhase += dt * phaseRate;
    }
    const maxBend = this.isMothership ? 0.35 : advMaxSpineBend;

    for (let i = 1; i < this.nodes.length; i++) {
        const prev = this.nodes[i - 1];
        const curr = this.nodes[i];
        let dx = curr.x - prev.x;
        let dy = curr.y - prev.y;
        let rawTrailAngle = Math.atan2(dy, dx);
        const idealTrailAngle = normalizeAngle(prev.angle + Math.PI);
        let bendDiff = normalizeAngle(rawTrailAngle - idealTrailAngle);

        if (Math.abs(bendDiff) > maxBend) {
            bendDiff = Math.sign(bendDiff) * maxBend;
        }
        const constrainedTrailAngle = idealTrailAngle + bendDiff;

        curr.x = prev.x + Math.cos(constrainedTrailAngle) * this.segmentDist;
        curr.y = prev.y + Math.sin(constrainedTrailAngle) * this.segmentDist;
        curr.angle = normalizeAngle(constrainedTrailAngle + Math.PI);

        if (dt > 0 && i >= 2) {
            const swayRatio = (i - 1) / Math.max(1, this.nodes.length - 1);
            let swayMag = swayRatio * (currentSpeed > 40 ? 1.5 : 0.5);
            if (isAdvAnim) {
                const activity = Math.max(advMoveMag, Math.min(1, currentSpeed / 220));
                swayMag = swayRatio * (0.18 + activity * 1.32) * (advAlign < -0.15 ? 0.78 : 1.0);
            }
            const phaseOffset = (isAdvAnim && advAlign < -0.15) ? -i * 0.45 : i * 0.45;
            let sway = Math.sin(this.swimPhase - phaseOffset) * swayMag;

            // Harpoon Thrashing Panic Animation (active for 2.0s when speared)
            // Smooth harmonic traveling undulation down the spine (less violent, natural distress wave)
            if (this.harpoonThrashTimer > 0) {
                this.harpoonThrashElapsed = (this.harpoonThrashElapsed || 0) + (dt > 0 ? dt : 0.016);
                const thrashEnvelope = Math.sin(Math.PI * (this.harpoonThrashTimer / 2.0));
                const thrashFreq = 9.5; // Smooth harmonic distressed convulsion undulation (1.5 Hz)
                const thrashAmp = 5.2 * swayRatio * thrashEnvelope;
                sway += Math.sin((this.harpoonThrashElapsed * thrashFreq) - (i - 2) * 0.55) * thrashAmp;
            }

            const normX = -Math.sin(curr.angle);
            const normY = Math.cos(curr.angle);
            curr.x += normX * sway;
            curr.y += normY * sway;
        }
    }
};

Narwhal.prototype._updateBlinkState = function(dt) {
    // Natural & Reflex Blinking for Organic Whales
    if (!this.isRobo && !this.isZombie) {
        if (this.isBlinking) {
            this.blinkElapsed += dt;
            if (this.blinkElapsed >= this.blinkDuration) {
                this.isBlinking = false;
                this.blinkElapsed = 0;
                this.blinkTimer = 5.0 + Math.random() * 5.0;
            }
        } else {
            this.blinkTimer -= dt;
            if (this.blinkTimer <= 0) {
                this.isBlinking = true;
                this.blinkElapsed = 0;
                this.blinkDuration = 0.14;
            }
        }

        // Dynamic Pupil Tracking: Twin-stick (RS overrides LS) in Advanced Gamepad Mode, Cursor for KB/M, Closest Whale for AI
        let targetX = 0, targetY = 0, hasTarget = false;
        if (this.isPlayer) {
            const inp = (typeof InputManager !== 'undefined' && InputManager && InputManager.state) ? InputManager.state : null;
            const _hasMouseHist = Boolean(inp && inp.mouseX !== null);
            const _mouseAimLive = _hasMouseHist
                ? Boolean(typeof InputManager !== 'undefined' && InputManager && typeof InputManager.isMouseAimActive === 'function' && InputManager.isMouseAimActive())
                : Boolean(typeof mouse !== 'undefined' && mouse && Number.isFinite(mouse.x) && Number.isFinite(mouse.y));
            const useAdvMoveLook = Boolean(
                inp && (
                    (inp.activeDevice === 'gamepad' && inp.connected)
                    || !_mouseAimLive
                    || (!this.heldDodgeball && inp.cursorAlpha !== undefined && inp.cursorAlpha <= 0.0)
                )
            );
            if (useAdvMoveLook) {
                if ((inp.aimMag || 0) > 0.001) {
                    targetX = this.x + inp.aimX * 200;
                    targetY = this.y + inp.aimY * 200;
                    hasTarget = true;
                } else if ((inp.moveMag || 0) > 0.001) {
                    targetX = this.x + inp.moveX * 200;
                    targetY = this.y + inp.moveY * 200;
                    hasTarget = true;
                }
            } else if (typeof mouse !== 'undefined' && typeof camera !== 'undefined') {
                targetX = mouse.x + camera.x;
                targetY = mouse.y + camera.y;
                hasTarget = true;
            }
        } else {
            let focus = null;
            if (this.eyeTarget && !this.eyeTarget.isDead) {
                if (!this.eyeTarget.state || this.eyeTarget.state !== 'CARRIED' || this.eyeTarget.carrier === this) {
                    focus = this.eyeTarget;
                }
            }
            if (!focus && this.aiTarget && !this.aiTarget.isDead) {
                focus = this.aiTarget;
            }
            if (!focus && typeof entities !== 'undefined' && entities) {
                const myTeam = this.jerseyTeam || this.team || 0;
                let minDistSq = 1e9;
                for (let i = 0; i < entities.length; i++) {
                    const other = entities[i];
                    if (other === this || other.isDead) continue;
                    if (this.isDodgeballAI && myTeam && (other.jerseyTeam || other.team || 0) === myTeam) continue;
                    const d2 = (other.x - this.x) * (other.x - this.x) + (other.y - this.y) * (other.y - this.y);
                    if (d2 < minDistSq) {
                        minDistSq = d2;
                        focus = other;
                    }
                }
            }
            if (focus) {
                targetX = focus.x;
                targetY = focus.y;
                hasTarget = true;
            }
        }

        if (hasTarget) {
            const dx = targetX - this.x;
            const dy = targetY - this.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist > 1.0) {
                const maxShift = 1.35;
                const shift = Math.min(maxShift, dist * 0.02);
                this.pupilOffsetX = (dx / dist) * shift;
                this.pupilOffsetY = (dy / dist) * shift;
            } else {
                this.pupilOffsetX = Math.cos(this.angle) * 1.3;
                this.pupilOffsetY = Math.sin(this.angle) * 1.3;
            }
        } else {
            this.pupilOffsetX = Math.cos(this.angle) * 1.3;
            this.pupilOffsetY = Math.sin(this.angle) * 1.3;
        }
    }
};

Narwhal.prototype._updateTuskDecals = function(dt) {
    // Update organic tusk decal timer & smooth regression animation
    if (this.tuskDecalLevel > 0) {
        this.tuskDecalTimer -= dt;
        if (this.tuskDecalTimer <= 0) {
            const prevLevel = this.tuskDecalLevel;
            let regressedColor = '#ef4444';
            if (this.latestPlasteredColor && prevLevel >= 3) {
                regressedColor = this.latestPlasteredColor;
            } else if (this.tuskStainColors && this.tuskStainColors.length > 0) {
                const colorIdx = Math.min(this.tuskStainColors.length - 1, prevLevel - 1);
                regressedColor = this.tuskStainColors[colorIdx] || this.tuskStainColors[this.tuskStainColors.length - 1];
            }

            this.tuskDecalLevel -= 1;
            if (this.tuskDecalLevel < 3) {
                this.latestPlasteredColor = null;
            }
            if (this.tuskDecalLevel > 0) {
                this.tuskDecalTimer = 5.0;
            } else {
                this.tuskDecalTimer = 0;
            }

            // Emit blood particles that are the color of the stage that's regressed from
            if (typeof bloodyEffectEnabled !== 'undefined' && bloodyEffectEnabled && typeof bloodDroplets !== 'undefined' && bloodDroplets) {
                const tusk = this.getTuskLine();
                const dropCount = (tusk && !tusk.isDummy) ? 6 : 0;
                for (let d = 0; d < dropCount; d++) {
                    const frac = 0.35 + (d / dropCount) * 0.65;
                    const bx = tusk.rootX + (tusk.tipX - tusk.rootX) * frac;
                    const by = tusk.rootY + (tusk.tipY - tusk.rootY) * frac;
                    const spd = 35 + Math.random() * 85;
                    const ang = this.angle + (Math.random() - 0.5) * 1.8;
                    const drop = (typeof getPooledBloodDroplet === 'function')
                        ? getPooledBloodDroplet(bx, by, Math.cos(ang) * spd + this.vx * 0.2, Math.sin(ang) * spd + this.vy * 0.2, regressedColor)
                        : new BloodDroplet(bx, by, Math.cos(ang) * spd + this.vx * 0.2, Math.sin(ang) * spd + this.vy * 0.2, regressedColor);
                    drop.size = 2.0 + Math.random() * 2.2;
                    bloodDroplets.push(drop);
                }
            }
        }
    }

    // Regression animation: smoothly fade display level down to current level
    if (this.tuskDecalDisplayLevel > this.tuskDecalLevel) {
        const fadeSpeed = 1.25; // Smooth decay over ~0.8s
        this.tuskDecalDisplayLevel = Math.max(this.tuskDecalLevel, this.tuskDecalDisplayLevel - fadeSpeed * dt);
        if (this.tuskDecalDisplayLevel <= 0.001 && this.tuskDecalLevel === 0) {
            this.tuskDecalDisplayLevel = 0.0;
            this.tuskStainColors = [];
            this.latestPlasteredColor = null;
        }
    } else if (this.tuskDecalDisplayLevel < this.tuskDecalLevel) {
        const expandSpeed = 3.5; // Smooth expansion over ~0.28s synchronized with stab splatter animation
        this.tuskDecalDisplayLevel = Math.min(this.tuskDecalLevel, this.tuskDecalDisplayLevel + expandSpeed * dt);
    }

    // Update tusk impact splatter & fade animation timer (~0.35s)
    if (this.tuskSplatterAnimTimer > 0) {
        this.tuskSplatterAnimTimer = Math.max(0, this.tuskSplatterAnimTimer - dt);
        if (this.tuskSplatterAnimTimer <= 0) {
            this.tuskFadingColor = null;
        }
    }
};

Narwhal.prototype._updateDodgeballChargeState = function(dt) {
    // Dodgeball hold-to-charge, overhold decay, cancel decay & HUD force bar telemetry
    if (this.ballPickupTimer > 0) {
        this.ballPickupTimer = Math.max(0, this.ballPickupTimer - dt);
    }
    const _dbInpState = (this.isPlayer && typeof InputManager !== 'undefined' && InputManager && InputManager.state)
        ? InputManager.state
        : null;
    const wasRequireNewClickToThrow = Boolean(this.requireNewClickToThrow);
    if (this.isPlayer && this.requireNewClickToThrow) {
        const grabSrcHeld = (_dbInpState && this.heldItem && this._heldItemInputSource)
            ? Boolean((this._heldItemInputSource === 'lmb' && _dbInpState.lmbPressed)
                || (this._heldItemInputSource === 'rmb' && _dbInpState.rmbPressed)
                || (this._heldItemInputSource === 'lt' && _dbInpState.ltPressed)
                || (this._heldItemInputSource === 'rt' && _dbInpState.rtPressed))
            : false;
        const anyChargeHeld = _dbInpState
            ? Boolean(_dbInpState.chargePressed || grabSrcHeld)
            : (typeof isInputDashing !== 'undefined' && isInputDashing);
        if (!anyChargeHeld) {
            this.requireNewClickToThrow = false;
        }
    }

    const canChargeStamina = (typeof this.canUseStaminaAbility === 'function')
        ? this.canUseStaminaAbility()
        : (!this.isStaminaExhausted || (this.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes));
    const throwChargeDrainPerSec = (typeof WEAPON_ARCHETYPES !== 'undefined' && WEAPON_ARCHETYPES && WEAPON_ARCHETYPES.sword && typeof WEAPON_ARCHETYPES.sword.staminaCostPerSec === 'number')
        ? WEAPON_ARCHETYPES.sword.staminaCostPerSec
        : 4.0;

    if (this.heldDodgeball) {
        const ball = this.heldDodgeball;
        this._dbHudAnimElapsed = (this._dbHudAnimElapsed || 0) + dt;
        this.lastDodgeballAngle = this.angle;

        let holdActive = false;
        let cancelTriggered = false;
        if (this.isPlayer) {
            if (_dbInpState) {
                holdActive = Boolean(_dbInpState.chargePressed && !this.requireNewClickToThrow && !this.isDead);
                cancelTriggered = Boolean(_dbInpState.cancelChargeJustPressed || _dbInpState.cancelChargePressed);
            } else {
                holdActive = Boolean(typeof isInputDashing !== 'undefined' && isInputDashing && !this.requireNewClickToThrow && !this.isDead);
                cancelTriggered = false;
            }
        } else {
            holdActive = Boolean(this._dbHoldCharge && !this.isDead);
            cancelTriggered = Boolean(this._dbCancelCharge);
            this._dbCancelCharge = false;
        }
        if (!canChargeStamina) {
            holdActive = false;
            if (ball.isChargingHeld || (ball.spinCharge || 0) > 0.0001) {
                cancelTriggered = true;
            }
        }

        // Latch cancel/depleted state BEFORE stepChargeState clears it on the release frame
        this._dbWasCancelOrDepleted = Boolean(ball.isCancelDecaying || ball.chargeDepleted || ball._suppressReleaseThrow);

        if (typeof ball.stepChargeState === 'function') {
            ball.stepChargeState(dt, holdActive, cancelTriggered);
            ball._chargeSteppedByCarrier = true;
        }
        // If cancel was triggered on this exact tick, ensure release throw is suppressed
        if (ball.isCancelDecaying || ball.chargeDepleted || ball._suppressReleaseThrow) {
            this._dbWasCancelOrDepleted = true;
        }

        const curCharge = Math.max(0, Math.min(1.0, ball.spinCharge || 0));
        this.isDodgeballCharging = Boolean(ball.isChargingHeld && !ball.isCancelDecaying);
        if (this.isDodgeballCharging && throwChargeDrainPerSec > 0 && !(this.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes) && typeof this.consumeStamina === 'function') {
            this.consumeStamina(throwChargeDrainPerSec * dt);
            if (this.isStaminaExhausted) {
                if (typeof ball.cancelCharge === 'function') ball.cancelCharge();
                this._dbWasCancelOrDepleted = true;
                this.isDodgeballCharging = false;
            }
        }
        this.dodgeballChargeHoldTimer = ball.chargeHoldElapsed || 0.0;
        if (this.isDodgeballCharging || ball.isCancelDecaying || curCharge > 0.01) {
            this.dodgeballBarFade = Math.min(1.0, (this.dodgeballBarFade || 0) + dt / 0.25);
        } else {
            this.dodgeballBarFade = Math.max(0.0, (this.dodgeballBarFade || 0) - dt / 0.45);
        }

        ball._dbIsSpinningFast = false;
        ball._heldTrailEmitting = Boolean(curCharge > 0.50 && (ball.isChargingHeld || ball.isCancelDecaying));
        this._lastTrackedDbCharge = curCharge;
    } else if (this.heldItem && (this.heldItem.isTrident
        || this.heldItem.category === 'trident'
        || (!this.heldItem.isWeapon && !this.heldItem.isShield && !this.heldItem.isRubyWand
            && this.heldItem.category !== 'weapon' && this.heldItem.category !== 'shield' && this.heldItem.category !== 'wand'))) {
        const item = this.heldItem;
        this._dbHudAnimElapsed = (this._dbHudAnimElapsed || 0) + dt;
        this.lastDodgeballAngle = this.angle;

        let holdActive = false;
        let cancelTriggered = false;
        if (this.isPlayer) {
            if (_dbInpState) {
                const itemSrc = this._heldItemInputSource;
                const isPadActiveForItem = Boolean(_dbInpState.activeDevice === 'gamepad' && _dbInpState.connected);
                const itemHeldBySrc = (itemSrc === 'lmb' || itemSrc === 'lt')
                    ? Boolean(_dbInpState.lmbPressed || _dbInpState.ltPressed || (isPadActiveForItem && itemSrc === 'lmb' && !this.rightFlipperItem && _dbInpState.rtPressed))
                    : (itemSrc === 'rmb' || itemSrc === 'rt')
                        ? Boolean(_dbInpState.rmbPressed || _dbInpState.rtPressed || (isPadActiveForItem && itemSrc === 'rmb' && !this.leftFlipperItem && _dbInpState.ltPressed))
                        : Boolean(_dbInpState.chargePressed || _dbInpState.lmbPressed || _dbInpState.rmbPressed || _dbInpState.ltPressed || _dbInpState.rtPressed);
                holdActive = Boolean(itemHeldBySrc && !this.requireNewClickToThrow && !this.isDead);
                cancelTriggered = Boolean(_dbInpState.cancelChargeJustPressed || _dbInpState.cancelChargePressed);
            } else {
                holdActive = Boolean(typeof isInputDashing !== 'undefined' && isInputDashing && !this.requireNewClickToThrow && !this.isDead);
                cancelTriggered = false;
            }
        } else {
            holdActive = Boolean(this._dbHoldCharge && !this.isDead);
            cancelTriggered = Boolean(this._dbCancelCharge);
            this._dbCancelCharge = false;
        }
        if (!canChargeStamina) {
            holdActive = false;
            if (item.isChargingHeld || (item.spinCharge || 0) > 0.0001) {
                cancelTriggered = true;
            }
        }

        this._dbWasCancelOrDepleted = Boolean(item.isCancelDecaying || item.chargeDepleted || item._suppressReleaseThrow);
        if (typeof item.stepChargeState === 'function') {
            item.stepChargeState(dt, holdActive, cancelTriggered);
            item._chargeSteppedByCarrier = true;
        }
        if (item.isCancelDecaying || item.chargeDepleted || item._suppressReleaseThrow) {
            this._dbWasCancelOrDepleted = true;
        }

        const curCharge = Math.max(0, Math.min(1.0, item.spinCharge || 0));
        this.isDodgeballCharging = Boolean(item.isChargingHeld && !item.isCancelDecaying);
        if (this.isDodgeballCharging && throwChargeDrainPerSec > 0 && !(this.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes) && typeof this.consumeStamina === 'function') {
            this.consumeStamina(throwChargeDrainPerSec * dt);
            if (this.isStaminaExhausted) {
                if (typeof item.cancelCharge === 'function') item.cancelCharge();
                this._dbWasCancelOrDepleted = true;
                this.isDodgeballCharging = false;
            }
        }
        this.dodgeballChargeHoldTimer = item.chargeHoldElapsed || 0.0;
        this.heldItemCharge = curCharge;
        if (this.isDodgeballCharging || item.isCancelDecaying || curCharge > 0.01) {
            this.dodgeballBarFade = Math.min(1.0, (this.dodgeballBarFade || 0) + dt / 0.25);
        } else {
            this.dodgeballBarFade = Math.max(0.0, (this.dodgeballBarFade || 0) - dt / 0.45);
        }
        this._lastTrackedDbCharge = curCharge;
    } else if (this.dodgeballBarFade > 0) {
        // After firing or releasing: energy bar follows thrown ball and fades out 30% faster (2.6/s vs 2.0/s)
        this.isDodgeballCharging = false;
        this._dbHudAnimElapsed = (this._dbHudAnimElapsed || 0) + dt;
        this.dodgeballBarFade = Math.max(0.0, this.dodgeballBarFade - dt * 2.6);
        if (this.dodgeballBarFade <= 0.001) {
            this._lastDbAnchorX = undefined;
            this._lastDbAnchorY = undefined;
            this.lastThrownDodgeball = null;
            this.lastThrownItem = null;
        }
    } else {
        this.isDodgeballCharging = false;
        this._lastTrackedDbCharge = 0.0;
        if (!this.dodgeballDenyShakeTimer || this.dodgeballDenyShakeTimer <= 0.001) {
            this._dbHudAnimElapsed = 0.0;
            this._lastDbAnchorX = undefined;
            this._lastDbAnchorY = undefined;
        }
    }

    if (this.dodgeballDenyShakeTimer > 0) {
        this.dodgeballDenyShakeTimer = Math.max(0, this.dodgeballDenyShakeTimer - dt);
        this.dodgeballDenyShakeElapsed = (this.dodgeballDenyShakeElapsed || 0) + dt;
        if (this.dodgeballDenyShakeTimer <= 0) {
            this.dodgeballDenyShakeElapsed = 0.0;
        }
    }

    if (this.isPlayer && typeof updateDodgeballTeammateOpacity === 'function') {
        updateDodgeballTeammateOpacity(dt, true);
    }
    return wasRequireNewClickToThrow;
};

Narwhal.prototype._updateDashAndPostDashBubbles = function(dt) {
    // Emit bubbles from sides of the narwhal and trailing its tail when dashing or retracting (RMB creates same FX as LMB)
    const isMovementDash = this.isDashing || this.isRetracting;
    if (!this.isMothership && dashBubblesEnabled && isMovementDash) {
            const dashDur = advDashDuration;
            const timer = this.isRetracting ? this.retractTimer : this.dashTimer;
            const dashElapsed = dashDur - timer;
            const dashRatio = dashElapsed / Math.max(0.001, dashDur);
            // Configurable active fraction of dash duration (default 50% / half duration)
            if (dashRatio <= dashBubbleDurationRatio) {
                this.dashBubbleAccum = (this.dashBubbleAccum || 0) + dt;
                // Configurable density (default 50% / half as many bubbles)
                const dashInterval = 0.03 / Math.max(0.1, dashBubbleDensity / 100);
                if (this.dashBubbleAccum >= dashInterval) {
                    this.dashBubbleAccum -= dashInterval;

                    const normX = -Math.sin(this.angle);
                    const normY = Math.cos(this.angle);
                    const flankDist = this.baseWidth * 0.65;
                    const midNode = (this.nodes && this.nodes.length > 2) ? this.nodes[2] : { x: this.x, y: this.y };
                    const forwardOrReverse = this.isRetracting ? 1 : -1;

                    // Left flank bubble (with premature pop support)
                    const leftX = midNode.x + normX * flankDist;
                    const leftY = midNode.y + normY * flankDist;
                    bubbleParticles.push(new BubbleParticle(
                        leftX + (Math.random() - 0.5) * 6,
                        leftY + (Math.random() - 0.5) * 6,
                        normX * (20 + Math.random() * 25) + Math.cos(this.angle) * 35 * forwardOrReverse,
                        -clashBubbleRiseSpeed * (0.6 + Math.random() * 0.5) + normY * 15,
                        0,
                        true
                    ));

                    // Right flank bubble (with premature pop support)
                    const rightX = midNode.x - normX * flankDist;
                    const rightY = midNode.y - normY * flankDist;
                    bubbleParticles.push(new BubbleParticle(
                        rightX + (Math.random() - 0.5) * 6,
                        rightY + (Math.random() - 0.5) * 6,
                        -normX * (20 + Math.random() * 25) + Math.cos(this.angle) * 35 * forwardOrReverse,
                        -clashBubbleRiseSpeed * (0.6 + Math.random() * 0.5) - normY * 15,
                        0,
                        true
                    ));

                    // Trailing wake bubble (with premature pop support)
                    const wakeNode = this.isRetracting ? { x: this.x, y: this.y } : (this.nodes ? this.nodes[this.nodes.length - 1] : { x: this.x, y: this.y });
                    bubbleParticles.push(new BubbleParticle(
                        wakeNode.x + (Math.random() - 0.5) * 8,
                        wakeNode.y + (Math.random() - 0.5) * 8,
                        Math.cos(this.angle) * (50 + Math.random() * 40) * forwardOrReverse + (Math.random() - 0.5) * 20,
                        -clashBubbleRiseSpeed * (0.65 + Math.random() * 0.55) + Math.sin(this.angle) * 25 * forwardOrReverse,
                        0,
                        true
                    ));
                }
            }
        }

    // Post-dash blowhole stream: emits from blowhole with halved frequency (organic only, robots don't have blowhole bubbles)
    if (!this.isDashing && !this.isRetracting && this.postDashBubbleTimer > 0 && !this.isMothership && !this.isRobo && postDashBubblesEnabled) {
        this.postDashBubbleTimer -= dt;
        this.postDashAccum = (this.postDashAccum || 0) + dt;
        const postDashInterval = 1 / Math.max(0.5, postDashBubbleFrequency);
        if (this.postDashAccum >= postDashInterval) {
            this.postDashAccum -= postDashInterval;
            const bh = this.getBlowholePosition();
            const bSpd = 12 + Math.random() * 18;
            bubbleParticles.push(new BubbleParticle(
                bh.x + (Math.random() - 0.5) * 4,
                bh.y + (Math.random() - 0.5) * 4,
                Math.cos(bh.angle) * bSpd + (Math.random() - 0.5) * 12,
                -clashBubbleRiseSpeed * (0.5 + Math.random() * 0.4),
                0
            ));
        }
    }
};

Narwhal.prototype._updateRoboFuelAndThrusterFX = function(dt, fxD60) {
    // Dynamic Fuel Tank Visibility: Stays visible while fuel is depleted or recharging; only fades out once fuel is at 100%
    if (this.isRobo) {
        if (this.tankFade === undefined) this.tankFade = 1.0;
        if (this.boostIdleTimer === undefined) this.boostIdleTimer = 0;

        const maxFuel = this.maxFuel || 70;
        const currentFuel = (typeof this.fuel === 'number')
            ? this.fuel
            : ((typeof this.chargeMeter === 'number' && this.maxCharges) ? (this.chargeMeter / this.maxCharges) * maxFuel : maxFuel);
        const isFuelFull = currentFuel >= maxFuel - 0.05;

        // Continuous boost drain tracking & sputter trigger:
        // When ran for at least 50% of the tank's capacity at once and turned off, trigger sputter animation
        if (this.isBoosting) {
            this.boosterSputterTimer = 0;
            this.continuousBoostDrain = (this.continuousBoostDrain || 0) + (this.boostDrainRate * dt);
        } else if (this.wasRoboBoosting) {
            if ((this.continuousBoostDrain || 0) >= maxFuel * 0.50) {
                this.boosterSputterTimer = 0.45;
            }
            this.continuousBoostDrain = 0;
        }
        this.wasRoboBoosting = Boolean(this.isBoosting);

        // While boosting, retro-boosting, locked out, or while fuel is recharging (< 100%), tank must remain visible
        if (this.isBoosting || this.isRetroBoosting || this.isRoboProtecting || this.boostLockoutTimer > 0 || !isFuelFull) {
            this.boostIdleTimer = 0;
            this.tankFade = Math.min(1.0, this.tankFade + dt / 0.75);
        } else {
            // Only once fuel has fully reached 100% does the idle timer count up before fading out
            this.boostIdleTimer += dt;
            if (this.boostIdleTimer > 2.0) {
                const activeFadeDt = Math.min(dt, this.boostIdleTimer - 2.0);
                this.tankFade = Math.max(0.0, this.tankFade - activeFadeDt / 1.0);
            }
        }
    }

    // Underwater Thruster Booster Cavitation & Bubbles for Robos (dt-normalized emission rates)
    if (this.isRobo && (this.isBoosting || this.isRetroBoosting) && !this.isDead) {
        const finNodes = this.nodes;
        const fNode = (finNodes && finNodes.length > 2) ? finNodes[2] : { x: this.x, y: this.y };
        const normX = -Math.sin(this.angle);
        const normY = Math.cos(this.angle);
        const flankDist = (this.baseWidth || 28) * 0.72;
        const dir = this.isRetroBoosting ? 1 : -1;
        const boostBubbleP = 1 - Math.pow(0.40, fxD60);
        const boostSparkP = 1 - Math.pow(0.65, fxD60);

        for (let s of [-1, 1]) {
            const bpx = fNode.x + normX * flankDist * s - Math.cos(this.angle) * (12 * dir);
            const bpy = fNode.y + normY * flankDist * s - Math.sin(this.angle) * (12 * dir);

            if (Math.random() < boostBubbleP) {
                bubbleParticles.push(new BubbleParticle(
                    bpx + (Math.random() - 0.5) * 6,
                    bpy + (Math.random() - 0.5) * 6,
                    Math.cos(this.angle) * (85 + Math.random() * 55) * dir + (Math.random() - 0.5) * 25,
                    Math.sin(this.angle) * (85 + Math.random() * 55) * dir + (Math.random() - 0.5) * 25,
                    0,
                    true
                ));
            }

            if (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.particlesManager && Math.random() < boostSparkP) {
                rendererPixi.particlesManager.emitSparks(bpx, bpy, 2);
            }
        }
    }

    // Thruster Sputter Cavitation & Micro-bursts when Sputtering after heavy continuous boost
    if (this.isRobo && this.boosterSputterTimer > 0) {
        this.boosterSputterTimer = Math.max(0, this.boosterSputterTimer - dt);
        if (!this.isDead && Math.random() < (1 - Math.pow(0.55, fxD60))) {
            const finNodes = this.nodes;
            const fNode = (finNodes && finNodes.length > 2) ? finNodes[2] : { x: this.x, y: this.y };
            const normX = -Math.sin(this.angle);
            const normY = Math.cos(this.angle);
            const flankDist = (this.baseWidth || 28) * 0.72;
            const sputterSparkP = 1 - Math.pow(0.80, fxD60);
            for (let s of [-1, 1]) {
                const bpx = fNode.x + normX * flankDist * s - Math.cos(this.angle) * 12;
                const bpy = fNode.y + normY * flankDist * s - Math.sin(this.angle) * 12;

                if (typeof BubbleParticle === 'function') {
                    bubbleParticles.push(new BubbleParticle(
                        bpx + (Math.random() - 0.5) * 4,
                        bpy + (Math.random() - 0.5) * 4,
                        -Math.cos(this.angle) * (35 + Math.random() * 35) + (Math.random() - 0.5) * 12,
                        -Math.sin(this.angle) * (35 + Math.random() * 35) + (Math.random() - 0.5) * 12,
                        0,
                        true
                    ));
                }
                if (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.particlesManager && Math.random() < sputterSparkP) {
                    rendererPixi.particlesManager.emitSparks(bpx, bpy, 1);
                }
            }
        }
    }
};

Narwhal.prototype._applyDodgeballPushAndArenaBounds = function(dt) {
    // Dodgeball mode court territorial physics:
    // Whales on the opposite team's side of the arena are pushed away mildly from that side
    if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL' && !this.isDead) {
        const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : 2200);
        const cx = arenaW / 2;
        const leftTeam = (typeof dodgeballLeftTeam !== 'undefined') ? dodgeballLeftTeam : 1;
        const myTeam = this.team || this.jerseyTeam || (this.isPlayer ? 1 : 2);
        const isHomeLeft = (myTeam === leftTeam);

        if (isHomeLeft && this.x > cx) {
            const depth = this.x - cx;
            const pushStrength = 480 + Math.min(380, depth * 1.0);
            this.vx -= pushStrength * dt;
        } else if (!isHomeLeft && this.x < cx) {
            const depth = cx - this.x;
            const pushStrength = 480 + Math.min(380, depth * 1.0);
            this.vx += pushStrength * dt;
        }
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    const boundPad = this.baseWidth + 5;
    const maxArenaX = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : ARENA_SIZE);
    const maxArenaY = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : ARENA_SIZE);
    if (typeof isCircularArenaMode === 'function' && isCircularArenaMode() && typeof clampPointToCircularArena === 'function') {
        if (clampPointToCircularArena(this.x, this.y, this.vx, this.vy, boundPad, 0.5, maxArenaX, maxArenaY)) {
            const cHit = _circularArenaHitScratch;
            this.x = cHit.x;
            this.y = cHit.y;
            this.vx = cHit.vx;
            this.vy = cHit.vy;
        }
    } else {
        if (this.x < boundPad) { this.x = boundPad; this.vx = Math.abs(this.vx) * 0.5; }
        if (this.x > maxArenaX - boundPad) { this.x = maxArenaX - boundPad; this.vx = -Math.abs(this.vx) * 0.5; }
        if (this.y < boundPad) { this.y = boundPad; this.vy = Math.abs(this.vy) * 0.5; }
        if (this.y > maxArenaY - boundPad) { this.y = maxArenaY - boundPad; this.vy = -Math.abs(this.vy) * 0.5; }
    }
};


const _INK_HOLD_DURATION = 4.0;
const _INK_DISSOLVE_DURATION = 1.0;
const _INK_DROPLET_TOTAL = 6;
const _INK_BLOOD_COLORS = ['#09090b', '#0f0714', '#171717'];
const _flipperInkDropPosScratch = { x: 0, y: 0, sockX: 0, sockY: 0, angle: 0 };

function _createInkSlot() {
    return {
        active: false,
        holdTimer: 0,
        dissolveTimer: 0,
        variant: 0,
        seed: 0,
        angleOffset: 0,
        slideDir: 1,
        bleedSpawned: false,
        bleedEmittedCount: 0
    };
}

function _spawnFlipperInkDroplet(whale, side, slot, dissolveP, emitIdx) {
    if ((typeof bloodyEffectEnabled !== 'undefined' && !bloodyEffectEnabled) ||
        typeof bloodDroplets === 'undefined' || !bloodDroplets) {
        return;
    }
    const fPos = (typeof getWhaleFlipperWorldPos === 'function')
        ? getWhaleFlipperWorldPos(whale, side, _flipperInkDropPosScratch)
        : null;
    if (!fPos) return;
    const bx = fPos.sockX + (fPos.x - fPos.sockX) * 0.52;
    const by = fPos.sockY + (fPos.y - fPos.sockY) * 0.52;
    const adx = fPos.x - fPos.sockX;
    const ady = fPos.y - fPos.sockY;
    const aLen = Math.sqrt(adx * adx + ady * ady) || 1;
    const ax = adx / aLen;
    const ay = ady / aLen;
    const slideSign = slot.slideDir || 1;
    const slideEase = dissolveP * dissolveP;
    const jx = bx + ax * (slideEase * 8.0) + (Math.random() - 0.5) * 6.0;
    const jy = by + ay * (slideEase * 8.0) + (Math.random() - 0.5) * 6.0;
    const dvx = ax * (28 + Math.random() * 38) * slideSign + (Math.random() - 0.5) * 28 + (whale.vx || 0) * 0.25;
    const dvy = ay * (28 + Math.random() * 38) * slideSign + (Math.random() - 0.5) * 28 + (whale.vy || 0) * 0.25;
    const col = _INK_BLOOD_COLORS[emitIdx % _INK_BLOOD_COLORS.length];
    const drop = (typeof getPooledBloodDroplet === 'function')
        ? getPooledBloodDroplet(jx, jy, dvx, dvy, col)
        : new BloodDroplet(jx, jy, dvx, dvy, col);
    drop.size = (1.8 + Math.random() * 1.9) * (1.0 - 0.30 * Math.max(0, Math.min(1, dissolveP)));
    bloodDroplets.push(drop);
}

function _spawnSegmentInkDroplet(whale, segIdx, slot, dissolveP, emitIdx) {
    if ((typeof bloodyEffectEnabled !== 'undefined' && !bloodyEffectEnabled) ||
        typeof bloodDroplets === 'undefined' || !bloodDroplets) {
        return;
    }
    const node = (whale.nodes && whale.nodes[segIdx]) ? whale.nodes[segIdx] : whale;
    const prev = (segIdx > 0 && whale.nodes) ? whale.nodes[segIdx - 1] : null;
    let fx = Math.cos(whale.angle || 0);
    let fy = Math.sin(whale.angle || 0);
    if (prev && node) {
        const dx = prev.x - node.x;
        const dy = prev.y - node.y;
        const dLen = Math.sqrt(dx * dx + dy * dy);
        if (dLen > 0.001) { fx = dx / dLen; fy = dy / dLen; }
    }
    const nx = -fy, ny = fx;
    const nr = node.radius || (whale.baseWidth ? whale.baseWidth * 0.5 : 14);
    const slideSign = slot.slideDir || 1;
    const slideEase = dissolveP * dissolveP;
    const baseBx = node.x - fx * (nr * (0.20 + 0.85 * slideEase)) + nx * (slideSign * nr * (0.22 + 0.55 * slideEase));
    const baseBy = node.y - fy * (nr * (0.20 + 0.85 * slideEase)) + ny * (slideSign * nr * (0.22 + 0.55 * slideEase));
    const washBack = 36 + Math.random() * 54;
    const washLat = (24 + Math.random() * 44) * slideSign;
    const dvx = -fx * washBack + nx * washLat + (Math.random() - 0.5) * 34 + (whale.vx || 0) * 0.25;
    const dvy = -fy * washBack + ny * washLat + (Math.random() - 0.5) * 34 + (whale.vy || 0) * 0.25;
    const jx = baseBx + (Math.random() - 0.5) * (nr * 0.45);
    const jy = baseBy + (Math.random() - 0.5) * (nr * 0.45);
    const col = _INK_BLOOD_COLORS[emitIdx % _INK_BLOOD_COLORS.length];
    const drop = (typeof getPooledBloodDroplet === 'function')
        ? getPooledBloodDroplet(jx, jy, dvx, dvy, col)
        : new BloodDroplet(jx, jy, dvx, dvy, col);
    const fadeScale = 1.0 - 0.30 * Math.max(0, Math.min(1, dissolveP));
    drop.size = (2.1 + Math.random() * 2.2) * fadeScale;
    bloodDroplets.push(drop);
}

/**
 * Applies a Squid ink splotch to a specific whale spine segment with per-segment visual variation.
 * Segment 0 (head) activates the inked status effect and clears DefaultAI target focus.
 */
function areInLoveProtected(a, b) {
    if (!a || !b || a === b) return false;
    const aLove = Boolean((a.inLoveTimer > 0 || a.inLoveWearOffActive) && a.inLoveOwner && !a.inLoveOwner.isDead);
    const bLove = Boolean((b.inLoveTimer > 0 || b.inLoveWearOffActive) && b.inLoveOwner && !b.inLoveOwner.isDead);
    if (aLove && a.inLoveOwner === b) return true;
    if (bLove && b.inLoveOwner === a) return true;
    if (aLove && bLove && a.inLoveOwner === b.inLoveOwner) return true;
    return false;
}
function areFriendlyNonHostile(a, b) {
    if (!a || !b || a.team === 0 || a.team !== b.team) return false;
    const aLove = Boolean(a.inLoveTimer > 0 && a.inLoveOwner && !a.inLoveOwner.isDead);
    const bLove = Boolean(b.inLoveTimer > 0 && b.inLoveOwner && !b.inLoveOwner.isDead);
    if (aLove || bLove) return false;
    return true;
}
if (typeof globalThis !== 'undefined') {
    globalThis.areInLoveProtected = areInLoveProtected;
    globalThis.areFriendlyNonHostile = areFriendlyNonHostile;
}

Narwhal.prototype.applyInLove = function(shooter, duration = 15.0) {
    if (this.isDead || this.isSquid || this.isMothership) return false;
    this.inLoveOwner = (shooter && shooter !== this && !shooter.isDead) ? shooter : null;
    this.inLoveTimer = Math.max(this.inLoveTimer || 0, duration > 0 ? duration : 15.0);
    this.inLoveWearOffActive = false;
    this.inLoveWearOffTimer = 0;
    this.inLoveShatterDone = false;
    this.inLoveFxAccum = 0;
    this.aiTarget = null;
    this.aiState = 0;
    return true;
};

Narwhal.prototype.applyRubyDecal = function(segIdx, hitX, hitY) {
    if (this.isDead || this.isSquid || !this.nodes || segIdx < 0 || segIdx >= this.nodes.length) return false;
    if (!this.rubyDecals) this.rubyDecals = [];
    while (this.rubyDecals.length < this.nodes.length) {
        this.rubyDecals.push({ active: false, holdTimer: 0, dissolveTimer: 0, seed: 0, side: 1 });
    }
    const slot = this.rubyDecals[segIdx];
    slot.active = true;
    slot.holdTimer = _INK_HOLD_DURATION;
    slot.dissolveTimer = 0;
    slot.seed = Math.random();
    const nd = this.nodes[segIdx];
    if (nd && Number.isFinite(hitX) && Number.isFinite(hitY)) {
        const nx = -Math.sin(nd.angle || this.angle || 0);
        const ny = Math.cos(nd.angle || this.angle || 0);
        slot.side = (((hitX - nd.x) * nx + (hitY - nd.y) * ny) >= 0) ? 1 : -1;
    } else {
        slot.side = Math.random() < 0.5 ? -1 : 1;
    }
    this._hasActiveRubyDecal = true;
    return true;
};

Narwhal.prototype.updateInLoveAndRubyDecals = function(dt) {
    const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.1, dt) : 0.016;
    if (this.inLoveTimer > 0) {
        this.inLoveTimer -= safeDt;
        this.inLoveFxAccum = (this.inLoveFxAccum || 0) + safeDt;
        if (this.inLoveFxAccum >= 0.14) {
            this.inLoveFxAccum = 0;
            if (typeof spawnInLoveAmbientFX === 'function') spawnInLoveAmbientFX(this);
        }
        if (this.inLoveTimer <= 0) {
            this.inLoveTimer = 0;
            this.inLoveWearOffActive = true;
            this.inLoveWearOffTimer = 0;
            this.inLoveShatterDone = false;
            this.aiTarget = null;
            this.aiState = 0;
            this.isDashing = false;
            this.isBoosting = false;
            this.isRetracting = false;
            this.dashWindupTimer = 0;
            this.retractWindupTimer = 0;
        }
    } else if (this.inLoveWearOffActive) {
        const prevWt = this.inLoveWearOffTimer || 0;
        this.inLoveWearOffTimer = prevWt + safeDt;
        // Subtle chip flecks pop off the hearts while they crack (0.24s and 0.46s)
        if ((prevWt < 0.24 && this.inLoveWearOffTimer >= 0.24) || (prevWt < 0.46 && this.inLoveWearOffTimer >= 0.46)) {
            if (typeof spawnHeartEyeShatterFX === 'function') spawnHeartEyeShatterFX(this, true);
        }
        // Image 1: 0-0.65s cracked hearts -> 0.65s shatter -> 0.85-1.95s blink 2x (~0.5s apart) -> normal
        if (!this.inLoveShatterDone && this.inLoveWearOffTimer >= 0.65) {
            this.inLoveShatterDone = true;
            if (typeof spawnHeartEyeShatterFX === 'function') spawnHeartEyeShatterFX(this, false);
        }
        if (this.inLoveWearOffTimer >= 1.95) {
            this.inLoveWearOffActive = false;
            this.inLoveWearOffTimer = 0;
            this.inLoveShatterDone = false;
            this.inLoveOwner = null;
        }
    }
    if (this._hasActiveRubyDecal && this.rubyDecals && this.rubyDecals.length > 0) {
        let anyRuby = false;
        for (let i = 0; i < this.rubyDecals.length; i++) {
            const rs = this.rubyDecals[i];
            if (!rs || !rs.active) continue;
            if (rs.holdTimer > 0) {
                rs.holdTimer -= safeDt;
                if (rs.holdTimer <= 0) {
                    rs.dissolveTimer = Math.max(1e-5, -rs.holdTimer);
                    rs.holdTimer = 0;
                }
                anyRuby = true;
            } else {
                rs.dissolveTimer += safeDt;
                if (rs.dissolveTimer >= _INK_DISSOLVE_DURATION) {
                    rs.active = false;
                    rs.holdTimer = 0;
                    rs.dissolveTimer = 0;
                } else {
                    anyRuby = true;
                }
            }
        }
        this._hasActiveRubyDecal = anyRuby;
    }
};

Narwhal.prototype.applySegmentInk = function(segIdx, inkParticle) {
    if (this.isDead || this.isSquid || !this.nodes || segIdx < 0 || segIdx >= this.nodes.length) return false;
    if (this.invulnTimer > 0 || this.hitGraceTimer > 0 || this.protectionTimer > 0
        || (this.isPlayer && ((typeof cheatInvincible !== 'undefined' && cheatInvincible) || (typeof isSettingsOpen === 'function' && isSettingsOpen()) || (typeof isPlacementMode !== 'undefined' && isPlacementMode)))) {
        return false;
    }
    if (!this.inkedSegments) this.inkedSegments = [];

    while (this.inkedSegments.length < this.nodes.length) {
        this.inkedSegments.push(_createInkSlot());
    }

    const slot = this.inkedSegments[segIdx];
    if (!slot.active || slot.dissolveTimer > 0) {
        let variant = (segIdx * 5 + Math.floor(Math.random() * 6)) % 6;
        const prevSlot = segIdx > 0 ? this.inkedSegments[segIdx - 1] : null;
        if (prevSlot && prevSlot.active && prevSlot.variant === variant) {
            variant = (variant + 1 + Math.floor(Math.random() * 5)) % 6;
        }
        slot.variant = variant;
        slot.seed = Math.random();
        slot.angleOffset = (Math.random() - 0.5) * 0.90;

        // Determine lateral slide-off direction from impact side relative to segment spine
        const node = this.nodes[segIdx];
        const prev = segIdx > 0 ? this.nodes[segIdx - 1] : null;
        let fx = Math.cos(this.angle || 0);
        let fy = Math.sin(this.angle || 0);
        if (prev && node) {
            const dx = prev.x - node.x;
            const dy = prev.y - node.y;
            const dLen = Math.sqrt(dx * dx + dy * dy);
            if (dLen > 0.001) { fx = dx / dLen; fy = dy / dLen; }
        }
        const nx = -fy, ny = fx;
        if (inkParticle && node) {
            const sideDot = (inkParticle.x - node.x) * nx + (inkParticle.y - node.y) * ny;
            slot.slideDir = (Math.abs(sideDot) > 0.5) ? (sideDot >= 0 ? 1 : -1) : (Math.random() < 0.5 ? -1 : 1);
        } else {
            slot.slideDir = Math.random() < 0.5 ? -1 : 1;
        }
    }

    slot.active = true;
    slot.holdTimer = _INK_HOLD_DURATION;
    slot.dissolveTimer = 0;
    slot.bleedSpawned = false;
    slot.bleedEmittedCount = 0;
    this._hasActiveInk = true;

    // Mirror ink decal onto segment armor plate when this segment is armored
    if (this.segmentArmor && this.segmentArmor[segIdx] && this.segmentArmor[segIdx].hp > 0) {
        this.applyArmorInk(segIdx, inkParticle);
    }

    if (segIdx === 0) {
        const newlyInkedHead = !this.isInked;
        this.isInked = true;
        this.inkedTimer = _INK_HOLD_DURATION + _INK_DISSOLVE_DURATION;

        // DefaultAI immediately drops focus on squids and all other targets when head-inked
        if (!this.isPlayer && !this.isZombie && this.archetype && (this.archetype.id === 'DEFAULT' || this.archetype.id === 'FLANKER')) {
            this.aiTarget = null;
            this.aiState = 0;
            this.isPrimingFlank = false;
            this._cachedThreatsTick = -1;
            if (this.dashWindupTimer > 0) this.dashWindupTimer = 0;
            if (newlyInkedHead) {
                this._inkShakeBaseAngle = this.angle;
                this._inkShakeWanderTimer = 0.45;
            }
        }
    }
    return true;
};

/**
 * Applies a Squid ink splotch to the left or right pectoral flipper.
 * Does NOT trigger head-inked screen blackout; shares the same hold/dissolve lifecycle as spine segments.
 */
Narwhal.prototype.applyFlipperInk = function(side, inkParticle) {
    if (this.isDead || this.isSquid || this.isMothership) return false;
    if (this.invulnTimer > 0 || this.hitGraceTimer > 0 || this.protectionTimer > 0
        || (this.isPlayer && ((typeof cheatInvincible !== 'undefined' && cheatInvincible) || (typeof isSettingsOpen === 'function' && isSettingsOpen()) || (typeof isPlacementMode !== 'undefined' && isPlacementMode)))) {
        return false;
    }
    const key = (side === 'left' || side === -1) ? 'left' : 'right';
    if (typeof this.isFlipperSevered === 'function' && this.isFlipperSevered(key)) return false;
    if (!this.inkedFlippers) {
        this.inkedFlippers = { left: _createInkSlot(), right: _createInkSlot() };
    }
    const slot = this.inkedFlippers[key];
    if (!slot) return false;
    if (!slot.active || slot.dissolveTimer > 0) {
        slot.variant = ((key === 'left' ? 2 : 5) + Math.floor(Math.random() * 6)) % 6;
        slot.seed = Math.random();
        slot.angleOffset = (Math.random() - 0.5) * 0.85;
        slot.slideDir = (key === 'left') ? -1 : 1;
        if (inkParticle) {
            slot.seed = (slot.seed * 0.5) + (Math.abs(Math.sin((inkParticle.x || 0) * 0.03 + (inkParticle.y || 0) * 0.02)) * 0.5);
        }
    }
    slot.active = true;
    slot.holdTimer = _INK_HOLD_DURATION;
    slot.dissolveTimer = 0;
    slot.bleedSpawned = false;
    slot.bleedEmittedCount = 0;
    this._hasActiveInk = true;

    // Mirror ink decal onto flipper armor plate when this flipper is armored
    if (this.flipperArmor && this.flipperArmor[key] && this.flipperArmor[key].hp > 0) {
        this.applyFlipperArmorInk(key, inkParticle);
    }
    return true;
};

/**
 * Applies a Squid ink decal to a specific segment's armor plate.
 */
Narwhal.prototype.applyArmorInk = function(segIdx, inkParticle) {
    if (this.isDead || !Array.isArray(this.segmentArmor) || segIdx < 0 || segIdx >= this.segmentArmor.length) return false;
    if (this.invulnTimer > 0 || this.hitGraceTimer > 0 || this.protectionTimer > 0
        || (this.isPlayer && ((typeof cheatInvincible !== 'undefined' && cheatInvincible) || (typeof isSettingsOpen === 'function' && isSettingsOpen()) || (typeof isPlacementMode !== 'undefined' && isPlacementMode)))) {
        return false;
    }
    const arm = this.segmentArmor[segIdx];
    if (!arm || !(arm.hp > 0)) return false;
    if (!arm.inkSlot) arm.inkSlot = _createInkSlot();
    const slot = arm.inkSlot;
    if (!slot.active || slot.dissolveTimer > 0) {
        slot.variant = (segIdx * 3 + Math.floor(Math.random() * 6)) % 6;
        slot.seed = Math.random();
        slot.angleOffset = (Math.random() - 0.5) * 0.85;
        slot.slideDir = (inkParticle && this.nodes && this.nodes[segIdx])
            ? (((inkParticle.x - this.nodes[segIdx].x) * -Math.sin(this.angle || 0) + (inkParticle.y - this.nodes[segIdx].y) * Math.cos(this.angle || 0)) >= 0 ? 1 : -1)
            : (Math.random() < 0.5 ? -1 : 1);
    }
    slot.active = true;
    slot.holdTimer = _INK_HOLD_DURATION;
    slot.dissolveTimer = 0;
    slot.bleedSpawned = false;
    slot.bleedEmittedCount = 0;
    this._hasActiveArmorInk = true;
    return true;
};

/**
 * Applies a Squid ink decal to a specific flipper's armor plate.
 */
Narwhal.prototype.applyFlipperArmorInk = function(side, inkParticle) {
    if (this.isDead || !this.flipperArmor) return false;
    if (this.invulnTimer > 0 || this.hitGraceTimer > 0 || this.protectionTimer > 0
        || (this.isPlayer && ((typeof cheatInvincible !== 'undefined' && cheatInvincible) || (typeof isSettingsOpen === 'function' && isSettingsOpen()) || (typeof isPlacementMode !== 'undefined' && isPlacementMode)))) {
        return false;
    }
    const key = (side === 'left' || side === -1) ? 'left' : 'right';
    const arm = this.flipperArmor[key];
    if (!arm || !(arm.hp > 0)) return false;
    if (!arm.inkSlot) arm.inkSlot = _createInkSlot();
    const slot = arm.inkSlot;
    if (!slot.active || slot.dissolveTimer > 0) {
        slot.variant = ((key === 'left' ? 1 : 4) + Math.floor(Math.random() * 6)) % 6;
        slot.seed = inkParticle ? Math.abs(Math.sin((inkParticle.x || 0) * 0.03 + (inkParticle.y || 0) * 0.02)) : Math.random();
        slot.angleOffset = (Math.random() - 0.5) * 0.80;
        slot.slideDir = (key === 'left') ? -1 : 1;
    }
    slot.active = true;
    slot.holdTimer = _INK_HOLD_DURATION;
    slot.dissolveTimer = 0;
    slot.bleedSpawned = false;
    slot.bleedEmittedCount = 0;
    this._hasActiveArmorInk = true;
    return true;
};

/**
 * Advances per-segment and per-flipper ink hold timers (4s), slide-off/dissolve animation (1s),
 * and spawns black blood FX upon dissolve completion.
 */
Narwhal.prototype.updateSegmentInk = function(dt) {
    const hasSegArr = Boolean(this.inkedSegments && this.inkedSegments.length > 0);
    const hasFlipObj = Boolean(this.inkedFlippers);
    if (!hasSegArr && !hasFlipObj) {
        this.isInked = false;
        this.inkedTimer = 0;
        this._hasActiveInk = false;
        return;
    }

    const nodeLen = (this.nodes && this.nodes.length) ? this.nodes.length : 0;
    let anyActive = false;

    if (hasSegArr) {
        for (let i = 0; i < this.inkedSegments.length; i++) {
            const slot = this.inkedSegments[i];
            if (!slot) continue;
            if (this.isDead || i >= nodeLen) {
                slot.active = false;
                slot.holdTimer = 0;
                slot.dissolveTimer = 0;
                continue;
            }
            if (!slot.active) continue;

            if (slot.holdTimer > 0) {
                slot.holdTimer -= dt;
                if (slot.holdTimer <= 0) {
                    slot.dissolveTimer = Math.max(1e-5, -slot.holdTimer);
                    slot.holdTimer = 0;
                }
            } else {
                slot.dissolveTimer += dt;
            }

            if (slot.holdTimer <= 0 && slot.dissolveTimer > 0 && !slot.bleedSpawned) {
                const dissolveP = Math.min(1.0, slot.dissolveTimer / _INK_DISSOLVE_DURATION);
                const targetEmitted = Math.min(_INK_DROPLET_TOTAL, Math.floor(dissolveP * _INK_DROPLET_TOTAL + 1e-6));
                let emitted = slot.bleedEmittedCount || 0;
                while (emitted < targetEmitted) {
                    const stepP = (emitted + 1) / _INK_DROPLET_TOTAL;
                    _spawnSegmentInkDroplet(this, i, slot, Math.min(dissolveP, stepP), emitted);
                    emitted++;
                }
                slot.bleedEmittedCount = emitted;
                if (emitted >= _INK_DROPLET_TOTAL) {
                    slot.bleedSpawned = true;
                }
            }

            if (slot.holdTimer <= 0 && slot.dissolveTimer >= _INK_DISSOLVE_DURATION) {
                slot.active = false;
                slot.holdTimer = 0;
                slot.dissolveTimer = 0;
                slot.bleedSpawned = true;
                slot.bleedEmittedCount = _INK_DROPLET_TOTAL;
                continue;
            }

            anyActive = true;
        }
    }

    if (hasFlipObj) {
        for (let fi = 0; fi < 2; fi++) {
            const key = (fi === 0) ? 'left' : 'right';
            const slot = this.inkedFlippers[key];
            if (!slot) continue;
            const severed = (typeof this.isFlipperSevered === 'function') ? this.isFlipperSevered(key) : false;
            if (this.isDead || severed) {
                slot.active = false;
                slot.holdTimer = 0;
                slot.dissolveTimer = 0;
                continue;
            }
            if (!slot.active) continue;

            if (slot.holdTimer > 0) {
                slot.holdTimer -= dt;
                if (slot.holdTimer <= 0) {
                    slot.dissolveTimer = Math.max(1e-5, -slot.holdTimer);
                    slot.holdTimer = 0;
                }
            } else {
                slot.dissolveTimer += dt;
            }

            if (slot.holdTimer <= 0 && slot.dissolveTimer > 0 && !slot.bleedSpawned) {
                const dissolveP = Math.min(1.0, slot.dissolveTimer / _INK_DISSOLVE_DURATION);
                const targetEmitted = Math.min(_INK_DROPLET_TOTAL, Math.floor(dissolveP * _INK_DROPLET_TOTAL + 1e-6));
                let emitted = slot.bleedEmittedCount || 0;
                while (emitted < targetEmitted) {
                    const stepP = (emitted + 1) / _INK_DROPLET_TOTAL;
                    _spawnFlipperInkDroplet(this, key, slot, Math.min(dissolveP, stepP), emitted);
                    emitted++;
                }
                slot.bleedEmittedCount = emitted;
                if (emitted >= _INK_DROPLET_TOTAL) {
                    slot.bleedSpawned = true;
                }
            }

            if (slot.holdTimer <= 0 && slot.dissolveTimer >= _INK_DISSOLVE_DURATION) {
                slot.active = false;
                slot.holdTimer = 0;
                slot.dissolveTimer = 0;
                slot.bleedSpawned = true;
                slot.bleedEmittedCount = _INK_DROPLET_TOTAL;
                continue;
            }

            anyActive = true;
        }
    }

    this._hasActiveInk = anyActive;

    // Advance segment & flipper armor ink decals and hit flashes (zero allocation)
    let anyArmorInk = false;
    if (Array.isArray(this.segmentArmor)) {
        for (let ai = 0; ai < this.segmentArmor.length; ai++) {
            const arm = this.segmentArmor[ai];
            if (!arm) continue;
            if (arm.damageFlash > 0) arm.damageFlash = Math.max(0, arm.damageFlash - dt * 5.0);
            const aSlot = arm.inkSlot;
            if (!aSlot || !aSlot.active) continue;
            if (this.isDead || !(arm.hp > 0)) {
                aSlot.active = false; aSlot.holdTimer = 0; aSlot.dissolveTimer = 0; continue;
            }
            if (aSlot.holdTimer > 0) {
                aSlot.holdTimer -= dt;
                if (aSlot.holdTimer <= 0) { aSlot.dissolveTimer = Math.max(1e-5, -aSlot.holdTimer); aSlot.holdTimer = 0; }
            } else {
                aSlot.dissolveTimer += dt;
            }
            if (aSlot.holdTimer <= 0 && aSlot.dissolveTimer >= _INK_DISSOLVE_DURATION) {
                aSlot.active = false; aSlot.holdTimer = 0; aSlot.dissolveTimer = 0; continue;
            }
            anyArmorInk = true;
        }
    }
    if (this.flipperArmor) {
        for (let fi = 0; fi < 2; fi++) {
            const key = (fi === 0) ? 'left' : 'right';
            const arm = this.flipperArmor[key];
            if (!arm) continue;
            if (arm.damageFlash > 0) arm.damageFlash = Math.max(0, arm.damageFlash - dt * 5.0);
            const aSlot = arm.inkSlot;
            if (!aSlot || !aSlot.active) continue;
            const severed = (typeof this.isFlipperSevered === 'function') ? this.isFlipperSevered(key) : false;
            if (this.isDead || severed || !(arm.hp > 0)) {
                aSlot.active = false; aSlot.holdTimer = 0; aSlot.dissolveTimer = 0; continue;
            }
            if (aSlot.holdTimer > 0) {
                aSlot.holdTimer -= dt;
                if (aSlot.holdTimer <= 0) { aSlot.dissolveTimer = Math.max(1e-5, -aSlot.holdTimer); aSlot.holdTimer = 0; }
            } else {
                aSlot.dissolveTimer += dt;
            }
            if (aSlot.holdTimer <= 0 && aSlot.dissolveTimer >= _INK_DISSOLVE_DURATION) {
                aSlot.active = false; aSlot.holdTimer = 0; aSlot.dissolveTimer = 0; continue;
            }
            anyArmorInk = true;
        }
    }
    this._hasActiveArmorInk = anyArmorInk;

    const headSlot = (hasSegArr && nodeLen > 0) ? this.inkedSegments[0] : null;
    if (headSlot && headSlot.active && !this.isDead) {
        this.isInked = true;
        const dissolveRem = headSlot.holdTimer > 0
            ? _INK_DISSOLVE_DURATION
            : Math.max(0, _INK_DISSOLVE_DURATION - headSlot.dissolveTimer);
        this.inkedTimer = Math.max(0, headSlot.holdTimer + dissolveRem);
    } else {
        this.isInked = false;
        this.inkedTimer = 0;
    }
};

/**
 * Zero-allocation near-miss dodge detector across all gamemodes.
 * Awards stamina and triggers the yellow flashing glow when an actively dodging whale
 * narrowly evades an incoming enemy tusk, fast dodgeball, or flying harpoon.
 */
Narwhal.prototype.checkNearMissDodges = function() {
    if (this.isDead || this.isMothership || this.hitGraceTimer > 0) return false;
    const isDodging = Boolean(this.isDashing || this.isRetracting || this.isRmbDashing || this.isBoosting || this.isRetroBoosting);
    if (!isDodging) return false;

    const myX = this.x || 0;
    const myY = this.y || 0;
    const bodyR = (this.baseWidth || 28) * 0.55;
    let triggered = false;

    // 1. Incoming enemy dashing/fast whale tusks
    if (typeof entities !== 'undefined' && entities && entities.length > 1) {
        const atkThreshold = (typeof sliceSpeedThresholdSetting !== 'undefined') ? sliceSpeedThresholdSetting : 220;
        const atkThreshSq = atkThreshold * atkThreshold;
        const tuskMargin = 42;
        const maxBroad = bodyR + tuskMargin + 96;
        for (let i = 0; i < entities.length; i++) {
            const other = entities[i];
            if (!other || other === this || other.isDead || other.isSquid || other.isMothership) continue;
            if (this.team !== 0 && other.team === this.team) continue;
            const dxBroad = other.x - myX;
            const dyBroad = other.y - myY;
            if (dxBroad > maxBroad || dxBroad < -maxBroad || dyBroad > maxBroad || dyBroad < -maxBroad) continue;
            const oVx = other.vx || 0;
            const oVy = other.vy || 0;
            const isHostileSwing = Boolean(other.isDashing || other.isBoosting || other.isRmbDashing || (oVx * oVx + oVy * oVy >= atkThreshSq));
            if (!isHostileSwing) continue;
            const tusk = (typeof other.getTuskLine === 'function') ? other.getTuskLine() : null;
            if (!tusk || tusk.isDummy) continue;
            const tipDist = (typeof distToSegment === 'function')
                ? distToSegment(myX, myY, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY)
                : Math.sqrt((myX - tusk.tipX) * (myX - tusk.tipX) + (myY - tusk.tipY) * (myY - tusk.tipY));
            if (tipDist > bodyR && tipDist <= bodyR + tuskMargin) {
                if (this.triggerNearMissDodge(other, 25, 0.50)) {
                    triggered = true;
                }
            }
        }
    }

    // 2. Incoming hostile fast dodgeballs
    if (typeof dodgeballs !== 'undefined' && dodgeballs && dodgeballs.length > 0) {
        const ballMargin = 48;
        const minBallSpdSq = 220 * 220;
        for (let i = 0; i < dodgeballs.length; i++) {
            const ball = dodgeballs[i];
            if (!ball || ball.carrier) continue;
            const bVx = ball.vx || 0;
            const bVy = ball.vy || 0;
            if (bVx * bVx + bVy * bVy < minBallSpdSq) continue;
            const isOwnThrow = (ball.thrower === this && !ball.canCounterKillThrower);
            if (isOwnThrow) continue;
            const isEnemyBall = (ball.team !== this.team || ball.team === 0 || ball.isSpeedBall || ball.speedBall);
            if (!isEnemyBall) continue;
            const hitR = bodyR + (ball.radius || 12);
            const outerR = hitR + ballMargin;
            const dx = ball.x - myX;
            const dy = ball.y - myY;
            if (dx > outerR || dx < -outerR || dy > outerR || dy < -outerR) continue;
            const dSq = dx * dx + dy * dy;
            if (dSq > hitR * hitR && dSq <= outerR * outerR) {
                if (this.triggerNearMissDodge(ball, 25, 0.50)) {
                    triggered = true;
                }
            }
        }
    }

    // 3. Incoming hostile flying harpoons
    const projs = (typeof projectileManager !== 'undefined' && projectileManager && projectileManager.projectiles) ? projectileManager.projectiles : null;
    if (projs && projs.length > 0) {
        const harpMargin = 44;
        const hitR = bodyR + 8;
        const outerR = hitR + harpMargin;
        for (let i = 0; i < projs.length; i++) {
            const p = projs[i];
            if (!p || p.isDocked || p.state !== 'FLYING' || p.shooter === this) continue;
            if (this.team !== 0 && p.shooter && p.shooter.team === this.team) continue;
            const dx = p.x - myX;
            const dy = p.y - myY;
            if (dx > outerR || dx < -outerR || dy > outerR || dy < -outerR) continue;
            const dSq = dx * dx + dy * dy;
            if (dSq > hitR * hitR && dSq <= outerR * outerR) {
                if (this.triggerNearMissDodge(p, 25, 0.50)) {
                    triggered = true;
                }
            }
        }
    }

    return triggered;
};

