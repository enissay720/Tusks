// Projectile Ray Intersection, Corpse Spawning & Damage Application
// --- Raycasting Math Helpers for Reticle Clamping (Zero Allocation) ---

function _rayIntersectCircle(x0, y0, dirX, dirY, cx, cy, r) {
    const vx = cx - x0;
    const vy = cy - y0;
    const tProj = vx * dirX + vy * dirY;
    if (tProj < -r) return -1;
    const dPerpSq = (vx * vx + vy * vy) - (tProj * tProj);
    const rSq = r * r;
    if (dPerpSq > rSq) return -1;
    const dHalf = Math.sqrt(Math.max(0, rSq - dPerpSq));
    const t1 = tProj - dHalf;
    if (t1 > 0) return t1;
    const t2 = tProj + dHalf;
    if (t2 > 0) return 0;
    return -1;
}

function _rayIntersectOBB(x0, y0, dirX, dirY, bx, by, bAngle, w, h) {
    const cos = Math.cos(-bAngle);
    const sin = Math.sin(-bAngle);
    const dx = x0 - bx;
    const dy = y0 - by;
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    const ldirX = dirX * cos - dirY * sin;
    const ldirY = dirX * sin + dirY * cos;

    const halfW = w * 0.5;
    const halfH = h * 0.5;

    let tMin = -Infinity;
    let tMax = Infinity;

    if (Math.abs(ldirX) > 1e-6) {
        let t1 = (-halfW - lx) / ldirX;
        let t2 = (halfW - lx) / ldirX;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return -1;
    } else {
        if (lx < -halfW || lx > halfW) return -1;
    }

    if (Math.abs(ldirY) > 1e-6) {
        let t1 = (-halfH - ly) / ldirY;
        let t2 = (halfH - ly) / ldirY;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return -1;
    } else {
        if (ly < -halfH || ly > halfH) return -1;
    }

    if (tMax < 0) return -1;
    if (tMin > 0) return tMin;
    return 0;
}

function _rayIntersectSegment(x0, y0, dirX, dirY, ax, ay, bx, by) {
    const ex = bx - ax;
    const ey = by - ay;
    const det = dirX * ey - dirY * ex;
    if (Math.abs(det) < 1e-6) return -1;

    const wx = ax - x0;
    const wy = ay - y0;

    const t = (wx * ey - wy * ex) / det;
    const s = (wx * dirY - wy * dirX) / det;

    if (t >= 0 && s >= 0 && s <= 1.0) {
        return t;
    }
    return -1;
}

// --- Shared Corpse Ragdoll & XP Spawning Helpers ---

function _spawnImmediateLethalXpOrbs(hTipX, hTipY, angle, victimVx, victimVy, totalDeathXp) {
    if (typeof XpOrb !== 'function' || typeof xpOrbs === 'undefined' || !Array.isArray(xpOrbs)) return;
    const immediateCount = Math.min(3, Math.max(1, Math.round(totalDeathXp * 0.25)));
    for (let o = 0; o < immediateCount; o++) {
        const spreadAngle = angle + (Math.random() - 0.5) * 2.0;
        const speed = 70 + Math.random() * 110;
        const orb = new XpOrb(
            hTipX + (Math.random() - 0.5) * 10,
            hTipY + (Math.random() - 0.5) * 10,
            Math.cos(spreadAngle) * speed + (victimVx || 0) * 0.25,
            Math.sin(spreadAngle) * speed + (victimVy || 0) * 0.25,
            1,
            true
        );
        orb.clumpTimer = 0.5;
        orb.spreadTimer = 1.35;
        xpOrbs.push(orb);
    }
}

