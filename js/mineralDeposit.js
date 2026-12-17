class MineralDeposit {
    constructor(x, y, hp = 15) {
        this.x = x;
        this.y = y;
        this.radius = 28 + Math.random() * 4; // ~28px-32px base radius
        this.maxHP = hp;
        this.hp = hp;
        this.isMineral = true;
        this.isDead = false;
        this.isDirty = true;
        this.hitFlashTimer = 0;
        this.graceTimer = 0;
        this.rotation = Math.random() * Math.PI * 2;
        const hasNoise = (typeof simplexNoise2D === 'function');
        const veinNoise = hasNoise ? simplexNoise2D(x * 0.0012 + 4.1, y * 0.0012 - 2.3) : 0;
        this.gemType = hasNoise ? ((veinNoise + (Math.random() - 0.5) * 0.35) >= 0 ? 'emerald' : 'amethyst') : (Math.random() < 0.5 ? 'emerald' : 'amethyst');
        this.gemColor = this.gemType === 'emerald' ? '#10b981' : '#a855f7';
        this.gemGlow = this.gemType === 'emerald' ? '#34d399' : '#c084fc';
        this.gemDark = this.gemType === 'emerald' ? '#047857' : '#7e22ce';

        this.vertices = [];
        const numVerts = 7 + Math.floor(Math.random() * 3);
        for (let i = 0; i < numVerts; i++) {
            const ang = (i / numVerts) * Math.PI * 2;
            const n = hasNoise
                ? ((simplexNoise2D(x * 0.02 + Math.cos(ang) * 1.5, y * 0.02 + Math.sin(ang) * 1.5) + 1) * 0.5)
                : Math.random();
            const r = this.radius * (0.82 + n * 0.36);
            this.vertices.push({ x: Math.cos(ang) * r, y: Math.sin(ang) * r });
        }

        this.facets = [];
        const numFacets = 3 + Math.floor(Math.random() * 3);
        for (let i = 0; i < numFacets; i++) {
            const fAng = (i / numFacets) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
            const fDist = this.radius * (0.25 + Math.random() * 0.45);
            const fSize = 7 + Math.random() * 7;
            this.facets.push({
                x: Math.cos(fAng) * fDist,
                y: Math.sin(fAng) * fDist,
                size: fSize,
                rot: Math.random() * Math.PI
            });
        }
    }

    takeDamage(amount = 1, attacker = null) {
        if (this.isDead) return false;
        if (this.graceTimer > 0) return false;

        if (harvestOnlyRobosMine && attacker) {
            const isMechanical = Boolean(attacker.isRobo || attacker.isMothership);
            if (!isMechanical) return false;
        }

        this.hp -= amount;
        this.hitFlashTimer = 0.15;
        this.isDirty = true;

        // Entities with over 1 health enter an invulnerability phase upon being hit!
        if (this.hp > 0 && this.maxHP > 1) {
            this.graceTimer = harvestMineralGrace;
        }

        try {
            if (typeof sfx !== 'undefined' && sfx) {
                if (typeof sfx.playMineralHit === 'function') sfx.playMineralHit(this.x, this.y);
                else if (typeof sfx.playClashAt === 'function') sfx.playClashAt(this.x, this.y);
                else if (typeof sfx.playClash === 'function') sfx.playClash();
                else if (typeof sfx.playTuskClash === 'function') sfx.playTuskClash();
            }
        } catch (e) {}
        for (let i = 0; i < 4; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 40 + Math.random() * 80;
            particles.push(new Spark(this.x, this.y, Math.cos(ang) * spd, Math.sin(ang) * spd, this.gemColor));
        }

        if (this.hp <= 0) {
            this.shatter(attacker);
        }
        return true;
    }

    shatter(attacker) {
        if (this.isDead) return;
        this.isDead = true;
        try {
            if (typeof sfx !== 'undefined' && sfx) {
                if (typeof sfx.playMineralHarvest === 'function') sfx.playMineralHarvest(this.x, this.y);
                else if (typeof sfx.playElectricZapAt === 'function') sfx.playElectricZapAt(this.x, this.y, 1.0, true);
                else if (typeof sfx.playZap === 'function') sfx.playZap();
                else if (typeof sfx.playDeath === 'function') sfx.playDeath(this.x, this.y);
            }
        } catch (e) {}

        // 4 to 6 rigid, tumbling mineral fragments as SeveredPart objects
        const fragCount = 4 + Math.floor(Math.random() * 3);
        for (let i = 0; i < fragCount; i++) {
            const ang = (i / fragCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
            const burstSpd = 60 + Math.random() * 120;
            const fragVx = Math.cos(ang) * burstSpd;
            const fragVy = Math.sin(ang) * burstSpd;
            const fRad = 8 + Math.random() * 6;
            const fX = this.x + Math.cos(ang) * (this.radius * 0.5);
            const fY = this.y + Math.sin(ang) * (this.radius * 0.5);

            const fragNode = { x: fX, y: fY, radius: fRad, angle: ang, vx: fragVx, vy: fragVy };
            const fragNode2 = { x: fX - Math.cos(ang) * 10, y: fY - Math.sin(ang) * 10, radius: fRad * 0.75, angle: ang, vx: fragVx, vy: fragVy };

            const isGemPiece = (i % 2 === 0);
            const pieceColor = isGemPiece ? this.gemColor : '#475569';
            const spin = (Math.random() - 0.5) * 6.0;

            const part = new SeveredPart(
                [fragNode, fragNode2],
                pieceColor,
                { x: fragVx, y: fragVy },
                spin,
                false,
                false,
                0,
                fRad * 2,
                false,
                false,
                '',
                10
            );
            part.isMineralFragment = true;
            part.bleedTimer = 0;
            part.electricTimer = 0;
            part.mouthBubbleTimer = 0;
            part.gemColor = this.gemColor;
            part.gemType = this.gemType;
            ragdollPieces.push(part);
        }

        for (let i = 0; i < 16; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 70 + Math.random() * 140;
            particles.push(new Spark(this.x, this.y, Math.cos(ang) * spd, Math.sin(ang) * spd, i % 2 === 0 ? this.gemColor : '#94a3b8'));
        }
    }

    resolveCircleCollision(nodeX, nodeY, nodeRadius) {
        if (this.isDead) return null;
        const dx = nodeX - this.x;
        const dy = nodeY - this.y;
        const d = Math.hypot(dx, dy);
        const minD = this.radius + nodeRadius;
        if (d < minD && d > 0.001) {
            const overlap = minD - d;
            return {
                nx: dx / d,
                ny: dy / d,
                overlap: overlap
            };
        }
        return null;
    }

    update(dt) {
        if (this.hitFlashTimer > 0) {
            this.hitFlashTimer -= dt;
            this.isDirty = true;
        }
        if (this.graceTimer > 0) {
            this.graceTimer -= dt;
            this.isDirty = true;
        }
    }
}

function spawnMineralDeposit(x, y) {
    if (x === undefined || y === undefined) {
        let attempts = 0;
        const pad = 350;
        const hasNoise = (typeof simplexNoise2D === 'function');
        let bestX, bestY, bestScore = -Infinity;
        let validFound = 0;
        while (attempts < 50 && validFound < 4) {
            attempts++;
            const tx = pad + Math.random() * (ARENA_SIZE - pad * 2);
            const ty = pad + Math.random() * (ARENA_SIZE - pad * 2);
            if (dist(tx, ty, ARENA_SIZE / 2, ARENA_SIZE / 2) < 320) continue;
            let farEnough = true;
            for (let d of mineralDeposits) {
                if (dist(tx, ty, d.x, d.y) < 180) { farEnough = false; break; }
            }
            if (farEnough) {
                validFound++;
                const score = hasNoise ? Math.abs(simplexNoise2D(tx * 0.0012 + 4.1, ty * 0.0012 - 2.3)) : 0;
                if (score > bestScore) {
                    bestScore = score;
                    bestX = tx;
                    bestY = ty;
                }
                if (!hasNoise || score > 0.35) break;
            }
        }
        x = bestX;
        y = bestY;
        if (x === undefined) {
            x = pad + Math.random() * (ARENA_SIZE - pad * 2);
            y = pad + Math.random() * (ARENA_SIZE - pad * 2);
        }
    }
    const deposit = new MineralDeposit(x, y, harvestMineralHP);
    mineralDeposits.push(deposit);
    return deposit;
}
