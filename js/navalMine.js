/**
 * js/navalMine.js
 * Naval Mine Entity, Prong Arming, Hardware Shockwave Ripple & Blast Severing Subsystem.
 * Tusks
 *
 * - Pushable circular mine entity (~1 whale width in diameter: ~56px).
 * - 8 contact prongs/horns with collision detection against whale nodes and tusks.
 * - Touching a prong initiates a 3-second countdown flashing a lighter hue shader at 3Hz.
 * - Hardware-accelerated WebGL shockwave ripple + proportional camera screen shake.
 * - Blast radius ~4 whale lengths (~680px) with obstacle raycast shielding.
 * - Distance-attenuated damage: point-blank fatal severance, mid-range partial segment loss, far-range fling impulse.
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], () => factory(root));
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./naval/mine_blast.js'));
    } else {
        const mod = factory(root);
        root.NavalMine = mod.NavalMine;
        root.NavalExplosionFX = mod.NavalExplosionFX;
        root.spawnNavalMine = mod.spawnNavalMine;
        root.updateNavalMines = mod.updateNavalMines;
        root.drawNavalMines = mod.drawNavalMines;
        root.checkObstacleShielding = mod.checkObstacleShielding;
        if (mod.distToSegment) root.distToSegment = mod.distToSegment;
    }
}(typeof self !== 'undefined' ? self : this, function (blastDeps) {
    const getCapsulePoints = blastDeps.getCapsulePoints || globalThis.getCapsulePoints;
    const checkObstacleShielding = blastDeps.checkObstacleShielding || globalThis.checkObstacleShielding;
    const severWhaleFromBlast = blastDeps.severWhaleFromBlast || globalThis.severWhaleFromBlast;
    const executeNavalMineBlast = blastDeps.executeNavalMineBlast || globalThis.executeNavalMineBlast;
    const NavalExplosionFX = blastDeps.NavalExplosionFX || globalThis.NavalExplosionFX;
    const lerpRgbColor = blastDeps.lerpRgbColor || globalThis.lerpRgbColor;
    class NavalMine {
        constructor(x, y) {
            this.x = x;
            this.y = y;
            this.vx = 0;
            this.vy = 0;
            // Radius ~28px = 56px diameter (~1 whale width)
            this.radius = 28;
            this.mass = 2.5;
            this.isMine = true;
            this.isArmed = false;
            this.fuseTimer = 0;
            this.isExploded = false;
            this.isDead = false;
            this.prongCount = 8;
            this.prongLength = 14;
            this.prongRadius = 3.5;
            this.rotation = Math.random() * Math.PI * 2;
            this.rotSpeed = (Math.random() - 0.5) * 0.22;
            // Explosion radius ~4 whale lengths (~680px)
            this.blastRadius = 680;
            this.flashPhase = 0;
            this.isLighter = false;
            this.pulseFactor = 0;
            this.isDirty = true;

            // Anchor & Physical Seabed Mooring Chain
            this.anchorX = x;
            this.anchorY = y + 105;
            this.anchorVx = 0;
            this.anchorVy = 0;
            this.anchorMass = 35.0;
            this.anchorWidth = 26;
            this.anchorHeight = 14;
            this.chainLength = 105;
            this.maxChainLength = 175;
            this.chainLinkCount = 11;
            this.chainLinks = [];
            this.currentTimer = Math.random() * 10;

            // Pre-allocate 11 chain link nodes for dense, realistic interlocking physics
            for (let i = 0; i < this.chainLinkCount; i++) {
                const t = i / (this.chainLinkCount - 1);
                const lx = this.anchorX + (this.x - this.anchorX) * t;
                const ly = this.anchorY + (this.y + this.radius * 0.88 - this.anchorY) * t;
                this.chainLinks.push({
                    x: lx,
                    y: ly,
                    oldX: lx,
                    oldY: ly,
                    vx: 0,
                    vy: 0
                });
            }
        }

        arm() {
            if (this.isArmed || this.isDead) return;
            this.isArmed = true;
            this.fuseTimer = 3.0;
            this.isDirty = true;

            if (typeof sfx !== 'undefined' && sfx && typeof sfx.playNavalMineArm === 'function') {
                sfx.playNavalMineArm(this.x, this.y);
            }
        }

        update(dt) {
            if (this.isDead) return;

            this.currentTimer += dt;

            // 1. Upward Hydrodynamic Buoyancy & Apex Mooring Alignment:
            // Hollow buoyant naval mine floats upward and naturally seeks the apex top point
            // directly above the seabed mooring anchor (apex = anchorX, anchorY - chainLength)
            const targetApexX = this.anchorX;
            const targetApexY = this.anchorY - this.chainLength;
            const toApexX = targetApexX - this.x;
            const toApexY = targetApexY - this.y;

            // Upward buoyant lift acceleration
            const buoyancyLift = 280;
            this.vy -= buoyancyLift * dt;

            // Subtle harmonic water bobbing
            const bobbing = Math.sin(this.currentTimer * 2.2) * 14.0 * dt;
            this.vy += bobbing;

            // Restoring horizontal centering torque toward vertical apex
            this.vx += toApexX * 9.0 * dt;

            // If displaced below nominal apex, apply extra upward restorative buoyant lift
            if (toApexY < 0) {
                this.vy += toApexY * 5.0 * dt;
            }

            // 2. Water viscosity / momentum damping on buoy
            const d60 = dt * 60;
            const drag = Math.pow(0.88, d60);
            this.vx *= drag;
            this.vy *= drag;
            this.x += this.vx * dt;
            this.y += this.vy * dt;
            this.rotation += this.rotSpeed * dt;

            // 3. Chain Anchor Physics & Restoring Tether
            const dx = this.x - this.anchorX;
            const dy = this.y - this.anchorY;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (dist > 0.0001) {
                const ndx = dx / dist;
                const ndy = dy / dist;

                // Tension spring restoring force when stretched past rest length
                if (dist > this.chainLength) {
                    const stretch = dist - this.chainLength;
                    const tensionForce = stretch * 240;
                    this.vx -= ndx * tensionForce * dt;
                    this.vy -= ndy * tensionForce * dt;

                    // Dampen radial velocity pulling outward against the chain
                    const radVel = this.vx * ndx + this.vy * ndy;
                    if (radVel > 0) {
                        this.vx -= radVel * ndx * 0.88;
                        this.vy -= radVel * ndy * 0.88;
                    }

                    // Strong pull drags heavy seabed anchor with high resistance
                    if (stretch > 20) {
                        this.anchorVx += ndx * (tensionForce * 0.12) * dt;
                        this.anchorVy += ndy * (tensionForce * 0.12) * dt;
                    }
                }

                // Hard chain tether constraint at maximum extension
                if (dist > this.maxChainLength) {
                    this.x = this.anchorX + ndx * this.maxChainLength;
                    this.y = this.anchorY + ndy * this.maxChainLength;
                    const radVel = this.vx * ndx + this.vy * ndy;
                    if (radVel > 0) {
                        this.vx -= radVel * ndx * 0.90;
                        this.vy -= radVel * ndy * 0.90;
                    }
                }
            }

            // 3. Seabed friction & momentum damping on heavy anchor
            const anchorDrag = Math.pow(0.68, d60);
            this.anchorVx *= anchorDrag;
            this.anchorVy *= anchorDrag;
            this.anchorX += this.anchorVx * dt;
            this.anchorY += this.anchorVy * dt;

            // Anchor arena boundary clamp
            const pad = this.radius + 15;
            const arena = (typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400;
            if (this.anchorX < pad) { this.anchorX = pad; this.anchorVx = 0; }
            if (this.anchorX > arena - pad) { this.anchorX = arena - pad; this.anchorVx = 0; }
            if (this.anchorY < pad) { this.anchorY = pad; this.anchorVy = 0; }
            if (this.anchorY > arena - pad) { this.anchorY = arena - pad; this.anchorVy = 0; }

            // 4. Chain Links Verlet Simulation
            // Link 0 is pinned to the anchor mooring ring
            this.chainLinks[0].x = this.anchorX;
            this.chainLinks[0].y = this.anchorY;

            // Link N-1 is pinned to the mine bottom shackle
            const shackleY = this.y + this.radius * 0.88;
            this.chainLinks[this.chainLinkCount - 1].x = this.x;
            this.chainLinks[this.chainLinkCount - 1].y = shackleY;

            // Intermediate links Verlet update with water drag & gentle ambient current sway
            const linkDrag = Math.pow(0.86, d60);
            for (let i = 1; i < this.chainLinkCount - 1; i++) {
                const link = this.chainLinks[i];
                const sway = Math.sin(this.currentTimer * 1.6 + i * 0.85) * 8.0 * dt;
                const tempX = link.x;
                const tempY = link.y;
                link.vx = (link.x - link.oldX) * linkDrag + sway;
                link.vy = (link.y - link.oldY) * linkDrag + 18.0 * dt; // slight catenary sag
                link.x += link.vx;
                link.y += link.vy;
                link.oldX = tempX;
                link.oldY = tempY;
            }

            // Zero-allocation distance constraint relaxation passes
            const targetSegLen = Math.max(8, dist / (this.chainLinkCount - 1));
            for (let iter = 0; iter < 3; iter++) {
                for (let i = 0; i < this.chainLinkCount - 1; i++) {
                    const l1 = this.chainLinks[i];
                    const l2 = this.chainLinks[i + 1];
                    const ldx = l2.x - l1.x;
                    const ldy = l2.y - l1.y;
                    const lDist = Math.hypot(ldx, ldy);
                    if (lDist > 0.0001) {
                        const diff = (lDist - targetSegLen) / lDist;
                        const corrX = ldx * 0.5 * diff;
                        const corrY = ldy * 0.5 * diff;
                        if (i > 0) {
                            l1.x += corrX;
                            l1.y += corrY;
                        }
                        if (i + 1 < this.chainLinkCount - 1) {
                            l2.x -= corrX;
                            l2.y -= corrY;
                        }
                    }
                }
            }

            // Arena boundary soft-rebound on mine buoy
            if (this.x < pad) { this.x = pad; this.vx = Math.abs(this.vx) * 0.65; }
            if (this.x > arena - pad) { this.x = arena - pad; this.vx = -Math.abs(this.vx) * 0.65; }
            if (this.y < pad) { this.y = pad; this.vy = Math.abs(this.vy) * 0.65; }
            if (this.y > arena - pad) { this.y = arena - pad; this.vy = -Math.abs(this.vy) * 0.65; }

            // Obstacle collision & physical sliding/bouncing
            if (typeof obstacles !== 'undefined' && obstacles && obstacles.length > 0) {
                const nearbyObs = (typeof getNearbyObstacles === 'function')
                    ? getNearbyObstacles(this.x, this.y, this.radius + 50)
                    : obstacles;

                for (let i = 0; i < nearbyObs.length; i++) {
                    const obs = nearbyObs[i];
                    const hit = obs.resolveCircleCollision(this.x, this.y, this.radius);
                    if (hit) {
                        this.x += hit.nx * hit.overlap;
                        this.y += hit.ny * hit.overlap;
                        const dot = this.vx * hit.nx + this.vy * hit.ny;
                        if (dot < 0) {
                            this.vx -= 1.35 * dot * hit.nx;
                            this.vy -= 1.35 * dot * hit.ny;
                        }
                    }
                }
            }

            // Whale collision: push physics & prong touch detection
            if (typeof entities !== 'undefined' && entities) {
                for (let e = 0; e < entities.length; e++) {
                    const whale = entities[e];
                    if (whale.isDead || !whale.nodes || whale.nodes.length === 0) continue;

                    // 1. Central sphere push collision (Whales can push the mine around)
                    for (let nIdx = 0; nIdx < whale.nodes.length; nIdx++) {
                        const node = whale.nodes[nIdx];
                        const cdx = this.x - node.x;
                        const cdy = this.y - node.y;
                        const dSq = cdx * cdx + cdy * cdy;
                        const minD = this.radius + node.radius;

                        if (dSq < minD * minD && dSq > 0.0001) {
                            const d = Math.sqrt(dSq);
                            const nx = cdx / d;
                            const ny = cdy / d;
                            const overlap = minD - d;

                            this.x += nx * overlap * 0.72;
                            this.y += ny * overlap * 0.72;
                            node.x -= nx * overlap * 0.28;
                            node.y -= ny * overlap * 0.28;

                            const pushForce = 320;
                            this.vx += (whale.vx * 0.8 + nx * pushForce) * dt * 3.5;
                            this.vy += (whale.vy * 0.8 + ny * pushForce) * dt * 3.5;
                            whale.vx -= nx * 30 * dt;
                            whale.vy -= ny * 30 * dt;
                        }
                    }

                    // 2. Contact Prongs touch detection
                    for (let p = 0; p < this.prongCount; p++) {
                        const pAng = this.rotation + (p / this.prongCount) * Math.PI * 2;
                        const tipX = this.x + Math.cos(pAng) * (this.radius + this.prongLength);
                        const tipY = this.y + Math.sin(pAng) * (this.radius + this.prongLength);

                        // Check against whale nodes
                        for (let nIdx = 0; nIdx < whale.nodes.length; nIdx++) {
                            const n = whale.nodes[nIdx];
                            const pDist = Math.hypot(tipX - n.x, tipY - n.y);
                            if (pDist < n.radius + this.prongRadius) {
                                this.arm();
                                break;
                            }
                        }

                        // Check against whale tusk
                        if (!this.isArmed && typeof whale.getTuskLine === 'function') {
                            const tusk = whale.getTuskLine();
                            if (tusk && !tusk.isDummy && distToSegment(tipX, tipY, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY) < this.prongRadius + 4) {
                                this.arm();
                            }
                        }
                    }
                }
            }

            // 3-Second Arming Countdown & Rhythmic Lighter-Hue-Only Pulse (3Hz)
            if (this.isArmed) {
                this.fuseTimer -= dt;
                const flashElapsed = 3.0 - this.fuseTimer;
                // Continuous sinusoidal pulse factor (0.0 to 1.0)
                this.pulseFactor = 0.5 + 0.5 * Math.sin(flashElapsed * Math.PI * 2 * 3.0);
                this.isLighter = this.pulseFactor > 0.5;
                this.flashPhase = this.pulseFactor;
                this.isDirty = true;

                if (this.fuseTimer <= 0) {
                    this.explode();
                }
            } else {
                this.pulseFactor = 0;
                this.isLighter = false;
            }
        }

        explode() {
            if (this.isExploded) return;
            this.isExploded = true;
            this.isDead = true;

            if (typeof executeNavalMineBlast === 'function') {
                executeNavalMineBlast(this.x, this.y, {
                    powerScale: 1.0,
                    blastRadius: this.blastRadius,
                    anchorX: this.anchorX,
                    anchorY: this.anchorY,
                    emitShrapnel: false
                });
            }
        }
    }
    // Global Management APIs
    function spawnNavalMine(x, y) {
        if (typeof navalMines === 'undefined') navalMines = [];
        const mine = new NavalMine(x, y);
        navalMines.push(mine);
        return mine;
    }

    function spawnAmbientNavalMines(count = 5) {
        if (typeof currentMode !== 'undefined' && currentMode === 'ARENA') return;
        if (typeof navalMines === 'undefined') navalMines = [];
        const arena = (typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400;
        const pad = 380;
        for (let i = 0; i < count; i++) {
            let attempts = 0;
            let x = 0, y = 0;
            let valid = false;
            while (attempts < 25 && !valid) {
                attempts++;
                x = pad + Math.random() * (arena - pad * 2);
                y = pad + Math.random() * (arena - pad * 2);
                if (typeof player !== 'undefined' && player) {
                    if (Math.hypot(player.x - x, player.y - y) < 450) continue;
                }
                valid = true;
            }
            if (valid) {
                spawnNavalMine(x, y);
            }
        }
    }

    function updateNavalMines(dt) {
        if (typeof navalMines === 'undefined' || !navalMines || navalMines.length === 0) return;
        let writeIdx = 0;
        for (let i = 0; i < navalMines.length; i++) {
            const mine = navalMines[i];
            mine.update(dt);
            if (!mine.isDead) {
                navalMines[writeIdx++] = mine;
            }
        }
        navalMines.length = writeIdx;
    }

    if (typeof require === "function" && typeof module === "object" && module.exports) {
        require("./naval/mine_render.js")(NavalMine);
    } else {
        const g = (typeof self !== "undefined" ? self : this);
        if (typeof g._attachNavalMineRender === "function") g._attachNavalMineRender(NavalMine);
    }
    return {
        NavalMine,
        NavalExplosionFX,
        spawnNavalMine,
        spawnAmbientNavalMines,
        updateNavalMines,
        checkObstacleShielding,
        distToSegment
    };
}));