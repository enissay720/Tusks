# Narwhale Low-End Hardware & Integrated GPU Optimization Standards

This document serves as permanent architectural memory for running Narwhale at blazing 60 FPS speeds on low-end laptops and integrated GPUs without any degradation of visual fidelity or gameplay functionality.

---

## 1. Hardware Constraints of Low-End Laptops

1. **Unified Memory Bus Contention (Shared CPU / iGPU RAM)**:
   - Integrated GPUs (Intel UHD 600/620/630, Iris Xe, AMD Vega 3/6/8, Apple M-series) share system DDR3/DDR4/LPDDR4 memory over a single memory bus ($15\text{--}30\text{ GB/s}$ total).
   - High-resolution offscreen render textures (FBOs) and frequent texture uploads (`texSubImage2D`) compete directly with CPU instruction/data caching for RAM bandwidth.
2. **Integrated GPU Fillrate Bottleneck**:
   - Integrated GPUs have fillrates between $5\text{--}12\text{ Gpixels/s}$ (compared to $100+\text{ Gpixels/s}$ on discrete desktop GPUs).
   - Multi-pass full-screen post-processing shaders running at $1920 \times 1080$ (or higher under scaling) can consume over $50\%$ of the $16.6\text{ms}$ frame budget.
3. **High-DPI Display Scaling on Windows**:
   - 13", 14", and 15.6" Windows laptops typically default to $125\%$ or $150\%$ display scaling.
   - When WebGL scales with `devicePixelRatio = 1.25` or `1.5`, a 1080p canvas allocates a $2400 \times 1350$ or $2880 \times 1620$ backbuffer, increasing pixel shader invocations by $56\%\text{--}125\%$ and causing subpixel texel interpolation artifacts.
4. **CPU Thermal Limits & V8 Garbage Collection Pauses**:
   - 15W TDP laptop CPUs have smaller L2/L3 caches.
   - Allocating objects (`[]`, `{}`, `.map()`, `.filter()`, closures) inside the 60 FPS update loop causes V8 Young-Generation (Nursery) memory to fill rapidly, triggering GC scavenge pauses ($5\text{--}20\text{ms}$) that manifest as micro-stutters.

---

## 2. Core Architectural Optimization Rules

### Rule 1: Global 1x Resolution (DPR 1.0 Clamping Standard)
- **Rule**: Strictly render at 1x native resolution globally across all hardware, integrated GPUs, laptops, and high-DPI displays (`this.dpr === 1.0`, `renderer.resolution === 1.0`).
- **Implementation**: Enforced in `RendererPixi.init()` and `RendererPixi.resize(w, h)`, with integrated/laptop detection preserved in `RendererPixi.isIntegratedOrLaptop()`.
- **Visual Parity**: Renders crisp 1:1 pixels without fractional scaling fillrate inflation ($36\%\text{--}56\%$ pixel savings on 125%–150% Windows displays).

### Rule 2: Nested FBO Scissoring & Open-Water Bypass
- **Rule**: Never assign full-screen viewport dimensions (`0, 0, width, height`) to intermediate container filters (such as `propLayer.filters = propLightingFilter`).
- **Implementation**:
  - In `PixiPropManager.updateProps()`, compute the tight screen-space bounding box of only visible obstacle bodies (factoring in dynamic camera zoom).
  - Assign this tight rectangle to `propLayer.filterArea`.
  - In open water with zero visible obstacles, decouple the filter completely (`this.propLayer.filters = null; this.propLayer.filterArea = null;`).
- **Visual Parity**: Obstacles retain 100% authentic volumetric normal mapping, Blinn-Phong specular glints, and 3D parallax depth, but the GPU only shades the obstacle footprint ($40,000\text{px}$ instead of $2,073,600\text{px}$, a $98\%$ reduction).

### Rule 3: Dynamic Whale Box Sizing
- **Rule**: Dynamic whale rasterization boxes must be tightly computed using spine node reach and tusk length, aligned to multiples of 32 for optimal GPU texture alignment.
- **Implementation**: Handled in `PixiEntityManager.calculateWhaleBoxSize(ent)`:
  - Level 1 Whales: $544 \times 544\text{px}$ ($1.18\text{ MB}$, down from $1.81\text{ MB}$, a $35\%$ reduction in PCIe/RAM bus transfer).
  - Level 20 Whales: $928 \times 928\text{px}$ (prevents edge clipping during sharp turns).
  - Boss Motherships: $1280 \times 1280\text{px}$.
  - Invalidation checks monitor both box size growth and dynamic DPR changes.

### Rule 4: Idle Static Entity Dirty Caching
- **Rule**: Unarmed naval mines and static mineral deposits must not re-render their Canvas 2D buffers or call `texture.update()` every frame.
- **Implementation**: Track `hasDrawnOnce`, `isDirty`, `isArmed`, and flash state. Only update when visual state changes.

