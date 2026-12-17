# Tusks

> A 2D physics sandbox game where you play as a narwhal — built with vanilla JavaScript, PixiJS WebGL, Verlet kinematics, and Rapier2D physics. Inspired by and based on the classic web game *Narwhale.io*, with AI-assisted development.

---

## 🎮 2D Physics Sandbox & Features

- **2D Physics Sandbox Core**:
  - **Verlet Multi-Segment Spine Kinematics**: Fluid, articulated narwhal bodies whose turn radius, mass, density, and impact knockback scale dynamically with size and segments.
  - **Rapier2D Tethers & Projectiles**: Rigid physics simulation for harpoon tethers, dodgeballs, naval mines, and obstacle deflection.
  - **Ragdoll Slicing & Decapitation**: Momentum-driven tusk strikes sever body segments into physical ragdolls with seabed impacts, silt bursts, and dynamic elevation curves.
  - **Hydrodynamic Fin & Depth Physics**: Pectoral fin sweep physics and dynamic Z-elevation curves that duck on reverse dashes and breach upward on lunges.
- **Game Modes**:
  - **FFA** (Free For All), **TDM** (Team Deathmatch), **Harvest** (defend mineral nodes against robotic harvesters), **Infection**, and **Dodgeball**.
- **Tri-Faction System**:
  - **Organic**: Natural movement, dynamic healing, dorsal blowhole bubble emissions, and articulated pectoral fins.
  - **Robo**: Armored metallic plating, high-torque thruster fuel, spark discharges, harpoon tether units, and Mothership escort protocols.
  - **Zombie**: Undead swarm faction with custom viscera, stump mutations, and infectious combat mechanics.
- **Intelligent AI & Marine Ecosystem**:
  - Predictive dash leading, defensive evasion, armed mine evacuation, schooling fish, scuttling crabs, and destructible/deflecting sea obstacles.
- **Pure PixiJS WebGL Rendering**:
  - Custom volumetric shading, continuous plasma dissolve shaders, procedural GPU textures, and zero-allocation update loops.

---

## 🕹️ Controls

| Action | Control |
| :--- | :--- |
| **Steer / Aim** | Mouse Cursor |
| **Forward Dash / Lunge** | Left Mouse Button (LMB) / Spacebar |
| **Reverse Dash / Backwards Evasion** | Right Mouse Button (RMB) |
| **Options & Debug Menu** | `O` key |

---

## 🚀 Play & Run Locally

- **Live on GitHub Pages**: `https://enissay720.github.io/Tusks/`
- **Run Locally**: Open [`index.html`](index.html) in a WebGL-capable browser or serve via HTTP:

```bash
npx serve .
```

---

## 🧪 Automated Testing & Benchmarks

```bash
# Run the full test orchestrator (unit, regression, PixiJS parity, and performance)
npm run test:all

# Run the concise regression suite
npm test

# Run the low-end performance & memory audit
npm run test:perf
```

---

## 📜 Attribution & Credits

- **Inspiration**: Based on and inspired by the classic browser game *Narwhale.io*.
- **AI-Assisted Development**: Built with AI-assisted coding, shader authoring, optimization, and test-suite development.
- **License**: [MIT License](LICENSE)
