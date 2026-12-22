/**
 * js/dodgeball/dodgeball_reticle.js
 * Dodgeball cursor tracking, aim raycasting, trajectory dash sampling, and rotating reticle.
 */

var _dbArrowOutScratch0 = [0, 0, 0, 0, 0, 0];
var _dbArrowOutScratch1 = [0, 0, 0, 0, 0, 0];
var _dbArrowFillScratch0 = [0, 0, 0, 0, 0, 0];
var _dbArrowFillScratch1 = [0, 0, 0, 0, 0, 0];
var _dbCursorHiddenState = false;
var _heldItemCursorVariantActive = false;

/**
 * Toggle the item-held console cursor variant when grabbing/releasing grabbable items.
 */
function syncHeldItemCursorVariant(isHeld) {
    _heldItemCursorVariantActive = Boolean(isHeld);
    if (typeof globalThis !== 'undefined') {
        globalThis._heldItemCursorVariantActive = _heldItemCursorVariantActive;
    }
    return _heldItemCursorVariantActive;
}

/**
 * Show or hide the OS/browser system cursor when actively holding a dodgeball in play.
 * Restores the system cursor immediately on throw, death, menu open, or mode exit.
 */
function syncDodgeballSystemCursor(shouldHide) {
    const keepHiddenForCustomCursor = Boolean(typeof globalThis !== 'undefined' && globalThis._advCustomCursorActive);
    const hide = Boolean(shouldHide || keepHiddenForCustomCursor);
    if (_dbCursorHiddenState === hide) return;
    _dbCursorHiddenState = hide;

    if (typeof document === 'undefined' || !document) return;
    const val = hide ? 'none' : '';
    if (document.body && document.body.style) {
        document.body.style.cursor = val;
    }
    const pCanvas = document.getElementById('pixiCanvas');
    if (pCanvas && pCanvas.style) {
        pCanvas.style.cursor = val;
    }
}

function _resolveCursorHueFromArrow(p) {
    if (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.overlayManager
        && typeof rendererPixi.overlayManager._resolveWhaleArrowColorHex === 'function') {
        return rendererPixi.overlayManager._resolveWhaleArrowColorHex(p);
    }
    if (typeof PixiOverlayManager !== 'undefined' && PixiOverlayManager && PixiOverlayManager.prototype
        && typeof PixiOverlayManager.prototype._resolveWhaleArrowColorHex === 'function') {
        return PixiOverlayManager.prototype._resolveWhaleArrowColorHex(p);
    }
    const raw = (p && (p.color || p.bodyColor || p.skinColor)) ? (p.color || p.bodyColor || p.skinColor) : '#1e88e5';
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    if (typeof PixiUtils !== 'undefined' && typeof PixiUtils.hexToNumber === 'function') {
        return PixiUtils.hexToNumber(raw, 0x1e88e5);
    }
    if (typeof raw === 'string') {
        const parsed = parseInt(raw.replace('#', ''), 16);
        if (Number.isFinite(parsed)) return parsed;
    }
    return 0x1e88e5;
}

/**
 * Compute charge tier, projectile launch speed, speedball flag, color, and jiggle amplitude.
 * Green (0..0.50) -> Gray reticle & trajectory, no jiggle.
 * Yellow (0.50..0.80) -> Yellow reticle & trajectory, slight jiggle.
 * Red (0.80..1.0) -> Red reticle & trajectory, 20% stronger jiggle than yellow.
 */
function computeDodgeballChargeTelemetry(rawCharge) {
    const charge = Math.max(0, Math.min(1.0, rawCharge || 0));
    let tier = 'GREEN';
    let projectedSpeed = 920;
    let colorHex = 0x9ca3af;
    let colorCss = '#9ca3af';
    let jiggleAmplitude = 0.0;

    const yellowJiggle = (typeof DODGEBALL_RETICLE_JIGGLE_YELLOW !== 'undefined') ? DODGEBALL_RETICLE_JIGGLE_YELLOW : 2.2;
    const redJiggle = (typeof DODGEBALL_RETICLE_JIGGLE_RED !== 'undefined') ? DODGEBALL_RETICLE_JIGGLE_RED : (yellowJiggle * 1.20);

    if (charge <= 0.50) {
        tier = 'GREEN';
        projectedSpeed = 920;
        colorHex = 0x9ca3af;
        colorCss = '#9ca3af';
        jiggleAmplitude = 0.0;
    } else if (charge <= 0.80) {
        const ratio = (charge - 0.50) / 0.30;
        tier = 'YELLOW';
        projectedSpeed = (920 + ratio * (1500 - 920)) * 1.10;
        colorHex = 0xfacc15;
        colorCss = '#facc15';
        jiggleAmplitude = yellowJiggle;
    } else {
        const ratio = (charge - 0.80) / 0.20;
        tier = 'RED';
        projectedSpeed = (1500 + ratio * (2280 - 1500)) * 1.10;
        colorHex = 0xef4444;
        colorCss = '#ef4444';
        jiggleAmplitude = redJiggle;
    }

    const speedThreshold = (typeof DODGEBALL_SPEEDBALL_THRESHOLD !== 'undefined') ? DODGEBALL_SPEEDBALL_THRESHOLD : 1400;
    const isSpeedBall = (projectedSpeed >= speedThreshold);
    // Air distance under hydrodynamic drag (0.98163^(60*dt), k = 1.11245/s) until touchdown (elev <= 0.15 -> spd = 405.5 px/s)
    const flightRange = Math.max(0, (projectedSpeed - 405.5) / 1.11245);

    return {
        charge,
        tier,
        projectedSpeed,
        isSpeedBall,
        flightRange,
        colorHex,
        colorCss,
        jiggleAmplitude
    };
}

/**
 * Raycasts along a straight direction to find the closest collision surface point for a dodgeball
 * against arena boundaries, solid obstacles, living whales (respecting speedball teammate bypass),
 * and stray dodgeballs (respecting speedball stray-ball bypass).
 * Optionally writes hit normal & bounce restitution scale to optHitOut (zero allocations).
 */
