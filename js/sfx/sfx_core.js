/**
 * js/sfx/sfx_core.js
 * SoundFX class core, Tone.js / native WebAudio initialization, and spatial attenuation.
 */
class SoundFX {
    constructor() {
        this.ctx = null;
        this.useTone = false;
        this.toneReady = false;
        this.lastClashTime = 0;
        this.lastSliceTime = 0;
        this.lastMeatySliceTime = 0;
        this.lastMetalRipTime = 0;
        this.lastElectricZapTime = 0;
        this.lastBubbleTime = 0;
        this.lastBubbleSpawnTime = 0;
        this.lastBubblePopTime = 0;
        this.lastSiltTime = 0;
        this.lastBumpTime = 0;
        this.lastRubTime = 0;

        // Ambient Ocean Soundscape (Rolling waves & active bubbles, no low bass drone, no chords)
        this.ambientActive = false;
        this.ambientToneReady = false;
        this.ambientVolume = 0.65;
        this.ambientBubbleTimer = null;
        this.ambientWaveFilter = null;
        this.ambientWaveNoise = null;
        this.ambientWaveLFO = null;
        this.nativeAmbientGain = null;
        this.nativeWaterFilter = null;
        this.nativeWaveSource = null;

        // Bubble FX Creation & Popping
        this.bubbleSpawnSynth = null;
        this.bubblePopSynth = null;

        // Dynamic Swimming SFX (Organic water flow, rhythmic fluke strokes, and speed-scaled resonance)
        this.currentSwimPitch = 65;
        this.currentSwimVol = 0;
        this.lastStrokeTime = 0;
        this.swimGain = null;
        this.swimBandpass = null;
        this.swimLowpass = null;
        this.swimBrownNoise = null;
        this.swimPinkNoise = null;
        this.swimStrokeNoise = null;
        this.swimStrokeFilter = null;
        this.swimSubMass = null;
        this.swimSubFilter = null;
        this.swimFilter = null;
        this.swimNoise = null;
        this.swimOsc = null;
        this.nativeSwimGain = null;
        this.nativeSwimFilter = null;
        this.nativeSwimBufferNode = null;

        // Electrical & Arc Discharge SFX
        this.electricArcSynth = null;
        this.electricSizzleNoise = null;

        // Body Collisions & Rubbing
        this.bumpThud = null;
        this.bumpMetal = null;
        this.rubNoise = null;
        this.rubMetal = null;

        // Seabed Silt & Ground Disturbance SFX (low muffled sand flung about)
        this.siltDisturbanceFilter = null;
        this.siltDisturbanceNoise = null;
        this.siltDisturbanceSub = null;
        this.lastSiltDisturbanceTime = 0;

        // Protected & Invulnerable Strike Deflection SFX (Muffled Mystical Ricochet)
        this.deflectFilter = null;
        this.deflectSynth = null;
        this.deflectSubSynth = null;
        this.lastDeflectTime = 0;

        // Water Displacement Dash SFX (smooth hydrodynamic fluid surge)
        this.dashDisplacementFilter = null;
        this.dashDisplacementNoise = null;
        this.dashDisplacementSub = null;
        this.dashFluidSwell = null;

        // Blade Cutting Edge / Flesh Incision Transients
        this.bladeIncisionFilter = null;
        this.bladeIncisionNoise = null;
        this.bladeCutSynth = null;

        // Modular Faction Vocalizations & Robo State SFX (Low, muffled underwater acoustics)
        this.roboAlarmFilter = null;
        this.roboAlarmSynth = null;
        this.roboHowlFilter = null;
        this.roboHowlSynth = null;
        this.roboHydraulicFilter = null;
        this.roboCrySynth = null;
        this.roboCryNoise = null;
        this.roboCroakFilter = null;
        this.roboCroakSynth = null;
        this.roboCroakNoise = null;
        this.lastRoboAlarmTime = 0;
        this.lastRoboHowlTime = 0;
        this.lastRoboCryTime = 0;
        this.lastRoboCroakTime = 0;

        // Dodgeball Ping & Continuous Flight Whoosh SFX
        this.lastDodgeballPingTime = 0;
        this.lastDodgeballThrowTime = 0;
        this.dodgeballFilter = null;
        this.dodgeballPingOscA = null;
        this.dodgeballPingOscB = null;
        this.dodgeballPingSub = null;
        this.dodgeballSlapFilter = null;
        this.dodgeballSlapNoise = null;
        this.dodgeballWhooshVoices = [];
        this._whooshBallSlots = [
            { ball: null, score: 0, speed: 0, spatial: 0 },
            { ball: null, score: 0, speed: 0, spatial: 0 },
            { ball: null, score: 0, speed: 0, spatial: 0 }
        ];
        this._listenerPosScratch = { x: 0, y: 0 };
        this.noiseBuffer = null;

        // Global Daze SFX (Ringing Ear)
        this.dazeFactor = 0;
        this.dazeMasterGain = null;
        this.dazeRingGain = null;
        this.dazeRingOscA = null;
        this.dazeRingOscB = null;
        this.dazeToneStarted = false;
        this.nativeDazeNodes = null;

        this.factionSoundProfiles = {
            robo: {
                detect_player: (x, y, opts) => this.playRoboAlarmAt(x, y),
                windup_dash:   (x, y, opts) => this.playRoboHowlAt(x, y),
                damaged:       (x, y, opts) => this.playRoboHydraulicCryAt(x, y),
                death:         (x, y, opts) => this.playRoboDeathCroakAt(x, y)
            },
            organic: {
                detect_player: null,
                windup_dash:   null,
                damaged:       null,
                death:         null
            },
            zombie: {
                detect_player: null,
                windup_dash:   null,
                damaged:       null,
                death:         null
            }
        };
    }