function _spawnWhaleCorpsePieces(victim, harpoonAngle, frontNodes, backNodes, cutIndex, totalNodes, hadTailBeforeCut, totalDeathXp, headXp, tailXp, isHeadshot = false) {
    const headHasFins = isHeadshot ? true : (cutIndex > 2);
    const tailHasFins = isHeadshot ? false : (cutIndex <= 2);
    const headFinNodeIdx = 2;
    const tailFinNodeIdx = Math.max(0, 2 - cutIndex);

    const SeveredPartClass = (typeof SeveredPart !== 'undefined') ? SeveredPart : (typeof global !== 'undefined' ? global.SeveredPart : null);
    if (!SeveredPartClass || typeof ragdollPieces === 'undefined' || !Array.isArray(ragdollPieces)) return null;

    // A whale that was 100% intact before the cut (hadTailBeforeCut === true) was NOT injured prior to death!
    const wasWhaleInjuredBeforeFatalCut = Boolean(
        !hadTailBeforeCut &&
        (victim.wasInjured ||
         victim.isHurt ||
         victim.isHealing === 1 ||
         (typeof victim.maxHealth === 'number' && victim.maxHealth > 1 && victim.health < victim.maxHealth) ||
         (typeof victim.damagedCutIndex === 'number' && victim.damagedCutIndex < totalNodes) ||
         (typeof victim.isInjured === 'function' ? victim.isInjured() : false))
    );

    const headVariant = (typeof cloneVisualVariantForPart === 'function' ? cloneVisualVariantForPart(victim, true) : null);
    if (headVariant) {
        headVariant.wasInjured = wasWhaleInjuredBeforeFatalCut;
    }

    const headPart = new SeveredPartClass(
        frontNodes,
        victim.color,
        {
            x: victim.vx + Math.cos(harpoonAngle) * 50,
            y: victim.vy + Math.sin(harpoonAngle) * 50
        },
        (Math.random() - 0.5) * 4.5,
        true,
        (backNodes.length === 0 ? hadTailBeforeCut : false),
        victim.tuskLength,
        victim.baseWidth,
        victim.isRobo,
        victim.isMothership,
        victim.aiRole,
        victim.segmentDist,
        victim.isPlayer,
        null,
        headVariant,
        headHasFins,
        isHeadshot,
        headFinNodeIdx
    );
    headPart.ownerWhale = victim;
    headPart.isHeadshot = Boolean(isHeadshot);
    if (isHeadshot) {
        headPart.hasFins = true;
        headPart.hasHead = true;
    }
    headPart.wasInjured = wasWhaleInjuredBeforeFatalCut;
    if (!hadTailBeforeCut && backNodes.length === 0 && victim.stumpGibProfile) {
        headPart.backGibProfile = victim.stumpGibProfile;
    }
    headPart.isHurt = false;
    headPart.ownerName = victim.name;
    headPart.ownerTagText = (typeof victim.getTagText === 'function') ? victim.getTagText() : (victim.name || '');
    headPart.chargeMeter = victim.chargeMeter;
    headPart.maxCharges = victim.maxCharges;
    headPart.team = victim.team;
    headPart.isRobo = victim.isRobo;
    headPart.isPlayer = victim.isPlayer;
    headPart.xpOrbCount = (backNodes.length === 0 ? totalDeathXp : headXp);
    ragdollPieces.push(headPart);

    if (victim.isPlayer && typeof playerHeadRagdoll !== 'undefined') {
        playerHeadRagdoll = headPart;
    }

    if (backNodes.length >= 1 && !isHeadshot) {
        const tailVariant = (typeof cloneVisualVariantForPart === 'function' ? cloneVisualVariantForPart(victim, false, frontNodes.length) : null);
        if (tailVariant) {
            tailVariant.wasInjured = wasWhaleInjuredBeforeFatalCut;
        }

        const tailPart = new SeveredPartClass(
            backNodes,
            victim.color,
            {
                x: victim.vx - Math.cos(harpoonAngle) * 40,
                y: victim.vy - Math.sin(harpoonAngle) * 40
            },
            (Math.random() - 0.5) * 4.5,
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
            tailVariant,
            tailHasFins,
            false,
            tailFinNodeIdx
        );
        tailPart.ownerWhale = victim;
        tailPart.wasInjured = wasWhaleInjuredBeforeFatalCut;
        tailPart.isHurt = false;
        tailPart.ownerName = victim.name;
        tailPart.ownerTagText = (typeof victim.getTagText === 'function') ? victim.getTagText() : (victim.name || '');
        tailPart.chargeMeter = victim.chargeMeter;
        tailPart.maxCharges = victim.maxCharges;
        tailPart.team = victim.team;
        tailPart.isRobo = victim.isRobo;
        tailPart.isPlayer = victim.isPlayer;
        tailPart.xpOrbCount = tailXp;
        if (!hadTailBeforeCut && victim.stumpGibProfile) {
            tailPart.backGibProfile = victim.stumpGibProfile;
        }
        ragdollPieces.push(tailPart);
    }

    return headPart;
}