function castDodgeballAimRay(startX, startY, dirX, dirY, maxDist, shooter, optObstacles, optEntities, optBalls, optIsSpeedBall, optHeldBall, optBallRadius, optHitOut) {
    let closestDist = maxDist;
    let hitNx = 0;
    let hitNy = 0;
    let hitBounceScale = 0.85;
    let hitType = 'NONE';

    const isSpeedBall = Boolean(optIsSpeedBall);
    const heldBall = optHeldBall || (shooter && shooter.heldDodgeball) || null;
    const ballR = (typeof optBallRadius === 'number' && optBallRadius >= 0)
        ? optBallRadius
        : (heldBall && heldBall.radius ? heldBall.radius : (typeof DODGEBALL_BASE_RADIUS !== 'undefined' ? DODGEBALL_BASE_RADIUS : 21.0));

    // 1. Arena Boundaries (Gymnasium court walls, accounting for ball bounce inset)
    const arenaW = (typeof ARENA_WIDTH !== 'undefined') ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 2090);
    const arenaH = (typeof ARENA_HEIGHT !== 'undefined') ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 1188);
    const wallInset = ballR > 0 ? (ballR + 8) : 0;
    const minWallX = wallInset;
    const maxWallX = Math.max(wallInset, arenaW - wallInset);
    const minWallY = wallInset;
    const maxWallY = Math.max(wallInset, arenaH - wallInset);

    if (dirX > 1e-6) {
        const t = (maxWallX - startX) / dirX;
        if (t >= 0 && t < closestDist) {
            closestDist = t; hitNx = -1; hitNy = 0; hitBounceScale = 0.85; hitType = 'WALL';
        }
    } else if (dirX < -1e-6) {
        const t = (minWallX - startX) / dirX;
        if (t >= 0 && t < closestDist) {
            closestDist = t; hitNx = 1; hitNy = 0; hitBounceScale = 0.85; hitType = 'WALL';
        }
    }
    if (dirY > 1e-6) {
        const t = (maxWallY - startY) / dirY;
        if (t >= 0 && t < closestDist) {
            closestDist = t; hitNx = 0; hitNy = -1; hitBounceScale = 0.85; hitType = 'WALL';
        }
    } else if (dirY < -1e-6) {
        const t = (minWallY - startY) / dirY;
        if (t >= 0 && t < closestDist) {
            closestDist = t; hitNx = 0; hitNy = 1; hitBounceScale = 0.85; hitType = 'WALL';
        }
    }

    const fnRayCircle = (typeof rayIntersectCircle === 'function') ? rayIntersectCircle : (typeof _rayIntersectCircle === 'function' ? _rayIntersectCircle : null);
    const fnRayOBB = (typeof rayIntersectOBB === 'function') ? rayIntersectOBB : (typeof _rayIntersectOBB === 'function' ? _rayIntersectOBB : null);
    const fnRaySeg = (typeof rayIntersectSegment === 'function') ? rayIntersectSegment : (typeof _rayIntersectSegment === 'function' ? _rayIntersectSegment : null);

    // 2. Solid Obstacles (Boulders & Shipwreck Parts)
    const obsList = optObstacles || ((typeof obstacles !== 'undefined' && Array.isArray(obstacles)) ? obstacles : null);
    if (obsList && obsList.length > 0) {
        for (let i = 0; i < obsList.length; i++) {
            const obs = obsList[i];
            if (!obs) continue;

            const isBox = Boolean(obs.width !== undefined && obs.height !== undefined && obs.angle !== undefined && obs.type !== 'ship_anchor' && (!obs.type || !obs.type.startsWith('boulder')));
            const obsR = (isBox ? Math.max(obs.width, obs.height) * 0.6 : (obs.radius || 50)) + ballR;

            if (Math.abs(obs.x - startX) > closestDist + obsR || Math.abs(obs.y - startY) > closestDist + obsR) continue;

            let tHit = -1;
            if (isBox && fnRayOBB) {
                tHit = fnRayOBB(startX, startY, dirX, dirY, obs.x, obs.y, obs.angle, obs.width + ballR * 2, obs.height + ballR * 2);
                if (tHit >= 0 && tHit < closestDist) {
                    closestDist = tHit;
                    const hx = startX + dirX * tHit - obs.x;
                    const hy = startY + dirY * tHit - obs.y;
                    const cosA = Math.cos(-obs.angle);
                    const sinA = Math.sin(-obs.angle);
                    const lx = hx * cosA - hy * sinA;
                    const ly = hx * sinA + hy * cosA;
                    const halfW = (obs.width * 0.5) + ballR;
                    const halfH = (obs.height * 0.5) + ballR;
                    const lnx = (Math.abs(lx) / Math.max(1, halfW) >= Math.abs(ly) / Math.max(1, halfH)) ? (lx >= 0 ? 1 : -1) : 0;
                    const lny = (lnx === 0) ? (ly >= 0 ? 1 : -1) : 0;
                    const cosW = Math.cos(obs.angle);
                    const sinW = Math.sin(obs.angle);
                    hitNx = lnx * cosW - lny * sinW;
                    hitNy = lnx * sinW + lny * cosW;
                    hitBounceScale = 0.85;
                    hitType = 'OBSTACLE';
                }
            } else if (fnRayCircle) {
                tHit = fnRayCircle(startX, startY, dirX, dirY, obs.x, obs.y, (obs.radius || 50) + ballR);
                if (tHit >= 0 && tHit < closestDist) {
                    closestDist = tHit;
                    const hx = startX + dirX * tHit;
                    const hy = startY + dirY * tHit;
                    const nd = Math.hypot(hx - obs.x, hy - obs.y) || 1;
                    hitNx = (hx - obs.x) / nd;
                    hitNy = (hy - obs.y) / nd;
                    hitBounceScale = 0.85;
                    hitType = 'OBSTACLE';
                }
            }
        }
    }

    // 3. Living Whales (Tusks & Body Spine Segments)
    // Speedballs ignore teammates; normal balls collide with both enemies and teammates.
    const shooterTeam = shooter ? (shooter.team || shooter.jerseyTeam || 0) : 0;
    const whaleList = optEntities || ((typeof entities !== 'undefined' && Array.isArray(entities)) ? entities : ((typeof aliveWhales !== 'undefined' && Array.isArray(aliveWhales)) ? aliveWhales : null));
    if (whaleList && whaleList.length > 0) {
        for (let i = 0; i < whaleList.length; i++) {
            const other = whaleList[i];
            if (!other || other === shooter || other.isDead || other.isMothership) continue;
            const otherTeam = other.team || other.jerseyTeam || 0;
            if (isSpeedBall && shooterTeam !== 0 && otherTeam === shooterTeam) continue;

            if (Math.abs(other.x - startX) > closestDist + 240 + ballR || Math.abs(other.y - startY) > closestDist + 240 + ballR) continue;

            // 3A. Whale Tusk Segment & Tip (including carried ball tip padding)
            if (typeof other.getTuskLine === 'function') {
                const tusk = other.getTuskLine();
                if (tusk && !tusk.isDummy) {
                    if (fnRaySeg) {
                        const tTusk = fnRaySeg(startX, startY, dirX, dirY, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY);
                        if (tTusk >= 0 && tTusk < closestDist) {
                            closestDist = tTusk;
                            const tx = tusk.tipX - tusk.rootX;
                            const ty = tusk.tipY - tusk.rootY;
                            const tLen = Math.hypot(tx, ty) || 1;
                            let nx = -ty / tLen;
                            let ny = tx / tLen;
                            if (nx * dirX + ny * dirY > 0) { nx = -nx; ny = -ny; }
                            hitNx = nx; hitNy = ny;
                            hitBounceScale = 0.70;
                            hitType = 'WHALE';
                        }
                    }
                    if (fnRayCircle) {
                        const tipRad = ballR + (other.heldDodgeball ? ((other.heldDodgeball.radius || 21) + 4) : 11);
                        const tTip = fnRayCircle(startX, startY, dirX, dirY, tusk.tipX, tusk.tipY, tipRad);
                        if (tTip >= 0 && tTip < closestDist) {
                            closestDist = tTip;
                            const hx = startX + dirX * tTip;
                            const hy = startY + dirY * tTip;
                            const nd = Math.hypot(hx - tusk.tipX, hy - tusk.tipY) || 1;
                            hitNx = (hx - tusk.tipX) / nd;
                            hitNy = (hy - tusk.tipY) / nd;
                            hitBounceScale = 0.70;
                            hitType = 'WHALE';
                        }
                    }
                }
            }

            // 3B. Body Spine Segments / Nodes
            const nodes = other.nodes;
            if (nodes && nodes.length > 0 && fnRayCircle) {
                for (let n = 0; n < nodes.length; n++) {
                    const node = nodes[n];
                    if (!node) continue;
                    const nRadius = (node.radius || other.baseWidth || 14) + ballR;
                    if (Math.abs(node.x - startX) > closestDist + nRadius || Math.abs(node.y - startY) > closestDist + nRadius) continue;

                    const tNode = fnRayCircle(startX, startY, dirX, dirY, node.x, node.y, nRadius);
                    if (tNode >= 0 && tNode < closestDist) {
                        closestDist = tNode;
                        const hx = startX + dirX * tNode;
                        const hy = startY + dirY * tNode;
                        const nd = Math.hypot(hx - node.x, hy - node.y) || 1;
                        hitNx = (hx - node.x) / nd;
                        hitNy = (hy - node.y) / nd;
                        hitBounceScale = 0.45;
                        hitType = 'WHALE';
                    }
                }
            }
        }
    }

    // 4. Stray Dodgeballs (Ignored when charged to speedball status)
    if (!isSpeedBall && fnRayCircle) {
        const ballList = optBalls || ((typeof dodgeballs !== 'undefined' && Array.isArray(dodgeballs)) ? dodgeballs : null);
        if (ballList && ballList.length > 0) {
            for (let i = 0; i < ballList.length; i++) {
                const b = ballList[i];
                if (!b || b.isDead || b.active === false || b === heldBall || b.state === 'CARRIED') continue;
                const combR = (b.radius || 21) + ballR;
                if (Math.abs(b.x - startX) > closestDist + combR || Math.abs(b.y - startY) > closestDist + combR) continue;

                const tBall = fnRayCircle(startX, startY, dirX, dirY, b.x, b.y, combR);
                if (tBall >= 0 && tBall < closestDist) {
                    closestDist = tBall;
                    const hx = startX + dirX * tBall;
                    const hy = startY + dirY * tBall;
                    const nd = Math.hypot(hx - b.x, hy - b.y) || 1;
                    hitNx = (hx - b.x) / nd;
                    hitNy = (hy - b.y) / nd;
                    hitBounceScale = 0.75;
                    hitType = 'BALL';
                }
            }
        }
    }

    if (optHitOut) {
        optHitOut.dist = closestDist;
        optHitOut.nx = hitNx;
        optHitOut.ny = hitNy;
        optHitOut.bounceScale = hitBounceScale;
        optHitOut.hitType = hitType;
    }

    return closestDist;
}

