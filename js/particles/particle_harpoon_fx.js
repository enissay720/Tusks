// Harpoon Scrape & Impact Visual FX + Global Pool Exports
class HarpoonScrapeFX {
    constructor(x, y, angle = 0, color = '#6b7280', speed = 650) {
        this.bits = [];
        for (let i = 0; i < 20; i++) {
            this.bits.push({
                relX: 0, relY: 0,
                vx: 0, vy: 0,
                length: 0, width: 0, radius: 0,
                rot: 0, rotSpeed: 0,
                isShard: false,
                colorNum: 0x6b7280,
                colorCss: '#6b7280',
                polyScratch: [0, 0, 0, 0, 0, 0, 0, 0]
            });
        }
        this.init(x, y, angle, color, speed);
    }

    init(x, y, angle = 0, color = '#6b7280', speed = 650) {
        this.x = x;
        this.y = y;
        this.angle = angle;
        this.color = color || '#6b7280';
        this.colorNum = parseColorToNumber(this.color, 0x6b7280);
        this.speed = Math.max(250, speed);
        const duration = 0.38;
        this.life = duration;
        this.maxLife = duration;
        this.baseOpacity = 0.80; // Exactly 80% opacity
        this.dragRate = 2.8;
        this.isHarpoonScrape = true;
        this.isDodgeballScrape = false;

        for (let i = 0; i < this.bits.length; i++) {
            const b = this.bits[i];
            b.colorNum = this.colorNum;
            b.colorCss = this.color;
            b.relX = (Math.random() - 0.5) * 4.0;
            b.relY = (Math.random() - 0.5) * 4.0;
            if (i < 10) {
                // Elongated sliver flakes / shards (Image 2 style)
                b.isShard = true;
                b.length = 4.5 + Math.random() * 4.5;
                b.width = 1.3 + Math.random() * 1.0;
                const spread = (Math.random() - 0.5) * 0.32; // Tight forward cone
                const bitSpeed = this.speed * (0.80 + Math.random() * 0.45);
                b.vx = Math.cos(angle + spread) * bitSpeed;
                b.vy = Math.sin(angle + spread) * bitSpeed;
                b.rot = angle + spread;
                b.rotSpeed = (Math.random() - 0.5) * 12.0;
            } else {
                // Crinkled particulate crumbs
                b.isShard = false;
                b.radius = 0.9 + Math.random() * 1.1;
                const spread = (Math.random() - 0.5) * 0.46;
                const bitSpeed = this.speed * (0.60 + Math.random() * 0.40);
                b.vx = Math.cos(angle + spread) * bitSpeed;
                b.vy = Math.sin(angle + spread) * bitSpeed;
                b.rot = 0;
                b.rotSpeed = 0;
            }
        }
        return this;
    }

    initDodgeballScrape(x, y, angle = 0, speed = 450, spreadRad = 1.05) {
        this.x = x;
        this.y = y;
        this.angle = angle;
        this.color = '#6b7280';
        this.colorNum = 0x6b7280;
        this.speed = Math.max(90, speed);
        const duration = 0.24; // Fades fast
        this.life = duration;
        this.maxLife = duration;
        this.baseOpacity = 0.85;
        this.dragRate = 4.4;
        this.isHarpoonScrape = true;
        this.isDodgeballScrape = true;

        const baseSpray = Math.max(110, this.speed * 0.68);
        const sizeBoost = Math.min(1.45, Math.max(0.75, 0.70 + this.speed / 1600));

        for (let i = 0; i < this.bits.length; i++) {
            const b = this.bits[i];
            const shadeRoll = i % 3;
            b.colorNum = (shadeRoll === 0) ? 0x9ca3af : ((shadeRoll === 1) ? 0x6b7280 : 0x4b5563);
            b.colorCss = (shadeRoll === 0) ? '#9ca3af' : ((shadeRoll === 1) ? '#6b7280' : '#4b5563');
            b.relX = (Math.random() - 0.5) * 6.0;
            b.relY = (Math.random() - 0.5) * 6.0;

            const spread = (Math.random() - 0.5) * 2.0 * spreadRad;
            // Varying speeds directly proportional to ball speed
            const bitSpeed = baseSpray * (0.30 + Math.random() * 1.15);
            b.vx = Math.cos(angle + spread) * bitSpeed;
            b.vy = Math.sin(angle + spread) * bitSpeed;

            if (i < 14) {
                // Gray brush-stroke / scrape shards (mockup style)
                b.isShard = true;
                b.length = (6.0 + Math.random() * 7.5) * sizeBoost;
                b.width = 1.5 + Math.random() * 1.6;
                b.rot = angle + spread;
                b.rotSpeed = (Math.random() - 0.5) * 14.0;
            } else {
                // Fine gray scrape flecks
                b.isShard = false;
                b.radius = (1.0 + Math.random() * 1.3) * sizeBoost;
                b.rot = 0;
                b.rotSpeed = 0;
            }
        }
        return this;
    }

