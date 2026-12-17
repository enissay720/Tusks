/**
 * js/sfx/sfx_dodgeball.js
 * Dodgeball-specific SFX: surface- & speed-dependent classic dodgeball ping,
 * proximity-scaled continuous flying ball whoosh, and spatial throw launch audio.
 */
(function () {
    const MAX_WHOOSH_VOICES = 3;

    class _SfxDodgeball {
        /**
         * Lazily initialize Tone.js synths and pre-allocated whoosh voice pool for Dodgeball SFX.
         */
        initDodgeballTone() {
            if (typeof Tone === 'undefined' || !this.limiter) return;
            try {
                // Dedicated dodgeball acoustic filter (preserves hollow rubber ping ring clarity)
                this.dodgeballFilter = new Tone.Filter({
                    frequency: 2600,
                    type: 'lowpass',
                    rolloff: -12
                }).connect(this.limiter);

                this.dodgeballPingOscA = new Tone.Synth({
                    oscillator: { type: 'sine' },
                    envelope: { attack: 0.001, decay: 0.16, sustain: 0.0, release: 0.06 }
                }).connect(this.dodgeballFilter);
                this.dodgeballPingOscA.volume.value = -2;

                this.dodgeballPingOscB = new Tone.Synth({
                    oscillator: { type: 'triangle' },
                    envelope: { attack: 0.001, decay: 0.13, sustain: 0.0, release: 0.05 }
                }).connect(this.dodgeballFilter);
                this.dodgeballPingOscB.volume.value = -7;

                this.dodgeballPingSub = new Tone.MembraneSynth({
                    pitchDecay: 0.035,
                    octaves: 1.4,
                    oscillator: { type: 'sine' },
                    envelope: { attack: 0.001, decay: 0.11, sustain: 0.0, release: 0.04 }
                }).connect(this.dodgeballFilter);
                this.dodgeballPingSub.volume.value = -5;

                this.dodgeballSlapFilter = new Tone.Filter({
                    frequency: 1100,
                    type: 'bandpass',
                    Q: 1.9
                }).connect(this.dodgeballFilter);

                this.dodgeballSlapNoise = new Tone.NoiseSynth({
                    noise: { type: 'pink' },
                    envelope: { attack: 0.001, decay: 0.022, sustain: 0.0, release: 0.01 }
                }).connect(this.dodgeballSlapFilter);
                this.dodgeballSlapNoise.volume.value = -4;

                // Crisp countdown & referee whistle acoustic bus (bypasses underwater lowpass)
                this.dodgeballCueFilter = new Tone.Filter({
                    frequency: 6500,
                    type: 'lowpass',
                    rolloff: -12
                }).connect(this.limiter);

                this.dodgeballDingOscA = new Tone.Synth({
                    oscillator: { type: 'sine' },
                    envelope: { attack: 0.001, decay: 0.24, sustain: 0.0, release: 0.08 }
                }).connect(this.dodgeballCueFilter);
                this.dodgeballDingOscA.volume.value = -1;

                this.dodgeballDingOscB = new Tone.Synth({
                    oscillator: { type: 'triangle' },
                    envelope: { attack: 0.001, decay: 0.17, sustain: 0.0, release: 0.06 }
                }).connect(this.dodgeballCueFilter);
                this.dodgeballDingOscB.volume.value = -5;

                this.dodgeballDingAttack = new Tone.Synth({
                    oscillator: { type: 'sine' },
                    envelope: { attack: 0.001, decay: 0.025, sustain: 0.0, release: 0.01 }
                }).connect(this.dodgeballCueFilter);
                this.dodgeballDingAttack.volume.value = -6;

                // Dual-chamber referee pea-whistle ("GO!" blast with 40 Hz pea-trill + air rush)
                this.dodgeballWhistleFilter = new Tone.Filter({
                    frequency: 5400,
                    type: 'lowpass',
                    rolloff: -12
                }).connect(this.limiter);

                this.dodgeballWhistleOscA = new Tone.Synth({
                    oscillator: { type: 'sine' },
                    envelope: { attack: 0.012, decay: 0.05, sustain: 0.88, release: 0.075 }
                }).connect(this.dodgeballWhistleFilter);
                this.dodgeballWhistleOscA.volume.value = -3;

                this.dodgeballWhistleOscB = new Tone.Synth({
                    oscillator: { type: 'sine' },
                    envelope: { attack: 0.014, decay: 0.05, sustain: 0.85, release: 0.075 }
                }).connect(this.dodgeballWhistleFilter);
                this.dodgeballWhistleOscB.volume.value = -7;

                this.dodgeballWhistleLFO = new Tone.LFO({
                    frequency: 40,
                    min: -90,
                    max: 90
                });
                this.dodgeballWhistleLFO.connect(this.dodgeballWhistleOscA.detune);
                this.dodgeballWhistleLFO.connect(this.dodgeballWhistleOscB.detune);
                this._whistleLfoStarted = false;

                this.dodgeballWhistleAirFilter = new Tone.Filter({
                    frequency: 3150,
                    type: 'bandpass',
                    Q: 3.4
                }).connect(this.dodgeballWhistleFilter);

                this.dodgeballWhistleAir = new Tone.NoiseSynth({
                    noise: { type: 'white' },
                    envelope: { attack: 0.012, decay: 0.24, sustain: 0.25, release: 0.07 }
                }).connect(this.dodgeballWhistleAirFilter);
                this.dodgeballWhistleAir.volume.value = -11;

                // Pre-allocate 3 continuous flying-ball whoosh voices (started lazily on first flight)
                this.dodgeballWhooshVoices = [];
                for (let i = 0; i < MAX_WHOOSH_VOICES; i++) {
                    const gain = new Tone.Gain(0).connect(this.limiter);
                    const panner = (typeof Tone.Panner === 'function') ? new Tone.Panner(0).connect(gain) : null;
                    const filter = new Tone.Filter({
                        frequency: 340,
                        type: 'bandpass',
                        Q: 2.1,
                        rolloff: -12
                    }).connect(panner || gain);
                    const noise = new Tone.Noise('pink').connect(filter);
                    noise.volume.value = -6;
                    this.dodgeballWhooshVoices.push({
                        backend: 'tone',
                        noise,
                        filter,
                        gain,
                        panner,
                        started: false
                    });
                }
            } catch (e) {}
        }

        /**
         * Ensure native Web Audio whoosh voice pool is created (zero per-frame allocations).
         */
        _ensureNativeWhooshVoices() {
            if (!this.ctx) return false;
            if (this.dodgeballWhooshVoices && this.dodgeballWhooshVoices.length >= MAX_WHOOSH_VOICES &&
                this.dodgeballWhooshVoices[0].backend === 'native') {
                return true;
            }
            const buf = (typeof this.ensureNoiseBuffer === 'function') ? this.ensureNoiseBuffer() : this.noiseBuffer;
            if (!buf) return false;
            try {
                this.dodgeballWhooshVoices = [];
                const t = this.ctx.currentTime;
                for (let i = 0; i < MAX_WHOOSH_VOICES; i++) {
                    const gain = this.ctx.createGain();
                    gain.gain.setValueAtTime(0, t);
                    const panner = (typeof this.ctx.createStereoPanner === 'function') ? this.ctx.createStereoPanner() : null;
                    if (panner) {
                        panner.pan.setValueAtTime(0, t);
                        panner.connect(gain);
                    }
                    gain.connect(this.ctx.destination);

                    const filter = this.ctx.createBiquadFilter();
                    filter.type = 'bandpass';
                    filter.frequency.setValueAtTime(340, t);
                    filter.Q.setValueAtTime(2.0, t);
                    filter.connect(panner || gain);

                    const src = this.ctx.createBufferSource();
                    src.buffer = buf;
                    src.loop = true;
                    src.connect(filter);
                    src.start(t);

                    this.dodgeballWhooshVoices.push({
                        backend: 'native',
                        src,
                        filter,
                        gain,
                        panner,
                        started: true
                    });
                }
                return true;
            } catch (e) {
                return false;
            }
        }

        /**
         * Compute acoustic parameters for a dodgeball collision ping by surface type & collision speed.
         * Returns null when speed is below the audible threshold.
         */
        _computeDodgeballPingProfile(surfaceType = 'wall', speed = 600, opts = null) {
            const isCatch = (surfaceType === 'catch');
            const spd = Math.max(0, Number(speed) || 0);
            if (!isCatch && spd < 45) return null;

            const normSpeed = Math.max(0, Math.min(1.0, (spd - 45) / 2355));
            const speedGain = isCatch ? (0.30 + 0.35 * normSpeed) : (0.18 + 0.82 * Math.pow(normSpeed, 0.72));
            const isTusk = Boolean(opts && opts.isTusk);
            const isFatal = Boolean(opts && opts.isFatal);

            let f0, ratio, decay, slapFreq, subStart, subEnd, subGain, slapGain;
            if (surfaceType === 'ball') {
                // Ball-vs-ball: bright twin-shell gym rubber PING!
                f0 = 510 + normSpeed * 240;
                ratio = 1.56;
                decay = 0.11 + normSpeed * 0.13;
                slapFreq = 1450 + normSpeed * 520;
                subStart = 0;
                subEnd = 0;
                subGain = 0;
                slapGain = 0.36 + normSpeed * 0.24;
            } else if (surfaceType === 'whale') {
                // Ball-vs-whale: meatier damped PWONG (sharper if tusk, punchier if fatal headshot)
                f0 = isTusk ? (420 + normSpeed * 185) : (335 + normSpeed * 150);
                ratio = isTusk ? 1.52 : 1.44;
                decay = (isTusk ? 0.10 : 0.09) + normSpeed * (isFatal ? 0.14 : 0.10);
                slapFreq = isTusk ? (1150 + normSpeed * 400) : (640 + normSpeed * 320);
                subStart = isTusk ? 185 : 165;
                subEnd = isTusk ? 84 : 70;
                subGain = isTusk ? 0.42 : (isFatal ? 0.85 : 0.62);
                slapGain = (isTusk ? 0.34 : 0.28) + normSpeed * 0.22;
            } else if (isCatch) {
                // Soft rubber catch thock on tusk attachment
                f0 = 260 + normSpeed * 80;
                ratio = 1.38;
                decay = 0.075;
                slapFreq = 680;
                subStart = 120;
                subEnd = 65;
                subGain = 0.28;
                slapGain = 0.20;
            } else {
                // 'wall' (arena border or obstacle): deep hollow court THWUMP-PING!
                f0 = 285 + normSpeed * 135;
                ratio = 1.48;
                decay = 0.13 + normSpeed * 0.14;
                slapFreq = 760 + normSpeed * 380;
                subStart = 140 + normSpeed * 25;
                subEnd = 64;
                subGain = 0.72;
                slapGain = 0.32 + normSpeed * 0.22;
            }

            const fatalBoost = isFatal ? 1.18 : 1.0;
            return {
                surfaceType,
                speed: spd,
                normSpeed,
                speedGain: Math.min(1.25, speedGain * fatalBoost),
                f0,
                f1: f0 * ratio,
                decay,
                slapFreq,
                subStart,
                subEnd,
                subGain,
                slapGain
            };
        }

        /**
         * Play classic rubber dodgeball ping sound with surface-type timbre and speed scaling.
         */
        playDodgeballPing(surfaceType = 'wall', speed = 600, vol = 1.0, opts = null) {
            const prof = this._computeDodgeballPingProfile(surfaceType, speed, opts);
            if (!prof) return;

            const now = Date.now();
            const isFatal = Boolean(opts && opts.isFatal);
            if (!this._lastPingBySurface) {
                this._lastPingBySurface = { ball: 0, wall: 0, whale: 0, catch: 0 };
            }
            const surfKey = (surfaceType === 'ball' || surfaceType === 'wall' || surfaceType === 'whale' || surfaceType === 'catch')
                ? surfaceType : 'wall';
            const lastSurfTime = this._lastPingBySurface[surfKey] || 0;
            if (!isFatal && now - lastSurfTime < 24) return;
            this._lastPingBySurface[surfKey] = now;
            this.lastDodgeballPingTime = now;

            const volMulti = (typeof dodgeballSfxVolume !== 'undefined') ? dodgeballSfxVolume : 0.90;
            const v = Math.max(0, Math.min(1.4, vol * prof.speedGain * volMulti));
            if (v <= 0.001) return;

            // Track last triggered profile for deterministic inspection/testing
            this._lastDodgeballPingMeta = {
                surfaceType: prof.surfaceType,
                speed: prof.speed,
                gain: v,
                f0: prof.f0,
                f1: prof.f1,
                decay: prof.decay
            };

            if (this.useTone && this.dodgeballPingOscA) {
                try {
                    const nowT = (typeof Tone !== 'undefined' && Tone.now) ? Tone.now() : 0;
                    const t = Math.max(nowT, (this._lastTonePingT || 0) + 0.005);
                    this._lastTonePingT = t;
                    if (this.dodgeballFilter && this.dodgeballFilter.frequency) {
                        this.dodgeballFilter.frequency.setValueAtTime(Math.min(4800, prof.f1 * 2.4), t);
                    }
                    // Primary hollow rubber shell partial with fast upward compression snap
                    this.dodgeballPingOscA.envelope.decay = prof.decay;
                    this.dodgeballPingOscA.triggerAttackRelease(prof.f0 * 0.84, prof.decay, t, Math.min(1.0, v * 0.82));
                    if (this.dodgeballPingOscA.frequency && this.dodgeballPingOscA.frequency.exponentialRampTo) {
                        this.dodgeballPingOscA.frequency.setValueAtTime(prof.f0 * 0.84, t);
                        this.dodgeballPingOscA.frequency.exponentialRampTo(prof.f0, 0.015, t + 0.001);
                    }
                    // Characteristic hollow dodgeball overtone partial
                    if (this.dodgeballPingOscB) {
                        this.dodgeballPingOscB.envelope.decay = prof.decay * 0.82;
                        this.dodgeballPingOscB.triggerAttackRelease(prof.f1 * 0.88, prof.decay * 0.82, t, Math.min(0.95, v * 0.62));
                        if (this.dodgeballPingOscB.frequency && this.dodgeballPingOscB.frequency.exponentialRampTo) {
                            this.dodgeballPingOscB.frequency.setValueAtTime(prof.f1 * 0.88, t);
                            this.dodgeballPingOscB.frequency.exponentialRampTo(prof.f1, 0.014, t + 0.001);
                        }
                    }
                    // Wall/whale low impact thump
                    if (prof.subGain > 0 && this.dodgeballPingSub) {
                        this.dodgeballPingSub.triggerAttackRelease(prof.subStart, '16n', t, Math.min(0.95, v * prof.subGain * 0.72));
                    }
                    // Crisp rubber slap transient
                    if (this.dodgeballSlapNoise && this.dodgeballSlapFilter) {
                        this.dodgeballSlapFilter.frequency.setValueAtTime(prof.slapFreq, t);
                        this.dodgeballSlapNoise.triggerAttackRelease('64n', t, Math.min(0.9, v * prof.slapGain));
                    }
                    return;
                } catch (e) {}
            }

            // Native Web Audio API synthesis
            if (!this.ctx) return;
            try {
                const t = this.ctx.currentTime;
                const pan = (opts && opts.pan !== undefined) ? opts.pan : 0;
                const panner = (typeof this.ctx.createStereoPanner === 'function') ? this.ctx.createStereoPanner() : null;
                if (panner) {
                    panner.pan.setValueAtTime(pan, t);
                    panner.connect(this.ctx.destination);
                }
                const outNode = panner || this.ctx.destination;

                // 1. Hollow rubber shell fundamental (fast upward compression chirp -> resonant ring)
                const oscA = this.ctx.createOscillator();
                const gainA = this.ctx.createGain();
                oscA.type = 'sine';
                oscA.frequency.setValueAtTime(prof.f0 * 0.84, t);
                oscA.frequency.exponentialRampToValueAtTime(prof.f0, t + 0.015);
                oscA.frequency.exponentialRampToValueAtTime(prof.f0 * 0.94, t + prof.decay);
                gainA.gain.setValueAtTime(0.24 * v, t);
                gainA.gain.exponentialRampToValueAtTime(0.001, t + prof.decay + 0.02);
                oscA.connect(gainA);
                gainA.connect(outNode);
                oscA.start(t);
                oscA.stop(t + prof.decay + 0.03);

                // 2. Inharmonic hollow shell overtone partial (creates classic dodgeball "ping" bell-rubber character)
                const oscB = this.ctx.createOscillator();
                const gainB = this.ctx.createGain();
                oscB.type = 'triangle';
                oscB.frequency.setValueAtTime(prof.f1 * 0.88, t);
                oscB.frequency.exponentialRampToValueAtTime(prof.f1, t + 0.014);
                gainB.gain.setValueAtTime(0.14 * v, t);
                gainB.gain.exponentialRampToValueAtTime(0.001, t + prof.decay * 0.82);
                oscB.connect(gainB);
                gainB.connect(outNode);
                oscB.start(t);
                oscB.stop(t + prof.decay * 0.85 + 0.01);

                // 3. Surface-specific low thump (wall / whale body)
                if (prof.subGain > 0) {
                    const sub = this.ctx.createOscillator();
                    const subG = this.ctx.createGain();
                    sub.type = 'sine';
                    sub.frequency.setValueAtTime(prof.subStart, t);
                    sub.frequency.exponentialRampToValueAtTime(Math.max(35, prof.subEnd), t + 0.085);
                    subG.gain.setValueAtTime(0.22 * v * prof.subGain, t);
                    subG.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
                    sub.connect(subG);
                    subG.connect(outNode);
                    sub.start(t);
                    sub.stop(t + 0.10);
                }

                // 4. Bandpass rubber slap transient
                const buf = (typeof this.ensureNoiseBuffer === 'function') ? this.ensureNoiseBuffer() : this.noiseBuffer;
                if (buf) {
                    const noise = this.ctx.createBufferSource();
                    noise.buffer = buf;
                    const bp = this.ctx.createBiquadFilter();
                    bp.type = 'bandpass';
                    bp.frequency.setValueAtTime(prof.slapFreq, t);
                    bp.Q.setValueAtTime(1.8, t);
                    const nGain = this.ctx.createGain();
                    nGain.gain.setValueAtTime(0.22 * v * prof.slapGain, t);
                    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.025);
                    noise.connect(bp);
                    bp.connect(nGain);
                    nGain.connect(outNode);
                    noise.start(t);
                    noise.stop(t + 0.03);
                }
            } catch (e) {}
        }

        /**
         * Spatial wrapper for dodgeball collision ping at world coordinates (x, y).
         */
        playDodgeballPingAt(x, y, surfaceType = 'wall', speed = 600, opts = null) {
            const spatial = this.getSpatialVolume(x, y, { nearDist: 140, refDist: 560, maxDist: 2200 });
            if (spatial <= 0.001) return;
            const pan = (typeof this.getSpatialPan === 'function') ? this.getSpatialPan(x) : 0;
            if (opts) {
                opts.pan = pan;
                this.playDodgeballPing(surfaceType, speed, spatial, opts);
            } else {
                this.playDodgeballPing(surfaceType, speed, spatial, { pan });
            }
        }

        /**
         * Spatial dodgeball launch throw SFX (snappy rubber release + water displacement).
         */
        playDodgeballThrowAt(x, y, speed = 920) {
            const spatial = this.getSpatialVolume(x, y, { nearDist: 140, refDist: 540, maxDist: 2100 });
            if (spatial <= 0.001) return;

            const now = Date.now();
            if (now - this.lastDodgeballThrowTime < 35) return;
            this.lastDodgeballThrowTime = now;

            const normSpd = Math.max(0, Math.min(1.0, (speed - 600) / 1900));
            const volMulti = (typeof dodgeballSfxVolume !== 'undefined') ? dodgeballSfxVolume : 0.90;
            const v = Math.max(0, Math.min(1.3, spatial * (0.65 + 0.45 * normSpd) * volMulti));

            // Hydrodynamic launch surge (spatially attenuated)
            if (typeof this.playDash === 'function') {
                this.playDash(spatial * (0.65 + 0.40 * normSpd));
            }

            // Add crisp rubber snap transient for fast throws
            if (this.ctx && !this.useTone) {
                try {
                    const t = this.ctx.currentTime;
                    const osc = this.ctx.createOscillator();
                    const g = this.ctx.createGain();
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(220 + normSpd * 140, t);
                    osc.frequency.exponentialRampToValueAtTime(480 + normSpd * 240, t + 0.04);
                    g.gain.setValueAtTime(0.08 * v, t);
                    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
                    osc.connect(g);
                    g.connect(this.ctx.destination);
                    osc.start(t);
                    osc.stop(t + 0.055);
                } catch (e) {}
            }
        }

        /**
         * Update continuous flying dodgeball whoosh voices (zero-allocation per-frame).
         * Stronger and sharper when a flying ball passes near the player/listener.
         */
        updateDodgeballWhoosh(dodgeballsList, dt = 0.016) {
            if (typeof currentMode !== 'undefined' && currentMode !== 'DODGEBALL') {
                this.stopDodgeballWhoosh();
                return;
            }
            if (!dodgeballsList || dodgeballsList.length === 0) {
                this.stopDodgeballWhoosh();
                return;
            }

            const slots = this._whooshBallSlots;
            for (let s = 0; s < MAX_WHOOSH_VOICES; s++) {
                slots[s].ball = null;
                slots[s].score = 0;
                slots[s].speed = 0;
                slots[s].spatial = 0;
            }

            // Rank top 3 nearest/strongest flying balls with zero allocations
            for (let i = 0; i < dodgeballsList.length; i++) {
                const b = dodgeballsList[i];
                if (!b || b.isDead || !b.active || b.state === 'CARRIED') continue;

                const spd = Math.hypot(b.vx || 0, b.vy || 0);
                if (spd < 180) continue;
                const isAirborne = (b.state === 'FIRED') || !b.hasTouchedGround || (spd >= 320);
                if (!isAirborne) continue;

                const spatial = this.getSpatialVolume(b.x, b.y, { nearDist: 85, refDist: 260, maxDist: 1650 });
                if (spatial <= 0.005) continue;

                const normSpd = Math.min(1.0, (spd - 180) / 2100);
                const prox = Math.pow(spatial, 1.35); // Pronounced near-field surge
                const isSpdBall = Boolean(b.isSpeedBall || b.speedBall);
                const score = prox * (0.28 + 0.72 * normSpd) * (isSpdBall ? 1.22 : 1.0);

                if (score > slots[MAX_WHOOSH_VOICES - 1].score) {
                    let insertIdx = MAX_WHOOSH_VOICES - 1;
                    while (insertIdx > 0 && score > slots[insertIdx - 1].score) {
                        slots[insertIdx].ball = slots[insertIdx - 1].ball;
                        slots[insertIdx].score = slots[insertIdx - 1].score;
                        slots[insertIdx].speed = slots[insertIdx - 1].speed;
                        slots[insertIdx].spatial = slots[insertIdx - 1].spatial;
                        insertIdx--;
                    }
                    slots[insertIdx].ball = b;
                    slots[insertIdx].score = score;
                    slots[insertIdx].speed = spd;
                    slots[insertIdx].spatial = spatial;
                }
            }

            const volMulti = (typeof dodgeballSfxVolume !== 'undefined') ? dodgeballSfxVolume : 0.90;
            let activeCount = 0;
            let peakGain = 0;
            let peakFreq = 0;

            for (let s = 0; s < MAX_WHOOSH_VOICES; s++) {
                if (slots[s].ball && slots[s].score > 0.005) {
                    activeCount++;
                    const normSpd = Math.min(1.0, (slots[s].speed - 180) / 2100);
                    const g = Math.min(0.42, slots[s].score * 0.34 * volMulti);
                    const f = 240 + normSpd * 560 + slots[s].spatial * 220;
                    if (g > peakGain) peakGain = g;
                    if (f > peakFreq) peakFreq = f;
                }
            }

            this.activeWhooshCount = activeCount;
            this.lastWhooshPeakGain = peakGain;
            this.lastWhooshPeakFreq = peakFreq;

            if (activeCount === 0) {
                this._muteWhooshVoices();
                return;
            }

            if (this.useTone && this.dodgeballWhooshVoices && this.dodgeballWhooshVoices.length >= MAX_WHOOSH_VOICES) {
                for (let s = 0; s < MAX_WHOOSH_VOICES; s++) {
                    const voice = this.dodgeballWhooshVoices[s];
                    const slot = slots[s];
                    if (!voice || voice.backend !== 'tone') continue;
                    try {
                        if (slot.ball && slot.score > 0.005) {
                            if (!voice.started && voice.noise) {
                                voice.noise.start();
                                voice.started = true;
                            }
                            const normSpd = Math.min(1.0, (slot.speed - 180) / 2100);
                            const targetGain = Math.min(0.45, slot.score * 0.36 * volMulti);
                            const targetFreq = 240 + normSpd * 560 + slot.spatial * 220;
                            const targetQ = 1.6 + normSpd * 1.4;
                            voice.gain.gain.rampTo(targetGain, 0.045);
                            voice.filter.frequency.rampTo(targetFreq, 0.045);
                            voice.filter.Q.rampTo(targetQ, 0.05);
                            if (voice.panner && typeof this.getSpatialPan === 'function') {
                                voice.panner.pan.rampTo(this.getSpatialPan(slot.ball.x), 0.05);
                            }
                        } else {
                            voice.gain.gain.rampTo(0, 0.06);
                        }
                    } catch (e) {}
                }
                return;
            }

            // Native Web Audio fallback
            if (!this._ensureNativeWhooshVoices()) return;
            const t = this.ctx.currentTime;
            for (let s = 0; s < MAX_WHOOSH_VOICES; s++) {
                const voice = this.dodgeballWhooshVoices[s];
                const slot = slots[s];
                if (!voice || voice.backend !== 'native') continue;
                try {
                    if (slot.ball && slot.score > 0.005) {
                        const normSpd = Math.min(1.0, (slot.speed - 180) / 2100);
                        const targetGain = Math.min(0.36, slot.score * 0.28 * volMulti);
                        const targetFreq = 240 + normSpd * 560 + slot.spatial * 220;
                        const targetQ = 1.6 + normSpd * 1.4;
                        voice.gain.gain.setTargetAtTime(targetGain, t, 0.035);
                        voice.filter.frequency.setTargetAtTime(targetFreq, t, 0.035);
                        voice.filter.Q.setTargetAtTime(targetQ, t, 0.04);
                        if (voice.panner && typeof this.getSpatialPan === 'function') {
                            voice.panner.pan.setTargetAtTime(this.getSpatialPan(slot.ball.x), t, 0.04);
                        }
                    } else {
                        voice.gain.gain.setTargetAtTime(0, t, 0.045);
                    }
                } catch (e) {}
            }
        }

        _muteWhooshVoices() {
            if (!this.dodgeballWhooshVoices || this.dodgeballWhooshVoices.length === 0) return;
            for (let s = 0; s < this.dodgeballWhooshVoices.length; s++) {
                const voice = this.dodgeballWhooshVoices[s];
                if (!voice) continue;
                try {
                    if (voice.backend === 'tone' && voice.gain && voice.gain.gain) {
                        voice.gain.gain.rampTo(0, 0.06);
                    } else if (voice.backend === 'native' && this.ctx && voice.gain && voice.gain.gain) {
                        voice.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
                    }
                } catch (e) {}
            }
        }

        /**
         * Play an energetic stadium chime/ding for the Dodgeball 3, 2, 1 countdown.
         * Returns false only if the audio context has not been initialized yet.
         */
        playDodgeballCountdownDing(step = 3, vol = 1.0) {
            const volMulti = (typeof dodgeballSfxVolume !== 'undefined') ? dodgeballSfxVolume : 0.90;
            const v = Math.max(0, Math.min(1.25, vol * volMulti)) * 0.75; // 25% volume reduction
            if (v <= 0.001) return true;

            const n = Number(step);
            const freq = (n === 1) ? 1174.66 : (n === 2 ? 987.77 : 880.0);
            this._lastDodgeballCountdownCue = {
                type: 'ding',
                step: Number.isFinite(n) ? n : 3,
                freq,
                gain: v,
                timestamp: Date.now()
            };

            if (this.useTone && this.dodgeballDingOscA) {
                try {
                    const nowT = (typeof Tone !== 'undefined' && Tone.now) ? Tone.now() : 0;
                    const t = Math.max(nowT, (this._lastToneCueT || 0) + 0.01);
                    this._lastToneCueT = t;
                    this.dodgeballDingOscA.triggerAttackRelease(freq * 0.94, 0.24, t, Math.min(1.0, v * 0.86));
                    if (this.dodgeballDingOscA.frequency && this.dodgeballDingOscA.frequency.exponentialRampTo) {
                        this.dodgeballDingOscA.frequency.setValueAtTime(freq * 0.94, t);
                        this.dodgeballDingOscA.frequency.exponentialRampTo(freq, 0.01, t + 0.001);
                    }
                    if (this.dodgeballDingOscB) {
                        this.dodgeballDingOscB.triggerAttackRelease(freq * 2.0, 0.17, t, Math.min(0.9, v * 0.50));
                    }
                    if (this.dodgeballDingAttack) {
                        this.dodgeballDingAttack.triggerAttackRelease(freq * 3.0, 0.025, t, Math.min(0.8, v * 0.42));
                    }
                    return true;
                } catch (e) {}
            }

            if (!this.ctx) {
                const hasWebAudio = (typeof Tone !== 'undefined') ||
                    (typeof window !== 'undefined' && Boolean(window.AudioContext || window.webkitAudioContext));
                return !hasWebAudio;
            }
            try {
                const t = this.ctx.currentTime;
                const oscA = this.ctx.createOscillator();
                const gA = this.ctx.createGain();
                oscA.type = 'sine';
                oscA.frequency.setValueAtTime(freq * 0.94, t);
                oscA.frequency.exponentialRampToValueAtTime(freq, t + 0.01);
                gA.gain.setValueAtTime(0.001, t);
                gA.gain.linearRampToValueAtTime(0.24 * v, t + 0.004);
                gA.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
                oscA.connect(gA);
                gA.connect(this.ctx.destination);
                oscA.start(t);
                oscA.stop(t + 0.28);

                const oscB = this.ctx.createOscillator();
                const gB = this.ctx.createGain();
                oscB.type = 'triangle';
                oscB.frequency.setValueAtTime(freq * 2.0, t);
                gB.gain.setValueAtTime(0.001, t);
                gB.gain.linearRampToValueAtTime(0.11 * v, t + 0.003);
                gB.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
                oscB.connect(gB);
                gB.connect(this.ctx.destination);
                oscB.start(t);
                oscB.stop(t + 0.20);

                const oscAtk = this.ctx.createOscillator();
                const gAtk = this.ctx.createGain();
                oscAtk.type = 'sine';
                oscAtk.frequency.setValueAtTime(freq * 3.0, t);
                gAtk.gain.setValueAtTime(0.09 * v, t);
                gAtk.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
                oscAtk.connect(gAtk);
                gAtk.connect(this.ctx.destination);
                oscAtk.start(t);
                oscAtk.stop(t + 0.04);
                return true;
            } catch (e) {
                return false;
            }
        }

        /**
         * Play an energetic sports referee pea-whistle blast for Dodgeball "GO!".
         * Returns false only if the audio context has not been initialized yet.
         */
        playDodgeballWhistle(vol = 1.0) {
            const volMulti = (typeof dodgeballSfxVolume !== 'undefined') ? dodgeballSfxVolume : 0.90;
            const v = Math.max(0, Math.min(1.25, vol * volMulti)) * 0.70; // 30% volume reduction
            if (v <= 0.001) return true;

            this._lastDodgeballCountdownCue = {
                type: 'whistle',
                freqA: 2860,
                freqB: 3090,
                trillHz: 40,
                duration: 0.30,
                gain: v,
                timestamp: Date.now()
            };

            if (this.useTone && this.dodgeballWhistleOscA) {
                try {
                    const nowT = (typeof Tone !== 'undefined' && Tone.now) ? Tone.now() : 0;
                    const t = Math.max(nowT, (this._lastToneCueT || 0) + 0.01);
                    this._lastToneCueT = t;
                    if (this.dodgeballWhistleLFO && !this._whistleLfoStarted) {
                        this.dodgeballWhistleLFO.start(t);
                        this._whistleLfoStarted = true;
                    }
                    this.dodgeballWhistleOscA.triggerAttackRelease(2380, 0.28, t, Math.min(1.0, v * 0.78));
                    if (this.dodgeballWhistleOscA.frequency && this.dodgeballWhistleOscA.frequency.exponentialRampTo) {
                        this.dodgeballWhistleOscA.frequency.setValueAtTime(2380, t);
                        this.dodgeballWhistleOscA.frequency.exponentialRampTo(2860, 0.022, t + 0.001);
                    }
                    if (this.dodgeballWhistleOscB) {
                        this.dodgeballWhistleOscB.triggerAttackRelease(2620, 0.26, t, Math.min(0.9, v * 0.50));
                        if (this.dodgeballWhistleOscB.frequency && this.dodgeballWhistleOscB.frequency.exponentialRampTo) {
                            this.dodgeballWhistleOscB.frequency.setValueAtTime(2620, t);
                            this.dodgeballWhistleOscB.frequency.exponentialRampTo(3090, 0.022, t + 0.001);
                        }
                    }
                    if (this.dodgeballWhistleAir) {
                        this.dodgeballWhistleAir.triggerAttackRelease(0.26, t, Math.min(0.8, v * 0.55));
                    }
                    return true;
                } catch (e) {}
            }

            if (!this.ctx) {
                const hasWebAudio = (typeof Tone !== 'undefined') ||
                    (typeof window !== 'undefined' && Boolean(window.AudioContext || window.webkitAudioContext));
                return !hasWebAudio;
            }
            try {
                const t = this.ctx.currentTime;
                const dur = 0.30;

                const lfo = this.ctx.createOscillator();
                const lfoGain = this.ctx.createGain();
                lfo.type = 'sine';
                lfo.frequency.setValueAtTime(40, t);
                lfoGain.gain.setValueAtTime(90, t);
                lfo.connect(lfoGain);

                const oscA = this.ctx.createOscillator();
                const gA = this.ctx.createGain();
                oscA.type = 'sine';
                oscA.frequency.setValueAtTime(2380, t);
                oscA.frequency.exponentialRampToValueAtTime(2860, t + 0.022);
                lfoGain.connect(oscA.detune);
                gA.gain.setValueAtTime(0.001, t);
                gA.gain.linearRampToValueAtTime(0.20 * v, t + 0.015);
                gA.gain.setValueAtTime(0.18 * v, t + dur - 0.065);
                gA.gain.exponentialRampToValueAtTime(0.001, t + dur);
                oscA.connect(gA);
                gA.connect(this.ctx.destination);

                const oscB = this.ctx.createOscillator();
                const gB = this.ctx.createGain();
                oscB.type = 'sine';
                oscB.frequency.setValueAtTime(2620, t);
                oscB.frequency.exponentialRampToValueAtTime(3090, t + 0.022);
                lfoGain.connect(oscB.detune);
                gB.gain.setValueAtTime(0.001, t);
                gB.gain.linearRampToValueAtTime(0.11 * v, t + 0.018);
                gB.gain.setValueAtTime(0.10 * v, t + dur - 0.065);
                gB.gain.exponentialRampToValueAtTime(0.001, t + dur);
                oscB.connect(gB);
                gB.connect(this.ctx.destination);

                lfo.start(t);
                oscA.start(t);
                oscB.start(t);
                lfo.stop(t + dur + 0.02);
                oscA.stop(t + dur + 0.02);
                oscB.stop(t + dur + 0.02);

                const buf = (typeof this.ensureNoiseBuffer === 'function') ? this.ensureNoiseBuffer() : this.noiseBuffer;
                if (buf) {
                    const air = this.ctx.createBufferSource();
                    air.buffer = buf;
                    const bp = this.ctx.createBiquadFilter();
                    bp.type = 'bandpass';
                    bp.frequency.setValueAtTime(3150, t);
                    bp.Q.setValueAtTime(3.4, t);
                    const airG = this.ctx.createGain();
                    airG.gain.setValueAtTime(0.001, t);
                    airG.gain.linearRampToValueAtTime(0.14 * v, t + 0.014);
                    airG.gain.exponentialRampToValueAtTime(0.001, t + dur);
                    air.connect(bp);
                    bp.connect(airG);
                    airG.connect(this.ctx.destination);
                    air.start(t);
                    air.stop(t + dur + 0.01);
                }
                return true;
            } catch (e) {
                return false;
            }
        }

        /**
         * Immediately silence all flying dodgeball whoosh voices (round reset / mode switch).
         */
        stopDodgeballWhoosh() {
            this.activeWhooshCount = 0;
            this.lastWhooshPeakGain = 0;
            this.lastWhooshPeakFreq = 0;
            this._muteWhooshVoices();
        }
    }

    for (const k of Object.getOwnPropertyNames(_SfxDodgeball.prototype)) {
        if (k !== 'constructor') SoundFX.prototype[k] = _SfxDodgeball.prototype[k];
    }
}());
