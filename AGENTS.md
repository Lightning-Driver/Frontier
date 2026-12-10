# Project Rules & Design Bible — Wild West Atmospheric 3D Sandbox

This file is automatically loaded in every chat for this workspace. Keep it concise and up to date as architectural decisions are locked in.

---

## 1. Core Game Vision
- **Concept:** A 3D stylized atmospheric **adventure / exploration / survival sandbox** set in the Old Wild West.
- **No Set Storyline:** Emergent gameplay—players explore, learn systems, and become whatever they want (explorer, trader, miner, cattle herder, outlaw, bounty hunter, faction ally/rival, settlement leader).
- **Opening Loop:**
  1. **Character Creator:** Customize gender, build/height, skin tone, hair, facial hair, hat, and clothing.
  2. **Start in the East:** Begin with limited cash to buy basic essentials (food, water, gear, weapon/horse).
  3. **Venture West:** Ride out solo or join a caravan into a vast frontier.
- **Permadeath (No Mercy):** If the player dies, it is permanent Game Over—no respawning.
- **Long-Term Mechanics (Build Incrementally):** Modular character identity, NPC witness/description wanted system, vast frontier biomes, camping & survival, gold mining, cow herding, gangs, Native American factions (ally or fight), settlement takeovers, and optional multiplayer.

---

## 2. Differentiation from *Red Dead Redemption*
To maximize **Creativity** and avoid feeling like an RDR clone:
- **Stylized Atmospheric 3D, Not Photorealism:** Prioritize bold silhouettes, warm/dramatic palettes, fog, and lighting (e.g., *Firewatch* / *Journey* energy) over realistic textures.
- **Calm Awe -> Sudden Permadeath Tension:** Most of the game is quiet, expansive, and meditative. Danger hits hard through contrast and permanent stakes rather than nonstop action.
- **Signature Mechanic — Identity & Witness Descriptions:**
  - NPCs do **not** magically recognize the player or know their bounty.
  - Crimes generate **physical descriptions** (e.g., build, hair, beard, hat, coat color) that spread regionally.
  - Changing appearance (shaving, new hat/coat) or riding to distant territories where word hasn't traveled affects recognition.
  - The same modular character trait data powers **multiplayer player identification**.

---

## 3. Art Direction, Atmosphere & Audio
- **Engine:** **Three.js** (web-first, desktop browser target).
- **Atmospheric 3D Techniques:**
  - `THREE.FogExp2` for aerial perspective, layered distant mesas, and hiding draw-distance edges.
  - Dynamic day/night sky + sun (`DirectionalLight` + `HemisphereLight`) with warm local `PointLight`s (campfires, lanterns, town windows).
  - `THREE.InstancedMesh` for rocks, sagebrush, grass, and cacti to keep draw calls low.
  - Particle effects (`THREE.Points` / sprites) for drifting dust, campfire embers, and gunsmoke; optional subtle bloom.
- **Calm-to-Tense Shift (Gunfights & Ambush):**
  - **Audio Whiplash:** Drop peaceful ambient wind/hooves into muffled silence/heartbeat, sharp echoing shots, ricochets, and tactile reloads.
  - **Environmental Warnings:** Distant horizon dust clouds, scattering birds, or campfire smoke telegraph danger early.
  - **Camera & Visuals:** Wide FOV for exploration; tightened FOV when aiming, recoil kick, wound vignette, and muzzle flashes illuminating dusty/night scenes.
  - **Deliberate Combat:** Slow, high-stakes reloads, limited ammo, and meaningful cover behind boulders/wagons.
- **Zero-Cost, Procedural-First Assets:**
  - Build modular low-poly 3D characters, horses, wagons, buildings, terrain, and props directly in Three.js code.
  - Store character appearance as structured trait data (`{ gender, build, skinTone, hair, beard, hat, coatColor, ... }`).
  - Use procedural Canvas/SVG textures, vertex coloring, and Web Audio API synthesized SFX. Only add external free CC0 `.glb` assets if truly needed.

---

## 4. OpenGame.io Jam #1 Rules & Constraints
All development must stay strictly compliant with **OpenGame Jam #1** (`opengame.io`):
- **Timeline:** Nov 18 – Dec 18, 2026 (all game work built within the jam window).
- **Browser-Only & Frictionless:** Must run directly in a **desktop web browser** with **nothing to install** and **no mandatory sign-in** required to play.
- **Hosting:** Deployed directly to `opengame.io` (supports `@opengamehq/cli`). Keep initial load fast and assets lightweight.
- **Eligibility:** Solo creator (18+), max 2 submissions.
- **AI Policy:** AI-assisted code, 3D/2D art, and audio are fully permitted.
- **Theme & Genre:** No fixed theme; choose 1 of 10 genre tracks (target **Action & Adventure**, **Shooter & Survival**, or **Party, Social & Sandbox**).
- **Judging Criteria (Design & Polish Priorities):**
  1. **Creativity:** Emphasize the calm-to-tense frontier vibe, permadeath stakes, and NPC description/disguise system.
  2. **Depth:** Prefer fewer, tightly integrated systems over many half-baked features.
  3. **Fun / Playability:** Smooth controls, clear onboarding in the East, and immediate playability.
  4. **Performance:** Target steady 60 FPS in desktop browsers (instancing, LOD/chunking, low GC churn).
  5. **Visual Fidelity:** Cohesive lighting, color harmony, fog, and readable silhouettes.

---

## 5. Multi-Chat Workflow & Engineering Standards
- **Scoped Chats:** This project uses multiple focused chats to minimize token usage. Keep code modular (e.g., `src/world/`, `src/character/`, `src/survival/`, `src/npc/`, `src/combat/`, `src/audio/`, `src/ui/`) so each chat only needs to read relevant files.
- **Vertical Slice First:** Prioritize a complete, playable, polished core loop (Character Creator -> Eastern Outfitting -> Atmospheric Frontier Exploration & Survival -> Core Livelihood + Witness/Danger Loop -> Permadeath) before expanding to secondary mechanics or multiplayer.
- **Clean Architecture:** Keep game state, character trait schemas, and rendering decoupled so multiplayer sync and NPC witness matching can plug cleanly into shared data structures.