/**
 * Trace straight lagged trajectory up to the closest of:
 *   1) wall/obstacle/whale/stray-ball collision (respecting speedball teammate & stray-ball bypass),
 *   2) contact point where the trajectory ray touches the reticle circle (never clipped when off-axis), or
 *   3) ball airborne ground-touchdown distance (405.5 px/s cutoff, zero bounce).
 * Samples halved screen-space dashed line segments (zero allocations).
 */
function _sampleDodgeballTrajectoryDashes(startX, startY, aimAngle, charge, reticleWorldX, reticleWorldY, reticleRadiusWorld, shooter, ball, camX, camY, zoom, dashX1Out, dashY1Out, dashX2Out, dashY2Out) {
    const telem = computeDodgeballChargeTelemetry(charge);
    const ballR = (ball && ball.radius) ? ball.radius : (typeof DODGEBALL_BASE_RADIUS !== 'undefined' ? DODGEBALL_BASE_RADIUS : 21.0);

    const dirX = Math.cos(aimAngle);
    const dirY = Math.sin(aimAngle);
    let maxDesiredRange = Math.max(0, telem.flightRange);

    if (typeof reticleWorldX === 'number' && typeof reticleWorldY === 'number' && reticleRadiusWorld > 0) {
        const fnRayCircle = (typeof rayIntersectCircle === 'function')
            ? rayIntersectCircle
            : (typeof _rayIntersectCircle === 'function' ? _rayIntersectCircle : null);
        if (fnRayCircle) {
            const tReticle = fnRayCircle(startX, startY, dirX, dirY, reticleWorldX, reticleWorldY, reticleRadiusWorld);
            if (tReticle >= 0 && tReticle < maxDesiredRange) {
                maxDesiredRange = tReticle;
            }
        }
    }

    _dbRayHitScratch.hitType = 'NONE';
    const tHit = (maxDesiredRange > 1e-3)
        ? castDodgeballAimRay(
            startX, startY, dirX, dirY, maxDesiredRange,
            shooter, null, null, null,
            telem.isSpeedBall, ball, ballR,
            _dbRayHitScratch
        )
        : 0;

    const collided = (_dbRayHitScratch.hitType !== 'NONE' && tHit < maxDesiredRange - 1e-3);
    const clampedDist = Math.max(0, Math.min(maxDesiredRange, tHit));
    const endWorldX = startX + dirX * clampedDist;
    const endWorldY = startY + dirY * clampedDist;
    const endScreenX = (endWorldX - camX) * zoom;
    const endScreenY = (endWorldY - camY) * zoom;

    const ax = (startX - camX) * zoom;
    const ay = (startY - camY) * zoom;
    const dx = endScreenX - ax;
    const dy = endScreenY - ay;
    const segLen = Math.hypot(dx, dy);

    // Same individual dash size (15px), halved dash count (doubled stride: 15px dash + 41px gap = 56px)
    const dashLenScreen = 15.0;
    const gapLenScreen = 41.0;
    let dashCount = 0;

    if (segLen >= 2.0) {
        const ux = dx / segLen;
        const uy = dy / segLen;
        let walk = 14.0;
        while (walk < segLen - 1.5 && dashCount < _DB_MAX_DASHES) {
            const dashEnd = Math.min(segLen, walk + dashLenScreen);
            if (dashEnd - walk >= 2.0) {
                dashX1Out[dashCount] = ax + ux * walk;
                dashY1Out[dashCount] = ay + uy * walk;
                dashX2Out[dashCount] = ax + ux * dashEnd;
                dashY2Out[dashCount] = ay + uy * dashEnd;
                dashCount++;
            }
            walk += dashLenScreen + gapLenScreen;
        }
    }

    return {
        telem,
        dashCount,
        ptCount: 2,
        bounceCount: 0,
        collided,
        clampedDist,
        firstImpactWorldX: endWorldX,
        firstImpactWorldY: endWorldY,
        endScreenX,
        endScreenY,
        endWorldX,
        endWorldY
    };
}

