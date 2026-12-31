/**
 * js/grabbable/item_debris.js
 * Coherent, art-matched physics debris for broken weapons (Sword, Axe, Mace/Flail, Trident),
 * shields, armor clumps, and worn whale segment/flipper armor.
 *
 * Debris pieces reuse SeveredPart (single-node rigid tumble in ragdollPieces) with
 * isEquipmentDebris = true so they inherit water drag, obstacle bouncing, smooth seabed
 * depth-illusion sinking (FloorDepthFilter), silt puffs, and cached pure PixiJS WebGL Graphics.
 */
(function (root) {
    'use strict';

    function _getSeveredPartClass() {
        return (typeof SeveredPart === 'function')
            ? SeveredPart
            : (root && typeof root.SeveredPart === 'function' ? root.SeveredPart : null);
    }

    function _getRagdollArray() {
        if (typeof ragdollPieces !== 'undefined' && Array.isArray(ragdollPieces)) return ragdollPieces;
        if (root && Array.isArray(root.ragdollPieces)) return root.ragdollPieces;
        return null;
    }

    function _getDebrisLifetime() {
        const base = (typeof ragdollLifetimeSetting !== 'undefined' && Number.isFinite(ragdollLifetimeSetting))
            ? ragdollLifetimeSetting
            : 1.0;
        return Math.max(2.6, Math.min(10.0, base + 2.0));
    }

    function _spawnDebrisPart(x, y, vx, vy, angle, spin, radius, spec) {
        const SeveredPartClass = _getSeveredPartClass();
        const list = _getRagdollArray();
        if (!SeveredPartClass || !list) return null;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

        const r = Math.max(4, Number.isFinite(radius) ? radius : 10);
        const initVx = Number.isFinite(vx) ? vx : 0;
        const initVy = Number.isFinite(vy) ? vy : 0;
        const node = {
            x,
            y,
            radius: r,
            angle: Number.isFinite(angle) ? angle : 0,
            vx: initVx,
            vy: initVy
        };

        const part = new SeveredPartClass(
            [node],
            spec.color || '#94a3b8',
            { x: initVx, y: initVy },
            Number.isFinite(spin) ? spin : (Math.random() - 0.5) * 4.2,
            false,
            false,
            0,
            r * 2,
            false,
            false,
            '',
            Math.max(6, r),
            false,
            null,
            { isFlipperRagdoll: true, isEquipmentDebris: true, hasTusk: false },
            false,
            false,
            -1
        );

        // SeveredPart adds a small random uniform velocity; overwrite with exact coherent burst velocity.
        if (part.nodes && part.nodes[0]) {
            part.nodes[0].x = x;
            part.nodes[0].y = y;
            part.nodes[0].vx = initVx;
            part.nodes[0].vy = initVy;
            part.nodes[0].radius = r;
            part.nodes[0].angle = Number.isFinite(angle) ? angle : 0;
        }
        part.angle = Number.isFinite(angle) ? angle : 0;
        part.isFlipperRagdoll = false;
        part.isEquipmentDebris = true;
        part.debrisSpec = spec;
        part.bleedTimer = 0;
        part.electricTimer = 0;
        part.mouthBubbleTimer = 0;
        part.xpOrbCount = 0;
        const life = _getDebrisLifetime() * (0.90 + Math.random() * 0.22);
        part.life = life;
        part.maxLife = life;
        part.fadeDuration = 0.85;
        part.fallDuration = Math.max(0.65, Math.min(2.2, life * 0.45));
        part.sinkSpeed = 1.0 / part.fallDuration;

        list.push(part);
        return part;
    }

    function _makeZigProfile(count, amp) {
        const out = new Array(count);
        for (let i = 0; i < count; i++) {
            out[i] = (i % 2 === 0 ? 1 : -1) * (amp * (0.55 + Math.random() * 0.45));
        }
        return out;
    }

    function _burstOut(wx, wy, cx, cy, baseVx, baseVy, ux, uy, nx, ny, sideBias, magMin, magMax) {
        let dx = wx - cx;
        let dy = wy - cy;
        const d = Math.hypot(dx, dy);
        if (d > 0.5) {
            dx /= d;
            dy /= d;
        } else {
            dx = nx * (sideBias || (Math.random() < 0.5 ? 1 : -1));
            dy = ny * (sideBias || (Math.random() < 0.5 ? 1 : -1));
        }
        const spd = magMin + Math.random() * (magMax - magMin);
        const lat = (Math.random() - 0.5) * 44;
        return {
            vx: baseVx + dx * spd + ux * lat,
            vy: baseVy + dy * spd + uy * lat
        };
    }

    // =========================================================================
    // 1. SWORD: Always 2 coherent interlocking pieces sharing exact splitT + zig
    // =========================================================================
    function _spawnSwordDebris(item, line, baseVx, baseVy) {
        const spawned = [];
        const rx = line.rootX;
        const ry = line.rootY;
        const ux = line.dirX;
        const uy = line.dirY;
        const nx = -uy;
        const ny = ux;
        const len = Math.max(24, line.length);
        const ang = Math.atan2(uy, ux);
        const sc = item.levelScale || 1.0;
        const bw = 5.4 * Math.min(1.4, sc);
        const midX = rx + ux * (len * 0.5);
        const midY = ry + uy * (len * 0.5);

        // Variant A (30%): clean snap at guard (handle vs full blade)
        // Variant B (40%): mid-blade snap (handle + lower blade vs upper blade)
        // Variant C (30%): near-tip snap (handle + most of blade vs smaller tip section)
        const roll = Math.random();
        let splitT;
        if (roll < 0.30) {
            splitT = 0.165;
        } else if (roll < 0.70) {
            splitT = 0.42 + Math.random() * 0.14;
        } else {
            splitT = 0.64 + Math.random() * 0.12;
        }
        const zig = _makeZigProfile(3, len * 0.028);

        // Piece 1: Hilt + blade section [0, splitT]
        const hMidT = splitT * 0.5;
        const hx = rx + ux * (len * hMidT);
        const hy = ry + uy * (len * hMidT);
        const hv = _burstOut(hx, hy, rx + ux * (len * splitT), ry + uy * (len * splitT), baseVx, baseVy, ux, uy, nx, ny, -1, 48, 86);
        const pHilt = _spawnDebrisPart(hx, hy, hv.vx, hv.vy, ang, (Math.random() < 0.5 ? 1 : -1) * (2.6 + Math.random() * 2.4), Math.max(8, bw * 1.9), {
            kind: 'sword_hilt',
            len,
            bw,
            splitT,
            originT: hMidT,
            zig,
            color: '#cbd5e1'
        });
        if (pHilt) spawned.push(pHilt);

        // Piece 2: Remaining blade section [splitT, 1.0]
        const bMidT = (splitT + 1.0) * 0.5;
        const bx = rx + ux * (len * bMidT);
        const by = ry + uy * (len * bMidT);
        const bv = _burstOut(bx, by, rx + ux * (len * splitT), ry + uy * (len * splitT), baseVx, baseVy, ux, uy, nx, ny, 1, 62, 108);
        const pBlade = _spawnDebrisPart(bx, by, bv.vx, bv.vy, ang, (pHilt && pHilt.angularVel >= 0 ? -1 : 1) * (3.2 + Math.random() * 3.0), Math.max(6, bw * 1.3), {
            kind: 'sword_blade',
            len,
            bw,
            splitT,
            originT: bMidT,
            zig,
            color: '#cbd5e1'
        });
        if (pBlade) spawned.push(pBlade);

        // Small lateral kick so the pair opens cleanly even if split along axis
        if (pHilt && pBlade && Math.abs(midX - hx) + Math.abs(midY - hy) >= 0) {
            const kick = 22 + Math.random() * 18;
            pHilt.nodes[0].vx -= nx * kick;
            pHilt.nodes[0].vy -= ny * kick;
            pBlade.nodes[0].vx += nx * kick;
            pBlade.nodes[0].vy += ny * kick;
        }
        return spawned;
    }

    // =========================================================================
    // 2. AXE: 2 or 3 coherent pieces (handle, individual crescent blades, or snapped head)
    // =========================================================================
    function _spawnAxeDebris(item, line, baseVx, baseVy) {
        const spawned = [];
        const rx = line.rootX;
        const ry = line.rootY;
        const ux = line.dirX;
        const uy = line.dirY;
        const nx = -uy;
        const ny = ux;
        const len = Math.max(24, line.length);
        const ang = Math.atan2(uy, ux);
        const sc = item.levelScale || 1.0;
        const s = Math.min(1.54, sc * 1.10);
        const hw = 4.2 * s;
        const headT = 0.855;
        const bh = 12.2 * s;
        const bw = 23.0 * s;
        const headCx = rx + ux * (len * headT);
        const headCy = ry + uy * (len * headT);

        const addBlade = (side) => {
            const wx = headCx + nx * (side * bw * 0.56);
            const wy = headCy + ny * (side * bw * 0.56);
            const bv = _burstOut(wx, wy, headCx, headCy, baseVx, baseVy, ux, uy, nx, ny, side, 72, 128);
            const p = _spawnDebrisPart(wx, wy, bv.vx, bv.vy, ang, side * (3.2 + Math.random() * 3.0), Math.max(9, bh * 0.9), {
                kind: 'axe_blade',
                s,
                bh,
                bw,
                side,
                color: '#cbd5e1'
            });
            if (p) spawned.push(p);
        };

        const roll = Math.random();
        if (roll < 0.50) {
            // 3 pieces: handle + right crescent blade + left crescent blade
            const hMidT = 0.44;
            const hx = rx + ux * (len * hMidT);
            const hy = ry + uy * (len * hMidT);
            const hv = _burstOut(hx, hy, headCx, headCy, baseVx, baseVy, ux, uy, nx, ny, 0, 38, 72);
            const pH = _spawnDebrisPart(hx, hy, hv.vx, hv.vy, ang, (Math.random() - 0.5) * 4.2, Math.max(8, hw * 2.2), {
                kind: 'axe_handle',
                len,
                s,
                hw,
                bh,
                bw,
                headT,
                shaftStartT: 0.0,
                shaftEndT: headT,
                originT: hMidT,
                hasPommel: true,
                hasCollar: true,
                keepSide: 0,
                color: '#6d3c1c'
            });
            if (pH) spawned.push(pH);
            addBlade(1);
            addBlade(-1);
        } else if (roll < 0.78) {
            // 2 pieces: handle with 1 surviving blade + other broken crescent blade
            const lostSide = Math.random() < 0.5 ? 1 : -1;
            const keepSide = -lostSide;
            const hMidT = 0.50;
            const hx = rx + ux * (len * hMidT);
            const hy = ry + uy * (len * hMidT);
            const hv = _burstOut(hx, hy, headCx, headCy, baseVx, baseVy, ux, uy, nx, ny, keepSide, 42, 74);
            const pH = _spawnDebrisPart(hx, hy, hv.vx, hv.vy, ang, keepSide * (2.1 + Math.random() * 2.0), Math.max(10, hw * 2.6), {
                kind: 'axe_handle',
                len,
                s,
                hw,
                bh,
                bw,
                headT,
                shaftStartT: 0.0,
                shaftEndT: headT,
                originT: hMidT,
                hasPommel: true,
                hasCollar: true,
                keepSide,
                color: '#6d3c1c'
            });
            if (pH) spawned.push(pH);
            addBlade(lostSide);
        } else {
            // 2 pieces: snapped lower shaft + upper shaft stub with collar & BOTH crescent blades
            const snapT = 0.44 + Math.random() * 0.16;
            const snapX = rx + ux * (len * snapT);
            const snapY = ry + uy * (len * snapT);
            const lMidT = snapT * 0.5;
            const lx = rx + ux * (len * lMidT);
            const ly = ry + uy * (len * lMidT);
            const lv = _burstOut(lx, ly, snapX, snapY, baseVx, baseVy, ux, uy, nx, ny, -1, 45, 84);
            const pL = _spawnDebrisPart(lx, ly, lv.vx, lv.vy, ang, (Math.random() < 0.5 ? 1 : -1) * (2.8 + Math.random() * 2.4), Math.max(7, hw * 1.9), {
                kind: 'axe_handle',
                len,
                s,
                hw,
                bh,
                bw,
                headT,
                shaftStartT: 0.0,
                shaftEndT: snapT,
                originT: lMidT,
                hasPommel: true,
                hasCollar: false,
                keepSide: 0,
                color: '#6d3c1c'
            });
            if (pL) spawned.push(pL);

            const uMidT = (snapT + headT) * 0.5 + 0.06;
            const uxPos = rx + ux * (len * uMidT);
            const uyPos = ry + uy * (len * uMidT);
            const uv = _burstOut(uxPos, uyPos, snapX, snapY, baseVx, baseVy, ux, uy, nx, ny, 1, 52, 92);
            const pU = _spawnDebrisPart(uxPos, uyPos, uv.vx, uv.vy, ang, (pL && pL.angularVel >= 0 ? -1 : 1) * (2.6 + Math.random() * 2.5), Math.max(12, bh * 1.25), {
                kind: 'axe_handle',
                len,
                s,
                hw,
                bh,
                bw,
                headT,
                shaftStartT: snapT,
                shaftEndT: headT,
                originT: uMidT,
                hasPommel: false,
                hasCollar: true,
                keepSide: 2, // both blades
                color: '#cbd5e1'
            });
            if (pU) spawned.push(pU);
        }
        return spawned;
    }

    // =========================================================================
    // 3. MACE / FLAIL: handle (+ chain stub), loose chain segment, and 3-4 spiked ball shards
    // =========================================================================
    function _spawnFlailDebris(item, line, baseVx, baseVy) {
        const spawned = [];
        const rx = line.rootX;
        const ry = line.rootY;
        const tx = line.tipX;
        const ty = line.tipY;
        const ux = line.dirX;
        const uy = line.dirY;
        const nx = -uy;
        const ny = ux;
        const ang = Math.atan2(uy, ux);
        const sc = item.levelScale || 1.0;
        const hr = item.radius || 13.5;
        const headAng = (item.chain && item.chain.headBody && Number.isFinite(item.chain.headBody.angle))
            ? item.chain.headBody.angle
            : ang;

        // 1. Handle grip with dangling chain stub
        const hv = _burstOut(rx, ry, tx, ty, baseVx, baseVy, ux, uy, nx, ny, -1, 35, 70);
        const pHandle = _spawnDebrisPart(rx, ry, hv.vx, hv.vy, ang, (Math.random() - 0.5) * 4.4, Math.max(7, 8 * Math.min(1.3, sc)), {
            kind: 'mace_handle',
            sc,
            color: '#5c4033'
        });
        if (pHandle) spawned.push(pHandle);

        // 2. Loose middle chain links (coherent bridge between handle & ball)
        if (item.chain && item.chain.nodes && item.chain.nodes.length >= 3) {
            const midNode = item.chain.nodes[Math.floor(item.chain.nodes.length * 0.5)];
            const cx = midNode.position ? midNode.position.x : (rx + tx) * 0.5;
            const cy = midNode.position ? midNode.position.y : (ry + ty) * 0.5;
            const cv = _burstOut(cx, cy, tx, ty, baseVx, baseVy, ux, uy, nx, ny, 1, 30, 68);
            const pChain = _spawnDebrisPart(cx, cy, cv.vx, cv.vy, ang + (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 6.5, 6.5, {
                kind: 'mace_chain',
                links: 3,
                color: '#64748b'
            });
            if (pChain) spawned.push(pChain);
        }

        // 3. Mace ball shatters into 3 to 4 complementary wedge shards sharing all 6 spikes
        const shardCount = 3 + Math.floor(Math.random() * 2); // 3 or 4
        const spikeCount = 6;
        const startOff = Math.random() * Math.PI * 2;
        for (let i = 0; i < shardCount; i++) {
            const a0 = (i / shardCount) * Math.PI * 2 + startOff;
            const a1 = ((i + 1) / shardCount) * Math.PI * 2 + startOff;
            const aMid = (a0 + a1) * 0.5;
            const localSpikeAngles = [];
            for (let sIdx = 0; sIdx < spikeCount; sIdx++) {
                const sa = headAng + (sIdx * Math.PI * 2) / spikeCount;
                let diff = sa - a0;
                while (diff < 0) diff += Math.PI * 2;
                while (diff >= Math.PI * 2) diff -= Math.PI * 2;
                if (diff < (a1 - a0)) {
                    localSpikeAngles.push(sa - aMid);
                }
            }
            const sx = tx + Math.cos(aMid) * (hr * 0.50);
            const sy = ty + Math.sin(aMid) * (hr * 0.50);
            const burstSpd = 82 + Math.random() * 96;
            const svx = baseVx + Math.cos(aMid) * burstSpd;
            const svy = baseVy + Math.sin(aMid) * burstSpd;
            const pShard = _spawnDebrisPart(sx, sy, svx, svy, aMid, (Math.random() < 0.5 ? 1 : -1) * (3.2 + Math.random() * 4.2), Math.max(7, hr * 0.65), {
                kind: 'mace_ball_shard',
                hr,
                span: (a1 - a0),
                spikeAngles: localSpikeAngles,
                color: '#475569'
            });
            if (pShard) spawned.push(pShard);
        }
        return spawned;
    }

    // =========================================================================
    // 4. TRIDENT: 2 to 4 coherent pieces partitioning {handle+collar, L, C, R}
    // =========================================================================
    function _spawnTridentDebris(item, line, baseVx, baseVy) {
        const spawned = [];
        const rx = line.rootX;
        const ry = line.rootY;
        const ux = line.dirX;
        const uy = line.dirY;
        const nx = -uy;
        const ny = ux;
        const len = Math.max(28, line.length);
        const ang = Math.atan2(uy, ux);
        const sc = item.levelScale || 1.0;
        const s = Math.min(1.42, sc);
        const collarX = rx + ux * (len * 0.713);
        const collarY = ry + uy * (len * 0.713);
        const spread = 10.2 * s;

        const spawnGroup = (partsMask, originT, originN, radHint, spinSign) => {
            // bits: 1 = lower shaft/pommel, 2 = upper shaft+collar, 4 = left prong, 8 = center prong, 16 = right prong
            const wx = rx + ux * (len * originT) + nx * originN;
            const wy = ry + uy * (len * originT) + ny * originN;
            const v = _burstOut(wx, wy, collarX, collarY, baseVx, baseVy, ux, uy, nx, ny, spinSign, 52, 108);
            const p = _spawnDebrisPart(wx, wy, v.vx, v.vy, ang, (spinSign || (Math.random() < 0.5 ? 1 : -1)) * (2.2 + Math.random() * 2.8), Math.max(6, radHint), {
                kind: 'trident_group',
                len,
                s,
                partsMask,
                originT,
                originN,
                snapT: 0.40,
                color: '#f59e0b'
            });
            if (p) spawned.push(p);
        };

        const countChoice = 2 + Math.floor(Math.random() * 3); // 2, 3, or 4
        if (countChoice === 4) {
            // Exact 4 parts: handle+collar, left point, center point, right point
            spawnGroup(1 | 2, 0.36, 0, 8 * s, 0);
            spawnGroup(4, 0.85, -spread * 0.72, 7 * s, -1);
            spawnGroup(8, 0.88, 0, 7 * s, Math.random() < 0.5 ? 1 : -1);
            spawnGroup(16, 0.85, spread * 0.72, 7 * s, 1);
        } else if (countChoice === 3) {
            // 3 coherent parts: handle+collar keeps 1 prong; the other 2 snap off individually
            const keepRoll = Math.floor(Math.random() * 3);
            if (keepRoll === 0) {
                spawnGroup(1 | 2 | 4, 0.44, -spread * 0.14, 10 * s, -1);
                spawnGroup(8, 0.88, 0, 7 * s, 1);
                spawnGroup(16, 0.85, spread * 0.72, 7 * s, 1);
            } else if (keepRoll === 1) {
                spawnGroup(1 | 2 | 8, 0.48, 0, 10 * s, 0);
                spawnGroup(4, 0.85, -spread * 0.72, 7 * s, -1);
                spawnGroup(16, 0.85, spread * 0.72, 7 * s, 1);
            } else {
                spawnGroup(1 | 2 | 16, 0.44, spread * 0.14, 10 * s, 1);
                spawnGroup(4, 0.85, -spread * 0.72, 7 * s, -1);
                spawnGroup(8, 0.88, 0, 7 * s, -1);
            }
        } else {
            // 2 coherent parts
            const v2 = Math.floor(Math.random() * 3);
            if (v2 === 0) {
                // Handle vs full 3-prong fork head
                spawnGroup(1 | 2, 0.36, 0, 8 * s, -1);
                spawnGroup(4 | 8 | 16, 0.85, 0, 12 * s, 1);
            } else if (v2 === 1) {
                // Handle + 2 prongs vs 1 snapped outer prong
                const dropSide = Math.random() < 0.5 ? 4 : 16;
                const keepMask = (1 | 2 | 4 | 8 | 16) ^ dropSide;
                spawnGroup(keepMask, 0.50, 0, 11 * s, dropSide === 4 ? 1 : -1);
                spawnGroup(dropSide, 0.85, (dropSide === 4 ? -1 : 1) * spread * 0.72, 7 * s, dropSide === 4 ? -1 : 1);
            } else {
                // Lower snapped shaft vs upper shaft + collar + all 3 prongs
                spawnGroup(1, 0.20, 0, 7 * s, -1);
                spawnGroup(2 | 4 | 8 | 16, 0.72, 0, 12 * s, 1);
            }
        }
        return spawned;
    }

    // =========================================================================
    // 5. SHIELD: 2 to 4 coherent curved slices partitioning u in [-1, 1]
    // =========================================================================
    function spawnShieldBreakDebris(shield) {
        if (!shield) return [];
        const line = (typeof getShieldSegmentLine === 'function') ? getShieldSegmentLine(shield) : null;
        if (!line || !(line.length > 0)) return [];

        const spawned = [];
        const cx = shield.x || 0;
        const cy = shield.y || 0;
        const tx = line.dirX;
        const ty = line.dirY;
        const nx = line.normalX;
        const ny = line.normalY;
        const ang = Math.atan2(ty, tx); // local +X along shield length
        const halfLen = Math.max(12, line.length * 0.5);
        const thick = Math.max(7, shield.thickness || (typeof SHIELD_CONFIG !== 'undefined' ? SHIELD_CONFIG.baseThickness : 12));
        const curveBulge = thick * 0.72;
        const baseVx = (shield.carrier ? (shield.carrier.vx || 0) : (shield.vx || 0)) * 0.6;
        const baseVy = (shield.carrier ? (shield.carrier.vy || 0) : (shield.vy || 0)) * 0.6;
        const handleStub = Math.max(7.5, thick * 0.72);

        const sliceCount = 2 + Math.floor(Math.random() * 3); // 2, 3, or 4
        const splits = new Array(sliceCount + 1);
        splits[0] = -1.0;
        splits[sliceCount] = 1.0;
        for (let i = 1; i < sliceCount; i++) {
            const baseU = -1.0 + (2.0 * i) / sliceCount;
            splits[i] = baseU + (Math.random() - 0.5) * (0.28 / sliceCount);
        }
        const seams = new Array(sliceCount + 1);
        for (let i = 0; i <= sliceCount; i++) {
            seams[i] = (i === 0 || i === sliceCount) ? null : _makeZigProfile(2, Math.max(0.05, 0.095));
        }

        for (let i = 0; i < sliceCount; i++) {
            const u0 = splits[i];
            const u1 = splits[i + 1];
            const uMid = (u0 + u1) * 0.5;
            const bowMid = (1 - uMid * uMid) * curveBulge;
            const wx = cx + tx * (uMid * halfLen) + nx * (bowMid * 0.45);
            const wy = cy + ty * (uMid * halfLen) + ny * (bowMid * 0.45);
            const v = _burstOut(wx, wy, cx, cy, baseVx, baseVy, tx, ty, nx, ny, uMid >= 0 ? 1 : -1, 58, 118);
            const hasBoss = (u0 <= 0.0 && u1 >= 0.0) || (i === Math.floor(sliceCount * 0.5) && !splits.some((sv, idx) => idx > 0 && idx < sliceCount && sv === 0));
            const p = _spawnDebrisPart(wx, wy, v.vx, v.vy, ang, (uMid >= 0 ? 1 : -1) * (2.2 + Math.random() * 3.0), Math.max(7, (u1 - u0) * halfLen * 0.48), {
                kind: 'shield_slice',
                halfLen,
                thick,
                curveBulge,
                u0,
                u1,
                uMid,
                seamL: seams[i],
                seamR: seams[i + 1],
                hasBoss: (u0 <= 0.02 && u1 >= -0.02),
                hasHandle: (u0 <= 0.02 && u1 >= -0.02) && hasBoss,
                handleStub,
                color: '#7c4a24'
            });
            if (p) spawned.push(p);
        }
        return spawned;
    }

    // =========================================================================
    // 6. ARMOR CLUMP, HELMET (up to 4), FLIPPER ARMOR (up to 2) & SEGMENT ARMOR
    // =========================================================================
    function _spawnHelmetDebris(x, y, baseVx, baseVy, angle, radius) {
        const spawned = [];
        const r = Math.max(10, Number.isFinite(radius) ? radius : 15);
        const ang = Number.isFinite(angle) ? angle : 0;
        const ux = Math.cos(ang);
        const uy = Math.sin(ang);
        const nx = -uy;
        const ny = ux;

        // 4 exact helmet sub-components:
        // bit 1 = rear crown/rim band, bit 2 = left cheek & brow wing,
        // bit 4 = right cheek & brow wing, bit 8 = pointed snout/horn cap
        const spawnGroup = (partsMask, originF, originL, radHint, spinSign) => {
            const wx = x + ux * (r * originF) + nx * (r * originL);
            const wy = y + uy * (r * originF) + ny * (r * originL);
            const v = _burstOut(wx, wy, x, y, baseVx, baseVy, ux, uy, nx, ny, spinSign, 62, 124);
            const p = _spawnDebrisPart(wx, wy, v.vx, v.vy, ang, (spinSign || (Math.random() < 0.5 ? 1 : -1)) * (2.6 + Math.random() * 3.4), Math.max(6, radHint), {
                kind: 'helmet_group',
                r,
                partsMask,
                originF,
                originL,
                color: '#94a3b8'
            });
            if (p) spawned.push(p);
        };

        const countChoice = 2 + Math.floor(Math.random() * 3); // 2, 3, or 4 (up to 4)
        if (countChoice === 4) {
            spawnGroup(1, -0.32, 0.0, r * 0.55, 0);
            spawnGroup(2, 0.20, -0.78, r * 0.48, -1);
            spawnGroup(4, 0.20, 0.78, r * 0.48, 1);
            spawnGroup(8, 0.96, 0.0, r * 0.38, Math.random() < 0.5 ? 1 : -1);
        } else if (countChoice === 3) {
            const v = Math.floor(Math.random() * 3);
            if (v === 0) {
                // Crown + left cheek, right cheek, snout cap
                spawnGroup(1 | 2, -0.08, -0.38, r * 0.65, -1);
                spawnGroup(4, 0.20, 0.78, r * 0.48, 1);
                spawnGroup(8, 0.96, 0.0, r * 0.38, 1);
            } else if (v === 1) {
                // Crown + right cheek, left cheek, snout cap
                spawnGroup(1 | 4, -0.08, 0.38, r * 0.65, 1);
                spawnGroup(2, 0.20, -0.78, r * 0.48, -1);
                spawnGroup(8, 0.96, 0.0, r * 0.38, -1);
            } else {
                // Crown, left cheek, right cheek + snout cap
                spawnGroup(1, -0.32, 0.0, r * 0.55, 0);
                spawnGroup(2, 0.20, -0.78, r * 0.48, -1);
                spawnGroup(4 | 8, 0.58, 0.40, r * 0.58, 1);
            }
        } else {
            const v = Math.floor(Math.random() * 2);
            if (v === 0) {
                // Split front (cheeks + snout) vs rear crown
                spawnGroup(1, -0.32, 0.0, r * 0.55, -1);
                spawnGroup(2 | 4 | 8, 0.46, 0.0, r * 0.70, 1);
            } else {
                // Split left half vs right half
                const snoutOnRight = Math.random() < 0.5;
                spawnGroup(snoutOnRight ? (1 | 2) : (1 | 2 | 8), 0.14, -0.45, r * 0.65, -1);
                spawnGroup(snoutOnRight ? (4 | 8) : 4, 0.34, 0.50, r * 0.62, 1);
            }
        }
        return spawned;
    }

    function _spawnFlipperArmorDebris(x, y, baseVx, baseVy, angle, radius) {
        const spawned = [];
        const r = Math.max(10, Number.isFinite(radius) ? radius : 13);
        const effLen = Math.max(20, r * 2.1);
        const fw0 = Math.max(4.5, r * 0.34);
        const fw1 = Math.max(2.6, r * 0.20);
        const ang = Number.isFinite(angle) ? angle : Math.random() * Math.PI * 2;
        const ux = Math.cos(ang);
        const uy = Math.sin(ang);
        const nx = -uy;
        const ny = ux;

        // Up to 2 coherent pieces (70% split into 2 interlocking tapered plates, 30% single torn plate)
        if (Math.random() < 0.70) {
            const splitT = 0.38 + Math.random() * 0.24; // inside [0.14, 0.86]
            const zig = _makeZigProfile(2, effLen * 0.045);
            const t0Mid = (0.14 + splitT) * 0.5;
            const t1Mid = (splitT + 0.86) * 0.5;
            const p0x = x + ux * ((t0Mid - 0.5) * effLen);
            const p0y = y + uy * ((t0Mid - 0.5) * effLen);
            const p1x = x + ux * ((t1Mid - 0.5) * effLen);
            const p1y = y + uy * ((t1Mid - 0.5) * effLen);
            const v0 = _burstOut(p0x, p0y, x, y, baseVx, baseVy, ux, uy, nx, ny, -1, 56, 108);
            const v1 = _burstOut(p1x, p1y, x, y, baseVx, baseVy, ux, uy, nx, ny, 1, 66, 122);
            const pa = _spawnDebrisPart(p0x, p0y, v0.vx, v0.vy, ang, (Math.random() < 0.5 ? 1 : -1) * (3.0 + Math.random() * 3.4), Math.max(5.5, fw0 * 1.1), {
                kind: 'flipper_armor_piece',
                effLen,
                fw0,
                fw1,
                tStart: 0.14,
                tEnd: splitT,
                tMid: t0Mid,
                zigL: null,
                zigR: zig,
                color: '#64748b'
            });
            const pb = _spawnDebrisPart(p1x, p1y, v1.vx, v1.vy, ang, (pa && pa.angularVel >= 0 ? -1 : 1) * (3.4 + Math.random() * 3.8), Math.max(5.0, fw0 * 0.95), {
                kind: 'flipper_armor_piece',
                effLen,
                fw0,
                fw1,
                tStart: splitT,
                tEnd: 0.86,
                tMid: t1Mid,
                zigL: zig,
                zigR: null,
                color: '#64748b'
            });
            if (pa) spawned.push(pa);
            if (pb) spawned.push(pb);
        } else {
            const outAng = ang + (Math.random() - 0.5) * 0.8;
            const spd = 72 + Math.random() * 72;
            const p = _spawnDebrisPart(x, y, baseVx + Math.cos(outAng) * spd, baseVy + Math.sin(outAng) * spd, ang, (Math.random() < 0.5 ? 1 : -1) * (3.2 + Math.random() * 3.6), Math.max(6.0, fw0 * 1.25), {
                kind: 'flipper_armor_piece',
                effLen,
                fw0,
                fw1,
                tStart: 0.14,
                tEnd: 0.86,
                tMid: 0.50,
                zigL: null,
                zigR: null,
                color: '#64748b'
            });
            if (p) spawned.push(p);
        }
        return spawned;
    }

    function spawnArmorClumpBreakDebris(clump) {
        if (!clump) return [];
        const spawned = [];
        const ix = clump.x || 0;
        const iy = clump.y || 0;
        const baseRot = clump.angle || 0;
        const cosB = Math.cos(baseRot);
        const sinB = Math.sin(baseRot);
        const baseVx = (clump.vx || 0) * 0.5;
        const baseVy = (clump.vy || 0) * 0.5;
        const pieces = (clump.clumpPieces && clump.clumpPieces.length > 0)
            ? clump.clumpPieces
            : [
                { ox: -10, oy: -6, rot: -0.45, w: 22, h: 11 },
                { ox: 10, oy: -5, rot: 0.52, w: 20, h: 10 },
                { ox: 0, oy: 7, rot: 0.12, w: 24, h: 12 },
                { ox: -12, oy: 6, rot: -1.0, w: 14, h: 8 }
            ];
        for (let i = 0; i < pieces.length; i++) {
            const pc = pieces[i];
            const wx = ix + (pc.ox * cosB - pc.oy * sinB);
            const wy = iy + (pc.ox * sinB + pc.oy * cosB);
            const ang = baseRot + (pc.rot || 0);
            const v = _burstOut(wx, wy, ix, iy, baseVx, baseVy, cosB, sinB, -sinB, cosB, i % 2 === 0 ? 1 : -1, 65, 130);
            const p = _spawnDebrisPart(wx, wy, v.vx, v.vy, ang, (Math.random() < 0.5 ? 1 : -1) * (3.0 + Math.random() * 3.8), Math.max(6, Math.max(pc.w || 16, pc.h || 10) * 0.42), {
                kind: 'armor_plate',
                w: pc.w || 18,
                h: pc.h || 10,
                light: (i === 2),
                color: i === 2 ? '#94a3b8' : '#64748b'
            });
            if (p) spawned.push(p);
        }
        return spawned;
    }

    function spawnWornArmorBreakDebris(x, y, vx, vy, angle, radius, kind) {
        const baseVx = (Number.isFinite(vx) ? vx : 0) * 0.45;
        const baseVy = (Number.isFinite(vy) ? vy : 0) * 0.45;
        if (kind === 'helmet') {
            return _spawnHelmetDebris(x, y, baseVx, baseVy, angle, radius);
        }
        if (kind === 'flipper') {
            return _spawnFlipperArmorDebris(x, y, baseVx, baseVy, angle, radius);
        }
        const spawned = [];
        const r = Math.max(8, Number.isFinite(radius) ? radius : 15);
        const count = 2 + Math.floor(Math.random() * 2);
        const baseAng = Number.isFinite(angle) ? angle : Math.random() * Math.PI * 2;

        for (let i = 0; i < count; i++) {
            const outAng = baseAng + ((i / count) * Math.PI * 2) + (Math.random() - 0.5) * 0.65;
            const wx = x + Math.cos(outAng) * (r * 0.35);
            const wy = y + Math.sin(outAng) * (r * 0.35);
            const spd = 72 + Math.random() * 88;
            const pw = 14 + Math.random() * 6;
            const ph = 8 + Math.random() * 3.5;
            const p = _spawnDebrisPart(
                wx, wy,
                baseVx + Math.cos(outAng) * spd,
                baseVy + Math.sin(outAng) * spd,
                outAng,
                (Math.random() < 0.5 ? 1 : -1) * (3.2 + Math.random() * 4.0),
                Math.max(5.5, pw * 0.42),
                {
                    kind: 'armor_plate',
                    w: pw,
                    h: ph,
                    light: (i % 2 === 1),
                    color: i % 2 === 1 ? '#94a3b8' : '#64748b'
                }
            );
            if (p) spawned.push(p);
        }
        return spawned;
    }

    function spawnRubyWandHandleDebris(wand) {
        if (!wand) return [];
        const len = Math.max(32, wand.worldLength || 48);
        const ang = wand.angle || 0;
        const ux = Math.cos(ang), uy = Math.sin(ang);
        const nx = -uy, ny = ux;
        const rx = (wand.rootX !== undefined ? wand.rootX : wand.x - ux * len * 0.5);
        const ry = (wand.rootY !== undefined ? wand.rootY : wand.y - uy * len * 0.5);
        const baseVx = (wand.carrier ? (wand.carrier.vx || 0) : (wand.vx || 0)) * 0.5;
        const baseVy = (wand.carrier ? (wand.carrier.vy || 0) : (wand.vy || 0)) * 0.5;
        const gemX = rx + ux * (len * 0.88);
        const gemY = ry + uy * (len * 0.88);

        const hMidT = 0.36;
        const hx = rx + ux * (len * hMidT);
        const hy = ry + uy * (len * hMidT);
        const hv = _burstOut(hx, hy, gemX, gemY, baseVx, baseVy, ux, uy, nx, ny, 0, 42, 78);
        const pH = _spawnDebrisPart(hx, hy, hv.vx, hv.vy, ang, (Math.random() < 0.5 ? 1 : -1) * (2.6 + Math.random() * 2.6), 9, {
            kind: 'ruby_wand_handle',
            len,
            originT: hMidT,
            color: '#a86b43'
        });
        return pH ? [pH] : [];
    }

    function spawnRubyWandGemDebris(wand) {
        if (!wand) return [];
        const spawned = [];
        const len = Math.max(32, wand.worldLength || 48);
        const ang = wand.angle || 0;
        const ux = Math.cos(ang), uy = Math.sin(ang);
        const rx = (wand.rootX !== undefined ? wand.rootX : wand.x - ux * len * 0.5);
        const ry = (wand.rootY !== undefined ? wand.rootY : wand.y - uy * len * 0.5);
        const baseVx = (wand.carrier ? (wand.carrier.vx || 0) : (wand.vx || 0)) * 0.5;
        const baseVy = (wand.carrier ? (wand.carrier.vy || 0) : (wand.vy || 0)) * 0.5;
        const gemX = rx + ux * (len * 0.88);
        const gemY = ry + uy * (len * 0.88);

        const shardCount = 3 + Math.floor(Math.random() * 2);
        for (let i = 0; i < shardCount; i++) {
            const sa = ang + ((i / shardCount) * Math.PI * 2) + (Math.random() - 0.5) * 0.5;
            const spd = 85 + Math.random() * 110;
            const sx = gemX + Math.cos(sa) * 4;
            const sy = gemY + Math.sin(sa) * 4;
            const pS = _spawnDebrisPart(sx, sy, baseVx + Math.cos(sa) * spd, baseVy + Math.sin(sa) * spd, sa, (Math.random() < 0.5 ? 1 : -1) * (4.0 + Math.random() * 4.5), 5.5, {
                kind: 'ruby_gem_shard',
                size: 5.5 + Math.random() * 3.2,
                color: '#ef4444'
            });
            if (pS) spawned.push(pS);
        }
        return spawned;
    }

    function spawnRubyWandBreakDebris(wand) {
        if (!wand) return [];
        const h = spawnRubyWandHandleDebris(wand);
        const s = spawnRubyWandGemDebris(wand);
        return h.concat(s);
    }

    function spawnWeaponBreakDebris(weapon) {
        if (!weapon) return [];
        const line = (typeof getWeaponSegmentLine === 'function') ? getWeaponSegmentLine(weapon) : null;
        if (!line || !(line.length > 0)) return [];
        const baseVx = (weapon.carrier ? (weapon.carrier.vx || 0) : (weapon.vx || 0)) * 0.55;
        const baseVy = (weapon.carrier ? (weapon.carrier.vy || 0) : (weapon.vy || 0)) * 0.55;
        if (weapon.isSword) return _spawnSwordDebris(weapon, line, baseVx, baseVy);
        if (weapon.isAxe) return _spawnAxeDebris(weapon, line, baseVx, baseVy);
        if (weapon.isFlail) return _spawnFlailDebris(weapon, line, baseVx, baseVy);
        return _spawnTridentDebris(weapon, line, baseVx, baseVy);
    }

    // =========================================================================
    // PURE PIXIJS WEBGL DEBRIS VECTOR RENDERER (drawn once per shard into cache)
    // =========================================================================
    function _drawSwordHiltLocal(t, spec, isShad) {
        const len = spec.len;
        const bw = spec.bw;
        const splitT = spec.splitT;
        const ox = spec.originT * len;
        const gx = 0.16 * len - ox;
        const rx = -ox;
        const zig = spec.zig || [0, 0, 0];

        // Blade stub if snapped beyond crossguard
        if (splitT > 0.175) {
            const sx = splitT * len - ox;
            const wAtSplit = bw * (1.0 - Math.max(0, (splitT - 0.16) / 0.68) * 0.28);
            const poly = [
                gx, bw,
                sx, wAtSplit,
                sx + (zig[0] || 0), wAtSplit * 0.33,
                sx + (zig[1] || 0), -wAtSplit * 0.33,
                sx + (zig[2] || 0), -wAtSplit,
                gx, -bw
            ];
            t.lineStyle(isShad ? 0 : 1.4, 0x0f172a, 1.0);
            t.beginFill(isShad ? 0x0f172a : 0xcbd5e1, 1.0);
            t.drawPolygon(poly);
            t.endFill();
        }
        // Leather grip
        t.lineStyle(bw * 1.15, isShad ? 0x0f172a : 0x090d16, 1.0);
        t.moveTo(rx, 0);
        t.lineTo(gx, 0);
        if (!isShad) {
            t.lineStyle(bw * 0.65, 0x78350f, 1.0);
            t.moveTo(rx, 0);
            t.lineTo(gx, 0);
        }
        // Gold crossguard
        t.lineStyle(4.2, isShad ? 0x0f172a : 0x0f172a, 1.0);
        t.moveTo(gx, -bw * 2.2);
        t.lineTo(gx, bw * 2.2);
        if (!isShad) {
            t.lineStyle(2.2, 0xf59e0b, 1.0);
            t.moveTo(gx, -bw * 2.0);
            t.lineTo(gx, bw * 2.0);
        }
    }

    function _drawSwordBladeLocal(t, spec, isShad) {
        const len = spec.len;
        const bw = spec.bw;
        const splitT = spec.splitT;
        const ox = spec.originT * len;
        const sx = splitT * len - ox;
        const tipX = len - ox;
        const wAtSplit = bw * (1.0 - Math.max(0, (splitT - 0.16) / 0.68) * 0.28);
        const zig = spec.zig || [0, 0, 0];
        const poly = [
            sx, wAtSplit,
            sx + (zig[0] || 0), wAtSplit * 0.33,
            sx + (zig[1] || 0), -wAtSplit * 0.33,
            sx + (zig[2] || 0), -wAtSplit
        ];
        if (splitT < 0.84) {
            const shX = 0.84 * len - ox;
            poly.push(shX, -bw * 0.72, tipX, 0, shX, bw * 0.72);
        } else {
            poly.push(tipX, 0);
        }
        t.lineStyle(isShad ? 0 : 1.4, 0x0f172a, 1.0);
        t.beginFill(isShad ? 0x0f172a : 0xcbd5e1, 1.0);
        t.drawPolygon(poly);
        t.endFill();
        if (!isShad) {
            t.lineStyle(1.1, 0xf1f5f9, 0.82);
            t.moveTo(sx + Math.max(0, (zig[0] || 0)) + 1.5, 0);
            t.lineTo(tipX - 3.0, 0);
        }
    }

    function _buildLabrysBladePoly(hx, hy, bh, bw, side) {
        const poly = [];
        for (let i = 0; i <= 8; i++) {
            const th = 1.30 - (2.60 * i) / 8;
            const a = 0.98 * Math.sin(th);
            const b = 0.40 + 0.60 * Math.cos(th);
            poly.push(hx + a * bh, hy + side * b * bw);
        }
        poly.push(
            hx - 0.80 * bh, hy + side * 0.61 * bw,
            hx - 0.56 * bh, hy + side * 0.61 * bw,
            hx - 0.33 * bh, hy + side * 0.51 * bw,
            hx - 0.20 * bh, hy + side * 0.33 * bw,
            hx - 0.25 * bh, hy + side * 0.13 * bw,
            hx + 0.25 * bh, hy + side * 0.13 * bw,
            hx + 0.20 * bh, hy + side * 0.33 * bw,
            hx + 0.33 * bh, hy + side * 0.51 * bw,
            hx + 0.56 * bh, hy + side * 0.61 * bw,
            hx + 0.80 * bh, hy + side * 0.61 * bw
        );
        return poly;
    }

    function _drawLabrysBladeLocal(t, hx, hy, bh, bw, side, isShad) {
        const poly = _buildLabrysBladePoly(hx, hy, bh, bw, side);
        t.lineStyle(isShad ? 0 : 1.35, 0x0f172a, 1.0);
        t.beginFill(isShad ? 0x0f172a : 0xcbd5e1, 1.0);
        t.drawPolygon(poly);
        t.endFill();
        if (!isShad) {
            t.lineStyle(Math.max(2.1, bw * 0.12), 0x94a3b8, 0.78);
            for (let i = 0; i <= 6; i++) {
                const th = 1.18 - (2.36 * i) / 6;
                const px = hx + 0.89 * Math.sin(th) * bh;
                const py = hy + side * (0.36 + 0.44 * Math.cos(th)) * bw;
                if (i === 0) t.moveTo(px, py);
                else t.lineTo(px, py);
            }
            t.lineStyle(Math.max(1.3, bw * 0.068), 0xf1f5f9, 0.92);
            for (let i = 0; i <= 6; i++) {
                const th = 1.24 - (2.48 * i) / 6;
                const px = hx + 0.94 * Math.sin(th) * bh;
                const py = hy + side * (0.39 + 0.54 * Math.cos(th)) * bw;
                if (i === 0) t.moveTo(px, py);
                else t.lineTo(px, py);
            }
        }
    }

    function _drawAxeHandleLocal(t, spec, isShad) {
        const len = spec.len;
        const hw = spec.hw;
        const bh = spec.bh;
        const bw = spec.bw;
        const ox = spec.originT * len;
        const headX = spec.headT * len - ox;
        const sockLo = headX - bh * 0.34;
        const sockHi = headX + bh * 0.34;
        const sockHW = Math.max(hw * 0.86, bw * 0.175);
        const st = spec.shaftStartT;
        const en = spec.shaftEndT;
        const sx0 = (spec.hasPommel ? 0.048 : st) * len - ox;
        const sx1 = (spec.hasCollar ? sockLo : en * len - ox);

        if (sx1 > sx0) {
            t.lineStyle(hw * 1.48, 0x0f172a, 1.0);
            t.moveTo(sx0, 0);
            t.lineTo(sx1, 0);
            if (!isShad) {
                t.lineStyle(hw * 0.94, 0x4e2b14, 1.0);
                t.moveTo(sx0, 0);
                t.lineTo(sx1, 0);
                t.lineStyle(hw * 0.42, 0x6d3c1c, 0.85);
                t.moveTo(sx0, 0);
                t.lineTo(sx1, 0);
            }
        }
        if (!isShad) {
            // Leather X-lacing wraps inside [st, en]
            const wraps = [[0.10, 0.34, 6], [0.595, 0.805, 5]];
            const wrapHalf = hw * 0.48;
            for (let w = 0; w < wraps.length; w++) {
                const wt0 = Math.max(st, wraps[w][0]);
                const wt1 = Math.min(en, wraps[w][1]);
                if (wt1 - wt0 < 0.04) continue;
                const crosses = Math.max(1, Math.round(wraps[w][2] * ((wt1 - wt0) / (wraps[w][1] - wraps[w][0]))));
                const segT = (wt1 - wt0) / crosses;
                t.lineStyle(Math.max(1.05, hw * 0.23), 0x1e293b, 0.96);
                for (let c = 0; c < crosses; c++) {
                    const ax = (wt0 + segT * c) * len - ox;
                    const bx = (wt0 + segT * (c + 1)) * len - ox;
                    t.moveTo(ax, wrapHalf); t.lineTo(bx, -wrapHalf);
                    t.moveTo(ax, -wrapHalf); t.lineTo(bx, wrapHalf);
                }
            }
        }
        if (spec.hasPommel) {
            const ferLo = 0.048 * len - ox;
            const ferHi = 0.095 * len - ox;
            t.lineStyle(isShad ? 0 : 1.15, 0x0f172a, 1.0);
            t.beginFill(isShad ? 0x0f172a : 0x94a3b8, 1.0);
            t.drawPolygon([-ox, 0, ferLo, hw * 0.62, ferLo, -hw * 0.62]);
            t.endFill();
            t.lineStyle(hw * 1.44, 0x0f172a, 1.0);
            t.moveTo(ferLo, 0); t.lineTo(ferHi, 0);
            if (!isShad) {
                t.lineStyle(hw * 1.08, 0x94a3b8, 1.0);
                t.moveTo(ferLo, 0); t.lineTo(ferHi, 0);
            }
        }
        if (spec.keepSide === 1 || spec.keepSide === 2) _drawLabrysBladeLocal(t, headX, 0, bh, bw, 1, isShad);
        if (spec.keepSide === -1 || spec.keepSide === 2) _drawLabrysBladeLocal(t, headX, 0, bh, bw, -1, isShad);
        if (spec.hasCollar) {
            t.lineStyle(isShad ? 0 : 1.25, 0x0f172a, 1.0);
            t.beginFill(isShad ? 0x0f172a : 0x94a3b8, 1.0);
            t.drawPolygon([sockLo, sockHW, sockHi, sockHW, headX + bh * 0.41, 0, sockHi, -sockHW, sockLo, -sockHW]);
            t.endFill();
            if (!isShad) {
                t.lineStyle(0.7, 0x92400e, 0.95);
                t.beginFill(0xfbbf24, 1.0);
                t.drawCircle(headX + bh * 0.19, 0, Math.max(1.05, hw * 0.21));
                t.drawCircle(headX - bh * 0.20, 0, Math.max(1.05, hw * 0.21));
                t.endFill();
            }
        }
    }

    function _drawMaceHandleLocal(t, spec, isShad) {
        const s = Math.min(1.3, spec.sc || 1.0);
        t.lineStyle(7.5 * s, isShad ? 0x0f172a : 0x090d16, 1.0);
        t.moveTo(-10, 0); t.lineTo(8, 0);
        if (!isShad) {
            t.lineStyle(4.2 * s, 0x5c4033, 1.0);
            t.moveTo(-10, 0); t.lineTo(8, 0);
            // Dangling broken chain link stub
            t.lineStyle(1.8, 0x64748b, 1.0);
            t.drawEllipse(12, 0, 3.6, 2.1);
        }
    }

    function _drawMaceChainLocal(t, spec, isShad) {
        const n = spec.links || 3;
        for (let i = 0; i < n; i++) {
            const x = (i - (n - 1) * 0.5) * 6.5;
            if (isShad) {
                t.lineStyle(2.0, 0x0f172a, 1.0);
            } else {
                t.lineStyle(2.0, i % 2 === 0 ? 0x94a3b8 : 0x64748b, 1.0);
            }
            if (i % 2 === 0) t.drawEllipse(x, 0, 3.8, 2.2);
            else t.drawEllipse(x, 0, 2.6, 1.5);
        }
    }

    function _drawMaceBallShardLocal(t, spec, isShad) {
        const hr = spec.hr || 13.5;
        const span = spec.span || (Math.PI * 0.65);
        const half = span * 0.5;
        const cx = -hr * 0.50;
        const steps = 5;
        const poly = [cx, 0];
        for (let i = 0; i <= steps; i++) {
            const a = -half + (span * i) / steps;
            poly.push(cx + Math.cos(a) * hr, Math.sin(a) * hr);
        }
        // Spikes assigned to this shard
        const spikes = spec.spikeAngles || [];
        for (let i = 0; i < spikes.length; i++) {
            const sa = spikes[i];
            const sdx = Math.cos(sa), sdy = Math.sin(sa);
            t.lineStyle(isShad ? 0 : 1.5, 0x090d16, 1.0);
            t.beginFill(isShad ? 0x0f172a : 0x475569, 1.0);
            t.drawPolygon([
                cx - sdy * 3.0, sdx * 3.0,
                cx + sdx * (hr + 6.5), sdy * (hr + 6.5),
                cx + sdy * 3.0, -sdx * 3.0
            ]);
            t.endFill();
        }
        t.lineStyle(isShad ? 0 : 1.5, 0x090d16, 1.0);
        t.beginFill(isShad ? 0x0f172a : 0x475569, 1.0);
        t.drawPolygon(poly);
        t.endFill();
        if (!isShad) {
            t.lineStyle(0);
            t.beginFill(0x94a3b8, 0.72);
            t.drawCircle(cx + hr * 0.52, -hr * 0.12, hr * 0.22);
            t.endFill();
            t.lineStyle(1.1, 0x1e293b, 0.85);
            t.moveTo(cx, 0);
            t.lineTo(cx + Math.cos(-half) * hr * 0.9, Math.sin(-half) * hr * 0.9);
            t.moveTo(cx, 0);
            t.lineTo(cx + Math.cos(half) * hr * 0.9, Math.sin(half) * hr * 0.9);
        }
    }

    function _drawTridentGroupLocal(t, spec, isShad) {
        const len = spec.len;
        const s = spec.s;
        const mask = spec.partsMask;
        const ox = spec.originT * len;
        const oy = spec.originN || 0;
        const px = (tr, no) => tr * len - ox;
        const py = (tr, no) => no - oy;
        const outlineDk = 0x0f172a;
        const goldDeep = 0xb45309;
        const goldMid = 0xd97706;
        const goldMain = 0xf59e0b;
        const goldBright = 0xfbbf24;
        const goldHone = 0xfef9c3;

        const shaftHW = 2.65 * s;
        const spread = 10.2 * s;
        const outerProngHW = 1.9 * s;
        const centerProngHW = 2.25 * s;
        const prongBaseT = 0.734;
        const snapT = spec.snapT || 0.40;

        // Bit 1: Lower shaft + barbed butt cap
        if (mask & 1) {
            const pomBarbW = 5.0 * s;
            const endT = (mask & 2) ? 0.692 : snapT;
            t.lineStyle(isShad ? 0 : 1.35, outlineDk, 1.0);
            t.beginFill(isShad ? 0x0f172a : goldMain, 1.0);
            t.drawPolygon([
                px(0, 0), py(0, 0),
                px(0.088, pomBarbW), py(0.088, pomBarbW),
                px(0.076, pomBarbW * 0.56), py(0.076, pomBarbW * 0.56),
                px(0.052, shaftHW * 0.92), py(0.052, shaftHW * 0.92),
                px(0.052, -shaftHW * 0.92), py(0.052, -shaftHW * 0.92),
                px(0.076, -pomBarbW * 0.56), py(0.076, -pomBarbW * 0.56),
                px(0.088, -pomBarbW), py(0.088, -pomBarbW)
            ]);
            t.endFill();

            t.lineStyle(isShad ? 0 : 1.38, outlineDk, 1.0);
            t.beginFill(isShad ? 0x0f172a : goldMid, 1.0);
            t.drawPolygon([
                px(0.056, shaftHW), py(0.056, shaftHW),
                px(endT, shaftHW * 1.04), py(endT, shaftHW * 1.04),
                px(endT, -shaftHW * 1.04), py(endT, -shaftHW * 1.04),
                px(0.056, -shaftHW), py(0.056, -shaftHW)
            ]);
            t.endFill();
            if (!isShad) {
                t.lineStyle(Math.max(1.5, shaftHW * 0.85), goldBright, 0.85);
                t.moveTo(px(0.066, shaftHW * 0.14), py(0.066, shaftHW * 0.14));
                t.lineTo(px(endT - 0.01, shaftHW * 0.14), py(endT - 0.01, shaftHW * 0.14));
                t.lineStyle(Math.max(1.0, shaftHW * 0.27), 0x1e293b, 0.95);
                const w0 = 0.118, w1 = Math.min(endT - 0.01, 0.312);
                if (w1 > w0 + 0.03) {
                    const segT = (w1 - w0) / 5;
                    for (let c = 0; c < 5; c++) {
                        const ta = w0 + segT * c, tb = ta + segT;
                        t.moveTo(px(ta, shaftHW * 0.72), py(ta, shaftHW * 0.72));
                        t.lineTo(px(tb, -shaftHW * 0.72), py(tb, -shaftHW * 0.72));
                        t.moveTo(px(ta, -shaftHW * 0.72), py(ta, -shaftHW * 0.72));
                        t.lineTo(px(tb, shaftHW * 0.72), py(tb, shaftHW * 0.72));
                    }
                }
            }
        }
        // Bit 2: Upper shaft stub + collar cross-guard
        if (mask & 2) {
            if (!(mask & 1)) {
                t.lineStyle(isShad ? 0 : 1.38, outlineDk, 1.0);
                t.beginFill(isShad ? 0x0f172a : goldMid, 1.0);
                t.drawPolygon([
                    px(snapT, shaftHW * 1.02), py(snapT, shaftHW * 1.02),
                    px(0.692, shaftHW * 1.06), py(0.692, shaftHW * 1.06),
                    px(0.692, -shaftHW * 1.06), py(0.692, -shaftHW * 1.06),
                    px(snapT, -shaftHW * 1.02), py(snapT, -shaftHW * 1.02)
                ]);
                t.endFill();
                if (!isShad) {
                    t.lineStyle(Math.max(1.5, shaftHW * 0.85), goldBright, 0.85);
                    t.moveTo(px(snapT + 0.01, shaftHW * 0.14), py(snapT + 0.01, shaftHW * 0.14));
                    t.lineTo(px(0.682, shaftHW * 0.14), py(0.682, shaftHW * 0.14));
                }
            }
            const collarHW = 6.8 * s, ch = 1.8 * s;
            t.lineStyle(isShad ? 0 : 1.35, outlineDk, 1.0);
            t.beginFill(isShad ? 0x0f172a : goldDeep, 1.0);
            t.drawPolygon([
                px(0.684, collarHW - ch), py(0.684, collarHW - ch),
                px(0.694, collarHW), py(0.694, collarHW),
                px(0.732, collarHW), py(0.732, collarHW),
                px(0.742, collarHW - ch), py(0.742, collarHW - ch),
                px(0.742, -(collarHW - ch)), py(0.742, -(collarHW - ch)),
                px(0.732, -collarHW), py(0.732, -collarHW),
                px(0.694, -collarHW), py(0.694, -collarHW),
                px(0.684, -(collarHW - ch)), py(0.684, -(collarHW - ch))
            ]);
            t.endFill();
        }
        const drawHead = (tipT, barbT, throatT, cn, barbHW, throatHW) => {
            t.lineStyle(isShad ? 0 : 1.3, outlineDk, 1.0);
            t.beginFill(isShad ? 0x0f172a : goldBright, 1.0);
            t.drawPolygon([
                px(tipT, cn), py(tipT, cn),
                px(barbT, cn + barbHW), py(barbT, cn + barbHW),
                px(barbT + 0.015, cn + barbHW * 0.58), py(barbT + 0.015, cn + barbHW * 0.58),
                px(throatT, cn + throatHW), py(throatT, cn + throatHW),
                px(throatT, cn - throatHW), py(throatT, cn - throatHW),
                px(barbT + 0.015, cn - barbHW * 0.58), py(barbT + 0.015, cn - barbHW * 0.58),
                px(barbT, cn - barbHW), py(barbT, cn - barbHW)
            ]);
            t.endFill();
            if (!isShad) {
                t.lineStyle(Math.max(0.9, 1.1 * s), goldHone, 0.85);
                t.moveTo(px(barbT, cn + barbHW), py(barbT, cn + barbHW));
                t.lineTo(px(tipT - 0.008, cn), py(tipT - 0.008, cn));
            }
        };
        const drawOuterProng = (side) => {
            const uSteps = 7, uEndT = 0.812, uStartN = centerProngHW * 0.52;
            const uSpanT = (uEndT - prongBaseT) * len, uSpanN = Math.max(1, spread - uStartN);
            const poly = [];
            for (let k = 0; k <= uSteps; k++) {
                const f = k / uSteps, ang = f * Math.PI * 0.5;
                const tC = prongBaseT + (uEndT - prongBaseT) * (1 - Math.cos(ang));
                const nMag = uStartN + uSpanN * Math.sin(ang);
                const dT = uSpanT * Math.sin(ang), dN = uSpanN * Math.cos(ang), tl = Math.hypot(dT, dN) || 1;
                const hw = outerProngHW * (1.10 - 0.14 * f);
                poly.push(px(tC, 0) - hw * (dN / tl), py(0, side * (nMag + hw * (dT / tl))));
            }
            poly.push(px(0.872, side * (spread + outerProngHW * 0.96)), py(0.872, side * (spread + outerProngHW * 0.96)));
            poly.push(px(0.872, side * (spread - outerProngHW * 0.96)), py(0.872, side * (spread - outerProngHW * 0.96)));
            for (let k = uSteps; k >= 0; k--) {
                const f = k / uSteps, ang = f * Math.PI * 0.5;
                const tC = prongBaseT + (uEndT - prongBaseT) * (1 - Math.cos(ang));
                const nMag = uStartN + uSpanN * Math.sin(ang);
                const dT = uSpanT * Math.sin(ang), dN = uSpanN * Math.cos(ang), tl = Math.hypot(dT, dN) || 1;
                const hw = outerProngHW * (1.10 - 0.14 * f);
                poly.push(px(tC, 0) + hw * (dN / tl), py(0, side * (nMag - hw * (dT / tl))));
            }
            t.lineStyle(isShad ? 0 : 1.25, outlineDk, 1.0);
            t.beginFill(isShad ? 0x0f172a : goldMid, 1.0);
            t.drawPolygon(poly);
            t.endFill();
            drawHead(0.962, 0.848, 0.869, side * spread, 4.1 * s, outerProngHW * 0.92);
        };
        if (mask & 4) drawOuterProng(-1);
        if (mask & 16) drawOuterProng(1);
        if (mask & 8) {
            t.lineStyle(isShad ? 0 : 1.25, outlineDk, 1.0);
            t.beginFill(isShad ? 0x0f172a : goldMid, 1.0);
            t.drawPolygon([
                px(prongBaseT, centerProngHW * 1.15), py(prongBaseT, centerProngHW * 1.15),
                px(0.896, centerProngHW * 0.90), py(0.896, centerProngHW * 0.90),
                px(0.896, -centerProngHW * 0.90), py(0.896, -centerProngHW * 0.90),
                px(prongBaseT, -centerProngHW * 1.15), py(prongBaseT, -centerProngHW * 1.15)
            ]);
            t.endFill();
            drawHead(1.00, 0.866, 0.892, 0, 5.2 * s, centerProngHW * 0.90);
        }
    }

    function _drawShieldSliceLocal(t, spec, isShad) {
        const halfLen = spec.halfLen;
        const thick = spec.thick;
        const bulge = spec.curveBulge;
        const u0 = spec.u0;
        const u1 = spec.u1;
        const uMid = spec.uMid;
        const ox = uMid * halfLen;
        const oy = (1 - uMid * uMid) * bulge * 0.45;
        const steps = 4;
        const poly = [];
        for (let i = 0; i <= steps; i++) {
            const u = u0 + ((u1 - u0) * i) / steps;
            const bow = (1 - u * u) * bulge;
            poly.push(u * halfLen - ox, (thick * 0.45 + bow) - oy);
        }
        if (spec.seamR) {
            poly.push((u1 + spec.seamR[0] * 0.45) * halfLen - ox, -oy);
            poly.push((u1 + spec.seamR[1] * 0.45) * halfLen - ox, (-thick * 0.25) - oy);
        }
        for (let i = steps; i >= 0; i--) {
            const u = u0 + ((u1 - u0) * i) / steps;
            const bow = (1 - u * u) * (bulge * 0.55);
            poly.push(u * halfLen * 0.90 - ox, (-thick * 0.55 + bow) - oy);
        }
        if (spec.seamL) {
            poly.push((u0 + spec.seamL[1] * 0.45) * halfLen - ox, (-thick * 0.25) - oy);
            poly.push((u0 + spec.seamL[0] * 0.45) * halfLen - ox, -oy);
        }
        if (spec.hasHandle) {
            const hl = spec.handleStub || 8;
            const sw = Math.max(3.4, thick * 0.34);
            t.lineStyle(sw + 2.4, 0x0f172a, 1.0);
            t.moveTo(-ox, -oy - hl); t.lineTo(-ox, -oy);
            if (!isShad) {
                t.lineStyle(sw, 0x5c371c, 1.0);
                t.moveTo(-ox, -oy - hl); t.lineTo(-ox, -oy);
            }
        }
        t.lineStyle(isShad ? 0 : 2.1, 0x0f172a, 1.0);
        t.beginFill(isShad ? 0x0f172a : 0x7c4a24, 1.0);
        t.drawPolygon(poly);
        t.endFill();
        if (!isShad) {
            // Steel outer curved bevel arc
            t.lineStyle(2.8, 0x64748b, 0.95);
            for (let i = 0; i <= steps; i++) {
                const u = u0 + ((u1 - u0) * i) / steps;
                const bow = (1 - u * u) * bulge;
                const px = u * halfLen * 0.96 - ox;
                const py = (thick * 0.36 + bow * 0.92) - oy;
                if (i === 0) t.moveTo(px, py);
                else t.lineTo(px, py);
            }
            if (spec.hasBoss) {
                const bx = -ox;
                const by = (thick * 0.25 + bulge * 0.55) - oy;
                t.lineStyle(1.4, 0x0f172a, 0.95);
                t.beginFill(0xcbd5e1, 1.0);
                t.drawCircle(bx, by, Math.max(3.6, thick * 0.45));
                t.endFill();
            }
        }
    }

    function _drawHelmetGroupLocal(t, spec, isShad) {
        const r = spec.r || 15;
        const mask = spec.partsMask || 1;
        const ox = (spec.originF || 0) * r;
        const oy = (spec.originL || 0) * r;
        const px = (f) => f * r - ox;
        const py = (l) => l * r - oy;
        const plateCol = isShad ? 0x0f172a : 0x94a3b8;
        const shadeCol = 0x475569;
        const rimCol = 0x0f172a;
        const highCol = 0xcbd5e1;

        // Bit 1: Rear curved crown & flared rim band
        if (mask & 1) {
            t.lineStyle(isShad ? 0 : 1.5, rimCol, 1.0);
            t.beginFill(plateCol, 1.0);
            t.drawPolygon([
                px(-0.44), py(-1.06),
                px(-0.08), py(-1.02),
                px(-0.02), py(-0.45),
                px(-0.08), py(0.0),
                px(-0.02), py(0.45),
                px(-0.08), py(1.02),
                px(-0.44), py(1.06),
                px(-0.39), py(0.0)
            ]);
            t.endFill();
            if (!isShad) {
                t.lineStyle(1.15, highCol, 0.72);
                t.moveTo(px(-0.28), py(-0.78));
                t.lineTo(px(-0.28), py(0.78));
                t.lineStyle(0);
                t.beginFill(0xe2e8f0, 0.90);
                t.drawCircle(px(-0.26), py(-0.82), Math.max(1.1, r * 0.08));
                t.drawCircle(px(-0.26), py(0.82), Math.max(1.1, r * 0.08));
                t.endFill();
            }
        }
        // Bit 2 / 4: Curved cheek plate & brow arch flanking visor cutout
        const drawCheek = (side) => {
            t.lineStyle(isShad ? 0 : 1.5, rimCol, 1.0);
            t.beginFill(plateCol, 1.0);
            t.drawPolygon([
                px(-0.08), py(side * 1.02),
                px(0.48), py(side * 1.05),
                px(0.76), py(side * 0.78),
                px(0.86), py(side * 0.24),
                px(0.62), py(side * 0.22),
                px(0.56), py(side * 0.68),
                px(0.28), py(side * 0.74),
                px(0.10), py(side * 0.56),
                px(-0.02), py(side * 0.68)
            ]);
            t.endFill();
            if (!isShad) {
                t.lineStyle(1.05, shadeCol, 0.78);
                t.moveTo(px(0.12), py(side * 0.90));
                t.lineTo(px(0.62), py(side * 0.64));
                t.lineStyle(1.0, highCol, 0.70);
                t.moveTo(px(0.42), py(side * 0.96));
                t.lineTo(px(0.72), py(side * 0.74));
            }
        };
        if (mask & 2) drawCheek(-1);
        if (mask & 4) drawCheek(1);

        // Bit 8: Pointed armored snout / horn-cap spike
        if (mask & 8) {
            t.lineStyle(isShad ? 0 : 1.5, rimCol, 1.0);
            t.beginFill(isShad ? 0x0f172a : 0x94a3b8, 1.0);
            t.drawPolygon([
                px(1.22), py(0.0),
                px(0.86), py(0.24),
                px(0.76), py(0.08),
                px(0.82), py(-0.08),
                px(0.86), py(-0.24)
            ]);
            t.endFill();
            if (!isShad) {
                t.lineStyle(1.05, highCol, 0.85);
                t.moveTo(px(1.18), py(0.0));
                t.lineTo(px(0.84), py(0.0));
                t.lineStyle(0.95, shadeCol, 0.78);
                t.moveTo(px(1.16), py(0.02));
                t.lineTo(px(0.86), py(-0.20));
            }
        }
    }

    function _drawFlipperArmorPieceLocal(t, spec, isShad) {
        const effLen = spec.effLen || 28;
        const fw0 = spec.fw0 || 5;
        const fw1 = spec.fw1 || 3;
        const t0 = spec.tStart;
        const t1 = spec.tEnd;
        const ox = (spec.tMid - 0.5) * effLen;
        const wAt = (tr) => {
            const f = Math.max(0, Math.min(1, (tr - 0.14) / 0.72));
            return fw0 + (fw1 - fw0) * f;
        };
        const x0 = (t0 - 0.5) * effLen - ox;
        const x1 = (t1 - 0.5) * effLen - ox;
        const h0 = wAt(t0);
        const h1 = wAt(t1);
        const poly = [x0, h0, x1, h1];
        if (spec.zigR) {
            poly.push(x1 + spec.zigR[0], h1 * 0.30, x1 + spec.zigR[1], -h1 * 0.30);
        }
        poly.push(x1, -h1, x0, -h0);
        if (spec.zigL) {
            poly.push(x0 + spec.zigL[1], -h0 * 0.30, x0 + spec.zigL[0], h0 * 0.30);
        }
        t.lineStyle(isShad ? 0 : 1.4, 0x0f172a, 1.0);
        t.beginFill(isShad ? 0x0f172a : 0x64748b, 1.0);
        t.drawPolygon(poly);
        t.endFill();
        if (!isShad) {
            t.lineStyle(1.0, 0xcbd5e1, 0.70);
            t.moveTo(x0 + 1.0, 0);
            t.lineTo(x1 - 1.0, 0);
        }
    }

    function _drawArmorPlateLocal(t, spec, isShad) {
        const hw = (spec.w || 18) * 0.5;
        const hh = (spec.h || 10) * 0.5;
        const poly = [
            -hw, hh * 0.85,
            hw * 0.92, hh * 1.05,
            hw, -hh * 0.80,
            -hw * 0.88, -hh
        ];
        t.lineStyle(isShad ? 0 : 1.7, 0x0f172a, 1.0);
        t.beginFill(isShad ? 0x0f172a : (spec.light ? 0x94a3b8 : 0x64748b), 1.0);
        t.drawPolygon(poly);
        t.endFill();
        if (!isShad) {
            t.lineStyle(1.15, 0xcbd5e1, 0.72);
            t.moveTo(-hw * 0.65, 0);
            t.lineTo(hw * 0.65, 0);
            t.lineStyle(0);
            t.beginFill(0xe2e8f0, 0.90);
            t.drawCircle(-hw * 0.55, -hh * 0.45, 1.25);
            t.drawCircle(hw * 0.55, hh * 0.45, 1.25);
            t.endFill();
        }
    }

    function _drawRubyWandHandleLocal(t, spec, isShad) {
        const len = spec.len || 48;
        const ox = (spec.originT || 0.36) * len;
        const px = (tr) => tr * len - ox;
        t.lineStyle(isShad ? 0 : 1.5, 0x0f172a, 1.0);
        t.beginFill(isShad ? 0x0f172a : 0xa86b43, 1.0);
        t.drawPolygon([
            px(0.00), 2.8, px(0.25), 3.8, px(0.50), 4.7, px(0.68), 5.1,
            px(0.68), -5.1, px(0.50), -4.7, px(0.25), -3.8, px(0.00), -2.8
        ]);
        t.endFill();
        // Gold collar ring & splayed prongs
        t.lineStyle(isShad ? 0 : 1.2, 0x0f172a, 1.0);
        t.beginFill(isShad ? 0x0f172a : 0xf59e0b, 1.0);
        t.drawPolygon([px(0.65), 6.2, px(0.73), 6.6, px(0.73), -6.6, px(0.65), -6.2]);
        t.endFill();
        if (!isShad) {
            t.lineStyle(2.1, 0xfde047, 0.95);
            t.moveTo(px(0.72), 5.2); t.lineTo(px(0.84), 8.2);
            t.moveTo(px(0.72), -5.2); t.lineTo(px(0.84), -8.2);
        }
    }

    function _drawRubyGemShardLocal(t, spec, isShad) {
        const s = spec.size || 6.5;
        t.lineStyle(isShad ? 0 : 1.2, 0x7f1d1d, 1.0);
        t.beginFill(isShad ? 0x0f172a : 0xef4444, 1.0);
        t.drawPolygon([s, 0, 1, s * 0.65, -s * 0.85, s * 0.3, -s * 0.6, -s * 0.55, 1.5, -s * 0.5]);
        t.endFill();
        if (!isShad) {
            t.lineStyle(0);
            t.beginFill(0xfecaca, 0.88);
            t.drawCircle(s * 0.25, -s * 0.12, Math.max(1.0, s * 0.22));
            t.endFill();
        }
    }

    function drawEquipmentDebrisPixi(g, sg, piece) {
        const spec = piece && piece.debrisSpec;
        if (!spec || !g) return false;
        const drawTarget = (t, isShad) => {
            t.clear();
            switch (spec.kind) {
                case 'sword_hilt': _drawSwordHiltLocal(t, spec, isShad); break;
                case 'sword_blade': _drawSwordBladeLocal(t, spec, isShad); break;
                case 'axe_blade': _drawLabrysBladeLocal(t, 0, -spec.side * spec.bw * 0.56, spec.bh, spec.bw, spec.side, isShad); break;
                case 'axe_handle': _drawAxeHandleLocal(t, spec, isShad); break;
                case 'mace_handle': _drawMaceHandleLocal(t, spec, isShad); break;
                case 'mace_chain': _drawMaceChainLocal(t, spec, isShad); break;
                case 'mace_ball_shard': _drawMaceBallShardLocal(t, spec, isShad); break;
                case 'trident_group': _drawTridentGroupLocal(t, spec, isShad); break;
                case 'shield_slice': _drawShieldSliceLocal(t, spec, isShad); break;
                case 'helmet_group': _drawHelmetGroupLocal(t, spec, isShad); break;
                case 'flipper_armor_piece': _drawFlipperArmorPieceLocal(t, spec, isShad); break;
                case 'armor_plate': _drawArmorPlateLocal(t, spec, isShad); break;
                case 'ruby_wand_handle': _drawRubyWandHandleLocal(t, spec, isShad); break;
                case 'ruby_gem_shard': _drawRubyGemShardLocal(t, spec, isShad); break;
                default: _drawArmorPlateLocal(t, spec, isShad); break;
            }
        };
        drawTarget(g, false);
        if (sg) drawTarget(sg, true);
        return true;
    }

    if (root) {
        root.spawnWeaponBreakDebris = spawnWeaponBreakDebris;
        root.spawnShieldBreakDebris = spawnShieldBreakDebris;
        root.spawnArmorClumpBreakDebris = spawnArmorClumpBreakDebris;
        root.spawnWornArmorBreakDebris = spawnWornArmorBreakDebris;
        root.spawnRubyWandBreakDebris = spawnRubyWandBreakDebris;
        root.spawnRubyWandGemDebris = spawnRubyWandGemDebris;
        root.spawnRubyWandHandleDebris = spawnRubyWandHandleDebris;
        root.drawEquipmentDebrisPixi = drawEquipmentDebrisPixi;
    }
    if (typeof module === 'object' && module.exports) {
        module.exports = {
            spawnWeaponBreakDebris,
            spawnShieldBreakDebris,
            spawnArmorClumpBreakDebris,
            spawnWornArmorBreakDebris,
            spawnRubyWandBreakDebris,
            spawnRubyWandGemDebris,
            spawnRubyWandHandleDebris,
            drawEquipmentDebrisPixi
        };
    }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this)));
