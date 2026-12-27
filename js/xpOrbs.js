// ============================================================================
// XP ORBS & GAMEPLAY LOOP MODULE (js/xpOrbs.js)
// Minecraft-style pulsating XP orbs, corpse burst clumping/spreading,
// tusk-reach mouth attraction, leveling, segment regrowth, and fish hunting
// ============================================================================

var xpOrbs = [];
var deadFishCorpses = [];
var fishRespawnQueue = [];
var crabRespawnQueue = [];
var ambientOrbSpawnTimer = 0;
var MAX_NATURAL_XP_ORBS = 40;

var _orbDampLastD60 = -1, _orbClumpDamp = 0.91, _orbSpreadDamp = 0.95, _orbDriftDamp = 0.96;

// Diverse randomized orb shapes
var XP_SHAPES = ['circle', 'oval', 'square', 'octagon', 'hexagon', 'rhombus', 'trapezoid'];

// Pre-allocated zero-churn scratch pools
var _orbQueryScratch = [];
var _faunaQueryScratch = [];
var _xpPolyPool = [];
var _xpPolyPoolIdx = 0;

function _getXpPolyScratch(len) {
    var arr = _xpPolyPool[_xpPolyPoolIdx];
    if (!arr) {
        arr = new Array(len);
        _xpPolyPool[_xpPolyPoolIdx] = arr;
    } else if (arr.length !== len) {
        arr.length = len;
    }
    _xpPolyPoolIdx++;
    return arr;
}

/**
 * Calculates XP orb count for a severed part / full corpse based on consumed XP
 * and percentage of body represented by the segment:
 * - If a whale has eaten less than 10 orbs, then it drops 10 orbs.
 * - Once it has eaten more than 10, it drops that amount.
 * - Severed segments release their proportional fraction of that total amount.
 */
/**
 * Calculates total XP dropped by a whale upon death:
 * - Level 1 whales drop 10 XP by default.
 * - Each level after 1 drops 10% more XP per subsequent level (compounding 10%).
 *   Level 1: 10, Level 2: 11, Level 3: 12, Level 4: 13, Level 5: 15, etc.
 * - Whales no longer drop XP based on how many orbs they've consumed.
 */
function calculateWhaleDeathXp(levelOrWhale) {
    if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return 0;
    var lvl = 1;
    if (typeof levelOrWhale === 'object' && levelOrWhale !== null) {
        lvl = (typeof levelOrWhale.level === 'number') ? levelOrWhale.level : 1;
    } else if (typeof levelOrWhale === 'number') {
        lvl = levelOrWhale;
    }
    lvl = Math.max(1, Math.floor(lvl));
    var xp = 10;
    for (var i = 1; i < lvl; i++) {
        xp = xp * 1.10;
    }
    return Math.round(xp);
}

/**
 * Calculates XP orbs released by a severed whale segment:
 * - Level 1 whales drop 10 XP by default; each subsequent level drops 10% more XP.
 * - Severed segments release their proportional fraction of that total amount.
 */
function calculateSeveredPartXpOrbs(sourceWhaleOrLevel, severedNodesCount, totalWhaleNodes) {
    if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return 0;
    var deathOrbs = calculateWhaleDeathXp(sourceWhaleOrLevel);
    var totalNodes = Math.max(1, totalWhaleNodes || 8);
    var severedNodes = (severedNodesCount !== undefined && severedNodesCount !== null) ? severedNodesCount : totalNodes;
    var fraction = Math.max(0.0, Math.min(1.0, severedNodes / totalNodes));
    var rawOrbs = deathOrbs * fraction;
    var orbCount = Math.round(rawOrbs);
    return Math.max(0, orbCount);
}

/**
 * Calculates XP drop for fauna (fish and crabs):
 * All fauna drops 5 XP base, plus 1 more XP for each level over 1 of the killer whale.
 */
function calculateFaunaXpOrbs(killerWhale) {
    var baseFaunaXp = 5;
    var killerLevel = (killerWhale && typeof killerWhale.level === 'number') ? killerWhale.level : 1;
    var bonus = Math.max(0, killerLevel - 1);
    return baseFaunaXp + bonus;
}

/**
 * XpOrb entity representing pulsating Minecraft-style experience orbs.
 * Features 7 diverse random shapes, rapid hue pulsation, 5s slain / 20s natural lifespans,
 * and smooth fade-out animation.
 */
class XpOrb {
    constructor(x, y, vx = 0, vy = 0, value = 1, isFromCorpse = false, shapeType = null) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.value = value;
        this.isFromCorpse = Boolean(isFromCorpse);
        this.radius = 5.5 + Math.random() * 1.5;
        this.pulsePhase = Math.random() * Math.PI * 2;
        this.pulseSpeed = 12 + Math.random() * 6; // Rapid hue pulsation