/**
 * Compute reticle & deflected dashed trajectory telemetry for player whale holding a dodgeball.
 * Also maintains OS system cursor hiding while holding a ball and restores immediately on throw.
 */
function getDodgeballReticleState(camera, ballOrWhale, optViewWidth, optViewHeight) {
    let shooter = null;
    let ball = null;

    if (ballOrWhale) {
        if (ballOrWhale instanceof Dodgeball || (ballOrWhale.radius !== undefined && ballOrWhale.state !== undefined)) {
            ball = ballOrWhale;
            shooter = ball.carrier || ball.thrower || ((typeof player !== 'undefined' && player) ? player : null);
        } else {
            shooter = ballOrWhale;
            ball = shooter.heldDodgeball || null;
        }
    } else {
        shooter = (typeof player !== 'undefined' && player) ? player : null;
        ball = (shooter && shooter.heldDodgeball) ? shooter.heldDodgeball : null;
    }

    if (!shooter || !shooter.isPlayer || shooter.isDead) {
        syncDodgeballSystemCursor(false);
        return null;
    }
    if (typeof dodgeballReticleEnabled !== 'undefined' && !dodgeballReticleEnabled) {
        syncDodgeballSystemCursor(false);
        return null;
    }
    if (typeof mouse === 'undefined' || !mouse) {
        syncDodgeballSystemCursor(false);
        return null;
    }

    // Only appear while actively holding a dodgeball (never frozen after shooting)
    const heldBall = shooter.heldDodgeball || (ball && ball.state === 'CARRIED' && ball.carrier === shooter ? ball : null);
    if (!heldBall) {
        syncDodgeballSystemCursor(false);
        return null;
    }

    // UI/Menu guards for hiding OS cursor
    const isModalBlocking = (typeof isSettingsOpen === 'function' && isSettingsOpen())
        || (typeof isPlacementMode !== 'undefined' && isPlacementMode)
        || (typeof isGameOver !== 'undefined' && isGameOver);

    syncDodgeballSystemCursor(!isModalBlocking);

    const cam = camera || (typeof window !== 'undefined' && window.camera ? window.camera : (typeof globalThis !== 'undefined' && globalThis.camera ? globalThis.camera : null));
    const camX = (cam && cam.x !== undefined) ? cam.x : 0;
    const camY = (cam && cam.y !== undefined) ? cam.y : 0;
    const zoom = (cam && cam.zoom !== undefined) ? cam.zoom : 1.0;

    const charge = Math.max(0, Math.min(1.0, heldBall.spinCharge || 0));
    const telem = computeDodgeballChargeTelemetry(charge);

    const tusk = (typeof shooter.getTuskLine === 'function') ? shooter.getTuskLine() : null;
    const startX = tusk ? tusk.tipX : (shooter.x + Math.cos(shooter.angle) * (shooter.baseWidth || 28));
    const startY = tusk ? tusk.tipY : (shooter.y + Math.sin(shooter.angle) * (shooter.baseWidth || 28));

    const _advInp = (typeof InputManager !== 'undefined' && InputManager && InputManager.state) ? InputManager.state : null;
    const _isAdvMode = Boolean(typeof MovementSystem !== 'undefined' && MovementSystem && MovementSystem.isAdvancedControlMode() && _advInp);
    const _useAdvStickAim = Boolean(_isAdvMode && (_advInp.aimMag || 0) > 0.001);
    const _isAdvGamepad = Boolean(_isAdvMode && _advInp.activeDevice === 'gamepad' && _advInp.connected);

    // Trajectory line wobbles with live rockAngle (0 on green, oscillating up to ±0.05 yellow / ±0.08 red)
    // so the dashed line matches the exact angle the dodgeball will fly when launched.
    const facingAngle = shooter.angle;
    const rockAngle = (typeof heldBall.getAimRockAngle === 'function') ? heldBall.getAimRockAngle() : 0.0;
    const aimAngle = facingAngle + rockAngle;
    const trajectoryAngle = aimAngle;
    const stickAimAngle = _useAdvStickAim ? _advInp.aimAngle : shooter.angle;

    const animElapsed = (heldBall.reticleAnimElapsed !== undefined)
        ? heldBall.reticleAnimElapsed
        : (shooter.dodgeballReticleAnimElapsed || 0.0);
    const spinAngle = (heldBall.reticleSpinAngle !== undefined)
        ? heldBall.reticleSpinAngle
        : (shooter.dodgeballReticleSpinAngle || 0.0);

    let jx = 0.0;
    let jy = 0.0;
    if (telem.jiggleAmplitude > 0) {
        const rate = (telem.tier === 'RED') ? 1.25 : 1.0;
        const t = animElapsed * rate;
        jx = Math.sin(t * 43.0) * telem.jiggleAmplitude * 0.70 + Math.cos(t * 67.0) * telem.jiggleAmplitude * 0.30;
        jy = Math.cos(t * 53.0) * telem.jiggleAmplitude * 0.70 + Math.sin(t * 79.0) * telem.jiggleAmplitude * 0.30;
    }

    const safeZoom = Math.max(0.01, zoom);
    const playerScreenX = (shooter.x - camX) * safeZoom;
    const playerScreenY = (shooter.y - camY) * safeZoom;
    const startScreenX = (startX - camX) * safeZoom;
    const startScreenY = (startY - camY) * safeZoom;

    // Advance reticle snap-back & fade timer deterministically from animElapsed (zero allocation).
    let retDt = 0.0;
    if (shooter._dbAdvReticlePrevElapsed !== undefined && animElapsed >= shooter._dbAdvReticlePrevElapsed) {
        retDt = Math.min(0.1, animElapsed - shooter._dbAdvReticlePrevElapsed);
    }
    shooter._dbAdvReticlePrevElapsed = animElapsed;

    const _hasInputMouseHistory = Boolean(_advInp && _advInp.mouseX !== null);
    const _useAdvSnapFade = Boolean(
        _isAdvMode && (_isAdvGamepad || (_hasInputMouseHistory && typeof InputManager.isMouseAimActive === 'function' && !InputManager.isMouseAimActive()))
    );

    let retScreenX = mouse.x;
    let retScreenY = mouse.y;
    let reticleOpacity = 0.90;

    const viewW = (typeof optViewWidth === 'number' && optViewWidth > 0) ? optViewWidth
        : (cam && typeof cam.width === 'number' && cam.width > 0) ? cam.width
        : (typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth > 0) ? window.innerWidth
        : (typeof width === 'number' && width > 0) ? width
        : 0;
    const viewH = (typeof optViewHeight === 'number' && optViewHeight > 0) ? optViewHeight
        : (cam && typeof cam.height === 'number' && cam.height > 0) ? cam.height
        : (typeof window !== 'undefined' && typeof window.innerHeight === 'number' && window.innerHeight > 0) ? window.innerHeight
        : (typeof height === 'number' && height > 0) ? height
        : 0;
    const reticleRadiusPx = 16.5;
    const shouldClampController = Boolean(_isAdvMode && _isAdvGamepad && viewW > 0 && viewH > 0);
    const clampMargin = Math.max(16, reticleRadiusPx);
    const clampMinX = Math.min(clampMargin, viewW * 0.5);
    const clampMaxX = Math.max(clampMinX, viewW - clampMargin);
    const clampMinY = Math.min(clampMargin, viewH * 0.5);
    const clampMaxY = Math.max(clampMinY, viewH - clampMargin);

    if (_useAdvStickAim) {
        const aimDistWorld = Math.max(120, (telem.flightRange || 340) * Math.min(1.0, _advInp.aimMag || 0.75));
        const aimOffX = Math.cos(stickAimAngle) * aimDistWorld * safeZoom;
        const aimOffY = Math.sin(stickAimAngle) * aimDistWorld * safeZoom;
        retScreenX = startScreenX + aimOffX;
        retScreenY = startScreenY + aimOffY;
        if (shouldClampController) {
            if (retScreenX < clampMinX) retScreenX = clampMinX;
            else if (retScreenX > clampMaxX) retScreenX = clampMaxX;
            if (retScreenY < clampMinY) retScreenY = clampMinY;
            else if (retScreenY > clampMaxY) retScreenY = clampMaxY;
        }
        shooter._dbAdvReticleLastDx = retScreenX - playerScreenX;
        shooter._dbAdvReticleLastDy = retScreenY - playerScreenY;
        shooter._dbAdvReticleBlend = 1.0;
        reticleOpacity = 0.90;
    } else if (_useAdvSnapFade) {
        // Right stick released (or no active mouse aim in Advanced Mode):
        // snap reticle smoothly back into the player and fade away instead of freezing at the mouse cursor.
        const fadeDur = 0.18;
        const prevBlend = (shooter._dbAdvReticleBlend !== undefined) ? shooter._dbAdvReticleBlend : 0.0;
        const step = (retDt > 0) ? (retDt / fadeDur) : (1.0 / 12.0);
        const nextBlend = Math.max(0.0, prevBlend - step);
        shooter._dbAdvReticleBlend = nextBlend;
        const snapEase = nextBlend * nextBlend;
        const lastDx = shooter._dbAdvReticleLastDx || 0.0;
        const lastDy = shooter._dbAdvReticleLastDy || 0.0;
        retScreenX = playerScreenX + lastDx * snapEase;
        retScreenY = playerScreenY + lastDy * snapEase;
        if (shouldClampController) {
            if (retScreenX < clampMinX) retScreenX = clampMinX;
            else if (retScreenX > clampMaxX) retScreenX = clampMaxX;
            if (retScreenY < clampMinY) retScreenY = clampMinY;
            else if (retScreenY > clampMaxY) retScreenY = clampMaxY;
        }
        reticleOpacity = 0.90 * nextBlend;
        if (nextBlend <= 0.001) {
            jx = 0.0;
            jy = 0.0;
        }
    } else {
        shooter._dbAdvReticleLastDx = mouse.x - playerScreenX;
        shooter._dbAdvReticleLastDy = mouse.y - playerScreenY;
        shooter._dbAdvReticleBlend = 1.0;
    }

    let finalCx = retScreenX + jx;
    let finalCy = retScreenY + jy;
    if (shouldClampController) {
        if (finalCx < clampMinX) finalCx = clampMinX;
        else if (finalCx > clampMaxX) finalCx = clampMaxX;
        if (finalCy < clampMinY) finalCy = clampMinY;
        else if (finalCy > clampMaxY) finalCy = clampMaxY;
    }

    // Use un-jiggled reticle position for trajectory clipping so the line never wiggles
    const reticleWorldX = camX + retScreenX / safeZoom;
    const reticleWorldY = camY + retScreenY / safeZoom;
    const reticleRadiusWorld = reticleRadiusPx / safeZoom;

    const sampled = _sampleDodgeballTrajectoryDashes(
        startX, startY,
        trajectoryAngle,
        charge,
        reticleWorldX, reticleWorldY, reticleRadiusWorld,
        shooter, heldBall,
        camX, camY, zoom,
        _dbDashX1, _dbDashY1, _dbDashX2, _dbDashY2
    );

    return {
        isHeld: true,
        hideSystemCursor: !isModalBlocking,
        cx: finalCx,
        cy: finalCy,
        rawMouseX: retScreenX,
        rawMouseY: retScreenY,
        jiggleX: jx,
        jiggleY: jy,
        jiggleAmplitude: telem.jiggleAmplitude,
        spinAngle,
        aimAngle,
        trajectoryAngle,
        stickAimAngle,
        rockAngle,
        charge: telem.charge,
        tier: telem.tier,
        projectedSpeed: telem.projectedSpeed,
        isSpeedBall: telem.isSpeedBall,
        flightRange: telem.flightRange,
        colorHex: telem.colorHex,
        colorCss: telem.colorCss,
        cursorColorHex: _resolveCursorHueFromArrow(shooter),
        fillColorHex: telem.colorHex,
        fillColorCss: telem.colorCss,
        collided: sampled.collided,
        bounceCount: 0,
        ptCount: sampled.ptCount,
        firstImpactWorldX: sampled.firstImpactWorldX,
        firstImpactWorldY: sampled.firstImpactWorldY,
        endScreenX: sampled.endScreenX,
        endScreenY: sampled.endScreenY,
        endWorldX: sampled.endWorldX,
        endWorldY: sampled.endWorldY,
        dashX1: _dbDashX1,
        dashY1: _dbDashY1,
        dashX2: _dbDashX2,
        dashY2: _dbDashY2,
        dashCount: sampled.dashCount,
        trajectoryOpacity: 0.80,
        opacity: reticleOpacity
    };
}

