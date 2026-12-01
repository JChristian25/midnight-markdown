<img src="assets/icon.svg" width="64" height="64" alt="">

# Midnight Markdown

You are the last employee caught inside **Puregold Branch #13** after closing. Arrive outside the midnight storefront, dodge through coherent architectural supermarket departments with a raycasted flashlight beam, warp across **6 Store Floors** through Escalator Portals, ride **Kill Streak Fever** overdrives & magnetic floor powerups, survive escalating Backrooms anomalies past `06:00 AM`, and evolve weapons into **Tier 3 Relics** via **Checkout Roulette** powered by **Phaser 4 (`4.2.1`)**.

## Setup & Commands

Use `pnpm`:

```bash
pnpm install --allow-build esbuild
pnpm dev
```

Additional commands:

```bash
pnpm test     # Run Vitest unit tests (raycast light, enemies, Tier 3 evolutions, state & arena)
pnpm build    # Build production static bundle into dist/
pnpm preview  # Preview the production build locally
```

## Controls & Mechanics

- **Move:** `WASD` or `Arrow Keys` (or floating **Virtual Thumbstick** on touch devices) through infinite `16×16` (`640×640px`) architectural store chunks (Checkout Banks, Grocery Aisles, Fresh Market Plazas, Deli & Bakery Courts, Freezer Corridors, Wholesale Bays, and Promo Atriums)
- **Aim & Flashlight:** Move your pointer to sweep the raycasted flashlight cone behind shelves (`[M]` toggles the Aisle Radar Map)
- **Emergency Flash Dash (`Space` / `Shift` / HUD Pill):** Rapid directional dash with brief invulnerability and a 360° blinding strobe flare that stuns nearby stock and petrifies **Weeping Mannequins**
- **Kill Streak Fever Overdrive, Crits & Magnetic Pickups:** Chain defeats to climb from `HOT STREAK` to **HYPER MARKDOWN FEVER (`35+`)** (`+30%` fire rate, `+20%` speed, `+40%` crit chance, full-map loot magnet vacuum), trigger critical hits (`1.75×` pop-scale gold crits & micro hit-stop), and snag dropped **Suki Magnets**, **Fever Cores**, **First Aid Kits**, **Turbo Cells**, XP gems, and register coins
- **5 Weapons & Tier 3 Relic Evolutions:** Attack automatically during combat; evolve any **Tier 2** weapon paired with its matching passive skill into a **Tier 3 Relic (+35% DMG & Awakened Form)**:
  - **Shopping Cart → Reinforced Cart → Forklift Juggernaut** (`+ Heavy Bumper`): Wide arc knockback with 3-deep domino chain smashes and shockwave push.
  - **Pricing Gun → Rapid Tagger → Hyper-Markdown Gatling** (`+ Overtime Espresso`): 5-round high-velocity piercing burst that ricochets to nearby foes.
  - **Floor Mop → Turbo Floor Buffer → Industrial Wax Vortex** (`+ Express Lane`): 360° spin that pulls outer foes inward and leaves electrified soapy puddles.
  - **Barcode Scanner → Overclocked Prism → Checkout Deathray** (`+ Barcode Overclock`): 5-beam wide crimson-gold piercing laser fan across aisles.
  - **Can Launcher → Mega Case Mortar → Pallet Nuke Barrage** (`+ Clearance Pulse`): Lobbed clearance mortar blasting large areas and scattering 5 explosive mini-bombs.
- **Night-Shift Enemies & Floor Threats:**
  - **All Floors:** *Expired Can* (beam-avoiding flanker), *Spoiled Soda* (telegraphed red fizz charger), *Swollen Frozen Meal* (armored tray, drops Supply Chests), *Weeping Mannequin* (petrifies solid inside your unobstructed flashlight cone, sprints in darkness), and *Spill Spitter* (ranged mop horror lobbing toxic acid puddles).
  - **Floor-Exclusive Horrors:** *Sub-Zero Crawler* (`B1 Cold Storage`, chilling bite), *Crated Hauler* (`2F Bulk Stockroom`, high Supply Chest drop chance), *Deli Fryer Imp* (`3F Deli & Bakery`, volatile grease explosion on defeat), *Wet-Market Slinker* (`GF Fresh & Wet Market`, slick puddle ambush), and *Receipt Wraith* (`4F Suki Wholesale Bay`, armored credit phantom).
