# Project Plan & Status — Wild West Atmospheric 3D Sandbox

> **Purpose:** Living source of truth for what is already built and what comes next.  
> Update this file at the end of focused build chats before running `git push`, so any new chat (on any PC) can pick up immediately.

---

## 1. Current Status — What's Built So Far

**Prototype Stage:** Playable **40 km × 25 km Multi-Biome Chunked Streaming Frontier Sandbox (Seed `#1865`)** with full **Character/Horse Creation**, **Eastern Outfitting Economy**, **Survival & Permadeath**, **Campfires**, **12 Specific Gold Panning Claims**, **Drivable Wagons**, **Living Off-Screen & Hydrated 3D NPC Simulation**, and **Procedural Web Audio**, running on **Vite 6 + Three.js (`^0.170.0`)**.

### Existing File Map & Implemented Features

- **Project Setup & Core Loop**
  - `package.json` & `vite.config.js`: Vite ES2022 build (`npm run dev`, `npm run build`, `npm run preview`), `base: './'` for static/OpenGame.io hosting.
  - `index.html`: Fullscreen WebGL container, Survival Vitals HUD, Quick-Use Hotbar (`1`–`5`), Gold Panning Swirl-and-Sift bar, Satchel (`I`), Provisions/Assayer & Campfire modals, Permadeath Epitaph overlay, 3D/2D Topographic Map modal (`M`), Developer Mode panel (`F`), and Three.js CDN importmap fallback.
  - `src/main.js`: WebGLRenderer (`ACESFilmicToneMapping`, `PCFSoftShadowMap`), 68° FOV camera (`far = 1450`), shared world registries, and main `requestAnimationFrame` update loop.
  - `src/config/worldConfig.js`: Macro world config (`40 km × 25 km`, 1 unit = 1 meter), settlement anchors, 12-minute real-time day cycle (`dayDurationSeconds: 720`), and Firewatch-inspired palette.

- **Multi-Biome Streaming World, Water, Flora & Atmosphere (`src/world/`)**
  - `macroWorld.js`: Deterministic `40 km × 25 km` macro terrain with 6 terrestrial biomes (*Eastern Seaboard*, *Rolling Borderlands*, *Northern Timberlands*, *Great Plains*, *Red-Rock Mesas & Badlands* with **Scarlet Gorge**, *Mountain Mining Ridges*), 7 natural lakes, 6 rivers, waterfalls, 3 Native American tribal territories + 6 villages, 20 settlements, and 10 exploration wonders.
  - `terrain.js`, `water.js`, `trees.js`, `vegetation.js`: Chunked multi-LOD streaming terrain (`128m` chunks with skirts & O(1) chunk colliders), zero-RTT stylized river/lake/ocean/waterfall shaders with GPU-animated mist, and instanced biome flora/cacti/boulders.
  - `lighting.js`: Custom GLSL sky dome, volumetric sunbeams, texel-snapped directional sun + moon crossfade, 4-tier 1865 night window curfews, interior ambient dimming, and fixed-budget virtual light pool (14 outdoor + 1 lazy shadow interior light) for steady 60 FPS.
  - `worldFeatures.js` & `src/world/village/`: 3 reusable settlement builders (`portCityLayout.js`, `railheadTownLayout.js`, `villageLayout.js`), procedural Canvas textures (`textures.js`), 19 street props (`streetProps.js`), enterable buildings & interior props (`buildingHelpers.js`, `easternArchitecture.js`, `interiorProps.js`), and static draw-call merging (`meshOptimizer.js`). Every Outfitter/Mercantile has both a 3D Tailor Wardrobe Rack (`outfitter_shop`) and a Brass-Scale Mercantile & Assayer Counter (`provisions_shop`).