/**
 * Helper to populate a pre-allocated 6-float triangle arrowhead scratch array at arc tip.
 */
function _fillCursorArrowPoly(outPoly, ax, ay, headAngle, tipLen, backLen, halfWidth) {
    const tanAngle = headAngle + Math.PI * 0.5;
    const tx = Math.cos(tanAngle);
    const ty = Math.sin(tanAngle);
    const nx = Math.cos(headAngle);
    const ny = Math.sin(headAngle);

    outPoly[0] = ax + tx * tipLen;
    outPoly[1] = ay + ty * tipLen;
    outPoly[2] = ax - tx * backLen + nx * halfWidth;
    outPoly[3] = ay - ty * backLen + ny * halfWidth;
    outPoly[4] = ax - tx * backLen - nx * halfWidth;
    outPoly[5] = ay - ty * backLen - ny * halfWidth;
}

var _dbReticleSpriteTextures = null;
function _ensureDbReticleSpriteTextures() {
    if (_dbReticleSpriteTextures) return _dbReticleSpriteTextures;
    if (typeof PIXI === 'undefined' || !PIXI.Graphics || typeof PixiUtils === 'undefined' || !PixiUtils.getRenderer()) {
        return null;
    }
    const aaScale = 4;
    const texOpts = (PIXI.SCALE_MODES && PIXI.SCALE_MODES.LINEAR !== undefined) ? { scaleMode: PIXI.SCALE_MODES.LINEAR } : null;
    const logical = 64;
    const cx = logical * 0.5;
    const cy = logical * 0.5;
    const radius = 16.5;
    const arcSpan = Math.PI * 0.72;
    const g = new PIXI.Graphics();

    const ax = cx + Math.cos(arcSpan) * radius;
    const ay = cy + Math.sin(arcSpan) * radius;
    const hasArc = (typeof g.arc === 'function');

    // Pass 1: Black outer outline arc + arrowhead
    g.lineStyle(5.4, 0x000000, 1.0);
    if (hasArc) {
        g.moveTo(cx + radius, cy);
        g.arc(cx, cy, radius, 0, arcSpan);
    }
    g.lineStyle(0);
    g.beginFill(0x000000, 1.0);
    _fillCursorArrowPoly(_dbArrowOutScratch0, ax, ay, arcSpan, 9.8, 5.8, 6.7);
    if (typeof g.drawPolygon === 'function') g.drawPolygon(_dbArrowOutScratch0);
    g.endFill();

    // Pass 2: White interior arc + arrowhead (tinted by colorHex; black outline stays black)
    g.lineStyle(3.0, 0xffffff, 1.0);
    if (hasArc) {
        g.moveTo(cx + radius, cy);
        g.arc(cx, cy, radius, 0, arcSpan);
    }
    g.lineStyle(0);
    g.beginFill(0xffffff, 1.0);
    _fillCursorArrowPoly(_dbArrowFillScratch0, ax, ay, arcSpan, 8.2, 4.8, 5.4);
    if (typeof g.drawPolygon === 'function') g.drawPolygon(_dbArrowFillScratch0);
    g.endFill();

    // Trajectory dash unit matching exact lineStyle outline + interior (centered at 16, 6 inside 32x12)
    const dg = new PIXI.Graphics();
    dg.lineStyle(5.2, 0x000000, 1.0);
    dg.moveTo(4.0, 6.0);
    dg.lineTo(28.0, 6.0);
    dg.lineStyle(2.8, 0xffffff, 1.0);
    dg.moveTo(5.15, 6.0);
    dg.lineTo(26.85, 6.0);

    _dbReticleSpriteTextures = {
        aaScale,
        arc: PixiUtils.bakeGraphicsTexture(g, logical * aaScale, logical * aaScale, 0, 0, aaScale, aaScale, texOpts),
        dash: PixiUtils.bakeGraphicsTexture(dg, 32 * aaScale, 12 * aaScale, 0, 0, aaScale, aaScale, texOpts)
    };
    return _dbReticleSpriteTextures;
}

