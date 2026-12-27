// Environment Foliage, Fish & Crab Spatial Physics
const _envCurrentScratch = { vx: 0, vy: 0 };

// Fish Predator Evasion & Fatigue Tuning Knobs
let _envFishTickParity = 0;
const FISH_PREDATOR_RADIUS = 360;
const FISH_NOTICE_CHANCE_BASE = 0.65;
const FISH_NOTICE_INTERVAL_MIN = 0.5;
const FISH_NOTICE_INTERVAL_MAX = 0.9;
const FISH_DART_CHANCE = 0.40;
const FISH_DART_BURST_DURATION = 0.9;
const FISH_STALL_TIME_MIN = 5.0;
const FISH_STALL_RECHECK_INTERVAL = 0.65;
const FISH_STALL_CHANCE = 0.55;
const FISH_STALL_SPEED_MULT = 0.25;
const FISH_RECOVER_DELAY = 2.5;

function updateEnvironment(dt, narwhals) {
    if (!narwhals) narwhals = (typeof entities !== 'undefined') ? entities : [];
    envWaterShaderTime += dt * waterShaderSpeed;

    const targetSize = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (ARENA_SIZE || 3400));
    const targetMode = (typeof currentMode !== 'undefined' ? currentMode : 'FFA');
    if (!envInitialized || envInitializedSize !== targetSize || envInitializedMode !== targetMode) {
        initEnvironment(targetSize);
    }

    const time = envWaterShaderTime;
    const arenaBound = ARENA_SIZE || 3400;
    const activeObstacles = (typeof obstacles !== 'undefined') ? obstacles : [];
    const hasCurrentNoise = (typeof sampleOceanCurrent === 'function');
    const hasSimplex3D = (typeof simplexNoise3D === 'function');
    const d60 = dt * 60;
    const kelpDamp = Math.pow(0.84, d60);
    const grassDamp = Math.pow(0.88, d60);
    const crabIdleDamp = Math.pow(0.82, d60);

    // Pre-extract live predators (narwhals and squids) once per frame for zero-allocation proximity checks
    _liveWhalesScratch.length = 0;
    for (let i = 0; i < narwhals.length; i++) {
        const w = narwhals[i];
        if (w && !w.isDead) {
            w._speedTemp = Math.sqrt((w.vx) * (w.vx) + (w.vy) * (w.vy));
            _liveWhalesScratch.push(w);
        }
    }
    if (typeof envSquids !== 'undefined' && envSquids && envSquids.length > 0) {
        for (let s = 0; s < envSquids.length; s++) {
            const sq = envSquids[s];
            if (sq && !sq.isDead && !sq.isPlayer) {
                sq._speedTemp = Math.sqrt((sq.vx) * (sq.vx) + (sq.vy) * (sq.vy));
                _liveWhalesScratch.push(sq);
            }
        }
    }
    const liveWhales = _liveWhalesScratch;
    const useWhaleHash = (typeof _whaleSpatialHash !== 'undefined' && liveWhales.length > 4);
    if (useWhaleHash) {
        _whaleSpatialHash.clear();
        for (let i = 0; i < liveWhales.length; i++) {
            const w = liveWhales[i];
            _whaleSpatialHash.insert(w, w.x, w.y);
        }
    }
    const hasXpOrbs = (typeof xpOrbs !== 'undefined' && xpOrbs && xpOrbs.length > 0);
    const useXpHash = (hasXpOrbs && typeof _xpSpatialHash !== 'undefined' && xpOrbs.length > 12);
    if (useXpHash) {
        _xpSpatialHash.clear();
        for (let o = 0; o < xpOrbs.length; o++) {
            const orb = xpOrbs[o];
            if (orb && orb.life > 0) _xpSpatialHash.insert(orb, orb.x, orb.y);
        }
    }
    const hasCamBounds = (typeof camera !== 'undefined' && camera && typeof width !== 'undefined' && width > 0 && typeof height !== 'undefined');
    const camViewL = hasCamBounds ? (camera.x - 260) : 0;
    const camViewR = hasCamBounds ? (camera.x + width + 260) : 0;
    const camViewT = hasCamBounds ? (camera.y - 260) : 0;
    const camViewB = hasCamBounds ? (camera.y + height + 260) : 0;

    // =========================================================================
    // 1. UPDATE FOLIAGE PHYSICS (Sea Grass & Kelp reacting to Narwhal Speed)
    // =========================================================================
    if (foliageEnabled) {
        // Kelp Physics (culled to active viewport + margin)
        if (foliageKelpEnabled) {
            for (let k = 0; k < envKelp.length; k++) {
                const kelp = envKelp[k];
                if (hasCamBounds && (kelp.x < camViewL || kelp.x > camViewR || kelp.y - 380 > camViewB || kelp.y + 120 < camViewT)) {
                    continue;
                }
                const nodes = kelp.nodes;
                const count = nodes.length;

                nodes[0].x = kelp.x;
                nodes[0].y = kelp.y;
                nodes[0].vx = 0;
                nodes[0].vy = 0;

                const ambientSway = Math.sin(time * kelp.swaySpeed + kelp.swayPhase) * kelp.swayAmp;
                let currSwayX = 0;
                let currSwayY = 0;
                if (hasCurrentNoise) {
                    sampleOceanCurrent(kelp.x, kelp.y, time, _envCurrentScratch);
                    currSwayX = _envCurrentScratch.vx * kelp.swayAmp * 1.35;
                    currSwayY = _envCurrentScratch.vy * kelp.swayAmp * 0.45;
                }
                let candWhales;
                if (useWhaleHash) {
                    candWhales = _whaleSpatialHash.queryBoxScratch(kelp.x - 280, kelp.y - 280, kelp.x + 280, kelp.y + 280, _candWhalesScratch);
                } else {
                    _candWhalesScratch.length = 0;
                    for (let w = 0; w < liveWhales.length; w++) {
                        const whale = liveWhales[w];
                        if (Math.abs(whale.x - kelp.x) < 280 && Math.abs(whale.y - kelp.y) < 280) {
                            _candWhalesScratch.push(whale);
                        }
                    }
                    candWhales = _candWhalesScratch;
                }

                for (let i = 1; i < count; i++) {
                    const node = nodes[i];
                    const prev = nodes[i - 1];
                    const ratio = i / count;

                    const restX = prev.x + (ambientSway + currSwayX) * ratio;
                    const restY = prev.y - kelp.segDist + currSwayY * ratio;

                    // Wake displacement from passing narwhals (scales with narwhal speed)
                    for (let w = 0; w < candWhales.length; w++) {
                        const whale = candWhales[w];
                        const wSpeed = whale._speedTemp;
                        if (wSpeed < 10) continue;

                        const dX = node.x - whale.x;
                        const dY = node.y - whale.y;
                        const wakeRadius = (whale.isDashing ? 190 : 110) + (whale.baseWidth || 28);
                        if (Math.abs(dX) >= wakeRadius || Math.abs(dY) >= wakeRadius) continue;

                        const distSq = dX * dX + dY * dY;
                        if (distSq < wakeRadius * wakeRadius && distSq > 1) {
                            const dist = Math.sqrt(distSq);
                            const forceFactor = (1.0 - dist / wakeRadius);
                            const wakeStrength = (wSpeed / 280) * (whale.isDashing ? 38 : 16) * forceFactor;
                            node.vx += (whale.vx / wSpeed) * wakeStrength + (dX / dist) * (wakeStrength * 0.45);
                            node.vy += (whale.vy / wSpeed) * wakeStrength + (dY / dist) * (wakeStrength * 0.45);
                        }
                    }

                    // Spring restitution & fluid drag damping (dt-normalized for 60/120Hz+ parity)
                    const springK = 32.0;
                    node.vx += (restX - node.x) * springK * dt;
                    node.vy += (restY - node.y) * springK * dt;
                    node.vx *= kelpDamp;
                    node.vy *= kelpDamp;

                    node.x += node.vx * dt;
                    node.y += node.vy * dt;

                    // Length constraint relative to parent
                    const cdx = node.x - prev.x;
                    const cdy = node.y - prev.y;
                    const curLenSq = cdx * cdx + cdy * cdy;
                    const maxSeg = kelp.segDist * 1.25;
                    if (curLenSq > maxSeg * maxSeg) {
                        const curLen = Math.sqrt(curLenSq);
                        node.x = prev.x + (cdx / curLen) * maxSeg;
                        node.y = prev.y + (cdy / curLen) * maxSeg;
                    }
                }
            }
        }

        // Sea Grass Physics (culled to active viewport + margin)
        if (foliageGrassEnabled) {
            for (let g = 0; g < envGrass.length; g++) {
                const grass = envGrass[g];
                if (hasCamBounds && (grass.x < camViewL || grass.x > camViewR || grass.y < camViewT || grass.y > camViewB)) {
                    continue;
                }
                let currentLean = 0;
                if (hasCurrentNoise) {
                    sampleOceanCurrent(grass.x, grass.y, time, _envCurrentScratch);
                    currentLean = _envCurrentScratch.vx * 0.24;
                }
                const ambientSway = Math.sin(time * grass.swaySpeed) * 0.16 + currentLean;
                let candWhales;
                if (useWhaleHash) {
                    candWhales = _whaleSpatialHash.queryBoxScratch(grass.x - 220, grass.y - 220, grass.x + 220, grass.y + 220, _candWhalesScratch);
                } else {
                    _candWhalesScratch.length = 0;
                    for (let w = 0; w < liveWhales.length; w++) {
                        const whale = liveWhales[w];
                        if (Math.abs(whale.x - grass.x) < 220 && Math.abs(whale.y - grass.y) < 220) {
                            _candWhalesScratch.push(whale);
                        }
                    }
                    candWhales = _candWhalesScratch;
                }

                for (let b = 0; b < grass.blades.length; b++) {
                    const blade = grass.blades[b];
                    blade.currAngle = blade.baseAngle + ambientSway + Math.sin(time * 1.5 + blade.swayOffset) * 0.08;

                    // Wake displacement from passing narwhals
                    for (let w = 0; w < candWhales.length; w++) {
                        const whale = candWhales[w];
                        const wSpeed = whale._speedTemp;
                        if (wSpeed < 10) continue;

                        const dX = grass.x - whale.x;
                        const dY = grass.y - whale.y;
                        const effectR = (whale.isDashing ? 130 : 80) + (whale.baseWidth || 28);
                        if (Math.abs(dX) >= effectR || Math.abs(dY) >= effectR) continue;

                        const distSq = dX * dX + dY * dY;
                        if (distSq < effectR * effectR && distSq > 1) {
                            const dist = Math.sqrt(distSq);
                            const ratio = (1.0 - dist / effectR);
                            blade.dispX += (whale.vx / wSpeed) * ratio * (whale.isDashing ? 18 : 8);
                            blade.dispY += (whale.vy / wSpeed) * ratio * (whale.isDashing ? 18 : 8);
                        }
                    }

                    // Return smoothly to rest (dt-normalized for 60/120Hz+ parity)
                    blade.dispX *= grassDamp;
                    blade.dispY *= grassDamp;
                }
            }
        }
    }

    // =========================================================================
    // 2. UPDATE FAUNA: FISH (Multi-node spine physics, schooling & whale fright)
    // =========================================================================
    if (faunaEnabled && faunaFishEnabled) {
        _envFishTickParity ^= 1;
        for (let i = 0; i < envFish.length; i++) {
            const fish = envFish[i];
            if (!fish || fish.isDead) continue;
            if (fish._grabbedBySquid && !fish._grabbedBySquid.isDead) continue;
            const head = fish.spine[0];
            const doFishSense = (((i + _envFishTickParity) & 1) === 0);

            if (typeof fish.angle !== 'number') {
                fish.angle = (head && typeof head.angle === 'number') ? head.angle : 0;
            }
            if (typeof fish.targetAngle !== 'number') {
                fish.targetAngle = fish.angle;
            }

            // Viewport proximity check (bounds hoisted above loop)
            const isOffscreen = hasCamBounds &&
                (head.x < camViewL || head.x > camViewR || head.y < camViewT || head.y > camViewB);

            if (!fish.evadeState) {
                fish.evadeState = 'CALM';
                fish.evadeTimer = 0;
                fish.noticeCooldown = 0;
                fish.stallCooldown = 0;
                fish.escapeSpeedMult = 1.0;
            }

            // 1. Squared-distance proximity check to closest live predator (whale or squid)
            const frightRadius = FISH_PREDATOR_RADIUS;
            const frightRadiusSq = frightRadius * frightRadius;
            let closestPredator = null;
            let closestDistSq = frightRadiusSq;
            let fleeVecX = 0;
            let fleeVecY = 0;
            const fishWhales = useWhaleHash
                ? _whaleSpatialHash.queryBoxScratch(head.x - 380, head.y - 380, head.x + 380, head.y + 380, _candWhalesScratch)
                : liveWhales;

            const hidePlayerFromFauna = (typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled);
            for (let w = 0; w < fishWhales.length; w++) {
                const predator = fishWhales[w];
                if (hidePlayerFromFauna && predator.isPlayer) continue;
                const dx = head.x - predator.x;
                if (dx > frightRadius || dx < -frightRadius) continue;
                const dy = head.y - predator.y;
                if (dy > frightRadius || dy < -frightRadius) continue;
                const dSq = dx * dx + dy * dy;
                if (dSq < closestDistSq) {
                    closestDistSq = dSq;
                    closestPredator = predator;
                    fleeVecX = dx;
                    fleeVecY = dy;
                }
            }

            // Fish Predator Detection, Escape Variance & Fatigue State Machine
            let turnRate = 6.5;
            if (closestPredator) {
                fish.stallCooldown = 0;
                const st = fish.evadeState;
                if (st === 'CALM' || st === 'UNAWARE') {
                    let shouldRoll = (st === 'CALM');
                    if (st === 'UNAWARE') {
                        fish.noticeCooldown -= dt;
                        if (fish.noticeCooldown <= 0) shouldRoll = true;
                    }
                    if (shouldRoll) {
                        const dist = Math.sqrt(closestDistSq);
                        const distRatio = 1.0 - (dist / frightRadius);
                        const invD = dist > 0.001 ? (1.0 / dist) : 0;
                        const toFishX = fleeVecX * invD;
                        const toFishY = fleeVecY * invD;
                        const frontViewDot = -(Math.cos(fish.angle) * toFishX + Math.sin(fish.angle) * toFishY);
                        let predDirX, predDirY;
                        if (closestPredator._speedTemp > 20) {
                            const invPS = 1.0 / closestPredator._speedTemp;
                            predDirX = closestPredator.vx * invPS;
                            predDirY = closestPredator.vy * invPS;
                        } else {
                            predDirX = Math.cos(closestPredator.angle || 0);
                            predDirY = Math.sin(closestPredator.angle || 0);
                        }
                        const predAimDot = predDirX * toFishX + predDirY * toFishY;
                        const noticeChance = Math.max(
                            0.15,
                            Math.min(0.95, FISH_NOTICE_CHANCE_BASE + (distRatio - 0.35) * 0.40 + frontViewDot * 0.15 + predAimDot * 0.15)
                        );
                        if (Math.random() < noticeChance) {
                            fish.evadeTimer = 0;
                            fish.noticeCooldown = 0;
                            if (Math.random() < FISH_DART_CHANCE) {
                                fish.evadeState = 'FLEE_DART';
                                fish.escapeSpeedMult = 2.4 + Math.random() * 0.6;
                                fish.burstTimer = FISH_DART_BURST_DURATION;
                            } else {
                                fish.evadeState = 'FLEE_BRISK';
                                fish.escapeSpeedMult = 1.5 + Math.random() * 0.3;
                                fish.burstTimer = 0;
                            }
                        } else {
                            fish.evadeState = 'UNAWARE';
                            fish.noticeCooldown = FISH_NOTICE_INTERVAL_MIN + Math.random() * (FISH_NOTICE_INTERVAL_MAX - FISH_NOTICE_INTERVAL_MIN);
                        }
                    }
                } else if (st === 'FLEE_DART' || st === 'FLEE_BRISK') {
                    fish.evadeTimer += dt;
                    if (st === 'FLEE_DART') {
                        fish.burstTimer = (fish.burstTimer || 0) - dt;
                        if (fish.burstTimer <= 0) {
                            fish.evadeState = 'FLEE_BRISK';
                            fish.escapeSpeedMult = 1.5 + Math.random() * 0.3;
                            fish.burstTimer = 0;
                        }
                    }
                    if (fish.evadeTimer >= FISH_STALL_TIME_MIN) {
                        fish.noticeCooldown -= dt;
                        if (fish.noticeCooldown <= 0) {
                            if (Math.random() < FISH_STALL_CHANCE) {
                                fish.evadeState = 'STALLED';
                                fish.escapeSpeedMult = FISH_STALL_SPEED_MULT;
                                fish.noticeCooldown = 0;
                            } else {
                                fish.noticeCooldown = FISH_STALL_RECHECK_INTERVAL;
                            }
                        }
                    }
                }
            } else {
                if (fish.evadeState === 'UNAWARE') {
                    fish.evadeState = 'CALM';
                    fish.evadeTimer = 0;
                    fish.noticeCooldown = 0;
                    fish.stallCooldown = 0;
                    fish.escapeSpeedMult = 1.0;
                } else if (fish.evadeState !== 'CALM') {
                    fish.stallCooldown += dt;
                    if (fish.stallCooldown >= FISH_RECOVER_DELAY) {
                        fish.evadeState = 'CALM';
                        fish.evadeTimer = 0;
                        fish.noticeCooldown = 0;
                        fish.stallCooldown = 0;
                        fish.escapeSpeedMult = 1.0;
                    }
                }
            }

            const evadeState = fish.evadeState;
            const isActivelyEvading = (evadeState === 'FLEE_DART' || evadeState === 'FLEE_BRISK' || evadeState === 'STALLED');
            if (closestPredator && isActivelyEvading) {
                const targetFleeAngle = Math.atan2(fleeVecY, fleeVecX);
                if (evadeState === 'FLEE_DART') {
                    fish.frightIntensity = Math.min(1.0, fish.frightIntensity + dt * 8.0);
                    fish.targetAngle = targetFleeAngle + Math.sin(time * 9.0 + i * 2.1) * 0.18;
                    const dartSpd = fish.baseCruiseSpeed * fish.escapeSpeedMult;
                    fish.currSpeed += (dartSpd - fish.currSpeed) * Math.min(1.0, 14.0 * dt);
                    fish.wiggleRate = 19.0;
                    turnRate = 13.0;
                } else if (evadeState === 'FLEE_BRISK') {
                    fish.frightIntensity = Math.min(1.0, fish.frightIntensity + dt * 4.5);
                    fish.targetAngle = targetFleeAngle + Math.sin(time * 4.2 + i * 1.3) * 0.25;
                    const briskSpd = fish.baseCruiseSpeed * fish.escapeSpeedMult;
                    fish.currSpeed += (briskSpd - fish.currSpeed) * Math.min(1.0, 8.0 * dt);
                    fish.wiggleRate = 11.5;
                    turnRate = 8.5;
                } else {
                    // STALLED: exhausted fish decelerates sharply with sluggish turning
                    fish.frightIntensity = Math.max(0.1, fish.frightIntensity - dt * 2.0);
                    fish.targetAngle = targetFleeAngle + Math.sin(time * 1.5 + i) * 0.15;
                    const stallSpd = fish.baseCruiseSpeed * FISH_STALL_SPEED_MULT;
                    fish.currSpeed += (stallSpd - fish.currSpeed) * Math.min(1.0, 5.5 * dt);
                    fish.wiggleRate = 2.0;
                    turnRate = 1.8;
                }
            } else {
                // CALM / UNAWARE or post-predator recovery: school, seek orbs, or drift slowly if still STALLED
                if (evadeState === 'STALLED') {
                    fish.frightIntensity = Math.max(0, fish.frightIntensity - dt * 1.5);
                    const stallSpd = fish.baseCruiseSpeed * FISH_STALL_SPEED_MULT;
                    fish.currSpeed += (stallSpd - fish.currSpeed) * Math.min(1.0, 4.0 * dt);
                    fish.wiggleRate = 2.2;
                    turnRate = 2.2;
                } else {
                    fish.frightIntensity = Math.max(0, fish.frightIntensity - dt * 1.5);
                    fish.currSpeed += (fish.baseCruiseSpeed - fish.currSpeed) * 2.0 * dt;
                    fish.wiggleRate = 5.0;
                }

                // Fish go after nearby XP orbs if there are no whales nearby
                let closestOrb = null;
                let minOrbDist = 280;
                let minOrbDistSq = minOrbDist * minOrbDist;
                if (hasXpOrbs) {
                    const orbCand = useXpHash
                        ? _xpSpatialHash.queryBoxScratch(head.x - 280, head.y - 280, head.x + 280, head.y + 280, _envOrbScratch)
                        : xpOrbs;
                    for (let o = 0; o < orbCand.length; o++) {
                        const orb = orbCand[o];
                        if (!orb || orb.life <= 0) continue;
                        const odx = orb.x - head.x;
                        if (Math.abs(odx) > minOrbDist) continue;
                        const ody = orb.y - head.y;
                        if (Math.abs(ody) > minOrbDist) continue;
                        const dSq = odx * odx + ody * ody;
                        if (dSq < minOrbDistSq) {
                            minOrbDistSq = dSq;
                            minOrbDist = Math.sqrt(dSq);
                            closestOrb = orb;
                        }
                    }
                }

                if (closestOrb) {
                    const targetAngle = Math.atan2(closestOrb.y - head.y, closestOrb.x - head.x);
                    fish.targetAngle = targetAngle;
                    fish.currSpeed = Math.min(fish.baseCruiseSpeed * 1.5, fish.currSpeed + dt * 35);
                    fish.wiggleRate = 8.0;
                    if (minOrbDist < (head.radius || 7) + (closestOrb.radius || 6) + 4) {
                        closestOrb.life = 0; // Fish eats the XP orb!
                    }
                } else if (!isOffscreen && doFishSense) {
                    // School cohesion & alignment using pre-grouped schoolMembers (bypassed when offscreen)
                    let avgX = 0, avgY = 0, avgAngle = 0, countInSchool = 0;
                    const school = fish.schoolMembers || envFish;
                    for (let j = 0; j < school.length; j++) {
                        const other = school[j];
                        if (other === fish || other.isDead) continue;
                        const dx = head.x - other.spine[0].x;
                        const dy = head.y - other.spine[0].y;
                        if (Math.abs(dx) < 180 && Math.abs(dy) < 180) {
                            if (dx * dx + dy * dy < 32400) {
                                avgX += other.spine[0].x;
                                avgY += other.spine[0].y;
                                avgAngle += other.angle;
                                countInSchool++;
                            }
                        }
                    }
                    if (countInSchool > 0) {
                        avgX /= countInSchool;
                        avgY /= countInSchool;
                        avgAngle /= countInSchool;
                        const toCenter = Math.atan2(avgY - head.y, avgX - head.x);
                        const flowBias = hasSimplex3D
                            ? simplexNoise3D(head.x * 0.0012 + (fish.schoolId || 0) * 1.9, head.y * 0.0012, time * 0.22) * 0.16 * dt
                            : 0;
                        fish.targetAngle = avgAngle * 0.65 + toCenter * 0.35 + flowBias;
                    } else if (hasSimplex3D) {
                        fish.targetAngle += simplexNoise3D(head.x * 0.0015 + (fish.schoolId || 0) * 1.7, head.y * 0.0015, time * 0.25) * 1.15 * dt;
                    } else if (Math.random() < 0.02) {
                        fish.targetAngle += (Math.random() - 0.5) * 1.2;
                    }
                }
            }

            if (isOffscreen) {
                // Offscreen fish boundary avoidance & simplified linear translation (bypasses obstacle raycasts)
                const pad = 160;
                if (head.x < pad || head.x > arenaBound - pad || head.y < pad || head.y > arenaBound - pad) {
                    const centerAngle = Math.atan2(arenaBound * 0.5 - head.y, arenaBound * 0.5 - head.x);
                    const diff = normalizeAngle(centerAngle - fish.angle);
                    fish.angle += diff * Math.min(1.0, 8.0 * dt);
                    fish.targetAngle = centerAngle;
                }

                // Simplified linear translation for offscreen fish
                const offCosA = Math.cos(fish.angle);
                const offSinA = Math.sin(fish.angle);
                head.x += offCosA * fish.currSpeed * dt;
                head.y += offSinA * fish.currSpeed * dt;

                // Hard boundary clamp & rebound
                const hardPad = 60;
                let bounced = false;
                if (head.x < hardPad) { head.x = hardPad; fish.angle = Math.PI - fish.angle; bounced = true; }
                else if (head.x > arenaBound - hardPad) { head.x = arenaBound - hardPad; fish.angle = Math.PI - fish.angle; bounced = true; }
                if (head.y < hardPad) { head.y = hardPad; fish.angle = -fish.angle; bounced = true; }
                else if (head.y > arenaBound - hardPad) { head.y = arenaBound - hardPad; fish.angle = -fish.angle; bounced = true; }

                const spCosA = bounced ? Math.cos(fish.angle) : offCosA;
                const spSinA = bounced ? Math.sin(fish.angle) : offSinA;
                if (bounced) {
                    fish.angle = normalizeAngle(fish.angle);
                    fish.targetAngle = fish.angle;
                }
                head.angle = fish.angle;

                const spacing = fish.segSpacing || 8;
                for (let s = 1; s < fish.spine.length; s++) {
                    const distBack = s * spacing;
                    const sx = head.x - spCosA * distBack;
                    const sy = head.y - spSinA * distBack;
                    fish.spine[s].x = Math.max(15, Math.min(arenaBound - 15, sx));
                    fish.spine[s].y = Math.max(15, Math.min(arenaBound - 15, sy));
                    fish.spine[s].angle = fish.angle;
                }
                fish.x = head.x;
                fish.y = head.y;
                continue;
            }

            // 2. Obstacle Avoidance (Lookahead raycast) — single merged Flatbush query for lookahead + head collision
            const preCosA = Math.cos(fish.angle);
            const preSinA = Math.sin(fish.angle);
            const lookDist = 70;
            const lookX = head.x + preCosA * lookDist;
            const lookY = head.y + preSinA * lookDist;
            const midObsX = head.x + preCosA * 35;
            const midObsY = head.y + preSinA * 35;
            const mergedObsR = Math.max(185, fish.radius + 95);

            const candFishObs = (typeof getNearbyObstacles === 'function') ? getNearbyObstacles(midObsX, midObsY, mergedObsR) : activeObstacles;
            if (doFishSense) {
                for (let o = 0; o < candFishObs.length; o++) {
                    const obs = candFishObs[o];
                    const ldx = lookX - obs.x;
                    const ldy = lookY - obs.y;
                    const safeR = (obs.radius || 50) + 35;
                    if (ldx * ldx + ldy * ldy < safeR * safeR) {
                        const awayAng = Math.atan2(head.y - obs.y, head.x - obs.x);
                        fish.targetAngle = awayAng;
                        break;
                    }
                }
            }

            // Arena border avoidance: steer smoothly toward arena center if approaching perimeter
            const pad = 160;
            if (head.x < pad || head.x > arenaBound - pad || head.y < pad || head.y > arenaBound - pad) {
                fish.targetAngle = Math.atan2(arenaBound * 0.5 - head.y, arenaBound * 0.5 - head.x);
            }

            // Turn towards targetAngle with smooth angular rate
            let diff = normalizeAngle(fish.targetAngle - fish.angle);
            fish.angle += diff * Math.min(1.0, turnRate * dt);

            // Move head forward
            head.x += Math.cos(fish.angle) * fish.currSpeed * dt;
            head.y += Math.sin(fish.angle) * fish.currSpeed * dt;
            head.angle = fish.angle;

            // 3. Resolve Obstacle Collision on Head (reuses merged Flatbush candidates)
            for (let o = 0; o < candFishObs.length; o++) {
                const obs = candFishObs[o];
                const col = obs.resolveCircleCollision(head.x, head.y, fish.radius);
                if (col) {
                    head.x += col.nx * col.overlap;
                    head.y += col.ny * col.overlap;
                    fish.angle = Math.atan2(col.ny, col.nx) + (Math.random() - 0.5) * 0.4;
                }
            }

            // Hard Arena Boundary Clamp & Bounce
            const hardPad = 60;
            let bounced = false;
            if (head.x < hardPad) { head.x = hardPad; fish.angle = Math.PI - fish.angle; bounced = true; }
            else if (head.x > arenaBound - hardPad) { head.x = arenaBound - hardPad; fish.angle = Math.PI - fish.angle; bounced = true; }
            if (head.y < hardPad) { head.y = hardPad; fish.angle = -fish.angle; bounced = true; }
            else if (head.y > arenaBound - hardPad) { head.y = arenaBound - hardPad; fish.angle = -fish.angle; bounced = true; }

            if (bounced) {
                fish.angle = normalizeAngle(fish.angle);
                fish.targetAngle = fish.angle;
                head.angle = fish.angle;
            }

            // 4. Whale-like Spine Solver: segments follow the head with undulating swim wave
            fish.tailPhase += dt * fish.wiggleRate;
            for (let s = 1; s < fish.spine.length; s++) {
                const prev = fish.spine[s - 1];
                const curr = fish.spine[s];

                // Spine undulation lateral sine wave
                const waveOffset = Math.sin(fish.tailPhase - s * 0.85) * (fish.frightIntensity > 0.4 ? 4.5 : 2.5);

                const dx = curr.x - prev.x;
                const dy = curr.y - prev.y;
                let curAngle = Math.atan2(dy, dx);
                let targetFollowAngle = prev.angle + Math.PI;

                let aDiff = normalizeAngle(targetFollowAngle - curAngle);
                curAngle += aDiff * Math.min(1.0, 18.0 * dt);

                curr.x = prev.x + Math.cos(curAngle) * fish.segSpacing + Math.cos(curAngle + Math.PI / 2) * waveOffset * 0.2;
                curr.y = prev.y + Math.sin(curAngle) * fish.segSpacing + Math.sin(curAngle + Math.PI / 2) * waveOffset * 0.2;
                curr.angle = curAngle + Math.PI;

                // Clamp trailing spine nodes within arena boundary
                if (curr.x < 15) curr.x = 15;
                else if (curr.x > arenaBound - 15) curr.x = arenaBound - 15;
                if (curr.y < 15) curr.y = 15;
                else if (curr.y > arenaBound - 15) curr.y = arenaBound - 15;
            }

            fish.x = head.x;
            fish.y = head.y;
        }

        // Mutual fish-to-fish circle collisions (spatial hash accelerated push-apart separation)
        const useFishMutualHash = (typeof _fishSpatialHash !== 'undefined' && envFish.length > 16);
        if (useFishMutualHash) {
            _fishSpatialHash.clear();
            for (let i = 0; i < envFish.length; i++) {
                const f = envFish[i];
                if (!f || f.isDead) continue;
                f._envFishIdx = i;
                _fishSpatialHash.insert(f, f.spine[0].x, f.spine[0].y);
            }
        }
        for (let i = 0; i < envFish.length; i++) {
            const f1 = envFish[i];
            if (!f1 || f1.isDead) continue;
            const h1 = f1.spine[0];
            const r1 = f1.radius || 9;
            if (useFishMutualHash) {
                const pad = r1 + 24;
                const cand = _fishSpatialHash.queryBoxScratch(h1.x - pad, h1.y - pad, h1.x + pad, h1.y + pad, _envFishQueryScratch);
                for (let k = 0; k < cand.length; k++) {
                    const f2 = cand[k];
                    if (!f2 || f2.isDead || f2._envFishIdx <= i) continue;
                    const h2 = f2.spine[0];
                    const r2 = f2.radius || 9;
                    const dx = h2.x - h1.x;
                    const dy = h2.y - h1.y;
                    const minDist = r1 + r2;
                    if (Math.abs(dx) < minDist && Math.abs(dy) < minDist) {
                        const distSq = dx * dx + dy * dy;
                        if (distSq > 0.0001 && distSq < minDist * minDist) {
                            const dist = Math.sqrt(distSq);
                            const overlap = (minDist - dist) * 0.5;
                            const nx = dx / dist;
                            const ny = dy / dist;
                            h1.x -= nx * overlap;
                            h1.y -= ny * overlap;
                            h2.x += nx * overlap;
                            h2.y += ny * overlap;
                            f1.x = h1.x;
                            f1.y = h1.y;
                            f2.x = h2.x;
                            f2.y = h2.y;
                            f1.targetAngle -= nx * 0.15;
                            f2.targetAngle += nx * 0.15;
                        }
                    }
                }
            } else {
                for (let j = i + 1; j < envFish.length; j++) {
                    const f2 = envFish[j];
                    if (!f2 || f2.isDead) continue;
                    const h2 = f2.spine[0];
                    const r2 = f2.radius || 9;
                    const dx = h2.x - h1.x;
                    const dy = h2.y - h1.y;
                    const minDist = r1 + r2;
                    if (Math.abs(dx) < minDist && Math.abs(dy) < minDist) {
                        const distSq = dx * dx + dy * dy;
                        if (distSq > 0.0001 && distSq < minDist * minDist) {
                            const dist = Math.sqrt(distSq);
                            const overlap = (minDist - dist) * 0.5;
                            const nx = dx / dist;
                            const ny = dy / dist;
                            h1.x -= nx * overlap;
                            h1.y -= ny * overlap;
                            h2.x += nx * overlap;
                            h2.y += ny * overlap;
                            f1.x = h1.x;
                            f1.y = h1.y;
                            f2.x = h2.x;
                            f2.y = h2.y;
                            f1.targetAngle -= nx * 0.15;
                            f2.targetAngle += nx * 0.15;
                        }
                    }
                }
            }
        }
    }

    // =========================================================================
    // 3. UPDATE FAUNA: CRABS (Animated walking, obstacle collision & whale avoidance)
    // =========================================================================
    if (faunaEnabled && faunaCrabsEnabled) {
        for (let i = 0; i < envCrabs.length; i++) {
            const crab = envCrabs[i];
            if (!crab || crab.isDead) continue;
            if (crab._grabbedBySquid && !crab._grabbedBySquid.isDead) continue;

            // 1. Proximity check to live narwhals (Crabs avoid whales)
            let closestWhaleDist = Infinity;
            let awayFromWhaleX = 0;
            let awayFromWhaleY = 0;
            const crabWhales = useWhaleHash
                ? _whaleSpatialHash.queryBoxScratch(crab.x - 260, crab.y - 260, crab.x + 260, crab.y + 260, _candWhalesScratch)
                : liveWhales;

            const hidePlayerFromCrab = (typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled);
            for (let w = 0; w < crabWhales.length; w++) {
                const whale = crabWhales[w];
                if (hidePlayerFromCrab && whale.isPlayer) continue;
                const dx = crab.x - whale.x;
                const dy = crab.y - whale.y;
                if (Math.abs(dx) < 260 && Math.abs(dy) < 260) {
                    const d = Math.sqrt(dx * dx + dy * dy);
                    if (d < closestWhaleDist) {
                        closestWhaleDist = d;
                        awayFromWhaleX = dx;
                        awayFromWhaleY = dy;
                    }
                }
            }

            const alertRadius = 240;
            if (closestWhaleDist < alertRadius) {
                crab.panicTimer = 2.0;
                // Scuttle sideways away from approaching whale
                const d = Math.max(1, closestWhaleDist);
                const panicSpeed = 110;
                crab.vx = (awayFromWhaleX / d) * panicSpeed;
                crab.vy = (awayFromWhaleY / d) * panicSpeed;
                crab.isWalking = true;
                crab.legPhase += dt * 14.0;
                crab.pincerCycle += dt * 10.0;
            } else if (crab.panicTimer > 0) {
                crab.panicTimer -= dt;
                crab.legPhase += dt * 8.0;
            } else {
                // Crabs go after nearby XP orbs if there are no whales nearby
                let closestOrb = null;
                let minOrbDist = 240;
                let minOrbDistSq = minOrbDist * minOrbDist;
                if (hasXpOrbs) {
                    const orbCand = useXpHash
                        ? _xpSpatialHash.queryBoxScratch(crab.x - 240, crab.y - 240, crab.x + 240, crab.y + 240, _envOrbScratch)
                        : xpOrbs;
                    for (let o = 0; o < orbCand.length; o++) {
                        const orb = orbCand[o];
                        if (!orb || orb.life <= 0) continue;
                        const odx = orb.x - crab.x;
                        if (Math.abs(odx) > minOrbDist) continue;
                        const ody = orb.y - crab.y;
                        if (Math.abs(ody) > minOrbDist) continue;
                        const dSq = odx * odx + ody * ody;
                        if (dSq < minOrbDistSq) {
                            minOrbDistSq = dSq;
                            minOrbDist = Math.sqrt(dSq);
                            closestOrb = orb;
                        }
                    }
                }

                if (closestOrb) {
                    const targetAngle = Math.atan2(closestOrb.y - crab.y, closestOrb.x - crab.x);
                    crab.targetFacing = targetAngle;
                    crab.facingAngle = targetAngle;
                    crab.isWalking = true;
                    const walkSpeed = 48;
                    crab.vx = Math.cos(targetAngle) * walkSpeed;
                    crab.vy = Math.sin(targetAngle) * walkSpeed;
                    crab.legPhase += dt * 10.0;
                    crab.pincerCycle += dt * 6.0;
                    if (minOrbDist < (crab.radius || 12) + (closestOrb.radius || 6) + 4) {
                        closestOrb.life = 0; // Crab snatches the XP orb!
                    }
                } else {
                    // Periodic wander cycle (guided smoothly by simplex seabed noise)
                    crab.walkTimer -= dt;
                    if (crab.walkTimer <= 0) {
                        crab.isWalking = Math.random() < 0.55;
                        crab.walkTimer = 1.5 + Math.random() * 3.5;
                        if (crab.isWalking) {
                            const nTurn = hasSimplex3D
                                ? simplexNoise3D(crab.x * 0.002, crab.y * 0.002, time * 0.2) * 1.35
                                : (Math.random() - 0.5) * 1.5;
                            crab.targetFacing += nTurn;
                            crab.crawlDir = Math.random() < 0.5 ? 1 : -1;
                        }
                    }

                    // Smooth rotation to target facing
                    let fDiff = normalizeAngle(crab.targetFacing - crab.facingAngle);
                    crab.facingAngle += fDiff * Math.min(1.0, 4.0 * dt);

                    if (crab.isWalking) {
                        const walkSpeed = 38;
                        // Crabs walk sideways! (angle + PI/2 * crawlDir)
                        const moveAngle = crab.facingAngle + (Math.PI / 2) * crab.crawlDir;
                        crab.vx = Math.cos(moveAngle) * walkSpeed;
                        crab.vy = Math.sin(moveAngle) * walkSpeed;
                        crab.legPhase += dt * 8.0;
                        crab.pincerCycle += dt * 3.5;
                    } else {
                        crab.vx *= crabIdleDamp;
                        crab.vy *= crabIdleDamp;
                        crab.pincerCycle += dt * 1.2;
                    }
                }
            }

            // 2. Obstacle Avoidance & Collision for Crabs
            crab.x += crab.vx * dt;
            crab.y += crab.vy * dt;

            const candCrabObs = (typeof getNearbyObstacles === 'function') ? getNearbyObstacles(crab.x, crab.y, crab.radius + 60) : activeObstacles;
            for (let o = 0; o < candCrabObs.length; o++) {
                const obs = candCrabObs[o];
                const col = obs.resolveCircleCollision(crab.x, crab.y, crab.radius);
                if (col) {
                    crab.x += col.nx * col.overlap;
                    crab.y += col.ny * col.overlap;
                    // Turn sideways to steer around the obstacle
                    crab.crawlDir *= -1;
                    crab.targetFacing += Math.PI * 0.4;
                }
            }

            // Arena boundary bounce
            const boundPad = 90;
            if (crab.x < boundPad) { crab.x = boundPad; crab.vx = Math.abs(crab.vx); crab.crawlDir *= -1; }
            if (crab.x > arenaBound - boundPad) { crab.x = arenaBound - boundPad; crab.vx = -Math.abs(crab.vx); crab.crawlDir *= -1; }
            if (crab.y < boundPad) { crab.y = boundPad; crab.vy = Math.abs(crab.vy); crab.crawlDir *= -1; }
            if (crab.y > arenaBound - boundPad) { crab.y = arenaBound - boundPad; crab.vy = -Math.abs(crab.vy); crab.crawlDir *= -1; }
        }

        // Mutual crab-to-crab circle collisions (push-apart separation & scuttle turnaround)
        for (let i = 0; i < envCrabs.length; i++) {
            const c1 = envCrabs[i];
            const r1 = c1.radius || 12;
            for (let j = i + 1; j < envCrabs.length; j++) {
                const c2 = envCrabs[j];
                const r2 = c2.radius || 12;
                const dx = c2.x - c1.x;
                const dy = c2.y - c1.y;
                const minDist = r1 + r2;
                if (Math.abs(dx) < minDist && Math.abs(dy) < minDist) {
                    const distSq = dx * dx + dy * dy;
                    if (distSq > 0.0001 && distSq < minDist * minDist) {
                        const dist = Math.sqrt(distSq);
                        const overlap = (minDist - dist) * 0.5;
                        const nx = dx / dist;
                        const ny = dy / dist;
                        c1.x -= nx * overlap;
                        c1.y -= ny * overlap;
                        c2.x += nx * overlap;
                        c2.y += ny * overlap;
                        c1.crawlDir *= -1;
                        c2.crawlDir *= -1;
                        c1.targetFacing += (Math.random() - 0.5) * 0.8;
                        c2.targetFacing += (Math.random() - 0.5) * 0.8;
                    }
                }
            }
        }
    }

    // =========================================================================
    // 4. UPDATE FAUNA: SQUIDS (Pure Physics: Mantle, Fin, 5 Arms, 2 Tentacles, No AI)
    // =========================================================================
    if (faunaEnabled && faunaSquidsEnabled && typeof updateSquids === 'function') {
        updateSquids(dt, time, arenaBound, activeObstacles);
    }
}