- **Checkout Roulette Draft:** Opens automatically on XP Level-Up, Mini-Boss Jackpots, Supply Chest jackpots, or by clicking **SPIN (`40 cr`)** in the HUD without covering the arena (staggered slot-reel lock-in + protective golden exit shockwave). Press `1`, `2`, `3` to claim an upgrade or `R` to reroll (`15 cr`).
- **Store Floor Portals & Supply Chests:** Open glowing **Supply Chests** down dark aisles for free heals, credits, or jackpot rolls, and step onto **Escalator Portals** (`+25 cr`, `+20 HP`) to warp across **1F Main Market**, **B1 Cold Storage**, **2F Bulk Stockroom**, **3F Deli & Bakery**, **GF Fresh & Wet Market**, and **4F Suki Wholesale Bay**.
- **Milestone Mini-Bosses & Time Loop Anomalies:** Face **Pallet Golem** (`35s`), **Soda Baron** (`80s`), and **Freezer King** (`130s`, then repeating every `+55s`). Surviving to `06:00 AM` (`108s`) triggers a slow-freeze-rewind **Time Loop** distortion that deepens the store's **Backrooms Eerie Tier (`L0–L4`)**.
- **Shift Log, Bestiary & Permanent Perks:** Track your last 10 runs, personal bests, discovered threats (`11` entries), and Relic Recipes in **Shift Log & Bestiary** on the Main Menu; spend **Shift Stamps (`★`)** in **Permanent Perks** (with free **Refund All** respec).
- **Pause & Debug Toolkit:** Press `ESC` (or `|| ESC`) to pause physics & timers, view build/Relic progress, and tune BGM/SFX sliders. Press `F9` / `` ` `` (or append `?debug=1` to the URL) to expand the collapsible Debug & Cutscene Sidebar.
- **Audio & Music:** Bundled CC0 background tracks (`bgm_menu.mp3`, `bgm_combat.mp3`, `bgm_boss.mp3`) and spatialized CC0 Kenney + synthesized sound effects with independent toggles and volume sliders.

## Architecture & Assets

- **Modular Phaser 4 Scene (`src/game/ArenaScene.js` + `src/game/arena/`):** Split cleanly into `constants.js`, `worldStreamer.js`, `lightingRenderer.js`, `cutsceneDirector.js`, `weaponSystem.js`, `enemySystem.js`, `pickupSystem.js`, and `vfxSystem.js`.
- **Phaser 4 Agentic Skills:** Official skills from [`phaserjs/phaser`](https://github.com/phaserjs/phaser/tree/master/skills) are installed in [`.agents/skills/`](.agents/skills/) and referenced in [`AGENTS.md`](AGENTS.md).
- **Audio & Sprites:** CC0 1.0 Kenney SFX/sprites, CC0 OpenGameArt BGM tracks (Joth & Juhani Junkala), and custom supermarket enemy/weapon/boss/portal sprites live under `public/assets/` (attributed in [`public/assets/CREDITS.md`](public/assets/CREDITS.md)).

## PoC Scope & Limitations

- Frontend-only browser game with no backend APIs or SQL; active shift state stays in memory while Shift Stamps, Permanent Upgrades, Shift History, Bestiary discoveries, and audio preferences save locally in `localStorage`.
- Supermarket floor patterns, fixtures (`shelf_*`), and Phase 11 procedural enemies (`weeping_mannequin`, `spill_spitter`, floor-exclusive horrors) are generated procedurally while core characters, starter enemies, mini-bosses, weapons, escalator portals, FX, icons, and 29 audio tracks/SFX use bundled PNG/OGG/WAV/MP3 assets.