/**
 * Render Dodgeball Rotating 2-Arc Cursor Reticle & Deflecting Dashed Trajectory in PixiJS WebGL
 */
function renderPixiDodgeballReticle(graphics, camera, optViewWidth, optViewHeight) {
    if (!graphics) return;
    const ret = getDodgeballReticleState(camera, null, optViewWidth, optViewHeight);
    if (!ret) return;

    const alpha = ret.opacity;
    const trajAlpha = (ret.trajectoryOpacity !== undefined) ? ret.trajectoryOpacity : 0.80;
    const colorHex = ret.colorHex;
    const cursorColorHex = (ret.cursorColorHex !== undefined) ? ret.cursorColorHex : colorHex;
    const dx1 = ret.dashX1;
    const dy1 = ret.dashY1;
    const dx2 = ret.dashX2;
    const dy2 = ret.dashY2;
    const dashCount = ret.dashCount || 0;

    const pool = graphics._reticleSpritePool;
    const texPack = pool ? _ensureDbReticleSpriteTextures() : null;
    if (pool && texPack && texPack.arc && texPack.dash && typeof PixiUtils !== 'undefined' && PixiUtils.acquirePooledSprite) {
        const invAA = 1.0 / (texPack.aaScale || 1);
        for (let i = 0; i < dashCount; i++) {
            const vx = dx2[i] - dx1[i];
            const vy = dy2[i] - dy1[i];
            const vLen = Math.hypot(vx, vy);
            if (vLen < 0.5) continue;
            const spDash = PixiUtils.acquirePooledSprite(pool, texPack.dash);
            if (spDash) {
                spDash.position.set((dx1[i] + dx2[i]) * 0.5, (dy1[i] + dy2[i]) * 0.5);
                spDash.rotation = Math.atan2(vy, vx);
                spDash.scale.set((vLen / 21.7) * invAA, invAA);
                spDash.tint = colorHex;
                spDash.alpha = trajAlpha;
            }
        }

        if (alpha > 0.001) {
            const spin = ret.spinAngle || 0;
            const sp0 = PixiUtils.acquirePooledSprite(pool, texPack.arc);
            if (sp0) {
                sp0.position.set(ret.cx, ret.cy);
                sp0.rotation = spin;
                sp0.scale.set(invAA, invAA);
                sp0.tint = cursorColorHex;
                sp0.alpha = alpha;
            }
            const sp1 = PixiUtils.acquirePooledSprite(pool, texPack.arc);
            if (sp1) {
                sp1.position.set(ret.cx, ret.cy);
                sp1.rotation = spin + Math.PI;
                sp1.scale.set(invAA, invAA);
                sp1.tint = cursorColorHex;
                sp1.alpha = alpha;
            }
        }
        return;
    }

    // 1. Clamped Straight Dashed Trajectory Lines at 80% opacity (thin black outline + colored interior)
    if (dashCount > 0) {
        // Pass 1: Thin black border slightly padded around dash tips for full-perimeter outline
        graphics.lineStyle(5.2, 0x000000, trajAlpha);
        for (let i = 0; i < dashCount; i++) {
            const vx = dx2[i] - dx1[i];
            const vy = dy2[i] - dy1[i];
            const vLen = Math.hypot(vx, vy) || 1;
            const padX = (vx / vLen) * 1.15;
            const padY = (vy / vLen) * 1.15;
            graphics.moveTo(dx1[i] - padX, dy1[i] - padY);
            graphics.lineTo(dx2[i] + padX, dy2[i] + padY);
        }

        // Pass 2: Colored interior dash lines (Gray -> Yellow -> Red)
        graphics.lineStyle(2.8, colorHex, trajAlpha);
        for (let i = 0; i < dashCount; i++) {
            graphics.moveTo(dx1[i], dy1[i]);
            graphics.lineTo(dx2[i], dy2[i]);
        }
    }

    // 2. Rotating 2-Curved-Arc Cursor Reticle at (ret.cx, ret.cy) with thin black outline
    if (alpha <= 0.001) return;
    const cx = ret.cx;
    const cy = ret.cy;
    const radius = 16.5;
    const arcSpan = Math.PI * 0.72;
    const spin = ret.spinAngle || 0;
    const hasArc = (typeof graphics.arc === 'function');
    const hasPoly = (typeof graphics.drawPolygon === 'function');

    const baseAng0 = spin;
    const headAng0 = baseAng0 + arcSpan;
    const ax0 = cx + Math.cos(headAng0) * radius;
    const ay0 = cy + Math.sin(headAng0) * radius;

    const baseAng1 = spin + Math.PI;
    const headAng1 = baseAng1 + arcSpan;
    const ax1 = cx + Math.cos(headAng1) * radius;
    const ay1 = cy + Math.sin(headAng1) * radius;

    // Pass 1: Black outer outline arcs + enlarged pointed cursor tips
    graphics.lineStyle(5.4, 0x000000, alpha);
    if (hasArc) {
        graphics.moveTo(cx + Math.cos(baseAng0) * radius, cy + Math.sin(baseAng0) * radius);
        graphics.arc(cx, cy, radius, baseAng0, headAng0);
        graphics.moveTo(cx + Math.cos(baseAng1) * radius, cy + Math.sin(baseAng1) * radius);
        graphics.arc(cx, cy, radius, baseAng1, headAng1);
    }
    graphics.lineStyle(0);
    graphics.beginFill(0x000000, alpha);
    _fillCursorArrowPoly(_dbArrowOutScratch0, ax0, ay0, headAng0, 9.8, 5.8, 6.7);
    _fillCursorArrowPoly(_dbArrowOutScratch1, ax1, ay1, headAng1, 9.8, 5.8, 6.7);
    if (hasPoly) {
        graphics.drawPolygon(_dbArrowOutScratch0);
        graphics.drawPolygon(_dbArrowOutScratch1);
    }
    graphics.endFill();

    // Pass 2: Cursor-hue interior arcs + pointed cursor tips (synced to direction arrow hue)
    graphics.lineStyle(3.0, cursorColorHex, alpha);
    if (hasArc) {
        graphics.moveTo(cx + Math.cos(baseAng0) * radius, cy + Math.sin(baseAng0) * radius);
        graphics.arc(cx, cy, radius, baseAng0, headAng0);
        graphics.moveTo(cx + Math.cos(baseAng1) * radius, cy + Math.sin(baseAng1) * radius);
        graphics.arc(cx, cy, radius, baseAng1, headAng1);
    }
    graphics.lineStyle(0);
    graphics.beginFill(cursorColorHex, alpha);
    _fillCursorArrowPoly(_dbArrowFillScratch0, ax0, ay0, headAng0, 8.2, 4.8, 5.4);
    _fillCursorArrowPoly(_dbArrowFillScratch1, ax1, ay1, headAng1, 8.2, 4.8, 5.4);
    if (hasPoly) {
        graphics.drawPolygon(_dbArrowFillScratch0);
        graphics.drawPolygon(_dbArrowFillScratch1);
    }
    graphics.endFill();
    graphics.lineStyle(0);
}