- **Character Creator, Modular 3D Rig, Clothing, Hitboxes, Horse & Wagons (`src/character/`, `src/vehicles/`)**
  - `characterSchema.js` & `characterRig.js`: Serializable character trait schema + procedural stylized 3D humanoid rig with height/build morphs, heterochromia, 18 hairstyles, 14 facial hair styles, spring hair/beard physics with body collision, and `describeCharacterAppearance()` for the Witness system.
  - `hitboxes.js`: Multi-zone anatomical hitboxes (`Head/Neck`, `Chest Vitals`, `Abdomen/Pelvis`, `Arms/Legs`) with `evaluateBallisticImpact()` and toggleable wireframe overlay (`H`).
  - `clothingSchema.js` & `clothingBuilder.js`: 10 independent wearable slots (85+ garments, 12 outfit presets), horse-safe split riding cloth panels, clothing thermal insulation ratings, and full `retailPrice` economy (`CLOTHING_TEST_MODE_FREE = false`).
  - `horseSchema.js` & `horseRig.js`: Cosmetic starting horse customization with standardized fair stats (`E` mount/dismount, `E`/`Q` 5-gait cruise, `R` lead on 3D rope, `G` whistle).
  - `wagonSchema.js`, `wagonRig.js`, `wagonManager.js`: 4 complex interactable wagons (1-Horse Buckboard & Buggy, 2-Horse Prairie Schooner, 4-Horse Concord Stagecoach) with horse hitching/unhitching, driver & passenger seating (`B`/`X`), and coasting physics.

- **Survival, Economy, Campfires, Gold Panning & Permadeath (`src/survival/`, `src/ui/`)**
  - `itemCatalog.js`: Full 1865 item database — physical carry gear (**Canvas & Leather Trail Pack `$10`**, **Leather Gun Holster `$8`**, **Leather Shoulder Sling `$6`**, **Horse Saddle Scabbard `$12`**), food provisions, raw/cooked pork, brass canteen (refillable free at rivers/lakes/wells), campfire coffee, whiskey, bandages, apothecary tonic, flint & tinder camp kits, Iron Gold Pan (`$8`), Prospector's Trench Shovel (`$18`), 3 firearms & ammo, and 4 tiers of placer gold (`gold_flake`, `gold_dust`, `gold_nugget`, `motherlode_nugget`).
  - `survivalState.js`: Live **Health, Hunger, Thirst, Stamina, Biome/Diurnal/Clothing Body Temperature, Bleeding & Leg Limp**, empty-handed Eastern start (`$45.00` cash, 2 tiny pocket slots, no default guns/provisions), interchangeable **Player (0–1) & Horse (0–2) Trail Packs** (`+8` slots each), physical firearm carry locations (`handWeapon`, `holsterWeapon`, `slingWeapon`, `scabbardWeapon`), persistent owned clothing wardrobe, fall impact damage, `applyBallisticHit()` wired to `hitboxes.js`, frontier chronicle tracking, and **Permadeath (No Mercy)** Game Over trigger.
  - `gearModels.js`: Live-synced 3D procedural meshes rendering the **exact same Canvas & Leather Trail Pack** on the player's back (`characterRig.joints.chest`) and on the horse's Left/Right saddle flanks (`horseRig.joints.barrel`), plus a right-hip **Leather Holster** (with stowed Revolver), diagonal **Leather Shoulder Sling** (with slung Carbine/Shotgun offset cleanly outside any worn Trail Pack), and **Horse Leather Saddle Scabbard** (under right saddle fender with stowed Carbine/Shotgun).
  - `campfireSystem.js`: All world campfires + player-pitched wild campfires (`camp_kit`) provide passive warmth and open the **Campfire Modal (`E`)** to fry pork, brew coffee, rest 2 hours, or sleep until dawn.
  - `goldPanning.js`: **12 Curated Placer Gold Claims** anchored directly to real riverbanks & plunge pools from *Merrick Falls Plunge Bar* (starter claim ~220m NW of Port Merrick) to *Redwater High Motherlode* (far western mountains), each with 3D claim stakes, painted signboards, sluice boxes, glistening water glints, depletion/replenishment, generic river-bank trace panning, and `◈` markers on the Survey Map (`M`).
  - `outfitterShop.js`: Indoor 3D fitting room with free try-on, `OWNED` badges, live cart total, `Revert` unowned try-ons, `Buy & Wear`, and direct jump to the General Store counter.
  - `provisionsShop.js`: 4-tab Mercantile Counter (**Provisions & Tools**, **Gunsmith Counter**, **Sell Gold & Goods Assayer**, and **Westward Guide & Claims** sorted by live distance).
  - `survivalUI.js`: Bottom-left vitals HUD, Quick-Use Hotbar (`1`–`5` outside Dev Mode), Satchel Modal (`I`), Campfire Modal, rhythmic **Swirl & Sift Gold Panning minigame**, toast stack, crimson wound/bleeding vignette, and **Permadeath Epitaph Screen**.

