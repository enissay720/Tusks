/**
 * js/fauna/fauna_combat.js
 * Fauna collision, tusk severing, respawn queues, and tumbling dead-fish corpses.
 * Extracted from js/xpOrbs.js for domain separation.
 */

/**
 * Helper: Tests line segment (p0->p1) against line segment (p2->p3).
 */
function lineSegmentsIntersect(p0x, p0y, p1x, p1y, p2x, p2y, p3x, p3y) {
    var s10_x = p1x - p0x;
    var s10_y = p1y - p0y;
    var s32_x = p3x - p2x;
    var s32_y = p3y - p2y;
    var denom = s10_x * s32_y - s32_x * s10_y;
    if (Math.abs(denom) < 0.0001) return false;
    var denomPositive = denom > 0;
    var s02_x = p0x - p2x;
    var s02_y = p0y - p2y;
    var s_numer = s10_x * s02_y - s10_y * s02_x;
    if ((s_numer < 0) === denomPositive) return false;
    var t_numer = s32_x * s02_y - s32_y * s02_x;
    if ((t_numer < 0) === denomPositive) return false;
    if (((s_numer > denom) === denomPositive) || ((t_numer > denom) === denomPositive)) return false;
    return true;
}

/**
 * Checks whale tusks vs schooling fish to allow tusks to kill fish.
 * Checks tusk against all spine nodes, segment intersections, and center distance.
 * When sliced, the fish is cut in half into ragdoll body segments just like whales,
 * which break down into 3 XP orbs total.
 */
function checkWhaleFishCollisions() {
    if (typeof faunaEnabled !== 'undefined' && !faunaEnabled) return;
    if (typeof faunaFishEnabled !== 'undefined' && !faunaFishEnabled) return;
    if (typeof envFish === 'undefined' || !envFish || envFish.length === 0) return;
    var whales = (typeof entities !== 'undefined') ? entities : [];
    var useHash = (typeof _fishSpatialHash !== 'undefined' && envFish.length > 16);
    if (useHash) {
        _fishSpatialHash.clear();
        for (var fi = 0; fi < envFish.length; fi++) {
            var fn = envFish[fi];
            if (fn && !fn.isDead) _fishSpatialHash.insert(fn, fn.x, fn.y);
        }
    }

    for (var w = 0; w < whales.length; w++) {
        var whale = whales[w];
        if (!whale || whale.isDead || whale.isMothership) continue;

        var tusk = (typeof whale.getTuskLine === 'function') ? whale.getTuskLine() : null;
        if (!tusk || tusk.isDummy) continue;

        // 2-Clock-Cycle AABB bounding box guard around tusk line
        var tMinX = Math.min(tusk.rootX, tusk.tipX) - 24;
        var tMaxX = Math.max(tusk.rootX, tusk.tipX) + 24;
        var tMinY = Math.min(tusk.rootY, tusk.tipY) - 24;
        var tMaxY = Math.max(tusk.rootY, tusk.tipY) + 24;

        var candFish = useHash
            ? _fishSpatialHash.queryBoxScratch(tMinX - 32, tMinY - 32, tMaxX + 32, tMaxY + 32, _faunaQueryScratch)
            : envFish;

        // Iterate backwards so splicing within sliceFishWithTusk is completely safe
        for (var f = candFish.length - 1; f >= 0; f--) {
            var fish = candFish[f];
            if (!fish || fish.isDead) continue;
            // Instant spatial rejection for fish outside tusk bounding box
            if (fish.x < tMinX - 32 || fish.x > tMaxX + 32 || fish.y < tMinY - 32 || fish.y > tMaxY + 32) continue;

            var hit = false;
            var hitPad = 16;
            var cutIndex = 2; // Default mid-spine cut

            if (fish.spine && fish.spine.length > 0) {
                // 1. Check distance from tusk line to each spine node
                for (var s = 0; s < fish.spine.length; s++) {
                    var sn = fish.spine[s];
                    var dNode = distToSegment(sn.x, sn.y, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY);
                    if (dNode < (sn.radius || 6) + hitPad) {
                        hit = true;
                        cutIndex = Math.max(1, Math.min(fish.spine.length - 1, s));
                        break;
                    }
                }

                // 2. Check segment-to-segment intersection between tusk and spine links
                if (!hit) {
                    for (var s = 0; s < fish.spine.length - 1; s++) {
                        var p1 = fish.spine[s];
                        var p2 = fish.spine[s + 1];
                        if (lineSegmentsIntersect(tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY, p1.x, p1.y, p2.x, p2.y)) {
                            hit = true;
                            cutIndex = s + 1;
                            break;
                        }
                    }
                }
            } else {
                // Single-point fallback
                var dFish = distToSegment(fish.x, fish.y, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY);
                if (dFish < (fish.radius || 9) + hitPad) {
                    hit = true;
                }
            }

            if (hit) {
                var attackerSpeed = Math.hypot(whale.vx || 0, whale.vy || 0);
                var minSliceSpeed = (typeof sliceSpeedThresholdSetting !== 'undefined' ? sliceSpeedThresholdSetting : 220) * (typeof globalBaseSpeed !== 'undefined' ? globalBaseSpeed : 1.0);
                var hasSlashingForce = Boolean(whale.isDashing || whale.isRmbDashing || attackerSpeed > minSliceSpeed);

                if (hasSlashingForce) {
                    sliceFishWithTusk(fish, whale, cutIndex);
                } else {
                    // Physical collision between fish and tusk without slashing force:
                    var pushAngle = whale.angle;
                    var pushDist = 14;
                    var pushDirX = Math.cos(pushAngle);
                    var pushDirY = Math.sin(pushAngle);
                    if (fish.spine) {
                        for (var snIdx = 0; snIdx < fish.spine.length; snIdx++) {
                            fish.spine[snIdx].x += pushDirX * pushDist;
                            fish.spine[snIdx].y += pushDirY * pushDist;
                        }
                    }
                    fish.x += pushDirX * pushDist;
                    fish.y += pushDirY * pushDist;
                    fish.vx = (fish.vx || 0) + pushDirX * 130;
                    fish.vy = (fish.vy || 0) + pushDirY * 130;
                    fish.frightIntensity = 1.0;
                }
            }
        }
    }
}