    init() {
        // 1. Try Tone.js first if available in the browser environment
        if (typeof Tone !== 'undefined') {
            try {
                if (Tone.context && Tone.context.state !== 'running') {
                    Tone.start().then(() => {
                        this.initTone();
                        this.startAmbient();
                    }).catch(() => {
                        this.initNativeAudio();
                        this.startAmbient();
                    });
                } else {
                    this.initTone();
                    this.startAmbient();
                }
                return;
            } catch (e) {}
        }

        // 2. Fallback to native Web Audio API
        this.initNativeAudio();
        this.startAmbient();
    }

    initTone() {
        if (this.toneReady || typeof Tone === 'undefined') return;
        try {
            // Master Limiter to prevent clipping
            this.limiter = new Tone.Limiter(-1).toDestination();

            // Master Hydrophone Filter: warm, authentic deep oceanic acoustics
            this.hydroFilter = new Tone.Filter({
                frequency: 520,
                type: "lowpass",
                rolloff: -12
            }).connect(this.limiter);

            // 1. Tusk Clash: Inharmonic metallic ring + attack snap
            this.clashMetal = new Tone.MetalSynth({
                frequency: 240,
                envelope: { attack: 0.001, decay: 0.14, release: 0.08 },
                harmonicity: 5.1,
                modulationIndex: 32,
                resonance: 800,
                octaves: 1.5
            }).connect(this.hydroFilter);
            this.clashMetal.volume.value = -4;

            // 2. Visceral Meaty Slices (Sword slicing through flesh: Razor-sharp steel edge + wet tissue parting + dense meat chop)
            this.sliceThud = new Tone.MembraneSynth({
                pitchDecay: 0.015,
                octaves: 0.8,
                oscillator: { type: "triangle" },
                envelope: { attack: 0.001, decay: 0.09, sustain: 0.0, release: 0.04 }
            }).connect(this.hydroFilter);
            this.sliceThud.volume.value = -2;
            this.meatyThud = this.sliceThud;

            this.meatySquelch = new Tone.MonoSynth({
                oscillator: { type: "sawtooth" },
                filter: { Q: 2.2, type: "bandpass", rolloff: -12 },
                envelope: { attack: 0.002, decay: 0.09, sustain: 0.0, release: 0.04 },
                filterEnvelope: { attack: 0.002, decay: 0.08, sustain: 0.0, release: 0.04, baseFrequency: 520, octaves: 1.8 }
            }).connect(this.hydroFilter);
            this.meatySquelch.volume.value = 0.5;

            this.sliceNoise = new Tone.NoiseSynth({
                noise: { type: "pink" },
                envelope: { attack: 0.002, decay: 0.09, sustain: 0.0 }
            }).connect(this.hydroFilter);
            this.sliceNoise.volume.value = -2;
            this.meatyNoise = this.sliceNoise;

            // Razor-Sharp Steel Sword Cutting Edge / Flesh Incision Transient (Keen blade whistling through tissue)
            this.bladeIncisionFilter = new Tone.Filter({
                frequency: 3200,
                type: "bandpass",
                Q: 2.6
            }).connect(this.hydroFilter);

            this.bladeIncisionNoise = new Tone.NoiseSynth({
                noise: { type: "white" },
                envelope: { attack: 0.001, decay: 0.05, sustain: 0.0 }
            }).connect(this.bladeIncisionFilter);
            this.bladeIncisionNoise.volume.value = 2.0;

            this.bladeCutSynth = new Tone.MonoSynth({
                oscillator: { type: "sawtooth" },
                filter: { Q: 1.2, type: "highpass", rolloff: -12 },
                envelope: { attack: 0.001, decay: 0.045, sustain: 0.0, release: 0.02 },
                filterEnvelope: { attack: 0.001, decay: 0.04, sustain: 0.0, release: 0.02, baseFrequency: 2400, octaves: 1.2 }
            }).connect(this.hydroFilter);
            this.bladeCutSynth.volume.value = 0.5;

            // 2b. Metallic Ripping (Robo / Mothership Slicing): Grating inharmonic metal + harsh shear
            this.metalRipSynth = new Tone.MetalSynth({
                frequency: 210,
                envelope: { attack: 0.002, decay: 0.24, release: 0.12 },
                harmonicity: 8.5,
                modulationIndex: 42,
                resonance: 1800,
                octaves: 2.2
            }).connect(this.hydroFilter);
            this.metalRipSynth.volume.value = -1;

            this.metalScrapeSynth = new Tone.FMSynth({
                harmonicity: 3.41,
                modulationIndex: 20,
                oscillator: { type: "sawtooth" },
                envelope: { attack: 0.004, decay: 0.18, sustain: 0.02, release: 0.10 },
                modulation: { type: "square" },
                modulationEnvelope: { attack: 0.002, decay: 0.14, sustain: 0.01, release: 0.08 }
            }).connect(this.hydroFilter);
            this.metalScrapeSynth.volume.value = -4;

            // 2c. Electricity SFX: Biting high-voltage electrical arc discharge & sizzle (ZZZAP / BZZZT - zero woodiness)
            this.electricFilter = new Tone.Filter({
                frequency: 1400,
                type: "highpass",
                rolloff: -12
            }).connect(this.limiter);

            // High-voltage FM arc synth: Sawtooth carrier modulated by AC square wave with intense FM index
            this.electricArcSynth = new Tone.FMSynth({
                harmonicity: 8.0,
                modulationIndex: 32.0,
                oscillator: { type: "sawtooth" },
                envelope: { attack: 0.001, decay: 0.08, sustain: 0.04, release: 0.04 },
                modulation: { type: "square" },
                modulationEnvelope: { attack: 0.001, decay: 0.07, sustain: 0.02, release: 0.03 }
            }).connect(this.electricFilter);
            this.electricArcSynth.volume.value = 1;

            // Electrified high-voltage sizzle / arc crackle noise
            this.electricSizzleNoise = new Tone.NoiseSynth({
                noise: { type: "white" },
                envelope: { attack: 0.001, decay: 0.07, sustain: 0.02, release: 0.03 }
            }).connect(this.electricFilter);
            this.electricSizzleNoise.volume.value = -3;

            this.electricZapSynth = this.electricArcSynth;
            this.electricNoiseSynth = this.electricSizzleNoise;
            this.electricSparkNoise = this.electricSizzleNoise;
            this.electricArcMetal = this.electricArcSynth;

            // 2d. Body Collisions (Organic blubber thud vs Robo hull thud)
            this.bumpThud = new Tone.MembraneSynth({
                pitchDecay: 0.06,
                octaves: 1.8,
                oscillator: { type: "triangle" },
                envelope: { attack: 0.003, decay: 0.16, sustain: 0.0, release: 0.08 }
            }).connect(this.hydroFilter);
            this.bumpThud.volume.value = -1;

            this.bumpMetal = new Tone.MetalSynth({
                frequency: 150,
                envelope: { attack: 0.002, decay: 0.13, release: 0.05 },
                harmonicity: 3.1,
                modulationIndex: 14,
                resonance: 850,
                octaves: 1.0
            }).connect(this.hydroFilter);
            this.bumpMetal.volume.value = -4;

            // 2e. Body Rubbing / Friction (Soft skin slide vs Metal plate scrape)
            this.rubNoise = new Tone.NoiseSynth({
                noise: { type: "pink" },
                envelope: { attack: 0.03, decay: 0.12, sustain: 0.0 }
            }).connect(this.hydroFilter);
            this.rubNoise.volume.value = -9;

            this.rubMetal = new Tone.FMSynth({
                harmonicity: 2.3,
                modulationIndex: 8,
                oscillator: { type: "sawtooth" },
                envelope: { attack: 0.02, decay: 0.10, sustain: 0.0, release: 0.04 },
                modulation: { type: "triangle" },
                modulationEnvelope: { attack: 0.01, decay: 0.08, sustain: 0.0, release: 0.03 }
            }).connect(this.hydroFilter);
            this.rubMetal.volume.value = -10;

            // 2f. Realistic Hydrodynamic Swimming SFX (Fluid Flow Turbulence, Rhythmic Fluke Strokes, and Speed-Scaled Acoustic Resonance)
            this.swimGain = new Tone.Gain(0).connect(this.hydroFilter);

            // Dual-stage fluid acoustic filter (bandpass cavity formant + lowpass hydrophone depth)
            this.swimBandpass = new Tone.Filter({
                frequency: 180,
                type: "bandpass",
                Q: 2.2,
                rolloff: -12
            }).connect(this.swimGain);

            this.swimLowpass = new Tone.Filter({
                frequency: 380,
                type: "lowpass",
                rolloff: -24,
                Q: 1.0
            }).connect(this.swimGain);

            // Deep oceanic brown noise for warm turbulent water displacement (pure liquid flow, no electronic synth)
            this.swimBrownNoise = new Tone.Noise("brown").connect(this.swimBandpass);
            this.swimBrownNoise.volume.value = -7;

            // Soft pink noise for fluid wash and surface slipstream
            this.swimPinkNoise = new Tone.Noise("pink").connect(this.swimLowpass);
            this.swimPinkNoise.volume.value = -16;

            // Subtle sub-bass water mass displacement (tactile fluid weight, very low level, no synth buzz)
            this.swimSubFilter = new Tone.Filter({
                frequency: 60,
                type: "lowpass",
                rolloff: -24
            }).connect(this.swimGain);
            this.swimSubMass = new Tone.Oscillator(42, "sine").connect(this.swimSubFilter);
            this.swimSubMass.volume.value = -24;

            // Rhythmic Fluke & Fin Stroke Swish (Water wave displacement surge on paddle stroke)
            this.swimStrokeFilter = new Tone.Filter({
                frequency: 260,
                type: "lowpass",
                rolloff: -12
            }).connect(this.swimGain);

            this.swimStrokeNoise = new Tone.NoiseSynth({
                noise: { type: "pink" },
                envelope: { attack: 0.05, decay: 0.22, sustain: 0.02, release: 0.14 }
            }).connect(this.swimStrokeFilter);
            this.swimStrokeNoise.volume.value = -11;

            // Backward-compatibility aliases
            this.swimFilter = this.swimBandpass;
            this.swimNoise = this.swimBrownNoise;
            this.swimOsc = this.swimSubMass;

            try {
                this.swimBrownNoise.start();
                this.swimPinkNoise.start();
                this.swimSubMass.start();
            } catch (e) {}

            // 3. Forward Dash Water Surge (Smooth hydrodynamic fluid displacement surge)
            this.dashDisplacementFilter = new Tone.Filter({
                frequency: 280,
                type: "lowpass",
                rolloff: -12
            }).connect(this.hydroFilter);

            this.dashDisplacementNoise = new Tone.NoiseSynth({
                noise: { type: "brown" },
                envelope: { attack: 0.06, decay: 0.35, sustain: 0.06, release: 0.20 }
            }).connect(this.dashDisplacementFilter);
            this.dashDisplacementNoise.volume.value = -4;
            this.dashWhoosh = this.dashDisplacementNoise; // backwards compatibility

            this.dashFluidSwell = new Tone.Synth({
                oscillator: { type: "sine" },
                envelope: { attack: 0.08, decay: 0.32, sustain: 0.08, release: 0.22 }
            }).connect(this.dashDisplacementFilter);
            this.dashFluidSwell.volume.value = -8;
            this.dashDisplacementSub = this.dashFluidSwell; // backwards compatibility alias

            // 4. Reverse Dash Cavitation Brake (low cavitation pulse)
            this.retractPulse = new Tone.MembraneSynth({
                pitchDecay: 0.12,
                octaves: 2.0,
                oscillator: { type: "triangle" },
                envelope: { attack: 0.008, decay: 0.22, sustain: 0.0, release: 0.1 }
            }).connect(this.hydroFilter);
            this.retractPulse.volume.value = -3;

            // 5. Bubble FX: Creation / Spawn bloop & Pop burst transients
            this.bubbleSpawnSynth = new Tone.Synth({
                oscillator: { type: "sine" },
                envelope: { attack: 0.002, decay: 0.05, sustain: 0.0, release: 0.02 }
            }).connect(this.hydroFilter);
            this.bubbleSpawnSynth.volume.value = -5;

            this.bubblePopSynth = new Tone.Synth({
                oscillator: { type: "sine" },
                envelope: { attack: 0.001, decay: 0.035, sustain: 0.0, release: 0.015 }
            }).connect(this.hydroFilter);
            this.bubblePopSynth.volume.value = -2;
            this.bubbleSynth = this.bubblePopSynth;

            // 6. Seabed Silt & Ground Disturbance (Low muffled sand flung about)
            this.siltDisturbanceFilter = new Tone.Filter({
                frequency: 420,
                type: "lowpass",
                rolloff: -12
            }).connect(this.hydroFilter);

            this.siltDisturbanceNoise = new Tone.NoiseSynth({
                noise: { type: "pink" },
                envelope: { attack: 0.02, decay: 0.32, sustain: 0.03, release: 0.22 }
            }).connect(this.siltDisturbanceFilter);
            this.siltDisturbanceNoise.volume.value = 3;

            this.siltDisturbanceSub = new Tone.MembraneSynth({
                pitchDecay: 0.08,
                octaves: 1.4,
                oscillator: { type: "sine" },
                envelope: { attack: 0.015, decay: 0.28, sustain: 0, release: 0.16 }
            }).connect(this.siltDisturbanceFilter);
            this.siltDisturbanceSub.volume.value = 1;
            this.siltSynth = this.siltDisturbanceSub; // backwards compatibility

            // 6b. Protected & Invulnerable Strike Deflection (Muffled mystical ricochet)
            this.deflectFilter = new Tone.Filter({
                frequency: 750,
                type: "lowpass",
                rolloff: -12
            }).connect(this.hydroFilter);

            this.deflectSynth = new Tone.Synth({
                oscillator: { type: "sine" },
                envelope: { attack: 0.003, decay: 0.16, sustain: 0.02, release: 0.10 }
            }).connect(this.deflectFilter);
            this.deflectSynth.volume.value = -9;

            this.deflectSubSynth = new Tone.Synth({
                oscillator: { type: "sine" },
                envelope: { attack: 0.003, decay: 0.18, sustain: 0.01, release: 0.12 }
            }).connect(this.deflectFilter);
            this.deflectSubSynth.volume.value = -11;

            // 7. Crystalline Mineral Strike / Harvest
            this.crystalSynth = new Tone.PolySynth(Tone.Synth, {
                oscillator: { type: "triangle" },
                envelope: { attack: 0.004, decay: 0.32, sustain: 0.02, release: 0.22 }
            }).connect(this.hydroFilter);
            this.crystalSynth.volume.value = -4;

            // 8. Mothership Spawn / Drone Horn
            this.mothershipHorn = new Tone.FMSynth({
                harmonicity: 1.5,
                modulationIndex: 10,
                oscillator: { type: "sawtooth" },
                envelope: { attack: 0.12, decay: 0.7, sustain: 0.3, release: 0.5 },
                modulation: { type: "sine" },
                modulationEnvelope: { attack: 0.15, decay: 0.5, sustain: 0.2, release: 0.4 }
            }).connect(this.hydroFilter);
            this.mothershipHorn.volume.value = -3;

            // 9. Reinforcement Sonar Ping
            this.sonarSynth = new Tone.Synth({
                oscillator: { type: "sine" },
                envelope: { attack: 0.015, decay: 0.40, sustain: 0.08, release: 0.35 }
            }).connect(this.hydroFilter);
            this.sonarSynth.volume.value = -3;

            // 10. Level Up Arpeggio
            this.levelUpSynth = new Tone.PolySynth(Tone.Synth, {
                oscillator: { type: "sine" },
                envelope: { attack: 0.01, decay: 0.28, sustain: 0.08, release: 0.25 }
            }).connect(this.hydroFilter);
            this.levelUpSynth.volume.value = -2;

            // 11. Ambient Ocean Soundscape & Music Track
            this.initAmbientTone();

            // 12. Modular Robo State Vocalizations (Underwater Low Muffled Acoustic Profiles)
            // 12a. Player Detection Alarm (Triple iterated muffled pulse)
            this.roboAlarmFilter = new Tone.Filter({
                frequency: 620,
                type: "lowpass",
                rolloff: -12
            }).connect(this.hydroFilter);

            this.roboAlarmSynth = new Tone.Synth({
                oscillator: { type: "square" },
                envelope: { attack: 0.004, decay: 0.065, sustain: 0.01, release: 0.03 }
            }).connect(this.roboAlarmFilter);
            this.roboAlarmSynth.volume.value = -3;

            // 12b. Dash Windup Robotic Howl (Resonant metallic-fluid howl)
            this.roboHowlFilter = new Tone.Filter({
                frequency: 540,
                type: "lowpass",
                rolloff: -12
            }).connect(this.hydroFilter);

            this.roboHowlSynth = new Tone.FMSynth({
                harmonicity: 1.5,
                modulationIndex: 12,
                oscillator: { type: "sawtooth" },
                envelope: { attack: 0.06, decay: 0.28, sustain: 0.12, release: 0.14 },
                modulation: { type: "sine" },
                modulationEnvelope: { attack: 0.05, decay: 0.25, sustain: 0.08, release: 0.12 }
            }).connect(this.roboHowlFilter);
            this.roboHowlSynth.volume.value = -2;

            // 12c. Damaged Hydraulic Press Cry (Strained high-pressure fluid groan & mechanical seal cry)
            this.roboHydraulicFilter = new Tone.Filter({
                frequency: 560,
                type: "lowpass",
                rolloff: -12
            }).connect(this.hydroFilter);

            this.roboCrySynth = new Tone.FMSynth({
                harmonicity: 2.8,
                modulationIndex: 18,
                oscillator: { type: "sawtooth" },
                envelope: { attack: 0.008, decay: 0.22, sustain: 0.04, release: 0.10 },
                modulation: { type: "square" },
                modulationEnvelope: { attack: 0.005, decay: 0.18, sustain: 0.02, release: 0.08 }
            }).connect(this.roboHydraulicFilter);
            this.roboCrySynth.volume.value = -1;

            this.roboCryNoise = new Tone.NoiseSynth({
                noise: { type: "pink" },
                envelope: { attack: 0.01, decay: 0.18, sustain: 0.0, release: 0.08 }
            }).connect(this.roboHydraulicFilter);
            this.roboCryNoise.volume.value = -6;

            // 12d. Mechanical Hydraulic Death Croak (Heavy hydraulic vent depressurization failure)
            this.roboCroakFilter = new Tone.Filter({
                frequency: 440,
                type: "lowpass",
                rolloff: -12
            }).connect(this.hydroFilter);

            this.roboCroakSynth = new Tone.MonoSynth({
                oscillator: { type: "sawtooth" },
                filter: { Q: 3.5, type: "lowpass", rolloff: -24 },
                envelope: { attack: 0.02, decay: 0.45, sustain: 0.08, release: 0.25 },
                filterEnvelope: { attack: 0.02, decay: 0.40, sustain: 0.04, release: 0.20, baseFrequency: 65, octaves: 1.8 }
            }).connect(this.roboCroakFilter);
            this.roboCroakSynth.volume.value = 1;

            this.roboCroakNoise = new Tone.NoiseSynth({
                noise: { type: "brown" },
                envelope: { attack: 0.04, decay: 0.42, sustain: 0.05, release: 0.22 }
            }).connect(this.roboCroakFilter);
            this.roboCroakNoise.volume.value = -3;

            if (typeof this.initDodgeballTone === 'function') {
                this.initDodgeballTone();
            }
            if (typeof this.initDazeTone === 'function') {
                this.initDazeTone();
            }

            this.useTone = true;
            this.toneReady = true;
        } catch (e) {
            this.useTone = false;
            this.initNativeAudio();
        }
    }