- **Deliberate Calm-to-Tense Combat (`src/combat/`)**
  - `weaponCatalog.js`: Full ballistic, range-dropoff, spread, recoil, FOV, and reload specs for 3 iconic 1865 firearms:
    1. **1865 Frontier Revolver (`6`)** — Mid-range sidearm (6 chambers, `54°` ADS, deliberate single-action hammer cock, shell-by-shell interruptible reload).
    2. **Lever-Action Carbine Rifle (`7`)** — Long-range precision rifle (8-round tube, deep `36°` ADS zoom, lethal long-distance accuracy, lever-action cycle).
    3. **Double-Barrel Coach Shotgun (`8`)** — Short-range 12-gauge scattergun (2 barrels, 8 individually raycasted buckshot pellets per shot, heavy kick, break-action reload).
  - `weaponModels.js`: Procedural 3D low-poly walnut/blued-steel/brass firearm meshes with 3D star muzzle flashes, moving cylinder/lever/break-action barrel pivots, 1st-person iron-sight viewmodels, and 3rd-person character hand mounting + aiming poses (`characterRig.setAimingPose`).
  - `combatAudio.js`: Distinct multi-layered Web Audio synthesis for every gun (Revolver canyon crack, Carbine supersonic whip-crack + rolling valley echo + lever `ka-clack`, Shotgun sub-bass percussion cannon boom + break-action hinge/latch), ricochets, flesh hits, dry-fire clicks, and **Audio Whiplash** (ducking peaceful ambient wind/wildlife + subtle combat/wounded heartbeat).
  - `combatSystem.js` & `combatUI.js`: Cover-aware raycasts (walls, boulders, wagons & terrain block both player and enemy shots!), anatomical hitbox hits (`hitboxes.js`) against hydrated NPCs, permanent zero-recompile muzzle-flash `PointLight`, pooled gunsmoke clouds, bullet tracers & impact bursts, dynamic crosshairs (cross / precision / shotgun spread circle), hit-marker feedback, bottom-right ammo/pip card, hostile Outlaw firefights & fleeing civilians in `npcHydrator.js`, and a **Test Outlaw Ambush** button in the Dev Panel (`F`).

- **Living Frontier NPC Simulation & Livelihoods (`src/npc/`, `src/livelihoods/`)**
  - `npcRegistry.js`, `npcRoutes.js`, `npcSchedules.js`, `npcSocial.js`, `npcWorldSim.js`, `npcAppearance.js`, `npcHydrator.js`, `npcNavGraph.js`, `npcDialogue.js`: Off-screen simulation of settlers, staging & migrating caravans (with rideable/drivable Prairie Schooners and allied guard defense), Native patrols, cowboys, miners, marshal posses, outlaw bands, steamship arrivals, regional rumors, context-aware town vs. wilderness firearm reactions, and pooled 3D NPC hydration with interactive choice dialogue (`E`).
  - `src/livelihoods/contractSystem.js`: Simple contract & loaner-gear system supporting flexible Caravan roles (**Guard** with trail rations + loaner rifle/ammo, **Driver** with rations + Prairie Schooner reins, **Tag Along / Passenger** with rations & wagon bed ride), beginner town **Courier Dispatches**, HUD contract badge, Topo Map destination markers, and Witness/Rumor consequences for deserting with loaned firearms.

- **Procedural Web Audio (`src/audio/`)**
  - `soundEngine.js`, `biomeAmbience.js`, `foleySFX.js`, `audioManager.js`: Zero-asset Web Audio synthesizer covering biome wind/surf/waterfalls/fire ambience, footsteps/hooves/wagon creaks/horse whistle, coin clinks, gold panning splashes/chimes, food/drink/campfire foley, hurt thuds, and mute toggle (`N`).

---

## 2. Roadmap — Next Steps

Target: Complete, polished playable loop compliant with **OpenGame Jam #1** (deadline **Dec 18, 2026**).