/**
 * Checks whale tusks vs benthic crabs.
 * When sliced with a tusk, a crab's head and legs separate (with some legs remaining intact),
 * breaking down into 4 XP orbs total with full ragdoll physics.
 */
function checkWhaleCrabCollisions() {
    if (typeof faunaEnabled !== 'undefined' && !faunaEnabled) return;
    if (typeof faunaCrabsEnabled !== 'undefined' && !faunaCrabsEnabled) return;
    if (typeof envCrabs === 'undefined' || !envCrabs || envCrabs.length === 0) return;
    var whales = (typeof entities !== 'undefined') ? entities : [];
    var useHash = (typeof _crabSpatialHash !== 'undefined' && envCrabs.length > 16);
    if (useHash) {
        _crabSpatialHash.clear();
        for (var ci = 0; ci < envCrabs.length; ci++) {
            var cb = envCrabs[ci];
            if (cb && !cb.isDead) _crabSpatialHash.insert(cb, cb.x, cb.y);
        }
    }

    for (var w = 0; w < whales.length; w++) {
        var whale = whales[w];
        if (!whale || whale.isDead || whale.isMothership) continue;

        var tusk = (typeof whale.getTuskLine === 'function') ? whale.getTuskLine() : null;
        if (!tusk || tusk.isDummy) continue;

        // 2-Clock-Cycle AABB bounding box guard around tusk line
        var tMinX = Math.min(tusk.rootX, tusk.tipX) - 24;
        var tMaxX = Math.max(tusk.rootX, tusk.tipX) + 24;
        var tMinY = Math.min(tusk.rootY, tusk.tipY) - 24;
        var tMaxY = Math.max(tusk.rootY, tusk.tipY) + 24;

        var candCrabs = useHash
            ? _crabSpatialHash.queryBoxScratch(tMinX - 24, tMinY - 24, tMaxX + 24, tMaxY + 24, _faunaQueryScratch)
            : envCrabs;

        for (var c = candCrabs.length - 1; c >= 0; c--) {
            var crab = candCrabs[c];
            if (!crab || crab.isDead) continue;
            // Instant spatial rejection for crabs outside tusk bounding box
            if (crab.x < tMinX - 24 || crab.x > tMaxX + 24 || crab.y < tMinY - 24 || crab.y > tMaxY + 24) continue;

            var dCrab = distToSegment(crab.x, crab.y, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY);
            if (dCrab < (crab.radius || 12) + 16) {
                var attackerSpeed = Math.hypot(whale.vx || 0, whale.vy || 0);
                var minSliceSpeed = (typeof sliceSpeedThresholdSetting !== 'undefined' ? sliceSpeedThresholdSetting : 220) * (typeof globalBaseSpeed !== 'undefined' ? globalBaseSpeed : 1.0);
                var hasSlashingForce = Boolean(whale.isDashing || whale.isRmbDashing || attackerSpeed > minSliceSpeed);

                if (hasSlashingForce) {
                    sliceCrabWithTusk(crab, whale);
                } else {
                    // Physical collision between crab and tusk without slashing force:
                    var pushAngle = whale.angle;
                    var pushDist = 14;
                    var pushDirX = Math.cos(pushAngle);
                    var pushDirY = Math.sin(pushAngle);
                    crab.x += pushDirX * pushDist;
                    crab.y += pushDirY * pushDist;
                    crab.vx = (crab.vx || 0) + pushDirX * 110;
                    crab.vy = (crab.vy || 0) + pushDirY * 110;
                    crab.panicTimer = 1.5;
                }
            }
        }
    }
}

/**
 * Whale body collision against live fish and crabs, pushing them out of whale bodies.
 */
