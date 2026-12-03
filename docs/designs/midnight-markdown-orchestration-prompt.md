# Midnight Markdown implementation prompt

Copy the prompt below into a Codex or T3 Code session opened on Midnight Markdown. It assumes the design brief in this directory is available in the checkout.

```text
Lead one playable iteration of Midnight Markdown. The player promise is “Cut the lights. Run for the escalator.” Make the first shift legible and the next shift worth replaying. Read AGENTS.md and docs/designs/midnight-markdown-replayability.md. Check the working tree and existing features before assigning work. Preserve in-progress user changes.

Use GStack Office Hours in builder mode to pressure-test the hook, rollout, and smallest playable slice against the code and available evidence. Decide routine product tradeoffs autonomously. Mark assumptions and explain how you would validate them. Work within Phaser 4.2.1 Arcade Physics, in-memory RunState, and DOM overlays driven by EventBus. Preserve existing settings, controls, and working modes. Use pnpm.

Spawn three specialists in parallel. Each gets a clear output, writable paths where applicable, the sources and skills to use, and dependencies. The lead owns integration and shared interfaces. Consult only relevant skills and read their SKILL.md files before edits.

1. Mechanics specialist. Read the game-development router, roguelike, game-feel, and the official Phaser skills for the code touched. Own ArenaScene and arena systems. Trace the normal opening into the checkout and one department. Improve one decision involving light, route, or work order. Make the downside visible, retain the skip route, and make the reward relevant to the current run. Reuse existing run RNG and upgrade flows. Report behavior across seeds and failure cases, plus changed files and checks.

2. UI and presentation specialist. Use Impeccable, Design Taste Frontend, and game-ui-ux. Own DOM screens and styles. Make Start Shift obvious, show the current checkout or department action in the HUD, and make the receipt support immediate same-seed and fresh-seed replay. Use real in-game state for every objective and result. Test legibility in an actual fight, focus on screen transitions, portrait touch, gamepad, muted audio, and reduced motion or flashes. Report checks and any device gaps.

3. Replay and growth specialist. Work read-only. Walk the first-run, second-run, and sharing paths against the repo. Find primary references for repeatable seeds, strategy diversity, and marketing a playable hook. Return a prioritized cut list, one real gameplay clip storyboard, a first-channel test, and measurable observations. Mark what is sourced, what is observed in this build, and what is a hypothesis. Avoid success claims unsupported by players.

Start all specialists with a baseline read. Before dependent edits, ask implementers to send their proposed shared fields, events, and ownership to the lead. The lead confirms a minimal contract with phase changes, normalized text and progress, success or failure semantics, and reset behavior. Assign any shared file to a single editor. Keep the research track read-only and avoid overlapping edits. Use the runtime's native coordination unless an explicitly requested provider or checkout requires delegation tooling.

Integrate through the normal Start Shift and receipt flows. Ship one complete decision and replay loop before adding modes or content. On a rerun of this prompt, keep the last working slice and pick its highest-impact observed failure. Where a player signal is unavailable, pick the least costly reversible experiment and label it.

Verify with pnpm test, pnpm build, and git diff --check. Use a focused regression test for new gameplay state that current tests miss. Check same-seed setup, multiple distinct seeds, optional objective skip and success, floor transition, death/retry cleanup, input focus and repeated key presses, and normal desktop and touch paths. Where browser or device tests are available, play through the new loop and record what occurred. Keep tool failures and untested cases visible.

Have the replay specialist review the integrated changes against the player promise and check for gaps between mechanics and UI. Fix concrete issues and rerun checks. Stop when the slice passes technical checks and report changed behaviors, sources, test evidence, and the smallest external playtest still needed. Keep observations and growth targets separate. Leave release and external posting to an explicitly authorized task.
```

The brief format takes its objective, boundaries, tools, and expected output from Anthropic’s production write-up. The parallel tracks and lead-owned coordination draw on OpenAI’s multi-agent examples. The final integrated review applies the evaluator feedback pattern once before any expansion. [Anthropic multi-agent research system](https://www.anthropic.com/research/multi-agent-research-system) · [OpenAI multi-agent examples](https://developers.openai.com/api/docs/guides/agents-api/multi-agent) · [Anthropic workflow patterns](https://www.anthropic.com/research/building-effective-agents)