### Milestone 1 — Multi-Biome Map Generation & World Streaming (`src/world/`) — COMPLETE
### Milestone 2 — Character Creator, Hitboxes, Hair Physics, Clothing, Horse & Wagons (`src/character/`, `src/vehicles/`) — COMPLETE
### Milestone 3 — Survival, Eastern Outfitting Economy, Campfires, Gold Panning & Permadeath (`src/survival/`, `src/ui/`) — COMPLETE
- [x] Player vitals (Health, Hunger, Thirst, Stamina, Biome/Clothing Temperature, Bleeding, Limp) + **Permadeath Epitaph** wired to `hitboxes.js` & fall impacts.
- [x] Outfitter Clothing Shops switched from Free Test Mode to real cash & persistent wardrobe ownership.
- [x] General Store Provisions, Gunsmith Counter & Brass-Scale Gold Assayer across all settlements (`$45.00` Eastern start).
- [x] Campfire cooking, coffee brewing, resting & wild campfire pitching (`camp_kit`), plus free fresh-water canteen refilling.
- [x] **Gold Panning** livelihood with 12 specific 3D river/waterfall claims, `◈` Topo Map markers, and rhythmic Swirl & Sift minigame.

### Milestone 4 — Deliberate Calm-to-Tense Combat (`src/combat/`) — COMPLETE
- [x] 3 iconic 1865 firearms (**Frontier Revolver**, **Lever-Action Carbine Rifle**, **Double-Barrel Coach Shotgun**) with 1st-person iron-sight viewmodels, 3rd-person hand models, aiming poses, and distinct procedural Web Audio signatures.
- [x] Aiming FOV tighten (`54°` / `36°` / `58°`), physical recoil kick, zero-recompile muzzle flash `PointLight`, pooled gunsmoke & bullet tracers, and deliberate shell-by-shell / break-action reloads (`R`).
- [x] Cover-aware ballistic raycasts wired into `hitboxes.js` (`evaluateBallisticImpact`) on hydrated NPCs & player, **Audio Whiplash** ambient ducking + heartbeat, fleeing civilians, hostile Outlaw Band firefights, and Dev Panel **Test Outlaw Ambush**.

### Milestone 5 — Signature Witness System, Economy Tuning & Expanded Livelihoods (`src/npc/`, `src/livelihoods/`) — NEXT UP
- [x] Deliberate firearm handling overhaul: relaxed lowered/across-chest carry poses, realistic holster/sling/scabbard draw times, and Right-Click aim-to-shoot gating paired with town vs. wilderness vs. direct-aim NPC reactions.
- [x] **Caravan Mustering, Flexible Roles & Simple Contract System (`src/livelihoods/contractSystem.js`):** Staging caravans with leader-scheduled clock departure times, slowest-horse caravan speeds, nighttime trail camping (with 3D campfires, skipped by hurried Gold Express runs), autonomous trail merchant convoys, Guard/Driver/Passenger roles, Merchant Freight contracts (with `$14` wagon rental downpayments), Stable-to-Stable Horse Deliveries, HUD tracker, and Topo Map markers.
- [x] **Horse Breeds, Stamina, Per-Wagon Cargo & Finite Stable Economy (`src/livelihoods/stableSystem.js`, `src/ui/stableShop.js`):** Breed-based horse speed & stamina (exact base in Character Creator, randomized in world/stables), live horse stamina drain/recovery, `isOwned`/`isRented` tags, unlimited Trail Packs loaded into owned/rented wagons via Satchel (`I`), removed static test wagons, finite per-town Livery Stables with 3D corral hydration, multi-horse daisy-chain leading with 3D ropes, and autonomous stable-to-stable/NPC trading.
- [x] **Signature Witness, Carried News, Disguises, Barber Shops, Live Holdups & Weapon Draw Animations (`src/npc/npcMemory.js`, `src/npc/npcWorldSim.js`, `src/npc/npcHydrator.js`, `src/npc/npcDialogue.js`, `src/ui/barberShop.js`):**
  - Garment `hides` attributes in `clothingSchema.js` (masks conceal beard/lower-face/scars, tinted specs hide eyes, hats hide hair crown/hair, bulky ponchos/dusters/mantles conceal build/shirt/vest) displayed in Outfitters & factored into `describeCharacterAppearance()` and weighted trait matching.
  - Physically carried regional news & witness reports (`settlementNews`, `groupNews`, `carriedReportIds`) that travel town-to-town via caravans, travelers, and Marshal posses rather than being globally known immediately.
  - Strict NPC forward FOV cone + unobstructed wall/boulder/terrain line-of-sight (`canNpcSeePlayer`, `hasUnobstructedLineOfSight`) with shout/callout turning propagation, witness escape windows, Marshal wanted confrontations (Pay Bounty / Bluff / Fight), and interactive Wanted & Frontier Notice Boards (`wanted_board`).
  - Expanded crimes: horse theft from town corrals (`[T]`), livery/caravan wagon theft & hijacking (`[T]`/`[B]`), live gunpoint holdups (`[C]` freezes victims nervously with hands-up poses instead of instant-drawing, `[E]` to demand cash), assault/murder (with self-defense exemption), and fixed loaner-rifle desertion reports.
  - Visible weapon draw/holster animations (`characterRig.setDrawPose`, `setHandsUpPose`) + realistic NPC draw delays (`drawState: holstered → drawing → ready`) synchronized with physical hip holsters and back slings for both player and NPCs.
  - Location-restricted grooming: enterable 3D **Barber & Shaving Parlors** (with barber poles & chairs in Port Cities, Railhead Towns, and Frontier Villages via `barberShop.js`) plus **Frontier Bowie Knife (`hunting_knife`, `$6`)** for crude rough shaves/hack-trims at campfires or from the Satchel.