function checkWhaleFaunaPushCollisions(optSkipHashRebuild) {
    if (typeof faunaEnabled !== 'undefined' && !faunaEnabled) return;
    if (typeof entities === 'undefined' || !entities || entities.length === 0) return;

    // 1. Whale push fish
    if ((typeof faunaFishEnabled === 'undefined' || faunaFishEnabled) && typeof envFish !== 'undefined' && envFish && envFish.length > 0) {
        var useFishHash = (typeof _fishSpatialHash !== 'undefined' && envFish.length > 16);
        if (useFishHash && !optSkipHashRebuild) {
            _fishSpatialHash.clear();
            for (var fi = 0; fi < envFish.length; fi++) {
                var fn = envFish[fi];
                if (fn && !fn.isDead) _fishSpatialHash.insert(fn, fn.x, fn.y);
            }
        }
        for (var w = 0; w < entities.length; w++) {
            var whale = entities[w];
            if (!whale || whale.isDead) continue;
            var wNodes = whale.nodes || [whale];
            var hasBb = (whale._bbMinX !== undefined);
            var wMinX = hasBb ? (whale._bbMinX - 36) : 0;
            var wMaxX = hasBb ? (whale._bbMaxX + 36) : 0;
            var wMinY = hasBb ? (whale._bbMinY - 36) : 0;
            var wMaxY = hasBb ? (whale._bbMaxY + 36) : 0;
            var whaleReach = (wNodes.length * 15) + (whale.baseWidth || 28) + 24;
            var candFish = useFishHash
                ? _fishSpatialHash.queryBoxScratch(
                    hasBb ? wMinX : (whale.x - whaleReach),
                    hasBb ? wMinY : (whale.y - whaleReach),
                    hasBb ? wMaxX : (whale.x + whaleReach),
                    hasBb ? wMaxY : (whale.y + whaleReach),
                    _faunaQueryScratch
                )
                : envFish;

            for (var f = 0; f < candFish.length; f++) {
                var fish = candFish[f];
                if (!fish || fish.isDead || fish._grabbedBySquid === whale) continue;
                // High-performance AABB guard: rejects 99.8% of distant fish pairs
                if (hasBb) {
                    if (fish.x < wMinX || fish.x > wMaxX || fish.y < wMinY || fish.y > wMaxY) continue;
                } else if (Math.abs(fish.x - whale.x) > whaleReach || Math.abs(fish.y - whale.y) > whaleReach) {
                    continue;
                }

                var spineNodes = (fish.spine && fish.spine.length > 0) ? fish.spine : [fish];
                var pushed = false;

                for (var snIdx = 0; snIdx < spineNodes.length; snIdx++) {
                    var sn = spineNodes[snIdx];
                    var snR = sn.radius || 7;
                    for (var n = 0; n < wNodes.length; n++) {
                        var wn = wNodes[n];
                        var minDist = snR + (wn.radius || 14);
                        var dx = sn.x - wn.x;
                        if (dx > minDist || dx < -minDist) continue;
                        var dy = sn.y - wn.y;
                        if (dy > minDist || dy < -minDist) continue;
                        var dSq = dx * dx + dy * dy;
                        if (dSq < minDist * minDist && dSq > 0.000001) {
                            var d = Math.sqrt(dSq);
                            var overlap = minDist - d;
                            var nx = dx / d;
                            var ny = dy / d;
                            for (var k = 0; k < spineNodes.length; k++) {
                                spineNodes[k].x += nx * overlap;
                                spineNodes[k].y += ny * overlap;
                            }
                            fish.x += nx * overlap;
                            fish.y += ny * overlap;
                            fish.vx = (fish.vx || 0) + nx * 90;
                            fish.vy = (fish.vy || 0) + ny * 90;
                            fish.frightIntensity = 1.0;
                            pushed = true;
                            break;
                        }
                    }
                    if (pushed) break;
                }
            }
        }
    }

    // 2. Whale push crabs
    if ((typeof faunaCrabsEnabled === 'undefined' || faunaCrabsEnabled) && typeof envCrabs !== 'undefined' && envCrabs && envCrabs.length > 0) {
        var useCrabHash = (typeof _crabSpatialHash !== 'undefined' && envCrabs.length > 16);
        if (useCrabHash && !optSkipHashRebuild) {
            _crabSpatialHash.clear();
            for (var ci = 0; ci < envCrabs.length; ci++) {
                var cb = envCrabs[ci];
                if (cb && !cb.isDead) _crabSpatialHash.insert(cb, cb.x, cb.y);
            }
        }
        for (var w = 0; w < entities.length; w++) {
            var whale = entities[w];
            if (!whale || whale.isDead) continue;
            var wNodes = whale.nodes || [whale];
            var hasBb = (whale._bbMinX !== undefined);
            var wMinX = hasBb ? (whale._bbMinX - 24) : 0;
            var wMaxX = hasBb ? (whale._bbMaxX + 24) : 0;
            var wMinY = hasBb ? (whale._bbMinY - 24) : 0;
            var wMaxY = hasBb ? (whale._bbMaxY + 24) : 0;
            var whaleReach = (wNodes.length * 15) + (whale.baseWidth || 28) + 24;
            var candCrabs = useCrabHash
                ? _crabSpatialHash.queryBoxScratch(
                    hasBb ? wMinX : (whale.x - whaleReach),
                    hasBb ? wMinY : (whale.y - whaleReach),
                    hasBb ? wMaxX : (whale.x + whaleReach),
                    hasBb ? wMaxY : (whale.y + whaleReach),
                    _faunaQueryScratch
                )
                : envCrabs;

            for (var c = 0; c < candCrabs.length; c++) {
                var crab = candCrabs[c];
                if (!crab || crab.isDead || crab._grabbedBySquid === whale) continue;
                // High-performance AABB guard: rejects 99.8% of distant crab pairs
                if (hasBb) {
                    if (crab.x < wMinX || crab.x > wMaxX || crab.y < wMinY || crab.y > wMaxY) continue;
                } else if (Math.abs(crab.x - whale.x) > whaleReach || Math.abs(crab.y - whale.y) > whaleReach) {
                    continue;
                }

                var crabR = crab.radius || 12;
                for (var n = 0; n < wNodes.length; n++) {
                    var wn = wNodes[n];
                    var minDist = crabR + (wn.radius || 14);
                    var dx = crab.x - wn.x;
                    if (dx > minDist || dx < -minDist) continue;
                    var dy = crab.y - wn.y;
                    if (dy > minDist || dy < -minDist) continue;
                    var dSq = dx * dx + dy * dy;
                    if (dSq < minDist * minDist && dSq > 0.000001) {
                        var d = Math.sqrt(dSq);
                        var overlap = minDist - d;
                        var nx = dx / d;
                        var ny = dy / d;
                        crab.x += nx * overlap;
                        crab.y += ny * overlap;
                        crab.vx += nx * 80;
                        crab.vy += ny * 80;
                        crab.panicTimer = 1.5;
                        break;
                    }
                }
            }
        }
    }
}

