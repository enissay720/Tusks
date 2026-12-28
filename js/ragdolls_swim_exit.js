/**
 * js/ragdolls_swim_exit.js
 * Dodgeball corpse permanent-daze swim-to-wall exit kinematics & border clamping.
 */
(function () {
    class _SeveredExitExt {
    getTuskLine() {
        const head = (this.nodes && this.nodes[0]) ? this.nodes[0] : null;
        if (!head) return { rootX: 0, rootY: 0, tipX: 0, tipY: 0 };
        const ang = (head.angle !== undefined) ? head.angle : (this.angle || 0);
        const snoutDist = (head.radius || (this.baseWidth ? this.baseWidth * 0.5 : 14)) * 0.85;
        const rootX = head.x + Math.cos(ang) * snoutDist;
        const rootY = head.y + Math.sin(ang) * snoutDist;
        const tLen = (this.hasTusk === false) ? 0 : (this.tuskLength || 0);
        return {
            rootX,
            rootY,
            tipX: rootX + Math.cos(ang) * tLen,
            tipY: rootY + Math.sin(ang) * tLen
        };
    }

    _clampCorpseToStadiumBorders(arenaW, arenaH) {
        if (!this.nodes || this.nodes.length === 0) return;
        for (let i = 0; i < this.nodes.length; i++) {
            const n = this.nodes[i];
            const pad = Math.max(15, n.radius || 14);
            if (n.x < pad) { n.x = pad; if ((n.vx || 0) < 0) n.vx = Math.abs(n.vx) * 0.6; }
            if (n.x > arenaW - pad) { n.x = arenaW - pad; if ((n.vx || 0) > 0) n.vx = -Math.abs(n.vx) * 0.6; }
            if (n.y < pad) { n.y = pad; if ((n.vy || 0) < 0) n.vy = Math.abs(n.vy) * 0.6; }
            if (n.y > arenaH - pad) { n.y = arenaH - pad; if ((n.vy || 0) > 0) n.vy = -Math.abs(n.vy) * 0.6; }
        }
        if (this.hasHead && (this.tuskLength || 0) > 0) {
            const tusk = this.getTuskLine();
            let shiftX = 0;
            let shiftY = 0;
            if (tusk.tipX < 0) shiftX = -tusk.tipX;
            else if (tusk.tipX > arenaW) shiftX = arenaW - tusk.tipX;
            if (tusk.tipY < 0) shiftY = -tusk.tipY;
            else if (tusk.tipY > arenaH) shiftY = arenaH - tusk.tipY;
            if (shiftX !== 0 || shiftY !== 0) {
                for (let i = 0; i < this.nodes.length; i++) {
                    this.nodes[i].x = Math.max(15, Math.min(arenaW - 15, this.nodes[i].x + shiftX));
                    this.nodes[i].y = Math.max(15, Math.min(arenaH - 15, this.nodes[i].y + shiftY));
                }
            }
        }
    }

    _getDodgeballExitWallInfo() {
        const head = (this.nodes && this.nodes[0]) ? this.nodes[0] : this;
        const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 2200));
        const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 1320));
        const leftTeam = (typeof dodgeballLeftTeam !== 'undefined') ? dodgeballLeftTeam : 1;
        const teamVal = this.jerseyTeam || this.team;
        const isLeftSide = (teamVal === 1 || teamVal === 2) ? (teamVal === leftTeam) : (head.x < arenaW * 0.5);
        const wallX = isLeftSide ? 0 : arenaW;
        const snoutDist = ((head && head.radius) ? head.radius : 14) * 0.85;
        const effectiveTuskLen = (this.hasTusk === false) ? 0 : (typeof this.tuskLength === 'number' ? Math.max(0, this.tuskLength) : 42);
        const tuskReach = snoutDist + effectiveTuskLen;
        const stopOffsetFromWall = Math.max(16, tuskReach);
        const stopX = isLeftSide ? stopOffsetFromWall : (arenaW - stopOffsetFromWall);
        const distBeforeStop = isLeftSide ? (head.x - stopX) : (stopX - head.x);
        return { arenaW, arenaH, isLeftSide, wallX, stopX, distBeforeStop };
    }

    startDodgeballSwimExit() {
        if (this.isSwimmingToWall) return;
        this.isSwimmingToWall = true;
        this.hasReachedBackWall = false;
        this.life = 0.01;
        this.swimToWallElapsed = 0;
        this.swimFadeTimer = 0;
        this.corpseAlpha = 0.90;
        this.hasHitFloor = true;
        const startElev = Math.max(0, Math.min(1.0, this.sinkElevation !== undefined ? this.sinkElevation : (this.floorDepth !== undefined ? (1.0 - this.floorDepth / 40) : 0)));
        this._getUpStartElev = startElev;
        this.getUpElapsed = 0;
        this.getUpDuration = (startElev < 0.999) ? Math.max(0.05, 0.55 * (1.0 - startElev)) : 0;
        this.isGettingUp = (this.getUpDuration > 0);
        if (!this.isGettingUp) {
            this.sinkElevation = 1.0;
            this.floorDepth = 0;
        }
        const info = this._getDodgeballExitWallInfo();
        const head = (this.nodes && this.nodes[0]) ? this.nodes[0] : null;
        const headY = head ? head.y : (info.arenaH * 0.5);
        this._swimLockedY = Math.max(30, Math.min(info.arenaH - 30, headY));
        this._swimAngle = (head && head.angle !== undefined) ? head.angle : (this.angle || 0);
        this.swimClampLimitX = info.stopX;
    }

    updateDodgeballSwimExit(dt) {
        if (!this.nodes || this.nodes.length === 0) {
            this.corpseAlpha = 0;
            this.isSwimmingToWall = false;
            this.isGettingUp = false;
            this.hasBurstIntoOrbs = true;
            this.life = 0;
            return;
        }
        this.life = 0.01;
        this.angularVel = 0;

        // Smoothly reverse the floor sink/shrink animation (body & shadow back to 1.0 normal size) right before swimming back
        if (this.isGettingUp) {
            this.corpseAlpha = 0.90;
            this.getUpElapsed += dt;
            const u = (this.getUpDuration > 0) ? Math.min(1.0, this.getUpElapsed / this.getUpDuration) : 1.0;
            const smoothU = u * u * (3.0 - 2.0 * u);
            this.sinkElevation = this._getUpStartElev + (1.0 - this._getUpStartElev) * smoothU;
            this.floorDepth = Math.max(0, Math.min(40, (1.0 - this.sinkElevation) * 40));

            for (let i = 0; i < this.nodes.length; i++) {
                this.nodes[i].vx = 0;
                this.nodes[i].vy = 0;
            }

            if (u >= 1.0) {
                this.sinkElevation = 1.0;
                this.floorDepth = 0;
                this.isGettingUp = false;
                const info = this._getDodgeballExitWallInfo();
                const head = this.nodes[0];
                if (head) {
                    this._swimLockedY = Math.max(30, Math.min(info.arenaH - 30, head.y));
                    this._swimAngle = (head.angle !== undefined) ? head.angle : (this.angle || 0);
                }
            }
            return;
        }

        this.swimToWallElapsed += dt;
        this.sinkElevation = 1.0;
        this.floorDepth = 0;

        const info = this._getDodgeballExitWallInfo();
        const head = this.nodes[0];
        const targetDirX = info.isLeftSide ? -1 : 1;
        const targetAng = info.isLeftSide ? Math.PI : 0;

        // Turn smoothly to strictly FRONT-facing toward this team's back wall
        let curAng = (this._swimAngle !== undefined) ? this._swimAngle : (head.angle !== undefined ? head.angle : this.angle);
        let diffAng = targetAng - curAng;
        while (diffAng > Math.PI) diffAng -= Math.PI * 2;
        while (diffAng < -Math.PI) diffAng += Math.PI * 2;
        const turnRate = 9.0 * dt;
        if (Math.abs(diffAng) <= turnRate) {
            curAng = targetAng;
        } else {
            curAng += Math.sign(diffAng) * turnRate;
        }
        while (curAng > Math.PI) curAng -= Math.PI * 2;
        while (curAng < -Math.PI) curAng += Math.PI * 2;
        this._swimAngle = curAng;

        const facingAlign = Math.max(0.0, Math.cos(targetAng - curAng));
        const ramp = Math.min(1.0, this.swimToWallElapsed / 0.22);
        const swimSpd = this.hasReachedBackWall ? 0 : (380 * (0.15 + 0.85 * ramp * facingAlign));

        head.vx = targetDirX * swimSpd;
        head.x += head.vx * dt;

        // Hold exact Y lane of the court while swimming straight horizontally
        const lockedY = (this._swimLockedY !== undefined) ? this._swimLockedY : head.y;
        head.y += (lockedY - head.y) * Math.min(1.0, 10.0 * dt);
        head.vy = 0;
        head.angle = curAng;

        // Clamp head so the tusk stops cleanly at the back stadium wall (never past border)
        if (info.isLeftSide && head.x < info.stopX) {
            head.x = info.stopX;
        } else if (!info.isLeftSide && head.x > info.stopX) {
            head.x = info.stopX;
        }

        // Exact live-narwhal updateSpine kinematics so tail & body swim naturally behind facing head
        const maxBend = this.isMothership ? 0.35 : (typeof advMaxSpineBend !== 'undefined' ? advMaxSpineBend : 0.42);
        this._swimPhase += dt * ((swimSpd * 0.04) + 4.0);
        const segCount = this.nodes.length;
        for (let i = 1; i < segCount; i++) {
            const prev = this.nodes[i - 1];
            const curr = this.nodes[i];
            const dx = curr.x - prev.x;
            const dy = curr.y - prev.y;
            const rawTrailAng = Math.atan2(dy, dx);
            const idealTrailAng = prev.angle + Math.PI;
            let bendDiff = rawTrailAng - idealTrailAng;
            while (bendDiff > Math.PI) bendDiff -= Math.PI * 2;
            while (bendDiff < -Math.PI) bendDiff += Math.PI * 2;
            if (Math.abs(bendDiff) > maxBend) {
                bendDiff = Math.sign(bendDiff) * maxBend;
            }
            const constrainedTrailAng = idealTrailAng + bendDiff;
            curr.x = prev.x + Math.cos(constrainedTrailAng) * this.segmentDist;
            curr.y = prev.y + Math.sin(constrainedTrailAng) * this.segmentDist;

            let nodeAng = constrainedTrailAng + Math.PI;
            while (nodeAng > Math.PI) nodeAng -= Math.PI * 2;
            while (nodeAng < -Math.PI) nodeAng += Math.PI * 2;
            curr.angle = nodeAng;

            if (i >= 2) {
                const swayRatio = (i - 1) / Math.max(1, segCount - 1);
                const swayMag = swayRatio * (this.hasReachedBackWall ? 0.65 : 1.5);
                const sway = Math.sin(this._swimPhase - i * 0.45) * swayMag;
                curr.x += -Math.sin(nodeAng) * sway;
                curr.y += Math.cos(nodeAng) * sway;
            }
        }
        this.angle = head.angle;
        this._clampCorpseToStadiumBorders(info.arenaW, info.arenaH);

        // Do not fade until the tusk reaches the back of the stadium; then fade over 1.0 second
        if (!this.hasReachedBackWall) {
            const tusk = this.getTuskLine();
            const tuskReached = info.isLeftSide
                ? (tusk.tipX <= 2.0 || head.x <= info.stopX + 1.5)
                : (tusk.tipX >= info.arenaW - 2.0 || head.x >= info.stopX - 1.5);
            if ((facingAlign > 0.95 && tuskReached) || this.swimToWallElapsed >= 6.0) {
                this.hasReachedBackWall = true;
                this.swimFadeTimer = 0;
            }
            this.corpseAlpha = 0.90;
        } else {
            this.swimFadeTimer += dt;
            this.corpseAlpha = Math.max(0, 0.90 * (1.0 - (this.swimFadeTimer / 1.0)));
            if (this.corpseAlpha <= 0.005 || this.swimFadeTimer >= 1.0) {
                this.corpseAlpha = 0;
                this.isSwimmingToWall = false;
                this.hasBurstIntoOrbs = true;
                this.life = 0;
            }
        }
    }

    }
    for (const k of Object.getOwnPropertyNames(_SeveredExitExt.prototype)) {
        if (k !== 'constructor') SeveredPart.prototype[k] = _SeveredExitExt.prototype[k];
    }
}());
