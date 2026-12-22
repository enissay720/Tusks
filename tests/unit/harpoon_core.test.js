const { runUnitFixesModules } = require('../helpers/vm_harness');

function registerTests(ctx) {
    const { vm, sandbox, testAssert, fs, path, rootDir } = ctx;
        console.log('\n[Test 8: Modular Projectile System & Harpoon Robowhale]');
        vm.runInContext(`
        (() => {
            // 8A. Chassis Creation & Range Verification
            const harpoonWhale = new Narwhal(true, 1000, 1000, "HarpoonShooter", 'DEFAULT', false, 1);
            harpoonWhale.makeHarpoonRobo();
            testAssert(harpoonWhale.isRobo === true, 'Harpoon whale is a Robo archetype');
            testAssert(harpoonWhale.isHarpoonWhale === true, 'isHarpoonWhale flag is true');
            testAssert(harpoonWhale.harpoon !== null, 'Harpoon projectile instance is created');
            testAssert(harpoonWhale.harpoon.isDocked === true, 'Harpoon starts docked on snout');
            testAssert(harpoonWhale.harpoonMode === 'SHOOT', 'Initial harpoonMode defaults to SHOOT');

            // Range: 3.5 whales long (~567px)
            testAssert(harpoonWhale.harpoon.maxRange >= 550 && harpoonWhale.harpoon.maxRange <= 585, 'Harpoon range is 3.5 whales long (~567px)');
            testAssert(harpoonWhale.harpoon.speed === 1246.875, 'Harpoon shoots 5% faster (1246.875px/s)');
            testAssert(harpoonWhale.harpoon.retractSpeed === 930.0, 'Harpoon retracts 25% slower (930.0px/s)');

            // Bug fix verification: Shoot mode docked harpoon does NOT double render
            let dockedPixiPolys = [];
            const mockDockedGraphics = {
                clear: () => {},
                visible: true,
                lineStyle: () => {},
                beginFill: () => {},
                endFill: () => {},
                drawPolygon: (pts) => dockedPixiPolys.push(pts),
                drawCircle: () => {},
                moveTo: () => {},
                lineTo: () => {}
            };
            harpoonWhale.harpoon.renderPixi(mockDockedGraphics);
            testAssert(dockedPixiPolys.length === 0, 'In shoot mode while docked, harpoon projectile does not double render in Pixi WebGL');

            // 8B. Dual-Mode Controls & RMB Toggle (No Dash)
            isInputRetracting = true;
            harpoonWhale.update(0.016);
            isInputRetracting = false;
            harpoonWhale.update(0.016); // release frame to clear _prevRmbDown
            testAssert(harpoonWhale.harpoonMode === 'BOOST', 'RMB click switches harpoonMode to BOOST');
            testAssert(harpoonWhale.isDashing === false && harpoonWhale.isRetracting === false, 'RMB switch does NOT trigger a dash');

            isInputRetracting = true;
            harpoonWhale.update(0.016);
            isInputRetracting = false;
            harpoonWhale.update(0.016); // release frame
            testAssert(harpoonWhale.harpoonMode === 'SHOOT', 'Second RMB click switches harpoonMode back to SHOOT');

            // 8C. Disembodied Harpoon & Snout Tusk State
            const dockedTusk = harpoonWhale.getTuskLine();
            testAssert(!dockedTusk.isDummy && dockedTusk.tipX !== dockedTusk.rootX, 'When docked, snout tusk line is active');

            // Fire harpoon in SHOOT mode via LMB
            isInputDashing = true;
            harpoonWhale.update(0.016);
            isInputDashing = false;
            harpoonWhale.update(0.016); // release frame
            testAssert(harpoonWhale.harpoon.isDocked === false, 'Firing harpoon deploys it from the body');
            testAssert(harpoonWhale.harpoon.state === 'FLYING', 'Harpoon transitions to FLYING state');

            const deployedTusk = harpoonWhale.getTuskLine();
            testAssert(deployedTusk.isDummy === true, 'When harpoon is airborne, snout tusk hitbox is disabled (isDummy = true)');

            // 8D. Rope Tether & Obstacle Collision
            const tether = harpoonWhale.harpoon.tether;
            testAssert(tether && tether.nodes.length === 14, 'Rope tether has 14 Verlet nodes');
            const mockRock = {
                resolveCircleCollision: (x, y, r) => {
                    const ox = 1050, oy = 1000, oRadius = 30;
                    const d = Math.hypot(x - ox, y - oy);
                    if (d < oRadius + r) {
                        const overlap = (oRadius + r) - d;
                        const nx = (x - ox) / (d || 1);
                        const ny = (y - oy) / (d || 1);
                        return { nx, ny, overlap };
                    }
                    return null;
                }
            };
            // Rope updates and collides strictly with obstacles
            tether.update(0.016, 1000, 1000, 1100, 1000, [mockRock]);
            testAssert(tether.nodes[0].x === 1000 && tether.nodes[13].x === 1100, 'Rope tether pins endpoints to snout and harpoon base');

            // Harpoon's own collision with obstacles: stops at obstacle surface, enters DRIFTING without auto-retracting
            const testHarpoon = harpoonWhale.harpoon;
            testHarpoon.x = 1045;
            testHarpoon.y = 1000;
            testHarpoon.tipX = 1076;
            testHarpoon.tipY = 1000;
            testHarpoon.rootX = 1025;
            testHarpoon.rootY = 1000;
            testHarpoon.vx = 1187.5;
            testHarpoon.vy = 0;
            testHarpoon.state = 'FLYING';
            projectileManager.checkHarpoonCollisions(testHarpoon, [], 0, [mockRock]);
            testAssert(testHarpoon.state === 'ANCHORED', 'Harpoon colliding with obstacle transitions to ANCHORED');
            testAssert(testHarpoon.isLodgedInObstacle === true, 'Harpoon is lodged in obstacle');
            testAssert(testHarpoon.isAnchored === true, 'Harpoon is anchored to obstacle');
            testAssert(testHarpoon.vx === 0 && testHarpoon.vy === 0, 'Harpoon stops movement on obstacle collision');

            // Harpoon collision with fauna: fish & crabs
            const testFish = {
                x: 1040,
                y: 1000,
                spine: [{ x: 1040, y: 1000, radius: 8 }, { x: 1032, y: 1000, radius: 6 }],
                radius: 8,
                isDead: false
            };
            const testCrab = {
                x: 1042,
                y: 1000,
                radius: 18,
                isDead: false
            };
            envFish = [testFish];
            envCrabs = [testCrab];
            testHarpoon.state = 'FLYING';
            testHarpoon.x = 1020;
            testHarpoon.y = 1000;
            testHarpoon.tipX = 1050;
            testHarpoon.tipY = 1000;
            testHarpoon.rootX = 1000;
            testHarpoon.rootY = 1000;
            projectileManager.checkHarpoonCollisions(testHarpoon, [], 0, []);
            testAssert(testFish.isDead === true, 'Harpoon colliding with fish slices fish fauna');
            testAssert(testCrab.isDead === true, 'Harpoon colliding with crab slices crab fauna');
            testAssert(envFish.length === 0 && envCrabs.length === 0, 'Sliced fauna removed from environment');

            // Harpoon max range: floats in water unanchored until manually retracted
            harpoonWhale.vx = 0;
            harpoonWhale.vy = 0;
            testHarpoon.state = 'FLYING';
            testHarpoon.distanceTraveled = testHarpoon.maxRange + 10;
            testHarpoon.update(0.016, []);
            testAssert(testHarpoon.state === 'UNANCHORED' || testHarpoon.state === 'DRIFTING', 'Reaching max range transitions to unanchored state without auto-retracting');
            testAssert(testHarpoon.isUnanchored === true, 'Harpoon is in unanchored state');
            testAssert(testHarpoon.vx === 0 && testHarpoon.vy === 0, 'Harpoon stops accelerating when reaching end of rope');

            // 8E. Harpoon Deflection & Shooter Dazed
            const opponentWhale = new Narwhal(false, 1150, 1000, "Opponent", 'DEFAULT', false, 2);
            opponentWhale.angle = Math.PI; // Facing left toward the shooter
            harpoonWhale.harpoon.x = 1100;
            harpoonWhale.harpoon.y = 1000;
            harpoonWhale.harpoon.vx = 800;
            harpoonWhale.harpoon.vy = 0;
            harpoonWhale.harpoon.tipX = 1125;
            harpoonWhale.harpoon.tipY = 1000;
            harpoonWhale.harpoon.rootX = 1075;
            harpoonWhale.harpoon.rootY = 1000;
            harpoonWhale.clearDaze();

            // Deflection test: Harpoon clashing with enemy tusk
            harpoonWhale.harpoon.deflect(0, 1, 1120, 1000);
            testAssert(harpoonWhale.harpoon.state === 'DEFLECTED', 'Harpoon enters DEFLECTED state upon clash');
            testAssert(Math.abs(harpoonWhale.dazeValue - 40) < 0.001, 'Shooter whale is DAZED (50 * 0.80 = 40) when harpoon is deflected');

            // 8F. Non-Lethal Projectile Damage & 2-Second Panic Thrash
            const victimWhale = new Narwhal(false, 1200, 1000, "Victim", 'DEFAULT', false, 2);
            const originalSegs = victimWhale.nodes.length;
            harpoonWhale.harpoon.isDocked = false;
            harpoonWhale.harpoon.state = 'FLYING';
            harpoonWhale.harpoon.x = 1200;
            harpoonWhale.harpoon.y = 1000;
            harpoonWhale.harpoon.tipX = 1220;
            harpoonWhale.harpoon.tipY = 1000;
            harpoonWhale.harpoon.rootX = 1180;
            harpoonWhale.harpoon.rootY = 1000;

            // Non-lethal attachment at tail segment (e.g. node 8)
            harpoonWhale.harpoon.attach(victimWhale, 8, 0.5);
            testAssert(harpoonWhale.harpoon.state === 'ATTACHED', 'Harpoon attaches to speared whale');
            testAssert(victimWhale.nodes.length === originalSegs, 'Non-lethal projectile damage does NOT sever body segments');
            testAssert(victimWhale.harpoonThrashTimer === 2.0, 'Speared whale thrashes for exactly 2 seconds');

            // Verify thrashing spine animation
            victimWhale.update(0.1);
            testAssert(victimWhale.harpoonThrashTimer < 2.0 && victimWhale.harpoonThrashTimer > 1.8, 'Thrash timer counts down during speared panic');

            // 8G. Retraction & Re-Docking
            harpoonWhale.disorientTimer = 0;
            isInputDashing = true;
            harpoonWhale.update(0.016);
            isInputDashing = false;
            harpoonWhale.update(0.016); // release frame
            testAssert(harpoonWhale.harpoon.state === 'RETRACTING', 'LMB click while deployed triggers harpoon retraction');
            testAssert(harpoonWhale.harpoon.attachedWhale === null, 'Retraction dislodges harpoon from victim');

            // Simulate return to snout
            const dockSnout = harpoonWhale.harpoon.getSnoutPosition();
            harpoonWhale.harpoon.x = dockSnout.x + 5;
            harpoonWhale.harpoon.y = dockSnout.y;
            harpoonWhale.harpoon.update(0.016, []);
            testAssert(harpoonWhale.harpoon.isDocked === true, 'Harpoon docks back onto snout upon arrival');
            testAssert(harpoonWhale.getTuskLine().isDummy === false, 'Snout tusk hitbox is restored once re-docked');

            // 8H. Lethal Projectile Damage (Last 50% Strike)
            // Position shooter at x=800 so victim at x=1300 is at distance ~475px (within last 50% of 648px maxRange)
            harpoonWhale.x = 800;
            harpoonWhale.y = 1000;
            harpoonWhale.angle = 0;
            const lowIntegrityWhale = new Narwhal(false, 1300, 1000, "LowHPVictim", 'DEFAULT', false, 2);
            lowIntegrityWhale.invulnTimer = 0;
            lowIntegrityWhale.protectionTimer = 0;
            lowIntegrityWhale.nodes.length = 3;
            harpoonWhale.harpoon.isDocked = false;
            harpoonWhale.harpoon.state = 'FLYING';
            harpoonWhale.harpoon.x = 1280;
            harpoonWhale.harpoon.y = 1000;
            harpoonWhale.harpoon.tipX = 1300;
            harpoonWhale.harpoon.tipY = 1000;
            harpoonWhale.harpoon.rootX = 1260;
            harpoonWhale.harpoon.rootY = 1000;
            harpoonWhale.kills = 0;

            ragdollPieces = [];
            xpOrbs = [];
            projectileManager.projectiles = [harpoonWhale.harpoon];
            projectileManager.checkHarpoonCollisions(harpoonWhale.harpoon, [lowIntegrityWhale], 1, []);
            testAssert(lowIntegrityWhale.isDead === true, 'Lethal cut severity causes target to DIE from harpoon strike');
            testAssert(harpoonWhale.kills === 1, 'Shooter receives kill attribution from lethal harpoon strike');
            testAssert(harpoonWhale.harpoon.state === 'ATTACHED' || harpoonWhale.harpoon.state === 'DRIFTING', 'Harpoon on lethal kill anchors to corpse or stays deployed until manually retracted');

            // Verify corpse pieces of injured whale do NOT have a fluke on their severed end
            const lowIntegrityCorpsePieces = ragdollPieces.filter(p => p.ownerWhale === lowIntegrityWhale || p.color === lowIntegrityWhale.color);
            testAssert(lowIntegrityCorpsePieces.length > 0, 'Corpse pieces spawned for lethal harpoon strike');
            testAssert(lowIntegrityCorpsePieces.every(p => p.hasTail === false), 'Corpse of injured whale killed by harpoon has NO giant fluke on severed end');

            // Verify whales killed by harpoon drop XP (both immediate orbs and corpse burst XP payload)
            const totalCorpseXp = lowIntegrityCorpsePieces.reduce((acc, p) => acc + (p.xpOrbCount || 0), 0);
            testAssert(totalCorpseXp > 0, 'Whales killed by harpoon assign XP payload to corpse pieces');
            testAssert(xpOrbs.length > 0, 'Whales killed by harpoon release XP orbs into the water upon death');

            // Test Intact Whale Killed by Harpoon: intact tail retains natural fluke
            const intactWhale = new Narwhal(false, 1300, 1000, "IntactVictim", 'DEFAULT', false, 2);
            intactWhale.angle = 0;
            intactWhale.buildInitialSpine();
            intactWhale.invulnTimer = 0;
            intactWhale.protectionTimer = 0;
            harpoonWhale.harpoon.x = intactWhale.nodes[3].x - 10;
            harpoonWhale.harpoon.y = 1000;
            harpoonWhale.harpoon.tipX = intactWhale.nodes[3].x;
            harpoonWhale.harpoon.tipY = 1000;
            harpoonWhale.harpoon.rootX = intactWhale.nodes[3].x - 30;
            harpoonWhale.harpoon.rootY = 1000;
            harpoonWhale.harpoon.state = 'FLYING';
            harpoonWhale.harpoon._piercedWhales.length = 0;
            ragdollPieces = [];
            projectileManager.checkHarpoonCollisions(harpoonWhale.harpoon, [intactWhale], 1, []);
            testAssert(intactWhale.isDead === true, 'Intact whale killed by fatal harpoon strike');
            const intactCorpsePieces = ragdollPieces.filter(p => p.ownerWhale === intactWhale || p.color === intactWhale.color);
            const intactTailPiece = intactCorpsePieces.find(p => !p.hasHead);
            testAssert(intactTailPiece && intactTailPiece.hasTail === true, 'Intact whale tail corpse piece preserves natural fluke');
            testAssert(intactCorpsePieces.reduce((acc, p) => acc + (p.xpOrbCount || 0), 0) >= 10, 'Intact whale corpse carries full 10+ XP orb payload');

            // 8I. Historical Single-Flue Harpoon & Rope Tether Rendering (Pixi WebGL & Canvas 2D)
            testAssert(typeof projectileManager.renderPixi === 'function', 'projectileManager implements renderPixi for Pixi WebGL');
            testAssert(typeof harpoonWhale.harpoon.renderPixi === 'function', 'HarpoonProjectile implements renderPixi');
            testAssert(typeof harpoonWhale.harpoon.tether.renderPixi === 'function', 'RopeTether implements renderPixi');

            let pixiPolys = [];
            let pixiLines = [];
            let pixiFills = [];
            const mockPixiGraphics = {
                clear: () => {},
                visible: true,
                lineStyle: (w, col, alpha) => pixiLines.push({ w, col, alpha }),
                beginFill: (col, alpha) => pixiFills.push({ col, alpha }),
                endFill: () => {},
                drawPolygon: (pts) => pixiPolys.push(pts),
                drawCircle: () => {},
                moveTo: () => {},
                lineTo: () => {}
            };
            harpoonWhale.harpoon.renderPixi(mockPixiGraphics);
            testAssert(pixiPolys.length >= 3, 'Pixi WebGL renders banded shaft, iron shank, and single-flue barb head polygons');
            testAssert(pixiFills.some(f => f.col === 0x8c5028), 'Pixi WebGL renders banded wooden shaft (0x8c5028)');
            testAssert(pixiFills.some(f => f.col === 0xcbd5e1), 'Pixi WebGL renders single-flue toggle barb head (0xcbd5e1)');

            // 8J. Harpoons Now Just Hurt Whales Like Normal Tusks (Severing Body Segments)
            const fullWhale = new Narwhal(false, 2000, 2000, "FullWhale", 'DEFAULT', false, 1);
            fullWhale.invulnTimer = 0;
            fullWhale.protectionTimer = 0;
            const initialSegmentCount = fullWhale.nodes.length; // 11 segments
            testAssert(initialSegmentCount >= 11, 'Full whale has 11 segments');

            // Setup horizontal spine nodes along the X axis
            for (let i = 0; i < fullWhale.nodes.length; i++) {
                fullWhale.nodes[i].x = 2000 - i * 11;
                fullWhale.nodes[i].y = 2000;
                fullWhale.nodes[i].radius = 12;
            }

            // Cross segment 5 (between node 5 at x=1945 and node 6 at x=1934) -> cutIndex 6
            // Shooter placed at x=1550 so distance to harpoon (1939.5) is ~389px (within last 50% of 648px maxRange)
            harpoonWhale.x = 1550;
            harpoonWhale.y = 2000;
            harpoonWhale.angle = 0;
            const midCutIndex = 6;
            harpoonWhale.harpoon.x = 1939.5;
            harpoonWhale.harpoon.y = 2000;
            harpoonWhale.harpoon.rootX = 1939.5;
            harpoonWhale.harpoon.rootY = 1970;
            harpoonWhale.harpoon.tipX = 1939.5;
            harpoonWhale.harpoon.tipY = 2030;
            harpoonWhale.harpoon.isDocked = false;
            harpoonWhale.harpoon.state = 'FLYING';

            ragdollPieces = [];
            projectileManager.checkHarpoonCollisions(harpoonWhale.harpoon, [fullWhale], 1, []);
            testAssert(fullWhale.isDead === false, 'Non-lethal harpoon strike does not kill whale');
            testAssert(fullWhale.nodes.length < initialSegmentCount, 'Harpoons now hurt whales like normal tusks: body segments sever');
            testAssert(fullWhale.nodes.length === midCutIndex, 'Front segments remain intact on sliced whale');
            testAssert(ragdollPieces.length > 0 && ragdollPieces.some(p => !p.hasHead), 'Severed tail segments spawn as ragdoll');
            const severedTailPart = ragdollPieces.find(p => !p.hasHead);
            testAssert(severedTailPart && severedTailPart.hasTail === true, 'Severed tail segment from non-fatal harpoon cut retains natural fluke');
            testAssert(fullWhale.isHealing === 1, 'Victim enters healing state after being sliced');
            testAssert(harpoonWhale.harpoon.state === 'ATTACHED', 'Harpoon attaches to remaining body of severed whale');
            testAssert(harpoonWhale.harpoon.attachedSegIndex === midCutIndex - 1, 'Harpoon in last 70% anchors to the segment that was not severed (end of remaining whale)');

            // 8M. First 30% Rope Length Penetration (Straight Through with 30% Momentum Penalty)
            const closeWhale = new Narwhal(false, 1150, 2000, "CloseWhale", 'DEFAULT', false, 1);
            closeWhale.invulnTimer = 0;
            closeWhale.protectionTimer = 0;
            for (let i = 0; i < closeWhale.nodes.length; i++) {
                closeWhale.nodes[i].x = 1150 - i * 11;
                closeWhale.nodes[i].y = 2000;
                closeWhale.nodes[i].radius = 12;
            }
            harpoonWhale.x = 1000;
            harpoonWhale.y = 2000;
            harpoonWhale.angle = 0;
            // Harpoon at x=1089.5 cuts between node 5 and 6 (cutIndex 6, non-fatal cut) ~89px from shooter (well within first 30% of 648px = 194.4px)
            harpoonWhale.harpoon.isDocked = false;
            harpoonWhale.harpoon.state = 'FLYING';
            harpoonWhale.harpoon.x = 1089.5;
            harpoonWhale.harpoon.y = 2000;
            harpoonWhale.harpoon.tipX = 1089.5;
            harpoonWhale.harpoon.tipY = 2030;
            harpoonWhale.harpoon.rootX = 1089.5;
            harpoonWhale.harpoon.rootY = 1970;
            harpoonWhale.harpoon.vx = 1000;
            harpoonWhale.harpoon.vy = 0;
            harpoonWhale.harpoon._piercedWhales.length = 0;

            projectileManager.checkHarpoonCollisions(harpoonWhale.harpoon, [closeWhale], 1, []);
            testAssert(harpoonWhale.harpoon.state === 'FLYING', 'Harpoon goes straight through whale when hit within 30% of total rope length');
            testAssert(Math.abs(harpoonWhale.harpoon.vx - 700) < 0.01, 'Harpoon suffers 30% momentum penalty (vx reduced to 70%) on penetration');
            testAssert(closeWhale.harpoonThrashTimer === 2.0, 'Pierced whale initiates 2.0s thrash timer');
            testAssert(harpoonWhale.harpoon._piercedWhales.includes(closeWhale), 'Pierced whale recorded to prevent redundant per-frame hits');

            // Verify boundary: 35% distance (in last 70%) cuts whale and anchors to unsevered segment
            const boundaryWhale = new Narwhal(false, 2300, 2000, "BoundaryWhale", 'DEFAULT', false, 1);
            boundaryWhale.invulnTimer = 0;
            boundaryWhale.protectionTimer = 0;
            for (let i = 0; i < boundaryWhale.nodes.length; i++) {
                boundaryWhale.nodes[i].x = 2300 - i * 11;
                boundaryWhale.nodes[i].y = 2000;
                boundaryWhale.nodes[i].radius = 12;
            }
            harpoonWhale.x = 2000;
            harpoonWhale.y = 2000;
            harpoonWhale.angle = 0;
            // Distance ~227px (35% of 648px maxRange, within last 70%)
            harpoonWhale.harpoon.isDocked = false;
            harpoonWhale.harpoon.state = 'FLYING';
            harpoonWhale.harpoon.x = 2227;
            harpoonWhale.harpoon.y = 2000;
            harpoonWhale.harpoon.tipX = 2227;
            harpoonWhale.harpoon.tipY = 2030;
            harpoonWhale.harpoon.rootX = 2227;
            harpoonWhale.harpoon.rootY = 1970;
            harpoonWhale.harpoon.vx = 1000;
            harpoonWhale.harpoon.vy = 0;
            harpoonWhale.harpoon._piercedWhales.length = 0;
            ragdollPieces = [];
            projectileManager.checkHarpoonCollisions(harpoonWhale.harpoon, [boundaryWhale], 1, []);
            testAssert(harpoonWhale.harpoon.state === 'ATTACHED', 'Harpoon in last 70% anchors to victim rather than piercing through');
            testAssert(harpoonWhale.harpoon.attachedSegIndex === boundaryWhale.nodes.length - 1, 'Harpoon anchors to the end segment of the remaining whale');

            // 8N. Taut Rope Constraint: Pulling Harpoon Out of Obstacle & Whale When Moving Away
            // Case 1: Obstacle
            const embeddedHarpoonWhale = new Narwhal(true, 1000, 1000, "EmbeddedShooter", 'DEFAULT', false, 1);
            embeddedHarpoonWhale.makeHarpoonRobo();
            embeddedHarpoonWhale.harpoon.isDocked = false;
            embeddedHarpoonWhale.harpoon.state = 'ANCHORED';
            embeddedHarpoonWhale.harpoon.isLodgedInObstacle = true;
            embeddedHarpoonWhale.harpoon.isAnchored = true;
            embeddedHarpoonWhale.harpoon.lodgedObstacle = mockRock;
            embeddedHarpoonWhale.harpoon.lodgedX = 1050;
            embeddedHarpoonWhale.harpoon.lodgedY = 1000;
            embeddedHarpoonWhale.harpoon.lodgedAngle = 0;
            embeddedHarpoonWhale.harpoon.x = 1050;
            embeddedHarpoonWhale.harpoon.y = 1000;

            // Player moves away beyond maxRange (distance > 567px)
            embeddedHarpoonWhale.x = 200;
            embeddedHarpoonWhale.y = 1000;
            embeddedHarpoonWhale.harpoon.update(0.016, [mockRock]);
            testAssert(embeddedHarpoonWhale.harpoon.isLodgedInObstacle === true, 'Harpoon remains anchored in obstacle when player moves away beyond maxRange');
            testAssert(embeddedHarpoonWhale.harpoon.state === 'ANCHORED', 'Anchored harpoon remains in ANCHORED state');
            testAssert(embeddedHarpoonWhale.harpoon.isAnchored === true, 'Anchored harpoon retains isAnchored flag');
            const distFromSnoutObs = Math.hypot(embeddedHarpoonWhale.harpoon.x - embeddedHarpoonWhale.harpoon.getSnoutPosition().x, embeddedHarpoonWhale.harpoon.y - embeddedHarpoonWhale.harpoon.getSnoutPosition().y);
            testAssert(distFromSnoutObs <= embeddedHarpoonWhale.harpoon.maxRange + 0.1, 'Harpoon is dragged along its rope without rope extending beyond maxRange');

            // Case 2: Whale
            embeddedHarpoonWhale.harpoon.isDocked = false;
            embeddedHarpoonWhale.x = 1000;
            embeddedHarpoonWhale.y = 1000;
            const spearedWhale = new Narwhal(false, 1100, 1000, "SpearedWhale", 'DEFAULT', false, 2);
            embeddedHarpoonWhale.harpoon.x = 1100;
            embeddedHarpoonWhale.harpoon.y = 1000;
            embeddedHarpoonWhale.harpoon.attach(spearedWhale, 1, 0.5);
            testAssert(embeddedHarpoonWhale.harpoon.state === 'ATTACHED', 'Harpoon successfully attached to victim');

            // Player swims away beyond maxRange
            embeddedHarpoonWhale.x = 200;
            embeddedHarpoonWhale.y = 1000;
            embeddedHarpoonWhale.harpoon.update(0.016, []);
            testAssert((embeddedHarpoonWhale.harpoon.state === 'UNANCHORED' || embeddedHarpoonWhale.harpoon.state === 'DRIFTING') && embeddedHarpoonWhale.harpoon.attachedWhale === null, 'Harpoon is pulled out of whale into unanchored state when player moves away beyond maxRange');
            testAssert(embeddedHarpoonWhale.harpoon.isUnanchored === true, 'Harpoon pulled out of whale has isUnanchored flag');
            const distFromSnoutWhale = Math.hypot(embeddedHarpoonWhale.harpoon.x - embeddedHarpoonWhale.harpoon.getSnoutPosition().x, embeddedHarpoonWhale.harpoon.y - embeddedHarpoonWhale.harpoon.getSnoutPosition().y);
            testAssert(distFromSnoutWhale <= embeddedHarpoonWhale.harpoon.maxRange + 0.1, 'Harpoon is dragged along its rope after being pulled out of whale');

            // 8O. Map Boundary Containment: Harpoon Never Crosses Map Boundary
            embeddedHarpoonWhale.harpoon.isDocked = false;
            embeddedHarpoonWhale.harpoon.state = 'FLYING';
            embeddedHarpoonWhale.harpoon.x = ARENA_SIZE + 500; // Far outside right boundary
            embeddedHarpoonWhale.harpoon.y = 1000;
            embeddedHarpoonWhale.harpoon.vx = 1000;
            embeddedHarpoonWhale.harpoon.vy = 0;
            embeddedHarpoonWhale.harpoon.update(0.016, []);
            testAssert(embeddedHarpoonWhale.harpoon.x <= ARENA_SIZE - 25, 'Harpoon x position strictly contained within arena map boundary');
            testAssert(embeddedHarpoonWhale.harpoon.tipX <= ARENA_SIZE, 'Harpoon tipX strictly clamped within arena map boundary');
            testAssert(embeddedHarpoonWhale.harpoon.rootX <= ARENA_SIZE, 'Harpoon rootX strictly clamped within arena map boundary');
            testAssert(embeddedHarpoonWhale.harpoon.tether.nodes.every(n => n.x >= 0 && n.x <= ARENA_SIZE && n.y >= 0 && n.y <= ARENA_SIZE), 'Rope tether nodes strictly contained within arena boundary');

            // 8P. Player Respawn as Harpoon Whale Guarantee
            player = new Narwhal(true, 1000, 1000, "You", 'DEFAULT', false, 1);
            player.makeHarpoonRobo();
            testAssert(player.isHarpoonWhale === true, 'Player configured as harpoon whale');
            testAssert(playerModelType === 'HARPOON', 'playerModelType registered as HARPOON');
            entities = [player];
            player.die();
            testAssert(player.isDead === true, 'Player died');
            respawnPlayerInPlace();
            testAssert(player.isDead === false, 'Player respawned');
            testAssert(player.isHarpoonWhale === true, 'Player respawns as harpoon whale if playing as one');
            testAssert(player.harpoon !== null && player.harpoon.isDocked === true, 'Respawned player has docked harpoon ready on snout');

            // 8Q. Multi-Shot Launch Speed Invariance (Zero Degradation Across Consecutive Shots)
            const multiShotWhale = new Narwhal(true, 1000, 1000, "MultiShotShooter", 'DEFAULT', false, 1);
            multiShotWhale.angle = 0;
            multiShotWhale.makeHarpoonRobo();
            testAssert(multiShotWhale.harpoon.speed === 1246.875, 'Initial harpoon speed is 1246.875');

            // Shot 1: Fired, penetrates whale with 30% momentum reduction
            multiShotWhale.harpoon.fire();
            testAssert(multiShotWhale.harpoon.speed === 1246.875, 'Shot 1 launches at full 1246.875 speed');
            multiShotWhale.harpoon.vx *= 0.70;
            multiShotWhale.harpoon.vy *= 0.70;
            multiShotWhale.harpoon.speed = Math.hypot(multiShotWhale.harpoon.vx, multiShotWhale.harpoon.vy);
            testAssert(multiShotWhale.harpoon.speed < 1246.875, 'Shot 1 in-flight speed reduced by penetration');

            // Retract and dock
            multiShotWhale.harpoon.retract();
            multiShotWhale.harpoon.dock();
            testAssert(multiShotWhale.harpoon.speed === 1246.875, 'Docking restores speed to 1246.875');

            // Shot 2: Launch speed must be full 1246.875, not reduced
            multiShotWhale.angle = 0;
            multiShotWhale.harpoon.fire();
            testAssert(multiShotWhale.harpoon.speed === 1246.875, 'Shot 2 launches at full 1246.875 speed without slowdown');
            testAssert(Math.abs(Math.hypot(multiShotWhale.harpoon.vx, multiShotWhale.harpoon.vy) - 1246.875) < 0.01, 'Shot 2 total velocity is 1246.875');
            testAssert(Math.abs(multiShotWhale.harpoon.vx - 1246.875) < 0.01, 'Shot 2 vx is 1246.875');
            multiShotWhale.harpoon.vx *= 0.70;
            multiShotWhale.harpoon.speed = Math.hypot(multiShotWhale.harpoon.vx, multiShotWhale.harpoon.vy);
            multiShotWhale.harpoon.retract();
            multiShotWhale.harpoon.dock();

            // Shot 3: Reaches end of rope without hitting anything -> stops accelerating & unanchored
            multiShotWhale.harpoon.fire();
            testAssert(multiShotWhale.harpoon.speed === 1246.875, 'Shot 3 launches at full 1246.875 speed');
            multiShotWhale.harpoon.x = 1000 + multiShotWhale.harpoon.maxRange + 10;
            multiShotWhale.harpoon.update(0.016, []);
            testAssert(multiShotWhale.harpoon.state === 'UNANCHORED', 'Shot 3 reaching end of rope enters UNANCHORED state');
            testAssert(multiShotWhale.harpoon.vx === 0 && multiShotWhale.harpoon.vy === 0, 'Shot 3 stops accelerating at end of rope');
            multiShotWhale.harpoon.retract();
            multiShotWhale.harpoon.dock();

            // Shot 4: Verifying 4th shot still has zero slowdown
            multiShotWhale.harpoon.fire();
            testAssert(multiShotWhale.harpoon.speed === 1246.875, 'Shot 4 launches at full 1246.875 speed (fixes "very slowly after a few shots" bug!)');
            multiShotWhale.harpoon.retract();
            multiShotWhale.harpoon.dock();

            // 8R. Firing Recoil Impulse & Physical Kickback Verification
            const recoilWhale = new Narwhal(true, 2000, 2000, "RecoilShooter", 'DEFAULT', false, 1);
            recoilWhale.makeHarpoonRobo();
            recoilWhale.angle = 0; // Facing East
            recoilWhale.vx = 0;
            recoilWhale.vy = 0;
            const preFireX = recoilWhale.x;
            const preFireY = recoilWhale.y;

            recoilWhale.harpoon.fire();
            testAssert(recoilWhale.vx === -240.0, 'Firing harpoon exerts noticeable backwards velocity impulse (-240px/s)');
            testAssert(recoilWhale.vy === 0, 'Recoil impulse aligns strictly opposite to firing angle');
            testAssert(Math.abs(recoilWhale.x - (preFireX - 9.0)) < 0.001, 'Firing exerts immediate backwards physical pushback (9px)');

            // Firing South (angle = PI/2)
            recoilWhale.harpoon.retract();
            recoilWhale.harpoon.dock();
            recoilWhale.angle = Math.PI / 2;
            recoilWhale.vx = 0;
            recoilWhale.vy = 0;
            const preFireY2 = recoilWhale.y;
            recoilWhale.harpoon.fire();
            testAssert(recoilWhale.vy === -240.0, 'Firing South exerts backwards North recoil impulse (-240px/s)');
            testAssert(Math.abs(recoilWhale.y - (preFireY2 - 9.0)) < 0.001, 'Firing South pushes whale North by 9px');

            // 8K. Preserved Projectile Damage Functionality & Dynamic Slowdown
            const projWhale = new Narwhal(false, 3000, 3000, "ProjWhale", 'DEFAULT', false, 1);
            projWhale.invulnTimer = 0;
            projWhale.protectionTimer = 0;
            for (let i = 0; i < projWhale.nodes.length; i++) {
                projWhale.nodes[i].x = 3000 - i * 11;
                projWhale.nodes[i].y = 3000;
                projWhale.nodes[i].radius = 12;
            }
            const projInitCount = projWhale.nodes.length;
            projectileManager.applyProjectileDamage(projWhale, harpoonWhale.harpoon, 6, 5, 0.5, false);
            testAssert(projWhale.damageSource === 'projectile', 'Preserved projectile damage registers damageSource as projectile');
            testAssert(projWhale.nodes.length === projInitCount, 'Preserved projectile damage leaves segments intact without severing');
            testAssert(projWhale.damagedCutIndex === 6, 'Preserved projectile damage records damagedCutIndex');
            testAssert(projWhale.isHealing === 1, 'Victim enters healing state in projectile damage');

            // Verify speed penalty: 50% damaged whale has same dynamic healing penalty as 50% severed whale
            const damagedSlowdown = projWhale.getDynamicHealingMultiplier();
            const mockSeveredWhale = new Narwhal(false, 4000, 4000, "SeveredWhale", 'DEFAULT', false, 1);
            mockSeveredWhale.nodes.length = 6;
            const severedSlowdown = mockSeveredWhale.getDynamicHealingMultiplier();
            testAssert(damagedSlowdown < 1.0, 'Projectile-damaged whale experiences movement speed penalty');
            testAssert(Math.abs(damagedSlowdown - severedSlowdown) < 0.0001, '50% projectile-damaged whale is as slow as a 50% severed whale');

            // 8L. Severing Damaged Segments Incurs No Penalty to Injured Whale
            // Segment 7 is between node 7 (x=2923) and node 8 (x=2912) -> cutIndex 8 (>= damagedCutIndex 6)
            const tuskAttacker = new Narwhal(false, 2917.5, 2965, "TuskAttacker", 'DEFAULT', false, 2);
            tuskAttacker.team = 2;
            tuskAttacker.invulnTimer = 0;
            tuskAttacker.protectionTimer = 0;
            tuskAttacker.isDashing = true;
            tuskAttacker.angle = Math.PI / 2; // pointing downwards
            tuskAttacker.tuskLength = 60;
            tuskAttacker.baseWidth = 24;

            projWhale.protectionTimer = 0;
            projWhale.invulnTimer = 0;
            entities = [tuskAttacker, projWhale];
            ragdollPieces = [];
            resolveCollisions();

            testAssert(projWhale.isDead === false, 'Cutting already-damaged segments with a tusk causes NO death');
            testAssert(projWhale.nodes.length < projInitCount, 'Damaged segments are severed into ragdolls when sliced by tusk');
            testAssert(projWhale.nodes.length >= 6, 'Intact body segments remain intact');

            // 8L. Smooth & Less Violent Harpoon Thrashing
            fullWhale.vx = 0;
            fullWhale.vy = 0;
            fullWhale.harpoonThrashTimer = 2.0;
            fullWhale.harpoonThrashElapsed = 0;
            fullWhale.update(0.016);
            const node1X = fullWhale.nodes[fullWhale.nodes.length - 1].x;
            fullWhale.update(0.016);
            const node2X = fullWhale.nodes[fullWhale.nodes.length - 1].x;
            const deltaX = Math.abs(node2X - node1X);
            testAssert(deltaX < 3.5, 'Harpoon thrash animation is smooth and less violent (displacement < 3.5px per frame)');

            // 8M. Corpse Hooking, Penetration & Intact Whale Tearless Kill Verification
            const corpseWhaleShooter = new Narwhal(true, 1000, 1000, "CorpseShooter", 'DEFAULT', false, 1);
            corpseWhaleShooter.makeHarpoonRobo();
            corpseWhaleShooter.harpoon.isDocked = false;
            corpseWhaleShooter.harpoon.state = 'FLYING';
            corpseWhaleShooter.harpoon.vx = 1000;
            corpseWhaleShooter.harpoon.vy = 0;
            corpseWhaleShooter.harpoon.speed = 1000;

            // Create a corpse ragdoll piece
            const mockCorpse = new SeveredPart(
                [
                    { x: 1400, y: 1000, radius: 24, angle: 0 },
                    { x: 1375, y: 1000, radius: 22, angle: 0 },
                    { x: 1350, y: 1000, radius: 20, angle: 0 }
                ],
                true, false, '#3b82f6', 1, false, false, 0
            );
            mockCorpse.isDead = true;
            ragdollPieces = [mockCorpse];

            // Harpoon passing through corpse ragdoll does NOT hit or anchor
            corpseWhaleShooter.harpoon.x = 1390;
            corpseWhaleShooter.harpoon.y = 1000;
            corpseWhaleShooter.harpoon.tipX = 1421;
            corpseWhaleShooter.harpoon.tipY = 1000;
            corpseWhaleShooter.harpoon.rootX = 1370;
            corpseWhaleShooter.harpoon.rootY = 1000;
            corpseWhaleShooter.harpoon.vx = 1000;
            corpseWhaleShooter.harpoon.vy = 0;
            corpseWhaleShooter.harpoon.speed = 1000;
            corpseWhaleShooter.harpoon.attachedWhale = null;
            projectileManager.projectiles = [corpseWhaleShooter.harpoon];
            projectileManager.checkHarpoonCollisions(corpseWhaleShooter.harpoon, [], 0, []);

            testAssert(corpseWhaleShooter.harpoon.state === 'FLYING', 'Harpoon ignores floating corpse ragdoll and remains in FLYING state');
            testAssert(corpseWhaleShooter.harpoon.attachedWhale === null, 'Harpoon does NOT anchor to corpse ragdoll');

            // Harpoon passing through corpse at close range ignores it with zero momentum penalty
            const mockCorpseClose = new SeveredPart(
                [
                    { x: 1100, y: 1000, radius: 24, angle: 0 },
                    { x: 1075, y: 1000, radius: 22, angle: 0 }
                ],
                true, false, '#3b82f6', 1, false, false, 0
            );
            ragdollPieces = [mockCorpseClose];
            corpseWhaleShooter.harpoon.isDocked = false;
            corpseWhaleShooter.harpoon.state = 'FLYING';
            corpseWhaleShooter.harpoon.x = 1090;
            corpseWhaleShooter.harpoon.y = 1000;
            corpseWhaleShooter.harpoon.tipX = 1111;
            corpseWhaleShooter.harpoon.tipY = 1000;
            corpseWhaleShooter.harpoon.rootX = 1070;
            corpseWhaleShooter.harpoon.rootY = 1000;
            corpseWhaleShooter.harpoon.vx = 1000;
            corpseWhaleShooter.harpoon.vy = 0;
            corpseWhaleShooter.harpoon.speed = 1000;
            corpseWhaleShooter.harpoon._piercedWhales.length = 0;
            corpseWhaleShooter.harpoon.attachedWhale = null;
            projectileManager.checkHarpoonCollisions(corpseWhaleShooter.harpoon, [], 0, []);

            testAssert(corpseWhaleShooter.harpoon.state === 'FLYING', 'Harpoon does not collide with corpses or severed segments in water');
            testAssert(corpseWhaleShooter.harpoon.vx === 1000, 'Harpoon maintains full 1000 velocity through floating corpses without slowdown');

            // Intact healthy whale killed in one cut has wasInjured === false and renders NO crying face / tears
            const intactHealthyWhale = new Narwhal(false, 3000, 3000, "IntactWhale", 'DEFAULT', false, 2);
            intactHealthyWhale.invulnTimer = 0;
            intactHealthyWhale.protectionTimer = 0;
            testAssert(intactHealthyWhale.isInjured() === false, 'Intact whale is initially healthy');
            ragdollPieces = [];
            const killerHarpoonWhale = new Narwhal(true, 2500, 3000, "KillerWhale", 'DEFAULT', false, 1);
            killerHarpoonWhale.makeHarpoonRobo();
            killerHarpoonWhale.harpoon.isDocked = false;
            killerHarpoonWhale.harpoon.state = 'FLYING';
            killerHarpoonWhale.harpoon.x = 2990;
            killerHarpoonWhale.harpoon.y = 3000;
            killerHarpoonWhale.harpoon.tipX = 3015;
            killerHarpoonWhale.harpoon.tipY = 3000;
            killerHarpoonWhale.harpoon.rootX = 2975;
            killerHarpoonWhale.harpoon.rootY = 3000;
            projectileManager.checkHarpoonCollisions(killerHarpoonWhale.harpoon, [intactHealthyWhale], 1, []);

            testAssert(intactHealthyWhale.isDead === true, 'Healthy whale is killed by harpoon cut');
            const freshIntactCorpsePieces = ragdollPieces.filter(p => p.ownerWhale === intactHealthyWhale || p.color === intactHealthyWhale.color);
            testAssert(freshIntactCorpsePieces.length > 0, 'Corpse pieces spawned for intact whale lethal harpoon strike');
            testAssert(freshIntactCorpsePieces.every(p => p.wasInjured === false), 'Corpse pieces of healthy whale killed by harpoon have wasInjured strictly false');

            // Head corpse piece of intact whale retains wasInjured = false (no crying tear stream in WebGL renderer)
            const headPiece = freshIntactCorpsePieces.find(p => p.hasHead);
            testAssert(headPiece !== undefined, 'Head corpse piece exists for intact whale');
            testAssert(Boolean(headPiece && !headPiece.wasInjured && (!headPiece.visualVariant || !headPiece.visualVariant.wasInjured)) === true, 'Intact healthy whale killed by harpoon does NOT mark crying face / tear stream');

            // [Test 9: Low Cut Fluke Guarantee on Severed Segment (Tusks & Harpoons)]
            // Slicing an intact whale very low on the body (e.g. cutIndex = totalNodes - 1 or totalNodes)
            // must always spawn a severed tail ragdoll that has hasTail = true for WebGL fluke rendering
            const lowCutWhale = new Narwhal(false, 3000, 3000, "LowCutVictim", 'DEFAULT', false, 1);
            lowCutWhale.invulnTimer = 0;
            lowCutWhale.protectionTimer = 0;
            const lowCutTotal = lowCutWhale.nodes.length; // 11
            for (let i = 0; i < lowCutTotal; i++) {
                lowCutWhale.nodes[i].x = 3000 - i * 11;
                lowCutWhale.nodes[i].y = 3000;
                lowCutWhale.nodes[i].radius = 12;
            }

            // Harpoon low cut at the second to last segment (node 9 -> cutIndex 10)
            harpoonWhale.x = 2600;
            harpoonWhale.y = 3000;
            harpoonWhale.angle = 0;
            harpoonWhale.harpoon.x = 2901;
            harpoonWhale.harpoon.y = 3000;
            harpoonWhale.harpoon.rootX = 2901;
            harpoonWhale.harpoon.rootY = 2970;
            harpoonWhale.harpoon.tipX = 2901;
            harpoonWhale.harpoon.tipY = 3030;
            harpoonWhale.harpoon.isDocked = false;
            harpoonWhale.harpoon.state = 'FLYING';
            harpoonWhale.harpoon._piercedWhales = [];

            ragdollPieces = [];
            projectileManager.checkHarpoonCollisions(harpoonWhale.harpoon, [lowCutWhale], 1, []);
            testAssert(lowCutWhale.isDead === false, 'Low harpoon cut does not kill whale');
            const lowTailPiece = ragdollPieces.find(p => !p.hasHead);
            testAssert(lowTailPiece !== undefined, 'Severed tail piece created from low harpoon cut');
            testAssert(lowTailPiece && lowTailPiece.hasTail === true, 'Low cut tail piece retains hasTail = true');
            testAssert(lowTailPiece && lowTailPiece.nodes.length >= 2, 'Low cut tail piece has >= 2 nodes for WebGL fluke tessellation');

            // Tusk cut at the very last segment (1-node tail severance)
            const tuskVictim = new Narwhal(false, 4000, 4000, "TuskVictim", 'DEFAULT', false, 1);
            tuskVictim.buildInitialSpine();
            const tuskCutIdx = tuskVictim.nodes.length - 1; // 10
            const tuskSplitIdx = Math.max(2, Math.min(tuskVictim.nodes.length - 1, tuskCutIdx));
            const tuskBackNodes = tuskVictim.nodes.slice(tuskSplitIdx);
            const hadTailBeforeTuskCut = (tuskVictim.isHealing === 0 && !tuskVictim.hasPermanentStump);
            testAssert(hadTailBeforeTuskCut === true, 'Intact victim whale had tail before tusk cut');

            const singleTailRagdoll = new SeveredPart(
                tuskBackNodes,
                tuskVictim.color,
                { x: 10, y: 0 },
                0.5,
                false,
                hadTailBeforeTuskCut
            );
            testAssert(singleTailRagdoll.hasTail === true, 'Single node severed tail ragdoll retains hasTail = true');
            testAssert(singleTailRagdoll.nodes.length === 2, 'Single node severed tail ragdoll synthesizes front connection node');

            // [Test 10: Harpoon to Tusk Impact Deflection & Crash Prevention]
            // Harpoon colliding with an opponent's tusk triggers deflection without crashing
            const clashShooter = new Narwhal(true, 5000, 5000, "ClashShooter", 'DEFAULT', false, 1);
            clashShooter.buildInitialSpine();
            clashShooter.makeHarpoonRobo();
            clashShooter.harpoon.isDocked = false;
            clashShooter.harpoon.state = 'FLYING';
            clashShooter.harpoon.x = 5100;
            clashShooter.harpoon.y = 5000;
            clashShooter.harpoon.rootX = 5050;
            clashShooter.harpoon.rootY = 5000;
            clashShooter.harpoon.tipX = 5150;
            clashShooter.harpoon.tipY = 5000;
            clashShooter.harpoon.vx = 1000;
            clashShooter.harpoon.vy = 0;
            clashShooter.harpoon._piercedWhales = [];

            const enemyDefender = new Narwhal(false, 5100, 5050, "EnemyDefender", 'DEFAULT', false, 2);
            enemyDefender.buildInitialSpine();
            enemyDefender.angle = -Math.PI / 2; // Facing up (tusk extends across y=5000)
            enemyDefender.x = 5100;
            enemyDefender.y = 5050;
            enemyDefender.nodes[0].x = 5100;
            enemyDefender.nodes[0].y = 5050;

            let clashErrorOccurred = false;
            try {
                projectileManager.checkHarpoonCollisions(clashShooter.harpoon, [enemyDefender], 1, []);
            } catch (err) {
                clashErrorOccurred = true;
            }

            testAssert(clashErrorOccurred === false, 'Harpoon to tusk impact does NOT throw reference error or crash game');
            testAssert(clashShooter.harpoon.state === 'DEFLECTED', 'Harpoon enters DEFLECTED state upon clashing with enemy tusk');
            testAssert(clashShooter.harpoon.isUnanchored === true, 'Harpoon is left unanchored upon clashing with enemy tusk');
            testAssert(clashShooter.harpoon.hasStruckTusk === true, 'Harpoon marks hasStruckTusk upon clashing with enemy tusk');
            testAssert(clashShooter.harpoon.isDropping === true, 'Harpoon striking enemy tusk initiates dropping illusion (isDropping = true)');
            testAssert(clashShooter.dazeValue > 0, 'Shooter is dazed by tusk deflection');
            testAssert(enemyDefender.blinkElapsed >= 0, 'Enemy whale safely executes triggerReflexBlink without crashing');

            // Harpoon tusk deflection dropping illusion verification
            const initialDeflectElev = clashShooter.harpoon.elevation;
            clashShooter.harpoon.update(0.35, []);
            testAssert(clashShooter.harpoon.elevation < initialDeflectElev, 'Harpoon descends smoothly towards seabed after striking tusk');
            testAssert(clashShooter.harpoon.isDropping === true, 'Dropping illusion continues while unanchored');
            siltParticles.length = 0;
            clashShooter.harpoon.update(0.40, []);
            testAssert(clashShooter.harpoon.elevation === 0.0, 'Harpoon elevation reaches 0.0 on seabed floor');
            testAssert(clashShooter.harpoon.hasHitFloor === true, 'Harpoon records floor contact flag');
            testAssert(siltParticles.length > 0, 'Harpoon landing on seabed emits seabed silt burst FX');

            // [Test 11: Rope Sag & Slack (Catenary / XPBD), Obstacle Wrapping & Tug-of-War Snapback]
            // 11A. Catenary Sag & Dynamic Slack under Short Distances
            const testTether = new RopeTether(14);
            testTether.reset(0, 0, 100, 0);
            testTether.deployedLength = 400; // Deployed length = 400 with endpoints at 100px
            testAssert(testTether.deployedLength === 400, 'Tether records initial deployed length');
            testAssert(testTether.relaxationIterations === 6, 'XPBD constraint relaxation uses 6 iterations');

            // Bring endpoints close together to generate slack
            testTether.update(0.016, 0, 0, 100, 0, []);
            testAssert(testTether.slackAmount > 200, 'Slack amount is dynamically computed when deployed at short distance');
            // Interior node (node 7) must have significant lateral catenary deflection
            const midNode = testTether.nodes[7];
            testAssert(midNode.y !== 0, 'Interior nodes exhibit dynamic catenary sag deflection under slack');
            testAssert(midNode.x >= 0 && midNode.x <= 100, 'Midpoint node x stays between endpoints');

            // 11B. Obstacle Wrapping & Chord Midpoint Collision
            // Place a circular rock obstacle directly along the rope path
            const testRock = { x: 50, y: midNode.y, radius: 30 };
            // Run update with obstacle present
            testTether.update(0.016, 0, 0, 100, 0, [testRock]);
            const distFromRock = Math.hypot(midNode.x - testRock.x, midNode.y - testRock.y);
            testAssert(distFromRock >= testRock.radius - 1.0, 'Rope nodes avoid penetrating obstacle via chord midpoint pushout');

            // 11C. Tug-of-War Dynamic Tension & Recoil
            const towShooter = new Narwhal(true, 1000, 1000, "TowShooter", 'DEFAULT', false, 1);
            towShooter.buildInitialSpine();
            towShooter.makeHarpoonRobo();
            towShooter.vx = 0;
            towShooter.vy = 0;

            const towTarget = new Narwhal(false, 1500, 1000, "TowTarget", 'DEFAULT', false, 2);
            towTarget.buildInitialSpine();
            towTarget.vx = 0;
            towTarget.vy = 0;

            towShooter.harpoon.isDocked = false;
            towShooter.harpoon.x = towTarget.nodes[2].x;
            towShooter.harpoon.y = towTarget.nodes[2].y;
            towShooter.harpoon.attach(towTarget, 2, 0.5);
            testAssert(towShooter.harpoon.state === 'ATTACHED', 'Harpoon successfully attached for tug-of-war');
            testAssert(towTarget.harpoonThrashTimer > 0, 'Speared target initiates panic thrash timer');

            // Update with attached target at 500px distance (> tensionThreshold)
            towShooter.harpoon.tether.deployedLength = 500;
            towShooter.harpoon.update(0.016, []);

            testAssert(towTarget.vx < 0, 'Dynamic tug-of-war tension pulls speared target towards shooter');
            testAssert(towShooter.vx > 0, 'Dynamic tug-of-war tension applies counter-recoil pulling shooter towards target');

            // 11D. Elastic Snapback on Severance under High Tension
            towShooter.harpoon.detach(); // Detach while stretched to 500px (> 0.40 * maxRange)
            testAssert(towShooter.harpoon.tether.snapbackTimer > 0, 'Detaching under high tension triggers elastic snapback');
            testAssert(towShooter.harpoon.tether.snapbackIntensity > 0, 'Snapback intensity is computed based on stretched tension');

            // Snapback wave propagates across tether nodes
            const prevSnapTimer = towShooter.harpoon.tether.snapbackTimer;
            towShooter.harpoon.tether.update(0.016, 1000, 1000, 1200, 1000, []);
            testAssert(towShooter.harpoon.tether.snapbackTimer < prevSnapTimer, 'Snapback timer decays smoothly via damped harmonic wave');

            // 11E. Anchored Whale Winch Reeling Mechanism
            const reelShooter = new Narwhal(true, 1000, 1000, "ReelShooter", 'DEFAULT', false, 1);
            reelShooter.buildInitialSpine();
            reelShooter.makeHarpoonRobo();

            const reelTarget = new Narwhal(false, 1300, 1000, "ReelTarget", 'DEFAULT', false, 2);
            reelTarget.buildInitialSpine();

            reelShooter.harpoon.isDocked = false;
            reelShooter.harpoon.x = reelTarget.nodes[0].x;
            reelShooter.harpoon.y = reelTarget.nodes[0].y;
            reelShooter.harpoon.attach(reelTarget, 0, 0.5);

            testAssert(reelShooter.harpoon.state === 'ATTACHED', 'Target whale is anchored by harpoon');
            testAssert(reelShooter.harpoon.isAnchored === true, 'Harpoon is marked as anchored when hooked to whale');
            testAssert(reelShooter.harpoon.isReeling === true, 'Harpoon activates winch reeling upon attaching to whale');

            // Initial distance before reeling
            const initDist = Math.hypot(reelShooter.harpoon.getSnoutPosition().x - reelTarget.x, reelShooter.harpoon.getSnoutPosition().y - reelTarget.y);

            // Update for 0.5s: victim whale must be reeled closer to the shaft
            reelShooter.harpoon.update(0.50, []);
            const distAfter05s = Math.hypot(reelShooter.harpoon.getSnoutPosition().x - reelTarget.x, reelShooter.harpoon.getSnoutPosition().y - reelTarget.y);
            testAssert(distAfter05s < initDist - 40, 'Target whale is slowly reeled closer into the shaft of the harpoon whale (init: ' + initDist.toFixed(1) + 'px, now: ' + distAfter05s.toFixed(1) + 'px)');
            testAssert(reelShooter.harpoon.tether.deployedLength < initDist, 'Tether deployed length decreases as victim is reeled in');

            // Continue reeling until victim reaches the shaft
            for (let step = 0; step < 20; step++) {
                reelShooter.harpoon.update(0.15, []);
            }
            const finalShaftDist = Math.hypot(reelShooter.harpoon.getSnoutPosition().x - reelShooter.harpoon.x, reelShooter.harpoon.getSnoutPosition().y - reelShooter.harpoon.y);
            testAssert(finalShaftDist <= 38.0, 'Target whale is reeled all the way into the shaft of the harpoon whale (shaft dist: ' + finalShaftDist.toFixed(1) + 'px)');
            testAssert(reelShooter.harpoon.isAtShaft === true, 'Harpoon marks isAtShaft = true when victim reaches shaft');
        })()`, sandbox);
}

module.exports = registerTests;
if (require.main === module) runUnitFixesModules([registerTests], 'tests/unit/harpoon_core.test.js');
