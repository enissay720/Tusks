/**
 * js/sfx/sfx_combat.js
 * Combat, clash, slice, dash, bubble, silt, mine, shield, and electric SFX.
 */
(function () {
    class _SfxCombat {
    playClash(vol = 1.0) {
        const now = Date.now();
        if (now - this.lastClashTime < 35) return; // voice rate limit
        this.lastClashTime = now;

        if (this.useTone && this.clashMetal) {
            try {
                this.clashMetal.triggerAttackRelease("260", "16n", undefined, Math.min(1.0, vol * 0.9));
                return;
            } catch (e) {}
        }

        // Native Web Audio Fallback
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(1700, t);
            osc.frequency.exponentialRampToValueAtTime(320, t + 0.12);
            gain.gain.setValueAtTime(0.20 * vol, t);
            gain.gain.exponentialRampToValueAtTime(0.005, t + 0.12);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.13);
        } catch (e) {}
    }

    playClashAt(x, y, volScale = 1.0) {
        const vol = this.getSpatialVolume(x, y) * volScale;
        if (vol > 0.001) this.playClash(vol);
    }

    playMeatySlice(vol = 1.0, isFatal = false) {
        if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return;
        const now = Date.now();
        if (!isFatal && now - this.lastMeatySliceTime < 40) return;
        this.lastMeatySliceTime = now;
        this.lastSliceTime = now;

        const v = Math.min(1.0, vol * (isFatal ? 1.3 : 1.0));

        if (this.useTone && this.meatyThud) {
            try {
                // 1. Razor-sharp steel sword cutting edge transient (keen edge whistling through flesh)
                if (this.bladeCutSynth) {
                    this.bladeCutSynth.triggerAttackRelease(isFatal ? "E4" : "A4", "32n", undefined, Math.min(1.0, v * 0.95));
                }
                if (this.bladeIncisionNoise) {
                    this.bladeIncisionNoise.triggerAttackRelease("32n", undefined, Math.min(1.0, v * 0.90));
                }

                // 2. Visceral wet flesh parting & tissue squelch
                if (this.meatySquelch) {
                    this.meatySquelch.triggerAttackRelease(isFatal ? "G3" : "B3", "16n", undefined, Math.min(1.0, v * 0.92));
                }

                // 3. Dense, solid meat impact chop (zero hollow tube boom)
                const note = isFatal ? "D1" : "F1";
                this.meatyThud.triggerAttackRelease(note, "16n", undefined, Math.min(0.85, v * 0.70));

                if (this.meatyNoise) {
                    this.meatyNoise.triggerAttackRelease("16n", undefined, Math.min(0.85, v * 0.75));
                }
                return;
            } catch (e) {}
        }

        // Native Web Audio Fallback: Razor-sharp sword blade incision + wet tissue parting + dense solid meat chop
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;

            // 1. Keen steel sword blade incision transient (high-frequency cutting blade glide, NO tube pitch sweep)
            const bladeOsc = this.ctx.createOscillator();
            const bladeGain = this.ctx.createGain();
            bladeOsc.type = 'sawtooth';
            bladeOsc.frequency.setValueAtTime(isFatal ? 2800 : 3400, t);
            bladeOsc.frequency.exponentialRampToValueAtTime(1400, t + 0.04);
            bladeGain.gain.setValueAtTime(0.24 * v, t);
            bladeGain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
            bladeOsc.connect(bladeGain);
            bladeGain.connect(this.ctx.destination);
            bladeOsc.start(t);
            bladeOsc.stop(t + 0.05);

            // 2. High-frequency steel blade friction noise burst
            if (this.noiseBuffer) {
                const bNoise = this.ctx.createBufferSource();
                bNoise.buffer = this.noiseBuffer;
                const bFilter = this.ctx.createBiquadFilter();
                bFilter.type = 'highpass';
                bFilter.frequency.setValueAtTime(2600, t);
                const bGain = this.ctx.createGain();
                bGain.gain.setValueAtTime(0.18 * v, t);
                bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
                bNoise.connect(bFilter);
                bFilter.connect(bGain);
                bGain.connect(this.ctx.destination);
                bNoise.start(t);
                bNoise.stop(t + 0.05);
            }

            // 3. Solid damped meat impact chop (tight, dry meat chop - NO hollow sine tube drop)
            const chopOsc = this.ctx.createOscillator();
            const chopGain = this.ctx.createGain();
            chopOsc.type = 'triangle';
            chopOsc.frequency.setValueAtTime(isFatal ? 110 : 135, t);
            chopOsc.frequency.exponentialRampToValueAtTime(55, t + 0.035);
            chopGain.gain.setValueAtTime(0.22 * v, t);
            chopGain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
            chopOsc.connect(chopGain);
            chopGain.connect(this.ctx.destination);
            chopOsc.start(t);
            chopOsc.stop(t + 0.065);

            // 4. Visceral wet flesh parting & squelch transient
            const squelch = this.ctx.createOscillator();
            const sGain = this.ctx.createGain();
            squelch.type = 'sawtooth';
            squelch.frequency.setValueAtTime(isFatal ? 620 : 780, t);
            squelch.frequency.exponentialRampToValueAtTime(190, t + 0.08);
            sGain.gain.setValueAtTime(0.16 * v, t);
            sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
            squelch.connect(sGain);
            sGain.connect(this.ctx.destination);
            squelch.start(t);
            squelch.stop(t + 0.09);
        } catch (e) {}
    }

    playMeatySliceAt(x, y, isFatal = false) {
        const vol = this.getSpatialVolume(x, y);
        if (vol > 0) this.playMeatySlice(vol, isFatal);
    }

    playMetalRip(vol = 1.0, isFatal = false) {
        if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return;
        const now = Date.now();
        if (!isFatal && now - this.lastMetalRipTime < 45) return;
        this.lastMetalRipTime = now;

        const v = Math.min(1.0, vol * (isFatal ? 1.3 : 1.0));

        if (this.useTone && this.metalRipSynth) {
            try {
                this.metalRipSynth.triggerAttackRelease("190", "16n", undefined, v);
                if (this.metalScrapeSynth) {
                    this.metalScrapeSynth.triggerAttackRelease(isFatal ? "D2" : "F#2", "16n", undefined, Math.min(0.9, v * 0.8));
                }
                return;
            } catch (e) {}
        }

        // Native Web Audio Fallback: Two detuned inharmonic sawteeth sweeping downwards
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const osc1 = this.ctx.createOscillator();
            const osc2 = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc1.type = 'sawtooth';
            osc1.frequency.setValueAtTime(760, t);
            osc1.frequency.exponentialRampToValueAtTime(140, t + 0.18);

            osc2.type = 'sawtooth';
            osc2.frequency.setValueAtTime(1120, t); // tritone dissonance
            osc2.frequency.exponentialRampToValueAtTime(190, t + 0.18);

            gain.gain.setValueAtTime(0.24 * v, t);
            gain.gain.exponentialRampToValueAtTime(0.005, t + 0.18);

            osc1.connect(gain);
            osc2.connect(gain);
            gain.connect(this.ctx.destination);

            osc1.start(t);
            osc2.start(t);
            osc1.stop(t + 0.19);
            osc2.stop(t + 0.19);
        } catch (e) {}
    }

    playMetalRipAt(x, y, isFatal = false) {
        const vol = this.getSpatialVolume(x, y);
        if (vol > 0) this.playMetalRip(vol, isFatal);
    }

    playSlice(vol = 1.0) {
        if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return;
        this.playMeatySlice(vol);
    }

    playSliceAt(x, y) {
        if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return;
        this.playMeatySliceAt(x, y);
    }

    playDash(vol = 1.0) {
        const volMulti = (typeof dashSfxVolume !== 'undefined') ? dashSfxVolume : 0.85;
        const v = Math.max(0, Math.min(1.5, vol * volMulti));
        if (v <= 0.001) return;

        if (this.useTone && this.dashDisplacementNoise) {
            try {
                this.dashDisplacementNoise.triggerAttackRelease("4n", undefined, Math.min(0.9, v * 0.75));
                const swell = this.dashFluidSwell || this.dashDisplacementSub;
                if (swell) {
                    const t = Tone.now();
                    // Smooth, rounded fluid displacement swell (gentle glide up and down, zero drum kick/thud)
                    swell.triggerAttackRelease(50, "4n", t, Math.min(0.7, v * 0.5));
                    if (swell.frequency) {
                        swell.frequency.setValueAtTime(50, t);
                        swell.frequency.linearRampTo(64, 0.08, t + 0.02);
                        swell.frequency.exponentialRampTo(38, 0.28, t + 0.12);
                    }
                }
                return;
            } catch (e) {}
        }

        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(280, t);

            // Smooth fluid swell (soft attack linear ramp, zero percussive thud)
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(50, t);
            osc.frequency.linearRampToValueAtTime(64, t + 0.09);
            osc.frequency.exponentialRampToValueAtTime(36, t + 0.36);

            gain.gain.setValueAtTime(0.001, t);
            gain.gain.linearRampToValueAtTime(0.16 * v, t + 0.08);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);

            osc.connect(gain);
            gain.connect(filter);
            filter.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.37);

            // Soft hydrodynamic fluid turbulence surge (smooth rise and release)
            if (this.noiseBuffer) {
                const noise = this.ctx.createBufferSource();
                noise.buffer = this.noiseBuffer;
                const nGain = this.ctx.createGain();
                nGain.gain.setValueAtTime(0.001, t);
                nGain.gain.linearRampToValueAtTime(0.18 * v, t + 0.06);
                nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
                noise.connect(nGain);
                nGain.connect(filter);
                noise.start(t);
                noise.stop(t + 0.33);
            }
        } catch (e) {}
    }

    playDashAt(x, y, volScale = 1.0) {
        const vol = this.getSpatialVolume(x, y) * volScale;
        if (vol > 0.001) this.playDash(vol);
    }

    playWaterDash(vol = 1.0) {
        this.playDash(vol);
    }

    playWaterDashAt(x, y, volScale = 1.0) {
        this.playDashAt(x, y, volScale);
    }

    playTuskLock(vol = 1.0) {
        const v = Math.max(0, Math.min(1.0, vol));
        if (v <= 0.001) return;
        if (this.useTone && this.clashMetal) {
            try {
                this.clashMetal.triggerAttackRelease("380", "32n", undefined, Math.min(0.65, v * 0.45));
                return;
            } catch (e) {}
        }
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(920, t);
            osc.frequency.exponentialRampToValueAtTime(420, t + 0.05);
            gain.gain.setValueAtTime(0.11 * v, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.06);
        } catch (e) {}
    }

    playTuskLockAt(x, y) {
        const vol = this.getSpatialVolume(x, y);
        if (vol > 0.001) this.playTuskLock(vol);
    }

    playBiteSFX(vol = 1.0) {
        const v = Math.max(0, Math.min(1.0, vol));
        if (v <= 0.001) return;
        if (this.useTone && this.meatySquelch) {
            try {
                this.meatySquelch.triggerAttackRelease("D4", "32n", undefined, Math.min(0.55, v * 0.40));
                return;
            } catch (e) {}
        }
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(340, t);
            osc.frequency.exponentialRampToValueAtTime(110, t + 0.045);
            gain.gain.setValueAtTime(0.10 * v, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.055);
        } catch (e) {}
    }

    playBiteSFXAt(x, y) {
        const vol = this.getSpatialVolume(x, y);
        if (vol > 0.001) this.playBiteSFX(vol);
    }

    initDazeTone() {
        if (typeof Tone === 'undefined' || !this.limiter) return;
        try {
            this.dazeMasterGain = new Tone.Gain(0).connect(this.limiter);

            // Ringing Ear (Concussion Tinnitus: dual beating high sine tones)
            this.dazeRingGain = new Tone.Gain(0).connect(this.dazeMasterGain);
            this.dazeRingOscA = new Tone.Oscillator(3240, 'sine').connect(this.dazeRingGain);
            this.dazeRingOscB = new Tone.Oscillator(3244.5, 'sine').connect(this.dazeRingGain);
            this.dazeRingOscA.volume.value = -23;
            this.dazeRingOscB.volume.value = -28;
        } catch (e) {}
    }

    _ensureNativeDazeNodes() {
        if (!this.ctx) return false;
        if (this.nativeDazeNodes) return true;
        try {
            const t = this.ctx.currentTime;
            const masterGain = this.ctx.createGain();
            masterGain.gain.setValueAtTime(0, t);
            masterGain.connect(this.ctx.destination);

            // Ringing Ear dual oscillators
            const ringGain = this.ctx.createGain();
            ringGain.gain.setValueAtTime(0, t);
            ringGain.connect(masterGain);

            const ringOscA = this.ctx.createOscillator();
            ringOscA.type = 'sine';
            ringOscA.frequency.setValueAtTime(3240, t);
            ringOscA.connect(ringGain);
            ringOscA.start(t);

            const ringOscB = this.ctx.createOscillator();
            ringOscB.type = 'sine';
            ringOscB.frequency.setValueAtTime(3244.5, t);
            ringOscB.connect(ringGain);
            ringOscB.start(t);

            this.nativeDazeNodes = { masterGain, ringGain, ringOscA, ringOscB };
            return true;
        } catch (e) {
            return false;
        }
    }

    updateDazeSFX(dazeFactor = 0, dt = 0.016) {
        const lvl = Math.max(0, Math.min(1.0, Number(dazeFactor) || 0));
        this.dazeFactor = lvl;
        if (lvl <= 0.001) {
            this.stopDazeSFX();
            return;
        }

        if (this.useTone && this.dazeMasterGain) {
            try {
                if (!this.dazeToneStarted) {
                    if (this.dazeRingOscA) this.dazeRingOscA.start();
                    if (this.dazeRingOscB) this.dazeRingOscB.start();
                    this.dazeToneStarted = true;
                }
                this.dazeMasterGain.gain.rampTo(lvl, 0.05);
                if (this.dazeRingGain) this.dazeRingGain.gain.rampTo(0.765 * lvl, 0.05);
                return;
            } catch (e) {}
        }

        if (!this._ensureNativeDazeNodes()) return;
        try {
            const t = this.ctx.currentTime;
            const n = this.nativeDazeNodes;
            n.masterGain.gain.setTargetAtTime(lvl, t, 0.04);
            n.ringGain.gain.setTargetAtTime(0.0495 * lvl, t, 0.04);
        } catch (e) {}
    }

    stopDazeSFX() {
        this.dazeFactor = 0;
        if (this.useTone && this.dazeMasterGain) {
            try {
                this.dazeMasterGain.gain.rampTo(0, 0.06);
                if (this.dazeRingGain) this.dazeRingGain.gain.rampTo(0, 0.06);
            } catch (e) {}
        }
        if (this.nativeDazeNodes && this.ctx) {
            try {
                const t = this.ctx.currentTime;
                this.nativeDazeNodes.masterGain.gain.setTargetAtTime(0, t, 0.04);
                this.nativeDazeNodes.ringGain.gain.setTargetAtTime(0, t, 0.04);
            } catch (e) {}
        }
    }

    playRetract() {
        // Deprecated: RMB dash uses smooth playDash() and never produces collision thuds
        return;
    }

    playBubbleSpawn(vol = 1.0, radius = 5.0) {
        const now = Date.now();
        if (now - this.lastBubbleSpawnTime < 16) return; // rate limit rapid bubble bursts
        this.lastBubbleSpawnTime = now;
        this.lastBubbleTime = now;

        const volMulti = (typeof bubbleSfxVolume !== 'undefined') ? bubbleSfxVolume : 0.50;
        const v = vol * volMulti; // 50% quieter baseline

        // Minnaert resonant frequency: smaller bubbles produce higher pitch, larger bubbles produce deeper bloop
        const normR = Math.max(0, Math.min(1.0, ((radius || 5.0) - 2.0) / 8.0));
        const freq = Math.round(1150 - normR * 680 + (Math.random() - 0.5) * 60);

        if (this.useTone && this.bubbleSpawnSynth) {
            try {
                this.bubbleSpawnSynth.triggerAttackRelease(freq, "32n", undefined, Math.min(0.65, v * 0.45));
                return;
            } catch (e) {}
        }

        // Native Web Audio Fallback: Minnaert bubble formation upward chirp
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, t);
            osc.frequency.exponentialRampToValueAtTime(freq * 1.30, t + 0.04);
            gain.gain.setValueAtTime(0.12 * v, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.05);
        } catch (e) {}
    }

    playBubbleSpawnAt(x, y, radius = 5.0) {
        const vol = this.getSpatialVolume(x, y);
        if (vol > 0) this.playBubbleSpawn(vol, radius);
    }

    playBubblePop(vol = 1.0, radius = 5.0) {
        const now = Date.now();
        if (now - this.lastBubblePopTime < 16) return;
        this.lastBubblePopTime = now;
        this.lastBubbleTime = now;

        const volMulti = (typeof bubbleSfxVolume !== 'undefined') ? bubbleSfxVolume : 0.50;
        const v = vol * volMulti; // 50% quieter baseline

        // Bubble burst transient: rapid high frequency downward release
        const normR = Math.max(0, Math.min(1.0, ((radius || 5.0) - 2.0) / 8.0));
        const freq = Math.round(2100 - normR * 1100 + (Math.random() - 0.5) * 100);

        if (this.useTone && (this.bubblePopSynth || this.bubbleSynth)) {
            try {
                const synth = this.bubblePopSynth || this.bubbleSynth;
                synth.triggerAttackRelease(freq, "32n", undefined, Math.min(0.75, v * 0.55));
                return;
            } catch (e) {}
        }

        // Native Web Audio Fallback: High frequency surface pop burst
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, t);
            osc.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 0.45), t + 0.03);
            gain.gain.setValueAtTime(0.15 * v, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.04);
        } catch (e) {}
    }

    playBubblePopAt(x, y, radius = 5.0) {
        const vol = this.getSpatialVolume(x, y);
        if (vol > 0) this.playBubblePop(vol, radius);
    }

    playBubble(vol = 1.0, radius = 5.0) {
        this.playBubblePop(vol, radius);
    }

    playBubbleAt(x, y, radius = 5.0) {
        this.playBubblePopAt(x, y, radius);
    }

    playSiltDisturbance(vol = 1.0, count = 1, isDash = false) {
        if (isDash) return;
        if (typeof player !== 'undefined' && player && (player.isDashing || player.isRetracting)) return;

        const now = Date.now();
        if (now - this.lastSiltDisturbanceTime < 40) return; // rate-limit continuous burst spam
        this.lastSiltDisturbanceTime = now;
        this.lastSiltTime = now;

        const volMulti = (typeof siltSfxVolume !== 'undefined') ? siltSfxVolume : 0.25;
        const countFactor = Math.min(1.5, 0.7 + Math.min(count, 24) / 24 * 0.6);
        const v = Math.max(0, Math.min(1.6, vol * volMulti * countFactor));
        if (v <= 0.001) return;

        if (this.useTone && this.siltDisturbanceNoise) {
            try {
                this.siltDisturbanceNoise.triggerAttackRelease("8n", undefined, Math.min(1.0, v * 0.95));
                if (this.siltDisturbanceSub) {
                    this.siltDisturbanceSub.triggerAttackRelease("F1", "8n", undefined, Math.min(1.0, v * 0.90));
                }
                return;
            } catch (e) {}
        }

        // Native fallback: Muffled sand disturbance lowpass noise + low sub bump
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(420, t);

            const sub = this.ctx.createOscillator();
            const subGain = this.ctx.createGain();
            sub.type = 'sine';
            sub.frequency.setValueAtTime(70, t);
            sub.frequency.exponentialRampToValueAtTime(36, t + 0.28);
            subGain.gain.setValueAtTime(0.48 * v, t);
            subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
            sub.connect(subGain);
            subGain.connect(filter);
            filter.connect(this.ctx.destination);
            sub.start(t);
            sub.stop(t + 0.30);

            if (this.noiseBuffer) {
                const noise = this.ctx.createBufferSource();
                noise.buffer = this.noiseBuffer;
                const nGain = this.ctx.createGain();
                nGain.gain.setValueAtTime(0.001, t);
                nGain.gain.linearRampToValueAtTime(0.45 * v, t + 0.03);
                nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
                noise.connect(nGain);
                nGain.connect(filter);
                noise.start(t);
                noise.stop(t + 0.36);
            }
        } catch (e) {}
    }

    playSiltDisturbanceAt(x, y, count = 1, speedMulti = 1.0, isDash = false) {
        if (isDash) return;
        if (typeof player !== 'undefined' && player && (player.isDashing || player.isRetracting)) return;

        const vol = this.getSpatialVolume(x, y);
        if (vol > 0) this.playSiltDisturbance(vol * Math.min(1.3, speedMulti), count, isDash);
    }

    playSiltThumpAt(x, y, isDash = false) {
        this.playSiltDisturbanceAt(x, y, 6, 1.0, isDash);
    }

    playNavalMineArm(x, y) {
        const vol = this.getSpatialVolume(x, y);
        if (vol <= 0.001) return;
        if (!this.ctx && !this.useTone) return;
        try {
            if (this.ctx) {
                const t = this.ctx.currentTime;
                const osc = this.ctx.createOscillator();
                const gain = this.ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(880, t);
                osc.frequency.exponentialRampToValueAtTime(1760, t + 0.08);
                gain.gain.setValueAtTime(0.35 * vol, t);
                gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
                osc.connect(gain);
                gain.connect(this.ctx.destination);
                osc.start(t);
                osc.stop(t + 0.13);
            }
        } catch (e) {}
    }

    playNavalMineExplosion(x, y) {
        const vol = this.getSpatialVolume(x, y);
        if (vol <= 0.001) return;
        if (!this.ctx && !this.useTone) return;
        try {
            if (this.ctx) {
                const t = this.ctx.currentTime;
                // Deep aquatic sub-bass shock boom
                const sub = this.ctx.createOscillator();
                const subGain = this.ctx.createGain();
                sub.type = 'sine';
                sub.frequency.setValueAtTime(58, t);
                sub.frequency.exponentialRampToValueAtTime(18, t + 0.70);
                subGain.gain.setValueAtTime(0.85 * vol, t);
                subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
                sub.connect(subGain);
                subGain.connect(this.ctx.destination);
                sub.start(t);
                sub.stop(t + 0.76);

                // Cavitation collapse noise rumble
                if (this.noiseBuffer) {
                    const noise = this.ctx.createBufferSource();
                    noise.buffer = this.noiseBuffer;
                    const filter = this.ctx.createBiquadFilter();
                    filter.type = 'lowpass';
                    filter.frequency.setValueAtTime(340, t);
                    filter.frequency.exponentialRampToValueAtTime(80, t + 0.65);
                    const nGain = this.ctx.createGain();
                    nGain.gain.setValueAtTime(0.95 * vol, t);
                    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.70);
                    noise.connect(filter);
                    filter.connect(nGain);
                    nGain.connect(this.ctx.destination);
                    noise.start(t);
                    noise.stop(t + 0.72);
                }
            }
        } catch (e) {}
    }

    playProtectionDeflect(vol = 1.0) {
        const now = Date.now();
        if (now - this.lastDeflectTime < 50) return; // rate limit rapid tusk drags
        this.lastDeflectTime = now;

        const volMulti = (typeof deflectSfxVolume !== 'undefined') ? deflectSfxVolume : 0.60;
        const v = Math.max(0, Math.min(1.5, vol * volMulti));
        if (v <= 0.001) return;

        if (this.useTone && this.deflectSynth) {
            try {
                // Mystical ricochet glissando: ethereal harmonic fifth dropping swiftly
                const t = Tone.now();
                this.deflectSynth.triggerAttackRelease(659, "16n", t, Math.min(0.65, v * 0.45));
                this.deflectSynth.frequency.setValueAtTime(659, t);
                this.deflectSynth.frequency.exponentialRampTo(466, 0.07, t + 0.01);

                if (this.deflectSubSynth) {
                    this.deflectSubSynth.triggerAttackRelease(988, "16n", t, Math.min(0.55, v * 0.35));
                    this.deflectSubSynth.frequency.setValueAtTime(988, t);
                    this.deflectSubSynth.frequency.exponentialRampTo(659, 0.08, t + 0.01);
                }
                return;
            } catch (e) {}
        }

        // Native fallback: Muffled mystical ricochet harmonic deflection
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(750, t);

            // Fundamental mystical downward glide
            const osc1 = this.ctx.createOscillator();
            const gain1 = this.ctx.createGain();
            osc1.type = 'sine';
            osc1.frequency.setValueAtTime(660, t);
            osc1.frequency.exponentialRampToValueAtTime(440, t + 0.08);
            gain1.gain.setValueAtTime(0.12 * v, t);
            gain1.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
            osc1.connect(gain1);
            gain1.connect(filter);
            osc1.start(t);
            osc1.stop(t + 0.17);

            // Harmonic fifth overtone for mystical crystalline reflection
            const osc2 = this.ctx.createOscillator();
            const gain2 = this.ctx.createGain();
            osc2.type = 'sine';
            osc2.frequency.setValueAtTime(990, t);
            osc2.frequency.exponentialRampToValueAtTime(660, t + 0.09);
            gain2.gain.setValueAtTime(0.08 * v, t);
            gain2.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
            osc2.connect(gain2);
            gain2.connect(filter);
            osc2.start(t);
            osc2.stop(t + 0.19);

            filter.connect(this.ctx.destination);
        } catch (e) {}
    }

    playProtectionDeflectAt(x, y) {
        const vol = this.getSpatialVolume(x, y);
        if (vol > 0) this.playProtectionDeflect(vol);
    }

    playMineralHit(x, y) {
        const vol = this.getSpatialVolume(x, y);
        if (vol <= 0) return;

        if (this.useTone && this.crystalSynth) {
            try {
                this.crystalSynth.triggerAttackRelease(["E5", "B5"], "16n", undefined, Math.min(0.9, vol * 0.8));
                return;
            } catch (e) {}
        }
        this.playClash(vol);
    }

    playMineralHarvest(x, y) {
        const vol = this.getSpatialVolume(x, y);
        if (vol <= 0.001) return;
        if (this.useTone && this.crystalSynth) {
            try {
                this.crystalSynth.triggerAttackRelease(["E5", "G#5", "B5", "E6"], "8n", undefined, Math.min(1.0, vol));
                return;
            } catch (e) {}
        }
        this.playClash(vol);
    }

    playMothershipHorn() {
        if (this.useTone && this.mothershipHorn) {
            try {
                this.mothershipHorn.triggerAttackRelease("D2", "2n");
                return;
            } catch (e) {}
        }
        this.playZap();
    }

    playReinforce() {
        if (this.useTone && this.sonarSynth) {
            try {
                this.sonarSynth.triggerAttackRelease("A4", "8n");
                return;
            } catch (e) {}
        }

        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(440, t);
            osc.frequency.exponentialRampToValueAtTime(880, t + 0.18);
            gain.gain.setValueAtTime(0.20, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.19);
        } catch (e) {}
    }

    playLevelUp() {
        // Ascending major arpeggio jingle silenced per user request
    }

    playXpCollect(pitch = 1.0) {
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            const baseFreq = 850 + Math.random() * 180;
            osc.frequency.setValueAtTime(baseFreq * pitch, t);
            osc.frequency.exponentialRampToValueAtTime(baseFreq * pitch * 1.32, t + 0.07);

            gain.gain.setValueAtTime(0.08, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);

            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.10);
        } catch (e) {}
    }

    playElectricZap(vol = 1.0) {
        const now = Date.now();
        if (now - this.lastElectricZapTime < 28) return;
        this.lastElectricZapTime = now;

        const volMulti = (typeof electricSfxVolume !== 'undefined') ? electricSfxVolume : 0.70;
        const v = Math.min(1.0, vol) * volMulti; // 30% quieter baseline

        // Tone.js: High-voltage AC electrical arc discharge + sizzle noise (ZZZ-ZAP!)
        if (this.useTone && (this.electricArcSynth || this.electricSizzleNoise)) {
            try {
                const t = Tone.now();
                const sparks = 2 + Math.floor(Math.random() * 3); // 2 to 4 rapid micro-arcs
                const arcNotes = ["C3", "D#3", "F#3", "A3", "C4"];
                for (let k = 0; k < sparks; k++) {
                    const sparkT = t + k * (0.009 + Math.random() * 0.012);
                    const sparkV = Math.min(1.0, v * (0.75 + Math.random() * 0.25));
                    const note = arcNotes[Math.floor(Math.random() * arcNotes.length)];
                    if (this.electricArcSynth) {
                        this.electricArcSynth.triggerAttackRelease(note, "64n", sparkT, sparkV * 0.85);
                    }
                    if (this.electricSizzleNoise) {
                        this.electricSizzleNoise.triggerAttackRelease("64n", sparkT, sparkV * 0.70);
                    }
                }
                return;
            } catch (e) {}
        }

        // Native Web Audio Fallback: 120Hz FM-modulated sawtooth arc + bandpass white noise crackle (zero woodiness)
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const sparks = 2 + Math.floor(Math.random() * 3);
            for (let k = 0; k < sparks; k++) {
                const st = t + k * 0.012;
                const dur = 0.035;

                // FM Modulator: 120Hz AC buzz
                const mod = this.ctx.createOscillator();
                const modGain = this.ctx.createGain();
                mod.type = 'square';
                mod.frequency.setValueAtTime(120, st);
                modGain.gain.setValueAtTime(1200, st);

                // Carrier: high harmonic sawtooth
                const carrier = this.ctx.createOscillator();
                carrier.type = 'sawtooth';
                carrier.frequency.setValueAtTime(1800 + Math.random() * 1200, st);

                mod.connect(modGain);
                modGain.connect(carrier.frequency);

                const filter = this.ctx.createBiquadFilter();
                filter.type = 'highpass';
                filter.frequency.setValueAtTime(1400, st);

                const gain = this.ctx.createGain();
                gain.gain.setValueAtTime(0.18 * v, st);
                gain.gain.exponentialRampToValueAtTime(0.001, st + dur);

                carrier.connect(filter);
                filter.connect(gain);
                gain.connect(this.ctx.destination);

                mod.start(st);
                carrier.start(st);
                mod.stop(st + dur);
                carrier.stop(st + dur);
            }
        } catch (e) {}
    }

    playElectricZapAt(x, y, volScale = 1.0, bypassChance = false) {
        const chance = (typeof electricSfxChance !== 'undefined') ? electricSfxChance : 0.50;
        if (!bypassChance && Math.random() >= chance) return; // only half of individual electric fx will create the sfx
        const vol = this.getSpatialVolume(x, y) * volScale;
        if (vol > 0) this.playElectricZap(vol);
    }

    playZap(vol = 1.0) {
        this.playElectricZap(vol);
    }

    playTuskClash() {
        this.playClash();
    }

    playDeath(x, y, isRobo = false) {
        if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return;
        if (isRobo) {
            if (x !== undefined && y !== undefined) this.playMetalRipAt(x, y, true);
            else this.playMetalRip(1.0, true);
        } else {
            if (x !== undefined && y !== undefined) this.playMeatySliceAt(x, y, true);
            else this.playMeatySlice(1.0, true);
        }
    }

    /**
     * Synthesizes a sharp crystalline glass cracking sound for Squid ink tank mantle damage.
     */
    playGlassCrack(vol = 1.0) {
        if (!this.enabled) return;
        if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return;
        const now = Date.now();
        if (this.lastGlassCrackTime && now - this.lastGlassCrackTime < 80) return;
        this.lastGlassCrackTime = now;
        if (!this.ctx) return;
        try {
            const v = Math.max(0.05, Math.min(1.0, vol));
            const t = this.ctx.currentTime;

            // 1. Short brittle noise snap
            const bufLen = Math.max(256, Math.floor(this.ctx.sampleRate * 0.09));
            const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
            const data = buf.getChannelData(0);
            for (let i = 0; i < bufLen; i++) {
                data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.22));
            }
            const noise = this.ctx.createBufferSource();
            noise.buffer = buf;
            const bp = this.ctx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.setValueAtTime(3800, t);
            bp.Q.setValueAtTime(2.6, t);
            const nGain = this.ctx.createGain();
            nGain.gain.setValueAtTime(0.28 * v, t);
            nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
            noise.connect(bp);
            bp.connect(nGain);
            nGain.connect(this.ctx.destination);
            noise.start(t);

            // 2. Staggered high crystalline fracture pings
            const freqs = [5200, 3900, 6100, 2850];
            for (let i = 0; i < freqs.length; i++) {
                const st = t + i * 0.022 + Math.random() * 0.008;
                const dur = 0.055 + (i % 2) * 0.025;
                const osc = this.ctx.createOscillator();
                osc.type = (i % 2 === 0) ? 'triangle' : 'sine';
                osc.frequency.setValueAtTime(freqs[i] * (0.94 + Math.random() * 0.12), st);
                osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.62, st + dur);
                const g = this.ctx.createGain();
                g.gain.setValueAtTime(0.14 * v, st);
                g.gain.exponentialRampToValueAtTime(0.001, st + dur);
                osc.connect(g);
                g.connect(this.ctx.destination);
                osc.start(st);
                osc.stop(st + dur + 0.01);
            }
        } catch (e) {}
    }

    /**
     * Synthesizes a shimmering ascending glass-mend sound when cracked Squid ink tank heals.
     */
    playGlassFix(vol = 1.0) {
        if (!this.enabled) return;
        if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return;
        const now = Date.now();
        if (this.lastGlassFixTime && now - this.lastGlassFixTime < 80) return;
        this.lastGlassFixTime = now;
        if (!this.ctx) return;
        try {
            const v = Math.max(0.05, Math.min(1.0, vol));
            const t = this.ctx.currentTime;
            const notes = [980, 1470, 2205];
            for (let i = 0; i < notes.length; i++) {
                const st = t + i * 0.055;
                const dur = 0.22 + i * 0.04;
                const osc = this.ctx.createOscillator();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(notes[i] * 0.96, st);
                osc.frequency.exponentialRampToValueAtTime(notes[i] * 1.06, st + dur);
                const g = this.ctx.createGain();
                g.gain.setValueAtTime(0.001, st);
                g.gain.linearRampToValueAtTime(0.12 * v, st + 0.02);
                g.gain.exponentialRampToValueAtTime(0.001, st + dur);
                osc.connect(g);
                g.connect(this.ctx.destination);
                osc.start(st);
                osc.stop(st + dur + 0.02);
            }
        } catch (e) {}
    }

    }
    for (const k of Object.getOwnPropertyNames(_SfxCombat.prototype)) {
        if (k !== 'constructor') SoundFX.prototype[k] = _SfxCombat.prototype[k];
    }
}());