    update(dt) {
        this.life -= dt;
        const drag = Math.max(0, 1.0 - (this.dragRate || 2.8) * dt);
        for (let i = 0; i < this.bits.length; i++) {
            const b = this.bits[i];
            b.relX += b.vx * dt;
            b.relY += b.vy * dt;
            b.vx *= drag;
            b.vy *= drag;
            if (b.isShard) {
                b.rot += b.rotSpeed * dt;
            }
        }
    }

    drawPixi(g) {
        if (this.life <= 0) return;
        const fade = this.isDodgeballScrape
            ? Math.pow(Math.max(0, this.life / this.maxLife), 1.35)
            : Math.min(1.0, this.life / (this.maxLife * 0.45));
        const alpha = this.baseOpacity * fade;
        if (alpha <= 0.01) return;

        for (let i = 0; i < this.bits.length; i++) {
            const b = this.bits[i];
            const px = this.x + b.relX;
            const py = this.y + b.relY;
            const cNum = (b.colorNum !== undefined) ? b.colorNum : this.colorNum;

            if (b.isShard) {
                const cosR = Math.cos(b.rot);
                const sinR = Math.sin(b.rot);
                const cosN = -sinR;
                const sinN = cosR;

                const p = b.polyScratch;
                p[0] = px + cosR * b.length * 0.65;
                p[1] = py + sinR * b.length * 0.65;
                p[2] = px + cosN * b.width * 0.5;
                p[3] = py + sinN * b.width * 0.5;
                p[4] = px - cosR * b.length * 0.45;
                p[5] = py - sinR * b.length * 0.45;
                p[6] = px - cosN * b.width * 0.5;
                p[7] = py - sinN * b.width * 0.5;

                g.lineStyle(0.8, 0x000000, alpha * 0.6);
                g.beginFill(cNum, alpha);
                g.drawPolygon(p);
                g.endFill();
            } else {
                g.lineStyle(0);
                g.beginFill(cNum, alpha);
                g.drawCircle(px, py, b.radius);
                g.endFill();
            }
        }
        g.lineStyle(0);
    }
}

const _impactPoly3 = new Array(6);
const _impactPoly4 = new Array(8);
const _impactPoly5 = new Array(10);

/**
 * HarpoonImpactFX
 * Emitted when a harpoon strikes a tusk or obstacle and causes direct impact / anchoring.
 * Renders random shaped and sized bits of debris (chips, flakes, jagged chunks, specks)
 * that fly outward away from the obstacle or tusk surface in a hydrodynamic animation,
 * tumbling and floating in water before smoothly fading out.
 * Strictly 80% opacity, zero slashes, zero per-frame heap allocations.
 * Obstacle impact uses obstacle color with facet lighting; tusk impact uses tusk slash color (#ffffff).
 */
class HarpoonImpactFX {
    constructor(x, y, angle = 0, color = '#6b7280', isTusk = false) {
        this.bits = [];
        const TOTAL_BITS = 22;
        for (let i = 0; i < TOTAL_BITS; i++) {
            this.bits.push({
                x: 0,
                y: 0,
                vx: 0,
                vy: 0,
                rot: 0,
                rotSpeed: 0,
                swayPhase: 0,
                swayFreq: 0,
                swayAmp: 0,
                buoyancyY: 0,
                size: 0,
                vertCount: 0, // 0 = circle speck, 3..5 = irregular polygon
                localVerts: new Float32Array(10), // [x0, y0, x1, y1, ...]
                colorNum: 0,
                colorStr: '',
                shadeFactor: 1.0
            });
        }
        this.init(x, y, angle, color, isTusk);
    }

