/**
 * js/collisions/collision_combat_shields.js
 * Shield blocking, armor HP, segment severing, slice deflection/entry helpers,
 * weapon recoil/damping, and held-shield solid collisions.
 * Split from js/collisions/collision_combat.js.
 */
const _shieldLineScratchA = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 0, dirY: 1, normalX: 1, normalY: 0, length: 0, radius: 0, thickness: 12 };
const _shieldLineScratchB = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 0, dirY: 1, normalX: 1, normalY: 0, length: 0, radius: 0, thickness: 12 };
const _shieldFlipperPosScratch = { x: 0, y: 0, sockX: 0, sockY: 0, angle: 0 };

/**
 * Returns the victim's held shield as long as it is intact and not currently shield-bashing.
 * Shield Bash is strictly offensive and provides zero defensive protection.
 */
function _getActiveBlockingShield(victim) {
    if (!victim || victim.isDead || victim.isShieldBashing) return null;
    const shield = victim.heldShield || (
        typeof victim.getEquippedShieldSlot === 'function'
        && victim.getEquippedShieldSlot()
        && typeof victim.getFlipperItem === 'function'
            ? victim.getFlipperItem(victim.getEquippedShieldSlot())
            : null
    );
    if (!shield || shield.isBroken || shield.isDead || shield.isBashing) return null;
    return shield;
}

/**
 * Computes stamina damage dealt to a blocking shield scaled by strike strength:
 * Maces (most) > Axes (moderate) > Swords/Tusks (least).
 */
function _getShieldStaminaDamage(weaponOrKind, blowStrength) {
    const s = Math.max(0, Math.min(1, Number(blowStrength) || 0));
    const cfg = (typeof SHIELD_CONFIG !== 'undefined' && SHIELD_CONFIG) ? SHIELD_CONFIG : null;
    let key = 'sword';
    if (typeof weaponOrKind === 'string') {
        key = weaponOrKind;
    } else if (weaponOrKind) {
        if (weaponOrKind.isFlail) key = 'mace';
        else if (weaponOrKind.isAxe) key = 'axe';
        else if (weaponOrKind.isSword) key = 'sword';
        else if (weaponOrKind.isThrownWeapon) key = 'projectile';
    }
    const minMap = (cfg && cfg.staminaDmgMin) ? cfg.staminaDmgMin : { sword: 8, tusk: 8, axe: 18, mace: 34, projectile: 12 };
    const maxMap = (cfg && cfg.staminaDmgMax) ? cfg.staminaDmgMax : { sword: 20, tusk: 20, axe: 38, mace: 68, projectile: 28 };
    const dMin = (minMap[key] !== undefined) ? minMap[key] : 8;
    const dMax = (maxMap[key] !== undefined) ? maxMap[key] : 20;
    return dMin + (dMax - dMin) * s;
}

/**
 * Resolves active offensive Shield Bash collisions:
 * - Can be blocked/cancelled by an opposing shield (activated or deactivated).
 * - Knocks held non-shield items out of any enemy flipper it strikes (never drops a shield).
 * - Concusses / dazes enemies on direct face hits.
 */
function _resolveShieldBashCollisions(alive, count) {
    const cfg = (typeof SHIELD_CONFIG !== 'undefined' && SHIELD_CONFIG) ? SHIELD_CONFIG : null;
    const vsShieldKb = (cfg && cfg.bashVsShieldKnockback > 0) ? cfg.bashVsShieldKnockback : 540.0;
    const concussDaze = (cfg && cfg.bashConcussDaze > 0) ? cfg.bashConcussDaze : 65.0;
    const distSeg = (typeof distToSegment === 'function') ? distToSegment : null;

    for (let i = 0; i < count; i++) {
        const a = alive[i];
        if (!a || a.isDead || a.isMothership || a.isSquid) continue;
        const shdA = a.heldShield;
        if (!shdA || shdA.isBroken || shdA.isDead) continue;
        const bashingA = Boolean((shdA.isBashing && (shdA.bashTimer || 0) > 0) || (a.isShieldBashing && (a.shieldBashTimer || 0) > 0));
        if (!bashingA) continue;

        const lineA = (typeof shdA.getSegmentLine === 'function') ? shdA.getSegmentLine(_shieldLineScratchA)
            : (typeof getShieldSegmentLine === 'function' ? getShieldSegmentLine(shdA, _shieldLineScratchA) : null);
        if (!lineA) continue;
        const bashHitR = Math.max(18, (shdA.thickness || 12) + 8);
        const midAX = (lineA.rootX + lineA.tipX) * 0.5;
        const midAY = (lineA.rootY + lineA.tipY) * 0.5;

        for (let j = 0; j < count; j++) {
            if (i === j) continue;
            const b = alive[j];
            if (!b || b.isDead || b.isMothership || b.isSquid) continue;
            if (typeof areFriendlyNonHostile === 'function' ? areFriendlyNonHostile(a, b) : (a.team !== 0 && a.team === b.team)) continue;
            if (typeof areInLoveProtected === 'function' && areInLoveProtected(a, b)) continue;
            const broadDx = b.x - midAX;
            const broadDy = b.y - midAY;
            if (Math.abs(broadDx) > 220 || Math.abs(broadDy) > 220) continue;
            if (typeof shdA.canBashHitTarget === 'function' && !shdA.canBashHitTarget(b)) continue;

            // Check opposing (non-bashing) shield first — both activated and deactivated shields cancel shield bashes
            const shdB = _getActiveBlockingShield(b);
            let blockedByShieldB = false;
            if (shdB) {
                const lineB = (typeof shdB.getSegmentLine === 'function') ? shdB.getSegmentLine(_shieldLineScratchB)
                    : (typeof getShieldSegmentLine === 'function' ? getShieldSegmentLine(shdB, _shieldLineScratchB) : null);
                if (lineB) {
                    _closestPointsSegSeg(
                        lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY,
                        lineB.rootX, lineB.rootY, lineB.tipX, lineB.tipY,
                        _segSegScratch
                    );
                    const hitThresh = bashHitR + (shdB.thickness || 12) * 0.5 + 12;
                    if (_segSegScratch.dSq <= hitThresh * hitThresh) {
                        const hitX = (_segSegScratch.x1 + _segSegScratch.x2) * 0.5;
                        const hitY = (_segSegScratch.y1 + _segSegScratch.y2) * 0.5;
                        blockedByShieldB = true;
                        if (typeof shdA.recordBashHitTarget === 'function') shdA.recordBashHitTarget(b, 0.35);
                        const sepLen = Math.max(0.001, Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y)));
                        const nx = (b.x - a.x) / sepLen;
                        const ny = (b.y - a.y) / sepLen;
                        // Taking hits on raised shields no longer depletes stamina
                        b.vx = (b.vx || 0) + nx * vsShieldKb;
                        b.vy = (b.vy || 0) + ny * vsShieldKb;
                        a.vx = (a.vx || 0) - nx * (vsShieldKb * 0.25);
                        a.vy = (a.vy || 0) - ny * (vsShieldKb * 0.25);
                        if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
                            sfx.playClashAt(hitX, hitY);
                        }
                        if (typeof GameEvents !== 'undefined') {
                            GameEvents.emit('shield:bash_blocked', { attacker: a, defender: b, shieldA: shdA, shieldB: shdB, staminaDamage: 0, knockback: vsShieldKb });
                        }
                    }
                }
            }
            if (blockedByShieldB) continue;

            // Check enemy flipper hits (disarm) & head/body hits (concuss direct face hit)
            let hitAnyPart = false;
            const disarmedSides = [];
            const sepLen = Math.max(0.001, Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y)));
            const nx = (b.x - a.x) / sepLen;
            const ny = (b.y - a.y) / sepLen;

            if (typeof getWhaleFlipperWorldPos === 'function' && typeof b.dropFlipperItem === 'function') {
                for (let fIdx = 0; fIdx < 2; fIdx++) {
                    const side = (fIdx === 0) ? 'left' : 'right';
                    const fItem = (typeof b.getFlipperItem === 'function') ? b.getFlipperItem(side) : (side === 'left' ? b.leftFlipperItem : b.rightFlipperItem);
                    if (!fItem) continue;
                    // Shields cancel out shield-bash disarms — never drop a held shield (activated, deactivated, or bashing)
                    if (fItem.isShield || fItem.category === 'shield' || fItem === b.heldShield) continue;
                    const fp = getWhaleFlipperWorldPos(b, side, _shieldFlipperPosScratch);
                    if (!fp) continue;
                    const fDist = distSeg
                        ? distSeg(fp.x, fp.y, lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY)
                        : Math.sqrt((fp.x - midAX) * (fp.x - midAX) + (fp.y - midAY) * (fp.y - midAY));
                    const fItemDist = distSeg
                        ? distSeg(fItem.x, fItem.y, lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY)
                        : Math.sqrt((fItem.x - midAX) * (fItem.x - midAX) + (fItem.y - midAY) * (fItem.y - midAY));
                    let fSegHit = false;
                    if (typeof fItem.rootX === 'number' && typeof fItem.tipX === 'number' && typeof _closestPointsSegSeg === 'function') {
                        _closestPointsSegSeg(
                            lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY,
                            fItem.rootX, fItem.rootY, fItem.tipX, fItem.tipY,
                            _segSegScratch
                        );
                        const segThresh = bashHitR + Math.max(16, (fItem.radius || 10) + 6);
                        fSegHit = (_segSegScratch.dSq <= segThresh * segThresh);
                    }
                    const disarmThresh = bashHitR + Math.max(20, (b.baseWidth || 28) * 0.65);
                    if (fDist <= disarmThresh || fItemDist <= disarmThresh + 14 || fSegHit) {
                        const sideSign = (side === 'left') ? -1 : 1;
                        b.dropFlipperItem(side, nx * 260 + (-ny * sideSign) * 110, ny * 260 + (nx * sideSign) * 110);
                        // Prevent disarmed AI from instantaneously re-grabbing the knocked item on the very next frame,
                        // and remember it so the bot biases toward recovering it once the lockout expires.
                        if (!b.isPlayer) {
                            b._aiDisarmLockoutTimer = Math.max(b._aiDisarmLockoutTimer || 0, 1.25);
                            b._aiLastDisarmedItem = fItem;
                        }
                        disarmedSides.push(side);
                        hitAnyPart = true;
                    }
                }
            }

            let concussed = false;
            const bNodes = b.nodes;
            if (bNodes && bNodes.length > 0) {
                for (let nIdx = 0; nIdx < bNodes.length; nIdx++) {
                    const nd = bNodes[nIdx];
                    const nR = (nd.radius || 14) + bashHitR;
                    const ndDist = distSeg
                        ? distSeg(nd.x, nd.y, lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY)
                        : Math.sqrt((nd.x - midAX) * (nd.x - midAX) + (nd.y - midAY) * (nd.y - midAY));
                    if (ndDist <= nR) {
                        hitAnyPart = true;
                        const bashArmorHit = _getSegmentArmorHp(b, nIdx) > 0;
                        if (nIdx === 0) {
                            // Direct face hit check: shield strikes head from front arc
                            const bAng = (nd.angle !== undefined) ? nd.angle : (b.angle || 0);
                            const toShieldX = midAX - nd.x;
                            const toShieldY = midAY - nd.y;
                            const toShieldLen = Math.sqrt(toShieldX * toShieldX + toShieldY * toShieldY);
                            const faceDot = toShieldLen > 0.001
                                ? ((toShieldX / toShieldLen) * Math.cos(bAng) + (toShieldY / toShieldLen) * Math.sin(bAng))
                                : 1.0;
                            if (faceDot > 0.15 || bashArmorHit) {
                                concussed = true;
                                if (typeof b.addDazeHit === 'function') b.addDazeHit(concussDaze);
                                else if (typeof b.addDaze === 'function') b.addDaze(concussDaze * 0.80);
                                if (typeof b.triggerReflexBlink === 'function') b.triggerReflexBlink(0.28);
                            }
                        }
                        break;
                    }
                }
            }

            if (hitAnyPart) {
                if (typeof shdA.recordBashHitTarget === 'function') shdA.recordBashHitTarget(b, 0.35);
                const kbMag = concussed ? 380 : 300;
                b.vx = (b.vx || 0) + nx * kbMag;
                b.vy = (b.vy || 0) + ny * kbMag;
                if (typeof b.applyCollisionTorque === 'function') {
                    b.applyCollisionTorque(midAX, midAY, nx * kbMag, ny * kbMag, 1.4);
                }
                if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
                    sfx.playClashAt(midAX, midAY);
                }
                if (typeof GameEvents !== 'undefined') {
                    GameEvents.emit('shield:bash_hit', {
                        attacker: a,
                        victim: b,
                        shield: shdA,
                        disarmedSides,
                        concussed,
                        x: midAX,
                        y: midAY
                    });
                }
            }
        }
    }
}