        // XP orbs from segments/slain entities now last 8s; naturally spawned XP lasts 20s
        this.life = isFromCorpse ? 8.0 : 20.0;
        this.maxLife = this.life;
        this.isNatural = !isFromCorpse;
        this.alpha = 1.0;

        // Diverse shape variety
        this.shapeType = shapeType || XP_SHAPES[Math.floor(Math.random() * XP_SHAPES.length)];
        this.rotation = Math.random() * Math.PI * 2;
        this.rotSpeed = (Math.random() - 0.5) * 2.5;

        // Corpse burst animation state:
        this.clumpTimer = isFromCorpse ? 0.75 : 0;
        this.targetCentroidX = x;
        this.targetCentroidY = y;
        this.spreadTimer = isFromCorpse ? 1.35 : 0;
        this.isAttracted = false;
    }

    update(dt) {
        this.life -= dt;
        this.pulsePhase += this.pulseSpeed * dt;
        this.rotation += this.rotSpeed * dt;

        // Slowly fades away when within 5 seconds of ending
        this.alpha = (this.life < 5.0) ? Math.max(0, this.life / 5.0) : 1.0;

        var d60 = (dt || 0.016) * 60;
        if (this.clumpTimer > 0) {
            // Clump together towards the centroid of the corpse
            this.clumpTimer -= dt;
            var cdx = this.targetCentroidX - this.x;
            var cdy = this.targetCentroidY - this.y;
            var cd = Math.sqrt(cdx * cdx + cdy * cdy);
            if (cd > 6) {
                this.vx += (cdx / cd) * 95 * dt;
                this.vy += (cdy / cd) * 95 * dt;
            }
            if (d60 !== _orbDampLastD60) {
                _orbDampLastD60 = d60;
                _orbClumpDamp = Math.pow(0.91, d60);
                _orbSpreadDamp = Math.pow(0.95, d60);
                _orbDriftDamp = Math.pow(0.96, d60);
            }
            var clumpDamp = _orbClumpDamp;
            this.vx *= clumpDamp;
            this.vy *= clumpDamp;
        } else if (this.spreadTimer > 0) {
            // Spread around naturally until there is no shape left
            this.spreadTimer -= dt;
            if (d60 !== _orbDampLastD60) {
                _orbDampLastD60 = d60;
                _orbClumpDamp = Math.pow(0.91, d60);
                _orbSpreadDamp = Math.pow(0.95, d60);
                _orbDriftDamp = Math.pow(0.96, d60);
            }
            var spreadDamp = _orbSpreadDamp;
            this.vx *= spreadDamp;
            this.vy *= spreadDamp;
        } else if (!this.isAttracted) {
            // Ambient gentle water drift & subtle sinusoidal sway
            if (d60 !== _orbDampLastD60) {
                _orbDampLastD60 = d60;
                _orbClumpDamp = Math.pow(0.91, d60);
                _orbSpreadDamp = Math.pow(0.95, d60);
                _orbDriftDamp = Math.pow(0.96, d60);
            }
            var driftDamp = _orbDriftDamp;
            this.vx *= driftDamp;
            this.vy *= driftDamp;
            this.vx += Math.cos(this.pulsePhase * 0.4) * 1.5 * dt;
            this.vy += Math.sin(this.pulsePhase * 0.4) * 1.5 * dt;
        }

        this.x += this.vx * dt;
        this.y += this.vy * dt;

        // Arena boundary containment
        var pad = 35;
        var arenaSize = (typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400;
        if (this.x < pad) { this.x = pad; this.vx = Math.abs(this.vx) * 0.5; }
        else if (this.x > arenaSize - pad) { this.x = arenaSize - pad; this.vx = -Math.abs(this.vx) * 0.5; }
        if (this.y < pad) { this.y = pad; this.vy = Math.abs(this.vy) * 0.5; }
        else if (this.y > arenaSize - pad) { this.y = arenaSize - pad; this.vy = -Math.abs(this.vy) * 0.5; }

        this.isAttracted = false; // Reset flag each frame
    }
}

/**
 * Spawns an initial burst of XP orbs along the nodes of a ragdoll corpse or severed part,
 * taking its rough shape before slowly clumping together and spreading around.
 */