- [ ] **Economy & Starting Gear Balance Pass:** Tune starting cash, weapon purchase gating, and frontier reward pacing.
- [x] **Herds, Herding, Cowboy AI, Wild Horses, Non-Wild Horse AI, Hitching Posts & Lasso (`src/herds/`, `src/npc/`, `src/livelihoods/`, `src/controls/`):**
  - **Finite Macro Herds & Natural Breeding (`src/herds/herdWorldSim.js`, `src/herds/animalSchema.js`, `src/herds/animalRig.js`):** Finite world herds of **Wild Plains Buffalo** (8 herds, huntable/unbrandable), **Wild Maverick Longhorn Cattle** (7 unbranded gatherable herds), **Ranch/Cowboy Longhorn Drives** (4 branded herds merged 1-to-1 with `GROUP_KIND.COWBOYS`), and **Wild Mustang Bands** (6 wild horse bands reusing `horseSchema.js`/`horseRig.js`). Organic male+female breeding produces calves/foals up to finite caps.
  - **Individual Animal Variation & Contagious Stampedes (`src/herds/herdHydrator.js`):** Cattle vary by coat/pattern (10 coats), horn span, gender (`bull`/`cow`/`steer`), and individual `skittishness`, `boldness`, & `aggression`. Fear radiates contagiously between herd-mates scaled by `skittishness` so scares can trigger 1–2 partial strays OR cascade into a full stampede, while bold head can break off on their own and ornery bulls/buffalo can charge & trample.
  - **Dedicated Open-Plains Routes & Smooth Gradual Turning (`src/npc/npcRoutes.js`, `src/npc/npcHydrator.js`):** Chaikin curve smoothing + ±32m lookahead chord headings + capped turn-rate steering give both **caravan wagons** and **unmarked open-plains cowboy cattle drives** gradual turns, plus continuous parametric circular orbiting when cowboys circle/camp around grazing herds.
  - **Cowboy AI, Hiring Anywhere, Prestige & Zero-Pause Mounted Crew Orders (`src/npc/npcHydrator.js`, `src/npc/npcDialogue.js`, `src/ui/hud.js`):** Hire any eligible free NPC (in town or on the trail) as a mounted cowboy; crew workload scales by cowboy toughness (`nerve`) with complaints & stray risk if overloaded; `[Z]` + `[1–4]` non-blocking mounted Crew Orders with 46m reticle look-at targeting of individual cowboys (`Go / Stay / Fetch Stray / Follow`) or strays; mounted `[G]` Drover's Whoop; Cattle Drive Contracts with mid-drive **Rustler Ambushes** (`contractSystem.js`) and Hired Hand mode on NPC drives.
  - **Hemp Lariat / Lasso (`[L]` Throw/Release, `[K]` Hard Yank), Branding & Wild Horse Taming:** Gentle leading calms wild horses & leads cattle near campfires/stockyards for branding (`branding_iron`), while `[K]` Hard Yank attempts to trip & subdue charging/fleeing cattle (`state = 'tripped'`) and slightly angers calm cattle/horses; `[T]` starts a 3-beat Wild Horse Break-In rhythm bar that transfers the exact horse into `stableSystem`.
  - **Living Non-Wild Horse Paddock AI & Town Hitching Posts (`src/livelihoods/stableSystem.js`, `src/world/village/`, `src/controls/playerController.js`):** Stable corral horses autonomously wander, turn smoothly, separate from neighbors, and dip heads to graze; idle player horses graze naturally; all town hitching posts are interactive so players can tie horses (`[T]` while leading / `[R]` mounted) with a 3D tether rope.

