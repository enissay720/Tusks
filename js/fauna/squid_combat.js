/**
 * js/fauna/squid_combat.js
 * Squid tusk-to-body/fin/mantle/arm/tentacle collisions, severing into SeveredPart ragdolls,
 * whale push collisions, and ambient squid respawn queues.
 */
(function (root, factory) {
    const mod = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = mod;
    }
    if (root) {
        root.squidRespawnQueue = root.squidRespawnQueue || [];
        root.checkWhaleSquidCollisions = mod.checkWhaleSquidCollisions;
        root.checkWhaleSquidPushCollisions = mod.checkWhaleSquidPushCollisions;
        root.sliceSquidFin = mod.sliceSquidFin;
        root.sliceSquidMantle = mod.sliceSquidMantle;
        root.sliceSquidLimb = mod.sliceSquidLimb;
        root.killSquidWithTusk = mod.killSquidWithTusk;
        root.queueSquidRespawn = mod.queueSquidRespawn;
        root.spawnSingleSquid = mod.spawnSingleSquid;
        root.updateSquidRespawns = mod.updateSquidRespawns;
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    function _distSeg(px, py, x1, y1, x2, y2) {
        if (typeof distToSegment === 'function') return distToSegment(px, py, x1, y1, x2, y2);
        const l2 = (x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1);
        if (l2 === 0) return Math.hypot(px - x1, py - y1);
        let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
        t = Math.max(0, Math.min(1, t));
        return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
    }

    function _segsIntersect(p0x, p0y, p1x, p1y, p2x, p2y, p3x, p3y) {
        if (typeof lineSegmentsIntersect === 'function') {
            return lineSegmentsIntersect(p0x, p0y, p1x, p1y, p2x, p2y, p3x, p3y);
        }
        const s10_x = p1x - p0x, s10_y = p1y - p0y;
        const s32_x = p3x - p2x, s32_y = p3y - p2y;
        const denom = s10_x * s32_y - s32_x * s10_y;
        if (Math.abs(denom) < 0.0001) return false;
        const denomPos = denom > 0;
        const s02_x = p0x - p2x, s02_y = p0y - p2y;
        const sNum = s10_x * s02_y - s10_y * s02_x;
        if ((sNum < 0) === denomPos) return false;
        const tNum = s32_x * s02_y - s32_y * s02_x;
        if ((tNum < 0) === denomPos) return false;
        if (((sNum > denom) === denomPos) || ((tNum > denom) === denomPos)) return false;
        return true;
    }

    function _segToSegDist(ax1, ay1, ax2, ay2, bx1, by1, bx2, by2) {
        if (_segsIntersect(ax1, ay1, ax2, ay2, bx1, by1, bx2, by2)) return 0;
        return Math.min(
            _distSeg(ax1, ay1, bx1, by1, bx2, by2),
            _distSeg(ax2, ay2, bx1, by1, bx2, by2),
            _distSeg(bx1, by1, ax1, ay1, ax2, ay2),
            _distSeg(bx2, by2, ax1, ay1, ax2, ay2)
        );
    }

    function _emitSliceFeedback(x, y, angle, color, killerWhale, bloodCount = 5, matterColor = null, targetAngle = null) {
        const attackerSpeed = killerWhale ? Math.hypot(killerWhale.vx || 0, killerWhale.vy || 0) : 250;
        const cutColor = matterColor || color || '#c2413b';
        const fnSplatterFX = (typeof globalThis !== 'undefined' && typeof globalThis.spawnBodyMatterSplatterFX === 'function')
            ? globalThis.spawnBodyMatterSplatterFX
            : (typeof window !== 'undefined' && typeof window.spawnBodyMatterSplatterFX === 'function'
                ? window.spawnBodyMatterSplatterFX
                : (typeof spawnBodyMatterSplatterFX === 'function' ? spawnBodyMatterSplatterFX : null));
        if (fnSplatterFX) {
            const attVx = killerWhale ? (killerWhale.vx || 0) : 0;
            const attVy = killerWhale ? (killerWhale.vy || 0) : 0;
            fnSplatterFX(x, y, angle, cutColor, attVx, attVy, attackerSpeed, { isMechanical: false });
        }
        const fnSegCutFX = (typeof globalThis !== 'undefined' && typeof globalThis.spawnSegmentCutCombatFX === 'function')
            ? globalThis.spawnSegmentCutCombatFX
            : (typeof window !== 'undefined' && typeof window.spawnSegmentCutCombatFX === 'function'
                ? window.spawnSegmentCutCombatFX
                : (typeof spawnSegmentCutCombatFX === 'function' ? spawnSegmentCutCombatFX : null));
        if (fnSegCutFX) {
            const tDirX = (targetAngle !== null && targetAngle !== undefined) ? Math.cos(targetAngle) : -Math.sin(angle);
            const tDirY = (targetAngle !== null && targetAngle !== undefined) ? Math.sin(targetAngle) : Math.cos(angle);
            const rotAtk = 1.0 + Math.min(2.5, Math.abs(killerWhale ? (killerWhale.angularVelocity || 0) : 0) * (((killerWhale && killerWhale.tuskLength) ? killerWhale.tuskLength : 52) / 52.0) * 0.35);
            const cutThresh = (typeof sliceSpeedThresholdSetting !== 'undefined' && typeof globalBaseSpeed !== 'undefined')
                ? Math.max(1, sliceSpeedThresholdSetting * globalBaseSpeed)
                : 220;
            fnSegCutFX(x, y, angle, tDirX, tDirY, rotAtk, 1.0, attackerSpeed, cutColor, cutThresh, angle + Math.PI * 0.5);
        }
        if (typeof bloodyEffectEnabled !== 'undefined' && bloodyEffectEnabled && typeof bloodDroplets !== 'undefined' && Array.isArray(bloodDroplets)) {
            const count = Math.max(2, Math.min(12, bloodCount));
            for (let i = 0; i < count; i++) {
                const ang = angle + (Math.random() - 0.5) * 1.8;
                const spd = 40 + Math.random() * 110;
                const drop = (typeof getPooledBloodDroplet === 'function')
                    ? getPooledBloodDroplet(x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, color)
                    : (typeof BloodDroplet === 'function' ? new BloodDroplet(x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, color) : null);
                if (drop) bloodDroplets.push(drop);
            }
        }
        if (typeof sfx !== 'undefined' && sfx) {
            if (typeof sfx.playBiteSFXAt === 'function') sfx.playBiteSFXAt(x, y);
            else if (typeof sfx.playBiteSFX === 'function') sfx.playBiteSFX();
        }
    }

    function queueSquidRespawn(squid) {
        if (!squid || squid.isPlayer || squid.isManual) return;
        if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return;
        if (typeof faunaEnabled !== 'undefined' && !faunaEnabled) return;
        if (typeof faunaSquidsEnabled !== 'undefined' && !faunaSquidsEnabled) return;
        if (typeof squidRespawnQueue === 'undefined' || !Array.isArray(squidRespawnQueue)) return;

        const targetCount = (typeof getNaturalSquidCountForMapSize === 'function') ? getNaturalSquidCountForMapSize() : 2;
        let currentNatural = 0;
        if (typeof envSquids !== 'undefined' && Array.isArray(envSquids)) {
            for (let i = 0; i < envSquids.length; i++) {
                const s = envSquids[i];
                if (s && !s.isDead && !s.isManual && !s.isPlayer) currentNatural++;
            }
        }
        if (currentNatural + squidRespawnQueue.length >= targetCount) return;

        squidRespawnQueue.push({
            timer: 12.0 + Math.random() * 8.0,
            scale: squid.scale,
            palette: squid.palette
        });
    }

    function spawnSingleSquid(scale, palette) {
        if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return null;
        if (typeof faunaEnabled !== 'undefined' && !faunaEnabled) return null;
        if (typeof faunaSquidsEnabled !== 'undefined' && !faunaSquidsEnabled) return null;
        if (typeof envSquids === 'undefined' || !Array.isArray(envSquids)) return null;
        if (typeof Squid !== 'function') return null;

        const arenaSize = (typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400;
        const margin = Math.min(200, arenaSize * 0.15);
        const usable = Math.max(100, arenaSize - margin * 2);
        let sx = margin + Math.random() * usable;
        let sy = margin + Math.random() * usable;
        const obsList = (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) ? obstacles : null;
        for (let attempt = 0; attempt < 10; attempt++) {
            const cx = margin + Math.random() * usable;
            const cy = margin + Math.random() * usable;
            let blocked = false;
            if (obsList) {
                for (let o = 0; o < obsList.length; o++) {
                    const obs = obsList[o];
                    if (!obs) continue;
                    if (Math.hypot(cx - obs.x, cy - obs.y) < (obs.radius || 40) + 45) {
                        blocked = true;
                        break;
                    }
                }
            }
            sx = cx;
            sy = cy;
            if (!blocked) break;
        }
        const sq = new Squid(sx, sy, {
            scale,
            palette,
            isManual: false,
            hasAI: true,
            locomotionEnabled: true,
            canGrabFauna: true
        });
        envSquids.push(sq);
        return sq;
    }

    function updateSquidRespawns(dt) {
        if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') {
            if (typeof squidRespawnQueue !== 'undefined' && squidRespawnQueue) squidRespawnQueue.length = 0;
            return;
        }
        if (typeof faunaEnabled !== 'undefined' && !faunaEnabled) {
            if (typeof squidRespawnQueue !== 'undefined' && squidRespawnQueue) squidRespawnQueue.length = 0;
            return;
        }
        if (typeof faunaSquidsEnabled !== 'undefined' && !faunaSquidsEnabled) {
            if (typeof squidRespawnQueue !== 'undefined' && squidRespawnQueue) squidRespawnQueue.length = 0;
            return;
        }
        if (typeof squidRespawnQueue === 'undefined' || !squidRespawnQueue || squidRespawnQueue.length === 0) return;

        let writeIdx = 0;
        for (let i = 0; i < squidRespawnQueue.length; i++) {
            const item = squidRespawnQueue[i];
            item.timer -= dt;
            if (item.timer <= 0) {
                spawnSingleSquid(item.scale, item.palette);
            } else {
                squidRespawnQueue[writeIdx++] = item;
            }
        }
        squidRespawnQueue.length = writeIdx;
    }

    /**
     * Severs the squid's left (-1) or right (+1) apex fin while keeping the squid alive.
     * If side is omitted, severs the remaining intact fin (left first, then right).
     */
    function sliceSquidFin(squid, killerWhale, side) {
        if (!squid || squid.isDead || squid.mantleNodes.length < 4) return false;
        const leftIntact = (squid.hasFinLeft !== undefined) ? Boolean(squid.hasFinLeft) : Boolean(squid.hasFin);
        const rightIntact = (squid.hasFinRight !== undefined) ? Boolean(squid.hasFinRight) : Boolean(squid.hasFin);
        if (!leftIntact && !rightIntact) return false;

        let cutSide = 0;
        if (side === -1 || side === 'left') {
            if (!leftIntact) return false;
            cutSide = -1;
        } else if (side === 1 || side === 'right') {
            if (!rightIntact) return false;
            cutSide = 1;
        } else {
            cutSide = leftIntact ? -1 : 1;
        }

        if (cutSide < 0) squid.hasFinLeft = false;
        else squid.hasFinRight = false;
        if (typeof squid._syncHasFinFlag === 'function') squid._syncHasFinFlag();
        else squid.hasFin = Boolean(squid.hasFinLeft || squid.hasFinRight);
        squid.frightIntensity = 1.0;
        squid.hurtExprTimer = 1.8;

        const apex = squid.mantleNodes[3];
        const killerAngle = killerWhale ? (killerWhale.angle || 0) : (squid.angle || 0);
        const isBlast = Boolean(killerWhale && killerWhale.isBlastAttacker);
        const flingSpd = isBlast ? ((killerWhale.blastForce || 200) * 0.65) : 95;
        const vx = Math.cos(killerAngle) * flingSpd;
        const vy = Math.sin(killerAngle) * flingSpd;

        const SeveredPartClass = (typeof SeveredPart !== 'undefined') ? SeveredPart : null;
        if (SeveredPartClass && typeof ragdollPieces !== 'undefined' && Array.isArray(ragdollPieces)) {
            const nodes = [
                { x: apex.x, y: apex.y, radius: 10 * squid.scale, angle: apex.angle, vx, vy },
                { x: apex.x - Math.cos(apex.angle) * 10 * squid.scale, y: apex.y - Math.sin(apex.angle) * 10 * squid.scale, radius: 8 * squid.scale, angle: apex.angle, vx, vy }
            ];
            const part = new SeveredPartClass(nodes, squid.palette.fin, { x: vx, y: vy }, (Math.random() - 0.5) * 6.5, false, false);
            part.isSquidRagdoll = true;
            part.isSquidFin = true;
            part.squidFinSide = cutSide;
            part.squidPalette = squid.palette;
            part.squidScale = squid.scale;
            part.squidFinSpan = squid.finSpan;
            part.squidFinLength = squid.finLength;
            part.mouthBubbleTimer = 0;
            part.bleedTimer = (typeof bloodDurationSetting !== 'undefined' ? bloodDurationSetting : 3.0) * 0.4;
            part.xpOrbCount = 1;
            part.life = (typeof ragdollLifetimeSetting !== 'undefined') ? ragdollLifetimeSetting : 1.0;
            ragdollPieces.push(part);
        }

        squid.vx += Math.cos(killerAngle) * 45;
        squid.vy += Math.sin(killerAngle) * 45;
        _emitSliceFeedback(apex.x, apex.y, killerAngle, squid.palette.bloodColor || squid.palette.fin, killerWhale, 4, squid.palette.fin, squid.angle);
        return true;
    }

    /**
     * Severs one or more of the 4 mantle portions (from cutPortionIdx to the current tip).
     * If portion 3 was included and the fin was still intact, the fin detaches with the severed mantle.
     * If at least half of the mantle is cut off (remaining <= 50% of maxMantlePortions), the squid dies.
     */
    function sliceSquidMantle(squid, cutPortionIdx, killerWhale) {
        if (!squid || squid.isDead || !squid.mantleNodes || squid.mantleNodes.length === 0) return false;
        const mLen = squid.mantleNodes.length;
        const cIdx = Math.max(0, Math.min(mLen - 1, cutPortionIdx));

        const severedNodes = squid.mantleNodes.slice(cIdx);
        squid.mantleNodes.length = cIdx;

        const maxMantle = squid.maxMantlePortions || 4;
        const isFatalMantleCut = (maxMantle - squid.mantleNodes.length) >= (maxMantle * 0.5);

        const carriedFinLeft = Boolean(((squid.hasFinLeft !== undefined) ? squid.hasFinLeft : squid.hasFin) && cIdx + severedNodes.length >= 4);
        const carriedFinRight = Boolean(((squid.hasFinRight !== undefined) ? squid.hasFinRight : squid.hasFin) && cIdx + severedNodes.length >= 4);
        const carriedFin = Boolean(carriedFinLeft || carriedFinRight);
        if (cIdx <= 3) {
            squid.hasFinLeft = false;
            squid.hasFinRight = false;
            squid.hasFin = false;
        }
        // Ink sac sits inside the mid-to-base mantle; note damage for ink penalties & glass tank cracks
        if (cIdx < 2) {
            squid.inkSacIntact = false;
        }
        if (!isFatalMantleCut && typeof squid._onMantleDamaged === 'function') {
            squid._onMantleDamaged();
        }
        squid.frightIntensity = 1.0;
        squid.hurtExprTimer = 1.8;

        const cutAnchor = severedNodes[0];
        const killerAngle = killerWhale ? (killerWhale.angle || 0) : (squid.angle || 0);
        const isBlast = Boolean(killerWhale && killerWhale.isBlastAttacker);
        const flingAngle = (isFatalMantleCut && !isBlast) ? (killerAngle + Math.PI) : killerAngle;
        const flingSpd = isBlast ? ((killerWhale.blastForce || 200) * 0.65) : (isFatalMantleCut ? 55 : 85);
        const vx = Math.cos(flingAngle) * flingSpd;
        const vy = Math.sin(flingAngle) * flingSpd;

        const SeveredPartClass = (typeof SeveredPart !== 'undefined') ? SeveredPart : null;
        if (SeveredPartClass && typeof ragdollPieces !== 'undefined' && Array.isArray(ragdollPieces)) {
            const ragNodes = [];
            if (severedNodes.length === 1) {
                const sn = severedNodes[0];
                const halfD = squid.mantleSegDist * 0.48;
                const ca = Math.cos(sn.angle);
                const sa = Math.sin(sn.angle);
                ragNodes.push({
                    x: sn.x + ca * halfD,
                    y: sn.y + sa * halfD,
                    radius: sn.radius * 1.12,
                    angle: sn.angle,
                    vx,
                    vy,
                    portionIndex: sn.portionIndex
                });
                ragNodes.push({
                    x: sn.x - ca * halfD,
                    y: sn.y - sa * halfD,
                    radius: sn.radius * 0.78,
                    angle: sn.angle,
                    vx,
                    vy,
                    portionIndex: sn.portionIndex
                });
            } else {
                for (let i = 0; i < severedNodes.length; i++) {
                    const sn = severedNodes[i];
                    ragNodes.push({
                        x: sn.x,
                        y: sn.y,
                        radius: sn.radius,
                        angle: sn.angle,
                        vx,
                        vy,
                        portionIndex: sn.portionIndex
                    });
                }
            }
            const part = new SeveredPartClass(
                ragNodes,
                squid.palette.mantle,
                { x: vx, y: vy },
                (Math.random() - 0.5) * 5.0,
                false,
                true,
                0,
                16 * squid.scale,
                false,
                false,
                '',
                squid.mantleSegDist
            );
            part.isSquidRagdoll = true;
            part.isSquidMantle = true;
            part.squidPalette = squid.palette;
            part.squidScale = squid.scale;
            part.hasSquidFin = carriedFin;
            part.hasSquidFinLeft = carriedFinLeft;
            part.hasSquidFinRight = carriedFinRight;
            part.squidFinSpan = squid.finSpan;
            part.squidFinLength = squid.finLength;
            part.squidStartPortion = cIdx;
            part.squidPortionCount = severedNodes.length;
            part.squidSegDist = squid.mantleSegDist;
            part.squidSpots = squid.chromatophoreSpots;
            part.mouthBubbleTimer = 0;
            part.bleedTimer = (typeof bloodDurationSetting !== 'undefined' ? bloodDurationSetting : 3.0) * 0.6;
            part.xpOrbCount = Math.max(1, severedNodes.length + Math.floor(((squid.level || 1) - 1) * 0.15));
            part.life = (typeof ragdollLifetimeSetting !== 'undefined') ? ragdollLifetimeSetting : 1.0;
            ragdollPieces.push(part);
        }

        if (isFatalMantleCut) {
            killSquidWithTusk(squid, killerWhale);
            return true;
        }

        squid.vx += Math.cos(killerAngle) * 70;
        squid.vy += Math.sin(killerAngle) * 70;
        squid.angularVel += (Math.random() - 0.5) * 2.5;
        _emitSliceFeedback(cutAnchor.x, cutAnchor.y, killerAngle, squid.palette.bloodColor || squid.palette.mantle, killerWhale, 6, squid.palette.mantle, squid.angle);
        return true;
    }

    /**
     * Severs segments from one of the 5 arms (5 segments) or 2 tentacles (7 segments, severable club end).
     */
    function sliceSquidLimb(squid, limb, cutSegIdx, killerWhale) {
        if (!squid || squid.isDead || !limb || !limb.segments || limb.segments.length === 0) return false;
        const sLen = limb.segments.length;
        const cIdx = Math.max(0, Math.min(sLen - 1, cutSegIdx));

        const severedSegs = limb.segments.slice(cIdx);
        const hadClub = Boolean(limb.isTentacle && limb.hasClub && cIdx + severedSegs.length >= limb.maxSegments);
        limb.segments.length = cIdx;
        if (limb.isTentacle && cIdx < limb.maxSegments) {
            limb.hasClub = false;
        }
        squid.frightIntensity = 1.0;
        squid.hurtExprTimer = 1.8;

        const cutNode = severedSegs[0];
        const killerAngle = killerWhale ? (killerWhale.angle || 0) : (squid.angle || 0);
        const isBlast = Boolean(killerWhale && killerWhale.isBlastAttacker);
        const flingSpd = isBlast ? ((killerWhale.blastForce || 200) * 0.65) : 90;
        const vx = Math.cos(killerAngle) * flingSpd;
        const vy = Math.sin(killerAngle) * flingSpd;

        const SeveredPartClass = (typeof SeveredPart !== 'undefined') ? SeveredPart : null;
        if (SeveredPartClass && typeof ragdollPieces !== 'undefined' && Array.isArray(ragdollPieces)) {
            const ragNodes = [];
            const segStep = severedSegs[0].segLen || (10 * squid.scale);
            if (severedSegs.length === 1) {
                const seg = severedSegs[0];
                const ca = Math.cos(seg.angle);
                const sa = Math.sin(seg.angle);
                ragNodes.push({
                    x: seg.x - ca * (segStep * 0.45),
                    y: seg.y - sa * (segStep * 0.45),
                    radius: Math.max(2.0 * squid.scale, (seg.radius || 3) * 0.45),
                    angle: seg.angle,
                    vx,
                    vy,
                    isClub: false
                });
                ragNodes.push({
                    x: seg.x + ca * (segStep * 0.45),
                    y: seg.y + sa * (segStep * 0.45),
                    radius: seg.radius,
                    angle: seg.angle,
                    vx,
                    vy,
                    isClub: seg.isClub
                });
            } else {
                for (let i = 0; i < severedSegs.length; i++) {
                    const seg = severedSegs[i];
                    ragNodes.push({
                        x: seg.x,
                        y: seg.y,
                        radius: seg.radius,
                        angle: seg.angle,
                        vx,
                        vy,
                        isClub: seg.isClub
                    });
                }
            }
            const part = new SeveredPartClass(
                ragNodes,
                squid.palette.arm,
                { x: vx, y: vy },
                (Math.random() - 0.5) * 6.5,
                false,
                false,
                0,
                6 * squid.scale,
                false,
                false,
                '',
                segStep
            );
            part.isSquidRagdoll = true;
            part.isSquidLimb = true;
            part.isSquidTentacle = Boolean(limb.isTentacle);
            part.hasSquidClub = hadClub;
            part.squidCurlBias = limb.curlBias || 0;
            part.squidMaxSegments = limb.maxSegments || 5;
            part.squidSegCount = severedSegs.length;
            part.squidPalette = squid.palette;
            part.squidScale = squid.scale;
            part.mouthBubbleTimer = 0;
            part.bleedTimer = (typeof bloodDurationSetting !== 'undefined' ? bloodDurationSetting : 3.0) * 0.35;
            part.xpOrbCount = hadClub ? 1 : (severedSegs.length >= 3 ? 1 : 0);
            part.life = (typeof ragdollLifetimeSetting !== 'undefined') ? ragdollLifetimeSetting : 1.0;
            ragdollPieces.push(part);
        }

        squid.vx += Math.cos(killerAngle) * 35;
        squid.vy += Math.sin(killerAngle) * 35;
        _emitSliceFeedback(cutNode.x, cutNode.y, killerAngle, squid.palette.bloodColor || squid.palette.arm, killerWhale, 4, squid.palette.arm, cutNode.angle !== undefined ? cutNode.angle : squid.angle);
        return true;
    }

    const _squidTargetScratch = [];

    function _collectActiveSquidTargets() {
        _squidTargetScratch.length = 0;
        const allowFauna = (typeof faunaEnabled === 'undefined' || faunaEnabled) && (typeof faunaSquidsEnabled === 'undefined' || faunaSquidsEnabled);
        if (allowFauna && typeof envSquids !== 'undefined' && envSquids && envSquids.length > 0) {
            for (let i = 0; i < envSquids.length; i++) {
                const sq = envSquids[i];
                if (sq && !sq.isDead) _squidTargetScratch.push(sq);
            }
        }
        if (typeof entities !== 'undefined' && entities && entities.length > 0) {
            for (let i = 0; i < entities.length; i++) {
                const e = entities[i];
                if (e && e.isSquid && !e.isDead && _squidTargetScratch.indexOf(e) === -1) {
                    _squidTargetScratch.push(e);
                }
            }
        }
        return _squidTargetScratch;
    }

    /**
     * Fatal strike on the squid's main body (head): kills the squid and turns the remaining body into ragdoll(s).
     */
    function killSquidWithTusk(squid, killerWhale) {
        if (!squid || squid.isDead) return false;
        if (typeof squid.die === 'function') {
            squid.die();
        } else {
            squid.isDead = true;
        }

        if (typeof envSquids !== 'undefined' && Array.isArray(envSquids)) {
            const idx = envSquids.indexOf(squid);
            if (idx !== -1) envSquids.splice(idx, 1);
        }
        if (!squid.isPlayer) {
            queueSquidRespawn(squid);
        } else if (killerWhale && typeof killerWhale.addKill === 'function') {
            killerWhale.addKill();
        }

        const killerAngle = killerWhale ? (killerWhale.angle || 0) : (squid.angle || 0);
        const isBlast = Boolean(killerWhale && killerWhale.isBlastAttacker);
        const blastSpeed = isBlast ? (killerWhale.blastForce ? killerWhale.blastForce * 0.65 : 180) : 75;
        const vx = Math.cos(killerAngle) * blastSpeed;
        const vy = Math.sin(killerAngle) * blastSpeed;

        const SeveredPartClass = (typeof SeveredPart !== 'undefined') ? SeveredPart : null;
        if (SeveredPartClass && typeof ragdollPieces !== 'undefined' && Array.isArray(ragdollPieces)) {
            const baseXp = (typeof calculateFaunaXpOrbs === 'function') ? Math.max(3, calculateFaunaXpOrbs(killerWhale)) : 3;
            const totalXp = baseXp + Math.floor(((squid.level || 1) - 1) * 0.5);

            const bodyNodes = [{
                x: squid.x,
                y: squid.y,
                radius: squid.radius,
                angle: squid.angle,
                vx,
                vy
            }];
            for (let m = 0; m < squid.mantleNodes.length; m++) {
                const mn = squid.mantleNodes[m];
                bodyNodes.push({
                    x: mn.x,
                    y: mn.y,
                    radius: mn.radius,
                    angle: mn.angle,
                    vx,
                    vy,
                    portionIndex: mn.portionIndex
                });
            }

            const bodyPart = new SeveredPartClass(
                bodyNodes,
                squid.palette.head,
                { x: vx, y: vy },
                (Math.random() - 0.5) * 4.5,
                true,
                squid.mantleNodes.length > 0,
                0,
                squid.radius,
                false,
                false,
                '',
                squid.mantleSegDist,
                Boolean(squid.isPlayer)
            );
            bodyPart.isSquidRagdoll = true;
            bodyPart.isSquidBody = true;
            bodyPart.isPlayer = Boolean(squid.isPlayer);
            bodyPart.squidLevel = squid.level || 1;
            bodyPart.squidPalette = squid.palette;
            bodyPart.squidScale = squid.scale;
            bodyPart.hasSquidFin = Boolean(((squid.hasFinLeft || squid.hasFinRight || squid.hasFin) && squid.mantleNodes.length >= 4));
            bodyPart.hasSquidFinLeft = Boolean((squid.hasFinLeft !== undefined ? squid.hasFinLeft : squid.hasFin) && squid.mantleNodes.length >= 4);
            bodyPart.hasSquidFinRight = Boolean((squid.hasFinRight !== undefined ? squid.hasFinRight : squid.hasFin) && squid.mantleNodes.length >= 4);
            bodyPart.squidFinSpan = squid.finSpan;
            bodyPart.squidFinLength = squid.finLength;
            bodyPart.squidMantleCount = squid.mantleNodes.length;
            bodyPart.squidSegDist = squid.mantleSegDist;
            bodyPart.squidSpots = squid.chromatophoreSpots;
            const cloneLimbList = (srcList) => srcList.map(limb => ({
                slotIndex: limb.slotIndex,
                isTentacle: Boolean(limb.isTentacle),
                maxSegments: limb.maxSegments,
                mountAngle: limb.mountAngle,
                mountDist: limb.mountDist,
                curlBias: limb.curlBias,
                hasClub: Boolean(limb.hasClub),
                segments: limb.segments.map(seg => ({
                    index: seg.index,
                    x: seg.x,
                    y: seg.y,
                    vx: vx + (seg.vx || 0) * 0.3,
                    vy: vy + (seg.vy || 0) * 0.3,
                    angle: seg.angle,
                    segLen: seg.segLen,
                    radius: seg.radius,
                    isClub: Boolean(seg.isClub)
                }))
            }));
            bodyPart.squidArms = cloneLimbList(squid.arms);
            bodyPart.squidTentacles = cloneLimbList(squid.tentacles);
            bodyPart.mouthBubbleTimer = 0;
            bodyPart.bleedTimer = (typeof bloodDurationSetting !== 'undefined' ? bloodDurationSetting : 3.0) * 0.7;
            bodyPart.xpOrbCount = totalXp;
            bodyPart.life = (typeof ragdollLifetimeSetting !== 'undefined') ? ragdollLifetimeSetting : 1.0;
            ragdollPieces.push(bodyPart);
            if (squid.isPlayer && typeof playerHeadRagdoll !== 'undefined') {
                playerHeadRagdoll = bodyPart;
            }
        }

        if (squid.isPlayer && typeof GameEvents !== 'undefined') {
            GameEvents.emit('whale:killed', { attacker: killerWhale, victim: squid, isHeadshot: true });
        }
        _emitSliceFeedback(squid.x, squid.y, killerAngle, squid.palette.bloodColor || squid.palette.head, killerWhale, 8, squid.palette.head, squid.angle);
        return true;
    }

    /**
     * Checks whale tusks vs all live squids, supporting surgical cutting of:
     * - Fin
     * - 4 Mantle portions
     * - 2 Tentacles (7 segments, severable club end) & 5 Arms (5 segments)
     * - Main Body (lethal)
     */
    function checkWhaleSquidCollisions() {
        const squidTargets = _collectActiveSquidTargets();
        if (squidTargets.length === 0) return;

        const whales = (typeof entities !== 'undefined') ? entities : [];
        const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

        for (let w = 0; w < whales.length; w++) {
            const whale = whales[w];
            if (!whale || whale.isDead || whale.isMothership || whale.isSquid) continue;
            const tusk = (typeof whale.getTuskLine === 'function') ? whale.getTuskLine() : null;
            if (!tusk || tusk.isDummy) continue;

            const tMinX = Math.min(tusk.rootX, tusk.tipX) - 24;
            const tMaxX = Math.max(tusk.rootX, tusk.tipX) + 24;
            const tMinY = Math.min(tusk.rootY, tusk.tipY) - 24;
            const tMaxY = Math.max(tusk.rootY, tusk.tipY) + 24;

            const attackerSpeed = Math.hypot(whale.vx || 0, whale.vy || 0);
            const minSliceSpeed = (typeof sliceSpeedThresholdSetting !== 'undefined' ? sliceSpeedThresholdSetting : 220) * (typeof globalBaseSpeed !== 'undefined' ? globalBaseSpeed : 1.0);
            const hasSlashingForce = Boolean(whale.isDashing || whale.isRmbDashing || attackerSpeed > minSliceSpeed);

            for (let s = squidTargets.length - 1; s >= 0; s--) {
                const squid = squidTargets[s];
                if (!squid || squid.isDead || squid === whale) continue;
                if (whale.team !== 0 && whale.team === squid.team) continue;

                // Broadphase AABB rejection
                if (squid._bbMaxX < tMinX || squid._bbMinX > tMaxX || squid._bbMaxY < tMinY || squid._bbMinY > tMaxY) {
                    continue;
                }

                let bestType = null; // 'fin' | 'mantle' | 'limb' | 'body'
                let bestScore = Infinity;
                let bestFinSide = 0;
                let bestMantleIdx = -1;
                let bestLimb = null;
                let bestLimbSegIdx = -1;

                // 1. Fin check (left and right wings independently, if intact and mantle apex exists)
                const finSegs = squid.getFinHitSegments ? squid.getFinHitSegments() : null;
                if (finSegs) {
                    for (let f = 0; f < 2; f++) {
                        const fs = finSegs[f];
                        if (fs.intact === false) continue;
                        const dFin = _segToSegDist(tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY, fs.x1, fs.y1, fs.x2, fs.y2);
                        if (dFin < 11 * squid.scale) {
                            const tipDist = _distSeg(tusk.tipX, tusk.tipY, fs.x1, fs.y1, fs.x2, fs.y2);
                            const score = tipDist * 0.85;
                            if (score < bestScore) {
                                bestScore = score;
                                bestType = 'fin';
                                bestFinSide = fs.side;
                            }
                        }
                    }
                }

                // 2. Mantle portions check (4 severable portions)
                for (let m = 0; m < squid.mantleNodes.length; m++) {
                    const mn = squid.mantleNodes[m];
                    const dMantle = _distSeg(mn.x, mn.y, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY);
                    if (dMantle < mn.radius + 10) {
                        const tipDist = Math.hypot(tusk.tipX - mn.x, tusk.tipY - mn.y);
                        if (tipDist < bestScore) {
                            bestScore = tipDist;
                            bestType = 'mantle';
                            bestMantleIdx = m;
                        }
                    }
                }

                // 3. Tentacles (2 x 7 segments, severable club end) & Arms (5 x 5 segments)
                for (let t = 0; t < squid.tentacles.length; t++) {
                    const tent = squid.tentacles[t];
                    const segs = tent.segments;
                    for (let k = 0; k < segs.length; k++) {
                        const seg = segs[k];
                        const dSeg = _distSeg(seg.x, seg.y, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY);
                        if (dSeg < seg.radius + 9) {
                            const tipDist = Math.hypot(tusk.tipX - seg.x, tusk.tipY - seg.y) * (seg.isClub ? 0.82 : 0.95);
                            if (tipDist < bestScore) {
                                bestScore = tipDist;
                                bestType = 'limb';
                                bestLimb = tent;
                                bestLimbSegIdx = k;
                            }
                        }
                    }
                }
                for (let a = 0; a < squid.arms.length; a++) {
                    const arm = squid.arms[a];
                    const segs = arm.segments;
                    for (let k = 0; k < segs.length; k++) {
                        const seg = segs[k];
                        const dSeg = _distSeg(seg.x, seg.y, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY);
                        if (dSeg < seg.radius + 8) {
                            const tipDist = Math.hypot(tusk.tipX - seg.x, tusk.tipY - seg.y) * 0.95;
                            if (tipDist < bestScore) {
                                bestScore = tipDist;
                                bestType = 'limb';
                                bestLimb = arm;
                                bestLimbSegIdx = k;
                            }
                        }
                    }
                }

                // 4. Main body (head) check
                const dBody = _distSeg(squid.x, squid.y, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY);
                if (dBody < squid.radius + 11) {
                    const tipDist = Math.hypot(tusk.tipX - squid.x, tusk.tipY - squid.y);
                    if (tipDist < bestScore) {
                        bestScore = tipDist;
                        bestType = 'body';
                    }
                }

                if (!bestType) continue;

                if (squid.protectionTimer > 0) {
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playProtectionDeflectAt === 'function') {
                        sfx.playProtectionDeflectAt(tusk.tipX, tusk.tipY);
                    }
                    continue;
                }

                const isSquidInvuln = (squid.invulnTimer > 0) || Boolean(squid.isPlayer && ((typeof cheatInvincible !== 'undefined' && cheatInvincible) || (typeof isSettingsOpen === 'function' && isSettingsOpen()) || (typeof isPlacementMode !== 'undefined' && isPlacementMode)));
                if (squid.hitGraceTimer > 0 || isSquidInvuln) {
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playProtectionDeflectAt === 'function') {
                        sfx.playProtectionDeflectAt(tusk.tipX, tusk.tipY);
                    }
                    const recoilAngle = Math.atan2(whale.y - squid.y, whale.x - squid.x);
                    whale.x += Math.cos(recoilAngle) * 16;
                    whale.y += Math.sin(recoilAngle) * 16;
                    whale.vx = Math.cos(recoilAngle) * ((typeof advMothershipRecoil !== 'undefined') ? advMothershipRecoil : 220);
                    whale.vy = Math.sin(recoilAngle) * ((typeof advMothershipRecoil !== 'undefined') ? advMothershipRecoil : 220);
                    if (whale.isDashing) whale.isDashing = false;
                    if (typeof whale.addDazeHit === 'function') whale.addDazeHit(20);
                    else if (whale.addDaze) whale.addDaze(20 * 0.80);
                    continue;
                }

                if (hasSlashingForce) {
                    // Debounce multi-frame continuous cuts from the same whale pass (140ms)
                    if (squid._lastCutWhale === whale && (now - (squid._lastCutTime || 0)) < 140) {
                        continue;
                    }
                    squid._lastCutWhale = whale;
                    squid._lastCutTime = now;

                    if (bestType === 'fin') {
                        sliceSquidFin(squid, whale, bestFinSide);
                    } else if (bestType === 'mantle') {
                        sliceSquidMantle(squid, bestMantleIdx, whale);
                    } else if (bestType === 'limb') {
                        sliceSquidLimb(squid, bestLimb, bestLimbSegIdx, whale);
                    } else if (bestType === 'body') {
                        killSquidWithTusk(squid, whale);
                    }
                } else {
                    // Non-slashing physical collision: push squid & impart momentum
                    const pushAngle = whale.angle || 0;
                    const pushDirX = Math.cos(pushAngle);
                    const pushDirY = Math.sin(pushAngle);
                    squid.x += pushDirX * 10;
                    squid.y += pushDirY * 10;
                    squid.vx += pushDirX * 95;
                    squid.vy += pushDirY * 95;
                    for (let m = 0; m < squid.mantleNodes.length; m++) {
                        squid.mantleNodes[m].vx += pushDirX * 80;
                        squid.mantleNodes[m].vy += pushDirY * 80;
                    }
                    squid.frightIntensity = 1.0;
                }
            }
        }
    }

    /**
     * Zero-allocation symmetric circle-vs-circle separation with gentle normal velocity damping.
     */
    function _resolveSquidCirclePair(nodeA, nodeB, bodyA, bodyB, rA, rB, shareA, shareB, invMassA, invMassB, invSum, stiffness) {
        const minD = rA + rB;
        const dx = nodeB.x - nodeA.x;
        if (dx >= minD || dx <= -minD) return;
        const dy = nodeB.y - nodeA.y;
        if (dy >= minD || dy <= -minD) return;
        const d2 = dx * dx + dy * dy;
        if (d2 >= minD * minD) return;

        let nx = 1.0;
        let ny = 0.0;
        let d = 0.0;
        if (d2 > 0.0001) {
            d = Math.sqrt(d2);
            const invD = 1.0 / d;
            nx = dx * invD;
            ny = dy * invD;
        }
        const ov = (minD - d) * stiffness;
        nodeA.x -= nx * ov * shareA;
        nodeA.y -= ny * ov * shareA;
        nodeB.x += nx * ov * shareB;
        nodeB.y += ny * ov * shareB;

        const vAx = (typeof nodeA.vx === 'number') ? nodeA.vx : (bodyA.vx || 0);
        const vAy = (typeof nodeA.vy === 'number') ? nodeA.vy : (bodyA.vy || 0);
        const vBx = (typeof nodeB.vx === 'number') ? nodeB.vx : (bodyB.vx || 0);
        const vBy = (typeof nodeB.vy === 'number') ? nodeB.vy : (bodyB.vy || 0);
        const relVn = (vBx - vAx) * nx + (vBy - vAy) * ny;
        if (relVn < 0) {
            const restitution = 0.12;
            const imp = -(1.0 + restitution) * relVn / invSum;
            const dVA = imp * invMassA * stiffness;
            const dVB = imp * invMassB * stiffness;
            nodeA.vx = vAx - nx * dVA;
            nodeA.vy = vAy - ny * dVA;
            nodeB.vx = vBx + nx * dVB;
            nodeB.vy = vBy + ny * dVB;
        }
    }

    /**
     * Whale body nodes push squid main body and mantle out of overlaps cleanly,
     * and squids resolve solid pairwise separation against other squids.
     */
    function checkWhaleSquidPushCollisions() {
        const squidTargets = _collectActiveSquidTargets();
        const sqCount = squidTargets.length;
        if (sqCount === 0) return;

        if (typeof entities !== 'undefined' && entities && entities.length > 0) {
            for (let w = 0; w < entities.length; w++) {
                const whale = entities[w];
                if (!whale || whale.isDead || whale.isSquid) continue;
                const wNodes = whale.nodes || [whale];
                const hasBb = (whale._bbMinX !== undefined);
                const wMinX = hasBb ? (whale._bbMinX - 80) : (whale.x - 180);
                const wMaxX = hasBb ? (whale._bbMaxX + 80) : (whale.x + 180);
                const wMinY = hasBb ? (whale._bbMinY - 80) : (whale.y - 180);
                const wMaxY = hasBb ? (whale._bbMaxY + 80) : (whale.y + 180);

                for (let s = 0; s < sqCount; s++) {
                    const squid = squidTargets[s];
                    if (!squid || squid.isDead || squid === whale) continue;
                    if (squid._bbMaxX < wMinX || squid._bbMinX > wMaxX || squid._bbMaxY < wMinY || squid._bbMinY > wMaxY) {
                        continue;
                    }

                    for (let n = 0; n < wNodes.length; n++) {
                        const wn = wNodes[n];
                        const wr = wn.radius || 16;

                        // Main body push
                        const dx = squid.x - wn.x;
                        const dy = squid.y - wn.y;
                        const minD = wr + squid.radius;
                        if (Math.abs(dx) < minD && Math.abs(dy) < minD) {
                            const d2 = dx * dx + dy * dy;
                            if (d2 > 0.0001 && d2 < minD * minD) {
                                const d = Math.sqrt(d2);
                                const ov = (minD - d) * 0.65;
                                const nx = dx / d;
                                const ny = dy / d;
                                squid.x += nx * ov;
                                squid.y += ny * ov;
                                squid.vx += nx * 42;
                                squid.vy += ny * 42;
                            }
                        }

                        // Mantle nodes push
                        for (let m = 0; m < squid.mantleNodes.length; m++) {
                            const mn = squid.mantleNodes[m];
                            const mdx = mn.x - wn.x;
                            const mdy = mn.y - wn.y;
                            const mMinD = wr + mn.radius;
                            if (Math.abs(mdx) < mMinD && Math.abs(mdy) < mMinD) {
                                const md2 = mdx * mdx + mdy * mdy;
                                if (md2 > 0.0001 && md2 < mMinD * mMinD) {
                                    const md = Math.sqrt(md2);
                                    const mov = (mMinD - md) * 0.6;
                                    const mnx = mdx / md;
                                    const mny = mdy / md;
                                    mn.x += mnx * mov;
                                    mn.y += mny * mov;
                                    mn.vx += mnx * 36;
                                    mn.vy += mny * 36;
                                }
                            }
                        }
                    }
                }
            }
        }

        // Pairwise Squid <-> Squid solid circle separation
        if (sqCount > 1) {
            const hasScaleFn = (typeof Squid !== 'undefined' && typeof Squid.getScaleForLevel === 'function');
            for (let i = 0; i < sqCount; i++) {
                const sqA = squidTargets[i];
                if (!sqA || sqA.isDead) continue;
                const scaleA = sqA.scale || (hasScaleFn ? Squid.getScaleForLevel(sqA.level) : 1.0);
                const massA = Math.max(0.2, sqA.mass || (1.4 * scaleA));
                const invMassA = 1.0 / massA;
                const rA = sqA.radius || (16 * scaleA);
                const aMinX = (sqA._bbMinX !== undefined) ? sqA._bbMinX : (sqA.x - 90);
                const aMaxX = (sqA._bbMaxX !== undefined) ? sqA._bbMaxX : (sqA.x + 90);
                const aMinY = (sqA._bbMinY !== undefined) ? sqA._bbMinY : (sqA.y - 90);
                const aMaxY = (sqA._bbMaxY !== undefined) ? sqA._bbMaxY : (sqA.y + 90);
                const mA = sqA.mantleNodes;

                for (let j = i + 1; j < sqCount; j++) {
                    const sqB = squidTargets[j];
                    if (!sqB || sqB.isDead || sqB === sqA) continue;
                    const bMinX = (sqB._bbMinX !== undefined) ? sqB._bbMinX : (sqB.x - 90);
                    const bMaxX = (sqB._bbMaxX !== undefined) ? sqB._bbMaxX : (sqB.x + 90);
                    const bMinY = (sqB._bbMinY !== undefined) ? sqB._bbMinY : (sqB.y - 90);
                    const bMaxY = (sqB._bbMaxY !== undefined) ? sqB._bbMaxY : (sqB.y + 90);
                    if (bMaxX < aMinX || bMinX > aMaxX || bMaxY < aMinY || bMinY > aMaxY) continue;

                    const scaleB = sqB.scale || (hasScaleFn ? Squid.getScaleForLevel(sqB.level) : 1.0);
                    const massB = Math.max(0.2, sqB.mass || (1.4 * scaleB));
                    const invMassB = 1.0 / massB;
                    const invSum = invMassA + invMassB;
                    const shareA = invMassA / invSum;
                    const shareB = invMassB / invSum;
                    const rB = sqB.radius || (16 * scaleB);
                    const mB = sqB.mantleNodes;

                    // Head vs Head
                    _resolveSquidCirclePair(sqA, sqB, sqA, sqB, rA, rB, shareA, shareB, invMassA, invMassB, invSum, 0.85);

                    // Head A vs Mantle B
                    if (mB) {
                        for (let mb = 0; mb < mB.length; mb++) {
                            const nb = mB[mb];
                            if (!nb) continue;
                            _resolveSquidCirclePair(sqA, nb, sqA, sqB, rA, nb.radius || (12 * scaleB), shareA, shareB, invMassA, invMassB, invSum, 0.60);
                        }
                    }
                    // Mantle A vs Head B
                    if (mA) {
                        for (let ma = 0; ma < mA.length; ma++) {
                            const na = mA[ma];
                            if (!na) continue;
                            _resolveSquidCirclePair(na, sqB, sqA, sqB, na.radius || (12 * scaleA), rB, shareA, shareB, invMassA, invMassB, invSum, 0.60);
                        }
                    }
                    // Mantle A vs Mantle B
                    if (mA && mB) {
                        for (let ma = 0; ma < mA.length; ma++) {
                            const na = mA[ma];
                            if (!na) continue;
                            const nra = na.radius || (12 * scaleA);
                            for (let mb = 0; mb < mB.length; mb++) {
                                const nb = mB[mb];
                                if (!nb) continue;
                                _resolveSquidCirclePair(na, nb, sqA, sqB, nra, nb.radius || (12 * scaleB), shareA, shareB, invMassA, invMassB, invSum, 0.45);
                            }
                        }
                    }
                }
            }
        }
    }

    return {
        checkWhaleSquidCollisions,
        checkWhaleSquidPushCollisions,
        sliceSquidFin,
        sliceSquidMantle,
        sliceSquidLimb,
        killSquidWithTusk,
        queueSquidRespawn,
        spawnSingleSquid,
        updateSquidRespawns
    };
}));
