/**
 * js/naval/mine_blast.js
 * Mine blast raycast shielding, whale severing, capsule math, and NavalExplosionFX.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else {
        const m = factory();
        root.getCapsulePoints = m.getCapsulePoints;
        root.checkObstacleShielding = m.checkObstacleShielding;
        root.checkRaisedShieldBlastBlock = m.checkRaisedShieldBlastBlock;
        root.severWhaleFromBlast = m.severWhaleFromBlast;
        root.NavalExplosionFX = m.NavalExplosionFX;
        root.executeNavalMineBlast = m.executeNavalMineBlast;
        root.lerpRgbColor = m.lerpRgbColor;
    }
}(typeof self !== 'undefined' ? self : this, function () {
    // Reusable static arrays and helper for zero-allocation rotated capsule polygon generation
    const _capsulePoints = new Array(20);
    const _innerHolePoints = new Array(20);

    function getCapsulePoints(cx, cy, ux, uy, nx, ny, hL, R, out) {
        const c2x = cx + ux * hL;
        const c2y = cy + uy * hL;
        const c1x = cx - ux * hL;
        const c1y = cy - uy * hL;
        const d = 0.7071 * R;

        out[0]  = c2x + nx * R;           out[1]  = c2y + ny * R;
        out[2]  = c2x + (nx + ux) * d;    out[3]  = c2y + (ny + uy) * d;
        out[4]  = c2x + ux * R;           out[5]  = c2y + uy * R;
        out[6]  = c2x + (-nx + ux) * d;   out[7]  = c2y + (-ny + uy) * d;
        out[8]  = c2x - nx * R;           out[9]  = c2y - ny * R;
        out[10] = c1x - nx * R;           out[11] = c1y - ny * R;
        out[12] = c1x + (-nx - ux) * d;   out[13] = c1y + (-ny - uy) * d;
        out[14] = c1x - ux * R;           out[15] = c1y - uy * R;
        out[16] = c1x + (nx - ux) * d;    out[17] = c1y + (ny - uy) * d;
        out[18] = c1x + nx * R;           out[19] = c1y + ny * R;
        return out;
    }

    // Helper: Raycast check verifying if any solid obstacle blocks the blast line-of-sight
    function checkObstacleShielding(ox, oy, tx, ty) {
        if (typeof obstacles === 'undefined' || !obstacles || obstacles.length === 0) return false;
        const maxDist = Math.sqrt((tx - ox) * (tx - ox) + (ty - oy) * (ty - oy));
        if (maxDist < 10) return false;

        const midX = (ox + tx) * 0.5;
        const midY = (oy + ty) * 0.5;
        const nearby = (typeof getNearbyObstacles === 'function' && typeof obstacleIndex !== 'undefined' && obstacleIndex && typeof obstacleIndexedList !== 'undefined' && obstacleIndexedList.length === obstacles.length)
            ? getNearbyObstacles(midX, midY, maxDist * 0.55 + 80)
            : obstacles;

        for (let i = 0; i < nearby.length; i++) {
            const obs = nearby[i];
            const obsRadius = (obs.radius || 50) * 0.88;
            const dToSeg = distToSegment(obs.x, obs.y, ox, oy, tx, ty);
            if (dToSeg < obsRadius) {
                // Ensure obstacle lies between origin and target (not past endpoints)
                const dOrigin = Math.sqrt((obs.x - ox) * (obs.x - ox) + (obs.y - oy) * (obs.y - oy));
                const dTarget = Math.sqrt((obs.x - tx) * (obs.x - tx) + (obs.y - ty) * (obs.y - ty));
                if (dOrigin < maxDist && dTarget < maxDist) {
                    return true;
                }
            }
        }
        return false;
    }

    // Helper: Blast segment severance execution on a whale
    function severWhaleFromBlast(victim, cutIndex, blastAngle, forceMag) {
        if (!victim || victim.isDead || !victim.nodes || victim.nodes.length < 2) return;
        if (victim.isSquid) {
            const blastAttacker = { angle: blastAngle, isBlastAttacker: true, blastForce: forceMag || 200 };
            if (cutIndex <= 1 && typeof killSquidWithTusk === 'function') {
                killSquidWithTusk(victim, blastAttacker);
            } else if (typeof sliceSquidMantle === 'function') {
                const mantleIdx = Math.max(0, cutIndex - 1);
                sliceSquidMantle(victim, mantleIdx, blastAttacker);
            }
            return;
        }

        const totalNodes = victim.nodes.length;
        const splitIdx = Math.max(2, Math.min(totalNodes - 1, cutIndex));
        const frontNodes = victim.nodes.slice(0, splitIdx);
        const backNodes = victim.nodes.slice(splitIdx);
        const isFatal = (cutIndex <= 2 || frontNodes.length < 3 || splitIdx >= totalNodes - 1);
        const hadTailBeforeCut = (victim.isHealing === 0 && !victim.hasPermanentStump);

        // Emit explosive sparks and blood droplets at severance point
        const cutNode = victim.nodes[splitIdx] || victim.nodes[victim.nodes.length - 1];
        if (cutNode && typeof bloodDroplets !== 'undefined') {
            const bloodCount = isFatal ? 24 : 14;
            const dropColor = victim.isRobo ? '#171717' : (victim.color || '#ef4444');
            for (let b = 0; b < bloodCount; b++) {
                const bAng = blastAngle + (Math.random() - 0.5) * 1.5;
                const bSpd = 120 + Math.random() * 260;
                if (typeof getPooledBloodDroplet === 'function') {
                    bloodDroplets.push(getPooledBloodDroplet(cutNode.x, cutNode.y, Math.cos(bAng) * bSpd, Math.sin(bAng) * bSpd, dropColor));
                } else if (typeof BloodDroplet === 'function') {
                    bloodDroplets.push(new BloodDroplet(cutNode.x, cutNode.y, Math.cos(bAng) * bSpd, Math.sin(bAng) * bSpd, dropColor));
                }
            }
        }

        // Calculate XP orbs dropped by killed whale or severed segments
        const totalXp = (typeof calculateSeveredPartXpOrbs === 'function')
            ? calculateSeveredPartXpOrbs(victim, isFatal ? totalNodes : backNodes.length, totalNodes)
            : Math.max(1, Math.round(10 * ((isFatal ? totalNodes : backNodes.length) / totalNodes)));

        // Immediate hydrodynamic blast expulsion of XP orbs into the water
        const immediateBlastXp = Math.max(1, Math.round(totalXp * 0.40));
        if (cutNode && typeof XpOrb === 'function' && typeof xpOrbs !== 'undefined' && immediateBlastXp > 0) {
            for (let i = 0; i < immediateBlastXp; i++) {
                const spreadAngle = blastAngle + (Math.random() - 0.5) * 1.5;
                const speed = 90 + Math.random() * 180;
                const orb = new XpOrb(
                    cutNode.x + (Math.random() - 0.5) * 16,
                    cutNode.y + (Math.random() - 0.5) * 16,
                    Math.cos(spreadAngle) * speed + (victim.vx || 0) * 0.3,
                    Math.sin(spreadAngle) * speed + (victim.vy || 0) * 0.3,
                    1,
                    true
                );
                orb.clumpTimer = 0.5;
                orb.spreadTimer = 1.5;
                xpOrbs.push(orb);
            }
        }

        if (isFatal) {
            victim.health = 0;
            victim.die();

            if (typeof SeveredPart === 'function' && typeof ragdollPieces !== 'undefined') {
                const flingVx = Math.cos(blastAngle) * forceMag * 1.25;
                const flingVy = Math.sin(blastAngle) * forceMag * 1.25;

                const remainingCorpseXp = Math.max(1, totalXp - immediateBlastXp);
                const frontRatio = frontNodes.length / totalNodes;
                const headXp = (backNodes.length >= 1)
                    ? Math.max(1, Math.round(remainingCorpseXp * frontRatio))
                    : remainingCorpseXp;
                const tailXp = (backNodes.length >= 1)
                    ? Math.max(1, remainingCorpseXp - headXp)
                    : 0;

                const finIdx = (typeof finSegmentIndex !== 'undefined') ? Math.max(0, Math.round(finSegmentIndex)) : 2;
                const headHasFins = finIdx >= 0 && finIdx < frontNodes.length;
                const tailHasFins = backNodes.length > 0 && finIdx >= frontNodes.length && (finIdx - frontNodes.length) < backNodes.length;
                const headFinNodeIdx = headHasFins ? finIdx : -1;
                const tailFinNodeIdx = tailHasFins ? (finIdx - frontNodes.length) : -1;

                const headPart = new SeveredPart(
                    frontNodes,
                    victim.color,
                    { x: victim.vx + flingVx, y: victim.vy + flingVy },
                    (Math.random() - 0.5) * 5.0,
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
                    (typeof cloneVisualVariantForPart === 'function') ? cloneVisualVariantForPart(victim, true) : null,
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
                headPart.xpOrbCount = headXp;
                ragdollPieces.push(headPart);

                if (victim.isPlayer && typeof playerHeadRagdoll !== 'undefined') {
                    playerHeadRagdoll = headPart;
                }

                if (backNodes.length >= 1) {
                    const tailPart = new SeveredPart(
                        backNodes,
                        victim.color,
                        { x: victim.vx + flingVx * 1.1, y: victim.vy + flingVy * 1.1 },
                        (Math.random() - 0.5) * 6.0,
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
                        (typeof cloneVisualVariantForPart === 'function') ? cloneVisualVariantForPart(victim, false, splitIdx) : null,
                        tailHasFins,
                        false,
                        tailFinNodeIdx
                    );
                    tailPart.ownerWhale = victim;
                    tailPart.ownerName = victim.name;
                    tailPart.team = victim.team;
                    tailPart.isRobo = victim.isRobo;
                    tailPart.isPlayer = victim.isPlayer;
                    tailPart.xpOrbCount = tailXp;
                    if (!hadTailBeforeCut && victim.stumpGibProfile) {
                        tailPart.backGibProfile = victim.stumpGibProfile;
                    }
                    ragdollPieces.push(tailPart);
                }
            }

            if (typeof GameEvents !== 'undefined') {
                GameEvents.emit('whale:killed', { attacker: null, victim, isHeadshot: false });
            }
        } else {
            // Survives blast with rear segments severed and flung
            victim.nodes = frontNodes;
            victim.isHealing = 1;
            if (typeof victim.triggerReflexBlink === 'function') victim.triggerReflexBlink(0.3);
            victim.recalculateNodeRadii();
            victim.protectionTimer = Math.max(victim.protectionTimer || 0, 0.40);
            if (typeof victim.maxHealth === 'number' && victim.health > 1) {
                victim.health = Math.max(1, victim.health - 1);
            }

            const cutFraction = backNodes.length / totalNodes;
            victim.totalXpConsumed = Math.max(0, Math.round((victim.totalXpConsumed || 0) * (1.0 - cutFraction)));

            if (typeof SeveredPart === 'function' && typeof ragdollPieces !== 'undefined' && backNodes.length >= 1) {
                const finIdxNF = (typeof finSegmentIndex !== 'undefined') ? Math.max(0, Math.round(finSegmentIndex)) : 2;
                const tailHasFinsNF = finIdxNF >= frontNodes.length && (finIdxNF - frontNodes.length) < backNodes.length;
                const tailFinNodeIdxNF = tailHasFinsNF ? (finIdxNF - frontNodes.length) : -1;
                const tailFlingVx = Math.cos(blastAngle) * (forceMag * 1.2);
                const tailFlingVy = Math.sin(blastAngle) * (forceMag * 1.2);
                const severedTail = new SeveredPart(
                    backNodes,
                    victim.color,
                    { x: victim.vx + tailFlingVx, y: victim.vy + tailFlingVy },
                    (Math.random() - 0.5) * 5.5,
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
                    (typeof cloneVisualVariantForPart === 'function') ? cloneVisualVariantForPart(victim, false, splitIdx) : null,
                    tailHasFinsNF,
                    false,
                    tailFinNodeIdxNF
                );
                severedTail.ownerWhale = victim;
                severedTail.ownerName = victim.name;
                severedTail.team = victim.team;
                severedTail.isRobo = victim.isRobo;
                severedTail.isPlayer = victim.isPlayer;
                severedTail.xpOrbCount = Math.max(1, totalXp - immediateBlastXp);
                if (!hadTailBeforeCut && victim.stumpGibProfile) {
                    severedTail.backGibProfile = victim.stumpGibProfile;
                }
                victim.stumpGibProfile = null;
                ragdollPieces.push(severedTail);
            }
        }
    }

    class NavalExplosionFX {
        constructor(x, y, maxRadius = 680) {
            this.x = x;
            this.y = y;
            this.maxRadius = maxRadius;
            this.life = 1.35;
            this.maxLife = 1.35;
            this.isNavalExplosion = true;
            this.puffs = [];
            for (let i = 0; i < 24; i++) {
                const ang = (i / 24) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
                const dist = 50 + Math.random() * 220;
                const size = 36 + Math.random() * 54;
                this.puffs.push({
                    ang,
                    targetDist: dist,
                    size,
                    color: (i % 3 === 0) ? 0x0f172a : (i % 3 === 1 ? 0x1e293b : 0x334155),
                    colorHex: (i % 3 === 0) ? '#0f172a' : (i % 3 === 1 ? '#1e293b' : '#334155'),
                    x: 0,
                    y: 0
                });
            }
            this.sparks = [];
            for (let s = 0; s < 36; s++) {
                const sAng = Math.random() * Math.PI * 2;
                const sSpd = 240 + Math.random() * 580;
                this.sparks.push({
                    x: 0,
                    y: 0,
                    vx: Math.cos(sAng) * sSpd,
                    vy: Math.sin(sAng) * sSpd,
                    color: (s % 3 === 0) ? 0xffffff : (s % 3 === 1 ? 0xe0f2fe : 0x38bdf8),
                    colorHex: (s % 3 === 0) ? '#ffffff' : (s % 3 === 1 ? '#e0f2fe' : '#38bdf8'),
                    len: 16 + Math.random() * 24
                });
            }
        }

        update(dt) {
            this.life -= dt;
            const progress = Math.max(0, Math.min(1.0, 1.0 - (this.life / this.maxLife)));
            for (let i = 0; i < this.puffs.length; i++) {
                const p = this.puffs[i];
                const d = p.targetDist * Math.sin(progress * Math.PI * 0.5);
                p.x = Math.cos(p.ang) * d;
                p.y = Math.sin(p.ang) * d;
            }
            const drag = Math.pow(0.86, dt * 60);
            for (let s = 0; s < this.sparks.length; s++) {
                const spk = this.sparks[s];
                spk.x += spk.vx * dt;
                spk.y += spk.vy * dt;
                spk.vx *= drag;
                spk.vy *= drag;
            }
        }

        drawPixi(g) {
            if (this.life <= 0) return;
            const progress = Math.max(0, Math.min(1.0, 1.0 - (this.life / this.maxLife)));

            // 1. Concentric Expanding Water Shockwave Ripple Rings
            const shockRadius = this.maxRadius * Math.pow(progress, 0.65);
            const shockAlpha = Math.max(0, (1.0 - progress) * 0.95);
            if (shockAlpha > 0.01) {
                // Outer cyan-white shockwave crest
                g.lineStyle(Math.max(3.0, 22 * (1.0 - progress)), 0xe0f2fe, shockAlpha);
                g.drawCircle(this.x, this.y, shockRadius);

                // Secondary inner refraction ripple
                if (shockRadius > 35) {
                    g.lineStyle(Math.max(2.0, 11 * (1.0 - progress)), 0x38bdf8, shockAlpha * 0.65);
                    g.drawCircle(this.x, this.y, shockRadius * 0.72);
                }
                // Tertiary faint outer wash
                if (shockRadius > 60) {
                    g.lineStyle(Math.max(1.2, 6 * (1.0 - progress)), 0x0284c7, shockAlpha * 0.40);
                    g.drawCircle(this.x, this.y, shockRadius * 0.45);
                }
            }

            // 2. Billowing Cavitation Smoke / Silt Plumes
            const puffAlpha = Math.max(0, Math.sin(progress * Math.PI) * 0.75);
            if (puffAlpha > 0.01) {
                g.lineStyle(0);
                for (let i = 0; i < this.puffs.length; i++) {
                    const p = this.puffs[i];
                    g.beginFill(p.color, puffAlpha * 0.70);
                    g.drawCircle(this.x + p.x, this.y + p.y, p.size * (0.8 + 0.45 * progress));
                    g.endFill();
                }
            }

            // 3. Hydrodynamic Cavitation Flash & Shock Bloom (NO orange/yellow fire)
            if (progress < 0.38) {
                const flashT = progress / 0.38;
                const flashRadius = 155 * Math.sin(flashT * Math.PI * 0.5);
                const flashAlpha = Math.max(0, 1.0 - flashT);

                g.lineStyle(0);
                // Outer ethereal cyan water shockwave wash
                g.beginFill(0x38bdf8, flashAlpha * 0.40);
                g.drawCircle(this.x, this.y, flashRadius * 1.15);
                g.endFill();

                // Mid luminous ice-white cavitation core
                g.beginFill(0xe0f2fe, flashAlpha * 0.75);
                g.drawCircle(this.x, this.y, flashRadius * 0.68);
                g.endFill();

                // Blinding white-hot burst epicenter
                g.beginFill(0xffffff, flashAlpha * 0.95);
                g.drawCircle(this.x, this.y, flashRadius * 0.36);
                g.endFill();
            }

            // 4. Glowing Shrapnel / Embers
            const spkAlpha = Math.max(0, (1.0 - progress) * 0.95);
            if (spkAlpha > 0.01) {
                for (let s = 0; s < this.sparks.length; s++) {
                    const spk = this.sparks[s];
                    const spd = Math.sqrt((spk.vx) * (spk.vx) + (spk.vy) * (spk.vy));
                    if (spd > 5) {
                        const dirX = spk.vx / spd;
                        const dirY = spk.vy / spd;
                        g.lineStyle(Math.max(1.5, 3.2 * (1.0 - progress)), spk.color, spkAlpha);
                        g.moveTo(this.x + spk.x, this.y + spk.y);
                        g.lineTo(this.x + spk.x - dirX * spk.len, this.y + spk.y - dirY * spk.len);
                    }
                }
            }
        }
    }

    /**
     * Checks whether a living target has a raised, non-bashing shield positioned between
     * the blast origin (blastX, blastY) and the bearer.
     */
    function checkRaisedShieldBlastBlock(blastX, blastY, target) {
        if (!target || target.isDead || target.isShieldBashing) return null;
        const shd = target.heldShield || null;
        if (!shd || shd.isBroken || shd.isDead || shd.isBashing) return null;
        const dx = blastX - target.x;
        const dy = blastY - target.y;
        const dLen = Math.sqrt(dx * dx + dy * dy);
        if (dLen < 0.001) return null;
        const nx = (typeof shd.normalX === 'number' && Number.isFinite(shd.normalX)) ? shd.normalX : Math.cos(target.angle || 0);
        const ny = (typeof shd.normalY === 'number' && Number.isFinite(shd.normalY)) ? shd.normalY : Math.sin(target.angle || 0);
        const dot = (dx / dLen) * nx + (dy / dLen) * ny;
        return (dot > 0.25) ? shd : null;
    }

    function _applyBlastArmorSplit(target, segIdx, dmgSeg, proximity) {
        if (!target || !(dmgSeg > 0)) return 0;
        const hasSegArmor = (typeof target.hasSegmentArmor === 'function')
            ? target.hasSegmentArmor(segIdx)
            : Boolean(target.segmentArmor && target.segmentArmor[segIdx] && target.segmentArmor[segIdx].hp > 0);
        if (!hasSegArmor) return dmgSeg;
        const p = Math.max(0, Math.min(1, Number(proximity) || 0));
        // Absorption ratio r in [0.30, 0.60]: closer blast penetrates more (0.30), outer edge absorbs more (0.60)
        const absorbRatio = Math.max(0.30, Math.min(0.60, 0.60 - 0.30 * p));
        const protDmg = absorbRatio * dmgSeg;
        let fleshDmg = (1.0 - absorbRatio) * dmgSeg;
        if (typeof _applyArmorHitDamage === 'function') {
            const aRes = _applyArmorHitDamage(target, segIdx, protDmg, 1.0, 1.0);
            if (aRes && aRes.overflow > 0) fleshDmg += aRes.overflow;
        } else if (typeof target.applySegmentArmorDamage === 'function') {
            const aRes = target.applySegmentArmorDamage(segIdx, protDmg, 1.0);
            if (aRes && aRes.overflow > 0) fleshDmg += aRes.overflow;
        } else if (target.segmentArmor && target.segmentArmor[segIdx]) {
            const slot = target.segmentArmor[segIdx];
            const prevHp = Math.max(0, slot.hp || 0);
            slot.hp = Math.max(0, prevHp - protDmg);
            slot.wearRatio = slot.maxHp > 0 ? Math.max(0, Math.min(1, 1 - slot.hp / slot.maxHp)) : 1;
            slot.damageFlash = 1.0;
            if (protDmg > prevHp) fleshDmg += (protDmg - prevHp);
        }
        return fleshDmg;
    }

    function executeNavalMineBlast(x, y, opts = {}) {
        const powerScale = (typeof opts.powerScale === 'number' && Number.isFinite(opts.powerScale)) ? Math.max(0.05, opts.powerScale) : 1.0;
        const baseRadius = (typeof NAVAL_MINE_BLAST_RADIUS !== 'undefined') ? NAVAL_MINE_BLAST_RADIUS : 680;
        const blastRadius = (typeof opts.blastRadius === 'number' && Number.isFinite(opts.blastRadius))
            ? opts.blastRadius
            : (baseRadius * powerScale);
        const anchorX = (opts.anchorX !== undefined) ? opts.anchorX : null;
        const anchorY = (opts.anchorY !== undefined) ? opts.anchorY : null;
        const emitShrapnel = Boolean(opts.emitShrapnel);
        const noKillEntity = opts.noKillEntity || null;
        const throwerTeam = (opts.throwerTeam !== undefined)
            ? (opts.throwerTeam || 0)
            : (noKillEntity ? (noKillEntity.team || 0) : 0);
        const dazeRadius = (typeof opts.dazeRadius === 'number' && Number.isFinite(opts.dazeRadius) && opts.dazeRadius > blastRadius)
            ? opts.dazeRadius
            : blastRadius;
        const maxDaze = (typeof opts.maxDaze === 'number' && Number.isFinite(opts.maxDaze))
            ? opts.maxDaze
            : (30 * powerScale);

        // 1. Hardware-Accelerated WebGL Shockwave Water Ripple
        if (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.overlayManager) {
            if (typeof rendererPixi.overlayManager.triggerShockwave === 'function') {
                rendererPixi.overlayManager.triggerShockwave(x, y, 48 * powerScale, 180 * powerScale, 650 * powerScale, 750 * powerScale, true);
            }
        }

        // 2. Distance-Based Camera Screen Shake
        let playerDist = 9999;
        if (typeof player !== 'undefined' && player && !player.isDead) {
            playerDist = Math.sqrt((player.x - x) * (player.x - x) + (player.y - y) * (player.y - y));
        }
        const maxShakeDist = blastRadius * 2.5;
        if (playerDist < maxShakeDist) {
            const shakeNorm = Math.max(0.18, 1.0 - playerDist / maxShakeDist);
            const intensity = 5.2 * powerScale * Math.pow(shakeNorm, 1.2);
            const shakeDur = Math.max(0.28, 0.85 * Math.sqrt(powerScale));
            if (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.viewportManager) {
                if (typeof rendererPixi.viewportManager.triggerShake === 'function') {
                    rendererPixi.viewportManager.triggerShake(intensity, shakeDur, true);
                }
            }
            if (typeof triggerScreenShake === 'function') {
                triggerScreenShake(intensity, shakeDur);
            }
        }

        // 3. Audio Detonation
        if (typeof sfx !== 'undefined' && sfx && typeof sfx.playNavalMineExplosion === 'function') {
            sfx.playNavalMineExplosion(x, y);
        }

        // 4. Dedicated Hardware-Accelerated Naval Explosion FX (scaled by blastRadius)
        if (typeof particles !== 'undefined') {
            const fx = new NavalExplosionFX(x, y, blastRadius);
            fx.powerScale = powerScale;
            if (powerScale !== 1.0) {
                for (let i = 0; i < fx.puffs.length; i++) {
                    fx.puffs[i].targetDist *= powerScale;
                    fx.puffs[i].size *= (0.55 + 0.45 * powerScale);
                }
                for (let s = 0; s < fx.sparks.length; s++) {
                    fx.sparks[s].vx *= (0.5 + 0.5 * powerScale);
                    fx.sparks[s].vy *= (0.5 + 0.5 * powerScale);
                    fx.sparks[s].len *= (0.55 + 0.45 * powerScale);
                }
            }
            particles.push(fx);
        }

        // 4b. Shrapnel FX Burst (Mini Mine & scaled blast variants)
        if (emitShrapnel && typeof spawnShrapnelFX === 'function') {
            spawnShrapnelFX(x, y, Math.max(10, Math.round(22 * (0.65 + 0.35 * powerScale))), powerScale);
        }

        // 4c. Dense Boiling Cavitation Foam Bubbles
        if (typeof BubbleParticle === 'function' && typeof bubbleParticles !== 'undefined') {
            const bubCount = Math.max(12, Math.round(45 * powerScale));
            for (let b = 0; b < bubCount; b++) {
                const bAng = Math.random() * Math.PI * 2;
                const bSpd = (140 + Math.random() * 420) * (0.55 + 0.45 * powerScale);
                const bub = new BubbleParticle(
                    x + Math.cos(bAng) * (15 + Math.random() * 25) * powerScale,
                    y + Math.sin(bAng) * (15 + Math.random() * 25) * powerScale,
                    Math.cos(bAng) * bSpd,
                    Math.sin(bAng) * bSpd,
                    500 * powerScale
                );
                bubbleParticles.push(bub);
            }
        }

        // 4d. Deep Sea Silt & Sediment Cloud
        if (typeof spawnSiltBurst === 'function') {
            spawnSiltBurst(x, y, Math.max(12, Math.round(45 * powerScale)), null, Math.PI * 2, 2.0 * powerScale, true, 0, 0);
            if (anchorX && anchorY) {
                spawnSiltBurst(anchorX, anchorY, Math.max(8, Math.round(20 * powerScale)), null, Math.PI * 2, 1.3 * powerScale, true, 0, 0);
            }
        }

        // 5. Blast Force, Dynamic Per-Segment HP Damage, Severing & Daze Radius Physics
        const segDmgMin = 12 * powerScale;
        const segDmgMax = 180 * powerScale;
        const segDmgGamma = 1.25;
        if (typeof entities !== 'undefined' && entities) {
            for (let i = 0; i < entities.length; i++) {
                const target = entities[i];
                if (!target || target.isDead) continue;

                const d = Math.sqrt((target.x - x) * (target.x - x) + (target.y - y) * (target.y - y));
                const maxBodyPad = (target.nodes && target.nodes.length > 0)
                    ? Math.min(360, target.nodes.length * (target.segmentDist || 12) + 40)
                    : 0;
                if (d > dazeRadius + maxBodyPad) continue;

                const isImmuneInvuln = Boolean(
                    target.invulnTimer > 0
                    || target.hitGraceTimer > 0
                    || target.protectionTimer > 0
                    || (target.isPlayer && (
                        (typeof cheatInvincible !== 'undefined' && cheatInvincible)
                        || (typeof isSettingsOpen === 'function' && isSettingsOpen())
                        || (typeof isPlacementMode !== 'undefined' && isPlacementMode)
                    ))
                );
                if (isImmuneInvuln) continue;

                const isImmuneThrower = Boolean(noKillEntity && target === noKillEntity);
                const isImmuneTeammate = Boolean(throwerTeam !== 0 && (target.team || 0) === throwerTeam);
                const isImmuneInLove = Boolean(noKillEntity && typeof areInLoveProtected === 'function' && areInLoveProtected(noKillEntity, target));
                const isImmune = isImmuneThrower || isImmuneTeammate || isImmuneInLove;
                const isShielded = checkObstacleShielding(x, y, target.x, target.y);
                const raisedBlockShield = (!isShielded && !isImmune) ? checkRaisedShieldBlastBlock(x, y, target) : null;
                const shieldCfg = (typeof SHIELD_CONFIG !== 'undefined' && SHIELD_CONFIG) ? SHIELD_CONFIG : null;
                const blastShieldForceMult = (shieldCfg && shieldCfg.blastForceMult > 0) ? shieldCfg.blastForceMult : 0.30;
                const blastShieldDazeMult = (shieldCfg && shieldCfg.blastDazeMult > 0) ? shieldCfg.blastDazeMult : 0.25;

                // Outer daze ring (beyond blastRadius, inside dazeRadius)
                if (d > blastRadius) {
                    if (d <= dazeRadius && !isShielded && !isImmune && maxDaze > 0) {
                        const dazeFalloff = Math.max(0, 1.0 - (d / dazeRadius));
                        const dazeScale = raisedBlockShield ? blastShieldDazeMult : 1.0;
                        const dazeAmt = Math.round(maxDaze * dazeFalloff * dazeScale);
                        if (dazeAmt > 0) {
                            if (typeof target.addDazeHit === 'function') target.addDazeHit(dazeAmt);
                            else if (typeof target.addDaze === 'function') target.addDaze(dazeAmt * 0.80);
                        }
                    }
                    // Allow whales whose tail segments extend inside blastRadius to still receive partial segment damage
                    if (isImmune || target.isSquid || !target.nodes || target.nodes.length === 0) {
                        continue;
                    }
                    if (raisedBlockShield && !target.isStaminaExhausted) {
                        continue;
                    }
                    let tailDepletedIdx = -1;
                    let tailHitAny = false;
                    for (let n = 0; n < target.nodes.length; n++) {
                        const node = target.nodes[n];
                        if (!node) continue;
                        const dSeg = Math.sqrt((node.x - x) * (node.x - x) + (node.y - y) * (node.y - y));
                        if (dSeg > blastRadius) continue;
                        if (checkObstacleShielding(x, y, node.x, node.y)) continue;
                        const pSeg = Math.max(0, Math.min(1, 1.0 - (dSeg / blastRadius)));
                        const dmgSeg = segDmgMin + (segDmgMax - segDmgMin) * Math.pow(pSeg, segDmgGamma);
                        const fleshDmg = _applyBlastArmorSplit(target, n, dmgSeg, pSeg);
                        let depleted = false;
                        if (fleshDmg > 0) {
                            if (typeof target.applySegmentDamage === 'function') {
                                const res = target.applySegmentDamage(n, fleshDmg);
                                depleted = Boolean(res && res.depleted);
                            } else {
                                const maxHp = (typeof node.maxHp === 'number' && node.maxHp > 0) ? node.maxHp : 100;
                                node.maxHp = maxHp;
                                const prevHp = (typeof node.hp === 'number' && Number.isFinite(node.hp)) ? node.hp : maxHp;
                                node.hp = Math.max(0, prevHp - fleshDmg);
                                node.damageFlash = 1.0;
                                depleted = (node.hp <= 0);
                            }
                        }
                        tailHitAny = true;
                        if (depleted && tailDepletedIdx === -1) {
                            tailDepletedIdx = n;
                        }
                    }
                    if (tailHitAny && tailDepletedIdx !== -1) {
                        const tailNode = target.nodes[tailDepletedIdx];
                        const tailAng = Math.atan2((tailNode ? tailNode.y : target.y) - y, (tailNode ? tailNode.x : target.x) - x);
                        const tailForce = 650 * powerScale;
                        severWhaleFromBlast(target, tailDepletedIdx, tailAng, tailForce);
                    }
                    continue;
                }

                const distRatio = d / blastRadius;
                const blastAngle = Math.atan2(target.y - y, target.x - x);

                let forceMag = isShielded
                    ? (420 * powerScale * (1.0 - distRatio) * 0.18)
                    : (1650 * powerScale * (1.0 - distRatio));

                if (raisedBlockShield) {
                    // Taking hits/blasts on raised shields no longer depletes stamina
                    forceMag *= blastShieldForceMult;
                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('shield:blocked', { defender: target, attacker: null, shield: raisedBlockShield, kind: 'blast', staminaDamage: 0, x, y });
                    }
                }

                if (!isImmune) {
                    target.vx += Math.cos(blastAngle) * forceMag;
                    target.vy += Math.sin(blastAngle) * forceMag;
                    if (target.nodes) {
                        for (let n = 0; n < target.nodes.length; n++) {
                            target.nodes[n].vx += Math.cos(blastAngle) * forceMag * 0.45;
                            target.nodes[n].vy += Math.sin(blastAngle) * forceMag * 0.45;
                        }
                    }
                }

                if (isImmune) continue;

                // Directional raised shield splits blast damage: r in [0.30, 0.60] to shield, (1 - r) to flesh
                let shieldFleshMult = 1.0;
                let shieldOverflowPending = 0;
                if (raisedBlockShield) {
                    const pCenter = Math.max(0, Math.min(1, 1.0 - distRatio));
                    const shdAbsorbRatio = Math.max(0.30, Math.min(0.60, 0.60 - 0.30 * pCenter));
                    const dBlastCenter = segDmgMin + (segDmgMax - segDmgMin) * Math.pow(pCenter, segDmgGamma);
                    const shieldProtDmg = shdAbsorbRatio * dBlastCenter;
                    const prevShieldDur = (typeof raisedBlockShield.durability === 'number' && Number.isFinite(raisedBlockShield.durability))
                        ? Math.max(0, raisedBlockShield.durability) : 0;
                    if (typeof raisedBlockShield.applyDurabilityDamage === 'function') {
                        raisedBlockShield.applyDurabilityDamage(shieldProtDmg);
                    }
                    shieldOverflowPending = Math.max(0, shieldProtDmg - prevShieldDur);
                    shieldFleshMult = 1.0 - shdAbsorbRatio;
                    if (!(distRatio < 0.28 && target.isStaminaExhausted)) {
                        const mitDaze = Math.max(1, Math.round(maxDaze * Math.max(0.25, 1.0 - d / dazeRadius) * blastShieldDazeMult));
                        if (typeof target.addDazeHit === 'function') target.addDazeHit(mitDaze);
                        else if (typeof target.addDaze === 'function') target.addDaze(mitDaze * 0.80);
                    }
                }

                // Squids keep existing mantle/lethal blast handling
                if (target.isSquid) {
                    if (isShielded || raisedBlockShield) continue;
                    if (distRatio < 0.28) {
                        severWhaleFromBlast(target, 2, blastAngle, forceMag);
                    } else if (distRatio < 0.65) {
                        const cutIdx = Math.max(3, Math.floor((target.nodes ? target.nodes.length : 6) * 0.52));
                        severWhaleFromBlast(target, cutIdx, blastAngle, forceMag);
                    } else {
                        if (target.nodes && target.nodes.length > 6 && Math.random() < 0.40) {
                            severWhaleFromBlast(target, target.nodes.length - 1, blastAngle, forceMag * 0.6);
                        } else {
                            const dazeAmt = Math.max(1, Math.round(maxDaze * Math.max(0.25, 1.0 - d / dazeRadius)));
                            if (typeof target.addDazeHit === 'function') target.addDazeHit(dazeAmt);
                            else if (typeof target.addDaze === 'function') target.addDaze(dazeAmt * 0.80);
                        }
                    }
                    continue;
                }

                // Dynamic per-segment HP damage (100 HP baseline) — sever ONLY when a segment drops to <= 0 HP
                if (target.nodes && target.nodes.length > 0) {
                    let earliestDepletedIdx = -1;
                    let anyUnshieldedSegHit = false;
                    for (let n = 0; n < target.nodes.length; n++) {
                        const node = target.nodes[n];
                        if (!node) continue;
                        const dSeg = Math.sqrt((node.x - x) * (node.x - x) + (node.y - y) * (node.y - y));
                        if (dSeg > blastRadius) continue;
                        if (checkObstacleShielding(x, y, node.x, node.y)) continue;

                        anyUnshieldedSegHit = true;
                        const pSeg = Math.max(0, Math.min(1, 1.0 - (dSeg / blastRadius)));
                        const dmgSeg = segDmgMin + (segDmgMax - segDmgMin) * Math.pow(pSeg, segDmgGamma);
                        let effSegDmg = dmgSeg * shieldFleshMult;
                        if (shieldOverflowPending > 0) {
                            effSegDmg += shieldOverflowPending;
                            shieldOverflowPending = 0;
                        }
                        const fleshDmg = _applyBlastArmorSplit(target, n, effSegDmg, pSeg);
                        let depleted = false;
                        if (fleshDmg > 0) {
                            if (typeof target.applySegmentDamage === 'function') {
                                const res = target.applySegmentDamage(n, fleshDmg);
                                depleted = Boolean(res && res.depleted);
                            } else {
                                const maxHp = (typeof node.maxHp === 'number' && node.maxHp > 0) ? node.maxHp : 100;
                                node.maxHp = maxHp;
                                const prevHp = (typeof node.hp === 'number' && Number.isFinite(node.hp)) ? node.hp : maxHp;
                                node.hp = Math.max(0, prevHp - fleshDmg);
                                node.damageFlash = 1.0;
                                depleted = (node.hp <= 0);
                            }
                        }
                        if (depleted && earliestDepletedIdx === -1) {
                            earliestDepletedIdx = n;
                        }
                    }

                    if (earliestDepletedIdx !== -1 && (!raisedBlockShield || (distRatio < 0.28 && target.isStaminaExhausted) || raisedBlockShield.isBroken)) {
                        severWhaleFromBlast(target, earliestDepletedIdx, blastAngle, forceMag);
                    } else if (!raisedBlockShield && anyUnshieldedSegHit && maxDaze > 0) {
                        const dazeAmt = Math.max(1, Math.round(maxDaze * Math.max(0.25, 1.0 - d / dazeRadius)));
                        if (typeof target.addDazeHit === 'function') target.addDazeHit(dazeAmt);
                        else if (typeof target.addDaze === 'function') target.addDaze(dazeAmt * 0.80);
                    }
                } else if (!isShielded && !raisedBlockShield && maxDaze > 0) {
                    const dazeAmt = Math.max(1, Math.round(maxDaze * Math.max(0.25, 1.0 - d / dazeRadius)));
                    if (typeof target.addDazeHit === 'function') target.addDazeHit(dazeAmt);
                    else if (typeof target.addDaze === 'function') target.addDaze(dazeAmt * 0.80);
                }
            }
        }

        // 6. Blast Knockback Impulse on Severed Ragdolls & Sinking Carcasses
        if (typeof ragdollPieces !== 'undefined' && ragdollPieces && ragdollPieces.length > 0) {
            for (let r = 0; r < ragdollPieces.length; r++) {
                const piece = ragdollPieces[r];
                if (!piece || !piece.nodes || piece.nodes.length === 0) continue;
                const centerNode = piece.nodes[Math.floor(piece.nodes.length * 0.5)] || piece.nodes[0];
                const rdx = centerNode.x - x;
                const rdy = centerNode.y - y;
                const d = Math.sqrt(rdx * rdx + rdy * rdy);
                if (d > blastRadius) continue;

                const isShielded = checkObstacleShielding(x, y, centerNode.x, centerNode.y);
                const distRatio = d / blastRadius;
                const forceMag = isShielded
                    ? (350 * powerScale * (1.0 - distRatio) * 0.20)
                    : (1450 * powerScale * (1.0 - distRatio));
                const blastAngle = Math.atan2(rdy, rdx);
                const fx = Math.cos(blastAngle) * forceMag;
                const fy = Math.sin(blastAngle) * forceMag;

                for (let n = 0; n < piece.nodes.length; n++) {
                    const node = piece.nodes[n];
                    node.vx = (node.vx || 0) + fx * (0.85 + Math.random() * 0.3);
                    node.vy = (node.vy || 0) + fy * (0.85 + Math.random() * 0.3);
                }
                piece.angularVel = (piece.angularVel || 0) + (Math.random() - 0.5) * 8.0 * powerScale;
            }
        }

        // 7. Blast Shockwave Scatter on XP Orbs
        if (typeof xpOrbs !== 'undefined' && xpOrbs && xpOrbs.length > 0) {
            for (let o = 0; o < xpOrbs.length; o++) {
                const orb = xpOrbs[o];
                if (!orb || orb.life <= 0) continue;
                const odx = orb.x - x;
                const ody = orb.y - y;
                const d = Math.sqrt(odx * odx + ody * ody);
                if (d > blastRadius) continue;

                const isShielded = checkObstacleShielding(x, y, orb.x, orb.y);
                const distRatio = d / blastRadius;
                const forceMag = isShielded
                    ? (280 * powerScale * (1.0 - distRatio) * 0.20)
                    : (1200 * powerScale * (1.0 - distRatio));
                const blastAngle = Math.atan2(ody, odx);
                orb.vx = (orb.vx || 0) + Math.cos(blastAngle) * forceMag;
                orb.vy = (orb.vy || 0) + Math.sin(blastAngle) * forceMag;
                orb.spreadTimer = Math.max(orb.spreadTimer || 0, 1.8);
                orb.clumpTimer = 0;
            }
        }

        // 8. Blast Force, Harm & Lethal Severance Physics on Fauna (Fish, Crabs, Squids)
        if ((typeof faunaEnabled === 'undefined' || (faunaEnabled && faunaFishEnabled)) && typeof envFish !== 'undefined' && envFish && envFish.length > 0) {
            for (let f = envFish.length - 1; f >= 0; f--) {
                const fish = envFish[f];
                if (!fish || fish.isDead || !fish.spine || fish.spine.length === 0) continue;
                const head = fish.spine[0];
                const fdx = head.x - x;
                const fdy = head.y - y;
                const d = Math.sqrt(fdx * fdx + fdy * fdy);
                if (d > blastRadius) continue;
                const isShielded = checkObstacleShielding(x, y, head.x, head.y);
                const distRatio = d / blastRadius;
                const blastAngle = Math.atan2(fdy, fdx);
                const forceMag = isShielded ? (420 * powerScale * (1.0 - distRatio) * 0.18) : (1650 * powerScale * (1.0 - distRatio));
                if (!isShielded && distRatio < 0.65 && typeof sliceFishWithTusk === 'function') {
                    sliceFishWithTusk(fish, { angle: blastAngle, isBlastAttacker: true, blastForce: forceMag }, 1);
                } else {
                    const fKx = Math.cos(blastAngle) * forceMag;
                    const fKy = Math.sin(blastAngle) * forceMag;
                    fish.x += fKx * 0.12;
                    fish.y += fKy * 0.12;
                    head.x += fKx * 0.12;
                    head.y += fKy * 0.12;
                    fish.targetAngle = blastAngle;
                    fish.angle = blastAngle;
                    fish.frightIntensity = 1.0;
                    fish.currSpeed = Math.max(fish.currSpeed || 0, forceMag * 0.95);
                    fish.wiggleRate = 24.0;
                }
            }
        }

        if ((typeof faunaEnabled === 'undefined' || (faunaEnabled && faunaCrabsEnabled)) && typeof envCrabs !== 'undefined' && envCrabs && envCrabs.length > 0) {
            for (let c = envCrabs.length - 1; c >= 0; c--) {
                const crab = envCrabs[c];
                if (!crab) continue;
                const cdx = crab.x - x;
                const cdy = crab.y - y;
                const d = Math.sqrt(cdx * cdx + cdy * cdy);
                if (d > blastRadius) continue;
                const isShielded = checkObstacleShielding(x, y, crab.x, crab.y);
                const distRatio = d / blastRadius;
                const blastAngle = Math.atan2(cdy, cdx);
                const forceMag = isShielded ? (420 * powerScale * (1.0 - distRatio) * 0.18) : (1650 * powerScale * (1.0 - distRatio));
                if (!isShielded && distRatio < 0.65 && typeof sliceCrabWithTusk === 'function') {
                    sliceCrabWithTusk(crab, { angle: blastAngle, isBlastAttacker: true, blastForce: forceMag });
                } else {
                    crab.vx = (crab.vx || 0) + Math.cos(blastAngle) * forceMag;
                    crab.vy = (crab.vy || 0) + Math.sin(blastAngle) * forceMag;
                    crab.panicTimer = 3.2;
                    crab.isWalking = true;
                }
            }
        }

        if ((typeof faunaEnabled === 'undefined' || (faunaEnabled && faunaSquidsEnabled)) && typeof envSquids !== 'undefined' && envSquids && envSquids.length > 0) {
            for (let s = envSquids.length - 1; s >= 0; s--) {
                const squid = envSquids[s];
                if (!squid || squid.isDead) continue;
                const sdx = squid.x - x;
                const sdy = squid.y - y;
                const d = Math.sqrt(sdx * sdx + sdy * sdy);
                if (d > blastRadius) continue;
                const isShielded = checkObstacleShielding(x, y, squid.x, squid.y);
                const distRatio = d / blastRadius;
                const blastAngle = Math.atan2(sdy, sdx);
                const forceMag = isShielded ? (420 * powerScale * (1.0 - distRatio) * 0.18) : (1650 * powerScale * (1.0 - distRatio));
                if (!isShielded && distRatio < 0.60 && typeof killSquidWithTusk === 'function') {
                    killSquidWithTusk(squid, { angle: blastAngle, isBlastAttacker: true, blastForce: forceMag });
                } else {
                    squid.vx = (squid.vx || 0) + Math.cos(blastAngle) * forceMag * 0.75;
                    squid.vy = (squid.vy || 0) + Math.sin(blastAngle) * forceMag * 0.75;
                    squid.frightIntensity = 1.0;
                }
            }
        }

        // 8b. Explosive Knockback Impulse on All Active MiniMines (stationary, rolling, thrown, or armed)
        if (typeof grabbableItems !== 'undefined' && grabbableItems && grabbableItems.length > 0) {
            for (let m = 0; m < grabbableItems.length; m++) {
                const item = grabbableItems[m];
                if (!item || item.isDead || item.isExploded) continue;
                if (item.typeId !== 'mini_mine') continue;
                if (typeof item.isCarried === 'function' && item.isCarried()) continue;

                const mdx = item.x - x;
                if (mdx > blastRadius || mdx < -blastRadius) continue;
                const mdy = item.y - y;
                if (mdy > blastRadius || mdy < -blastRadius) continue;
                const dist = Math.sqrt(mdx * mdx + mdy * mdy);
                if (dist > blastRadius) continue;

                const isShielded = checkObstacleShielding(x, y, item.x, item.y);
                const proximity = Math.max(0, Math.min(1, 1.0 - (dist / blastRadius)));
                const invD = dist > 0.001 ? (1.0 / dist) : 1.0;
                const ux = dist > 0.001 ? (mdx * invD) : 1.0;
                const uy = dist > 0.001 ? (mdy * invD) : 0.0;
                const jBlast = isShielded ? (360 * powerScale * 0.25) : (1450 * powerScale);
                const impulse = jBlast * proximity;

                item.vx = (item.vx || 0) + ux * impulse;
                item.vy = (item.vy || 0) + uy * impulse;
                if (item.state === 'idle_world' && impulse > 28) {
                    item.state = 'projectile';
                    item.elevation = Math.max(item.elevation || 0, 0.24 * proximity);
                    item.angularVel = (item.angularVel || 0) + (Math.random() - 0.5) * 8.0 * proximity;
                } else {
                    item.angularVel = (item.angularVel || 0) + (Math.random() - 0.5) * 6.0 * proximity;
                }
            }
        }

        // 9. Blast Wake Deflection on Foliage (Kelp & Sea Grass)
        if ((typeof foliageEnabled === 'undefined' || (foliageEnabled && foliageKelpEnabled)) && typeof envKelp !== 'undefined' && envKelp && envKelp.length > 0) {
            const effectR = blastRadius + 180 * powerScale;
            for (let k = 0; k < envKelp.length; k++) {
                const kelp = envKelp[k];
                if (!kelp || !kelp.nodes || kelp.nodes.length < 2) continue;
                const kdx = kelp.x - x;
                const kdy = kelp.y - y;
                const dist = Math.sqrt(kdx * kdx + kdy * kdy);
                if (dist > effectR) continue;
                const distRatio = dist / effectR;
                const force = 650 * powerScale * (1.0 - distRatio);
                const blastAngle = Math.atan2(kdy, kdx);
                const kx = Math.cos(blastAngle) * force;
                const ky = Math.sin(blastAngle) * force;
                for (let n = 1; n < kelp.nodes.length; n++) {
                    const ratio = n / kelp.nodes.length;
                    kelp.nodes[n].vx = (kelp.nodes[n].vx || 0) + kx * ratio * 1.6;
                    kelp.nodes[n].vy = (kelp.nodes[n].vy || 0) + ky * ratio * 1.6;
                }
            }
        }

        if ((typeof foliageEnabled === 'undefined' || (foliageEnabled && foliageGrassEnabled)) && typeof envGrass !== 'undefined' && envGrass && envGrass.length > 0) {
            for (let g = 0; g < envGrass.length; g++) {
                const grass = envGrass[g];
                if (!grass || !grass.blades) continue;
                const gdx = grass.x - x;
                const gdy = grass.y - y;
                const dist = Math.sqrt(gdx * gdx + gdy * gdy);
                if (dist > blastRadius) continue;
                const distRatio = dist / blastRadius;
                const force = 42 * powerScale * (1.0 - distRatio);
                const blastAngle = Math.atan2(gdy, gdx);
                const gx = Math.cos(blastAngle) * force;
                const gy = Math.sin(blastAngle) * force;
                for (let b = 0; b < grass.blades.length; b++) {
                    grass.blades[b].dispX = (grass.blades[b].dispX || 0) + gx * (0.8 + Math.random() * 0.4);
                    grass.blades[b].dispY = (grass.blades[b].dispY || 0) + gy * (0.8 + Math.random() * 0.4);
                }
            }
        }

        return { blastRadius, powerScale };
    }

    // Helper: Interpolate between two RGB colors (0..1)
    function lerpRgbColor(r1, g1, b1, r2, g2, b2, t) {
        const r = Math.round(r1 + (r2 - r1) * t);
        const g = Math.round(g1 + (g2 - g1) * t);
        const b = Math.round(b1 + (b2 - b1) * t);
        return `rgb(${r}, ${g}, ${b})`;
    }
    return { getCapsulePoints, checkObstacleShielding, checkRaisedShieldBlastBlock, severWhaleFromBlast, executeNavalMineBlast, NavalExplosionFX, lerpRgbColor };
}));
