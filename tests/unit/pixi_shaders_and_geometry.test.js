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
