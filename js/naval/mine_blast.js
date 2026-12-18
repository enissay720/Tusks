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
        root.severWhaleFromBlast = m.severWhaleFromBlast;
        root.NavalExplosionFX = m.NavalExplosionFX;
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
        const maxDist = Math.hypot(tx - ox, ty - oy);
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
                const dOrigin = Math.hypot(obs.x - ox, obs.y - oy);
                const dTarget = Math.hypot(obs.x - tx, obs.y - ty);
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

                const headHasFins = splitIdx > 2;
                const tailHasFins = splitIdx <= 2;
                const headFinNodeIdx = 2;
                const tailFinNodeIdx = Math.max(0, 2 - splitIdx);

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
                    false,
                    false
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
                    const spd = Math.hypot(spk.vx, spk.vy);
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

    // Helper: Interpolate between two RGB colors (0..1)
    function lerpRgbColor(r1, g1, b1, r2, g2, b2, t) {
        const r = Math.round(r1 + (r2 - r1) * t);
        const g = Math.round(g1 + (g2 - g1) * t);
        const b = Math.round(b1 + (b2 - b1) * t);
        return `rgb(${r}, ${g}, ${b})`;
    }
    return { getCapsulePoints, checkObstacleShielding, severWhaleFromBlast, NavalExplosionFX, lerpRgbColor };
}));