/**
 * Helper: checks whether a victim has an active raised shield guarding against an incoming strike point (hitX, hitY).
 * Mace / Flail weapons can swing around shields (bypass when approaching from flank/behind shield arc).
 * Shield Bash is strictly offensive and does NOT block incoming blows.
 */
function _isWeaponBlockedByShield(attacker, victim, weapon, hitX, hitY, headX, headY) {
    const shield = _getActiveBlockingShield(victim);
    if (!shield) return false;

    const vAng = victim.angle || 0;
    const vfx = (typeof shield.normalX === 'number' && Number.isFinite(shield.normalX)) ? shield.normalX : Math.cos(vAng);
    const vfy = (typeof shield.normalY === 'number' && Number.isFinite(shield.normalY)) ? shield.normalY : Math.sin(vAng);

    // Direction from victim center toward incoming weapon contact
    const refX = (weapon && weapon.isFlail && headX !== undefined) ? headX : hitX;
    const refY = (weapon && weapon.isFlail && headY !== undefined) ? headY : hitY;
    const dx = refX - victim.x;
    const dy = refY - victim.y;
    const dLen = Math.sqrt(dx * dx + dy * dy);
    const inDot = dLen > 0.001 ? ((dx / dLen) * vfx + (dy / dLen) * vfy) : 1.0;

    // If Mace / Flail swings around the shield frontal arc, it bypasses the shield completely
    if (weapon && weapon.canBypassShieldOnFlank) {
        const arcThresh = weapon.shieldBypassArcDot !== undefined ? weapon.shieldBypassArcDot : 0.42;
        if (inDot < arcThresh) {
            return false;
        }
        // Also allow flail to wrap around if tangential head velocity curves behind the raised shield
        if (weapon.chain && weapon.chain.headBody) {
            const hvx = weapon.chain.headBody.velocity.x || 0;
            const hvy = weapon.chain.headBody.velocity.y || 0;
            const hSpd = Math.sqrt(hvx * hvx + hvy * hvy);
            if (hSpd > 60 && dLen > 0.001) {
                const tang = Math.abs((-dy / dLen) * (hvx / hSpd) + (dx / dLen) * (hvy / hSpd));
                if (tang > 0.65 && inDot < 0.85) {
                    return false;
                }
            }
        }
    }

    // Standard frontal guard arc for raised shield
    return inDot > -0.15;
}

/**
 * Milestone 7 helpers:
 * - Upper body / head daze gating
 * - Segment armor HP lookup & damage absorption (vulnerability hierarchy: Maces/Flails > Axes > Swords/Tusks)
 */
const _armorHitResScratch = { hit: false, absorbed: 0, overflow: 0, hp: 0, shattered: false };

function _getSegmentArmorHp(victim, segIdx) {
    if (!victim) return 0;
    if (typeof victim.getSegmentArmorHp === 'function' && Array.isArray(victim.segmentArmor)) {
        return victim.getSegmentArmorHp(segIdx);
    }
    if (Array.isArray(victim.segmentArmor) && segIdx >= 0 && segIdx < victim.segmentArmor.length) {
        const slot = victim.segmentArmor[segIdx];
        return (slot && slot.hp > 0) ? slot.hp : 0;
    }
    if (typeof victim.armor === 'number' && victim.armor > 0) return victim.armor;
    return 0;
}

function _applyArmorHitDamage(victim, segIdx, rawDmg, armorBreakMult, armorDmgMult) {
    const out = _armorHitResScratch;
    out.hit = false;
    out.absorbed = 0;
    out.overflow = Math.max(0, rawDmg || 0);
    out.hp = 0;
    out.shattered = false;
    if (!victim || !(rawDmg > 0)) return out;
    const effBreakMult = (typeof armorBreakMult === 'number' && Number.isFinite(armorBreakMult)) ? armorBreakMult : 1.0;
    if (Array.isArray(victim.segmentArmor) && typeof victim.applySegmentArmorDamage === 'function') {
        if (victim.hasSegmentArmor && victim.hasSegmentArmor(segIdx)) {
            const res = victim.applySegmentArmorDamage(segIdx, rawDmg * (armorDmgMult || 1.0), effBreakMult);
            out.hit = res.hit;
            out.absorbed = res.absorbed;
            out.overflow = res.overflow;
            out.hp = res.hp;
            out.shattered = res.shattered;
            return out;
        }
        return out;
    }
    if (typeof victim.armor === 'number' && victim.armor > 0) {
        const prev = victim.armor;
        const scaled = rawDmg * (armorDmgMult || 1.0) * effBreakMult;
        victim.armor = Math.max(0, prev - scaled);
        out.hit = true;
        out.absorbed = Math.min(prev, scaled);
        out.hp = victim.armor;
        out.shattered = (victim.armor <= 0);
        out.overflow = out.shattered ? Math.max(0, (scaled - prev) / Math.max(0.01, effBreakMult)) : 0;
        if (out.shattered) {
            victim.hasArmor = false;
            victim.isArmored = false;
            if (typeof GameEvents !== 'undefined') {
                GameEvents.emit('armor:shattered', { whale: victim, part: 'legacy', index: segIdx });
            }
        }
    }
    return out;
}

/**
 * Helper: resolves lethal sever / instant death on a victim when an unarmored segment is depleted
 * by a weapon strike (e.g. Sword direct impale instant kill, Axe exposed segment slice).
 * Strictly NO impact FX in Milestone 5.
 */
