# Narwhale 1.4.4

> A modern overhaul, physics sandbox, and feature-rich recreation inspired by the classic web game *Narwhale.io*. Built with vanilla JavaScript and HTML5 Canvas.

---

## 🎮 Features

- **Tri-Faction System**:
  - **Organic**: Natural movement, dynamic healing, dorsal blowhole bubble emissions, articulated pectoral fins with hydrodynamic sweep physics.
  - **Robo**: Armored metallic plating, high-torque thrust, spark discharges upon critical damage, and Mothership escort/defense protocols.
  - **Zombie**: Undead swarm faction with custom viscera, permanent stump mutations, 15% post-dash slow penalty, and infectious combat mechanics.
- **Advanced Spine & Ragdoll Physics**:
  - Verlet-integrated multi-segment spine kinematics.
  - Full ragdoll decapitation and segment slicing with floor shadows, seabed impact silt bursts, and doubled friction.
  - Dynamic 3D depth illusion: shadow elevation curves that duck on reverse dashes and breach upward on lunges.
- **Intelligent AI Bots**:
  - **Predictive Leading**: Advanced bots calculate target velocity and lead their lunges.
  - **Directional Dash Buffers & Indicators**: Visual windup arrows at the tusk tip (white for organic, red for robos and zombies).
  - **Defensive Evasion**: Dynamic decision-making between forward lunges and reverse dash dodges.
  - **AI Difficulty Switch**: Toggle between Simple and Advanced AI modes in the game settings.
- **Fauna & Marine Ecosystem**:
  - Mutual circular collisions between schooling fish and scuttling crabs.
  - Silt disturbance simulation when carving sharp turns or initiating high-speed dashes.
- **Invisibility & Cosmetics**:
  - Custom hats and capes with wind-flutter physics.
  - "Invisible to NPCs" stealth toggle with 50% opacity.

---

## 🕹️ Controls

| Action | Control |
| :--- | :--- |
| **Steer / Aim** | Mouse Cursor |
| **Forward Dash / Lunge** | Left Mouse Button (LMB) / Spacebar |
| **Reverse Dash / Backwards Evasion** | Right Mouse Button (RMB) |
| **Options & Debug Menu** | `O` key |

---

## 🚀 Running the Game Locally

Simply open [`index.html`](index.html) in any modern web browser:

```bash
# Or serve with any static HTTP server:
npx serve .
```

---

## 🧪 Automated Testing & Benchmark

The project includes an automated regression test suite covering all physics, AI, rendering, and gameplay mechanics:

```bash
# Run the 66-check regression suite
npm test

# Run the 60-frame Canvas 2D render benchmark (< 16.6ms target budget)
npm run benchmark
```

---

## 🌐 Deploying to GitHub Pages

1. Push this repository to GitHub.
2. Navigate to **Settings** → **Pages**.
3. Under **Build and deployment**, choose:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` / `/ (root)`
4. Click **Save**. Your game will be live and playable at `https://<your-username>.github.io/<repo-name>/`.

---

## 📜 Disclaimer & Credits

*This project is an open-source fan recreation and modern overhaul inspired by the classic web game Narwhale.io. Created for educational, research, and non-commercial purposes.*