/**
 * Projectile Damage Resolution (Preserved in codebase for experimental non-severing damage).
 * When active, segments do NOT sever; instead marks damagedCutIndex and inflicts dynamic slowdown.
 */
function applyProjectileDamage(victim, harpoon, cutIndex, hitIndex, hitUb, isFatalCut, shouldAttach = true) {
    if (!victim || victim.isDead) return;
    const totalNodes = victim.nodes ? victim.nodes.length : 0;

    if (isFatalCut) {
        victim.damageSource = 'projectile';
        if (harpoon.shooter && typeof harpoon.shooter.addKill === 'function') {
            harpoon.shooter.addKill();
        }
        victim.die();

        const hadTailBeforeCut = (victim.isHealing === 0 && !victim.hasPermanentStump && (!victim.maxTargetSegments || (victim.nodes && victim.nodes.length >= Math.floor(victim.maxTargetSegments))) && (!victim.damagedCutIndex));
        const totalDeathXp = (typeof calculateSeveredPartXpOrbs === 'function')
            ? calculateSeveredPartXpOrbs(victim, totalNodes, totalNodes)
            : 10;

        _spawnImmediateLethalXpOrbs(harpoon.tipX, harpoon.tipY, harpoon.angle, victim.vx, victim.vy, totalDeathXp);
        const headPart = _spawnWhaleCorpsePieces(victim, harpoon.angle, victim.nodes.slice(0), [], totalNodes, totalNodes, hadTailBeforeCut, totalDeathXp, totalDeathXp, 0, true);

        if (typeof spawnSliceSwoopFX === 'function') {
            spawnSliceSwoopFX(harpoon.tipX, harpoon.tipY, harpoon.angle, victim.color || '#ef4444', false, 2, harpoon.speed);
        }
        if (typeof sfx !== 'undefined' && sfx && typeof sfx.playSliceAt === 'function') {
            sfx.playSliceAt(harpoon.tipX, harpoon.tipY);
        }
        if (!shouldAttach) {
            // Straight through momentum penalty handled by caller
        } else {
            if (headPart) {
                harpoon.attach(headPart, Math.max(0, victim.nodes.length - 1), hitUb);
            } else {
                harpoon.state = 'UNANCHORED';
                harpoon.vx = (harpoon.shooter ? harpoon.shooter.vx : 0);
                harpoon.vy = (harpoon.shooter ? harpoon.shooter.vy : 0);
            }
        }
    } else {
        victim.damageSource = 'projectile';
        victim.damagedCutIndex = (victim.damagedCutIndex !== null && victim.damagedCutIndex !== undefined)
            ? Math.min(victim.damagedCutIndex, cutIndex)
            : cutIndex;
        victim.isHealing = 1;
        victim.bleedTimer = (typeof bloodDurationSetting !== 'undefined') ? bloodDurationSetting : 3.5;
        victim.harpoonThrashTimer = 2.0;
        victim.harpoonThrashElapsed = 0;
        if (shouldAttach) {
            harpoon.attach(victim, hitIndex, hitUb);
        }
        if (victim.health && victim.health > 1) victim.health--;
        if (typeof victim.triggerReflexBlink === 'function') victim.triggerReflexBlink(0.35);
        if (typeof spawnBloodAtNode === 'function') spawnBloodAtNode(victim, hitIndex);
        if (typeof spawnSliceSwoopFX === 'function') {
            spawnSliceSwoopFX(harpoon.tipX, harpoon.tipY, harpoon.angle, victim.color || '#ef4444', false, 1, harpoon.speed * 0.7);
        }
    }
}