function _severDepletedSegmentNoFx(attacker, victim, cutIndex, hitDirX, hitDirY) {
    if (!victim || victim.isDead || !victim.nodes || victim.nodes.length === 0) return;
    const totalNodes = victim.nodes.length;
    const splitIdx = (totalNodes <= 2) ? totalNodes : Math.max(2, Math.min(totalNodes - 1, cutIndex));
    const frontNodes = victim.nodes.slice(0, splitIdx);
    const backNodes = victim.nodes.slice(splitIdx);
    const severedCount = totalNodes - cutIndex;
    const percentCut = severedCount / Math.max(1, totalNodes);
    const originalMaxSegments = Math.max(1, Math.floor(victim.maxTargetSegments || totalNodes));
    const remainingBodyRatio = frontNodes.length / originalMaxSegments;
    const fatalPct = (typeof advFatalCutPercent !== 'undefined') ? advFatalCutPercent : 0.5;
    const integThresh = (typeof advIntegrityDeathThreshold !== 'undefined') ? advIntegrityDeathThreshold : 0.4;
    const hasDamagedSegs = (victim.damagedCutIndex !== null && victim.damagedCutIndex !== undefined && victim.damagedCutIndex < totalNodes);
    const isCuttingAlreadyDamaged = hasDamagedSegs && (cutIndex >= victim.damagedCutIndex);
    const isFatal = !isCuttingAlreadyDamaged && (cutIndex <= 2 || percentCut > fatalPct || remainingBodyRatio < integThresh || victim.isMothership || frontNodes.length < 3);
    const hasFullSpine = !victim.maxTargetSegments || (victim.nodes && victim.nodes.length >= Math.floor(victim.maxTargetSegments));
    const hadTailBeforeCut = (victim.isHealing === 0 && !victim.hasPermanentStump && hasFullSpine);
    const canSpawnRagdoll = (typeof ragdollPieces !== 'undefined' && Array.isArray(ragdollPieces) && typeof SeveredPart === 'function');
    const cloneVariant = (typeof cloneVisualVariantForPart === 'function') ? cloneVisualVariantForPart : null;
    const calcXp = (typeof calculateSeveredPartXpOrbs === 'function') ? calculateSeveredPartXpOrbs : null;
    const dirX = Number.isFinite(hitDirX) ? hitDirX : Math.cos((attacker && attacker.angle) || 0);
    const dirY = Number.isFinite(hitDirY) ? hitDirY : Math.sin((attacker && attacker.angle) || 0);

    if (isFatal) {
        const activeCapFatal = (typeof fpsCap !== 'undefined' && Number.isFinite(fpsCap)) ? fpsCap : 120;
        const effectiveFpsFatal = activeCapFatal > 0 ? activeCapFatal : 120;
        const fatalHitstop = 2 + Math.max(0, Math.floor((effectiveFpsFatal - 60) / 20));
        if (attacker && typeof attacker.addKill === 'function') attacker.addKill();
        if (typeof victim.die === 'function') victim.die();
        victim.hitstopFrames = fatalHitstop;

        if (canSpawnRagdoll) {
            const finIdx = (typeof finSegmentIndex !== 'undefined') ? Math.max(0, Math.round(finSegmentIndex)) : 2;
            const headHasFins = finIdx >= 0 && finIdx < frontNodes.length;
            const tailHasFins = backNodes.length > 0 && finIdx >= frontNodes.length && (finIdx - frontNodes.length) < backNodes.length;
            const headFinNodeIdx = headHasFins ? finIdx : -1;
            const tailFinNodeIdx = tailHasFins ? (finIdx - frontNodes.length) : -1;

            const headPart = new SeveredPart(
                frontNodes,
                victim.color,
                {
                    x: (victim.vx || 0) + dirX * 50,
                    y: (victim.vy || 0) + dirY * 50
                },
                (Math.random() - 0.5) * 4.5,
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
                cloneVariant ? cloneVariant(victim, true) : null,
                headHasFins,
                false,
                headFinNodeIdx
            );
            headPart.ownerWhale = victim;
            headPart.wasInjured = Boolean(headPart.wasInjured || (typeof victim.isInjured === 'function' ? victim.isInjured() : false));
            if (!hadTailBeforeCut && backNodes.length === 0 && victim.stumpGibProfile) {
                headPart.backGibProfile = victim.stumpGibProfile;
            }
            headPart.ownerName = victim.name;
            headPart.ownerTagText = (typeof victim.getTagText === 'function') ? victim.getTagText() : (victim.name || '');
            headPart.chargeMeter = victim.chargeMeter;
            headPart.maxCharges = victim.maxCharges;
            headPart.team = victim.team;
            headPart.isRobo = victim.isRobo;
            headPart.isPlayer = victim.isPlayer;
            headPart.xpOrbCount = calcXp ? calcXp(victim, frontNodes.length, totalNodes) : 0;
            headPart.hitstopFrames = fatalHitstop;
            ragdollPieces.push(headPart);

            if (victim.isPlayer && typeof playerHeadRagdoll !== 'undefined') {
                playerHeadRagdoll = headPart;
            }

            if (backNodes.length >= 1) {
                const tailPart = new SeveredPart(
                    backNodes,
                    victim.color,
                    {
                        x: (victim.vx || 0) - dirX * 40,
                        y: (victim.vy || 0) - dirY * 40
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
                    cloneVariant ? cloneVariant(victim, false, splitIdx) : null,
                    tailHasFins,
                    false,
                    tailFinNodeIdx
                );
                tailPart.xpOrbCount = calcXp ? calcXp(victim, backNodes.length, totalNodes) : 0;
                if (!hadTailBeforeCut && victim.stumpGibProfile) {
                    tailPart.backGibProfile = victim.stumpGibProfile;
                }
                tailPart.hitstopFrames = fatalHitstop;
                ragdollPieces.push(tailPart);
            }
        }
        if (typeof GameEvents !== 'undefined') {
            GameEvents.emit('whale:killed', { attacker, victim, isHeadshot: false });
        }
    } else {
        const activeCap = (typeof fpsCap !== 'undefined' && Number.isFinite(fpsCap)) ? fpsCap : 120;
        const effectiveFps = activeCap > 0 ? activeCap : 120;
        victim.nodes = frontNodes;
        victim.isHealing = 1;
        if (isCuttingAlreadyDamaged || (victim.damagedCutIndex !== null && victim.damagedCutIndex >= frontNodes.length)) {
            victim.damagedCutIndex = null;
        }
        if (typeof victim.triggerReflexBlink === 'function') victim.triggerReflexBlink(0.3);
        if (typeof bloodDurationSetting !== 'undefined') victim.bleedTimer = bloodDurationSetting;
        if (typeof advProtectionDuration !== 'undefined') victim.protectionTimer = advProtectionDuration;
        victim.hitstopFrames = 2 + Math.max(0, Math.floor((effectiveFps - 60) / 20));
        if (victim.isZombie) victim.hasPermanentStump = false;
        if (typeof victim.recalculateNodeRadii === 'function') victim.recalculateNodeRadii();
        if (typeof victim.onDamaged === 'function') victim.onDamaged();
        if (canSpawnRagdoll && backNodes.length >= 1) {
            const finIdxNF = (typeof finSegmentIndex !== 'undefined') ? Math.max(0, Math.round(finSegmentIndex)) : 2;
            const tailHasFinsNF = finIdxNF >= frontNodes.length && (finIdxNF - frontNodes.length) < backNodes.length;
            const tailFinNodeIdxNF = tailHasFinsNF ? (finIdxNF - frontNodes.length) : -1;
            const tailPart = new SeveredPart(
                backNodes,
                victim.color,
                {
                    x: (victim.vx || 0) + dirX * 70,
                    y: (victim.vy || 0) + dirY * 70
                },
                (Math.random() - 0.5) * 4.5,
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
                cloneVariant ? cloneVariant(victim, false, splitIdx) : null,
                tailHasFinsNF,
                false,
                tailFinNodeIdxNF
            );
            tailPart.xpOrbCount = calcXp ? calcXp(victim, backNodes.length, totalNodes) : 0;
            if (!hadTailBeforeCut && victim.stumpGibProfile) {
                tailPart.backGibProfile = victim.stumpGibProfile;
            }
            victim.stumpGibProfile = null;
            const cutFraction = backNodes.length / totalNodes;
            victim.totalXpConsumed = Math.max(0, Math.round((victim.totalXpConsumed || 0) * (1.0 - cutFraction)));
            ragdollPieces.push(tailPart);
        }
        if (attacker && typeof attacker.addKill === 'function') attacker.addKill();
        if (typeof GameEvents !== 'undefined') {
            GameEvents.emit('whale:sliced', { attacker, victim, percentCut, cutIndex });
        }
    }
}

/**
 * Milestone 5: Weapon-vs-Weapon Clashing and Weapon-vs-Body Strike Resolution.
 * Supports Sword (75%, impale instant-kills unarmored, reduced vs armor/shield, low KB/daze),
 * Axe (66%, top-heavy bash/KB, slices exposed segments, poor head-on stab), and
 * Mace/Flail (60% Matter.js chain, no head-on slash/bash, immense KB/concussive/clash,
 * wide-area multi-segment HP damage, excels at breaking weapons/armor/shields, flank shield bypass).
 *
 * Strictly NO weapon impact FX (no sparks, blood, splatter, shockwaves, shake, or slash ribbons).
 */
function _isAxeSidewaysHit(attacker, victim, weapon, wLine, minSideSpd) {
    if (!weapon || !weapon.isAxe) return true;
    const ux = wLine.dirX;
    const uy = wLine.dirY;
    const px = -uy;
    const py = ux;
    let tipVx = 0;
    let tipVy = 0;
    if (Number.isFinite(weapon.tipVx) && Number.isFinite(weapon.tipVy)) {
        tipVx = weapon.tipVx;
        tipVy = weapon.tipVy;
    } else {
        const len = wLine.length || 72;
        const w = weapon.swingAngVel || 0;
        tipVx = (attacker.vx || 0) + px * (w * len * 0.8);
        tipVy = (attacker.vy || 0) + py * (w * len * 0.8);
    }
    const rvx = tipVx - (victim.vx || 0);
    const rvy = tipVy - (victim.vy || 0);
    const axialSpd = Math.abs(rvx * ux + rvy * uy);
    const sideSpd = Math.abs(rvx * px + rvy * py);
    // Reject straight-on pokes (~39° cone around haft); require genuine sideways blade swing
    return sideSpd >= (minSideSpd !== undefined ? minSideSpd : 60) && sideSpd >= axialSpd * 0.80;
}

function _clamp01(v) {
    return v <= 0 ? 0 : (v >= 1 ? 1 : v);
}

const _shdHitResScratch = { absorbed: 0, overflow: 0 };

function _getWeaponMaxArmorDamage(weapon, subKind) {
    if (!weapon) return 0;
    if (weapon.isSword) {
        if (subKind === 'stab') return (typeof weapon.armorStabMaxDmg === 'number') ? weapon.armorStabMaxDmg : 100;
        if (subKind === 'clash') return (typeof weapon.armorClashMaxDmg === 'number') ? weapon.armorClashMaxDmg : 20;
        return (typeof weapon.armorSlashMaxDmg === 'number') ? weapon.armorSlashMaxDmg : 40;
    }
    if (weapon.isAxe) return (typeof weapon.armorStrikeMaxDmg === 'number') ? weapon.armorStrikeMaxDmg : 40;
    if (weapon.isFlail) return (typeof weapon.armorStrikeMaxDmg === 'number') ? weapon.armorStrikeMaxDmg : 50;
    return (typeof weapon.armorStrikeMaxDmg === 'number') ? weapon.armorStrikeMaxDmg : (weapon.baseDamage || 30);
}

function _applyShieldDurabilityHit(shield, rawShieldDmg) {
    _shdHitResScratch.absorbed = 0;
    _shdHitResScratch.overflow = 0;
    if (!shield || !(rawShieldDmg > 0)) return _shdHitResScratch;
    const prevHp = (typeof shield.durability === 'number' && Number.isFinite(shield.durability)) ? Math.max(0, shield.durability) : 0;
    _shdHitResScratch.absorbed = Math.min(prevHp, rawShieldDmg);
    _shdHitResScratch.overflow = Math.max(0, rawShieldDmg - prevHp);
    if (typeof shield.applyDurabilityDamage === 'function') {
        shield.applyDurabilityDamage(rawShieldDmg);
    }
    return _shdHitResScratch;
}

function _computeBlowStrength(vEff, vMin, vMax) {
    const span = Math.max(1e-3, vMax - vMin);
    return _clamp01((vEff - vMin) / span);
}

function _isInIntArray(arr, len, val) {
    for (let i = 0; i < len; i++) {
        if (arr[i] === val) return true;
    }
    return false;
}

/**
 * Selects up to `maxCount` closest unique segment indices from _hitNodeIdxScratch/_hitNodeDistSqScratch.
 * Zero allocations; outputs ascending distance order.
 */
function _pickClosestPrimarySegments(hitCount, maxCount, outSegs, outDistSq) {
    const limit = Math.min(maxCount, hitCount, outSegs.length);
    let chosen = 0;
    for (let k = 0; k < limit; k++) {
        let bestIdx = -1;
        let bestDistSq = Infinity;
        for (let i = 0; i < hitCount; i++) {
            const sIdx = _hitNodeIdxScratch[i];
            if (_isInIntArray(outSegs, chosen, sIdx)) continue;
            const dSq = _hitNodeDistSqScratch[i];
            if (dSq < bestDistSq) {
                bestDistSq = dSq;
                bestIdx = sIdx;
            }
        }
        if (bestIdx === -1) break;
        outSegs[chosen] = bestIdx;
        if (outDistSq) outDistSq[chosen] = bestDistSq;
        chosen++;
    }
    return chosen;
}

/**
 * Collects unique valid adjacent (index - 1 or index + 1) segments around `primarySegs`,
 * strictly excluding any segment already in `primarySegs`, sorted ascending by squared distance to (refX, refY).
 * Zero allocations.
 */
function _collectAdjacentNonPrimaryNeighbors(primarySegs, primaryCount, totalNodes, nodes, refX, refY, outCands, outDistSq) {
    let count = 0;
    const maxCands = outCands.length;
    for (let p = 0; p < primaryCount; p++) {
        const idx = primarySegs[p];
        for (let dir = -1; dir <= 1; dir += 2) {
            const nb = idx + dir;
            if (nb < 0 || nb >= totalNodes) continue;
            if (_isInIntArray(primarySegs, primaryCount, nb)) continue;
            if (_isInIntArray(outCands, count, nb)) continue;
            if (count >= maxCands) break;
            const nd = nodes[nb];
            const dx = (nd ? nd.x : refX) - refX;
            const dy = (nd ? nd.y : refY) - refY;
            outCands[count] = nb;
            outDistSq[count] = dx * dx + dy * dy;
            count++;
        }
    }
    // Insertion sort ascending by distance (tiny count <= 4)
    for (let i = 1; i < count; i++) {
        const cIdx = outCands[i];
        const cDist = outDistSq[i];
        let j = i - 1;
        while (j >= 0 && outDistSq[j] > cDist) {
            outCands[j + 1] = outCands[j];
            outDistSq[j + 1] = outDistSq[j];
            j--;
        }
        outCands[j + 1] = cIdx;
        outDistSq[j + 1] = cDist;
    }
    return count;
}

/**
 * Enters sword/axe slice clip-through state using the weapon's configured clip & duration ranges.
 */
function _enterBladeSlice(weapon, victim, segIndices, segCount, blowStrength, hitX, hitY, nodes, hitSegIndex) {
    if (!weapon || segCount <= 0 || typeof weapon.startSlice !== 'function') return false;
    const s = Math.max(0, Math.min(1, Number(blowStrength) || 0));
    const defaultMin = weapon.isAxe ? (1 / 12) : (1 / 6);
    const defaultMax = weapon.isAxe ? (1 / 4) : (1 / 2);
    const cMin = (weapon.sliceClipMin !== undefined) ? weapon.sliceClipMin : defaultMin;
    const cMax = (weapon.sliceClipMax !== undefined) ? weapon.sliceClipMax : defaultMax;
    const clipFrac = cMin + (cMax - cMin) * s;
    const dMin = (weapon.sliceDurationMin !== undefined) ? weapon.sliceDurationMin : (weapon.isAxe ? 0.04 : 0.08);
    const dMax = (weapon.sliceDurationMax !== undefined) ? weapon.sliceDurationMax : (weapon.isAxe ? 0.09 : 0.18);
    const sliceDur = dMin + (dMax - dMin) * s;
    const primaryNd = (nodes && hitSegIndex >= 0 && hitSegIndex < nodes.length) ? nodes[hitSegIndex] : null;
    const ndx = (primaryNd ? primaryNd.x : victim.x) - hitX;
    const ndy = (primaryNd ? primaryNd.y : victim.y) - hitY;
    const ndl = Math.sqrt(ndx * ndx + ndy * ndy) || 1;
    return weapon.startSlice(victim, segIndices, segCount, clipFrac, sliceDur, hitX, hitY, ndx / ndl, ndy / ndl);
}

/**
 * Enters sword-style tusk slice clip-through state using Narwhal's clip & duration ranges.
 */
function _enterTuskSlice(attacker, victim, segIndices, segCount, strength, hitX, hitY, nodes, hitSegIndex) {
    if (!attacker || segCount <= 0 || typeof attacker.startTuskSlice !== 'function') return false;
    const s = Math.max(0, Math.min(1, Number(strength) || 0));
    const cMin = (typeof attacker.tuskSliceClipMin === 'number') ? attacker.tuskSliceClipMin : (1 / 6);
    const cMax = (typeof attacker.tuskSliceClipMax === 'number') ? attacker.tuskSliceClipMax : (1 / 2);
    const clipFrac = cMin + (cMax - cMin) * s;
    const sliceDur = 0.08 + 0.10 * s;
    const primaryNd = (nodes && hitSegIndex >= 0 && hitSegIndex < nodes.length) ? nodes[hitSegIndex] : null;
    const ndx = (primaryNd ? primaryNd.x : victim.x) - hitX;
    const ndy = (primaryNd ? primaryNd.y : victim.y) - hitY;
    const ndl = Math.sqrt(ndx * ndx + ndy * ndy) || 1;
    return attacker.startTuskSlice(victim, segIndices, segCount, clipFrac, sliceDur, hitX, hitY, ndx / ndl, ndy / ndl);
}

/**
 * Suppresses hard solid tusk-body deflection while a tusk is actively slicing through the struck segment,
 * allowing penetration up to `tuskSliceClipFraction` of segment width before softly damping deeper travel.
 */
function _tryTuskSliceDeflectionBypass(attacker, victim, hitX, hitY, nodes, hitSegIndex, atkDirX, atkDirY, strikeSpeed, atkKbMult) {
    if (!attacker || !(attacker.tuskSliceTimer > 0) || attacker.activeTuskSliceTarget !== victim) {
        return false;
    }
    if (typeof attacker.isTuskSlicingSegment !== 'function' || !attacker.isTuskSlicingSegment(victim, hitSegIndex)) {
        return false;
    }
    const nd = (nodes && hitSegIndex >= 0 && hitSegIndex < nodes.length) ? nodes[hitSegIndex] : null;
    if (!nd) return false;
    const segR = nd.radius || 14;
    const cMin = (typeof attacker.tuskSliceClipMin === 'number') ? attacker.tuskSliceClipMin : (1 / 6);
    const cMax = (typeof attacker.tuskSliceClipMax === 'number') ? attacker.tuskSliceClipMax : (1 / 2);
    const clipFrac = Math.max(cMin, Math.min(cMax, attacker.tuskSliceClipFraction || cMin));
    const maxClipDepth = (segR * 2.0) * clipFrac;
    const minAllowedDist = Math.max(0, segR - maxClipDepth);
    const dist = Math.sqrt((nd.x - hitX) * (nd.x - hitX) + (nd.y - hitY) * (nd.y - hitY));
    if (dist > minAllowedDist) {
        return true;
    }
    const dampMult = (typeof atkKbMult === 'number' && Number.isFinite(atkKbMult)) ? atkKbMult * 0.35 : 0.35;
    _resolveSolidTuskBodyCollision(attacker, victim, nd, hitX, hitY, atkDirX, atkDirY, strikeSpeed, dampMult);
    return true;
}

/**
 * Suppresses hard solid-wall deflection for sword/axe segments actively inside a Slice clip-through window,
 * allowing penetration up to `sliceClipFraction` of segment width before softly resisting deeper travel.
 */
function _trySwordSliceDeflectionBypass(attacker, victim, hitX, hitY, nodes, hitSegIndex, wLine, weapon) {
    if (!weapon || (!weapon.isSword && !weapon.isAxe) || !(weapon.sliceTimer > 0) || weapon.activeSliceTarget !== victim) {
        return false;
    }
    if (typeof weapon._isArmActiveForCarrier === 'function' && attacker && !weapon._isArmActiveForCarrier(attacker)) {
        return false;
    }
    if (typeof weapon.isSlicingSegment !== 'function' || !weapon.isSlicingSegment(victim, hitSegIndex)) {
        return false;
    }
    const nd = nodes[hitSegIndex];
    if (!nd) return false;
    const segR = nd.radius || 14;
    const cMin = (typeof weapon.sliceClipMin === 'number') ? weapon.sliceClipMin : (1 / 6);
    const cMax = (typeof weapon.sliceClipMax === 'number') ? weapon.sliceClipMax : (1 / 2);
    const clipFrac = Math.max(cMin, Math.min(cMax, weapon.sliceClipFraction || cMin));
    const maxClipDepth = (segR * 2.0) * clipFrac;
    const minAllowedDist = Math.max(0, segR - maxClipDepth);
    const dist = Math.sqrt((nd.x - hitX) * (nd.x - hitX) + (nd.y - hitY) * (nd.y - hitY));
    if (dist > minAllowedDist) {
        // Inside allowed clip depth — bypass solid deflection so blade cuts smoothly through flesh
        return true;
    }
    // Reached clip depth limit — softly damp further inward travel without hard bounce
    _applyWeaponSolidDeflection(attacker, victim, hitX, hitY, nd, wLine, weapon, 0.35);
    return true;
}

/**
 * Applies collision recoil strictly to the Mace/Flail spiked ball (MatterFlailChain.headBody),
 * updating both velocity and Verlet positionPrev so the bounce persists into the next step.
 */
function _applyFlailHeadRecoil(weapon, dvx, dvy) {
    if (!weapon || !weapon.isFlail || !weapon.chain || !weapon.chain.headBody) return;
    const hb = weapon.chain.headBody;
    const stepDt = (typeof dt !== 'undefined' && dt > 0.001 && dt <= 0.05) ? dt : 0.016;
    const curVx = (hb.velocity && Number.isFinite(hb.velocity.x)) ? hb.velocity.x : 0;
    const curVy = (hb.velocity && Number.isFinite(hb.velocity.y)) ? hb.velocity.y : 0;
    let nextVx = curVx + dvx;
    let nextVy = curVy + dvy;
    const maxSpd = 1200;
    const spd = Math.sqrt(nextVx * nextVx + nextVy * nextVy);
    if (spd > maxSpd && spd > 1e-6) {
        const s = maxSpd / spd;
        nextVx *= s;
        nextVy *= s;
    }
    if (hb.velocity) {
        hb.velocity.x = nextVx;
        hb.velocity.y = nextVy;
    }
    if (hb.position && hb.positionPrev) {
        hb.positionPrev.x = hb.position.x - nextVx * stepDt;
        hb.positionPrev.y = hb.position.y - nextVy * stepDt;
    }
}

/**
 * Scales the Mace/Flail spiked ball's momentum (velocity + Verlet positionPrev)
 * when it clips/plows through a whale, armor, or shield.
 */
function _dampFlailHeadMomentum(weapon, retainFrac) {
    if (!weapon || !weapon.isFlail || !weapon.chain || !weapon.chain.headBody) return;
    const hb = weapon.chain.headBody;
    const f = Math.max(0.0, Math.min(1.0, retainFrac));
    const stepDt = (typeof dt !== 'undefined' && dt > 0.001 && dt <= 0.05) ? dt : 0.016;
    const curVx = (hb.velocity && Number.isFinite(hb.velocity.x)) ? hb.velocity.x : 0;
    const curVy = (hb.velocity && Number.isFinite(hb.velocity.y)) ? hb.velocity.y : 0;
    const nextVx = curVx * f;
    const nextVy = curVy * f;
    if (hb.velocity) {
        hb.velocity.x = nextVx;
        hb.velocity.y = nextVy;
    }
    if (hb.position && hb.positionPrev) {
        hb.positionPrev.x = hb.position.x - nextVx * stepDt;
        hb.positionPrev.y = hb.position.y - nextVy * stepDt;
    }
}

/**
 * Scales a held Sword or Axe's swing angular momentum (blade swingAngVel, wristSlackVel, and
 * holding flipper angular velocity).
 */
function _dampBladeSwingMomentum(weapon, owner, retainFrac) {
    if (!weapon || (!weapon.isAxe && !weapon.isSword)) return;
    const f = Math.max(0.0, Math.min(1.0, retainFrac));
    if (Number.isFinite(weapon.swingAngVel)) weapon.swingAngVel *= f;
    if (Number.isFinite(weapon._prevSwingAngVel)) weapon._prevSwingAngVel *= f;
    if (Number.isFinite(weapon.wristSlackVel)) weapon.wristSlackVel *= f;
    if (owner && weapon.attachedFlipper) {
        if (weapon.attachedFlipper === 'left' && Number.isFinite(owner.finVelLeft)) {
            owner.finVelLeft *= f;
        } else if (weapon.attachedFlipper === 'right' && Number.isFinite(owner.finVelRight)) {
            owner.finVelRight *= f;
        }
    }
}

function _dampAxeSwingMomentum(weapon, owner, retainFrac) {
    if (!weapon || !weapon.isAxe) return;
    _dampBladeSwingMomentum(weapon, owner, retainFrac);
}

/**
 * Applies shield clip-through penalties:
 * - Overrides axe/mace default momentum loss with a single non-stacking 70% loss (retain 0.30)
 *   on raised shields, or half strength (35% loss, retain 0.65) on unraised shields.
 * - Locks out weapon damage against the blocker for 100 ms (activated or unactivated shields).
 */
function _applyShieldClipPenalty(weapon, owner, shield, blocker) {
    if (!weapon) return false;
    if (blocker && typeof weapon.recordShieldBlockLock === 'function') {
        weapon.recordShieldBlockLock(blocker, 0.10);
    }
    if (shield && typeof weapon.recordShieldClipDamp === 'function' && !weapon.recordShieldClipDamp(shield, 0.18)) {
        return false;
    }
    const isRaised = (shield && typeof shield.isRaised === 'boolean')
        ? shield.isRaised
        : Boolean(blocker && blocker.isShieldRaised && !blocker.isWeaponActive);
    const retainFrac = isRaised ? 0.30 : 0.65;
    if (weapon.isFlail) {
        _dampFlailHeadMomentum(weapon, retainFrac);
    } else if (weapon.isAxe || weapon.isSword) {
        _dampBladeSwingMomentum(weapon, owner, retainFrac);
    }
    return true;
}

/**
 * Applies collision recoil dynamically to a held Sword or Axe around its grip point
 * via damped angular velocity (wristSlackVel), mirroring _applyFlailHeadRecoil so
 * hit/clash knockback drives the blade instead of directly shoving the wielder.
 */
function _applyBladeDynamicRecoil(weapon, hitX, hitY, jx, jy, forceScale) {
    if (!weapon || (!weapon.isSword && !weapon.isAxe)) return 0;
    if (typeof weapon.applyAngularImpulse !== 'function') return 0;
    const jMag = Math.sqrt(jx * jx + jy * jy);
    if (!Number.isFinite(jMag) || jMag < 0.01) return 0;

    const gx = Number.isFinite(weapon.x) ? weapon.x : hitX;
    const gy = Number.isFinite(weapon.y) ? weapon.y : hitY;
    const rx = hitX - gx;
    const ry = hitY - gy;
    const wLen = Math.max(12, weapon.worldLength || weapon.baseWorldLength || 72);
    const wIn = Math.max(0.35, Number(weapon.inertia) || Number(weapon.swingInertia) || 1.1);
    const iWep = Math.max(280, wIn * (wLen * 0.48) * (wLen * 0.48));
    const rCrossJ = rx * jy - ry * jx;

    // Keep collinear / near-grip / axial strikes straight in the flipper instead of forcing an
    // artificial sideways wrist twist; the shoulder recoil spring absorbs the direct blow instead.
    const leverNorm = Math.abs(rCrossJ) / Math.max(1e-4, jMag * wLen * 0.35);
    const straightnessGate = leverNorm <= 0.12 ? 0.0 : (leverNorm >= 0.45 ? 1.0 : (leverNorm - 0.12) / 0.33);
    const effTauJ = rCrossJ * straightnessGate;
    const scale = (typeof forceScale === 'number' && Number.isFinite(forceScale)) ? forceScale : 1.0;
    const dOmega = (effTauJ * scale) / iWep;
    if (!Number.isFinite(dOmega) || Math.abs(dOmega) < 1e-4) return 0;
    weapon._wristSlackHoldTimer = 0;
    weapon._lastKnockbackWasDynamic = true;
    return weapon.applyAngularImpulse(dOmega, { isStatic: false });
}

function _spawnWeaponCombatFX(x, y, fxType, angle, speed, blowStrength, segCol, isSegCut) {
    const fnFX = (typeof globalThis !== 'undefined' && typeof globalThis.spawnTuskClashStrikeFX === 'function')
        ? globalThis.spawnTuskClashStrikeFX
        : (typeof window !== 'undefined' && typeof window.spawnTuskClashStrikeFX === 'function'
            ? window.spawnTuskClashStrikeFX
            : (typeof spawnTuskClashStrikeFX === 'function' ? spawnTuskClashStrikeFX : null));
    if (!fnFX) return;
    const pwrScale = Math.max(0.42, Math.min(1.0, 0.42 + 0.58 * Math.max(0, Math.min(1, blowStrength || 0))));
    const variantRoll = (fxType === 'bash') ? 0 : Math.floor(Math.random() * 3);
    fnFX(x, y, angle, speed, {
        fxType,
        variant: variantRoll,
        powerScale: pwrScale,
        alphaScale: 0.85,
        tintColor: segCol || null,
        tintStrength: segCol ? 0.25 : 0.0,
        isSegmentCutFX: Boolean(isSegCut)
    });
}

function _applyWeaponHitstop(victim) {
    if (!victim || victim.isSquid) return;
    const activeCap = (typeof fpsCap !== 'undefined' && Number.isFinite(fpsCap)) ? fpsCap : 120;
    const effectiveFps = activeCap > 0 ? activeCap : 120;
    const hitstop = 2 + Math.max(0, Math.floor((effectiveFps - 60) / 20));
    if ((victim.hitstopFrames || 0) < hitstop) victim.hitstopFrames = hitstop;
}

function _applyWeaponSolidDeflection(attacker, victim, hitX, hitY, refNode, wLine, weapon, strengthScale) {
    // Prevent double-bouncing if _resolveWeaponVsTusk already resolved this pair on the same substep
    if (weapon && weapon._lastTuskClashVictim === victim && weapon._lastTuskClashStamp === _wepSubstepStamp) {
        return;
    }
    const refX = refNode ? refNode.x : victim.x;
    const refY = refNode ? refNode.y : victim.y;
    const dx = refX - hitX;
    const dy = refY - hitY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const nx = dist > 0.001 ? (dx / dist) : wLine.dirX;
    const ny = dist > 0.001 ? (dy / dist) : wLine.dirY;
    const targetR = (refNode ? (refNode.radius || 14) : (victim.baseWidth || 24) * 0.5) + Math.max(6, wLine.radius || 8);
    const overlap = Math.max(0, targetR - dist);
    const stepDt = (typeof dt !== 'undefined' && dt > 0.001 && dt <= 0.05) ? dt : 0.016;
    const hasDensity = (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled);
    const massA = (hasDensity && typeof attacker.getDensity === 'function') ? Math.max(0.25, attacker.getDensity()) : 1.0;
    const massB = (hasDensity && typeof victim.getDensity === 'function') ? Math.max(0.25, victim.getDensity()) : 1.0;
    const gBounce = (typeof globalBounce !== 'undefined' ? globalBounce : 1.0);
    const wepRest = (weapon && typeof weapon.clashRestitution === 'number') ? weapon.clashRestitution : 0.18;
    const clashRest = Math.max(0.0, Math.min(0.26, wepRest * gBounce));

    // 1. Separated velocity terms (torso momentum vs local flipper/weapon muscle sweep)
    const contactVel = _getWeaponContactVelocity(attacker, weapon, hitX, hitY, _wepContactVelScratch);
    const imp = _computeGroundedImpulse(attacker, victim, weapon, hitX, hitY, nx, ny, contactVel, clashRest, stepDt, _groundedImpScratch);
    const relVn = imp.relBodyVn + imp.relMuscleVn;

    const flipStr = (typeof attacker.getFlipperStrength === 'function' && weapon && weapon.attachedFlipper)
        ? attacker.getFlipperStrength(weapon.attachedFlipper) : massA;
    const muscleEff = (typeof attacker.getFlipperMuscleEfficiency === 'function' && weapon && weapon.attachedFlipper)
        ? attacker.getFlipperMuscleEfficiency(weapon.attachedFlipper) : 1.0;
    const vicResist = massB * (victim.isDashing ? 1.65 : 1.0) * (victim.isMothership ? 3.5 : 1.0);
    const strTot = Math.max(0.05, flipStr + vicResist);
    const blockResist = Math.max(0.20, Math.min(1.0, vicResist / strTot));

    // 2. Apply equal-and-opposite Newton's 3rd law impulses (NO phantom positional torso shoving!)
    // For Mace/Flail, Sword, and Axe strikes against a whale, route recoil strictly to the weapon — never the wielder.
    const isFlail = Boolean(weapon && weapon.isFlail);
    const isDynBlade = Boolean(weapon && (weapon.isSword || weapon.isAxe));
    const skipWielderKb = isFlail || isDynBlade;
    const jScale = Math.max(0.5, Math.min(1.35, Number(strengthScale) || 1.0));
    const jApplied = imp.jTotal * (imp.jMomentum > 0 ? jScale : 1.0);
    let bladeRecoiled = false;
    let flipperTookDynamicHit = false;
    if (jApplied > 0.01) {
        if (imp.invMassB > 0) {
            victim.vx = (victim.vx || 0) + nx * (jApplied * imp.invMassB);
            victim.vy = (victim.vy || 0) + ny * (jApplied * imp.invMassB);
        }
        if (isFlail) {
            const headMass = (weapon.chain && weapon.chain.headBody && weapon.chain.headBody.mass > 0.1)
                ? weapon.chain.headBody.mass : Math.max(0.5, weapon.effectiveMass || weapon.baseMass || 2.85);
            const dvBall = jApplied / headMass;
            _applyFlailHeadRecoil(weapon, -nx * dvBall, -ny * dvBall);
        } else if (isDynBlade) {
            bladeRecoiled = Math.abs(_applyBladeDynamicRecoil(weapon, hitX, hitY, -nx * jApplied, -ny * jApplied, 1.0)) > 0.05;
            if (typeof attacker.applyFlipperCollisionTorque === 'function' && weapon.attachedFlipper && jApplied > 0.5) {
                attacker.applyFlipperCollisionTorque(weapon.attachedFlipper, hitX, hitY, -nx * jApplied, -ny * jApplied, 1.0);
                flipperTookDynamicHit = true;
            }
        } else if (imp.invMassA > 0) {
            attacker.vx = (attacker.vx || 0) - nx * (jApplied * imp.invMassA);
            attacker.vy = (attacker.vy || 0) - ny * (jApplied * imp.invMassA);
        }
        if (typeof victim.applyCollisionTorque === 'function' && jApplied > 0.5) {
            victim.applyCollisionTorque(hitX, hitY, nx * jApplied, ny * jApplied, 1.15 * (weapon.rotationalForceMult || 1.0), 'knockback');
        }
        if (!skipWielderKb && typeof attacker.applyCollisionTorque === 'function' && jApplied > 0.5) {
            attacker.applyCollisionTorque(hitX, hitY, -nx * jApplied, -ny * jApplied, 0.85, 'knockback');
        }
    }

    // 3. Stage A: Overflow demand + overlap feed directly into wrist slack yield
    // (Skip on frames where dynamic blade or flipper spring recoil already absorbed the strike
    // so straight-on hits retain blade straightness instead of forcing a sideways twist.)
    let slackRes = _wepSlackScratch;
    slackRes.overflowRatio = 0;
    slackRes.slackSaturated = false;
    slackRes.pressure = blockResist * 0.5;
    if (weapon && !isFlail && !bladeRecoiled && !flipperTookDynamicHit && typeof weapon.applyWristContactDeflection === 'function') {
        const overflowLoad = Math.min(1.0, imp.jOverflow / Math.max(1.0, imp.fMuscle * stepDt * 3.5 + 16.0));
        const pressureLoad = Math.max(overflowLoad, Math.min(1.0, blockResist * (overlap > 0.1 ? 0.65 : 0.35)));
        slackRes = weapon.applyWristContactDeflection(hitX, hitY, -nx, -ny, overlap, Math.max(0, relVn), pressureLoad, _wepSlackScratch);
    }

    // 4. Stage B: Escalate to flipper shoulder pivot ONLY when slack saturates OR pressure exceeds strength cap (skip wielder for flail; avoid double-applying when dynamic recoil already torqued flipper)
    if (!isFlail && !flipperTookDynamicHit && (!isDynBlade || !bladeRecoiled)) {
        const strengthCap = Math.max(0.05, flipStr * muscleEff);
        if (slackRes.slackSaturated || slackRes.pressure > strengthCap) {
            const loadP = Math.max(slackRes.pressure, Math.min(1.0, slackRes.overflowRatio));
            _registerWeaponFlipperContactBlock(attacker, weapon, hitX, hitY, nx, ny, relVn <= 15 ? Math.min(1.0, blockResist * 1.25) : blockResist, loadP);
            if (typeof attacker.applyFlipperCollisionTorque === 'function' && weapon && weapon.attachedFlipper && (imp.jOverflow > 0.1 || overlap > 0.25)) {
                const reactMag = Math.min(95, overlap * 5.0 + imp.jOverflow * 0.75 + jApplied * 0.25) * blockResist;
                attacker.applyFlipperCollisionTorque(weapon.attachedFlipper, hitX, hitY, -nx * reactMag, -ny * reactMag, imp.jOverflow > 4 ? 1.15 : 0.72);
            }
        }
    }
}

/**
 * Resolves solid physical collision for ALL held shields (lowered OR raised OR bashing)
 * against enemy whale body segments, enemy tusks, and enemy held weapons so shields
 * never clip through entities and never pivot loosely on contact.
 */
function _resolveHeldShieldSolidCollisions(alive, count) {
    const distSeg = (typeof distToSegment === 'function') ? distToSegment : null;
    const cfg = (typeof SHIELD_CONFIG !== 'undefined' && SHIELD_CONFIG) ? SHIELD_CONFIG : null;
    const blockKbMult = (cfg && cfg.blockKnockbackMult > 0) ? cfg.blockKnockbackMult : 0.40;

    for (let i = 0; i < count; i++) {
        const a = alive[i];
        if (!a || a.isDead || a.isMothership || a.isSquid) continue;
        const shd = a.heldShield || (
            (a.leftFlipperItem && a.leftFlipperItem.isShield) ? a.leftFlipperItem
                : ((a.rightFlipperItem && a.rightFlipperItem.isShield) ? a.rightFlipperItem : null)
        );
        if (!shd || shd.isDead || shd.isBroken) continue;

        const lineA = (typeof shd.getSegmentLine === 'function') ? shd.getSegmentLine(_shieldLineScratchA)
            : (typeof getShieldSegmentLine === 'function' ? getShieldSegmentLine(shd, _shieldLineScratchA) : null);
        if (!lineA || !(lineA.length > 0)) continue;

        const shdRad = Math.max(7, (lineA.thickness || shd.thickness || 12) * 0.55);
        const midAX = (lineA.rootX + lineA.tipX) * 0.5;
        const midAY = (lineA.rootY + lineA.tipY) * 0.5;
        const segDx = lineA.tipX - lineA.rootX;
        const segDy = lineA.tipY - lineA.rootY;
        const segLenSq = segDx * segDx + segDy * segDy;
        const isBlocking = Boolean(!a.isShieldBashing && !shd.isBashing);

        for (let j = 0; j < count; j++) {
            if (i === j) continue;
            const b = alive[j];
            if (!b || b.isDead || b.isMothership || b.isSquid) continue;
            if (typeof areFriendlyNonHostile === 'function' ? areFriendlyNonHostile(a, b) : (a.team !== 0 && a.team === b.team)) continue;
            if (typeof areInLoveProtected === 'function' && areInLoveProtected(a, b)) continue;
            if (Math.abs(b.x - midAX) > 260 || Math.abs(b.y - midAY) > 260) continue;

            const densA = (typeof a.getDensity === 'function') ? Math.max(0.25, a.getDensity()) : 1.0;
            const densB = (typeof b.getDensity === 'function') ? Math.max(0.25, b.getDensity()) : 1.0;
            const invA = 1.0 / densA;
            const invB = 1.0 / densB;
            const invSum = Math.max(0.001, invA + invB);

            // A) Held Shield vs Enemy Whale Body Segments (solid separation + closing velocity cancel)
            const bNodes = b.nodes;
            if (bNodes && bNodes.length > 0) {
                let bestOverlap = 0;
                let bestNx = 0;
                let bestNy = 0;
                let bestNodeIdx = -1;
                for (let nIdx = 0; nIdx < bNodes.length; nIdx++) {
                    const nd = bNodes[nIdx];
                    const nR = nd.radius || 14;
                    const sumR = nR + shdRad;
                    // Closest point on shield segment to node center
                    const t = segLenSq > 0.0001
                        ? Math.max(0, Math.min(1, ((nd.x - lineA.rootX) * segDx + (nd.y - lineA.rootY) * segDy) / segLenSq))
                        : 0.5;
                    const cx = lineA.rootX + segDx * t;
                    const cy = lineA.rootY + segDy * t;
                    const dx = nd.x - cx;
                    const dy = nd.y - cy;
                    if (dx > sumR || dx < -sumR || dy > sumR || dy < -sumR) continue;
                    const dSq = dx * dx + dy * dy;
                    if (dSq >= sumR * sumR) continue;
                    const d = Math.sqrt(dSq);
                    const overlap = sumR - d;
                    if (overlap > bestOverlap) {
                        bestOverlap = overlap;
                        bestNodeIdx = nIdx;
                        if (d > 0.001) {
                            bestNx = dx / d;
                            bestNy = dy / d;
                        } else {
                            bestNx = lineA.normalX || Math.cos(a.angle || 0);
                            bestNy = lineA.normalY || Math.sin(a.angle || 0);
                            if ((b.x - a.x) * bestNx + (b.y - a.y) * bestNy < 0) {
                                bestNx = -bestNx;
                                bestNy = -bestNy;
                            }
                        }
                    }
                }

                if (bestOverlap > 0.05) {
                    const shareA = isBlocking ? Math.min(0.45, (invA / invSum) * blockKbMult) : (invA / invSum);
                    const shareB = 1.0 - shareA;
                    const sep = Math.min(20, bestOverlap * 0.85);
                    if (!a.isMothership) {
                        a.x -= bestNx * sep * shareA;
                        a.y -= bestNy * sep * shareA;
                        if (a.nodes && a.nodes[0]) {
                            a.nodes[0].x -= bestNx * sep * shareA;
                            a.nodes[0].y -= bestNy * sep * shareA;
                        }
                    }
                    b.x += bestNx * sep * shareB;
                    b.y += bestNy * sep * shareB;
                    if (bestNodeIdx === 0 && b.nodes[0]) {
                        b.nodes[0].x = b.x;
                        b.nodes[0].y = b.y;
                    } else if (bestNodeIdx > 0 && b.nodes[bestNodeIdx]) {
                        b.nodes[bestNodeIdx].x += bestNx * sep * shareB;
                        b.nodes[bestNodeIdx].y += bestNy * sep * shareB;
                    }

                    // Cancel closing relative velocity along contact normal (restitution 0.18)
                    const relVn = ((b.vx || 0) - (a.vx || 0)) * bestNx + ((b.vy || 0) - (a.vy || 0)) * bestNy;
                    if (relVn < 0) {
                        const jImp = -1.18 * relVn;
                        if (!a.isMothership) {
                            a.vx = (a.vx || 0) - bestNx * jImp * shareA;
                            a.vy = (a.vy || 0) - bestNy * jImp * shareA;
                        }
                        b.vx = (b.vx || 0) + bestNx * jImp * shareB;
                        b.vy = (b.vy || 0) + bestNy * jImp * shareB;
                    }
                    if (typeof a.updateSpine === 'function') a.updateSpine(0);
                    if (typeof b.updateSpine === 'function') b.updateSpine(0);
                }
            }

            // B) Held Shield vs Enemy Tusk Segment (stops tusks from clipping through the shield face!)
            if (typeof b.getTuskLine === 'function') {
                const tusk = b.getTuskLine();
                if (tusk && !tusk.isDummy) {
                    const tHit = (typeof lineIntersectScratch === 'function')
                        ? lineIntersectScratch(lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY)
                        : lineIntersect(lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY);
                    const tipClose = (!tHit && distSeg)
                        ? (distSeg(tusk.tipX, tusk.tipY, lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY) <= shdRad + 3)
                        : false;
                    if (tHit || tipClose) {
                        const hx = tHit ? tHit.x : tusk.tipX;
                        const hy = tHit ? tHit.y : tusk.tipY;
                        let snx = lineA.normalX || Math.cos(a.angle || 0);
                        let sny = lineA.normalY || Math.sin(a.angle || 0);
                        if ((b.x - a.x) * snx + (b.y - a.y) * sny < 0) {
                            snx = -snx;
                            sny = -sny;
                        }
                        // Bypass hard shield push-out while attacker's tusk is actively clipping through this shield
                        const tuskBypassingShield = (typeof b.isTuskSlicingSegment === 'function') && b.isTuskSlicingSegment(a, -1);
                        if (!tuskBypassingShield) {
                            b.x += snx * 4.5;
                            b.y += sny * 4.5;
                            if (b.nodes && b.nodes[0]) {
                                b.nodes[0].x += snx * 4.5;
                                b.nodes[0].y += sny * 4.5;
                            }
                            const relVn = ((b.vx || 0) - (a.vx || 0)) * snx + ((b.vy || 0) - (a.vy || 0)) * sny;
                            if (relVn < 0) {
                                const jImp = -1.25 * relVn;
                                b.vx = (b.vx || 0) + snx * jImp * 0.72;
                                b.vy = (b.vy || 0) + sny * jImp * 0.72;
                                a.vx = (a.vx || 0) - snx * jImp * (isBlocking ? 0.28 * blockKbMult : 0.28);
                                a.vy = (a.vy || 0) - sny * jImp * (isBlocking ? 0.28 * blockKbMult : 0.28);
                            }
                        }
                        const _canChk = (typeof b.canHitTuskSegment === 'function');
                        const _canRec = (typeof b.recordTuskSegmentHit === 'function');
                        if (isBlocking && (!_canChk || b.canHitTuskSegment(a, -24))) {
                            if (_canRec) b.recordTuskSegmentHit(a, -24, 0.20);
                            const atkSpd = Math.sqrt((b.vx || 0) * (b.vx || 0) + (b.vy || 0) * (b.vy || 0));
                            const blowS = Math.max(0, Math.min(1, (atkSpd - 90) / 560));
                            const baseF = 180 + atkSpd * 0.65;
                            // Blocked tusk blows wear shield durability
                            const _tDurBaseS = _getShieldStaminaDamage('tusk', blowS);
                            if (typeof shd.applyDurabilityDamage === 'function') {
                                shd.applyDurabilityDamage(Math.max(4, _tDurBaseS * 0.45));
                            }
                            if (typeof GameEvents !== 'undefined') {
                                GameEvents.emit('shield:blocked', { defender: a, attacker: b, shield: shd, kind: 'tusk', staminaDamage: 0, x: hx, y: hy });
                            }
                            _enterTuskSlice(b, a, _shieldSliceSegsScratch, 1, blowS, hx, hy, null, -1);
                            if (b.isDashing) {
                                b.isDashing = false;
                                b.postDashBubbleTimer = (typeof postDashBubbleDuration !== 'undefined' ? postDashBubbleDuration : 0.35);
                            }
                            if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') sfx.playClashAt(hx, hy);
                        }
                    }
                }
            }

            // C) Held Shield vs Enemy Held Weapons (blocks blades directly on the shield face!)
            const wCountB = _fillHeldWeapons(b, _weaponSlotsScratchB);
            for (let wbIdx = 0; wbIdx < wCountB; wbIdx++) {
                const wB = _weaponSlotsScratchB[wbIdx];
                if (!wB || wB.isThrownWeapon) continue;
                const lineB = (typeof wB.getSegmentLine === 'function') ? wB.getSegmentLine(_weaponLineScratchB) : null;
                if (!lineB) continue;
                const wHit = (typeof lineIntersectScratch === 'function')
                    ? lineIntersectScratch(lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY, lineB.rootX, lineB.rootY, lineB.tipX, lineB.tipY)
                    : lineIntersect(lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY, lineB.rootX, lineB.rootY, lineB.tipX, lineB.tipY);
                let axeHit = false;
                let axeHx = 0;
                let axeHy = 0;
                if (!wHit && wB.isAxe) {
                    const aux = lineB.dirX;
                    const auy = lineB.dirY;
                    const apx = -auy;
                    const apy = aux;
                    const aSc = Math.min(1.54, (wB.levelScale || 1.0) * 1.10);
                    const headCX = lineB.rootX + aux * (lineB.length * 0.855);
                    const headCY = lineB.rootY + auy * (lineB.length * 0.855);
                    const bladeW = 23.0 * aSc;
                    const bladeH = 12.2 * aSc;
                    const headHitR = shdRad + Math.max(5.5, bladeH * 0.72);
                    _closestPointsSegSeg(
                        headCX - apx * bladeW, headCY - apy * bladeW,
                        headCX + apx * bladeW, headCY + apy * bladeW,
                        lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY,
                        _segSegScratch
                    );
                    if (_segSegScratch.dSq <= headHitR * headHitR) {
                        axeHit = true;
                        axeHx = (_segSegScratch.x1 + _segSegScratch.x2) * 0.5;
                        axeHy = (_segSegScratch.y1 + _segSegScratch.y2) * 0.5;
                    }
                }
                const flailHit = (!wHit && !axeHit && wB.isFlail && distSeg)
                    ? (distSeg(lineB.tipX, lineB.tipY, lineA.rootX, lineA.rootY, lineA.tipX, lineA.tipY) <= shdRad + (lineB.radius || 12))
                    : false;
                if (!wHit && !axeHit && !flailHit) continue;
                const hx = wHit ? wHit.x : (axeHit ? axeHx : lineB.tipX);
                const hy = wHit ? wHit.y : (axeHit ? axeHy : lineB.tipY);
                if (wB.canBypassShieldOnFlank && isBlocking && !_isWeaponBlockedByShield(b, a, wB, hx, hy, lineB.tipX, lineB.tipY)) {
                    continue;
                }

                let snx = lineA.normalX || Math.cos(a.angle || 0);
                let sny = lineA.normalY || Math.sin(a.angle || 0);
                if ((b.x - a.x) * snx + (b.y - a.y) * sny < 0) {
                    snx = -snx;
                    sny = -sny;
                }
                const bladeBypassingShield = Boolean((wB.isSword || wB.isAxe) && typeof wB.isSlicingSegment === 'function' && wB.isSlicingSegment(a, -1));
                const relVn = ((b.vx || 0) - (a.vx || 0)) * snx + ((b.vy || 0) - (a.vy || 0)) * sny;
                if (!bladeBypassingShield) {
                    if (wB.isFlail) {
                        _applyFlailHeadRecoil(wB, snx * 180, sny * 180);
                    } else if (wB.isSword || wB.isAxe) {
                        if (relVn < 0) {
                            const jImp = -1.2 * relVn;
                            a.vx = (a.vx || 0) - snx * jImp * (isBlocking ? 0.28 * blockKbMult : 0.28);
                            a.vy = (a.vy || 0) - sny * jImp * (isBlocking ? 0.28 * blockKbMult : 0.28);
                        }
                        const wMassB = Math.max(0.35, wB.effectiveMass || wB.baseMass || 1.0);
                        const bladeJ = (relVn < 0) ? Math.max(120, -1.2 * relVn * 0.72) : 140;
                        _applyBladeDynamicRecoil(wB, hx, hy, snx * bladeJ * wMassB, sny * bladeJ * wMassB, 1.0);
                        if (typeof b.applyFlipperCollisionTorque === 'function' && wB.attachedFlipper) {
                            b.applyFlipperCollisionTorque(wB.attachedFlipper, hx, hy, snx * bladeJ, sny * bladeJ, 1.0);
                        }
                    } else {
                        if (relVn < 0) {
                            const jImp = -1.2 * relVn;
                            b.vx = (b.vx || 0) + snx * jImp * 0.72;
                            b.vy = (b.vy || 0) + sny * jImp * 0.72;
                            a.vx = (a.vx || 0) - snx * jImp * (isBlocking ? 0.28 * blockKbMult : 0.28);
                            a.vy = (a.vy || 0) - sny * jImp * (isBlocking ? 0.28 * blockKbMult : 0.28);
                        }
                        b.x += snx * 3.0;
                        b.y += sny * 3.0;
                        if (b.nodes && b.nodes[0]) { b.nodes[0].x += snx * 3.0; b.nodes[0].y += sny * 3.0; }
                    }
                }

                if (isBlocking && (typeof wB.canHitTarget !== 'function' || (wB.canHitTarget(shd, 0.20) && wB.canHitTarget(a, 0.20)))) {
                    const gSpdShd = (typeof globalBaseSpeed !== 'undefined' && globalBaseSpeed > 0) ? globalBaseSpeed : 1.0;
                    const bodySpdB = Math.sqrt((b.vx || 0) * (b.vx || 0) + (b.vy || 0) * (b.vy || 0));
                    const tipSpdB = (wB.isFlail && wB.chain && typeof wB.chain.getHeadSpeed === 'function')
                        ? wB.chain.getHeadSpeed()
                        : (wB.tipSpeed || 0);
                    const effSpd = Math.max(bodySpdB, tipSpdB);
                    const isArmActiveB = (typeof wB._isArmActiveForCarrier === 'function')
                        ? wB._isArmActiveForCarrier(b)
                        : Boolean(wB.isWeaponActive || b.isWeaponActive);
                    const minStrikeB = (wB.minStrikeSpeed !== undefined ? wB.minStrikeSpeed : 70) * gSpdShd;
                    if (!isArmActiveB || effSpd < minStrikeB) continue;

                    if (typeof wB.recordHitTarget === 'function') {
                        wB.recordHitTarget(shd);
                        wB.recordHitTarget(a);
                    }
                    const blowS = _clamp01((effSpd - minStrikeB) / Math.max(1, 580 * gSpdShd));
                    const massF = wB.combatMassFavor || 1.0;
                    const kbEst = (145 + Math.min(340, effSpd * 0.45)) * (wB.knockbackMult || 1.0) * massF;
                    // Compute direct shield durability damage using the weapon's normal damage × shieldDamageMult
                    let rawHitDmg = 0;
                    let shdMult = (typeof wB.shieldDamageMult === 'number') ? wB.shieldDamageMult : 0.70;
                    if (wB.isAxe) {
                        const axMinSpd = (wB.slashSpeedMin !== undefined ? wB.slashSpeedMin : 85) * gSpdShd;
                        const axMaxSpd = Math.max(axMinSpd + 1, (wB.slashSpeedMax !== undefined ? wB.slashSpeedMax : 650) * gSpdShd);
                        const axS = _computeBlowStrength(effSpd, axMinSpd, axMaxSpd);
                        const axMin = (wB.slashDmgMin !== undefined) ? wB.slashDmgMin : 40;
                        const axMax = (wB.slashDmgMax !== undefined) ? wB.slashDmgMax : 150;
                        rawHitDmg = (axMin + (axMax - axMin) * axS) * (b && !b.isPlayer ? 0.70 : 1.0);
                        shdMult = (typeof wB.shieldDamageMult === 'number') ? wB.shieldDamageMult : 0.80;
                    } else if (wB.isFlail) {
                        const mcMinSpd = (wB.hitSpeedMin !== undefined ? wB.hitSpeedMin : 123.5) * gSpdShd;
                        const mcMaxSpd = Math.max(mcMinSpd + 1, (wB.hitSpeedMax !== undefined ? wB.hitSpeedMax : 884) * gSpdShd);
                        const mcS = _computeBlowStrength(effSpd, mcMinSpd, mcMaxSpd);
                        const mcMin = (wB.hitDmgMin !== undefined) ? wB.hitDmgMin : 30;
                        const mcMax = (wB.hitDmgMax !== undefined) ? wB.hitDmgMax : 200;
                        rawHitDmg = (mcMin + (mcMax - mcMin) * mcS) * (b && !b.isPlayer ? 0.50 : 1.0);
                        shdMult = (typeof wB.shieldDamageMult === 'number') ? wB.shieldDamageMult : 0.80;
                    } else if (wB.isSword) {
                        const swMinSpd = (wB.slashSpeedMin !== undefined ? wB.slashSpeedMin : 110) * gSpdShd;
                        const swMaxSpd = Math.max(swMinSpd + 1, (wB.slashSpeedMax !== undefined ? wB.slashSpeedMax : 680) * gSpdShd);
                        const swS = _computeBlowStrength(effSpd, swMinSpd, swMaxSpd);
                        const swMin = (wB.slashDmgMin !== undefined) ? wB.slashDmgMin : 30;
                        const swMax = (wB.slashDmgMax !== undefined) ? wB.slashDmgMax : 70;
                        rawHitDmg = swMin + (swMax - swMin) * swS;
                        shdMult = (typeof wB.shieldDamageMult === 'number') ? wB.shieldDamageMult : 0.70;
                    } else {
                        rawHitDmg = (wB.baseDamage || 30) * Math.max(0.3, blowS);
                    }
                    const sResDirect = _applyShieldDurabilityHit(shd, rawHitDmg * shdMult);
                    if (sResDirect.absorbed > 0 && typeof wB.applyDurabilityDamage === 'function') {
                        wB.applyDurabilityDamage(sResDirect.absorbed * 0.125);
                    }
                    if (sResDirect.overflow > 0 && typeof a.applySegmentDamage === 'function') {
                        a.applySegmentDamage(0, sResDirect.overflow);
                    }
                    // Taking hits on raised shields no longer depletes stamina
                    a.vx = (a.vx || 0) - snx * kbEst * blockKbMult;
                    a.vy = (a.vy || 0) - sny * kbEst * blockKbMult;
                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('shield:blocked', {
                            defender: a,
                            attacker: b,
                            shield: shd,
                            kind: wB.isFlail ? 'mace' : (wB.isAxe ? 'axe' : 'sword'),
                            staminaDamage: 0,
                            x: hx,
                            y: hy
                        });
                    }
                    if (wB.isSword || wB.isAxe) {
                        _enterBladeSlice(wB, a, _shieldSliceSegsScratch, 1, blowS, hx, hy, null, -1);
                    }
                    _applyShieldClipPenalty(wB, b, shd, a);
                    _applyWeaponHitstop(a);
                    const shdFxType = wB.isFlail ? 'bash' : (wB.isAxe ? 'slice' : 'clash');
                    const shdFxAng = (shdFxType === 'bash') ? Math.atan2(sny, snx) : (Math.atan2(sny, snx) + Math.PI * 0.5);
                    _spawnWeaponCombatFX(hx, hy, shdFxType, shdFxAng, Math.max(effSpd, 180), blowS, null, false);
                    const shdCV = _getWeaponContactVelocity(b, wB, hx, hy, _wepContactVelScratch);
                    const shdRelVx = shdCV.vx - (a.vx || 0);
                    const shdRelVy = shdCV.vy - (a.vy || 0);
                    const shdGraze = wB.isFlail ? _isWeaponGrazingContact(shdRelVx, shdRelVy, snx, sny, effSpd) : false;
                    _spawnWeaponSurfaceFX(wB, hx, hy, snx, sny, effSpd, '#6b7280', shdGraze);
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') sfx.playClashAt(hx, hy);
                }
            }
        }
    }
}