// Attach reticle methods to Dodgeball prototype
Dodgeball.prototype.getReticleState = function(camera, optViewWidth, optViewHeight) {
    return getDodgeballReticleState(camera, this, optViewWidth, optViewHeight);
};
Dodgeball.prototype.renderPixiReticle = function(graphics, camera, optViewWidth, optViewHeight) {
    renderPixiDodgeballReticle(graphics, camera, optViewWidth, optViewHeight);
};

if (typeof Narwhal !== 'undefined' && Narwhal.prototype) {
    Narwhal.prototype.getDodgeballReticleState = function(camera, optViewWidth, optViewHeight) {
        return getDodgeballReticleState(camera, this, optViewWidth, optViewHeight);
    };
}

const _dbExports = {
    Dodgeball, dodgeballs, spawnDodgeball, updateDodgeballs, resolveBallCollisions,
    renderPixiDodgeballs, renderPixiDodgeballShadows,
    killWhaleWithHeadshot, isWhaleDodgeballProtected, isWhaleFastEnoughToDamage, canWhaleCatchDodgeball,
    spawnDodgeballBot, spawnDodgeballCenterline, startDodgeballCountdown,
    reinstantiateDodgeballRound, updateDodgeballRound,
    updateDodgeballCountdownHUD, updateDodgeballWhalesHUD, controlRandomTeammateBot,
    updateDodgeballControlPrompt, DODGEBALL_PROMPT_FLASH_INTERVAL,
    DODGEBALL_SPEEDBALL_THRESHOLD, DODGEBALL_SPEEDBALL_DROP_THRESHOLD,
    DODGEBALL_STATIONARY_SPEED_THRESHOLD, DODGEBALL_IMPULSE_FACTOR,
    DODGEBALL_YELLOW_ACCURACY_PENALTY, DODGEBALL_RED_ACCURACY_PENALTY,
    DODGEBALL_RETICLE_ROCK_FREQ_YELLOW, DODGEBALL_RETICLE_ROCK_FREQ_RED,
    DODGEBALL_RETICLE_SPIN_SPEED, DODGEBALL_RETICLE_JIGGLE_YELLOW, DODGEBALL_RETICLE_JIGGLE_RED,
    applyDodgeballImpulse, isDodgeballStationary, isWhaleInEnemyDodgeballSide, isBallInEnemyDodgeballSide,
    updateDodgeballTeammateOpacity, onPlayerDodgeballShot, resetDodgeballTeammateOpacity, getDodgeballTeammateAlpha,
    DODGEBALL_COOL_COLORS, DODGEBALL_WARM_COLORS, COOL_COLORS, WARM_COLORS,
    DODGEBALL_CHARGE_HOLD_DURATION, isCoolColor, isWarmColor,
    getDodgeballReticleState, renderPixiDodgeballReticle,
    castDodgeballAimRay, computeDodgeballChargeTelemetry,
    syncDodgeballSystemCursor, syncHeldItemCursorVariant,
    DODGEBALL_COUNTDOWN_RATE, DODGEBALL_RETICLE_MAX_RANGE,
    dodgeballEliminatedTeam1, dodgeballEliminatedTeam2,
    recordDodgeballElimination, getNextEliminatedTeammate, reinstateLastEliminatedTeammate,
    handleDodgeballNewRoundClick
};
if (typeof window !== 'undefined') Object.assign(window, _dbExports);
if (typeof globalThis !== 'undefined') Object.assign(globalThis, _dbExports);
if (typeof module === 'object' && module.exports) module.exports = _dbExports;