function spawnRagdollBurstXpOrbs(nodes, orbCount) {
    if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return;
    if (!nodes || nodes.length === 0 || orbCount <= 0) return;

    var sumX = 0, sumY = 0;
    for (var i = 0; i < nodes.length; i++) {
        sumX += nodes[i].x;
        sumY += nodes[i].y;
    }
    var centroidX = sumX / nodes.length;
    var centroidY = sumY / nodes.length;

    for (var o = 0; o < orbCount; o++) {
        var t = (orbCount <= 1) ? 0.5 : (o / (orbCount - 1));
        var nodeIdx = Math.min(nodes.length - 1, Math.floor(t * (nodes.length - 1)));
        var node = nodes[nodeIdx];

        // Spawns initially along the nodes of the corpse to take its rough shape
        var sx = node.x + (Math.random() - 0.5) * 8;
        var sy = node.y + (Math.random() - 0.5) * 8;

        var angle = Math.random() * Math.PI * 2;
        var speed = 30 + Math.random() * 50;
        var vx = Math.cos(angle) * speed + (node.vx || 0) * 0.25;
        var vy = Math.sin(angle) * speed + (node.vy || 0) * 0.25;

        var orb = new XpOrb(sx, sy, vx, vy, 1, true);
        orb.targetCentroidX = centroidX;
        orb.targetCentroidY = centroidY;
        orb.clumpTimer = 0.85;
        orb.spreadTimer = 1.4;
        xpOrbs.push(orb);
    }
}

/**
 * Spawns 3 XP orbs from a killed fish corpse along its spine.
 */
function spawnFishBurstXpOrbs(spine) {
    if (!spine || spine.length === 0) return;

    var sumX = 0, sumY = 0;
    for (var i = 0; i < spine.length; i++) {
        sumX += spine[i].x;
        sumY += spine[i].y;
    }
    var centroidX = sumX / spine.length;
    var centroidY = sumY / spine.length;

    // 3 orbs distributed along head (0), middle (2), and tail (4)
    var sampleIndices = [0, Math.floor(spine.length * 0.5), Math.max(0, spine.length - 1)];
    for (var o = 0; o < 3; o++) {
        var sIdx = sampleIndices[o % sampleIndices.length];
        var node = spine[sIdx] || spine[0];

        var sx = node.x + (Math.random() - 0.5) * 6;
        var sy = node.y + (Math.random() - 0.5) * 6;

        var angle = Math.random() * Math.PI * 2;
        var speed = 25 + Math.random() * 45;
        var vx = Math.cos(angle) * speed;
        var vy = Math.sin(angle) * speed;

        var orb = new XpOrb(sx, sy, vx, vy, 1, true);
        orb.targetCentroidX = centroidX;
        orb.targetCentroidY = centroidY;
        orb.clumpTimer = 0.75;
        orb.spreadTimer = 1.35;
        xpOrbs.push(orb);
    }
}

/**
 * Spawns natural ambient XP orbs across the arena in low quantities.
 */