/**
 * Queues a fish respawn timer so schools naturally replenish over time.
 */
function queueFishRespawn(deadFish) {
    var schoolId = (deadFish && deadFish.schoolId !== undefined) ? deadFish.schoolId : 0;
    var pal = deadFish ? deadFish.palette : null;
    fishRespawnQueue.push({
        timer: 10.0 + Math.random() * 8.0,
        schoolId: schoolId,
        palette: pal
    });
}

/**
 * Queues a crab respawn timer so benthic fauna replenishes over time.
 */
function queueCrabRespawn(deadCrab) {
    crabRespawnQueue.push({
        timer: 12.0 + Math.random() * 8.0,
        color: deadCrab ? deadCrab.color : null,
        size: deadCrab ? deadCrab.size : 13
    });
}

/**
 * Respawns a single crab in the arena.
 */
function spawnSingleCrab(color, size) {
    if (typeof faunaEnabled !== 'undefined' && !faunaEnabled) return;
    if (typeof faunaCrabsEnabled !== 'undefined' && !faunaCrabsEnabled) return;
    if (typeof envCrabs === 'undefined' || !Array.isArray(envCrabs)) return;
    var arenaSize = (typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400;
    var margin = 180;
    var cx = margin + Math.random() * (arenaSize - margin * 2);
    var cy = margin + Math.random() * (arenaSize - margin * 2);
    var facing = Math.random() * Math.PI * 2;
    var sz = size || (11 + Math.random() * 6);
    var col = color || '#c2410c';

    envCrabs.push({
        x: cx,
        y: cy,
        vx: 0,
        vy: 0,
        facingAngle: facing,
        targetFacing: facing,
        crawlDir: Math.random() < 0.5 ? 1 : -1,
        color: col,
        size: sz,
        radius: 12,
        walkTimer: 1 + Math.random() * 3,
        isWalking: Math.random() < 0.5,
        pincerCycle: Math.random() * Math.PI * 2,
        legPhase: Math.random() * Math.PI * 2,
        panicTimer: 0
    });
}

/**
 * Updates pending crab respawns.
 */
function updateCrabRespawns(dt) {
    if (typeof faunaEnabled !== 'undefined' && !faunaEnabled) {
        if (crabRespawnQueue) crabRespawnQueue.length = 0;
        return;
    }
    if (!crabRespawnQueue || crabRespawnQueue.length === 0) return;
    if (typeof envCrabs === 'undefined' || !Array.isArray(envCrabs)) return;

    var writeIdx = 0;
    for (var i = 0; i < crabRespawnQueue.length; i++) {
        var item = crabRespawnQueue[i];
        item.timer -= dt;
        if (item.timer <= 0) {
            spawnSingleCrab(item.color, item.size);
        } else {
            crabRespawnQueue[writeIdx++] = item;
        }
    }
    crabRespawnQueue.length = writeIdx;
}

/**
 * Respawns a fish in the specified school, connecting local school cohesion.
 */
function spawnSingleSchoolFish(schoolId, palette) {
    if (typeof faunaEnabled !== 'undefined' && !faunaEnabled) return;
    if (typeof faunaFishEnabled !== 'undefined' && !faunaFishEnabled) return;
    if (typeof envFish === 'undefined' || !Array.isArray(envFish)) return;
    var arenaSize = (typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400;
    var margin = 180;
    var fx, fy;

    // Find any existing fish in the same school to spawn near them
    var schoolMate = null;
    for (var i = 0; i < envFish.length; i++) {
        if (envFish[i].schoolId === schoolId) {
            schoolMate = envFish[i];
            break;
        }
    }

    if (schoolMate) {
        fx = schoolMate.x + (Math.random() - 0.5) * 160;
        fy = schoolMate.y + (Math.random() - 0.5) * 160;
    } else {
        fx = margin + Math.random() * (arenaSize - margin * 2);
        fy = margin + Math.random() * (arenaSize - margin * 2);
    }

    var initAngle = Math.random() * Math.PI * 2;
    var spineCount = 5;
    var segSpacing = 7 + Math.random() * 3;
    var spine = [];

    for (var sp = 0; sp < spineCount; sp++) {
        spine.push({
            x: fx - Math.cos(initAngle) * (sp * segSpacing),
            y: fy - Math.sin(initAngle) * (sp * segSpacing),
            angle: initAngle,
            radius: (spineCount - sp * 0.6) * 1.8
        });
    }

    var pal = palette || { name: 'Azure Minnow', head: '#38bdf8', body: '#0284c7', belly: '#e0f2fe', fin: '#0369a1' };

    var newFish = {
        x: fx,
        y: fy,
        vx: Math.cos(initAngle) * 50,
        vy: Math.sin(initAngle) * 50,
        angle: initAngle,
        targetAngle: initAngle,
        baseCruiseSpeed: 45 + Math.random() * 25,
        currSpeed: 45,
        schoolId: schoolId,
        palette: pal,
        segSpacing: segSpacing,
        spine: spine,
        radius: 9,
        depth: 0.55 + Math.random() * 0.95,
        tailPhase: Math.random() * Math.PI * 2,
        frightIntensity: 0,
        wiggleRate: 6.0,
        evadeState: 'CALM',
        evadeTimer: 0,
        noticeCooldown: 0,
        stallCooldown: 0,
        escapeSpeedMult: 1.0
    };

    // Reconnect schoolMembers
    var schoolMembers = [];
    for (var j = 0; j < envFish.length; j++) {
        if (envFish[j].schoolId === schoolId) {
            schoolMembers.push(envFish[j]);
        }
    }
    schoolMembers.push(newFish);
    for (var k = 0; k < schoolMembers.length; k++) {
        schoolMembers[k].schoolMembers = schoolMembers;
    }

    envFish.push(newFish);
}

/**
 * Updates pending fish respawns.
 */
function updateFishRespawns(dt) {
    if (typeof faunaEnabled !== 'undefined' && !faunaEnabled) {
        if (fishRespawnQueue) fishRespawnQueue.length = 0;
        return;
    }
    if (!fishRespawnQueue || fishRespawnQueue.length === 0) return;
    if (typeof envFish === 'undefined' || !Array.isArray(envFish)) return;

    var writeIdx = 0;
    for (var i = 0; i < fishRespawnQueue.length; i++) {
        var item = fishRespawnQueue[i];
        item.timer -= dt;
        if (item.timer <= 0) {
            spawnSingleSchoolFish(item.schoolId, item.palette);
        } else {
            fishRespawnQueue[writeIdx++] = item;
        }
    }
    fishRespawnQueue.length = writeIdx;
}

/**
 * Slices a fish in half with a whale tusk.
 * Produces head and tail ragdoll segments in ragdollPieces that tumble,
 * sink towards the seabed with floor shadows, and burst into 3 XP orbs total.
 */
function sliceFishWithTusk(fish, killerWhale, cutIndex = 2) {
    fish.isDead = true;

    // Immediately remove from envFish so active loops and fauna manager do not touch or render it
    if (typeof envFish !== 'undefined' && Array.isArray(envFish)) {
        var fIdx = envFish.indexOf(fish);
        if (fIdx !== -1) envFish.splice(fIdx, 1);
    }
    if (fish.schoolMembers && Array.isArray(fish.schoolMembers)) {
        var sIdx = fish.schoolMembers.indexOf(fish);
        if (sIdx !== -1) fish.schoolMembers.splice(sIdx, 1);
    }

    // Queue fish respawn
    queueFishRespawn(fish);

    var killerAngle = killerWhale ? killerWhale.angle : (fish.angle || 0);

    var isBlast = Boolean(killerWhale && killerWhale.isBlastAttacker);
    var blastSpeed = isBlast ? (killerWhale.blastForce ? killerWhale.blastForce * 0.65 : 180) : 55;
    var headVx = isBlast ? Math.cos(killerAngle) * blastSpeed : Math.cos(killerAngle) * 55;
    var headVy = isBlast ? Math.sin(killerAngle) * blastSpeed : Math.sin(killerAngle) * 55;
    var tailAngle = isBlast ? killerAngle + (Math.random() - 0.5) * 0.4 : killerAngle + Math.PI;
    var tailSpeed = isBlast ? blastSpeed * 0.90 : 45;
    var tailVx = Math.cos(tailAngle) * tailSpeed;
    var tailVy = Math.sin(tailAngle) * tailSpeed;

    // Divide spine into two halves for ragdoll body physics
    var spine = fish.spine || [
        { x: fish.x, y: fish.y, angle: fish.angle, radius: 7 },
        { x: fish.x - 8, y: fish.y, angle: fish.angle, radius: 5 }
    ];
    var cIdx = Math.max(1, Math.min(spine.length - 1, cutIndex));

    var frontNodes = [];
    for (var i = 0; i < cIdx; i++) {
        frontNodes.push({
            x: spine[i].x,
            y: spine[i].y,
            angle: spine[i].angle,
            radius: spine[i].radius || 6,
            vx: headVx,
            vy: headVy
        });
    }
    if (frontNodes.length === 1) {
        frontNodes.push({
            x: frontNodes[0].x - Math.cos(fish.angle || 0) * 8,
            y: frontNodes[0].y - Math.sin(fish.angle || 0) * 8,
            angle: fish.angle || 0,
            radius: Math.max(4, frontNodes[0].radius * 0.8),
            vx: headVx,
            vy: headVy
        });
    }

    var backNodes = [];
    for (var j = cIdx; j < spine.length; j++) {
        backNodes.push({
            x: spine[j].x,
            y: spine[j].y,
            angle: spine[j].angle,
            radius: spine[j].radius || 5,
            vx: tailVx,
            vy: tailVy
        });
    }
    if (backNodes.length === 1) {
        backNodes.unshift({
            x: backNodes[0].x + Math.cos(fish.angle || 0) * 8,
            y: backNodes[0].y + Math.sin(fish.angle || 0) * 8,
            angle: fish.angle || 0,
            radius: Math.max(5, backNodes[0].radius * 1.2),
            vx: tailVx,
            vy: tailVy
        });
    }

    var pal = fish.palette || { head: '#38bdf8', body: '#0284c7' };
    var SeveredPartClass = (typeof SeveredPart !== 'undefined') ? SeveredPart : (typeof global !== 'undefined' ? global.SeveredPart : null);

    if (SeveredPartClass && typeof ragdollPieces !== 'undefined' && Array.isArray(ragdollPieces)) {
        var totalFaunaXp = calculateFaunaXpOrbs(killerWhale);
        var headXp = Math.ceil(totalFaunaXp / 2);
        var tailXp = Math.floor(totalFaunaXp / 2);

        // Head ragdoll segment
        var headPart = new SeveredPartClass(
            frontNodes,
            pal.body,
            { x: headVx, y: headVy },
            (Math.random() - 0.5) * 4.5,
            true, false
        );
        headPart.isFishRagdoll = true;
        headPart.palette = pal;
        headPart.mouthBubbleTimer = 0;
        headPart.bleedTimer = (typeof bloodDurationSetting !== 'undefined' ? bloodDurationSetting : 3.0) * 0.5;
        headPart.xpOrbCount = headXp;
        headPart.life = (typeof ragdollLifetimeSetting !== 'undefined') ? ragdollLifetimeSetting : 1.0;
        ragdollPieces.push(headPart);

        // Tail ragdoll segment
        var tailPart = new SeveredPartClass(
            backNodes,
            pal.body,
            { x: tailVx, y: tailVy },
            (Math.random() - 0.5) * 5.0,
            false, true
        );
        tailPart.isFishRagdoll = true;
        tailPart.palette = pal;
        tailPart.mouthBubbleTimer = 0;
        tailPart.bleedTimer = (typeof bloodDurationSetting !== 'undefined' ? bloodDurationSetting : 3.0) * 0.5;
        tailPart.xpOrbCount = tailXp;
        tailPart.life = (typeof ragdollLifetimeSetting !== 'undefined') ? ragdollLifetimeSetting : 1.0;
        ragdollPieces.push(tailPart);
    } else {
        // Fallback corpse entry if ragdollPieces is not available
        deadFishCorpses.push({
            x: fish.x,
            y: fish.y,
            spine: fish.spine,
            palette: fish.palette,
            life: 0.80,
            schoolId: fish.schoolId
        });
    }

    // Subtle slice SFX
    if (typeof sfx !== 'undefined' && sfx) {
        if (typeof sfx.playBiteSFXAt === 'function') sfx.playBiteSFXAt(fish.x, fish.y);
        else if (typeof sfx.playBiteSFX === 'function') sfx.playBiteSFX();
    }
}

/**
 * Backward compatibility alias for killing a fish with a whale tusk.
 */
function killFishWithTusk(fish, killerWhale) {
    var cIdx = fish.spine ? Math.floor(fish.spine.length / 2) : 1;
    sliceFishWithTusk(fish, killerWhale, cIdx);
}

/**
 * Slices a crab with a whale tusk.
 * Its head/carapace and legs separate (some legs remain intact on carapace).
 * The body parts have ragdoll physics just like whale segments and break down into 4 XP orbs total.
 */
function sliceCrabWithTusk(crab, killerWhale) {
    crab.isDead = true;
    if (typeof envCrabs !== 'undefined' && Array.isArray(envCrabs)) {
        var idx = envCrabs.indexOf(crab);
        if (idx !== -1) envCrabs.splice(idx, 1);
    }

    queueCrabRespawn(crab);

    var killerAngle = killerWhale ? killerWhale.angle : (crab.facingAngle || 0);
    var sz = crab.size || 12;
    var col = crab.color || '#c2410c';

    // Random chance for some legs to remain intact on the carapace (zero allocation)
    var leg0 = Math.random() < 0.40, leg1 = Math.random() < 0.40, leg2 = Math.random() < 0.40;
    var leg3 = Math.random() < 0.40, leg4 = Math.random() < 0.40, leg5 = Math.random() < 0.40;
    var intactLegs = [leg0, leg1, leg2, leg3, leg4, leg5];
    var severedCount = (!leg0 ? 1 : 0) + (!leg1 ? 1 : 0) + (!leg2 ? 1 : 0) + (!leg3 ? 1 : 0) + (!leg4 ? 1 : 0) + (!leg5 ? 1 : 0);
    if (severedCount < 2) {
        intactLegs[0] = false;
        intactLegs[1] = false;
    }

    var isBlast = Boolean(killerWhale && killerWhale.isBlastAttacker);
    var blastSpeed = isBlast ? (killerWhale.blastForce ? killerWhale.blastForce * 0.65 : 180) : 55;
    var crabVx = Math.cos(killerAngle) * blastSpeed;
    var crabVy = Math.sin(killerAngle) * blastSpeed;

    var SeveredPartClass = (typeof SeveredPart !== 'undefined') ? SeveredPart : (typeof global !== 'undefined' ? global.SeveredPart : null);
    if (!SeveredPartClass || typeof ragdollPieces === 'undefined' || !Array.isArray(ragdollPieces)) return;

    var totalFaunaXp = calculateFaunaXpOrbs(killerWhale);
    var severedLegIndices = [];
    for (var sl = 0; sl < 6; sl++) {
        if (!intactLegs[sl]) severedLegIndices.push(sl);
    }
    var maxLegOrbs = Math.min(severedLegIndices.length, Math.max(0, totalFaunaXp - 2));
    var carapaceXp = totalFaunaXp - maxLegOrbs;
    var legOrbsRemaining = maxLegOrbs;

    // 1. Carapace Body Ragdoll Piece
    var bodyNodes = [
        { x: crab.x, y: crab.y, radius: sz * 1.1, angle: crab.facingAngle, vx: crabVx, vy: crabVy },
        { x: crab.x - Math.cos(crab.facingAngle) * 8, y: crab.y - Math.sin(crab.facingAngle) * 8, radius: sz * 0.8, angle: crab.facingAngle, vx: crabVx, vy: crabVy }
    ];
    var carapacePart = new SeveredPartClass(
        bodyNodes,
        col,
        { x: crabVx, y: crabVy },
        (Math.random() - 0.5) * 4.5,
        true, false
    );
    carapacePart.isCrabRagdoll = true;
    carapacePart.isCrabBody = true;
    carapacePart.crabColor = col;
    carapacePart.crabSize = sz;
    carapacePart.intactLegs = intactLegs;
    carapacePart.mouthBubbleTimer = 0;
    carapacePart.bleedTimer = (typeof bloodDurationSetting !== 'undefined' ? bloodDurationSetting : 3.0) * 0.5;
    carapacePart.xpOrbCount = carapaceXp;
    carapacePart.life = (typeof ragdollLifetimeSetting !== 'undefined') ? ragdollLifetimeSetting : 1.0;
    ragdollPieces.push(carapacePart);

    // 2. Severed Leg Ragdoll Pieces
    for (var l = 0; l < 6; l++) {
        if (intactLegs[l]) continue; // Kept intact on body

        var flingAngle = killerAngle + (Math.random() - 0.5) * 1.9;
        var flingSpeed = isBlast ? (blastSpeed * (0.75 + Math.random() * 0.45)) : (35 + Math.random() * 45);
        var lx = crab.x + (Math.random() - 0.5) * 12;
        var ly = crab.y + (Math.random() - 0.5) * 12;
        var legNodes = [
            { x: lx, y: ly, radius: 4, angle: flingAngle, vx: Math.cos(flingAngle) * flingSpeed, vy: Math.sin(flingAngle) * flingSpeed },
            { x: lx + Math.cos(flingAngle) * 8, y: ly + Math.sin(flingAngle) * 8, radius: 3, angle: flingAngle, vx: Math.cos(flingAngle) * flingSpeed, vy: Math.sin(flingAngle) * flingSpeed }
        ];

        var legPart = new SeveredPartClass(
            legNodes,
            col,
            { x: Math.cos(flingAngle) * flingSpeed, y: Math.sin(flingAngle) * flingSpeed },
            (Math.random() - 0.5) * 8.0,
            false, false
        );
        legPart.isCrabRagdoll = true;
        legPart.isCrabLeg = true;
        legPart.crabColor = col;
        legPart.crabSize = sz;
        legPart.mouthBubbleTimer = 0;
        legPart.bleedTimer = 0;
        legPart.xpOrbCount = (legOrbsRemaining > 0) ? 1 : 0;
        if (legPart.xpOrbCount > 0) legOrbsRemaining--;
        legPart.life = (typeof ragdollLifetimeSetting !== 'undefined') ? ragdollLifetimeSetting : 1.0;
        ragdollPieces.push(legPart);
    }

    // Ensure total sum equals totalFaunaXp
    if (legOrbsRemaining > 0) {
        carapacePart.xpOrbCount += legOrbsRemaining;
    }

    // Subtle slice SFX
    if (typeof sfx !== 'undefined' && sfx) {
        if (typeof sfx.playBiteSFXAt === 'function') sfx.playBiteSFXAt(crab.x, crab.y);
        else if (typeof sfx.playBiteSFX === 'function') sfx.playBiteSFX();
    }
}

/**
 * Updates dead fish corpses and triggers the 3-orb burst animation when timer expires.
 */
function updateDeadFishCorpses(dt) {
    var writeIdx = 0;
    for (var i = 0; i < deadFishCorpses.length; i++) {
        var fc = deadFishCorpses[i];
        fc.life -= dt;
        fc.x += fc.vx * dt;
        fc.y += fc.vy * dt;
        var d60 = (dt || 0.016) * 60;
        var fcDamp = Math.pow(0.93, d60);
        fc.vx *= fcDamp;
        fc.vy *= fcDamp;
        fc.angle += fc.angularVel * dt;
        fc.angularVel *= Math.pow(0.95, d60);

        // Move spine nodes along with corpse body
        if (fc.spine && fc.spine.length > 0) {
            var dx = fc.vx * dt;
            var dy = fc.vy * dt;
            for (var s = 0; s < fc.spine.length; s++) {
                fc.spine[s].x += dx;
                fc.spine[s].y += dy;
            }
        }

        if (fc.life <= 0) {
            // Burst into 3 XP orbs along spine!
            spawnFishBurstXpOrbs(fc.spine);
        } else {
            deadFishCorpses[writeIdx++] = fc;
        }
    }
    deadFishCorpses.length = writeIdx;
}

/**
 * Draws floating dead fish corpses as they tumble and dissolve into XP orbs.
 */
function drawDeadFishCorpses(ctx, viewL, viewR, viewT, viewB) {
    if (!deadFishCorpses || deadFishCorpses.length === 0) return;

    for (var i = 0; i < deadFishCorpses.length; i++) {
        var fc = deadFishCorpses[i];
        if (fc.x < viewL || fc.x > viewR || fc.y < viewT || fc.y > viewB) continue;

        ctx.save();
        var alpha = Math.min(1.0, fc.life / 0.4);
        ctx.globalAlpha = Math.max(0.1, alpha);
        ctx.translate(fc.x, fc.y);
        ctx.rotate(fc.angle);

        var pal = fc.palette || { head: '#38bdf8', body: '#0284c7' };
        ctx.fillStyle = pal.body;
        ctx.beginPath();
        ctx.ellipse(0, 0, 14, 6.5, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = pal.head;
        ctx.beginPath();
        ctx.arc(6, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }
}

if (typeof window !== 'undefined') {
    window.checkWhaleFishCollisions = checkWhaleFishCollisions;
    window.checkWhaleCrabCollisions = checkWhaleCrabCollisions;
    window.checkWhaleFaunaPushCollisions = checkWhaleFaunaPushCollisions;
    window.sliceFishWithTusk = sliceFishWithTusk;
    window.sliceCrabWithTusk = sliceCrabWithTusk;
    window.killFishWithTusk = killFishWithTusk;
    window.queueFishRespawn = queueFishRespawn;
    window.queueCrabRespawn = queueCrabRespawn;
    window.spawnSingleSchoolFish = spawnSingleSchoolFish;
    window.spawnSingleCrab = spawnSingleCrab;
    window.updateFishRespawns = updateFishRespawns;
    window.updateCrabRespawns = updateCrabRespawns;
    window.drawDeadFishCorpses = drawDeadFishCorpses;
}
if (typeof global !== 'undefined') {
    global.checkWhaleFishCollisions = checkWhaleFishCollisions;
    global.checkWhaleCrabCollisions = checkWhaleCrabCollisions;
    global.checkWhaleFaunaPushCollisions = checkWhaleFaunaPushCollisions;
    global.sliceFishWithTusk = sliceFishWithTusk;
    global.sliceCrabWithTusk = sliceCrabWithTusk;
    global.killFishWithTusk = killFishWithTusk;
    global.queueFishRespawn = queueFishRespawn;
    global.queueCrabRespawn = queueCrabRespawn;
    global.spawnSingleSchoolFish = spawnSingleSchoolFish;
    global.spawnSingleCrab = spawnSingleCrab;
    global.updateFishRespawns = updateFishRespawns;
    global.updateCrabRespawns = updateCrabRespawns;
    global.drawDeadFishCorpses = drawDeadFishCorpses;
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        checkWhaleFishCollisions,
        checkWhaleCrabCollisions,
        checkWhaleFaunaPushCollisions,
        sliceFishWithTusk,
        sliceCrabWithTusk,
        killFishWithTusk
    };
}
