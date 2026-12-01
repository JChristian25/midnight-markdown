# Midnight Markdown — Agent & Project Guide

## Engine & Skills
- **Game Engine:** Phaser **4.2.1** (`phaser@^4.2.1`, ESM, Arcade Physics).
- **Official Phaser 4 Agentic Skills:** Installed in [`.agents/skills/`](.agents/skills/) directly from `phaserjs/phaser` (`master/skills`). Always consult the relevant `SKILL.md` before modifying Phaser code—especially:
  - [`.agents/skills/v3-to-v4-migration/SKILL.md`](.agents/skills/v3-to-v4-migration/SKILL.md)
  - [`.agents/skills/v4-new-features/SKILL.md`](.agents/skills/v4-new-features/SKILL.md)
  - [`.agents/skills/audio-and-sound/SKILL.md`](.agents/skills/audio-and-sound/SKILL.md)
  - [`.agents/skills/physics-arcade/SKILL.md`](.agents/skills/physics-arcade/SKILL.md)
  - [`.agents/skills/sprites-and-images/SKILL.md`](.agents/skills/sprites-and-images/SKILL.md)
  - [`.agents/skills/particles/SKILL.md`](.agents/skills/particles/SKILL.md)
  - [`.agents/skills/graphics-and-shapes/SKILL.md`](.agents/skills/graphics-and-shapes/SKILL.md)

## Tooling & Architecture
- **Package manager:** `pnpm` (`pnpm install --allow-build esbuild`, `pnpm dev`, `pnpm test`, `pnpm build`).
- **State & Architecture:** Frontend-only browser game (`RunState` strictly in memory; no persistence, SQL, or backend APIs). Phaser 4 renders the procedural supermarket arena inside `#game-container` while DOM overlays (`#hud-root`, `#overlay-root`) sync via `EventBus`.
- **Assets:** CC0 Kenney audio/sprites + custom supermarket sprites live under `public/assets/` (attributed in `public/assets/CREDITS.md`).