function spawnAmbientNaturalXpOrbs(count) {
    if (typeof currentMode !== 'undefined' && (currentMode === 'DODGEBALL' || currentMode === 'ARENA')) return;
    count = count || 1;
    var pad = 180;
    var arenaSize = (typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400;

    for (var i = 0; i < count; i++) {
        var rx = pad + Math.random() * (arenaSize - pad * 2);
        var ry = pad + Math.random() * (arenaSize - pad * 2);
        var angle = Math.random() * Math.PI * 2;
        var speed = 8 + Math.random() * 15;
        var orb = new XpOrb(rx, ry, Math.cos(angle) * speed, Math.sin(angle) * speed, 1, false);
        xpOrbs.push(orb);
    }
}


/**
 * Routes collected XP orb(s) to a whale with strict Milestone 1 priority:
 *  - Priority 1: Restore HP to damaged remaining segments and flippers first (toward 100 HP)
 *  - Priority 2: Once all remaining parts are at 100 HP, regrow severed flippers & lost segments
 *  - Priority 3: Otherwise advance normal level XP progress
 */
function routeXpOrbToWhale(whale, orb) {
    if (!whale || whale.isDead) return false;
    if (typeof whale.consumeXpOrb === 'function') {
        var count = (orb && orb.value > 1) ? Math.floor(orb.value) : 1;
        var consumedAny = false;
        for (var c = 0; c < count; c++) {
            if (whale.consumeXpOrb()) consumedAny = true;
        }
        return consumedAny;
    }
    return false;
}

/**
 * Main update routine for all active XP orbs:
 * - Natural ambient replenishment
 * - Movement and clumping/spreading physics
 * - Attraction towards whale mouths when within tusk reach
 * - Collection, segment regrowth, and level progress
 */
function updateXpOrbs(dt) {
    // XP is removed in dodgeball and arena modes
    if (typeof currentMode !== 'undefined' && (currentMode === 'DODGEBALL' || currentMode === 'ARENA')) {
        if (xpOrbs.length > 0) xpOrbs.length = 0;
        return;
    }

    // 1. Natural ambient spawning (rate doubled: 1.75s interval, up to 40 max)
    ambientOrbSpawnTimer += dt;
    if (ambientOrbSpawnTimer >= 1.75) {
        ambientOrbSpawnTimer = 0;
        var naturalCount = 0;
        for (var n = 0; n < xpOrbs.length; n++) {
            if (xpOrbs[n].isNatural && xpOrbs[n].life > 0) naturalCount++;
        }
        if (naturalCount < MAX_NATURAL_XP_ORBS) {
            spawnAmbientNaturalXpOrbs(1);
        }
    }

    // 2. Dead fish corpse animation & burst
    updateDeadFishCorpses(dt);

    // 2b. Fish, crab & squid respawn queue update
    updateFishRespawns(dt);
    updateCrabRespawns(dt);
    if (typeof updateSquidRespawns === 'function') {
        updateSquidRespawns(dt);
    }

    // 3. Tusk-reach attraction & mouth collection
    var whales = (typeof entities !== 'undefined') ? entities : [];
    var writeIdx = 0;
    var activeSquids = (typeof envSquids !== 'undefined' && envSquids && envSquids.length > 0) ? envSquids : null;
    var hasConsumers = (whales.length > 0 || activeSquids !== null);
    var useOrbHash = (typeof _xpSpatialHash !== 'undefined' && xpOrbs.length > 12 && hasConsumers);
    if (useOrbHash) _xpSpatialHash.clear();

    for (var i = 0; i < xpOrbs.length; i++) {
        var orb = xpOrbs[i];
        orb.update(dt);
        if (orb.life <= 0) continue;
        xpOrbs[writeIdx++] = orb;
        if (useOrbHash) _xpSpatialHash.insert(orb, orb.x, orb.y);
    }
    xpOrbs.length = writeIdx;

    if (writeIdx > 0 && hasConsumers) {
        var anyConsumed = false;
        if (useOrbHash) {
            for (var w = 0; w < whales.length; w++) {
                var whale = whales[w];
                if (!whale || whale.isDead) continue;

                var head = (whale.nodes && whale.nodes[0]) ? whale.nodes[0] : whale;
                var mouthX = head.x;
                var mouthY = head.y;
                var reachDist = (whale.tuskLength || 42) + (head.radius || 14) + 18;
                var reachDistSq = reachDist * reachDist;
                var collectRadius = (head.radius || 14) + 8;

                var candOrbs = _xpSpatialHash.queryBoxScratch(mouthX - reachDist, mouthY - reachDist, mouthX + reachDist, mouthY + reachDist, _orbQueryScratch);
                for (var oi = 0; oi < candOrbs.length; oi++) {
                    var orb = candOrbs[oi];
                    if (!orb || orb.life <= 0) continue;

                    var dx = mouthX - orb.x;
                    if (Math.abs(dx) > reachDist) continue;
                    var dy = mouthY - orb.y;
                    if (Math.abs(dy) > reachDist) continue;
                    var dSq = dx * dx + dy * dy;
                    if (dSq > reachDistSq) continue;
                    var d = Math.sqrt(dSq);

                    orb.isAttracted = true;
                    var pullSpeed = Math.min(750, 380 + (1.0 - d / reachDist) * 450);
                    if (d > 0.001) {
                        orb.vx += (dx / d) * pullSpeed * dt;
                        orb.vy += (dy / d) * pullSpeed * dt;
                    }

                    if (d <= collectRadius) {
                        orb.life = 0;
                        anyConsumed = true;
                        routeXpOrbToWhale(whale, orb);
                        if (whale.isPlayer && typeof sfx !== 'undefined' && sfx && typeof sfx.playXpCollect === 'function') {
                            sfx.playXpCollect();
                        }
                    }
                }
            }
            if (activeSquids) {
                for (var sqi = 0; sqi < activeSquids.length; sqi++) {
                    var sq = activeSquids[sqi];
                    if (!sq || sq.isDead || sq.isPlayer) continue;
                    var sqSc = sq.scale || 1.0;
                    var sqMouthX = sq.x;
                    var sqMouthY = sq.y;
                    if (typeof sq.getOralBasePosition === 'function') {
                        var sqBase = sq.getOralBasePosition();
                        sqMouthX = sqBase.x;
                        sqMouthY = sqBase.y;
                    }
                    var sqReach = 62 * sqSc;
                    var sqReachSq = sqReach * sqReach;
                    var sqCollectR = (sq.radius || 16) + 14 * sqSc;
                    var sqCandOrbs = _xpSpatialHash.queryBoxScratch(sqMouthX - sqReach, sqMouthY - sqReach, sqMouthX + sqReach, sqMouthY + sqReach, _orbQueryScratch);
                    for (var soi = 0; soi < sqCandOrbs.length; soi++) {
                        var sorb = sqCandOrbs[soi];
                        if (!sorb || sorb.life <= 0) continue;
                        var sdx = sqMouthX - sorb.x;
                        if (sdx > sqReach || sdx < -sqReach) continue;
                        var sdy = sqMouthY - sorb.y;
                        if (sdy > sqReach || sdy < -sqReach) continue;
                        var sdSq = sdx * sdx + sdy * sdy;
                        if (sdSq > sqReachSq) continue;
                        var sd = Math.sqrt(sdSq);
                        sorb.isAttracted = true;
                        var sqPull = Math.min(750, 380 + (1.0 - sd / sqReach) * 450);
                        if (sd > 0.001) {
                            sorb.vx += (sdx / sd) * sqPull * dt;
                            sorb.vy += (sdy / sd) * sqPull * dt;
                        }
                        if (sd <= sqCollectR) {
                            sorb.life = 0;
                            anyConsumed = true;
                            if (typeof sq.consumeXpOrb === 'function') sq.consumeXpOrb();
                        }
                    }
                }
            }
        } else {
            for (var i = 0; i < writeIdx; i++) {
                var orb = xpOrbs[i];
                if (!orb || orb.life <= 0) continue;
                for (var w = 0; w < whales.length; w++) {
                    var whale = whales[w];
                    if (!whale || whale.isDead) continue;

                    var head = (whale.nodes && whale.nodes[0]) ? whale.nodes[0] : whale;
                    var mouthX = head.x;
                    var mouthY = head.y;
                    var reachDist = (whale.tuskLength || 42) + (head.radius || 14) + 18;
                    var dx = mouthX - orb.x;
                    if (Math.abs(dx) > reachDist) continue;
                    var dy = mouthY - orb.y;
                    if (Math.abs(dy) > reachDist) continue;
                    var dSq = dx * dx + dy * dy;
                    if (dSq > reachDist * reachDist) continue;
                    var d = Math.sqrt(dSq);

                    orb.isAttracted = true;
                    var pullSpeed = Math.min(750, 380 + (1.0 - d / reachDist) * 450);
                    if (d > 0.001) {
                        orb.vx += (dx / d) * pullSpeed * dt;
                        orb.vy += (dy / d) * pullSpeed * dt;
                    }

                    if (d <= (head.radius || 14) + 8) {
                        orb.life = 0;
                        anyConsumed = true;
                        routeXpOrbToWhale(whale, orb);
                        if (whale.isPlayer && typeof sfx !== 'undefined' && sfx && typeof sfx.playXpCollect === 'function') {
                            sfx.playXpCollect();
                        }
                        break;
                    }
                }
                if (activeSquids && orb.life > 0) {
                    for (var sqj = 0; sqj < activeSquids.length; sqj++) {
                        var sq2 = activeSquids[sqj];
                        if (!sq2 || sq2.isDead || sq2.isPlayer) continue;
                        var sq2Sc = sq2.scale || 1.0;
                        var sq2Mx = sq2.x;
                        var sq2My = sq2.y;
                        if (typeof sq2.getOralBasePosition === 'function') {
                            var sq2Base = sq2.getOralBasePosition();
                            sq2Mx = sq2Base.x;
                            sq2My = sq2Base.y;
                        }
                        var sq2Reach = 62 * sq2Sc;
                        var s2dx = sq2Mx - orb.x;
                        if (s2dx > sq2Reach || s2dx < -sq2Reach) continue;
                        var s2dy = sq2My - orb.y;
                        if (s2dy > sq2Reach || s2dy < -sq2Reach) continue;
                        var s2dSq = s2dx * s2dx + s2dy * s2dy;
                        if (s2dSq > sq2Reach * sq2Reach) continue;
                        var s2d = Math.sqrt(s2dSq);
                        orb.isAttracted = true;
                        var sq2Pull = Math.min(750, 380 + (1.0 - s2d / sq2Reach) * 450);
                        if (s2d > 0.001) {
                            orb.vx += (s2dx / s2d) * sq2Pull * dt;
                            orb.vy += (s2dy / s2d) * sq2Pull * dt;
                        }
                        if (s2d <= (sq2.radius || 16) + 14 * sq2Sc) {
                            orb.life = 0;
                            anyConsumed = true;
                            if (typeof sq2.consumeXpOrb === 'function') sq2.consumeXpOrb();
                            break;
                        }
                    }
                }
            }
        }

        if (anyConsumed) {
            var compIdx = 0;
            for (var k = 0; k < xpOrbs.length; k++) {
                var keepOrb = xpOrbs[k];
                if (keepOrb && keepOrb.life > 0) xpOrbs[compIdx++] = keepOrb;
            }
            xpOrbs.length = compIdx;
        }
    }
}

// Pre-calculated unit geometry templates for diverse XP orb shapes (zero trigonometry inside tick loop)
var XP_SHAPE_TEMPLATES = {
    oval: (function() {
        var pts = [];
        for (var i = 0; i < 8; i++) {
            var a = i * Math.PI * 0.25;
            pts.push(Math.cos(a) * 1.3, Math.sin(a) * 0.75);
        }
        return pts;
    })(),
    square: [-0.85, -0.85, 0.85, -0.85, 0.85, 0.85, -0.85, 0.85],
    octagon: (function() {
        var pts = [];
        for (var i = 0; i < 8; i++) {
            var a = i * Math.PI * 0.25 + Math.PI * 0.125;
            pts.push(Math.cos(a) * 1.05, Math.sin(a) * 1.05);
        }
        return pts;
    })(),
    hexagon: (function() {
        var pts = [];
        for (var i = 0; i < 6; i++) {
            var a = i * Math.PI / 3;
            pts.push(Math.cos(a) * 1.05, Math.sin(a) * 1.05);
        }
        return pts;
    })(),
    rhombus: [0, -1.2, 0.85, 0, 0, 1.2, -0.85, 0],
    trapezoid: [-0.5, -0.75, 0.5, -0.75, 1.0, 0.75, -1.0, 0.75]
};

/**
 * Helper to compute transformed polygon points for PixiJS WebGL graphics.
 * Returns an independent point array per shape so PixiJS graphics batches do not share or corrupt geometry.
 */
function getPixiShapePolygon(ox, oy, cos, sin, shape, sz) {
    var tpl = XP_SHAPE_TEMPLATES[shape];
    if (!tpl) return null; // Circle uses native graphics.drawCircle

    var len = tpl.length;
    var pts = _getXpPolyScratch(len);
    for (var j = 0; j < len; j += 2) {
        var lx = tpl[j] * sz;
        var ly = tpl[j + 1] * sz;
        pts[j] = ox + lx * cos - ly * sin;
        pts[j + 1] = oy + lx * sin + ly * cos;
    }
    return pts;
}

function _xpOrbsHexToNum(val, defHex) {
    if (typeof val === 'number') return val;
    if (typeof val === 'string' && val.charCodeAt(0) === 35 && val.length === 7) {
        return parseInt(val.substring(1), 16);
    }
    return defHex;
}

/**
 * High-performance WebGL renderer for XP Orbs & Dead Fish Corpses using PixiJS.
 * Draws 7 diverse shape types (circle, oval, square, octagon, hexagon, rhombus, trapezoid)
 * with rapid hue shifts, ambient glow halos, smooth fading, and tumbling fish corpses.
 */
var _xpAtlasTextures = null;

function _ensureXpAtlasTextures() {
    if (_xpAtlasTextures || typeof PIXI === 'undefined' || !PIXI.Graphics) return _xpAtlasTextures;
    var renderer = (typeof PixiUtils !== 'undefined' && PixiUtils && typeof PixiUtils.getRenderer === 'function')
        ? PixiUtils.getRenderer()
        : null;
    if (!renderer || typeof renderer.render !== 'function' || !PIXI.RenderTexture) return null;
    try {
        var cellSize = 32;
        var cols = 8;
        var g = new PIXI.Graphics();
        for (var i = 0; i < XP_SHAPES.length; i++) {
            var shape = XP_SHAPES[i];
            var cx = i * cellSize + 16;
            var cy = 16;
            g.lineStyle(0);
            g.beginFill(0xffffff, 0.25);
            g.drawCircle(cx, cy, 14);
            g.endFill();

            g.beginFill(0xffffff, 1.0);
            if (shape === 'circle') {
                g.drawCircle(cx, cy, 9.5);
            } else {
                var poly = getPixiShapePolygon(cx, cy, 1, 0, shape, 9.5);
                if (poly) g.drawPolygon(poly);
                else g.drawCircle(cx, cy, 9.5);
            }
            g.endFill();

            g.beginFill(0xffffff, 0.85);
            g.drawCircle(cx - 1.8, cy - 2.0, 2.8);
            g.endFill();
        }

        var rt = PIXI.RenderTexture.create({ width: cellSize * cols, height: cellSize, resolution: 1 });
        renderer.render(g, { renderTexture: rt, clear: true });
        g.destroy();

        var map = {};
        for (var s = 0; s < XP_SHAPES.length; s++) {
            map[XP_SHAPES[s]] = new PIXI.Texture(rt.baseTexture, new PIXI.Rectangle(s * cellSize, 0, cellSize, cellSize));
        }
        _xpAtlasTextures = map;
        return _xpAtlasTextures;
    } catch (e) {
        return null;
    }
}

function renderPixiXpOrbs(graphics, camera, width, height) {
    if (!graphics) return;
    graphics.clear();
    graphics.visible = true;
    _xpPolyPoolIdx = 0;

    var pad = 90;
    var camX = (camera && camera.x !== undefined) ? camera.x : 0;
    var camY = (camera && camera.y !== undefined) ? camera.y : 0;
    var viewW = width || 1920;
    var viewH = height || 1080;
    var viewL = camX - pad;
    var viewR = camX + viewW + pad;
    var viewT = camY - pad;
    var viewB = camY + viewH + pad;
    var hexToNum = _xpOrbsHexToNum;

    // 1. Render Tumbling Dead Fish Corpses
    if (typeof deadFishCorpses !== 'undefined' && deadFishCorpses && deadFishCorpses.length > 0) {
        for (var c = 0; c < deadFishCorpses.length; c++) {
            var fc = deadFishCorpses[c];
            if (!fc || fc.x < viewL || fc.x > viewR || fc.y < viewT || fc.y > viewB) continue;

            var alpha = Math.max(0.12, Math.min(1.0, fc.life / 0.35));
            var pal = fc.palette || {};
            var bodyCol = hexToNum(pal.body, 0x0284c7);
            var headCol = hexToNum(pal.head, 0x38bdf8);

            if (fc.spine && fc.spine.length > 0) {
                for (var s = fc.spine.length - 1; s >= 0; s--) {
                    var sn = fc.spine[s];
                    var col = (s === 0) ? headCol : bodyCol;
                    var rad = (sn.radius || 6) * (0.8 + 0.2 * alpha);
                    graphics.lineStyle(0);
                    graphics.beginFill(col, alpha * 0.88);
                    graphics.drawCircle(sn.x, sn.y, rad);
                    graphics.endFill();
                }
            } else {
                graphics.lineStyle(0);
                graphics.beginFill(bodyCol, alpha * 0.88);
                graphics.drawCircle(fc.x, fc.y, 8);
                graphics.endFill();
                graphics.beginFill(headCol, alpha * 0.95);
                graphics.drawCircle(fc.x + Math.cos(fc.angle || 0) * 4, fc.y + Math.sin(fc.angle || 0) * 4, 5.5);
                graphics.endFill();
            }
        }
    }

    // 2. Render Pulsating XP Orbs: Single-Draw-Call ParticleContainer when attached to scene graph,
    // with zero-alloc PIXI.Graphics fallback for standalone/headless unit tests.
    var canBatch = Boolean(graphics.parent && typeof PIXI !== 'undefined' && typeof PIXI.ParticleContainer === 'function');
    var atlas = canBatch ? _ensureXpAtlasTextures() : null;
    if (canBatch && atlas) {
        if (!graphics._xpBatchContainer) {
            graphics._xpBatchContainer = new PIXI.ParticleContainer(512, {
                position: true,
                scale: true,
                rotation: true,
                alpha: true,
                tint: true,
                uvs: true
            });
            graphics._xpSpritePool = [];
            graphics.parent.addChild(graphics._xpBatchContainer);
        }
        var batch = graphics._xpBatchContainer;
        var pool = graphics._xpSpritePool;
        var activeCount = 0;

        if (typeof xpOrbs !== 'undefined' && xpOrbs && xpOrbs.length > 0) {
            for (var i = 0; i < xpOrbs.length; i++) {
                var orb = xpOrbs[i];
                if (!orb || orb.life <= 0) continue;
                if (orb.x < viewL || orb.x > viewR || orb.y < viewT || orb.y > viewB) continue;

                var t = (Math.sin(orb.pulsePhase) + 1) * 0.5;
                var tintCol = (t < 0.33) ? 0x22c55e : ((t < 0.66) ? 0x84cc16 : 0xeab308);
                var sz = orb.radius * (0.88 + 0.22 * Math.sin(orb.pulsePhase * 1.25));
                var orbAlpha = (orb.life < 5.0) ? Math.max(0.02, orb.life / 5.0) : 1.0;

                var sp = pool[activeCount];
                if (!sp) {
                    sp = new PIXI.Sprite(atlas.circle);
                    sp.anchor.set(0.5, 0.5);
                    batch.addChild(sp);
                    pool.push(sp);
                }
                sp.texture = atlas[orb.shapeType] || atlas.circle;
                sp.visible = true;
                sp.position.set(orb.x, orb.y);
                sp.rotation = orb.rotation || 0;
                var sc = sz / 9.5;
                sp.scale.set(sc, sc);
                sp.tint = tintCol;
                sp.alpha = orbAlpha;
                activeCount++;
            }
        }
        for (var h = activeCount; h < pool.length; h++) {
            pool[h].visible = false;
            pool[h].alpha = 0;
        }
        return;
    }

    if (typeof xpOrbs !== 'undefined' && xpOrbs && xpOrbs.length > 0) {
        for (var i = 0; i < xpOrbs.length; i++) {
            var orb = xpOrbs[i];
            if (!orb || orb.life <= 0) continue;
            if (orb.x < viewL || orb.x > viewR || orb.y < viewT || orb.y > viewB) continue;

            // Rapid hue pulsation (matching concept art: emerald, lime, yellow)
            var t = (Math.sin(orb.pulsePhase) + 1) * 0.5;
            var outerColor, innerColor, coreColor;

            if (t < 0.33) {
                outerColor = 0x15803d; innerColor = 0x22c55e; coreColor = 0x86efac;
            } else if (t < 0.66) {
                outerColor = 0x4d7c0f; innerColor = 0x84cc16; coreColor = 0xbef264;
            } else {
                outerColor = 0xa16207; innerColor = 0xeab308; coreColor = 0xfef08a;
            }

            var sz = orb.radius * (0.88 + 0.22 * Math.sin(orb.pulsePhase * 1.25));
            var alpha = (orb.life < 5.0) ? Math.max(0.02, orb.life / 5.0) : 1.0;

            var ox = orb.x;
            var oy = orb.y;
            var cos = Math.cos(orb.rotation || 0);
            var sin = Math.sin(orb.rotation || 0);

            // Floor Shadow under XP orb
            graphics.lineStyle(0);
            graphics.beginFill(0x031424, 0.38 * alpha);
            graphics.drawCircle(ox + 5, oy + 7, sz * 0.95);
            graphics.endFill();

            // Soft outer ambient halo glow
            graphics.beginFill(innerColor, 0.28 * alpha);
            graphics.drawCircle(ox, oy, sz * 1.6);
            graphics.endFill();

            // Outer diverse shape
            var outerPoly = getPixiShapePolygon(ox, oy, cos, sin, orb.shapeType, sz * 1.05);
            graphics.beginFill(outerColor, 0.95 * alpha);
            if (outerPoly) {
                graphics.drawPolygon(outerPoly);
            } else {
                graphics.drawCircle(ox, oy, sz * 1.05);
            }
            graphics.endFill();

            // Inner bright pulsating shape
            var innerPoly = getPixiShapePolygon(ox, oy, cos, sin, orb.shapeType, sz * 0.72);
            graphics.beginFill(innerColor, 1.0 * alpha);
            if (innerPoly) {
                graphics.drawPolygon(innerPoly);
            } else {
                graphics.drawCircle(ox, oy, sz * 0.72);
            }
            graphics.endFill();

            // Core bright highlight
            graphics.beginFill(coreColor, 1.0 * alpha);
            var coreX = ox - (sz * 0.16) * cos + (sz * 0.2) * sin;
            var coreY = oy - (sz * 0.16) * sin - (sz * 0.2) * cos;
            graphics.drawCircle(coreX, coreY, sz * 0.3);
            graphics.endFill();
        }
    }
}

// Global exports
if (typeof window !== 'undefined') {
    window.XpOrb = XpOrb;
    window.xpOrbs = xpOrbs;
    window.XP_SHAPES = XP_SHAPES;
    window.deadFishCorpses = deadFishCorpses;
    window.fishRespawnQueue = fishRespawnQueue;
    window.crabRespawnQueue = crabRespawnQueue;
    window.calculateWhaleDeathXp = calculateWhaleDeathXp;
    window.calculateSeveredPartXpOrbs = calculateSeveredPartXpOrbs;
    window.calculateFaunaXpOrbs = calculateFaunaXpOrbs;
    window.spawnRagdollBurstXpOrbs = spawnRagdollBurstXpOrbs;
    window.spawnFishBurstXpOrbs = spawnFishBurstXpOrbs;
    window.spawnAmbientNaturalXpOrbs = spawnAmbientNaturalXpOrbs;
    window.routeXpOrbToWhale = routeXpOrbToWhale;
    window.updateXpOrbs = updateXpOrbs;
    window.renderPixiXpOrbs = renderPixiXpOrbs;
}
if (typeof global !== 'undefined') {
    global.XpOrb = XpOrb;
    global.xpOrbs = xpOrbs;
    global.XP_SHAPES = XP_SHAPES;
    global.deadFishCorpses = deadFishCorpses;
    global.fishRespawnQueue = fishRespawnQueue;
    global.crabRespawnQueue = crabRespawnQueue;
    global.calculateWhaleDeathXp = calculateWhaleDeathXp;
    global.calculateSeveredPartXpOrbs = calculateSeveredPartXpOrbs;
    global.calculateFaunaXpOrbs = calculateFaunaXpOrbs;
    global.spawnRagdollBurstXpOrbs = spawnRagdollBurstXpOrbs;
    global.spawnFishBurstXpOrbs = spawnFishBurstXpOrbs;
    global.spawnAmbientNaturalXpOrbs = spawnAmbientNaturalXpOrbs;
    global.routeXpOrbToWhale = routeXpOrbToWhale;
    global.updateXpOrbs = updateXpOrbs;
    global.renderPixiXpOrbs = renderPixiXpOrbs;
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        XpOrb: XpOrb,
        XP_SHAPES: XP_SHAPES,
        calculateWhaleDeathXp: calculateWhaleDeathXp,
        calculateSeveredPartXpOrbs: calculateSeveredPartXpOrbs,
        calculateFaunaXpOrbs: calculateFaunaXpOrbs,
        spawnRagdollBurstXpOrbs: spawnRagdollBurstXpOrbs,
        spawnFishBurstXpOrbs: spawnFishBurstXpOrbs,
        routeXpOrbToWhale: routeXpOrbToWhale,
        updateXpOrbs: updateXpOrbs,
        renderPixiXpOrbs: renderPixiXpOrbs
    };
}
