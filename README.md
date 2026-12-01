<img src="assets/icon.svg" width="64" height="64" alt="">

# Midnight Markdown

You are the last employee in an endless midnight supermarket after closing. Explore an infinite procedurally generated store, warp between themed Store Floors through Escalator Portals, survive scaling milestone Mini-Bosses, and power up mid-shift with a compact Checkout Roulette slot-machine draft powered by **Phaser 4 (`4.2.1`)**.

## Setup & Commands

Use `pnpm`:

```bash
pnpm install --allow-build esbuild
pnpm dev
```

Additional commands:

```bash
pnpm test     # Run Vitest unit tests (infinite chunks, combat, slot draft & state machine)
pnpm build    # Build production static bundle into dist/
pnpm preview  # Preview the production build locally
```

## Controls & Mechanics

- **Move:** `WASD` or `Arrow Keys` through infinite `16×16` (`640×640px`) procedural store chunks streamed dynamically around you
- **Weapons:** Attack automatically during combat
  - **Shopping Cart → Reinforced Cart:** Knocks back nearby enemies in front of you; at Tier 2, knocked-back enemies smash into enemies behind them (Domino hits).
  - **Pricing Gun → Rapid Tagger:** Auto-fires a price tag at the nearest enemy; at Tier 2, fires a 3-shot burst.
- **Checkout Roulette Draft:** Opens automatically on XP Level-Up, Mini-Boss Jackpots, or by clicking **SPIN (`40 cr`)** in the HUD without leaving or covering the arena. Press `1`, `2`, `3` to claim an upgrade or `R` to reroll (`15 cr`).
- **Store Floor Portals:** Step onto spawned **Escalator Portals** (`+25 cr`, `+20 HP`) to warp between **1F Main Market**, **B1 Cold Storage**, **2F Bulk Stockroom**, and **3F Deli & Bakery**.
- **Milestone Mini-Bosses:** Face **Pallet Golem** (`35s`), **Soda Baron** (`80s`), and **Freezer King** (`130s`, then repeating every `+55s`).
- **Pause Submenu:** Press `ESC` (or click the top-right `|| ESC` HUD button) anytime during a shift to pause physics & timers, view your build and live Adaptive Threat breakdown, adjust BGM/SFX volume sliders, restart, or clock out.
- **Permanent Upgrades & Shift Stamps:** Earn **Shift Stamps (`★`)** at the end of every run (based on survival time, kills, mini-bosses, and floors visited) and spend them in **Permanent Upgrades** (with free **Refund All** respec) on max HP, move speed, base damage, cooldown haste, starting economy, and passive regen.
- **Adaptive Difficulty:** Enemy spawn pacing, HP, speed, damage, and mini-boss toughness scale dynamically with survival time plus both your permanent upgrades and in-run weapon/skill power (`THREAT ×` badge on the HUD).
- **Audio & Music:** Bundled CC0 background tracks (`bgm_menu.mp3`, `bgm_combat.mp3`, `bgm_boss.mp3`) and spatialized CC0 Kenney sound effects with independent toggles and volume sliders in the Main Menu and Pause Submenu.

## Agentic Skills & Assets

- **Phaser 4 Agentic Skills:** Official skills from [`phaserjs/phaser`](https://github.com/phaserjs/phaser/tree/master/skills) are installed in [`.agents/skills/`](.agents/skills/) and referenced in [`AGENTS.md`](AGENTS.md).
- **Audio & Sprites:** CC0 1.0 Kenney SFX/sprites, CC0 OpenGameArt BGM tracks (Joth & Juhani Junkala), and custom supermarket enemy/weapon/boss/portal sprites live under `public/assets/` (attributed in [`public/assets/CREDITS.md`](public/assets/CREDITS.md)).

## PoC Scope & Limitations

- Frontend-only browser proof of concept with no backend APIs or SQL; active shift state stays in memory while Shift Stamps, Permanent Upgrades, and audio preferences save locally in `localStorage`.
- Supermarket floor patterns and fixtures (`shelf_*`) are procedurally generated per chunk while characters, enemies, mini-bosses, weapons, escalator portals, FX, icons, and 26 sound effects use bundled PNG/OGG/WAV assets.
