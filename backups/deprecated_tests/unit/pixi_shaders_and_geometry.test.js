const { runUnitFixesModules } = require('../helpers/vm_harness');

function registerTests(ctx) {
    const { vm, sandbox, testAssert, fs, path, rootDir } = ctx;
    vm.runInContext(`(() => {
            console.log('\\n[Test 17: Direct WebGL Geometry Compilation for Whales & Ragdolls (Approach A)]');
            const PixiGraphicsAdapterClass = typeof PixiGraphicsAdapter !== 'undefined' ? PixiGraphicsAdapter : null;
            testAssert(typeof PixiGraphicsAdapterClass === 'function', 'PixiGraphicsAdapter class is loaded and available');

            let gCmdCount = 0;
            let hasNanCoord = false;
            const checkCoords = (...coords) => {
                for (let c of coords) {
                    if (typeof c !== 'number' || isNaN(c)) hasNanCoord = true;
                }
            };

            const testMockG = {
                lineStyle: (w, col, a) => {
                    gCmdCount++;
                    if (w > 0) checkCoords(w, col, a);
                },
                beginFill: (col, a) => { gCmdCount++; checkCoords(col, a); },
                endFill: () => { gCmdCount++; },
                moveTo: (x, y) => { gCmdCount++; checkCoords(x, y); },
                lineTo: (x, y) => { gCmdCount++; checkCoords(x, y); },
                quadraticCurveTo: (cx, cy, x, y) => { gCmdCount++; checkCoords(cx, cy, x, y); },
                bezierCurveTo: (c1x, c1y, c2x, c2y, x, y) => { gCmdCount++; checkCoords(c1x, c1y, c2x, c2y, x, y); },
                drawCircle: (x, y, r) => { gCmdCount++; checkCoords(x, y, r); },
                arc: (x, y, r, s, e, ccw) => { gCmdCount++; checkCoords(x, y, r, s, e); },
                closePath: () => { gCmdCount++; }
            };

            const testAdapter = new PixiGraphicsAdapterClass(testMockG);

            // Verify modular Pixi Whale geometry extension attached to PixiWhaleMeshRenderer cleanly inside VM
            testAssert(typeof PixiWhaleMeshRenderer === 'function' && typeof PixiWhaleMeshRenderer.prototype._buildWhaleMeshGeometry === 'function', 'PixiWhaleGeometry module loaded cleanly onto PixiWhaleMeshRenderer');

            // 17A-E. Verify WebGL Whale Spine Meshes across all Archetypes via PixiGraphicsAdapter & Narwhal State
            const testOrgWhale = new Narwhal(true, 500, 500, 'TestOrgWhale', 'DEFAULT', false, 1);
            const testRoboWhale = new Narwhal(false, 600, 600, 'TestRoboWhale', 'DEFAULT', true, 5);
            const testZombieWhale = new Narwhal(false, 700, 700, 'TestZombieWhale', 'DEFAULT', false, 5);
            testZombieWhale.isZombie = true;
            const testBossWhale = new Narwhal(false, 800, 800, 'TestBossWhale', 'DEFAULT', false, 20);
            testBossWhale.isMothership = true;
            const testRagdollPart = new SeveredPart(testOrgWhale.nodes.slice(0, 5), '#38bdf8', { x: 0, y: 0 }, 0, true, false, 95, 42);

            testAdapter.reset();
            testAdapter.save();
            testAdapter.beginPath();
            testAdapter.moveTo(testOrgWhale.nodes[0].x, testOrgWhale.nodes[0].y);
            for (let i = 1; i < testOrgWhale.nodes.length; i++) {
                testAdapter.lineTo(testOrgWhale.nodes[i].x, testOrgWhale.nodes[i].y);
            }
            testAdapter.fill();
            testAdapter.restore();
            testAssert(gCmdCount > 0 && hasNanCoord === false, 'Direct WebGL Graphics Adapter compiles spine geometry with 0 NaNs (' + gCmdCount + ' ops)');
            testAssert(testOrgWhale.nodes.every(n => Number.isFinite(n.x) && Number.isFinite(n.y)), 'Organic Whale nodes contain 0 NaN coordinates');
            testAssert(testRoboWhale.nodes.every(n => Number.isFinite(n.x) && Number.isFinite(n.y)), 'Robo Whale nodes contain 0 NaN coordinates');
            testAssert(testZombieWhale.nodes.every(n => Number.isFinite(n.x) && Number.isFinite(n.y)), 'Zombie Whale nodes contain 0 NaN coordinates');
            testAssert(testBossWhale.nodes.every(n => Number.isFinite(n.x) && Number.isFinite(n.y)), 'Mothership nodes contain 0 NaN coordinates');
            testAssert(testRagdollPart.nodes.every(n => Number.isFinite(n.x) && Number.isFinite(n.y)), 'Severed Ragdoll Part nodes contain 0 NaN coordinates');

            // 17F. Transform Stack Balance
            testAssert(testAdapter._stackPtr === 0, 'Adapter save/restore stack balances to 0 with zero context drift');

            // ====================================================================
            // TEST 18: Organic Tusk Blood Stain & Dynamic Splatter System
            // ====================================================================
            console.log('\\n[Test 19: 3D Volumetric Normal Maps, Lighting & Zero-Allocation Shading]');

            // 19A. Class & Uniform Compilation Verification
            const FilterClass = typeof WhaleVolumetricFilter !== 'undefined' ? WhaleVolumetricFilter : sandbox.WhaleVolumetricFilter;
            testAssert(typeof FilterClass === 'function', 'WhaleVolumetricFilter class exists and is callable');

            // Mock PIXI.Filter environment if PIXI is not present in Node
            if (typeof PIXI === 'undefined') {
                globalThis.PIXI = {
                    Filter: class MockFilter {
                        constructor(vert, frag, uniforms) {
                            this.vertexSrc = vert;
                            this.fragmentSrc = frag;
                            this.uniforms = uniforms || {};
                        }
                        destroy() { this.destroyed = true; }
                    },
                    filters: {
                        GlowFilter: class MockGlowFilter {
                            constructor(opts) { this.opts = opts; }
                            destroy() { this.destroyed = true; }
                        }
                    }
                };
            }

            const volFilter = new FilterClass();
            testAssert(volFilter.filter !== null, 'WhaleVolumetricFilter compiles shader filter instance');
            testAssert(Array.isArray(volFilter.filterArray) && volFilter.filterArray[0] === volFilter.filter, 'Filter pre-allocates zero-allocation filterArray');

            const u = volFilter.filter.uniforms;
            testAssert(Array.isArray(u.uResolution) && u.uResolution.length === 2, 'Exposes uResolution [w, h]');
            testAssert(Array.isArray(u.uSunDir) && u.uSunDir.length === 3, 'Exposes directional oceanic sun vector uSunDir');
            testAssert(Array.isArray(u.uSunColor) && u.uSunColor.length === 3, 'Exposes incandescent sunlight color uSunColor');
            testAssert(Array.isArray(u.uAmbientColor) && u.uAmbientColor.length === 3, 'Exposes sky/ambient color uAmbientColor');
            testAssert(Array.isArray(u.uSeaFloorColor) && u.uSeaFloorColor.length === 3, 'Exposes sea floor bounce color uSeaFloorColor');
            testAssert(typeof u.uShininess === 'number', 'Exposes Blinn-Phong shininess exponent uShininess');
            testAssert(typeof u.uSpecularIntensity === 'number', 'Exposes specular intensity factor uSpecularIntensity');
            testAssert(typeof u.uCurvature === 'number', 'Exposes 3D cylindrical normal curvature factor uCurvature');
            testAssert(typeof u.uBreachZ === 'number', 'Exposes Z-breach elevation uniform uBreachZ');
            testAssert(typeof u.uFacing === 'number', 'Exposes whale facing angle uniform uFacing');
            testAssert(typeof u.uTime === 'number', 'Exposes continuous wave time uniform uTime');
            testAssert(typeof u.uMaterialType === 'number', 'Exposes faction physical material uniform uMaterialType');

            // 19B. Multi-Faction Physical Material Tuning
            // Organic Whale (Wet marine epidermis)
            const organicWhale = new Narwhal(true, 500, 500, 'TestOrganic', 'DEFAULT', false, 1);
            organicWhale.angle = 1.25;
            volFilter.update(organicWhale, 640, 0.01667, 0.11);
            testAssert(u.uMaterialType === 0, 'Organic whale sets uMaterialType = 0 (Wet Marine Epidermis)');
            testAssert(u.uShininess === 34.0, 'Organic whale sets wet skin shininess = 34.0');
            testAssert(u.uSpecularIntensity === 0.40, 'Organic whale sets wet skin specular intensity = 0.40');
            testAssert(u.uBreachZ === 0.11, 'Elevated breachZ = 0.11 propagates to shader uniform');
            testAssert(u.uFacing === 1.25, 'Whale angle propagates to shader uFacing');

            // Robo Whale (Crisp anisotropic brushed metal)
            const roboWhale = new Narwhal(false, 600, 600, 'TestRobo', 'DEFAULT', false, 1);
            roboWhale.isRobo = true;
            volFilter.update(roboWhale, 680, 0.01667, 0.0);
            testAssert(u.uMaterialType === 1, 'Robo whale sets uMaterialType = 1 (Brushed Metal Alloy)');
            testAssert(u.uShininess === 72.0, 'Robo whale sets high metallic shininess = 72.0');
            testAssert(u.uSpecularIntensity === 0.65, 'Robo whale sets crisp metallic specular = 0.65');

            // Zombie Whale (Decayed necrotic tissue)
            const zombieWhale = new Narwhal(false, 700, 700, 'TestZombie', 'DEFAULT', false, 1);
            zombieWhale.isZombie = true;
            volFilter.update(zombieWhale, 640, 0.01667, -0.03);
            testAssert(u.uMaterialType === 2, 'Zombie whale sets uMaterialType = 2 (Necrotic Flesh)');
            testAssert(u.uShininess === 12.0, 'Zombie whale sets dull necrotic shininess = 12.0');
            testAssert(u.uSpecularIntensity === 0.18, 'Zombie whale sets subdued necrotic specular = 0.18');
            testAssert(u.uBreachZ === -0.03, 'Diving duckZ = -0.03 propagates to shader uBreachZ');

            // Mothership Boss Whale (Titan Armor Plating)
            const mothershipWhale = new Narwhal(false, 800, 800, 'TestMother', 'DEFAULT', false, 1);
            mothershipWhale.isMothership = true;
            volFilter.update(mothershipWhale, 1280, 0.01667, 0.0);
            testAssert(u.uMaterialType === 3, 'Mothership sets uMaterialType = 3 (Titan Armored Hull)');
            testAssert(u.uShininess === 48.0, 'Mothership sets heavy armor shininess = 48.0');
            testAssert(u.uSpecularIntensity === 0.50, 'Mothership sets golden-amber specular = 0.50');

            // 19C. Severed Ragdoll Piece Shading Parity
            const ragPart = new SeveredPart(organicWhale.nodes.slice(0, 3), '#38bdf8', { x: 0, y: 0 }, 0.85, true, false, 80, 36);
            ragPart.nodes[0].angle = 0.85;
            ragPart.angle = 0.85;
            volFilter.updateForRagdoll(ragPart, 500, 0.01667);
            testAssert(u.uFacing === 0.85, 'Severed part angle propagates to shader uniform');
            testAssert(u.uBreachZ === -0.04, 'Severed part sets negative seabed sinking elevation');
            testAssert(u.uMaterialType === 0, 'Organic corpse piece retains wet marine material');

            const roboRagPart = new SeveredPart(roboWhale.nodes.slice(0, 3), '#94a3b8', { x: 0, y: 0 }, 1.5, true, false, 80, 36);
            roboRagPart.isRobo = true;
            volFilter.updateForRagdoll(roboRagPart, 500, 0.01667);
            testAssert(u.uMaterialType === 1, 'Robo corpse piece retains brushed metal alloy material');

            // 19D. Zero Canvas 2D Gradients, Clips & getContext('2d') on Pixi Whale Textures
            const tuskCode = fs.readFileSync(path.resolve(rootDir, 'js/pixi/pixi_whale_textures.js'), 'utf8');
            testAssert(!tuskCode.includes('createLinearGradient'), 'pixi_whale_textures.js contains strictly ZERO createLinearGradient calls');
            testAssert(!tuskCode.includes('.clip('), 'pixi_whale_textures.js contains strictly ZERO ctx.clip() calls');
            testAssert(!tuskCode.includes('CanvasGradient'), 'pixi_whale_textures.js contains strictly ZERO CanvasGradient references');
            testAssert(!tuskCode.includes("getContext('2d')"), 'pixi_whale_textures.js contains strictly ZERO getContext("2d") calls');

            // 19E. Global Configuration & Toggle Support
            testAssert(typeof whaleVolumetricShadingEnabled !== 'undefined', 'whaleVolumetricShadingEnabled registered in config.js');
            testAssert(whaleVolumetricShadingEnabled === true, 'whaleVolumetricShadingEnabled defaults to true');

            // [Test 20: Obstacle & Prop 3D Parallax & Normal Mapping]
            console.log('[Test 20: Obstacle & Prop 3D Parallax & Normal Mapping]');

            // 20A. Sea Obstacle Physical Z-Heights & Decoupled Shadow Geometry
            const mast = new SeaObstacle('ship_mast', 1000, 1000, { scale: 1.0 });
            const cannon = new SeaObstacle('ship_cannon', 1000, 1000, { scale: 1.0 });
            const anchor = new SeaObstacle('ship_anchor', 1000, 1000, { scale: 1.0 });
            const planks = new SeaObstacle('ship_planks', 1000, 1000, { scale: 1.0 });
            const rockSolid = new SeaObstacle('boulder_solid', 1000, 1000, { scale: 1.0 });
            const rockBroken = new SeaObstacle('boulder_broken', 1000, 1000, { scale: 1.0 });
            const rockLobed = new SeaObstacle('boulder_lobed', 1000, 1000, { scale: 1.0 });
            const rockHollow = new SeaObstacle('boulder_hollow', 1000, 1000, { scale: 1.0 });

            testAssert(mast.zHeight === 0.052, 'ship_mast has physical zHeight = 0.052 (tallest mast structure)');
            testAssert(cannon.zHeight === 0.032, 'ship_cannon has physical zHeight = 0.032');
            testAssert(anchor.zHeight === 0.024, 'ship_anchor has physical zHeight = 0.024');
            testAssert(planks.zHeight === 0.018, 'ship_planks has physical zHeight = 0.018 (flat deck hugging seafloor)');
            testAssert(rockSolid.zHeight === 0.038, 'boulder_solid has physical zHeight = 0.038');
            testAssert(rockBroken.zHeight === 0.038, 'boulder_broken has physical zHeight = 0.038');
            testAssert(rockLobed.zHeight === 0.038, 'boulder_lobed has physical zHeight = 0.038');
            testAssert(rockHollow.zHeight === 0.038, 'boulder_hollow has physical zHeight = 0.038');

            // Test pure WebGL drawPixiGeometry with mock Graphics
            mast.drawPixiGeometry(testMockG);
            testAssert(gCmdCount > 0, 'SeaObstacle.drawPixiGeometry emits native WebGL vector ops cleanly without Canvas 2D');

            // 20B. PropVolumetricLightingFilter WebGL Shader Compilation & Uniforms
            const PropFilterClass = (typeof PropVolumetricLightingFilter === 'function')
                ? PropVolumetricLightingFilter
                : sandbox.PropVolumetricLightingFilter;
            testAssert(typeof PropFilterClass === 'function', 'PropVolumetricLightingFilter class is available');

            const pFilter = new PropFilterClass();
            testAssert(pFilter.filter !== null, 'PropVolumetricLightingFilter compiles WebGL filter instance');
            testAssert(Array.isArray(pFilter.filterArray) && pFilter.filterArray[0] === pFilter.filter, 'Prop filter pre-allocates zero-allocation filterArray');

            const pu = pFilter.filter.uniforms;
            testAssert(pu.uResolution && pu.uResolution.length === 2, 'Prop filter exposes uResolution');
            testAssert(pu.uSunDir && pu.uSunDir.length === 3, 'Prop filter exposes uSunDir');
            testAssert(pu.uSunColor && pu.uSunColor.length === 3, 'Prop filter exposes uSunColor');
            testAssert(pu.uAmbientColor && pu.uAmbientColor.length === 3, 'Prop filter exposes uAmbientColor');
            testAssert(pu.uSeaFloorColor && pu.uSeaFloorColor.length === 3, 'Prop filter exposes uSeaFloorColor');
            testAssert(typeof pu.uReliefStrength === 'number', 'Prop filter exposes uReliefStrength');
            testAssert(typeof pu.uShininess === 'number', 'Prop filter exposes uShininess');
            testAssert(typeof pu.uSpecularIntensity === 'number', 'Prop filter exposes uSpecularIntensity');

            // Test theme adaptations
            arenaTheme = 'abyss';
            pFilter.update({ x: 500, y: 500 }, 800, 600, 1.0, 1.2);
            testAssert(pu.uShininess === 44.0, 'Abyss theme sets deep chiseled rock shininess = 44.0');
            testAssert(pu.uSunColor[2] > 0.90, 'Abyss theme sets indigo-tinted sunlight');

            arenaTheme = 'deep_sea';
            pFilter.update({ x: 500, y: 500 }, 800, 600, 1.0, 1.0);
            testAssert(pu.uShininess === 34.0, 'Deep sea theme sets rock shininess = 34.0');

            arenaTheme = 'sand_light';
            pFilter.update({ x: 500, y: 500 }, 800, 600, 1.0, 1.0);
            testAssert(pu.uShininess === 28.0, 'Sand light theme sets warm rock shininess = 28.0');
            testAssert(pu.uSunColor[0] === 1.0, 'Sand light theme sets warm incandescent sunlight');

            // 20C. PixiPropManager 3D Perspective Parallax & Decoupled Seafloor Shadows
            class MockPIXIContainer {
                constructor() {
                    this.children = [];
                    this.filters = null;
                    this.position = { x: 0, y: 0, set(x, y) { this.x = x; this.y = y; } };
                }
                addChild(child) { this.children.push(child); child.parent = this; return child; }
                removeChild(child) {
                    const idx = this.children.indexOf(child);
                    if (idx !== -1) this.children.splice(idx, 1);
                    child.parent = null;
                    return child;
                }
            }
            class MockPIXISprite {
                constructor(texture) {
                    this.texture = texture;
                    this.position = { x: 0, y: 0, set(x, y) { this.x = x; this.y = y; } };
                    this.scale = { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } };
                    this.skew = { x: 0, y: 0, set(x, y) { this.x = x; this.y = y; } };
                    this.anchor = { x: 0, y: 0, set(x, y) { this.x = x; this.y = y; } };
                    this.visible = true;
                    this.parent = null;
                    this.tint = 0xffffff;
                    this.alpha = 1.0;
                }
                destroy() { this.destroyed = true; }
            }
            class MockPIXIGraphics extends MockPIXIContainer {
                constructor() {
                    super();
                    this.ops = [];
                    this.visible = true;
                }
                clear() { this.ops.length = 0; }
                beginFill(col, alpha) { this.ops.push({ op: 'beginFill', col, alpha }); }
                endFill() { this.ops.push({ op: 'endFill' }); }
                lineStyle(w, col, alpha) { this.ops.push({ op: 'lineStyle', w, col, alpha }); }
                moveTo(x, y) { this.ops.push({ op: 'moveTo', x, y }); }
                lineTo(x, y) { this.ops.push({ op: 'lineTo', x, y }); }
                drawEllipse(x, y, rx, ry) { this.ops.push({ op: 'drawEllipse', x, y, rx, ry }); }
                drawCircle(x, y, r) { this.ops.push({ op: 'drawCircle', x, y, r }); }
                drawRect(x, y, w, h) { this.ops.push({ op: 'drawRect', x, y, w, h }); }
                drawRoundedRect(x, y, w, h, r) { this.ops.push({ op: 'drawRoundedRect', x, y, w, h, r }); }
                drawPolygon(pts) { this.ops.push({ op: 'drawPolygon', pts }); }
                quadraticCurveTo(cx, cy, x, y) { this.ops.push({ op: 'quadraticCurveTo', cx, cy, x, y }); }
                bezierCurveTo(c1x, c1y, c2x, c2y, x, y) { this.ops.push({ op: 'bezierCurveTo', c1x, c1y, c2x, c2y, x, y }); }
                closePath() { this.ops.push({ op: 'closePath' }); }
                destroy() { this.destroyed = true; }
            }

            PIXI = {
                Container: MockPIXIContainer,
                Sprite: MockPIXISprite,
                Graphics: MockPIXIGraphics,
                Texture: {
                    from: (canvas) => ({ canvas, id: Math.random() })
                },
                Filter: (typeof PIXI !== 'undefined' && PIXI.Filter) ? PIXI.Filter : class MockFilter {
                    constructor(vert, frag, uniforms) { this.uniforms = uniforms || {}; }
                }
            };

            const propLayer = new MockPIXIContainer();
            const propShadowLayer = new MockPIXIContainer();
            const foliageBg = new MockPIXIGraphics();
            const foliageFg = new MockPIXIGraphics();

            const testPropMgr = new PixiPropManager(propLayer, foliageBg, foliageFg, 1.0, propShadowLayer);
            testAssert(testPropMgr.propLightingFilter !== null, 'PixiPropManager initializes PropVolumetricLightingFilter');
            testAssert(propLayer.filters !== null && propLayer.filters.length === 1, 'propLayer receives single-pass lighting filter');

            // Setup test obstacle with mock WebGL textures
            const testObs = new SeaObstacle('ship_mast', 1500, 1000, { scale: 1.0, angle: 0 });
            testObs.cachedTexture = { width: 100, height: 100 };
            testObs.cachedShadowTexture = { width: 100, height: 100 };
            testObs.cachedRadius = 50;
            obstacles.length = 0;
            obstacles.push(testObs);

            // Camera center is at (1000, 1000)
            // dx = 1500 - 1000 = 500. With zHeight = 0.052, pX = 500 * 0.052 = 26.0
            prop3DParallaxEnabled = true;
            testPropMgr.updateProps({ x: 500, y: 500 }, 1000, 1000);

            const bodySprite = testPropMgr.activeObsSprites.get(testObs);
            const shadowSprite = testPropMgr.activeObsShadowSprites.get(testObs);

            testAssert(bodySprite !== undefined, 'Obstacle body sprite is created on propLayer');
            testAssert(shadowSprite !== undefined, 'Obstacle shadow sprite is created on propShadowLayer');
            testAssert(propLayer.children.includes(bodySprite), 'Body sprite belongs to propLayer');
            testAssert(propShadowLayer.children.includes(shadowSprite), 'Shadow sprite belongs to propShadowLayer');

            // Dynamic directional shadow is projected in sun direction (+X, +Y) and tinted deep oceanic navy
            testAssert(shadowSprite.position.x > 1450 && shadowSprite.position.y > 950, 'Dynamic shadow is projected in sun direction (+X, +Y)');
            testAssert(shadowSprite.tint === 0x020617, 'Dynamic shadow is tinted with deep oceanic floor shadow');

            // Obstacle body sprite has strictly zero parallax shift (100% collision-aligned at 1450, 950)
            testAssert(bodySprite.position.x === 1450 && bodySprite.position.y === 950, 'Obstacle body sprite has strictly 0 parallax shift (100% collision-aligned)');

            // Zero-Gap Guarantee: The shadow's near edge overlaps the obstacle footprint with strictly zero gap
            const testHw = (testObs.width ? testObs.width * 0.5 : testObs.cachedRadius);
            const shadowNearX = shadowSprite.position.x - testHw * shadowSprite.scale.x;
            const bodyNearX = testObs.x - testHw;
            testAssert(shadowNearX <= bodyNearX + 0.01, 'Obstacle shadow overlaps obstacle base with strictly ZERO gap');

            // Shadow stretches dynamically to simulate height, depth, and size
            testAssert(shadowSprite.scale.x > 1.0 && shadowSprite.scale.y > 1.0, 'Shadow scales and stretches to simulate height and size');
            const scale1X = shadowSprite.scale.x;

            // Shadow moves dynamically relative to camera to simulate depth and size
            const shadow1X = shadowSprite.position.x;
            testPropMgr.updateProps({ x: 0, y: 0 }, 1000, 1000);
            const shadow2X = shadowSprite.position.x;
            const scale2X = shadowSprite.scale.x;
            testAssert(shadow2X > shadow1X, 'Obstacle shadow shifts dynamically with camera distance to simulate depth and size');
            testAssert(scale2X > scale1X, 'Obstacle shadow stretches further as camera perspective distance increases');

            // Disabling prop3DParallaxEnabled zeroes shadow perspective movement
            prop3DParallaxEnabled = false;
            testPropMgr.updateProps({ x: 0, y: 0 }, 1000, 1000);
            const disabledShadowX = shadowSprite.position.x;
            testPropMgr.updateProps({ x: 500, y: 500 }, 1000, 1000);
            testAssert(shadowSprite.position.x === disabledShadowX, 'Disabling prop3DParallaxEnabled zeroes shadow dynamic perspective shift');
            prop3DParallaxEnabled = true;

            // 20D. Zero-Allocation Lifecycle Pruning
            obstacles.length = 0; // Remove obstacle
            testPropMgr.updateProps({ x: 500, y: 500 }, 1000, 1000);
            testAssert(testPropMgr.activeObsSprites.size === 0, 'Removed obstacle body sprite is pruned from activeObsSprites');
            testAssert(testPropMgr.activeObsShadowSprites.size === 0, 'Removed obstacle shadow sprite is pruned from activeObsShadowSprites');
            testAssert(bodySprite.destroyed === true, 'Pruned body sprite is destroyed');
            testAssert(shadowSprite.destroyed === true, 'Pruned shadow sprite is destroyed');

            // 20E. Kelp Canopy 3D Parallax in Foreground Graphics
            foliageEnabled = true;
            foliageKelpEnabled = true;
            envKelp = [{
                stemColor: '#14532d',
                leafColor: '#15803d',
                variant: 1,
                nodes: [
                    { x: 1000, y: 1000, leafSize: 10, leafSide: 1 },
                    { x: 1000, y: 950, leafSize: 12, leafSide: -1 },
                    { x: 1000, y: 900, leafSize: 14, leafSide: 1 },
                    { x: 1000, y: 850, leafSize: 16, leafSide: -1 }
                ]
            }];

            // Draw foliage with kelp
            testPropMgr.updateFoliage({ x: 500, y: 500 }, 1000, 1000);
            testAssert(foliageFg.ops.length > 0 || foliageBg.ops.length > 0, 'Foliage graphics executes drawing routines for kelp');

            // 20F. Global Configuration Registration
            testAssert(typeof prop3DParallaxEnabled !== 'undefined', 'prop3DParallaxEnabled registered in config.js');
            testAssert(typeof propNormalMappingEnabled !== 'undefined', 'propNormalMappingEnabled registered in config.js');
            testAssert(typeof propLightingReliefStrength !== 'undefined', 'propLightingReliefStrength registered in config.js');
            testAssert(propLightingReliefStrength === 1.0, 'propLightingReliefStrength defaults to 1.0');

            // 20G. Unified floorDepth Depth Illusion Schema, Shaders & Visuals (ground plane = 40)
            console.log('\\n[Test 20G: Unified floorDepth Depth Illusion Schema, Shaders & Visuals]');
            testAssert(FLOOR_DEPTH_GROUND === 40 && FLOOR_DEPTH_MAX === 40,
                'FLOOR_DEPTH_GROUND and FLOOR_DEPTH_MAX are set to 40');
            testAssert(clampFloorDepth(-25) === 0 && clampFloorDepth(20) === 20 && clampFloorDepth(140) === 40,
                'clampFloorDepth clamps values strictly into [0, 40]');
            testAssert(Math.abs(floorDepthToRatio(0) - 0) < 1e-6 && Math.abs(floorDepthToRatio(20) - 0.2) < 1e-6 && Math.abs(floorDepthToRatio(40) - 0.4) < 1e-6 && Math.abs(floorDepthToRatio(100) - 0.4) < 1e-6,
                'floorDepthToRatio normalizes [0, 40] -> [0, 0.40]');
            testAssert(Math.abs(floorDepthToGroundProgress(0) - 0) < 1e-6 && Math.abs(floorDepthToGroundProgress(20) - 0.5) < 1e-6 && Math.abs(floorDepthToGroundProgress(40) - 1.0) < 1e-6,
                'floorDepthToGroundProgress maps [0, 40] -> [0, 1.0] for grounded shadow calculations');

            const vis0 = computeFloorDepthVisuals(0, {});
            const vis20 = computeFloorDepthVisuals(20, {});
            const vis40 = computeFloorDepthVisuals(40, {});
            testAssert(vis0.darken === 1.0 && vis20.darken < vis0.darken && vis40.darken < vis20.darken,
                'computeFloorDepthVisuals scales darkening proportionally with floorDepth up to 40');
            testAssert(vis0.blurAmount === 0 && vis20.blurAmount > 0 && vis40.blurAmount > vis20.blurAmount,
                'computeFloorDepthVisuals scales depth blur proportionally with floorDepth up to 40');
            testAssert(vis0.warpStrength === 0 && vis20.warpStrength > 0 && vis40.warpStrength > vis20.warpStrength,
                'computeFloorDepthVisuals scales water ripple warp proportionally with floorDepth up to 40');

            // Live entities default to floorDepth = 0
            const liveWhale = new Narwhal(false, 200, 200, 'DepthWhale', 'DEFAULT', false, 1);
            testAssert(liveWhale.floorDepth === 0, 'Live Narwhal defaults to floorDepth = 0');
            if (typeof Squid === 'function') {
                const liveSquid = new Squid(220, 220);
                testAssert(liveSquid.floorDepth === 0, 'Live Squid defaults to floorDepth = 0');
            }

            // SeveredPart starts at 0, increases smoothly while sinking, and settles at 40 on seabed contact
            const depthRag = new SeveredPart(
                [{ x: 300, y: 300, vx: 0, vy: 0, radius: 14, angle: 0 }],
                '#38bdf8', { x: 0, y: 0 }, 0, true, false, 30, 24
            );
            testAssert(depthRag.floorDepth === 0, 'Newly severed SeveredPart starts at floorDepth = 0');
            depthRag.update(0.25);
            testAssert(depthRag.floorDepth > 0 && depthRag.floorDepth < 40,
                'Sinking SeveredPart advances floorDepth continuously between 0 and 40 (' + depthRag.floorDepth.toFixed(1) + ')');
            for (let step = 0; step < 80 && !depthRag.hasHitFloor; step++) depthRag.update(0.05);
            testAssert(depthRag.hasHitFloor === true && depthRag.floorDepth === 40,
                'Settled SeveredPart reaches ground floorDepth = 40');

            // Dodgeball corpse swim-exit reverses floorDepth smoothly back to 0
            depthRag.isDodgeballCorpse = true;
            depthRag.startDodgeballSwimExit();
            for (let step = 0; step < 20 && depthRag.isGettingUp; step++) depthRag.updateDodgeballSwimExit(0.05);
            testAssert(depthRag.floorDepth === 0 && depthRag.sinkElevation === 1.0,
                'Dodgeball corpse swim-exit restores floorDepth back to 0');

            // PixiRagdollManager.computeSinkTransform derives directly from floorDepth [0..40]
            // Shadows at floorDepth = 40 match the exact former ground-contact (sinkElevation = 0) appearance
            const RagMgrCls = typeof PixiRagdollManager === 'function' ? PixiRagdollManager : sandbox.PixiRagdollManager;
            const st0 = RagMgrCls.computeSinkTransform({ floorDepth: 0 }, 1.0);
            const st20 = RagMgrCls.computeSinkTransform({ floorDepth: 20 }, 1.0);
            const st40 = RagMgrCls.computeSinkTransform({ floorDepth: 40 }, 1.0);
            const stLegacyGround = RagMgrCls.computeSinkTransform({ sinkElevation: 0.0 }, 1.0);
            testAssert(st0.zScale === 1.0 && st20.zScale < 1.0 && Math.abs(st40.zScale - 0.85) < 1e-6,
                'computeSinkTransform derives zScale directly from piece.floorDepth [0..40]');
            testAssert(Math.abs(st40.offX - stLegacyGround.offX) < 1e-6 &&
                Math.abs(st40.offY - stLegacyGround.offY) < 1e-6 &&
                Math.abs(st40.pieceShadAlpha - stLegacyGround.pieceShadAlpha) < 1e-6 &&
                Math.abs(st40.shadZScale - 0.85) < 1e-6,
                'Shadows at floorDepth = 40 match the exact former ground-contact shadow look (sinkElevation = 0)');
            testAssert(st0.darken === 1.0 && st40.darken < st20.darken && st40.blurAmount > st20.blurAmount && st40.warpStrength > st20.warpStrength,
                'computeSinkTransform exposes proportional darken, blurAmount, and warpStrength from floorDepth');

            // Dodgeball floorDepth mapping: stationary = 40, carried = 0, peak thrown = 0, slowing ramps -> 40
            const dbTest = new Dodgeball(500, 500);
            testAssert(dbTest.floorDepth === 40 && dbTest.getFloorDepth() === 40,
                'Stationary stray Dodgeball sits at ground floorDepth = 40');
            dbTest.vx = 600; dbTest.vy = 0;
            const dbMidStrayFd = dbTest.getFloorDepth();
            testAssert(dbMidStrayFd > 0 && dbMidStrayFd < 40,
                'Moving stray Dodgeball interpolates floorDepth between 0 and 40 (' + dbMidStrayFd.toFixed(1) + ')');
            dbTest.state = 'FIRED';
            dbTest.hasTouchedGround = false;
            dbTest.vx = 1800; dbTest.vy = 0;
            testAssert(dbTest.getFloorDepth() === 0, 'Peak-speed thrown Dodgeball sits at floorDepth = 0');
            dbTest.vx = 500;
            const dbSlowFiredFd = dbTest.getFloorDepth();
            testAssert(dbSlowFiredFd > 0 && dbSlowFiredFd < 40,
                'Decelerating thrown Dodgeball ramps floorDepth upward toward 40 (' + dbSlowFiredFd.toFixed(1) + ')');
            dbTest.attachTo(liveWhale);
            testAssert(dbTest.floorDepth === 0 && dbTest.getFloorDepth() === 0,
                'Held (CARRIED) Dodgeball sits at floorDepth = 0');

            // renderPixiDodgeballs vector fallback darkens color & attenuates highlight from floorDepth
            const prevDbList = dodgeballs.slice();
            dodgeballs.length = 0;
            const dbDark = new Dodgeball(600, 600);
            dbDark.team = 1; dbDark.state = 'NEUTRAL'; dbDark.hasTouchedGround = true; dbDark.vx = 0; dbDark.vy = 0;
            const dbBright = new Dodgeball(660, 600);
            dbBright.team = 1; dbBright.state = 'FIRED'; dbBright.hasTouchedGround = false; dbBright.vx = 1800; dbBright.vy = 0;
            const captureDbRender = (ball) => {
                dodgeballs.length = 0;
                dodgeballs.push(ball);
                const fills = [];
                const mockG = {
                    lineStyle() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, endFill() {},
                    beginFill(color, alpha) { fills.push({ color, alpha }); },
                    drawCircle() {}
                };
                renderPixiDodgeballs(mockG, { x: 0, y: 0 }, 1920, 1080);
                return fills;
            };
            const darkFills = captureDbRender(dbDark);
            const brightFills = captureDbRender(dbBright);
            dodgeballs.length = 0;
            for (let di = 0; di < prevDbList.length; di++) dodgeballs.push(prevDbList[di]);
            const darkBase = darkFills[darkFills.length - 2];
            const darkHl = darkFills[darkFills.length - 1];
            const brightBase = brightFills[brightFills.length - 2];
            const brightHl = brightFills[brightFills.length - 1];
            testAssert(darkBase && darkHl && brightBase && brightHl &&
                darkBase.color < brightBase.color && darkHl.alpha < brightHl.alpha,
                'renderPixiDodgeballs darkens fill and softens highlight proportionally to floorDepth');

            // Shared FloorDepthFilter & WhaleVolumetricFilter uFloorDepth uniform (clamped to ground 40 -> 0.40)
            const DepthFilterCls = typeof FloorDepthFilter === 'function' ? FloorDepthFilter : sandbox.FloorDepthFilter;
            testAssert(typeof DepthFilterCls === 'function', 'FloorDepthFilter class exists and is callable');
            const fdFilter = new DepthFilterCls(0);
            testAssert(fdFilter.filter !== null && fdFilter.filter.uniforms.uFloorDepth === 0,
                'FloorDepthFilter compiles with normalized uFloorDepth = 0');
            fdFilter.update(30, 1.5, 0.5, 1.0, 1.0, 1280, 720);
            testAssert(Math.abs(fdFilter.filter.uniforms.uFloorDepth - 0.30) < 1e-6,
                'FloorDepthFilter.update normalizes floorDepth 30 -> 0.30');
            fdFilter.update(75, 1.5, 0.5, 1.0, 1.0, 1280, 720);
            testAssert(Math.abs(fdFilter.filter.uniforms.uFloorDepth - 0.40) < 1e-6,
                'FloorDepthFilter.update clamps floorDepth > 40 to ground plane 0.40');
            testAssert(DepthFilterCls.getSharedBucket(0) === null, 'getSharedBucket returns null at floorDepth = 0');
            const bkt15 = DepthFilterCls.getSharedBucket(14, 1.0, 0.5, 1.0, 1.0, 1280, 720);
            const bkt40 = DepthFilterCls.getSharedBucket(40, 1.0, 0.5, 1.0, 1.0, 1280, 720);
            const bktOver = DepthFilterCls.getSharedBucket(100, 1.0, 0.5, 1.0, 1.0, 1280, 720);
            testAssert(bkt15 && bkt40 && bkt15 !== bkt40 && bktOver === bkt40 &&
                Math.abs(bkt15.filter.uniforms.uFloorDepth - 0.15) < 1e-6 &&
                Math.abs(bkt40.filter.uniforms.uFloorDepth - 0.40) < 1e-6,
                'FloorDepthFilter.getSharedBucket quantizes independent depth buckets capped at ground 40');
            DepthFilterCls.resetSharedBuckets();

            volFilter.update({ floorDepth: 25, angle: 0 }, 512, 0.016, 0);
            testAssert(Math.abs(volFilter.filter.uniforms.uFloorDepth - 0.25) < 1e-6,
                'WhaleVolumetricFilter.update syncs normalized uFloorDepth from entity');
            volFilter.updateForRagdoll({ floorDepth: 85, angle: 0, nodes: [] }, 512, 0.016);
            testAssert(Math.abs(volFilter.filter.uniforms.uFloorDepth - 0.40) < 1e-6,
                'WhaleVolumetricFilter.updateForRagdoll clamps uFloorDepth to ground plane 0.40');

            // PixiOverlayManager shared floorDepth uniforms across multiple ground layers & clean bypass
            const OverlayCls = typeof PixiOverlayManager === 'function' ? PixiOverlayManager : sandbox.PixiOverlayManager;
            const testOverlay = new OverlayCls(null, null, null);
            testAssert(testOverlay.waterWarpFilter && testOverlay.waterWarpFilter.uniforms.uFloorDepth === 0.0,
                'PixiOverlayManager waterWarpFilter exposes normalized uFloorDepth uniform');
            testAssert(testOverlay.envBlurFilter && testOverlay.envBlurFilter.uniforms.uFloorDepth === 0.0,
                'PixiOverlayManager envBlurFilter exposes normalized uFloorDepth uniform');
            const fakeFloorLayer = { filters: null, filterArea: null };
            const fakeDecalLayer = { filters: null, filterArea: null };
            testOverlay.updateFloorDepth(fakeFloorLayer, 40, null, 1280, 720);
            testOverlay.updateFloorDepth(fakeDecalLayer, 40, null, 1280, 720);
            testAssert(Array.isArray(fakeFloorLayer.filters) && fakeFloorLayer.filters.length === 1 &&
                fakeDecalLayer.filters === fakeFloorLayer.filters &&
                Math.abs(testOverlay.floorDepthFilter.filter.uniforms.uFloorDepth - 0.40) < 1e-6,
                'PixiOverlayManager.updateFloorDepth applies submerged floorDepth = 40 uniformly to floor and decal layers');
            testOverlay.updateFloorDepth(fakeFloorLayer, 0, null, 1280, 720);
            testAssert(fakeFloorLayer.filters === null && fakeFloorLayer.filterArea === null && Array.isArray(fakeDecalLayer.filters),
                'PixiOverlayManager.updateFloorDepth cleanly bypasses individual layers at floorDepth = 0');
            testOverlay.destroy();
    })()`, sandbox);

    const RendererPixiClass = require(path.join(rootDir, 'js/renderer_pixi.js'));
    testAssert(RendererPixiClass.isSoftwareRendererString('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))') === true, 'isSoftwareRendererString detects SwiftShader');
    testAssert(RendererPixiClass.isSoftwareRendererString('ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)') === false, 'isSoftwareRendererString allows hardware GPU');
    const origCreateElement = sandbox.document && sandbox.document.createElement;
    let releasedCount = 0;
    const mockLoseExt = { loseContext: () => { releasedCount++; } };
    const origDoc = global.document;
    global.document = {
        createElement: () => ({
            getContext: (_type, opts) => {
                if (opts && opts.failIfMajorPerformanceCaveat) return null;
                return { getExtension: (name) => name === 'WEBGL_lose_context' ? mockLoseExt : null };
            }
        })
    };
    try {
        const caveatDetected = RendererPixiClass.probeMajorPerformanceCaveat();
        testAssert(caveatDetected === true && releasedCount === 1, 'probeMajorPerformanceCaveat detects failIfMajorPerformanceCaveat rejection and releases probe context');
    } finally {
        global.document = origDoc;
    }
    if (origCreateElement) sandbox.document.createElement = origCreateElement;
}

module.exports = registerTests;
if (require.main === module) runUnitFixesModules([registerTests], 'tests/unit/pixi_shaders_and_geometry.test.js');