### Milestone 6 — Jam Polish, Performance & Deployment (Final 3–4 Days)
- [x] **Bridge Fall-Through Fix & River Current Physics (`macroWorld.js`, `worldFeatures.js`, `easternArchitecture.js`, `villageLayout.js`, `playerController.js`, `npcHydrator.js`, `main.js`):** Tagged all bridge decks & ramps (`isBridge: true`) so `sampleSupportY` always honors bridges above deep riverbeds and caravans narrow into a bridge-safe column; added downstream `flowDirX/Z` to `queryRiversAt` and depth/speed-scaled river current displacement + wading drag for walking, horses, and wagons (skipped on bridges/lakes).
- [x] **Unified Mercantile & Clothing Shop GUI (`provisionsShop.js`, `outfitterShop.js`, `index.html`):** Promoted `🧥 Clothing & Outfitter ↗` into the main Mercantile tab bar + Provisions callout banner, organized store items into clear subsections, and added a 4-department switcher strip (`Clothing | Provisions | Gunsmith | Sell Gold`) inside the 3D Fitting Room.
- [x] **Permadeath-Safe LocalStorage Run Cache (`src/survival/saveCache.js`, `characterCreator.js`, `survivalState.js`, `combatSystem.js`, `main.js`):** Auto-caches live runs (character/horse traits, position, vitals, inventory, carry rigs, chambers, wardrobe, world clock & chronicle) every 5s and on tab hide/close, with a `▶ Resume Journey` card in Character Creation and instant cache wipe on Permadeath.
- [x] **Onboarding, Controls Sheet, Pause Settings & Atmosphere Polish (`hud.js`, `survivalUI.js`, `playerController.js`, `index.html`):** Port Merrick first-time onboarding cues, `?`/`Esc` Controls Cheat Sheet & Settings overlay (Mouse Sensitivity, Master Audio Volume, `High / Balanced / Performance` Graphics Quality presets, `Step Back to Nearest Trail` unstuck button, Manual Save), `Shift+F`/`F2` Dev Mode guardrail, First-Visit Location & Wonder Discovery Banner, frost/heat/dehydration screen-edge cues, campfire rest flavor lines, Witness Standing summary in Satchel (`I`), and expanded Permadeath Epitaph stats.
- [ ] Final steady 60 FPS pass across settlements, rivers, and NPC crowds.
- [ ] `npm run build` verification & OpenGame.io deployment via `@opengamehq/cli`.

---

## 3. Handoff Notes for Future Chats
- **Controls Convention:** Outside Dev Mode (`Shift+F` / `F2`), `1`–`3` draw firearms (`Holster`/`Back`/`Scabbard`), `X` stows, `C` calls holdup, `L`/`K` throw/yank Lasso, `Z` opens zero-pause Crew Orders (`1–4`), `G` whistles horse on foot or does Drover's Whoop while mounted, `T` mounts/hitches/breaks wild horses/steals, `R` leads/ties/reloads, `4`–`8` quick-use provisions, `I` opens Satchel, `M` opens the Topo Map, and `?`/`Esc` opens the Controls Cheat Sheet & Settings.
- **Next Recommended Chat Focus:** **Advanced First Aid / Additional Small Systems, Economy Balance Pass & OpenGame.io Deployment**.