    initNativeAudio() {
        if (!this.ctx && typeof window !== 'undefined') {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) {
                try { this.ctx = new AudioCtx(); } catch (e) {}
            }
        }
        if (this.ctx && this.ctx.state === 'suspended') {
            try { this.ctx.resume(); } catch (e) {}
        }
        this.ensureNoiseBuffer();
    }

    ensureNoiseBuffer() {
        if (this.noiseBuffer || !this.ctx || typeof this.ctx.createBuffer !== 'function') return this.noiseBuffer;
        try {
            const sr = this.ctx.sampleRate || 44100;
            const len = Math.floor(sr * 1.5);
            const buf = this.ctx.createBuffer(1, len, sr);
            const data = buf.getChannelData(0);
            for (let i = 0; i < len; i++) {
                data[i] = Math.random() * 2 - 1;
            }
            this.noiseBuffer = buf;
        } catch (e) {}
        return this.noiseBuffer;
    }

    /**
     * Resolve current listener coordinates (living player, or camera center when spectating/dead).
     * Returns null when no spatial context exists.
     */
    getListenerPosition() {
        if (typeof player !== 'undefined' && player && !player.isDead) {
            this._listenerPosScratch.x = player.x;
            this._listenerPosScratch.y = player.y;
            return this._listenerPosScratch;
        }
        if (typeof camera !== 'undefined' && camera) {
            const w = (typeof width !== 'undefined' ? width : 1200);
            const h = (typeof height !== 'undefined' ? height : 800);
            this._listenerPosScratch.x = camera.x + w * 0.5;
            this._listenerPosScratch.y = camera.y + h * 0.5;
            return this._listenerPosScratch;
        }
        return null;
    }

    /**
     * Global spatial distance attenuation helper (returns 0..1 volume multiplier).
     * Provides full near-field gain inside nearDist, smooth inverse-distance rolloff,
     * and a smoothstep tail to 0 at maxDist so distant sounds fade cleanly without popping.
     */
    getSpatialVolume(x, y, opts = null) {
        if (x === undefined || y === undefined) return 1.0;
        const pos = this.getListenerPosition();
        if (!pos) return 1.0;

        const nearDist = (opts && opts.nearDist !== undefined) ? opts.nearDist : 140;
        const refDist = (opts && opts.refDist !== undefined) ? opts.refDist : 550;
        const maxDist = (opts && opts.maxDist !== undefined) ? opts.maxDist : 2200;

        const d = Math.hypot(x - pos.x, y - pos.y);
        if (d >= maxDist) return 0;
        if (d <= nearDist) return 1.0;

        const effD = d - nearDist;
        const baseAtten = 1.0 / (1.0 + effD / refDist);
        const fadeStart = maxDist * 0.72;
        if (d <= fadeStart) return baseAtten;

        const t = (d - fadeStart) / (maxDist - fadeStart);
        const smoothTail = 1.0 - (t * t * (3.0 - 2.0 * t));
        return baseAtten * smoothTail;
    }

    /**
     * Returns stereo pan (-0.65..+0.65) relative to listener X coordinate.
     */
    getSpatialPan(x) {
        if (x === undefined) return 0;
        const pos = this.getListenerPosition();
        if (!pos) return 0;
        const halfW = ((typeof width !== 'undefined' && width > 0) ? width : 1200) * 0.55;
        const raw = (x - pos.x) / halfW;
        return Math.max(-0.65, Math.min(0.65, raw));
    }

    /**
     * Generic spatial wrapper that scales playback by distance from listener.
     */
    playSpatial(methodName, x, y, ...args) {
        const vol = this.getSpatialVolume(x, y);
        if (vol <= 0.001) return;
        const fn = this[methodName];
        if (typeof fn === 'function') {
            return fn.call(this, vol, ...args);
        }
    }

}
