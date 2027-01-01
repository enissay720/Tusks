/**
 * js/grabbable/item_ruby_wand.js
 * Ruby Wand held item, 250ms 5-stage wind-up animation, sinusoidal ruby teardrop projectile,
 * shield/armor/flesh ruby decals, impact clouds/hearts, and inLove ambient/shatter FX.
 *
 * 100% Pure PixiJS WebGL — zero Canvas 2D calls, zero-alloc hot loops.
 */
(function (root) {
    'use strict';

    const RUBY_WAND_CONFIG = {
        baseRadius: 12,
        baseLength: 48,
        gripRatio: 0.22,
        restOutwardAngle: 0.28,
        mass: 0.72,
        maxShots: 2,
        windupDuration: 0.25,
        aimEaseDuration: 0.18,
        aimFollowRate: 22.0,
        restReturnRate: 11.0,
        cooldownDuration: 0.14,
        shaftHoldMin: 0.30,
        shaftHoldMax: 0.50,
        projectileSpeed: 760,
        projectileLife: 1.85,
        projectileRadius: 10,
        waveAmp: 17,
        waveFreq: 15.5,
        knockbackSpeed: 165,
        inLoveDuration: 15.0
    };

    const _rubyPolyScratch = [];
    const _rubyProjectiles = [];
    const _rubyFxList = [];
    const _rubyFlipPosScratch = { x: 0, y: 0, sockX: 0, sockY: 0, angle: 0 };
    const _rubyTuskHitScratch = { x: 0, y: 0 };
    const _rubyLineScratch = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 1, dirY: 0, length: 48, radius: 12 };

    function _getGrabbableBase() {
        return (typeof GrabbableItem === 'function')
            ? GrabbableItem
            : (root && typeof root.GrabbableItem === 'function' ? root.GrabbableItem : null);
    }

    function _getItemsList() {
        if (typeof grabbableItems !== 'undefined' && Array.isArray(grabbableItems)) return grabbableItems;
        if (root && Array.isArray(root.grabbableItems)) return root.grabbableItems;
        return null;
    }

    const _normalizeAng = normalizeAngle;

    function _darken(hex, dk) {
        if (dk >= 0.995) return hex;
        return adjustHexColor(hex, dk);
    }

    // Zero-allocation polygon tracer (avoids PixiJS v7 drawPolygon array-reference aliasing!)
    function _tracePoly(g, pts) {
        const len = pts.length;
        if (len < 6) return;
        g.moveTo(pts[0], pts[1]);
        for (let i = 2; i < len; i += 2) {
            g.lineTo(pts[i], pts[i + 1]);
        }
        g.closePath();
    }

    function _drawHeartPoly(g, cx, cy, size, rot, fillCol, alpha, rimCol, rimW) {
        const cosR = Math.cos(rot);
        const sinR = Math.sin(rot);
        const s = size / 16;
        const yOff = 2.45 * s;
        const steps = 12;
        if (rimW > 0 && rimCol !== undefined) g.lineStyle(rimW, rimCol, alpha);
        else g.lineStyle(0);
        g.beginFill(fillCol, alpha);
        for (let i = 0; i < steps; i++) {
            const t = (i / steps) * Math.PI * 2;
            const hx = 16 * Math.pow(Math.sin(t), 3) * s;
            const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * s - yOff;
            const px = cx + hx * cosR - hy * sinR;
            const py = cy + hx * sinR + hy * cosR;
            if (i === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
        }
        g.closePath();
        g.endFill();
    }

    function _drawWigglyLine(g, cx, cy, ang, len, amp, col, alpha, width) {
        const ux = Math.cos(ang), uy = Math.sin(ang);
        const nx = -uy, ny = ux;
        g.lineStyle(width, col, alpha);
        const segs = 5;
        for (let i = 0; i <= segs; i++) {
            const f = i / segs;
            const along = (f - 0.5) * len;
            const wave = Math.sin(f * Math.PI * 2.5) * amp;
            const px = cx + ux * along + nx * wave;
            const py = cy + uy * along + ny * wave;
            if (i === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
        }
    }

    function _spawnRubyFx(kind, x, y, vx, vy, size, life, angle) {
        if (_rubyFxList.length > 260) _rubyFxList.shift();
        _rubyFxList.push({
            kind,
            x,
            y,
            vx: vx || 0,
            vy: vy || 0,
            size: size || 6,
            life: life || 0.5,
            maxLife: life || 0.5,
            angle: angle || 0,
            spin: (Math.random() - 0.5) * 3.8,
            seed: Math.random()
        });
    }

    function spawnRubyImpactFX(x, y, dirX, dirY) {
        // Pink/reddish clouds (Image 3)
        for (let i = 0; i < 6; i++) {
            const a = Math.random() * Math.PI * 2;
            const spd = 25 + Math.random() * 85;
            _spawnRubyFx('cloud', x + Math.cos(a) * 6, y + Math.sin(a) * 6, Math.cos(a) * spd - dirX * 20, Math.sin(a) * spd - dirY * 20, 9 + Math.random() * 9, 0.42 + Math.random() * 0.25, a);
        }
        // Cloudy coral/pinkish hearts bursting outward (Image 3)
        for (let i = 0; i < 3; i++) {
            const a = Math.atan2(-dirY, -dirX) + (Math.random() - 0.5) * 2.4;
            const spd = 55 + Math.random() * 95;
            _spawnRubyFx('heart_soft', x, y, Math.cos(a) * spd, Math.sin(a) * spd, 6.5 + Math.random() * 4.0, 0.52 + Math.random() * 0.25, a + Math.PI * 0.5);
        }
        // Ruby impact shard flecks
        for (let i = 0; i < 6; i++) {
            const a = Math.atan2(-dirY, -dirX) + (Math.random() - 0.5) * 2.1;
            const spd = 90 + Math.random() * 145;
            _spawnRubyFx('shard', x, y, Math.cos(a) * spd, Math.sin(a) * spd, 3.8 + Math.random() * 3.0, 0.30 + Math.random() * 0.16, a);
        }
    }

    function spawnInLoveAmbientFX(whale) {
        if (!whale || !whale.nodes || whale.nodes.length === 0) return;
        const idx = Math.floor(Math.random() * Math.min(whale.nodes.length, 4));
        const nd = whale.nodes[idx] || whale;
        const a = Math.random() * Math.PI * 2;
        const r = (nd.radius || 16) * (0.65 + Math.random() * 0.55);
        const px = nd.x + Math.cos(a) * r;
        const py = nd.y + Math.sin(a) * r;
        const roll = Math.random();
        if (roll < 0.30) {
            _spawnRubyFx('heart_love', px, py, Math.cos(a) * 24, Math.sin(a) * 24 - 22, 5.5 + Math.random() * 4.5, 0.65 + Math.random() * 0.35, (Math.random() - 0.5) * 0.5);
        } else if (roll < 0.56) {
            _spawnRubyFx('wisp', px, py, Math.cos(a) * 32, Math.sin(a) * 32 - 14, 11 + Math.random() * 8, 0.45 + Math.random() * 0.25, a);
        } else if (roll < 0.80) {
            _spawnRubyFx('dot', px, py, Math.cos(a) * 30, Math.sin(a) * 30 - 16, 2.4 + Math.random() * 2.4, 0.45 + Math.random() * 0.28, 0);
        } else {
            _spawnRubyFx('dash', px, py, Math.cos(a) * 48, Math.sin(a) * 48 - 10, 5.5 + Math.random() * 4.5, 0.32 + Math.random() * 0.16, a);
        }
    }

    function spawnHeartEyeShatterFX(whale, crackChipOnly = false) {
        if (!whale || !whale.nodes || whale.nodes.length === 0) return;
        const head = whale.nodes[0];
        const ang = (head.angle !== undefined) ? head.angle : (whale.angle || 0);
        const cosA = Math.cos(ang), sinA = Math.sin(ang);
        const nx = -sinA, ny = cosA;
        const bw = whale.baseWidth || 27.8;
        const eyeFwd = whale.isRobo ? bw * 0.16 : bw * 0.22;
        const eyeSide = whale.isRobo ? bw * 0.34 : bw * 0.36;
        const baseVx = (whale.vx || 0) * 0.25;
        const baseVy = (whale.vy || 0) * 0.25;
        for (let s = -1; s <= 1; s += 2) {
            const ex = head.x + cosA * eyeFwd + nx * (eyeSide * s);
            const ey = head.y + sinA * eyeFwd + ny * (eyeSide * s);
            if (crackChipOnly) {
                for (let k = 0; k < 3; k++) {
                    const a = ang + s * 0.8 + (Math.random() - 0.5) * 1.8;
                    const spd = 28 + Math.random() * 52;
                    _spawnRubyFx('shard', ex, ey, baseVx + Math.cos(a) * spd, baseVy + Math.sin(a) * spd, 2.0 + Math.random() * 1.8, 0.26 + Math.random() * 0.14, a);
                }
                continue;
            }
            // Crisp expanding shatter ring at each eye socket
            _spawnRubyFx('shatter_ring', ex, ey, baseVx * 0.4, baseVy * 0.4, Math.max(8, bw * 0.34), 0.30, ang);
            // Larger tumbling heart-chunk fragments (visibly split heart pieces)
            for (let c = 0; c < 4; c++) {
                const a = ang + (c / 4) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
                const spd = 48 + Math.random() * 88;
                _spawnRubyFx('heart_chunk', ex + Math.cos(a) * 2.2, ey + Math.sin(a) * 2.2, baseVx + Math.cos(a) * spd, baseVy + Math.sin(a) * spd, 3.6 + Math.random() * 2.4, 0.62 + Math.random() * 0.30, a);
            }
            // Sharp crimson crystal shards bursting outward
            for (let k = 0; k < 8; k++) {
                const a = ang + (Math.random() - 0.5) * Math.PI * 2;
                const spd = 75 + Math.random() * 135;
                _spawnRubyFx('shard', ex, ey, baseVx + Math.cos(a) * spd, baseVy + Math.sin(a) * spd, 2.6 + Math.random() * 3.0, 0.48 + Math.random() * 0.28, a);
            }
            // Fine red crumble dots & soft pink puffs
            for (let d = 0; d < 5; d++) {
                const a = Math.random() * Math.PI * 2;
                const spd = 25 + Math.random() * 75;
                _spawnRubyFx('dot', ex, ey, baseVx + Math.cos(a) * spd, baseVy + Math.sin(a) * spd, 1.5 + Math.random() * 1.6, 0.42 + Math.random() * 0.26, 0);
            }
            for (let p = 0; p < 2; p++) {
                const a = Math.random() * Math.PI * 2;
                const spd = 18 + Math.random() * 38;
                _spawnRubyFx('cloud', ex, ey, baseVx + Math.cos(a) * spd, baseVy + Math.sin(a) * spd, 4.5 + Math.random() * 3.5, 0.36 + Math.random() * 0.20, a);
            }
        }
        if (!crackChipOnly && typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
            sfx.playClashAt(head.x, head.y, 0.42);
        }
    }

    function getRubyAimAngle(shooter) {
        if (!shooter) return 0;
        if (shooter.isPlayer) {
            const inp = (typeof InputManager !== 'undefined' && InputManager && InputManager.state) ? InputManager.state : null;
            if (inp && inp.activeDevice === 'gamepad' && inp.connected && (inp.aimMag || 0) > 0.1) {
                return Math.atan2(inp.aimY, inp.aimX);
            }
            if (typeof screenToWorldCursor === 'function' && inp && Number.isFinite(inp.mouseX) && Number.isFinite(inp.mouseY)) {
                const wc = screenToWorldCursor(inp.mouseX, inp.mouseY);
                if (wc && Number.isFinite(wc.x) && Number.isFinite(wc.y) && Math.hypot(wc.x - shooter.x, wc.y - shooter.y) > 4) {
                    return Math.atan2(wc.y - shooter.y, wc.x - shooter.x);
                }
            }
            if (typeof mouse !== 'undefined' && typeof camera !== 'undefined') {
                const zoom = (typeof getActiveZoom === 'function') ? getActiveZoom() : 1.0;
                const screenW = (typeof viewportWidth !== 'undefined' ? viewportWidth : (typeof canvas !== 'undefined' && canvas ? canvas.width : 1280));
                const screenH = (typeof viewportHeight !== 'undefined' ? viewportHeight : (typeof canvas !== 'undefined' && canvas ? canvas.height : 720));
                const wx = (typeof mouse.worldX === 'number' && Number.isFinite(mouse.worldX))
                    ? mouse.worldX
                    : (camera.x + (mouse.x - screenW * 0.5) / Math.max(0.1, zoom) + screenW * 0.5);
                const wy = (typeof mouse.worldY === 'number' && Number.isFinite(mouse.worldY))
                    ? mouse.worldY
                    : (camera.y + (mouse.y - screenH * 0.5) / Math.max(0.1, zoom) + screenH * 0.5);
                if (Math.hypot(wx - shooter.x, wy - shooter.y) > 4) {
                    return Math.atan2(wy - shooter.y, wx - shooter.x);
                }
            }
        }
        if (typeof shooter._rubyLeadAimAngle === 'number' && Number.isFinite(shooter._rubyLeadAimAngle)) {
            return shooter._rubyLeadAimAngle;
        }
        if (shooter.aiTarget && !shooter.aiTarget.isDead) {
            return Math.atan2(shooter.aiTarget.y - shooter.y, shooter.aiTarget.x - shooter.x);
        }
        return shooter.angle || 0;
    }

    class RubyProjectile {
        constructor(x, y, angle, shooter) {
            this.x = x;
            this.y = y;
            this.baseX = x;
            this.baseY = y;
            this.dirX = Math.cos(angle);
            this.dirY = Math.sin(angle);
            this.normX = -this.dirY;
            this.normY = this.dirX;
            this.angle = angle;
            this.speed = RUBY_WAND_CONFIG.projectileSpeed;
            this.vx = this.dirX * this.speed;
            this.vy = this.dirY * this.speed;
            this.radius = RUBY_WAND_CONFIG.projectileRadius;
            this.shooter = shooter || null;
            this.life = RUBY_WAND_CONFIG.projectileLife;
            this.age = 0;
            this.phase = Math.random() * Math.PI * 2;
            this.waveSign = (Math.random() < 0.5) ? 1 : -1;
            this.fxAccum = 0;
            this.isDead = false;
        }

        _isInvincible(whale) {
            if (!whale) return true;
            if (whale.invulnTimer > 0 || whale.hitGraceTimer > 0 || whale.protectionTimer > 0) return true;
            if (whale.isPlayer) {
                if (typeof cheatInvincible !== 'undefined' && cheatInvincible) return true;
                if (typeof isSettingsOpen === 'function' && isSettingsOpen()) return true;
                if (typeof isPlacementMode !== 'undefined' && isPlacementMode) return true;
            }
            return false;
        }

        _checkTuskHit(whale) {
            if (!whale || whale.isDead || typeof whale.getTuskLine !== 'function') return null;
            const tusk = whale.getTuskLine();
            if (!tusk || tusk.isDummy) return null;
            const rx = (tusk.rootX !== undefined) ? tusk.rootX : tusk.tipX;
            const ry = (tusk.rootY !== undefined) ? tusk.rootY : tusk.tipY;
            const dx = tusk.tipX - rx;
            const dy = tusk.tipY - ry;
            const l2 = dx * dx + dy * dy;
            if (l2 < 1e-4) return null;
            let t = ((this.x - rx) * dx + (this.y - ry) * dy) / l2;
            if (t < 0) t = 0;
            else if (t > 1) t = 1;
            const cx = rx + dx * t;
            const cy = ry + dy * t;
            const halfW = Math.max(3.0, (tusk.baseWidth || whale.baseWidth || 26) * 0.16 * (1.0 - t * 0.5));
            const hitR = this.radius + halfW;
            const ddx = this.x - cx;
            const ddy = this.y - cy;
            if (ddx * ddx + ddy * ddy <= hitR * hitR) {
                _rubyTuskHitScratch.x = cx;
                _rubyTuskHitScratch.y = cy;
                return _rubyTuskHitScratch;
            }
            return null;
        }

        _checkShieldHit(whale) {
            if (!whale || whale.isDead) return null;
            const shd = (typeof _getActiveBlockingShield === 'function')
                ? _getActiveBlockingShield(whale)
                : ((whale.isShieldRaised && whale.heldShield && !whale.heldShield.isBroken && !whale.heldShield.isDead) ? whale.heldShield : null);
            if (!shd || typeof getShieldSegmentLine !== 'function') return null;
            const line = getShieldSegmentLine(shd);
            if (!line) return null;
            const dx = line.tipX - line.rootX;
            const dy = line.tipY - line.rootY;
            const l2 = dx * dx + dy * dy;
            if (l2 < 1e-4) return null;
            let t = ((this.x - line.rootX) * dx + (this.y - line.rootY) * dy) / l2;
            if (t < 0) t = 0;
            else if (t > 1) t = 1;
            const cx = line.rootX + dx * t;
            const cy = line.rootY + dy * t;
            const hitR = this.radius + (line.thickness || 12) * 0.65;
            const ddx = this.x - cx;
            const ddy = this.y - cy;
            if (ddx * ddx + ddy * ddy <= hitR * hitR) {
                return { shield: shd, x: cx, y: cy };
            }
            return null;
        }

        update(dt) {
            if (this.isDead) return;
            this.life -= dt;
            this.age += dt;
            if (this.life <= 0) {
                this.isDead = true;
                return;
            }

            // Advance center ray + smooth sinusoidal S-curve wave (Image 3 trajectory)
            const prevX = this.x;
            const prevY = this.y;
            this.baseX += this.dirX * this.speed * dt;
            this.baseY += this.dirY * this.speed * dt;
            const ramp = Math.min(1.0, this.age / 0.14);
            const waveOff = Math.sin(this.age * RUBY_WAND_CONFIG.waveFreq + this.phase) * RUBY_WAND_CONFIG.waveAmp * ramp * this.waveSign;
            this.x = this.baseX + this.normX * waveOff;
            this.y = this.baseY + this.normY * waveOff;
            this.vx = (this.x - prevX) / Math.max(0.001, dt);
            this.vy = (this.y - prevY) / Math.max(0.001, dt);
            this.angle = Math.atan2(this.vy, this.vx);

            // Trailing squiggly wisps & soft pinkish hearts (Image 3)
            this.fxAccum += dt;
            if (this.fxAccum >= 0.038) {
                this.fxAccum = 0;
                const backX = this.x - Math.cos(this.angle) * 8;
                const backY = this.y - Math.sin(this.angle) * 8;
                if (Math.random() < 0.58) {
                    _spawnRubyFx('wisp', backX + (Math.random() - 0.5) * 8, backY + (Math.random() - 0.5) * 8, -this.dirX * 35, -this.dirY * 35, 11 + Math.random() * 6, 0.32, this.angle + (Math.random() - 0.5) * 0.5);
                } else {
                    _spawnRubyFx('heart_soft', backX + (Math.random() - 0.5) * 10, backY + (Math.random() - 0.5) * 10, -this.dirX * 28, -this.dirY * 28 - 10, 5.2 + Math.random() * 3.0, 0.42, this.angle + Math.PI * 0.5);
                }
            }

            // Solid obstacle collision
            if (typeof obstacles !== 'undefined' && obstacles && obstacles.length > 0) {
                const cand = (typeof getNearbyObstacles === 'function') ? getNearbyObstacles(this.x, this.y, this.radius + 50) : obstacles;
                for (let i = 0; i < cand.length; i++) {
                    const obs = cand[i];
                    if (obs && !obs.isDead && typeof obs.resolveCircleCollision === 'function') {
                        const hit = obs.resolveCircleCollision(this.x, this.y, this.radius * 0.7);
                        if (hit) {
                            spawnRubyImpactFX(this.x, this.y, this.dirX, this.dirY);
                            if (typeof sfx !== 'undefined' && sfx && typeof sfx.playBodyBumpAt === 'function') {
                                sfx.playBodyBumpAt(this.x, this.y, 0.5);
                            }
                            this.isDead = true;
                            return;
                        }
                    }
                }
            }

            // Whale & raised shield collision
            const ents = (typeof entities !== 'undefined' && Array.isArray(entities)) ? entities : null;
            if (!ents) return;
            for (let i = 0; i < ents.length; i++) {
                const w = ents[i];
                if (!w || w.isDead || w === this.shooter || w.isSquid) continue;
                if (typeof areInLoveProtected === 'function' && areInLoveProtected(this.shooter, w)) continue;
                const bdx = w.x - this.x;
                const bdy = w.y - this.y;
                if (Math.abs(bdx) > 340 || Math.abs(bdy) > 340) continue;

                // Shield check first (blocks bolt & puts fading ruby decal on shield!)
                const shdHit = this._checkShieldHit(w);
                if (shdHit) {
                    if (typeof shdHit.shield.applyRubyDecal === 'function') {
                        shdHit.shield.applyRubyDecal(shdHit.x, shdHit.y);
                    }
                    if (!this._isInvincible(w)) {
                        const kb = RUBY_WAND_CONFIG.knockbackSpeed * 0.70;
                        w.vx = (w.vx || 0) + this.dirX * kb;
                        w.vy = (w.vy || 0) + this.dirY * kb;
                    }
                    spawnRubyImpactFX(shdHit.x, shdHit.y, this.dirX, this.dirY);
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
                        sfx.playClashAt(shdHit.x, shdHit.y, 0.55);
                    }
                    this.isDead = true;
                    return;
                }

                // Tusk collision check (collides with enemy tusk, knocks back & applies inLove!)
                const tuskHit = this._checkTuskHit(w);
                if (tuskHit) {
                    if (!this._isInvincible(w)) {
                        const kb = RUBY_WAND_CONFIG.knockbackSpeed;
                        w.vx = (w.vx || 0) + this.dirX * kb;
                        w.vy = (w.vy || 0) + this.dirY * kb;
                        if (typeof w.applyInLove === 'function') {
                            w.applyInLove(this.shooter, RUBY_WAND_CONFIG.inLoveDuration);
                        }
                    }
                    spawnRubyImpactFX(tuskHit.x, tuskHit.y, this.dirX, this.dirY);
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
                        sfx.playClashAt(tuskHit.x, tuskHit.y, 0.62);
                    }
                    this.isDead = true;
                    return;
                }

                // Segment body / armor hit check
                if (!w.nodes || w.nodes.length === 0) continue;
                for (let ni = 0; ni < w.nodes.length; ni++) {
                    const nd = w.nodes[ni];
                    const r = (nd.radius || 14) + this.radius;
                    const dx = this.x - nd.x;
                    if (Math.abs(dx) >= r) continue;
                    const dy = this.y - nd.y;
                    if (Math.abs(dy) >= r) continue;
                    if (dx * dx + dy * dy <= r * r) {
                        if (this._isInvincible(w)) {
                            spawnRubyImpactFX(this.x, this.y, this.dirX, this.dirY);
                            this.isDead = true;
                            return;
                        }
                        // Slight knockback
                        const kb = RUBY_WAND_CONFIG.knockbackSpeed;
                        w.vx = (w.vx || 0) + this.dirX * kb;
                        w.vy = (w.vy || 0) + this.dirY * kb;
                        // Ruby decal on hit armor or bare flesh segment (same fade timing as ink!)
                        if (typeof w.applyRubyDecal === 'function') {
                            w.applyRubyDecal(ni, this.x, this.y);
                        }
                        // Apply inLove effect (15s) on both armored & bare whales!
                        if (typeof w.applyInLove === 'function') {
                            w.applyInLove(this.shooter, RUBY_WAND_CONFIG.inLoveDuration);
                        }
                        spawnRubyImpactFX(this.x, this.y, this.dirX, this.dirY);
                        if (typeof sfx !== 'undefined' && sfx && typeof sfx.playBodyBumpAt === 'function') {
                            sfx.playBodyBumpAt(this.x, this.y, 0.65);
                        }
                        this.isDead = true;
                        return;
                    }
                }
            }
        }
    }

    function _createRubyWandItemClass() {
        const Base = _getGrabbableBase();
        if (!Base) return null;

        class RubyWandItem extends Base {
            constructor(x = 0, y = 0) {
                super(x, y, {
                    typeId: 'ruby_wand',
                    category: 'wand',
                    isRubyWand: true,
                    isWeapon: false,
                    isShield: false,
                    isTrident: false,
                    radius: RUBY_WAND_CONFIG.baseRadius,
                    baseMass: RUBY_WAND_CONFIG.mass
                });
                this.typeId = 'ruby_wand';
                this.category = 'wand';
                this.isRubyWand = true;
                this.isWeapon = false;
                this.isShield = false;
                this.isTrident = false;
                this.maxShots = RUBY_WAND_CONFIG.maxShots;
                this.shotsLeft = RUBY_WAND_CONFIG.maxShots;
                this.maxDurability = RUBY_WAND_CONFIG.maxShots;
                this.durability = RUBY_WAND_CONFIG.maxShots;
                this.isBroken = false;
                this.gemBroken = false;
                this.shaftHoldTimer = 0;
                this._shaftReleased = false;
                this.gripRatio = RUBY_WAND_CONFIG.gripRatio;
                this.worldLength = RUBY_WAND_CONFIG.baseLength;
                this.windupTimer = 0;
                this.windupDuration = RUBY_WAND_CONFIG.windupDuration;
                this._windupStartActorAng = 0;
                this._windupStartWandAng = 0;
                this.cooldownTimer = 0;
                this.fireRecoil = 0;
                this.gripX = x;
                this.gripY = y;
                this.rootX = x;
                this.rootY = y;
                this.tipX = x + Math.cos(this.angle || 0) * this.worldLength;
                this.tipY = y + Math.sin(this.angle || 0) * this.worldLength;
                this.sparkPhase = Math.random() * Math.PI * 2;
                this._syncWearProfile();
            }

            triggerShot(shooter) {
                const actor = shooter || this.carrier;
                if (!actor || actor.isDead || this.isDead || this.isBroken || this.gemBroken) return false;
                if (this.shotsLeft <= 0 || this.windupTimer > 0 || this.cooldownTimer > 0) return false;
                const aimAng = getRubyAimAngle(actor);
                this._windupStartActorAng = actor.angle || 0;
                this._windupStartWandAng = (this.angle !== undefined ? this.angle : this._windupStartActorAng);
                if (typeof actor.targetAngle === 'number') actor.targetAngle = aimAng;
                const dazeSlow = (!actor.isPlayer) ? (1.0 + Math.max(0, Math.min(1, (Number(actor.dazeValue) || 0) / 100)) * 0.55) : 1.0;
                this.windupTimer = RUBY_WAND_CONFIG.windupDuration * dazeSlow;
                this.windupDuration = this.windupTimer;
                actor._rubyWindupActive = true;
                return true;
            }

            aiCanFire(whale) {
                if (!whale || whale.isDead || this.isDead || this.isBroken || this.gemBroken) return false;
                if (!this.isCarried() || this.carrier !== whale) return false;
                return (this.shotsLeft > 0 && this.windupTimer <= 0 && this.cooldownTimer <= 0);
            }

            aiFireAt(whale, aimAngle) {
                if (!this.aiCanFire(whale)) return false;
                if (typeof aimAngle === 'number' && Number.isFinite(aimAngle)) {
                    whale._rubyLeadAimAngle = aimAngle;
                    whale.targetAngle = aimAngle;
                } else {
                    whale._rubyLeadAimAngle = undefined;
                }
                return this.triggerShot(whale);
            }

            _syncSegmentFromGrip(gripX, gripY, ang) {
                const len = this.worldLength || RUBY_WAND_CONFIG.baseLength;
                const gripOff = len * (this.gripRatio !== undefined ? this.gripRatio : RUBY_WAND_CONFIG.gripRatio);
                const ux = Math.cos(ang), uy = Math.sin(ang);
                this.gripX = gripX;
                this.gripY = gripY;
                this.rootX = gripX - ux * gripOff;
                this.rootY = gripY - uy * gripOff;
                this.x = this.rootX + ux * (len * 0.5);
                this.y = this.rootY + uy * (len * 0.5);
                this.tipX = this.rootX + ux * len;
                this.tipY = this.rootY + uy * len;
            }

            _computeBodyAngleAtFlipper(whale) {
                if (!whale) return 0;
                if (whale.nodes && whale.nodes.length >= 2) {
                    const count = whale.nodes.length;
                    const segIdx = (typeof finSegmentIndex !== 'undefined') ? finSegmentIndex : 2;
                    const nodeIdx = Math.min(count - 1, Math.max(0, segIdx));
                    const fNode = whale.nodes[nodeIdx];
                    const headNode = whale.nodes[0];
                    const bdx = headNode.x - fNode.x;
                    const bdy = headNode.y - fNode.y;
                    if (bdx * bdx + bdy * bdy > 0.0001) return Math.atan2(bdy, bdx);
                }
                return whale.angle || 0;
            }

            _updateHeldAttachment(dt) {
                const c = this.carrier;
                const side = this.attachedFlipper || (c && c.leftFlipperItem === this ? 'left' : 'right');
                if (!c || c.isDead || (typeof c.isFlipperSevered === 'function' && c.isFlipperSevered(side))) {
                    this.drop();
                    return;
                }
                this.syncScaleToWielder(c);
                const sideSign = (side === 'left') ? -1 : 1;
                const hasFlipHelper = (typeof getWhaleFlipperWorldPos === 'function');
                const fp = hasFlipHelper ? getWhaleFlipperWorldPos(c, side, _rubyFlipPosScratch) : null;
                const targetGripX = fp ? fp.x : ((c.x || 0) + Math.cos((c.angle || 0) + sideSign * Math.PI * 0.5) * ((c.baseWidth || 28) * 0.9));
                const targetGripY = fp ? fp.y : ((c.y || 0) + Math.sin((c.angle || 0) + sideSign * Math.PI * 0.5) * ((c.baseWidth || 28) * 0.9));

                // Smoothly settle grip point directly onto the animated flipper tip
                this.grabSettleProgress = Math.min(1.0, (this.grabSettleProgress !== undefined ? this.grabSettleProgress : 1.0) + dt / 0.14);
                const ease = this.grabSettleProgress * this.grabSettleProgress * (3.0 - 2.0 * this.grabSettleProgress);
                const blend = Math.min(1.0, ease * 0.55 + 0.45);
                const curGX = (this.gripX !== undefined && Number.isFinite(this.gripX)) ? this.gripX : this.x;
                const curGY = (this.gripY !== undefined && Number.isFinite(this.gripY)) ? this.gripY : this.y;
                const gx = curGX + (targetGripX - curGX) * blend;
                const gy = curGY + (targetGripY - curGY) * blend;

                // Determine aim / rest angle with smooth easing (no jarring 1-frame snap)
                const safeDt = (dt > 0) ? Math.min(0.05, dt) : 0.016;
                let ang;
                if (this.windupTimer > 0 && !this.gemBroken) {
                    const targetAng = getRubyAimAngle(c);
                    if (typeof c.targetAngle === 'number') c.targetAngle = targetAng;
                    const dur = this.windupDuration || RUBY_WAND_CONFIG.windupDuration;
                    const elapsed = Math.max(0, dur - this.windupTimer);
                    const easeDur = RUBY_WAND_CONFIG.aimEaseDuration || 0.18;
                    if (elapsed < easeDur) {
                        const u = elapsed / easeDur;
                        const ease = u * u * (3.0 - 2.0 * u);
                        c.angle = this._windupStartActorAng + _normalizeAng(targetAng - this._windupStartActorAng) * ease;
                        ang = this._windupStartWandAng + _normalizeAng(targetAng - this._windupStartWandAng) * ease;
                    } else {
                        const follow = 1.0 - Math.exp(-(RUBY_WAND_CONFIG.aimFollowRate || 22.0) * safeDt);
                        c.angle = (c.angle || 0) + _normalizeAng(targetAng - (c.angle || 0)) * follow;
                        ang = (this.angle !== undefined ? this.angle : c.angle) + _normalizeAng(targetAng - (this.angle !== undefined ? this.angle : c.angle)) * follow;
                    }
                    c._rubyWindupActive = true;
                } else {
                    const bodyAng = this._computeBodyAngleAtFlipper(c);
                    const restAng = bodyAng + sideSign * RUBY_WAND_CONFIG.restOutwardAngle;
                    if (this.grabSettleProgress < 1.0) {
                        ang = this._blendGrabSettleAngle(restAng);
                    } else {
                        const ret = 1.0 - Math.exp(-(RUBY_WAND_CONFIG.restReturnRate || 11.0) * safeDt);
                        const curAng = (this.angle !== undefined ? this.angle : restAng);
                        ang = curAng + _normalizeAng(restAng - curAng) * ret;
                    }
                }
                this.angle = ang;

                const recoilBack = (this.fireRecoil || 0) * 7.0;
                const ux = Math.cos(ang), uy = Math.sin(ang);
                this._syncSegmentFromGrip(gx - ux * recoilBack, gy - uy * recoilBack, ang);

                this.vx = c.vx || 0;
                this.vy = c.vy || 0;
                const bodyOmega = Number.isFinite(c.bodyAngVel)
                    ? c.bodyAngVel
                    : (Number.isFinite(c.angularVelocity) ? c.angularVelocity : 0);
                const rx = this.x - (c.x || 0);
                const ry = this.y - (c.y || 0);
                this._recordHeldMomentum((c.vx || 0) - bodyOmega * ry, (c.vy || 0) + bodyOmega * rx, bodyOmega);
                this.targetFloorDepth = 0;
                const depthRise = (typeof _GrabbableNS !== 'undefined' && _GrabbableNS && _GrabbableNS.ITEM_DEPTH_RISE_RATE) ? _GrabbableNS.ITEM_DEPTH_RISE_RATE : 5.2;
                this._stepFloorDepth(dt, depthRise);
            }

            grab(whale, forcedSide) {
                const ok = super.grab(whale, forcedSide);
                if (ok && whale) {
                    const side = this.attachedFlipper || 'right';
                    const fp = (typeof getWhaleFlipperWorldPos === 'function') ? getWhaleFlipperWorldPos(whale, side, _rubyFlipPosScratch) : null;
                    if (fp) {
                        this.gripX = fp.x;
                        this.gripY = fp.y;
                    }
                }
                return ok;
            }

            _fireProjectile() {
                const actor = this.carrier;
                let fireAng = this.angle || 0;
                if (actor && !actor.isDead) {
                    fireAng = getRubyAimAngle(actor);
                    if (typeof actor.targetAngle === 'number') actor.targetAngle = fireAng;
                    actor._rubyWindupActive = false;
                    actor._rubyLeadAimAngle = undefined;
                    // Smoothly finish the final tiny degrees instead of hard-snapping
                    const settle = 0.65;
                    actor.angle = (actor.angle || 0) + _normalizeAng(fireAng - (actor.angle || 0)) * settle;
                    this.angle = (this.angle !== undefined ? this.angle : fireAng) + _normalizeAng(fireAng - (this.angle !== undefined ? this.angle : fireAng)) * settle;
                    // Refresh exact tip position right before spawning projectile
                    const side = this.attachedFlipper || (actor.leftFlipperItem === this ? 'left' : 'right');
                    const fp = (typeof getWhaleFlipperWorldPos === 'function') ? getWhaleFlipperWorldPos(actor, side, _rubyFlipPosScratch) : null;
                    if (fp) this._syncSegmentFromGrip(fp.x, fp.y, this.angle);
                }
                const ux = Math.cos(fireAng);
                const uy = Math.sin(fireAng);
                const gemX = (this.tipX !== undefined ? this.tipX : this.x + ux * (this.worldLength * 0.5));
                const gemY = (this.tipY !== undefined ? this.tipY : this.y + uy * (this.worldLength * 0.5));
                const bolt = new RubyProjectile(gemX + ux * 8, gemY + uy * 8, fireAng, actor);
                _rubyProjectiles.push(bolt);

                // Recoil sparks from Image 4 final frame
                for (let i = 0; i < 5; i++) {
                    const sa = (this.angle || 0) + (Math.random() - 0.5) * 1.4;
                    const spd = 70 + Math.random() * 90;
                    _spawnRubyFx('dash', gemX, gemY, Math.cos(sa) * spd, Math.sin(sa) * spd, 5.5 + Math.random() * 3.5, 0.22 + Math.random() * 0.1, sa);
                }

                this.shotsLeft = Math.max(0, this.shotsLeft - 1);
                this.durability = this.shotsLeft;
                this._syncWearProfile();
                this.fireRecoil = 1.0;
                this.cooldownTimer = RUBY_WAND_CONFIG.cooldownDuration;

                if (typeof sfx !== 'undefined' && sfx && typeof sfx.playElectricZapAt === 'function') {
                    sfx.playElectricZapAt(gemX, gemY, 0.45);
                }

                if (this.shotsLeft <= 0) {
                    this.breakWand();
                }
                return bolt;
            }

            _finishShaftBreak() {
                if (this._shaftReleased) return;
                this._shaftReleased = true;
                this.shaftHoldTimer = 0;
                if (typeof spawnRubyWandHandleDebris === 'function') {
                    spawnRubyWandHandleDebris(this);
                }
                if (this.carrier) {
                    const c = this.carrier;
                    c._rubyWindupActive = false;
                    c._rubyLeadAimAngle = undefined;
                    const dvx = (c.vx || 0) * -0.18;
                    const dvy = (c.vy || 0) * -0.18;
                    if (typeof c.dropFlipperItem === 'function' && (this.attachedFlipper === 'left' || this.attachedFlipper === 'right')) {
                        c.dropFlipperItem(this.attachedFlipper, dvx, dvy);
                    } else {
                        super.drop(dvx, dvy);
                    }
                }
                this.isDead = true;
                if (typeof GameEvents !== 'undefined') {
                    GameEvents.emit('ruby_wand:broken', { item: this });
                }
            }

            drop(impX, impY) {
                if (this.gemBroken && !this._shaftReleased) {
                    this._shaftReleased = true;
                    this.shaftHoldTimer = 0;
                    if (typeof spawnRubyWandHandleDebris === 'function') {
                        spawnRubyWandHandleDebris(this);
                    }
                    if (this.carrier) {
                        this.carrier._rubyWindupActive = false;
                        this.carrier._rubyLeadAimAngle = undefined;
                    }
                    super.drop(impX, impY);
                    this.isDead = true;
                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('ruby_wand:broken', { item: this });
                    }
                    return;
                }
                if (this.windupTimer > 0) this.windupTimer = 0;
                if (this.carrier) {
                    this.carrier._rubyWindupActive = false;
                    this.carrier._rubyLeadAimAngle = undefined;
                }
                super.drop(impX, impY);
            }

            breakWand() {
                if (this.gemBroken) return;
                this.isBroken = true;
                this.gemBroken = true;
                this.shotsLeft = 0;
                this.durability = 0;
                this._syncWearProfile();
                if (this.carrier) {
                    this.carrier._rubyWindupActive = false;
                    this.carrier._rubyLeadAimAngle = undefined;
                }
                // Shatter the ruby gem IMMEDIATELY while keeping the wooden shaft held for 0.3–0.5s!
                if (typeof spawnRubyWandGemDebris === 'function') {
                    spawnRubyWandGemDebris(this);
                } else if (typeof spawnRubyWandBreakDebris === 'function') {
                    spawnRubyWandBreakDebris(this);
                    this._shaftReleased = true;
                    if (this.carrier) this.drop((this.carrier.vx || 0) * -0.25, (this.carrier.vy || 0) * -0.25);
                    this.isDead = true;
                    return;
                }
                this._emitShatterSparks(12);
                const holdMin = RUBY_WAND_CONFIG.shaftHoldMin;
                const holdMax = RUBY_WAND_CONFIG.shaftHoldMax;
                this.shaftHoldTimer = holdMin + Math.random() * (holdMax - holdMin);
                if (typeof GameEvents !== 'undefined') {
                    GameEvents.emit('ruby_wand:gem_broken', { item: this, holdDuration: this.shaftHoldTimer });
                }
                if (!this.carrier || this.carrier.isDead) {
                    this._finishShaftBreak();
                }
            }

            update(dt) {
                const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
                this.sparkPhase += safeDt * 7.2;
                if (this.fireRecoil > 0) this.fireRecoil = Math.max(0, this.fireRecoil - safeDt * 5.2);
                if (this.cooldownTimer > 0) this.cooldownTimer = Math.max(0, this.cooldownTimer - safeDt);

                super.update(dt);
                if (this.isDead) return;

                if (this.gemBroken) {
                    if (!this.carrier || this.carrier.isDead || (this.state !== 'held' && this.state !== 'charging')) {
                        this._finishShaftBreak();
                        return;
                    }
                    this.shaftHoldTimer -= safeDt;
                    if (this.shaftHoldTimer <= 0) {
                        this._finishShaftBreak();
                    }
                    return;
                }

                if (this.carrier && !this.carrier.isDead && (this.state === 'held' || this.state === 'charging')) {
                    if (this.windupTimer > 0) {
                        this.windupTimer -= safeDt;
                        if (this.windupTimer <= 0) {
                            this.windupTimer = 0;
                            this._fireProjectile();
                            if (this.isDead) return;
                        }
                    }
                } else {
                    if (this.windupTimer > 0) {
                        this.windupTimer = 0;
                    }
                    const ux = Math.cos(this.angle || 0), uy = Math.sin(this.angle || 0);
                    this.rootX = this.x - ux * (this.worldLength * 0.5);
                    this.rootY = this.y - uy * (this.worldLength * 0.5);
                    this.tipX = this.x + ux * (this.worldLength * 0.5);
                    this.tipY = this.y + uy * (this.worldLength * 0.5);
                    this.gripX = this.rootX + ux * (this.worldLength * (this.gripRatio || RUBY_WAND_CONFIG.gripRatio));
                    this.gripY = this.rootY + uy * (this.worldLength * (this.gripRatio || RUBY_WAND_CONFIG.gripRatio));
                }
            }
        }
        return RubyWandItem;
    }

    const RubyWandItem = _createRubyWandItemClass();

    if (RubyWandItem && typeof registerGrabbableItemType === 'function') {
        registerGrabbableItemType({
            id: 'ruby_wand',
            label: 'Ruby Wand',
            category: 'wand',
            mass: RUBY_WAND_CONFIG.mass,
            description: '2-shot magical wand; 250ms wind-up bolt applies 15s inLove charm',
            create: (x, y) => new RubyWandItem(x, y)
        });
    }

    function spawnRubyWand(x, y) {
        if (!RubyWandItem) return null;
        const item = new RubyWandItem(x, y);
        const list = _getItemsList();
        if (list) list.push(item);
        return item;
    }

    function updateRubyWandSystem(dt) {
        const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
        let pw = 0;
        for (let i = 0; i < _rubyProjectiles.length; i++) {
            const p = _rubyProjectiles[i];
            p.update(safeDt);
            if (!p.isDead) _rubyProjectiles[pw++] = p;
        }
        _rubyProjectiles.length = pw;

        let fw = 0;
        for (let i = 0; i < _rubyFxList.length; i++) {
            const fx = _rubyFxList[i];
            fx.life -= safeDt;
            if (fx.life <= 0) continue;
            fx.x += fx.vx * safeDt;
            fx.y += fx.vy * safeDt;
            fx.vx *= Math.exp(-2.8 * safeDt);
            fx.vy *= Math.exp(-2.8 * safeDt);
            fx.angle += fx.spin * safeDt;
            _rubyFxList[fw++] = fx;
        }
        _rubyFxList.length = fw;
    }

    function renderPixiRubyWandShadow(g, item, ix, iy, elev, shAlpha, shScale) {
        if (!g || !item) return;
        const len = (item.worldLength || RUBY_WAND_CONFIG.baseLength) * shScale;
        const ang = item.angle || 0;
        const ux = Math.cos(ang), uy = Math.sin(ang);
        const rx = ix - ux * (len * 0.5);
        const ry = iy - uy * (len * 0.5);
        const tx = ix + ux * (len * 0.5);
        const ty = iy + uy * (len * 0.5);
        g.lineStyle(Math.max(4.5, 7.5 * shScale), 0x0f172a, shAlpha * 0.85);
        g.moveTo(rx, ry);
        g.lineTo(tx - ux * (item.gemBroken ? 14 : 10) * shScale, ty - uy * (item.gemBroken ? 14 : 10) * shScale);
        if (!item.gemBroken) {
            g.lineStyle(0);
            g.beginFill(0x0f172a, shAlpha * 0.90);
            g.drawCircle(tx, ty, 8.5 * shScale);
            g.endFill();
        }
    }

    function renderPixiRubyWandItem(targetG, item, ix, iy, elev, dk, renderScale, glowAlpha) {
        if (!targetG || !item) return;
        const len = (item.worldLength || RUBY_WAND_CONFIG.baseLength) * renderScale;
        const ang = item.angle || 0;
        const ux = Math.cos(ang), uy = Math.sin(ang);
        const nx = -uy, ny = ux;
        const rx = ix - ux * (len * 0.5);
        const ry = iy - uy * (len * 0.5);
        const px = (t, no) => rx + ux * (len * t) + nx * (no * renderScale);
        const py = (t, no) => ry + uy * (len * t) + ny * (no * renderScale);

        const woodMain = _darken(0xa86b43, dk);
        const woodDark = _darken(0x6b3f22, dk);
        const woodLine = _darken(0x3e2210, dk);
        const goldMain = _darken(0xf59e0b, dk);
        const goldHi = _darken(0xfde047, dk);
        const outlineDk = _darken(0x0f172a, dk);

        const isGemBroken = Boolean(item.gemBroken);
        const shots = (item.shotsLeft !== undefined) ? item.shotsLeft : 2;
        const isBright = !isGemBroken && shots >= 2;
        const rubyCore = _darken(isBright ? 0xef4444 : 0x991b1b, dk);
        const rubyDeep = _darken(isBright ? 0xb91c1c : 0x5c1111, dk);
        const rubyHi = _darken(isBright ? 0xfecaca : 0xdc7676, dk);

        const poly = _rubyPolyScratch;
        // Hover white outline
        if (glowAlpha > 0.02 && !isGemBroken) {
            targetG.lineStyle(11.5 * renderScale, 0xffffff, glowAlpha);
            targetG.moveTo(px(0.02, 0), py(0.02, 0));
            targetG.lineTo(px(0.68, 0), py(0.68, 0));
            targetG.lineStyle(0);
            targetG.beginFill(0xffffff, glowAlpha);
            targetG.drawCircle(px(0.86, 0), py(0.86, 0), 12.2 * renderScale);
            targetG.endFill();
        }

        // Organic segmented carved wooden handle (Image 2)
        poly.length = 0;
        poly.push(
            px(0.00, 2.8), py(0.00, 2.8),
            px(0.25, 3.8), py(0.25, 3.8),
            px(0.50, 4.7), py(0.50, 4.7),
            px(0.68, 5.1), py(0.68, 5.1),
            px(0.68, -5.1), py(0.68, -5.1),
            px(0.50, -4.7), py(0.50, -4.7),
            px(0.25, -3.8), py(0.25, -3.8),
            px(0.00, -2.8), py(0.00, -2.8)
        );
        targetG.lineStyle(1.6, outlineDk, 1.0);
        targetG.beginFill(woodMain, 1.0);
        _tracePoly(targetG, poly);
        targetG.endFill();

        // Dark bark shading & segment crease bands
        targetG.lineStyle(2.1 * renderScale, woodDark, 0.72);
        targetG.moveTo(px(0.04, -1.6), py(0.04, -1.6));
        targetG.lineTo(px(0.66, -2.6), py(0.66, -2.6));
        targetG.lineStyle(1.25 * renderScale, woodLine, 0.78);
        const bands = [0.14, 0.27, 0.40, 0.53];
        for (let i = 0; i < bands.length; i++) {
            const bt = bands[i];
            const hw = 2.9 + bt * 2.9;
            targetG.moveTo(px(bt, -hw), py(bt, -hw));
            targetG.lineTo(px(bt + 0.02, hw), py(bt + 0.02, hw));
        }

        // Golden collar ring + two curved prongs cradling ruby (Image 2)
        targetG.lineStyle(1.3, outlineDk, 1.0);
        targetG.beginFill(goldMain, 1.0);
        poly.length = 0;
        poly.push(
            px(0.65, 6.2), py(0.65, 6.2),
            px(0.73, 6.6), py(0.73, 6.6),
            px(0.73, -6.6), py(0.73, -6.6),
            px(0.65, -6.2), py(0.65, -6.2)
        );
        _tracePoly(targetG, poly);
        targetG.endFill();

        targetG.lineStyle(2.3 * renderScale, goldHi, 0.98);
        for (let s = -1; s <= 1; s += 2) {
            targetG.moveTo(px(0.72, s * 5.2), py(0.72, s * 5.2));
            if (isGemBroken) {
                targetG.lineTo(px(0.84, s * 8.2), py(0.84, s * 8.2));
            } else {
                targetG.lineTo(px(0.84, s * 8.0), py(0.84, s * 8.0));
                targetG.lineTo(px(0.92, s * 6.0), py(0.92, s * 6.0));
            }
        }

        // Empty broken shaft: stop after splayed prongs (held for 0.3-0.5s after gem shatters!)
        if (isGemBroken) {
            return;
        }

        // Radiant glow behind bright gem (shot 2), faint glow at shot 1
        const gcx = px(0.88, 0), gcy = py(0.88, 0);
        const windP = (item.windupTimer > 0 && item.windupDuration > 0)
            ? Math.max(0, Math.min(1.0, 1.0 - item.windupTimer / item.windupDuration))
            : 0;
        const glowA = isBright ? (0.28 + 0.22 * windP) : (0.09 + 0.14 * windP);
        targetG.lineStyle(0);
        targetG.beginFill(0xef4444, glowA);
        targetG.drawCircle(gcx, gcy, (isBright ? 15.5 : 11.0) * renderScale);
        targetG.endFill();

        // Diamond-cut faceted ruby gem (Image 2)
        poly.length = 0;
        poly.push(
            px(0.74, 0), py(0.74, 0),
            px(0.86, 8.6), py(0.86, 8.6),
            px(0.99, 6.2), py(0.99, 6.2),
            px(1.03, 0), py(1.03, 0),
            px(0.99, -6.2), py(0.99, -6.2),
            px(0.86, -8.6), py(0.86, -8.6)
        );
        targetG.lineStyle(1.4, outlineDk, 1.0);
        targetG.beginFill(rubyCore, 1.0);
        _tracePoly(targetG, poly);
        targetG.endFill();

        // Lower darker facet & top specular glint
        poly.length = 0;
        poly.push(
            px(0.74, 0), py(0.74, 0),
            px(0.86, -8.6), py(0.86, -8.6),
            px(0.99, -6.2), py(0.99, -6.2),
            px(0.90, 0), py(0.90, 0)
        );
        targetG.lineStyle(0);
        targetG.beginFill(rubyDeep, 0.58);
        _tracePoly(targetG, poly);
        targetG.endFill();

        targetG.lineStyle(1.1, rubyHi, isBright ? 0.92 : 0.45);
        targetG.moveTo(px(0.97, 5.2), py(0.97, 5.2));
        targetG.lineTo(px(1.00, -1.5), py(1.00, -1.5));

        // After 1st shot (dimmer gem): draw visible fracture crack across the gem
        if (!isBright) {
            targetG.lineStyle(1.3, 0x1f0a0a, 0.92);
            targetG.moveTo(px(0.97, 4.0), py(0.97, 4.0));
            targetG.lineTo(px(0.88, 0.2), py(0.88, 0.2));
            targetG.lineTo(px(0.81, -3.5), py(0.81, -3.5));
        }

        // Ambient bright red spark flecks around gem before 1st shot (Image 2)
        if (isBright && windP <= 0.01) {
            const ph = item.sparkPhase || 0;
            targetG.lineStyle(1.3, 0xef4444, 0.85);
            for (let k = 0; k < 5; k++) {
                const sa = (k / 5) * Math.PI * 1.3 - Math.PI * 0.65;
                const d0 = 11.5 + Math.sin(ph + k * 1.4) * 2.0;
                const d1 = d0 + 3.2;
                const fx = Math.cos(ang + sa), fy = Math.sin(ang + sa);
                targetG.moveTo(gcx + fx * d0 * renderScale, gcy + fy * d0 * renderScale);
                targetG.lineTo(gcx + fx * d1 * renderScale, gcy + fy * d1 * renderScale);
            }
        }

        // Exact 5-stage 250ms wind-up animation (Image 4: green playback arrows!)
        if (windP > 0.001) {
            const tipX = px(1.05, 0), tipY = py(1.05, 0);
            if (windP < 0.72) {
                // Stages 1-3: 3 red shards spark out, elongate, and pull together in front of the gem
                const f = windP / 0.72;
                const spread = (1.0 - f * 0.82) * 11.5 * renderScale;
                const fwd = (5.0 + f * 9.5) * renderScale;
                const sLen = (3.5 + f * 6.5) * renderScale;
                const sWid = (1.5 + f * 1.4) * renderScale;
                targetG.lineStyle(0);
                targetG.beginFill(0xef4444, 0.96);
                for (let s = -1; s <= 1; s++) {
                    const sx = tipX + ux * (fwd + (s === 0 ? 2.5 : 0) * renderScale) + nx * (s * spread);
                    const sy = tipY + uy * (fwd + (s === 0 ? 2.5 : 0) * renderScale) + ny * (s * spread);
                    poly.length = 0;
                    poly.push(
                        sx + ux * sLen, sy + uy * sLen,
                        sx + nx * sWid, sy + ny * sWid,
                        sx - ux * (sLen * 0.55), sy - uy * (sLen * 0.55),
                        sx - nx * sWid, sy - ny * sWid
                    );
                    _tracePoly(targetG, poly);
                }
                targetG.endFill();
            } else {
                // Stage 4-5: fused glowing teardrop/flame orb launching forward!
                const f2 = (windP - 0.72) / 0.28;
                const fwd = (13.0 + f2 * 7.0) * renderScale;
                const orbX = tipX + ux * fwd;
                const orbY = tipY + uy * fwd;
                const oLen = (11.0 + f2 * 4.0) * renderScale;
                const oWid = (5.5 + f2 * 0.8) * renderScale;
                targetG.lineStyle(1.2, 0x991b1b, 0.9);
                targetG.beginFill(0xef4444, 1.0);
                poly.length = 0;
                poly.push(
                    orbX + ux * oLen, orbY + uy * oLen,
                    orbX + nx * oWid, orbY + ny * oWid,
                    orbX - ux * (oLen * 0.58), orbY - uy * (oLen * 0.58),
                    orbX - nx * oWid, orbY - ny * oWid
                );
                _tracePoly(targetG, poly);
                targetG.endFill();
                targetG.lineStyle(0);
                targetG.beginFill(0xfecaca, 0.90);
                targetG.drawCircle(orbX + ux * (oLen * 0.15), orbY + uy * (oLen * 0.15), 2.5 * renderScale);
                targetG.endFill();
            }
        }
        if (elev > 1e9) return;
    }

    function renderPixiRubyProjectilesAndFX(g, camera, width, height) {
        if (!g) return;
        const pad = 120;
        const vl = camera ? camera.x - pad : -1e9;
        const vr = camera ? camera.x + width + pad : 1e9;
        const vt = camera ? camera.y - pad : -1e9;
        const vb = camera ? camera.y + height + pad : 1e9;

        // 1. Floating FX (clouds, hearts, wisps, ruby dots, dashes, shatter shards)
        for (let i = 0; i < _rubyFxList.length; i++) {
            const fx = _rubyFxList[i];
            if (fx.x < vl || fx.x > vr || fx.y < vt || fx.y > vb) continue;
            const t = Math.max(0, Math.min(1, fx.life / fx.maxLife));
            const a = t * (t > 0.7 ? 1 : 1.25);
            const alpha = Math.max(0, Math.min(1, a));
            if (fx.kind === 'cloud') {
                g.lineStyle(0);
                g.beginFill(0xf9a8d4, alpha * 0.62);
                g.drawCircle(fx.x, fx.y, fx.size * (1.25 - 0.3 * t));
                g.endFill();
                g.beginFill(0xfda4af, alpha * 0.55);
                g.drawCircle(fx.x + 2, fx.y - 2, fx.size * 0.65 * (1.2 - 0.25 * t));
                g.endFill();
            } else if (fx.kind === 'heart_soft') {
                _drawHeartPoly(g, fx.x, fx.y, fx.size * (1.15 - 0.25 * t), fx.angle, 0xfb7185, alpha * 0.80, 0xfda4af, 0.8);
            } else if (fx.kind === 'heart_love') {
                _drawHeartPoly(g, fx.x, fx.y, fx.size * (0.9 + 0.2 * t), fx.angle, 0xef4444, alpha * 0.96, 0x991b1b, 1.0);
            } else if (fx.kind === 'wisp') {
                _drawWigglyLine(g, fx.x, fx.y, fx.angle, fx.size, 3.0, 0xdc2626, alpha * 0.82, 1.5);
            } else if (fx.kind === 'dot') {
                g.lineStyle(0);
                g.beginFill(0xef4444, alpha * 0.92);
                g.drawCircle(fx.x, fx.y, fx.size * (0.5 + 0.5 * t));
                g.endFill();
            } else if (fx.kind === 'dash') {
                const ux = Math.cos(fx.angle), uy = Math.sin(fx.angle);
                g.lineStyle(1.6, 0xef4444, alpha * 0.95);
                g.moveTo(fx.x - ux * fx.size * 0.5, fx.y - uy * fx.size * 0.5);
                g.lineTo(fx.x + ux * fx.size * 0.5, fx.y + uy * fx.size * 0.5);
            } else if (fx.kind === 'shatter_ring') {
                const r = fx.size * (0.35 + (1.0 - t) * 1.45);
                g.lineStyle(Math.max(0.8, 2.6 * t), 0xfecaca, alpha * 0.90);
                g.drawCircle(fx.x, fx.y, r);
                g.lineStyle(Math.max(0.6, 1.5 * t), 0xef4444, alpha * 0.72);
                g.drawCircle(fx.x, fx.y, r * 0.76);
            } else if (fx.kind === 'heart_chunk') {
                const ux = Math.cos(fx.angle), uy = Math.sin(fx.angle);
                const nx = -uy, ny = ux;
                const s = fx.size * (0.75 + 0.35 * t);
                _rubyPolyScratch.length = 0;
                _rubyPolyScratch.push(
                    fx.x + ux * s, fx.y + uy * s,
                    fx.x + ux * (s * 0.15) + nx * (s * 0.85), fx.y + uy * (s * 0.15) + ny * (s * 0.85),
                    fx.x - ux * (s * 0.78) + nx * (s * 0.28), fx.y - uy * (s * 0.78) + ny * (s * 0.28),
                    fx.x - ux * (s * 0.55) - nx * (s * 0.58), fx.y - uy * (s * 0.55) - ny * (s * 0.58)
                );
                g.lineStyle(1.0, 0x7f1d1d, alpha);
                g.beginFill(0xef4444, alpha);
                _tracePoly(g, _rubyPolyScratch);
                g.endFill();
                g.lineStyle(0);
                g.beginFill(0xfecaca, alpha * 0.85);
                g.drawCircle(fx.x + ux * (s * 0.25), fx.y + uy * (s * 0.25), Math.max(0.8, s * 0.24));
                g.endFill();
            } else if (fx.kind === 'shard') {
                const ux = Math.cos(fx.angle), uy = Math.sin(fx.angle);
                const nx = -uy, ny = ux;
                const s = fx.size;
                _rubyPolyScratch.length = 0;
                _rubyPolyScratch.push(
                    fx.x + ux * s, fx.y + uy * s,
                    fx.x + nx * (s * 0.55), fx.y + ny * (s * 0.55),
                    fx.x - ux * (s * 0.75), fx.y - uy * (s * 0.75),
                    fx.x - nx * (s * 0.45), fx.y - ny * (s * 0.45)
                );
                g.lineStyle(0.9, 0x7f1d1d, alpha);
                g.beginFill(0xef4444, alpha);
                _tracePoly(g, _rubyPolyScratch);
                g.endFill();
            }
        }

        // 2. Active ruby teardrop projectiles (Image 3)
        for (let i = 0; i < _rubyProjectiles.length; i++) {
            const p = _rubyProjectiles[i];
            if (p.x < vl || p.x > vr || p.y < vt || p.y > vb) continue;
            const ux = Math.cos(p.angle), uy = Math.sin(p.angle);
            const nx = -uy, ny = ux;
            const L = 13.5, W = 6.0;
            // Soft outer aura
            g.lineStyle(0);
            g.beginFill(0xf43f5e, 0.28);
            g.drawCircle(p.x, p.y, 13.0);
            g.endFill();
            // Teardrop ruby bolt
            _rubyPolyScratch.length = 0;
            _rubyPolyScratch.push(
                p.x + ux * L, p.y + uy * L,
                p.x + ux * 1.5 + nx * W, p.y + uy * 1.5 + ny * W,
                p.x - ux * (L * 0.72), p.y - uy * (L * 0.72),
                p.x + ux * 1.5 - nx * W, p.y + uy * 1.5 - ny * W
            );
            g.lineStyle(1.3, 0x7f1d1d, 0.96);
            g.beginFill(0xef4444, 1.0);
            _tracePoly(g, _rubyPolyScratch);
            g.endFill();
            g.lineStyle(0);
            g.beginFill(0xfda4af, 0.92);
            g.drawCircle(p.x + ux * 2.5, p.y + uy * 2.5, 2.7);
            g.endFill();
        }
    }

    if (root) {
        root.RUBY_WAND_CONFIG = RUBY_WAND_CONFIG;
        root.RubyWandItem = RubyWandItem;
        root.RubyProjectile = RubyProjectile;
        root.rubyProjectiles = _rubyProjectiles;
        root.rubyFxList = _rubyFxList;
        root.spawnRubyWand = spawnRubyWand;
        root.spawnRubyImpactFX = spawnRubyImpactFX;
        root.spawnInLoveAmbientFX = spawnInLoveAmbientFX;
        root.spawnHeartEyeShatterFX = spawnHeartEyeShatterFX;
        root.updateRubyWandSystem = updateRubyWandSystem;
        root.renderPixiRubyWandShadow = renderPixiRubyWandShadow;
        root.renderPixiRubyWandItem = renderPixiRubyWandItem;
        root.renderPixiRubyProjectilesAndFX = renderPixiRubyProjectilesAndFX;
        root.getRubyAimAngle = getRubyAimAngle;
    }
    if (typeof module === 'object' && module.exports) {
        module.exports = {
            RUBY_WAND_CONFIG,
            RubyWandItem,
            RubyProjectile,
            spawnRubyWand,
            spawnRubyImpactFX,
            spawnInLoveAmbientFX,
            spawnHeartEyeShatterFX,
            updateRubyWandSystem,
            renderPixiRubyWandShadow,
            renderPixiRubyWandItem,
            renderPixiRubyProjectilesAndFX
        };
    }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this)));
