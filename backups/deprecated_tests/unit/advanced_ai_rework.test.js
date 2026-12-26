const { runUnitFixesModules } = require('../helpers/vm_harness');

function registerTests(ctx) {
    const { vm, sandbox, testAssert, fs, path, rootDir } = ctx;

    console.log('\n[Test AdvAI: Advanced AI Rework, Daze Mistake Scaling, Sparring & Diegetic Dash Telegraphs]');
    vm.runInContext(`
    (() => {
        const prevDiff = typeof aiDifficulty !== 'undefined' ? aiDifficulty : 'advanced';
        const prevDodgeEn = typeof aiDodgingEnabled !== 'undefined' ? aiDodgingEnabled : true;
        const prevRand = Math.random;
        const prevEntities = Array.isArray(entities) ? entities.slice() : [];
        const prevObstacles = (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) ? obstacles.slice() : null;
        const prevMines = (typeof navalMines !== 'undefined' && Array.isArray(navalMines)) ? navalMines.slice() : null;
        const prevArenaW = typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : 3400;
        const prevArenaH = typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : 3400;
        const prevArenaS = typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400;

        try {
            aiDifficulty = 'advanced';
            aiDodgingEnabled = true;
            if (typeof ARENA_WIDTH !== 'undefined') ARENA_WIDTH = 3400;
            if (typeof ARENA_HEIGHT !== 'undefined') ARENA_HEIGHT = 3400;
            if (typeof ARENA_SIZE !== 'undefined') ARENA_SIZE = 3400;

            const makeBot = (x, y, team, angle) => {
                const b = new Narwhal(false, x, y, 'AdvBot', 'DEFAULT', false, team || 1);
                b.angle = angle || 0;
                b.targetAngle = b.angle;
                b.invulnTimer = 0;
                b.chargeMeter = 2.0;
                b.isDashing = false;
                b.isRetracting = false;
                b.dashWindupTimer = 0;
                b.retractWindupTimer = 0;
                b.lmbDashBufferTimer = 0;
                b.rmbDashBufferTimer = 0;
                b.clearDaze();
                b.clearDashTelegraph();
                b.buildInitialSpine();
                return b;
            };

            // 1. Daze Tone Loss (>=40 single hit locks AI for 0.4..0.8s; stacking >80 with <40 hits does NOT lock)
            const lockBot = makeBot(1500, 1500, 1, 0);
            const target = makeBot(1750, 1500, 2, Math.PI);
            lockBot.aiTarget = target;
            lockBot.aiState = 1;
            lockBot.targetAngle = 0.25;
            lockBot.addDaze(30);
            lockBot.addDaze(30);
            lockBot.addDaze(30); // total 90, no hit >= 40
            testAssert(lockBot.dazeValue === 90 && lockBot.isAiDazeLocked === false,
                'AI does NOT lose control over 80 daze from hits below 40');

            lockBot.clearDaze();
            lockBot.addDaze(45); // single hit >= 40 triggers 0.4..0.8s tone loss
            testAssert(lockBot.isAiDazeLocked === true && lockBot.aiToneLossTimer >= 0.4 - 1e-6 && lockBot.aiToneLossTimer <= 0.8 + 1e-6,
                'Single hit >= 40 daze causes AI tone loss for 0.4..0.8s');
            lockBot.targetAngle = 0.25;
            lockBot.dashWindupTimer = 0;
            lockBot.retractWindupTimer = 0;
            lockBot._advMoveActive = false;
            lockBot.updateAI(0.016);
            AIDefault.updateCombatTactics(lockBot, 0.016, 0, 250);
            const lockDodge = AIDodging.evaluateAndDodge(lockBot, [target], 0.016, { dodgeChance: 1.0, bypassReactionDelay: true, noMistakes: true });
            testAssert(lockBot.targetAngle === 0.25 && lockBot.dashWindupTimer === 0 && !lockBot._advMoveActive && lockDodge === null,
                'Tone-lost AI issues zero steering, strafe, dodge, or dash commands');

            lockBot.updateDaze(0.85);
            testAssert(lockBot.isAiDazeLocked === false, 'AI resumes control after tone loss timer expires');

            // 2. Exact Daze Mistake Scaling (+0.2% / +0.002 per 1 point in dazeValue)
            const mBot = makeBot(1500, 1500, 1, 0);
            mBot.baseMistakeChance = 0.10;
            const checkScale = (daze, expectedBonus, expectedEff) => {
                mBot.dazeValue = daze;
                mBot._syncDazeFlags();
                const bonus = mBot.getAiMistakeChanceBonus();
                const eff = mBot.getEffectiveAiMistakeChance();
                const helperEff = AIDefault.getEffectiveMistakeChance(mBot);
                const dodgeEff = AIDodging.getEffectiveMistakeChance(mBot);
                testAssert(Math.abs(bonus - expectedBonus) < 1e-6 &&
                    Math.abs(eff - expectedEff) < 1e-6 &&
                    Math.abs(helperEff - expectedEff) < 1e-6 &&
                    Math.abs(dodgeEff - expectedEff) < 1e-6,
                    'Mistake scaling exact at daze=' + daze + ' (bonus=' + expectedBonus.toFixed(3) + ', eff=' + expectedEff.toFixed(3) + ')');
            };
            checkScale(0, 0.000, 0.100);
            checkScale(25, 0.050, 0.150);
            checkScale(50, 0.100, 0.200);
            checkScale(80, 0.160, 0.260);
            checkScale(100, 0.200, 0.300);

            mBot.baseMistakeChance = 0.90;
            mBot.dazeValue = 100;
            mBot._syncDazeFlags();
            testAssert(mBot.getEffectiveAiMistakeChance() === 1.0, 'Effective mistake chance clamps strictly at 1.0');

            // 3. Backstrafing, Side-Dashing, Approach Angle Scoring & Disengage
            const sparBot = makeBot(1500, 1500, 1, 0);
            const sparEnemy = makeBot(1740, 1500, 2, Math.PI);
            sparBot.aiTarget = sparEnemy;
            sparBot.aiState = 1;
            entities.length = 0;
            entities.push(sparBot, sparEnemy);

            // Backstrafe state keeps tusk aimed at target while moving backward (alignDot < -0.25)
            Math.random = () => 0.99; // avoid mistakes
            sparBot._aiSparState = 'BACKSTRAFE';
            sparBot._aiSparTimer = 1.0;
            sparBot._aiMistakeCooldown = 5.0;
            AIDefault.updateCombatTactics(sparBot, 0.016, 0, 240);
            testAssert(sparBot._advMoveActive === true && sparBot._advIsBacktracking === true && sparBot._advAlignDot < -0.25 && Math.abs(normalizeAngle(sparBot.targetAngle - 0)) < 0.25,
                'BACKSTRAFE keeps tusk aimed toward opponent while swimming backward');

            // Side-dash state triggers perpendicular lateral dash windup
            sparBot._aiSparState = 'SIDEDASH';
            sparBot._aiSparTimer = 1.0;
            sparBot._aiSparSide = 1;
            sparBot.dashWindupTimer = 0;
            sparBot.retractWindupTimer = 0;
            sparBot.clearDashTelegraph();
            AIDefault.updateCombatTactics(sparBot, 0.016, 0, 240);
            testAssert(sparBot.dashTelegraphType === 'sideways' && (sparBot.dashTelegraphSide === 1 || sparBot.dashTelegraphSide === -1) && sparBot.dashWindupTimer > 0,
                'SIDEDASH triggers lateral sideways dash windup with valid dashTelegraphSide');

            // Approach angle scoring favors flank over head-on and avoids wall/obstacle
            const wallBot = makeBot(120, 1500, 1, Math.PI);
            const wallEnemy = makeBot(320, 1500, 2, Math.PI);
            const scored = AIDefault.evaluateApproachAngles(wallBot, wallEnemy, 200, [wallEnemy], false);
            testAssert(scored.moveX > -0.2, 'evaluateApproachAngles steers away from left arena border');

            // Disengage triggers for outnumbered, high daze, wall trap, and low charges vs enemy lunge
            const outBot = makeBot(1500, 1500, 1, 0);
            const e1 = makeBot(1700, 1500, 2, Math.PI);
            const e2 = makeBot(1500, 1700, 2, -Math.PI / 2);
            testAssert(AIDefault.evaluateDisengageNeed(outBot, e1, 200, [e1, e2], false) === true,
                'Disengage triggers when outnumbered in close range');
            testAssert(AIDefault.evaluateDisengageNeed(outBot, e1, 200, [e1, e2], true) === false,
                'Tunnel-vision mistake suppresses outnumbered disengage awareness');
            outBot.dazeValue = 55;
            outBot._syncDazeFlags();
            testAssert(AIDefault.evaluateDisengageNeed(outBot, e1, 300, [e1], false) === true,
                'Disengage triggers at high dazeValue (>= 50)');
            outBot.clearDaze();
            outBot.chargeMeter = 0.2;
            e1.dashWindupTimer = 0.12;
            testAssert(AIDefault.evaluateDisengageNeed(outBot, e1, 260, [e1], false) === true,
                'Disengage triggers with low stamina against a telegraphing opponent');

            // 4. Humanization: Reaction Time Delay & Panic Reverse Mistake
            const reactBot = makeBot(1500, 1500, 1, 0);
            reactBot.aiReactionTimeBase = 0.22;
            const charger = makeBot(1740, 1500, 2, Math.PI);
            charger.isDashing = true;
            charger.vx = -760;
            charger.vy = 0;

            const delayedRes = AIDodging.evaluateAndDodge(reactBot, [charger], 0.016, { dodgeChance: 1.0, noMistakes: true });
            testAssert(delayedRes !== null && delayedRes.delayed === true && delayedRes.dashed === false,
                'AIDodging delays reaction during initial perception buffer (160-320ms)');

            let reactedRes = null;
            for (let step = 0; step < 25; step++) {
                reactedRes = AIDodging.evaluateAndDodge(reactBot, [charger], 0.02, { dodgeChance: 1.0, noMistakes: true });
                if (reactedRes && reactedRes.dashed) break;
            }
            testAssert(reactedRes !== null && reactedRes.delayed === false && reactedRes.dashed === true,
                'AIDodging triggers evasive windup dash after reaction delay elapses');

            // Panic reverse mistake roll forces reverse dash telegraph
            const panicBot = makeBot(1500, 1500, 1, 0);
            Math.random = () => 0.01; // forces mistake roll -> mr < 0.34 -> 'panic_reverse'
            const panicRes = AIDodging.evaluateAndDodge(panicBot, [charger], 0.016, { dodgeChance: 1.0, bypassReactionDelay: true, baseMistakeChance: 0.99 });
            testAssert(panicRes !== null && panicRes.mistake === 'panic_reverse' && panicRes.backwards === true && panicBot.dashTelegraphType === 'reverse',
                'Panic reverse mistake triggers reverse dash telegraph even when lateral dodge was cleaner');

            // Attention bandwidth cap respected
            const bwBot = makeBot(1500, 1500, 1, 0);
            bwBot.aiAttentionCap = 2;
            const wA = makeBot(1560, 1500, 2, 0);
            const wB = makeBot(1620, 1500, 2, 0);
            const wC = makeBot(1680, 1500, 2, 0);
            const tracked = AIDefault.getTrackedThreats(bwBot, [wC, wA, wB], bwBot.aiAttentionCap);
            testAssert(tracked.length === 2 && tracked[0] === wA && tracked[1] === wB,
                'Attention bandwidth cap limits tracked threats to closest N');

            // 5. Diegetic Dash Telegraph State Transitions & Flipper Kinematics
            Math.random = prevRand;

            // Verify advanced whale windup durations: 0.4..0.8s base, +0.1s average per 1 point of dazeValue
            const durBot = makeBot(1500, 1500, 1, 0);
            let allInRange = true;
            for (let k = 0; k < 25; k++) {
                durBot.dazeValue = 0;
                durBot.dashWindupTimer = 0;
                durBot.retractWindupTimer = 0;
                durBot.clearDashTelegraph();
                durBot.startBotDashWindupInDirection(1, 0);
                if (durBot.dashWindupDuration < 0.4 - 1e-6 || durBot.dashWindupDuration > 0.8 + 1e-6) {
                    allInRange = false;
                    break;
                }
            }
            testAssert(allInRange, 'Advanced whale dash indicator duration lies strictly within 0.4s..0.8s at daze=0');

            // Verify exact +0.01s per daze point at midpoint (Math.random = 0.5 -> base 0.6s)
            Math.random = () => 0.5;
            const checkWindupDaze = (dazeVal, expectedSec) => {
                durBot.dazeValue = dazeVal;
                durBot._syncDazeFlags();
                durBot.dashWindupTimer = 0;
                durBot.retractWindupTimer = 0;
                durBot.clearDashTelegraph();
                durBot.startBotDashWindupInDirection(1, 0);
                testAssert(Math.abs(durBot.dashWindupDuration - expectedSec) < 1e-6,
                    'Dash indicator average duration at daze=' + dazeVal + ' is ' + expectedSec.toFixed(2) + 's');
            };
            checkWindupDaze(0, 0.60);
            checkWindupDaze(1, 0.61);
            checkWindupDaze(10, 0.70);
            checkWindupDaze(50, 1.10);
            checkWindupDaze(80, 1.40);

            // Verify backwards and sideways dash indicators are 30% shorter (0.70x)
            durBot.dazeValue = 0;
            durBot._syncDazeFlags();
            durBot.dashWindupTimer = 0; durBot.retractWindupTimer = 0; durBot.clearDashTelegraph();
            durBot.startBotDashWindupInDirection(-1, 0);
            testAssert(Math.abs(durBot.retractWindupDuration - 0.60 * 0.70) < 1e-6,
                'Backwards dash indicator duration is 30% shorter (0.42s avg at daze=0)');
            durBot.dashWindupTimer = 0; durBot.retractWindupTimer = 0; durBot.clearDashTelegraph();
            durBot.startBotDashWindupInDirection(0, 1);
            testAssert(Math.abs(durBot.dashWindupDuration - 0.60 * 0.70) < 1e-6,
                'Sideways dash indicator duration is 30% shorter (0.42s avg at daze=0)');
            Math.random = prevRand;

            const telBot = makeBot(1500, 1500, 1, 0);

            // Forward windup: flippers sweep outward forward toward tusk (> 1.57)
            telBot.startBotDashWindupInDirection(1, 0, { windup: 0.20 });
            testAssert(telBot.dashTelegraphType === 'forward' && telBot.dashTelegraphSide === 0,
                'Forward windup sets dashTelegraphType=forward, side=0');
            for (let s = 0; s < 10; s++) telBot.update(0.016);
            testAssert(telBot.dashTelegraphProgress > 0.5 && telBot.finAngleLeft > 1.8 && telBot.finAngleRight > 1.8,
                'Forward telegraph smoothly sweeps both flippers forward toward tusk (> 1.57 rad)');
            for (let s = 0; s < 8; s++) telBot.update(0.016);
            testAssert(telBot.isDashing === true && telBot.dashTelegraphType === 'none' && telBot.dashTelegraphProgress === 0,
                'Forward windup expiry launches dash and clears telegraph state');

            // Reverse windup: flippers sweep back oppositely toward tail (< 1.57)
            const revBot = makeBot(1500, 1500, 1, 0);
            revBot.startBotDashWindupInDirection(-1, 0, { windup: 0.20 });
            testAssert(revBot.dashTelegraphType === 'reverse' && revBot.dashTelegraphSide === 0 && revBot.retractWindupTimer > 0,
                'Reverse windup sets dashTelegraphType=reverse and retractWindupTimer');
            for (let s = 0; s < 10; s++) revBot.update(0.016);
            testAssert(revBot.dashTelegraphProgress > 0.5 && revBot.finAngleLeft < 1.3 && revBot.finAngleRight < 1.3,
                'Reverse telegraph smoothly sweeps both flippers backward toward tail (< 1.57 rad)');

            // Sideways RIGHT (+1): right flipper leads forward (> 1.57), left flipper tucks back (< 1.57)
            const rightBot = makeBot(1500, 1500, 1, 0);
            rightBot.startBotDashWindupInDirection(0, 1, { windup: 0.20 });
            testAssert(rightBot.dashTelegraphType === 'sideways' && rightBot.dashTelegraphSide === 1,
                'Rightward lateral windup sets dashTelegraphType=sideways, side=+1');
            for (let s = 0; s < 10; s++) rightBot.update(0.016);
            testAssert(rightBot.finAngleRight > 1.8 && rightBot.finAngleLeft < 1.3,
                'Sideways RIGHT telegraph sweeps right flipper forward and tucks left flipper back');

            // Sideways LEFT (-1): left flipper leads forward (> 1.57), right flipper tucks back (< 1.57)
            const leftBot = makeBot(1500, 1500, 1, 0);
            leftBot.startBotDashWindupInDirection(0, -1, { windup: 0.20 });
            testAssert(leftBot.dashTelegraphType === 'sideways' && leftBot.dashTelegraphSide === -1,
                'Leftward lateral windup sets dashTelegraphType=sideways, side=-1');
            for (let s = 0; s < 10; s++) leftBot.update(0.016);
            testAssert(leftBot.finAngleLeft > 1.8 && leftBot.finAngleRight < 1.3,
                'Sideways LEFT telegraph sweeps left flipper forward and tucks right flipper back');

            // 6. Cramped/Cornered ~40% Sword Sweep & Acrobatics Skillset
            const openBot = makeBot(1700, 1700, 1, 0);
            const openOpp = makeBot(1810, 1700, 2, Math.PI);
            entities.length = 0;
            entities.push(openBot, openOpp);
            testAssert(AIDefault.isCrampedOrCornered(openBot, openOpp, 110) === false,
                'isCrampedOrCornered returns false in open water with single opponent');

            const cornerBot = makeBot(120, 120, 1, 0);
            const cornerOpp = makeBot(230, 120, 2, Math.PI);
            testAssert(AIDefault.isCrampedOrCornered(cornerBot, cornerOpp, 110) === true,
                'isCrampedOrCornered returns true near arena corner');

            cornerBot._tuskSwipeCooldown = 0;
            cornerBot._tuskSwipeCrampedCheckTimer = 0;
            cornerBot._tuskSwipeTimer = 0;
            Math.random = () => 0.35; // < 0.40 triggers cramped sweep
            const crampedStarted = AIDefault.updateTuskSwipe(cornerBot, 0.016, 0, 0, 110, cornerOpp, true);
            testAssert(crampedStarted === true && cornerBot._tuskSwipeTimer > 0,
                'Cramped/cornered close-quarters sweep triggers at ~40% roll (0.35 < 0.40)');

            cornerBot._tuskSwipeCooldown = 0;
            cornerBot._tuskSwipeCrampedCheckTimer = 0;
            cornerBot._tuskSwipeTimer = 0;
            Math.random = () => 0.45; // >= 0.40 skips cramped sweep
            const crampedSkipped = AIDefault.updateTuskSwipe(cornerBot, 0.016, 0, 0, 110, cornerOpp, true);
            testAssert(crampedSkipped === false && cornerBot._tuskSwipeTimer === 0,
                'Cramped/cornered sweep skips when roll >= 0.40 (0.45)');

            // All 4 acrobatic maneuvers execute and clean up properly
            const acroTypes = ['BARREL_ROLL', 'SPIN_PIROUETTE', 'CORKSCREW_FEINT', 'WHIP_BACKFLIP'];
            for (let ai = 0; ai < acroTypes.length; ai++) {
                const aType = acroTypes[ai];
                const ab = makeBot(1500, 1500, 1, 0);
                const ae = makeBot(1720, 1500, 2, Math.PI);
                ab.chargeMeter = 0; // test movement/visual arc deterministically
                const started = AIDefault.triggerAcrobaticManeuver(ab, aType, 0, 1);
                const midActive = AIDefault.updateAcrobatics(ab, 0.20, 0, 0, 220, ae, false);
                testAssert(started === true && midActive === true && ab._acroType === aType && ab._acroRollVisual > 0 && ab._advMoveActive === true,
                    'Acrobatic maneuver ' + aType + ' runs smoothly with decoupled movement and roll progress');
                ab.updateFinPhysics(0.05);
                for (let step = 0; step < 30 && ab._acroType; step++) {
                    AIDefault.updateAcrobatics(ab, 0.04, 0, 0, 220, ae, false);
                }
                testAssert(ab._acroType === null && ab._acroRollVisual === 0 && ab._acroCooldown > 0,
                    'Acrobatic maneuver ' + aType + ' clears cleanly on completion and sets cooldown');
            }
            Math.random = prevRand;

            // 7. Follow-up concussive strikes after dazing an opponent before switching to body finish
            const cwWinner = makeBot(1465, 1500, 1, Math.PI / 4);
            const cwLoser = makeBot(1535, 1500, 2, 3 * Math.PI / 4);
            cwWinner.vx = 400; cwWinner.vy = 0; cwWinner.isDashing = true;
            cwLoser.vx = 0; cwLoser.vy = 0; cwLoser.isDashing = false;
            cwWinner.tuskClashFxCooldown = 0; cwLoser.tuskClashFxCooldown = 0;
            cwWinner.buildInitialSpine(); cwLoser.buildInitialSpine();
            entities.length = 0;
            entities.push(cwWinner, cwLoser);
            resolveTuskCombatCollisions(entities, 2);
            testAssert(cwLoser.dazeValue >= 15 && cwWinner._aiConcussTarget === cwLoser && cwWinner._aiConcussFollowupsLeft >= 1,
                'Advanced AI winner recognizes it dazed opponent in tusk clash and queues concussive follow-ups');

            // Follow-up BASH aims at opponent tusk/head and starts forward lunge windup while staying close
            cwWinner.angle = 0; cwWinner.isDashing = false; cwWinner.dashWindupTimer = 0; cwWinner.clearDashTelegraph();
            cwWinner.chargeMeter = 2.0;
            cwWinner.x = 1400; cwWinner.y = 1500;
            cwLoser.x = 1650; cwLoser.y = 1500; cwLoser.angle = Math.PI;
            cwLoser.vx = 0; cwLoser.vy = 0;
            cwLoser.aiToneLossTimer = 0; cwLoser.dazeValue = 45; cwLoser._syncDazeFlags();
            cwLoser.buildInitialSpine();
            cwWinner.buildInitialSpine();
            cwWinner._aiConcussTarget = cwLoser;
            cwWinner._aiConcussFollowupsLeft = 1;
            cwWinner._aiConcussWindowTimer = 2.0;
            cwWinner._aiConcussStyle = 'BASH';
            cwWinner._aiConcussStyleTimer = 1.0;
            const didFollowup = AIDefault.updateConcussiveFollowup(cwWinner, 0.016, 0, 0, 250, cwLoser);
            testAssert(didFollowup === true && cwWinner.dashTelegraphType === 'forward' && cwWinner.dashWindupTimer > 0 && Math.abs(normalizeAngle(cwWinner.targetAngle)) < 0.15,
                'Concussive follow-up BASH aims at opponent tusk/head and triggers forward lunge windup');

            // Follow-up SWEEP tightly circles while swinging tusk side-to-side across concussed target
            cwWinner.dashWindupTimer = 0; cwWinner.clearDashTelegraph();
            cwWinner._aiConcussStyle = 'SWEEP';
            cwWinner._aiConcussStyleTimer = 1.0;
            cwWinner._aiConcussSweepPhase = 0;
            let swMin = Infinity, swMax = -Infinity;
            for (let s = 0; s < 20; s++) {
                AIDefault.updateConcussiveFollowup(cwWinner, 0.02, 0, 0, 120, cwLoser);
                const off = normalizeAngle(cwWinner.targetAngle);
                if (off < swMin) swMin = off;
                if (off > swMax) swMax = off;
            }
            testAssert(swMin < -0.4 && swMax > 0.4,
                'Concussive follow-up SWEEP tightly circles and oscillates tusk across concussed target');

            // AI senses a DIFFERENT dazed whale it did NOT specifically concuss
            const observerBot = makeBot(1500, 1500, 1, 0);
            const otherDazed = makeBot(1680, 1500, 2, Math.PI);
            otherDazed.dazeValue = 45; otherDazed._syncDazeFlags();
            entities.length = 0; entities.push(observerBot, otherDazed);
            const sensedOther = AIDefault.updateConcussiveFollowup(observerBot, 0.016, 0, 0, 180, otherDazed);
            testAssert(sensedOther === true && observerBot._aiConcussTarget === otherDazed && observerBot._aiConcussFollowupsLeft >= 1,
                'AI visually senses and follows up on another dazed whale it did not specifically concuss');

            // Third-party threat rushing in breaks concussive tunnel vision
            const thirdParty = makeBot(1580, 1620, 2, -Math.PI / 2);
            thirdParty.isDashing = true; thirdParty.invulnTimer = 0;
            entities.length = 0; entities.push(observerBot, otherDazed, thirdParty);
            const peeledOff = AIDefault.updateConcussiveFollowup(observerBot, 0.016, 0, 0, 180, otherDazed);
            testAssert(peeledOff === false && observerBot._aiConcussTarget === null,
                'Third-party whale rushing closely peels AI out of concussive follow-up');
            entities.length = 0; entities.push(cwWinner, cwLoser);

            // Once opponent reaches heavy daze (>=80) or tone loss, AI transitions straight to body-finish PROBE
            cwWinner._aiConcussTarget = cwLoser;
            cwWinner._aiConcussFollowupsLeft = 1;
            cwWinner._aiConcussWindowTimer = 2.0;
            cwLoser.dazeValue = 85; cwLoser._syncDazeFlags();
            const handoff = AIDefault.updateConcussiveFollowup(cwWinner, 0.016, 0, 0, 250, cwLoser);
            testAssert(handoff === false && cwWinner._aiConcussFollowupsLeft === 0 && cwWinner._aiSparState === 'PROBE',
                'Once target reaches >=80 daze, AI ends concussive phase and switches to body-finishing PROBE');
        } finally {
            Math.random = prevRand;
            aiDifficulty = prevDiff;
            aiDodgingEnabled = prevDodgeEn;
            entities.length = 0;
            for (let i = 0; i < prevEntities.length; i++) entities.push(prevEntities[i]);
            if (prevObstacles && typeof obstacles !== 'undefined') {
                obstacles.length = 0;
                for (let i = 0; i < prevObstacles.length; i++) obstacles.push(prevObstacles[i]);
            }
            if (prevMines && typeof navalMines !== 'undefined') {
                navalMines.length = 0;
                for (let i = 0; i < prevMines.length; i++) navalMines.push(prevMines[i]);
            }
            if (typeof ARENA_WIDTH !== 'undefined') ARENA_WIDTH = prevArenaW;
            if (typeof ARENA_HEIGHT !== 'undefined') ARENA_HEIGHT = prevArenaH;
            if (typeof ARENA_SIZE !== 'undefined') ARENA_SIZE = prevArenaS;
        }
    })();
    `, sandbox);

    // 6. Verify Pixi source invariants: legacy dash arrows removed + diegetic eye textures & continuum renderer present
    const meshSrc = fs.readFileSync(path.join(rootDir, 'js/pixi/pixi_whale_mesh_renderer.js'), 'utf8');
    const texSrc = fs.readFileSync(path.join(rootDir, 'js/pixi/pixi_whale_textures.js'), 'utf8');
    const detSrc = fs.readFileSync(path.join(rootDir, 'js/pixi/pixi_whale_details.js'), 'utf8');

    testAssert(!meshSrc.includes('ng.dashArrow.visible = true;'),
        'Legacy floating NPC dash arrow indicator removed from pixi_whale_mesh_renderer.js');
    testAssert(texSrc.includes('this.eyeTelegraphFwdTexture') &&
        texSrc.includes('this.eyeTelegraphRevTexture') &&
        texSrc.includes('this.eyeTelegraphSideTexture'),
        'Diegetic dash telegraph eye variants baked in pixi_whale_textures.js');
    testAssert(detSrc.includes("telType === 'forward'") &&
        detSrc.includes("telType === 'reverse'") &&
        detSrc.includes("telType === 'sideways'") &&
        detSrc.includes('dashTelegraphSide'),
        'Diegetic eye squint, scared, and side-glance animations synced in pixi_whale_details.js');
    testAssert(meshSrc.includes('_acroRollVisual') && meshSrc.includes('acroLiftScale'),
        'PixiWhaleMeshRenderer renders 3D lift and belly-roll shimmer for acrobatic maneuvers');
}

module.exports = registerTests;

if (require.main === module) {
    runUnitFixesModules([registerTests]);
}