### Rule 5: Zero-Allocation Inner Tick Loops & AABB Broadphase
- **Rule**: Never instantiate arrays, sets, iterators, or closures inside the 60 FPS update loops.
- **Implementation**:
  - Reusable static scratch arrays (`this._pruneScratch = []`, `this._seenEntities.clear()`).
  - Fast Manhattan/AABB delta distance rejections before computing `Math.hypot()` or square roots.
  - Offscreen fauna (ambient fish and crabs) bypass multi-agent Boids flocking and predator sensing outside the active camera frustum.

### Rule 6: Node.js Test Suite Environment Invariant
- **Rule**: In Node.js 21+ environments, `global.navigator` is a read-only getter on `globalThis`. Never mock using `global.navigator = ...`. Always use:
  ```javascript
  Object.defineProperty(global, 'navigator', {
      value: { ... },
      configurable: true,
      writable: true
  });
  ```

### Rule 7: Native WebGL Spine Batching & Tight-Rect Dirty Cropping
- **Rule**: Standard organic whales render via shared GPU spine meshes & baked part atlases (`PixiWhaleMeshRenderer`) with zero per-frame `texSubImage2D` bus transfers. Complex skins (Robos, Motherships, Zombies, Hatted, Dodgeball Jerseys, Tusk Decals) use tight union dirty rectangles around actual geometry bounds rather than wiping full transparent textures, and shielded whales use pooled `ADD`-blended radial glow sprites instead of per-whale blur FBO filters.
- **XP Orbs**: Batched in a single-draw-call `PIXI.ParticleContainer` atlas on WebGL scene graphs.

### Rule 8: Pre-Baked Soft Glow Stamps (Zero `ctx.shadowBlur`)
- **Rule**: Never call software Gaussian `ctx.shadowBlur > 0` inside 60 FPS Canvas 2D or raster-to-texture loops. Composite pre-baked radial glow stamps via `drawGlowStamp()` (`js/rendering/render_stamps.js`).

### Rule 9: Broadphase Sweep-and-Prune, Spatial Hashes & Dirty-Checked HUD
- **Rule**: Whale soft-body repulsion and tusk clashing use zero-alloc X-axis insertion sweep-and-prune (`js/collisions.js`). XP orb attraction, fauna tusk/push checks, and environmental kelp/grass/fish/crab proximity use pooled integer-keyed `FastSpatialHash` instances (`js/spatial_grid.js`). DOM HUD updates (`updateXpBarHUD`, `updateLeaderboard`) short-circuit cleanly via dirty state keys.
- **Modular Manifest**: Shared `js/script_manifest.js` keeps domain submodules (`300–600` lines typical) synchronized between `index.html` and all headless test harnesses.

---

## 3. Verified Performance Benchmarks (`tests/performance_suite.js`)

| Audit Test | Low-End Laptop Threshold | Achieved Performance | Status |
| :--- | :--- | :--- | :--- |
| **Audit 1: Hardware Detection & DPR Clamping** | Integrated/laptop detect & global 1.0 DPR clamp | Integrated/battery detected, Retina/desktop clamped to 1.0 | **PASS** |
| **Audit 2: FBO Scissoring & Bypass** | $< 0.1\text{M}$ pixels shaded / 0 in open water | Scissored bounding box active, 0 passes in open water | **PASS** |
| **Audit 3: Compact Texture Sizing** | Multiple of 32 ($\ge 540\text{px}$ Lv1, $\ge 800\text{px}$ Lv20) | Lv1: $544\text{px}$, Lv20: $928\text{px}$, Boss: $1280\text{px}$ | **PASS** |
| **Audit 4: GPU Texture Sharing & Dirty Cache** | Reused textures, 0 idle uploads | Shared shadow sprite, 0 uploads for idle mines/deposits | **PASS** |
| **Audit 5: Tusk Slipstream Ribbon Buffer** | 24-vertex cap, teardrop profile | Fixed vertex buffer, velocity scaling verified | **PASS** |
| **Audit 6: Spatial Hashing Repulsion** | $< 0.80\text{ms}$ per 100 frames | Zero-alloc spatial bubble hash verified | **PASS** |
| **Audit 7: 18-Whale Combat Render Budget** | $< 8.0\text{ms}$ average (Budget: $16.6\text{ms}$) | Measured in `tests/performance_suite.js` | **PASS** |
| **Audit 8: Zero-Allocation Frame Jitter** | $\sigma < 2.5\text{ms}$, heap growth $< 2\text{ MB}$ | **0.0 KB** 60-frame heap growth, $\sigma < 2.5\text{ms}$ | **PASS** |
| **Audit 9: Native WebGL Batching, Glow Stamps & Filter Bypass** | Native mesh eligibility, 0 `ctx.shadowBlur`, null idle FBO | Enforced automatically across hot modules | **PASS** |