    init(x, y, angle = 0, color = '#6b7280', isTusk = false) {
        this.x = x;
        this.y = y;
        this.angle = angle;
        this.isTusk = Boolean(isTusk);
        this.color = color || (this.isTusk ? '#ece3d4' : '#6b7280');
        this.colorNum = parseColorToNumber(this.color, this.isTusk ? 0xece3d4 : 0x6b7280);
        const duration = 0.65;
        this.life = duration;
        this.maxLife = duration;
        this.baseOpacity = 0.80; // Strictly 80% peak opacity
        this.isHarpoonImpact = true;

        // Initialize 22 random shaped and sized hydrodynamic debris bits
        for (let i = 0; i < this.bits.length; i++) {
            const b = this.bits[i];
            b.x = x;
            b.y = y;

            // Launch angle: radiating outward away from obstacle / tusk surface into open water
            // angle is the outward surface normal
            const spread = (Math.random() - 0.5) * 2.2; // ~126 degree outward ejection cone
            const launchAngle = angle + spread;

            // Varied velocities: fast fine ejecta, medium chips, heavier slow chunks
            let speed;
            if (this.isTusk) {
                speed = 100 + Math.random() * 180;
            } else if (i < 5) {
                // High-speed fine spray
                speed = 220 + Math.random() * 180;
            } else if (i < 16) {
                // Medium chips / flakes
                speed = 120 + Math.random() * 130;
            } else {
                // Heavy chunks
                speed = 50 + Math.random() * 80;
            }

            b.vx = Math.cos(launchAngle) * speed;
            b.vy = Math.sin(launchAngle) * speed;

            // Water fluid sway & micro-eddies
            b.swayPhase = Math.random() * Math.PI * 2;
            b.swayFreq = 2.0 + Math.random() * 2.5;
            b.swayAmp = 15.0 + Math.random() * 30.0;
            b.buoyancyY = (Math.random() - 0.45) * 16.0; // subtle vertical drift in water

            // Angular tumbling rotation in fluid
            b.rot = Math.random() * Math.PI * 2;
            b.rotSpeed = (Math.random() - 0.5) * 9.0;

            // Random shapes and sizes:
            // When hitting a tusk, chunks are strictly of the small variety (crumbs, splinters, small flakes <= 3.5px)
            // When hitting an obstacle, chunks include larger heavy chunks (up to 9.5px)
            if (this.isTusk) {
                if (i < 8) {
                    b.vertCount = 0; // tiny rounded crumb/speck (1.0 to 2.0px)
                    b.size = 1.0 + Math.random() * 1.0;
                } else if (i < 16) {
                    b.vertCount = 3; // small sharp triangular chip / splinter (1.6 to 2.8px)
                    b.size = 1.6 + Math.random() * 1.2;
                } else {
                    b.vertCount = (Math.random() < 0.6) ? 3 : 4; // small thin flake (2.0 to 3.4px)
                    b.size = 2.0 + Math.random() * 1.4;
                }
            } else {
                if (i < 5) {
                    b.vertCount = 0;
                    b.size = 1.2 + Math.random() * 1.5;
                } else if (i < 12) {
                    b.vertCount = 3;
                    b.size = 2.8 + Math.random() * 2.4;
                } else if (i < 18) {
                    b.vertCount = 4;
                    b.size = 4.2 + Math.random() * 2.8;
                } else {
                    b.vertCount = (Math.random() < 0.5) ? 4 : 5;
                    b.size = 6.0 + Math.random() * 3.5;
                }
            }

            // Generate irregular polygon vertices (randomized asymmetry & elongation)
            if (b.vertCount >= 3) {
                const stretch = 0.65 + Math.random() * 0.9; // aspect ratio elongation
                for (let k = 0; k < b.vertCount; k++) {
                    const vertAngle = (k / b.vertCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
                    const r = b.size * (0.6 + Math.random() * 0.7);
                    b.localVerts[k * 2] = Math.cos(vertAngle) * r * stretch;
                    b.localVerts[k * 2 + 1] = Math.sin(vertAngle) * r;
                }
            }

            // Natural coloration & facet lighting
            if (this.isTusk) {
                // Chunks take the tusk's color with subtle natural facet surface lighting
                b.shadeFactor = 0.90 + Math.random() * 0.20;
                b.colorNum = adjustColor(this.colorNum, b.shadeFactor);
                b.colorStr = '#' + b.colorNum.toString(16).padStart(6, '0');
            } else {
                b.shadeFactor = 0.82 + Math.random() * 0.36; // 0.82 (shadow) to 1.18 (highlight)
                b.colorNum = adjustColor(this.colorNum, b.shadeFactor);
                b.colorStr = '#' + b.colorNum.toString(16).padStart(6, '0');
            }
        }

        return this;
    }

    update(dt) {
        this.life -= dt;
        if (this.life <= 0) return;

        // Hydrodynamic water physics: rapid fluid drag damping
        const drag = Math.max(0, 1.0 - 3.6 * dt);
        const rotDrag = Math.max(0, 1.0 - 2.2 * dt);
        const perpX = -Math.sin(this.angle);
        const perpY = Math.cos(this.angle);
        const progress = Math.max(0, Math.min(1.0, 1.0 - (this.life / this.maxLife)));
        const swayFactor = (1.0 - progress * 0.4);

        for (let i = 0; i < this.bits.length; i++) {
            const b = this.bits[i];

            // Velocity drag damping
            b.vx *= drag;
            b.vy *= drag;

            // Lateral hydrodynamic wave curl & sway
            const sway = Math.sin(b.swayPhase + progress * b.swayFreq * Math.PI * 2) * b.swayAmp * swayFactor;

            // Apply displacement
            b.x += (b.vx + perpX * sway) * dt;
            b.y += (b.vy + perpY * sway + b.buoyancyY) * dt;

            // Tumbling rotation in fluid
            b.rot += b.rotSpeed * dt;
            b.rotSpeed *= rotDrag;
        }
    }

    drawPixi(g) {
        if (this.life <= 0) return;
        const progress = Math.max(0, Math.min(1.0, 1.0 - (this.life / this.maxLife)));
        const fade = Math.min(1.0, this.life / (this.maxLife * 0.45));
        const alpha = this.baseOpacity * Math.pow(fade, 1.15); // Strictly 80% peak opacity
        if (alpha <= 0.01) return;

        // 1. Initial Impact Compression Ring (0.0 to 0.16s)
        if (progress < 0.25) {
            const ringProg = progress / 0.25;
            const ringR = 4 + ringProg * 18;
            const ringAlpha = (1.0 - ringProg) * this.baseOpacity * 0.65;
            g.lineStyle(1.4 * (1.0 - ringProg), this.colorNum, ringAlpha);
            g.drawCircle(this.x, this.y, ringR);
        }

        // 2. Render Hydrodynamic Debris Bits (Random shapes and sizes)
        for (let i = 0; i < this.bits.length; i++) {
            const b = this.bits[i];

            if (b.vertCount === 0) {
                // Fine speck / crumb
                g.lineStyle(0);
                g.beginFill(b.colorNum, alpha);
                g.drawCircle(b.x, b.y, b.size);
                g.endFill();
            } else {
                // Irregular polygon chip / chunk
                const cosR = Math.cos(b.rot);
                const sinR = Math.sin(b.rot);
                let polyTarget;
                if (b.vertCount === 3) polyTarget = _impactPoly3;
                else if (b.vertCount === 4) polyTarget = _impactPoly4;
                else polyTarget = _impactPoly5;

                for (let k = 0; k < b.vertCount; k++) {
                    const lx = b.localVerts[k * 2];
                    const ly = b.localVerts[k * 2 + 1];
                    polyTarget[k * 2] = b.x + lx * cosR - ly * sinR;
                    polyTarget[k * 2 + 1] = b.y + lx * sinR + ly * cosR;
                }

                g.lineStyle(0.7, 0x000000, alpha * 0.5);
                g.beginFill(b.colorNum, alpha);
                g.drawPolygon(polyTarget);
                g.endFill();
            }
        }
        g.lineStyle(0);
    }
}

var _harpoonScrapePool = [];
function recycleHarpoonScrapeFX(fx) {
    if (fx instanceof HarpoonScrapeFX && _harpoonScrapePool.length < 50) {
        _harpoonScrapePool.push(fx);
    }
}
function getPooledHarpoonScrapeFX(x, y, angle, color, speed) {
    if (_harpoonScrapePool.length > 0) {
        const fx = _harpoonScrapePool.pop();
        return fx.init(x, y, angle, color, speed);
    }
    return new HarpoonScrapeFX(x, y, angle, color, speed);
}

var _harpoonImpactPool = [];
function recycleHarpoonImpactFX(fx) {
    if (fx instanceof HarpoonImpactFX && _harpoonImpactPool.length < 50) {
        _harpoonImpactPool.push(fx);
    }
}
function getPooledHarpoonImpactFX(x, y, angle, color, isTusk) {
    if (_harpoonImpactPool.length > 0) {
        const fx = _harpoonImpactPool.pop();
        return fx.init(x, y, angle, color, isTusk);
    }
    return new HarpoonImpactFX(x, y, angle, color, isTusk);
}

function spawnHarpoonScrapeFX(x, y, angle = 0, color = '#6b7280', speed = 650) {
    if (typeof particles === 'undefined' || !particles) return;
    if (typeof harpoonScrapeFXEnabled !== 'undefined' && !harpoonScrapeFXEnabled) return;
    const fx = getPooledHarpoonScrapeFX(x, y, angle, color, speed);
    particles.push(fx);
}

function getPooledDodgeballScrapeFX(x, y, angle = 0, speed = 450, spread = 1.05) {
    if (_harpoonScrapePool.length > 0) {
        const fx = _harpoonScrapePool.pop();
        return fx.initDodgeballScrape(x, y, angle, speed, spread);
    }
    const fx = new HarpoonScrapeFX(x, y, angle, '#6b7280', speed);
    return fx.initDodgeballScrape(x, y, angle, speed, spread);
}

function spawnDodgeballScrapeFX(x, y, angle = 0, speed = 450, spread = 1.05) {
    if (typeof particles === 'undefined' || !particles) return;
    const fx = getPooledDodgeballScrapeFX(x, y, angle, speed, spread);
    particles.push(fx);
}

function spawnHarpoonImpactFX(x, y, angle = 0, color = '#6b7280', isTusk = false) {
    if (typeof particles === 'undefined' || !particles) return;
    if (typeof harpoonImpactFXEnabled !== 'undefined' && !harpoonImpactFXEnabled) return;
    const fx = getPooledHarpoonImpactFX(x, y, angle, color, isTusk);
    particles.push(fx);

    // 2 to 6 bubbles accompany all harpoon_impact
    if (typeof bubbleParticles !== 'undefined' && Array.isArray(bubbleParticles)) {
        const bubbleCount = 2 + Math.floor(Math.random() * 5); // 2 to 6 bubbles
        const fnBubble = (typeof getPooledBubbleParticle === 'function')
            ? getPooledBubbleParticle
            : (typeof BubbleParticle === 'function' ? ((bx, by, bvx, bvy) => new BubbleParticle(bx, by, bvx, bvy)) : null);
        if (fnBubble) {
            for (let b = 0; b < bubbleCount; b++) {
                const bAng = angle + (Math.random() - 0.5) * 2.2;
                const bSpd = 30 + Math.random() * 80;
                const bVx = Math.cos(bAng) * bSpd;
                const bVy = Math.sin(bAng) * bSpd - (20 + Math.random() * 30);
                bubbleParticles.push(fnBubble(
                    x + (Math.random() - 0.5) * 6,
                    y + (Math.random() - 0.5) * 6,
                    bVx,
                    bVy,
                    90
                ));
            }
        }
    }
}


// Expose pooling utilities globally
if (typeof window !== 'undefined') {
    window.getPooledSpark = getPooledSpark;
    window.recycleSpark = recycleSpark;
    window.getPooledBubbleParticle = getPooledBubbleParticle;
    window.recycleBubbleParticle = recycleBubbleParticle;
    window.getPooledSiltParticle = getPooledSiltParticle;
    window.recycleSiltParticle = recycleSiltParticle;
    window.getPooledBloodDroplet = getPooledBloodDroplet;
    window.recycleBloodDroplet = recycleBloodDroplet;
    window.getPooledElectricZap = getPooledElectricZap;
    window.recycleElectricZap = recycleElectricZap;
    window.getPooledSliceSwoopParticle = getPooledSliceSwoopParticle;
    window.recycleSliceSwoopParticle = recycleSliceSwoopParticle;
    window.BodyMatterSplatterParticle = BodyMatterSplatterParticle;
    window.getPooledBodyMatterSplatter = getPooledBodyMatterSplatter;
    window.recycleBodyMatterSplatter = recycleBodyMatterSplatter;
    window.spawnBodyMatterSplatterFX = spawnBodyMatterSplatterFX;
    window.selectTuskCombatFXType = selectTuskCombatFXType;
    window.SliceSwoopParticle = SliceSwoopParticle;
    window.spawnSliceSwoopFX = spawnSliceSwoopFX;
    window.TuskClashStrikeFX = TuskClashStrikeFX;
    window.spawnTuskClashStrikeFX = spawnTuskClashStrikeFX;
    window.spawnSegmentCutCombatFX = spawnSegmentCutCombatFX;
    window.HarpoonScrapeFX = HarpoonScrapeFX;
    window.HarpoonImpactFX = HarpoonImpactFX;
    window.spawnHarpoonScrapeFX = spawnHarpoonScrapeFX;
    window.spawnDodgeballScrapeFX = spawnDodgeballScrapeFX;
    window.spawnHarpoonImpactFX = spawnHarpoonImpactFX;
    window.recycleHarpoonScrapeFX = recycleHarpoonScrapeFX;
    window.recycleHarpoonImpactFX = recycleHarpoonImpactFX;
    window.getPooledHarpoonScrapeFX = getPooledHarpoonScrapeFX;
    window.getPooledDodgeballScrapeFX = getPooledDodgeballScrapeFX;
    window.getPooledHarpoonImpactFX = getPooledHarpoonImpactFX;
    window.updateBubbleInteractions = updateBubbleInteractions;
}
if (typeof globalThis !== 'undefined') {
    globalThis.getPooledSpark = getPooledSpark;
    globalThis.recycleSpark = recycleSpark;
    globalThis.getPooledBubbleParticle = getPooledBubbleParticle;
    globalThis.recycleBubbleParticle = recycleBubbleParticle;
    globalThis.getPooledSiltParticle = getPooledSiltParticle;
    globalThis.recycleSiltParticle = recycleSiltParticle;
    globalThis.getPooledBloodDroplet = getPooledBloodDroplet;
    globalThis.recycleBloodDroplet = recycleBloodDroplet;
    globalThis.getPooledElectricZap = getPooledElectricZap;
    globalThis.recycleElectricZap = recycleElectricZap;
    globalThis.getPooledSliceSwoopParticle = getPooledSliceSwoopParticle;
    globalThis.recycleSliceSwoopParticle = recycleSliceSwoopParticle;
    globalThis.BodyMatterSplatterParticle = BodyMatterSplatterParticle;
    globalThis.getPooledBodyMatterSplatter = getPooledBodyMatterSplatter;
    globalThis.recycleBodyMatterSplatter = recycleBodyMatterSplatter;
    globalThis.spawnBodyMatterSplatterFX = spawnBodyMatterSplatterFX;
    globalThis.selectTuskCombatFXType = selectTuskCombatFXType;
    globalThis.SliceSwoopParticle = SliceSwoopParticle;
    globalThis.spawnSliceSwoopFX = spawnSliceSwoopFX;
    globalThis.TuskClashStrikeFX = TuskClashStrikeFX;
    globalThis.spawnTuskClashStrikeFX = spawnTuskClashStrikeFX;
    globalThis.spawnSegmentCutCombatFX = spawnSegmentCutCombatFX;
    globalThis.HarpoonScrapeFX = HarpoonScrapeFX;
    globalThis.HarpoonImpactFX = HarpoonImpactFX;
    globalThis.spawnHarpoonScrapeFX = spawnHarpoonScrapeFX;
    globalThis.spawnDodgeballScrapeFX = spawnDodgeballScrapeFX;
    globalThis.spawnHarpoonImpactFX = spawnHarpoonImpactFX;
    globalThis.recycleHarpoonScrapeFX = recycleHarpoonScrapeFX;
    globalThis.recycleHarpoonImpactFX = recycleHarpoonImpactFX;
    globalThis.getPooledHarpoonScrapeFX = getPooledHarpoonScrapeFX;
    globalThis.getPooledDodgeballScrapeFX = getPooledDodgeballScrapeFX;
    globalThis.getPooledHarpoonImpactFX = getPooledHarpoonImpactFX;
    globalThis.updateBubbleInteractions = updateBubbleInteractions;
}

