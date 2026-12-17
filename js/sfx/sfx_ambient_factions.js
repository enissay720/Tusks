/**
 * js/sfx/sfx_ambient_factions.js
 * Body bump/rub, swimming loop, ocean ambience, and Robo faction vocalization SFX.
 */
(function () {
    class _SfxAmbientFactions {
    // ==========================================
    // Body Collisions & Rubbing SFX
    // ==========================================
    playBodyBump(vol = 1.0, isRobo = false) {
        const now = Date.now();
        if (now - this.lastBumpTime < 50) return;
        this.lastBumpTime = now;

        const v = Math.min(1.0, vol);

        if (this.useTone) {
            try {
                if (isRobo && this.bumpMetal) {
                    this.bumpMetal.triggerAttackRelease("150", "16n", undefined, v * 0.75);
                    return;
                } else if (this.bumpThud) {
                    this.bumpThud.triggerAttackRelease("G1", "16n", undefined, v * 0.85);
                    return;
                }
            } catch (e) {}
        }

        // Native Web Audio Fallback
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            if (isRobo) {
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(260, t);
                osc.frequency.exponentialRampToValueAtTime(80, t + 0.12);
                gain.gain.setValueAtTime(0.20 * v, t);
                gain.gain.exponentialRampToValueAtTime(0.002, t + 0.12);
            } else {
                osc.type = 'sine';
                osc.frequency.setValueAtTime(140, t);
                osc.frequency.exponentialRampToValueAtTime(45, t + 0.15);
                gain.gain.setValueAtTime(0.26 * v, t);
                gain.gain.exponentialRampToValueAtTime(0.003, t + 0.15);
            }

            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.16);
        } catch (e) {}
    }

    playBodyBumpAt(x, y, impactSpeed = 100, isRobo = false) {
        const spatial = this.getSpatialVolume(x, y);
        if (spatial <= 0) return;
        const speedFactor = Math.min(1.2, Math.max(0.3, impactSpeed / 200));
        this.playBodyBump(spatial * speedFactor, isRobo);
    }

    playBodyRub(vol = 1.0, isRobo = false) {
        const now = Date.now();
        if (now - this.lastRubTime < 70) return;
        this.lastRubTime = now;

        const v = Math.min(1.0, vol);

        if (this.useTone) {
            try {
                if (isRobo && this.rubMetal) {
                    this.rubMetal.triggerAttackRelease("A2", "16n", undefined, v * 0.6);
                    return;
                } else if (this.rubNoise) {
                    this.rubNoise.triggerAttackRelease("16n", undefined, v * 0.55);
                    return;
                }
            } catch (e) {}
        }

        // Native Web Audio Fallback
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = isRobo ? 'triangle' : 'sine';
            osc.frequency.setValueAtTime(isRobo ? 380 : 180, t);
            osc.frequency.linearRampToValueAtTime(isRobo ? 320 : 150, t + 0.08);
            gain.gain.setValueAtTime(0.09 * v, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.09);
        } catch (e) {}
    }

    playBodyRubAt(x, y, speed = 80, isRobo = false) {
        const spatial = this.getSpatialVolume(x, y);
        if (spatial <= 0) return;
        const speedFactor = Math.min(1.0, Math.max(0.25, speed / 180));
        this.playBodyRub(spatial * speedFactor, isRobo);
    }

    // ==========================================
    // Dynamic Swimming SFX (Speed -> Pitch Scaling)
    // ==========================================
    updateSwimming(speed = 0, isDashing = false, phase = 0) {
        const spd = Math.max(0, speed);
        if (spd < 25) {
            // Idle / floating: smoothly mute swimming sound
            this.currentSwimVol = 0;
            if (this.useTone && this.swimGain) {
                try { this.swimGain.gain.rampTo(0, 0.15); } catch (e) {}
            } else if (this.nativeSwimGain && this.ctx) {
                try { this.nativeSwimGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.10); } catch (e) {}
            }
            return;
        }

        const now = Date.now();
        // Speed range: cruising is ~100 to 250 px/s, dashing is ~500 to 750 px/s
        const normSpeed = Math.min(1.0, (spd - 25) / 550);

        // Hydrodynamic Formant Frequency (Acoustic resonance of rushing water - no synth beep!)
        // Scales smoothly from ~100Hz at slow crawl to ~520Hz (and up to ~660Hz during dash)
        const targetPitch = 100 + normSpeed * 420 + (isDashing ? 140 : 0);
        this.currentSwimPitch = targetPitch;

        // Rhythmic Fluke & Fin Paddling Cadence (swishes with the whale's swimming stroke)
        const strokePhase = (phase !== undefined && phase !== 0) ? phase : (now * 0.004 * (1.0 + normSpeed * 2.0));
        const strokeWave = Math.sin(strokePhase * 2);
        const strokeMod = 0.60 + 0.40 * Math.pow(Math.max(0, strokeWave), 1.6);
        const strokeFilterMod = 1.0 + 0.18 * strokeWave;

        // Periodic fluke stroke transient puff (organic water displacement)
        if (strokeWave > 0.88 && (now - this.lastStrokeTime > 280)) {
            this.lastStrokeTime = now;
            if (this.useTone && this.swimStrokeNoise) {
                try {
                    this.swimStrokeNoise.triggerAttackRelease("16n", undefined, Math.min(0.65, 0.15 + normSpeed * 0.40));
                } catch (e) {}
            }
        }

        const baseVol = (0.04 + normSpeed * 0.12) * strokeMod + (isDashing ? 0.04 : 0);
        const swimMulti = (typeof swimSfxVolume !== 'undefined') ? swimSfxVolume : 1.0;
        this.currentSwimVol = Math.min(0.22, baseVol * swimMulti);

        if (this.useTone && this.swimGain) {
            try {
                this.swimGain.gain.rampTo(this.currentSwimVol, 0.08);
                if (this.swimBandpass) this.swimBandpass.frequency.rampTo(targetPitch * strokeFilterMod, 0.08);
                if (this.swimLowpass) this.swimLowpass.frequency.rampTo(Math.min(1800, targetPitch * 1.8 * strokeFilterMod), 0.08);
                if (this.swimSubMass) this.swimSubMass.frequency.rampTo(36 + normSpeed * 24, 0.08);
                return;
            } catch (e) {}
        }

        // Native Web Audio Fallback: Natural filtered brown noise water flow
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            if (!this.nativeSwimGain) {
                this.nativeSwimGain = this.ctx.createGain();
                this.nativeSwimGain.gain.setValueAtTime(0, t);
                this.nativeSwimGain.connect(this.ctx.destination);

                this.nativeSwimFilter = this.ctx.createBiquadFilter();
                this.nativeSwimFilter.type = 'bandpass';
                this.nativeSwimFilter.frequency.setValueAtTime(targetPitch, t);
                this.nativeSwimFilter.Q.setValueAtTime(1.8, t);
                this.nativeSwimFilter.connect(this.nativeSwimGain);

                // Procedural brown noise buffer for organic fluid sound
                const bufferSize = this.ctx.sampleRate * 2;
                const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
                const output = noiseBuffer.getChannelData(0);
                let lastOut = 0.0;
                for (let i = 0; i < bufferSize; i++) {
                    const white = Math.random() * 2 - 1;
                    lastOut = (lastOut + (0.02 * white)) / 1.02;
                    output[i] = lastOut * 3.5;
                }
                const whiteNoise = this.ctx.createBufferSource();
                whiteNoise.buffer = noiseBuffer;
                whiteNoise.loop = true;
                whiteNoise.connect(this.nativeSwimFilter);
                whiteNoise.start(t);
                this.nativeSwimBufferNode = whiteNoise;
            }

            this.nativeSwimGain.gain.setTargetAtTime(this.currentSwimVol * 0.7, t, 0.08);
            this.nativeSwimFilter.frequency.setTargetAtTime(targetPitch * strokeFilterMod, t, 0.08);
        } catch (e) {}
    }

    stopSwimming() {
        this.currentSwimVol = 0;
        if (this.useTone && this.swimGain) {
            try { this.swimGain.gain.rampTo(0, 0.06); } catch (e) {}
        } else if (this.nativeSwimGain && this.ctx) {
            try { this.nativeSwimGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05); } catch (e) {}
        }
    }

    // ==========================================
    // Ambient Water / Ocean Soundscape (No bass drone, no chords, rolling ocean waves + active bubbles)
    // ==========================================
    initAmbientTone() {
        if (this.ambientToneReady || typeof Tone === 'undefined') return;
        try {
            // Master Ambient Volume Node
            this.ambientMaster = new Tone.Volume(-6).connect(this.limiter || Tone.Destination);

            // 1. Rolling Oceanic Waves (Bandpass pink noise modulated by slow rhythmic LFO swell - pure ocean surf)
            this.ambientWaveFilter = new Tone.Filter({
                frequency: 320,
                type: "bandpass",
                rolloff: -12,
                Q: 2.2
            }).connect(this.ambientMaster);

            this.ambientWaveNoise = new Tone.Noise("pink").connect(this.ambientWaveFilter);
            this.ambientWaveNoise.volume.value = -7;

            // Slow rhythmic wave swell LFO (~0.14Hz = ~7s ocean wave period)
            this.ambientWaveLFO = new Tone.LFO({
                frequency: 0.14,
                min: 190,
                max: 560
            }).connect(this.ambientWaveFilter.frequency);

            // 2. Underwater Current & Hydrophone Wash (Brown noise for deep oceanic fluid wash)
            this.ambientWaterFilter = new Tone.Filter({
                frequency: 380,
                type: "lowpass",
                rolloff: -24,
                Q: 1.2
            }).connect(this.ambientMaster);

            this.ambientWaterNoise = new Tone.Noise("brown").connect(this.ambientWaterFilter);
            this.ambientWaterNoise.volume.value = -12;

            // 3. Prominent Ambient Water Bubble Popper (Active, frequent, crisp underwater pops)
            this.ambientBubbleSynth = new Tone.Synth({
                oscillator: { type: "sine" },
                envelope: { attack: 0.001, decay: 0.05, sustain: 0.0, release: 0.03 }
            }).connect(this.ambientMaster);
            this.ambientBubbleSynth.volume.value = -4;

            this.ambientToneReady = true;
        } catch (e) {
            this.ambientToneReady = false;
        }
    }

    volumeToDb(vol) {
        if (vol <= 0.001) return -80;
        return -36 + Math.min(1.0, Math.max(0, vol)) * 32;
    }

    startAmbient() {
        if (this.ambientActive) return;
        if (typeof ambientAudioEnabled !== 'undefined' && !ambientAudioEnabled) return;

        this.ambientActive = true;
        this.startAmbientBubbles();

        if (this.useTone && typeof Tone !== 'undefined') {
            try {
                if (!this.ambientToneReady) {
                    this.initAmbientTone();
                }
                if (this.ambientToneReady) {
                    const volDb = this.volumeToDb(this.ambientVolume);
                    this.ambientMaster.volume.rampTo(volDb, 1.2);

                    if (this.ambientWaveNoise && this.ambientWaveNoise.state !== 'started') this.ambientWaveNoise.start();
                    if (this.ambientWaveLFO && this.ambientWaveLFO.state !== 'started') this.ambientWaveLFO.start();
                    if (this.ambientWaterNoise && this.ambientWaterNoise.state !== 'started') this.ambientWaterNoise.start();
                    return;
                }
            } catch (e) {}
        }

        // Native Audio Fallback
        this.startAmbientNative();
    }

    startAmbientBubbles() {
        this.stopAmbientBubbles();
        const scheduleNext = () => {
            if (!this.ambientActive || (typeof ambientAudioEnabled !== 'undefined' && !ambientAudioEnabled)) return;
            // Frequent oceanic bubbles: 0.45s to 1.4s interval
            const delay = 450 + Math.random() * 950;
            if (typeof setTimeout === 'function') {
                const timer = setTimeout(() => {
                    if (!this.ambientActive || (typeof ambientAudioEnabled !== 'undefined' && !ambientAudioEnabled)) return;
                    this.triggerAmbientBubble();
                    // 35% chance of a quick secondary cluster bubble for natural organic foaming
                    if (Math.random() < 0.35) {
                        setTimeout(() => {
                            if (this.ambientActive) this.triggerAmbientBubble();
                        }, 70 + Math.random() * 90);
                    }
                    scheduleNext();
                }, delay);
                this.ambientBubbleTimer = (timer !== undefined) ? timer : 1;
            }
        };
        scheduleNext();
    }

    triggerAmbientBubble() {
        if (!this.ambientActive || this.ambientVolume <= 0.01) return;
        if (this.useTone && this.ambientBubbleSynth && this.ambientToneReady) {
            try {
                // Minnaert harmonic bubble resonant tones (crisp, clear, oceanic)
                const notes = ["C5", "D5", "E5", "G5", "A5", "C6", "D6", "E6", "G6"];
                const note = notes[Math.floor(Math.random() * notes.length)];
                const v = 0.25 + Math.random() * 0.35;
                this.ambientBubbleSynth.triggerAttackRelease(note, "32n", undefined, v);
                return;
            } catch (e) {}
        }

        // Native fallback
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            const baseF = 580 + Math.random() * 520;
            osc.frequency.setValueAtTime(baseF, t);
            osc.frequency.exponentialRampToValueAtTime(baseF * 1.35, t + 0.04);
            gain.gain.setValueAtTime(0.08 * this.ambientVolume, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.055);
        } catch (e) {}
    }

    stopAmbientBubbles() {
        if (this.ambientBubbleTimer) {
            if (typeof clearTimeout === 'function') {
                try { clearTimeout(this.ambientBubbleTimer); } catch (e) {}
            }
        }
        this.ambientBubbleTimer = null;
    }

    stopAmbient() {
        this.ambientActive = false;
        this.stopAmbientBubbles();

        if (this.useTone && this.ambientMaster && this.ambientToneReady) {
            try {
                this.ambientMaster.volume.rampTo(-60, 1.0);
                setTimeout(() => {
                    if (!this.ambientActive) {
                        try {
                            if (this.ambientWaveNoise) this.ambientWaveNoise.stop();
                            if (this.ambientWaveLFO) this.ambientWaveLFO.stop();
                            if (this.ambientWaterNoise) this.ambientWaterNoise.stop();
                        } catch (e) {}
                    }
                }, 1000);
                return;
            } catch (e) {}
        }

        this.stopAmbientNative();
    }

    setAmbientVolume(vol) {
        this.ambientVolume = Math.max(0, Math.min(1.0, vol));
        if (this.ambientVolume <= 0.01) {
            if (this.ambientActive) this.stopAmbient();
            return;
        }
        if (!this.ambientActive && (typeof ambientAudioEnabled === 'undefined' || ambientAudioEnabled)) {
            this.startAmbient();
        }
        if (this.useTone && this.ambientMaster && this.ambientToneReady) {
            try {
                const volDb = this.volumeToDb(this.ambientVolume);
                this.ambientMaster.volume.rampTo(volDb, 0.1);
            } catch (e) {}
        } else if (this.nativeAmbientGain && this.ctx) {
            try {
                this.nativeAmbientGain.gain.setValueAtTime(0.15 * this.ambientVolume, this.ctx.currentTime);
            } catch (e) {}
        }
    }

    updateAmbientMotion(speedRatio) {
        if (!this.ambientActive) return;
        const ratio = Math.max(0, Math.min(2.0, speedRatio || 0));
        const targetFreq = 220 + ratio * 320;
        if (this.useTone && this.ambientWaterFilter && this.ambientToneReady) {
            try {
                this.ambientWaterFilter.frequency.rampTo(targetFreq, 0.15);
            } catch (e) {}
        } else if (this.nativeWaterFilter && this.ctx) {
            try {
                this.nativeWaterFilter.frequency.setValueAtTime(targetFreq, this.ctx.currentTime);
            } catch (e) {}
        }
    }

    startAmbientNative() {
        if (!this.ctx) return;
        try {
            if (this.nativeAmbientGain) return;
            const t = this.ctx.currentTime;
            this.nativeAmbientGain = this.ctx.createGain();
            this.nativeAmbientGain.gain.setValueAtTime(0.14 * this.ambientVolume, t);
            this.nativeAmbientGain.connect(this.ctx.destination);

            this.nativeWaterFilter = this.ctx.createBiquadFilter();
            this.nativeWaterFilter.type = 'bandpass';
            this.nativeWaterFilter.frequency.setValueAtTime(320, t);
            this.nativeWaterFilter.Q.setValueAtTime(2.0, t);
            this.nativeWaterFilter.connect(this.nativeAmbientGain);

            // Procedural pink noise buffer for natural rolling ocean waves (no bass synth)
            const bufferSize = this.ctx.sampleRate * 2;
            const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
            const output = noiseBuffer.getChannelData(0);
            let b0 = 0, b1 = 0, b2 = 0;
            for (let i = 0; i < bufferSize; i++) {
                const white = Math.random() * 2 - 1;
                b0 = 0.99886 * b0 + white * 0.0555179;
                b1 = 0.99332 * b1 + white * 0.0750759;
                b2 = 0.96900 * b2 + white * 0.1538520;
                output[i] = (b0 + b1 + b2 + white * 0.5362) * 0.25;
            }
            const waveNoise = this.ctx.createBufferSource();
            waveNoise.buffer = noiseBuffer;
            waveNoise.loop = true;
            waveNoise.connect(this.nativeWaterFilter);
            waveNoise.start(t);
            this.nativeWaveSource = waveNoise;
        } catch (e) {}
    }

    stopAmbientNative() {
        this.stopAmbientBubbles();
        if (!this.ctx) return;
        try {
            if (this.nativeWaveSource) {
                try { this.nativeWaveSource.stop(); this.nativeWaveSource.disconnect(); } catch (e) {}
                this.nativeWaveSource = null;
            }
            if (this.nativeWaterFilter) { this.nativeWaterFilter.disconnect(); this.nativeWaterFilter = null; }
            if (this.nativeAmbientGain) { this.nativeAmbientGain.disconnect(); this.nativeAmbientGain = null; }
        } catch (e) {}
    }

    // =========================================================================
    // MODULAR FACTION VOCALIZATIONS & ROBO STATE SFX
    // Low, muffled sub-aquatic acoustic telemetry designed for underwater realism
    // Modular profile registry enables straightforward extension to Organics & Zombies
    // =========================================================================

    registerFactionSoundProfile(faction, handlers) {
        if (!this.factionSoundProfiles[faction]) {
            this.factionSoundProfiles[faction] = {};
        }
        Object.assign(this.factionSoundProfiles[faction], handlers);
    }

    playFactionStateSound(faction, state, x, y, opts = {}) {
        const profile = this.factionSoundProfiles[faction];
        if (!profile) return false;
        const handler = profile[state];
        if (typeof handler === 'function') {
            return handler(x, y, opts);
        }
        return false;
    }

    playRoboAlarm(vol = 1.0) {
        if (typeof roboVocalAlarmEnabled !== 'undefined' && !roboVocalAlarmEnabled) return;
        const now = Date.now();
        if (now - this.lastRoboAlarmTime < 180) return; // rate limit rapid re-triggering
        this.lastRoboAlarmTime = now;

        const volMulti = (typeof roboVocalVolume !== 'undefined') ? roboVocalVolume : 0.80;
        const v = Math.max(0, Math.min(1.5, vol * volMulti));
        if (v <= 0.001) return;

        // Tone.js: Mechanical alarm sound iterating 3 times (pip-pip-pip muffled pulses)
        if (this.useTone && this.roboAlarmSynth) {
            try {
                const t = (typeof Tone !== 'undefined' && Tone.now) ? Tone.now() : 0;
                const freqs = ["F#4", "D4", "G4"];
                for (let i = 0; i < 3; i++) {
                    const pulseT = t + i * 0.095;
                    this.roboAlarmSynth.triggerAttackRelease(freqs[i % freqs.length], "32n", pulseT, Math.min(0.9, v * 0.75));
                }
                return;
            } catch (e) {}
        }

        // Native Web Audio Fallback: 3 low muffled pulses through lowpass filter
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(600, t);
            filter.connect(this.ctx.destination);

            const freqs = [370, 310, 390];
            for (let i = 0; i < 3; i++) {
                const st = t + i * 0.095;
                const osc = this.ctx.createOscillator();
                const gain = this.ctx.createGain();
                osc.type = 'square';
                osc.frequency.setValueAtTime(freqs[i % freqs.length], st);
                gain.gain.setValueAtTime(0.001, st);
                gain.gain.linearRampToValueAtTime(0.14 * v, st + 0.005);
                gain.gain.exponentialRampToValueAtTime(0.001, st + 0.065);
                osc.connect(gain);
                gain.connect(filter);
                osc.start(st);
                osc.stop(st + 0.07);
            }
        } catch (e) {}
    }

    playRoboAlarmAt(x, y) {
        const vol = this.getSpatialVolume(x, y);
        if (vol > 0) this.playRoboAlarm(vol);
    }

    playRoboHowl(vol = 1.0) {
        if (typeof roboVocalHowlEnabled !== 'undefined' && !roboVocalHowlEnabled) return;
        const now = Date.now();
        if (now - this.lastRoboHowlTime < 180) return;
        this.lastRoboHowlTime = now;

        const volMulti = (typeof roboVocalVolume !== 'undefined') ? roboVocalVolume : 0.80;
        const v = Math.max(0, Math.min(1.5, vol * volMulti));
        if (v <= 0.001) return;

        // Tone.js: Mechanical robotic howl (harmonic resonant metallic-fluid howl)
        if (this.useTone && this.roboHowlSynth) {
            try {
                const t = (typeof Tone !== 'undefined' && Tone.now) ? Tone.now() : 0;
                this.roboHowlSynth.triggerAttackRelease(140, "8n", t, Math.min(1.0, v * 0.85));
                if (this.roboHowlSynth.frequency && typeof this.roboHowlSynth.frequency.setValueAtTime === 'function') {
                    this.roboHowlSynth.frequency.setValueAtTime(140, t);
                    this.roboHowlSynth.frequency.exponentialRampTo(270, 0.16, t + 0.02);
                    this.roboHowlSynth.frequency.exponentialRampTo(210, 0.20, t + 0.18);
                }
                return;
            } catch (e) {}
        }

        // Native Web Audio Fallback: Pitch swept metallic howl through hydro lowpass
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(540, t);
            filter.Q.setValueAtTime(2.5, t);

            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(140, t);
            osc.frequency.exponentialRampToValueAtTime(270, t + 0.16);
            osc.frequency.exponentialRampToValueAtTime(210, t + 0.36);

            gain.gain.setValueAtTime(0.001, t);
            gain.gain.linearRampToValueAtTime(0.18 * v, t + 0.06);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);

            osc.connect(gain);
            gain.connect(filter);
            filter.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.39);
        } catch (e) {}
    }

    playRoboHowlAt(x, y) {
        const vol = this.getSpatialVolume(x, y);
        if (vol > 0) this.playRoboHowl(vol);
    }

    playRoboBoost(vol = 1.0) {
        const now = Date.now();
        if (now - (this.lastRoboBoostTime || 0) < 140) return;
        this.lastRoboBoostTime = now;
        const volMulti = (typeof roboVocalVolume !== 'undefined') ? roboVocalVolume : 0.80;
        const v = vol * volMulti;

        if (this.useTone && this.dashDisplacementNoise) {
            try {
                this.dashDisplacementNoise.triggerAttackRelease("8n", undefined, Math.min(0.85, v * 0.70));
                if (this.dashFluidSwell) {
                    this.dashFluidSwell.triggerAttackRelease(85, "8n", undefined, Math.min(0.6, v * 0.50));
                }
                return;
            } catch (e) {}
        }

        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(320, t);

            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(95, t);
            osc.frequency.exponentialRampToValueAtTime(65, t + 0.14);

            gain.gain.setValueAtTime(0.001, t);
            gain.gain.linearRampToValueAtTime(0.12 * v, t + 0.04);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

            osc.connect(gain);
            gain.connect(filter);
            filter.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.17);
        } catch (e) {}
    }

    playRoboBoostAt(x, y) {
        const vol = this.getSpatialVolume(x, y);
        if (vol > 0) this.playRoboBoost(vol);
    }

    playRoboHydraulicCry(vol = 1.0) {
        if (typeof roboVocalDamageEnabled !== 'undefined' && !roboVocalDamageEnabled) return;
        const now = Date.now();
        if (now - this.lastRoboCryTime < 140) return;
        this.lastRoboCryTime = now;

        const volMulti = (typeof roboVocalVolume !== 'undefined') ? roboVocalVolume : 0.80;
        const v = Math.max(0, Math.min(1.5, vol * volMulti));
        if (v <= 0.001) return;

        // Tone.js: Mechanical robotic cry akin to a hydraulic press (strained groan + fluid pressure vent)
        if (this.useTone && this.roboCrySynth) {
            try {
                const t = (typeof Tone !== 'undefined' && Tone.now) ? Tone.now() : 0;
                this.roboCrySynth.triggerAttackRelease(185, "16n", t, Math.min(1.0, v * 0.90));
                if (this.roboCrySynth.frequency && typeof this.roboCrySynth.frequency.setValueAtTime === 'function') {
                    this.roboCrySynth.frequency.setValueAtTime(185, t);
                    this.roboCrySynth.frequency.exponentialRampTo(85, 0.18, t + 0.02);
                }
                if (this.roboCryNoise) {
                    this.roboCryNoise.triggerAttackRelease("16n", t, Math.min(0.8, v * 0.65));
                }
                return;
            } catch (e) {}
        }

        // Native Web Audio Fallback: Strained high-pressure downward groan + noise vent
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(560, t);

            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(185, t);
            osc.frequency.exponentialRampToValueAtTime(85, t + 0.18);

            gain.gain.setValueAtTime(0.20 * v, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

            osc.connect(gain);
            gain.connect(filter);
            filter.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.23);

            if (this.noiseBuffer) {
                const noise = this.ctx.createBufferSource();
                noise.buffer = this.noiseBuffer;
                const nGain = this.ctx.createGain();
                nGain.gain.setValueAtTime(0.15 * v, t);
                nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
                noise.connect(nGain);
                nGain.connect(filter);
                noise.start(t);
                noise.stop(t + 0.20);
            }
        } catch (e) {}
    }

    playRoboHydraulicCryAt(x, y) {
        const vol = this.getSpatialVolume(x, y);
        if (vol > 0) this.playRoboHydraulicCry(vol);
    }

    playRoboDeathCroak(vol = 1.0) {
        if (typeof roboVocalDeathEnabled !== 'undefined' && !roboVocalDeathEnabled) return;
        const now = Date.now();
        if (now - this.lastRoboCroakTime < 180) return;
        this.lastRoboCroakTime = now;

        const volMulti = (typeof roboVocalVolume !== 'undefined') ? roboVocalVolume : 0.80;
        const v = Math.max(0, Math.min(1.5, vol * volMulti));
        if (v <= 0.001) return;

        // Tone.js: Mechanical death croak akin to a hydraulic press (heavy hydraulic vent failure/croak)
        if (this.useTone && this.roboCroakSynth) {
            try {
                const t = (typeof Tone !== 'undefined' && Tone.now) ? Tone.now() : 0;
                this.roboCroakSynth.triggerAttackRelease(72, "4n", t, Math.min(1.0, v * 0.95));
                if (this.roboCroakSynth.frequency && typeof this.roboCroakSynth.frequency.setValueAtTime === 'function') {
                    this.roboCroakSynth.frequency.setValueAtTime(72, t);
                    this.roboCroakSynth.frequency.exponentialRampTo(26, 0.42, t + 0.04);
                }
                if (this.roboCroakNoise) {
                    this.roboCroakNoise.triggerAttackRelease("4n", t, Math.min(0.85, v * 0.70));
                }
                return;
            } catch (e) {}
        }

        // Native Web Audio Fallback: Deep sub-harmonic failure drop + brown noise depressurization
        if (!this.ctx) return;
        try {
            const t = this.ctx.currentTime;
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(440, t);

            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(72, t);
            osc.frequency.exponentialRampToValueAtTime(26, t + 0.42);

            gain.gain.setValueAtTime(0.24 * v, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.46);

            osc.connect(gain);
            gain.connect(filter);
            filter.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.47);

            if (this.noiseBuffer) {
                const noise = this.ctx.createBufferSource();
                noise.buffer = this.noiseBuffer;
                const nGain = this.ctx.createGain();
                nGain.gain.setValueAtTime(0.18 * v, t);
                nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
                noise.connect(nGain);
                nGain.connect(filter);
                noise.start(t);
                noise.stop(t + 0.45);
            }
        } catch (e) {}
    }

    playRoboDeathCroakAt(x, y) {
        const vol = this.getSpatialVolume(x, y);
        if (vol > 0) this.playRoboDeathCroak(vol);
    }
    }
    for (const k of Object.getOwnPropertyNames(_SfxAmbientFactions.prototype)) {
        if (k !== 'constructor') SoundFX.prototype[k] = _SfxAmbientFactions.prototype[k];
    }
}());
