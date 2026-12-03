# Midnight Markdown — Replayability and player growth

Office Hours builder decision, 2026-12-03. Builds on [Checkout Stalker](checkout-stalker.md) and [Store power and combat pacing](store-power-and-pacing.md).

## Product decision

**Cut the lights. Run for the escalator.** Midnight Markdown is a Filipino supermarket horror roguelite where you reroute the store’s power to survive your shift. A mannequin stops under your beam or the checkout lights. Power the escalator and the checkout goes dark. The player who learns the store can make a better escape on the next run.

Start with people who already play short browser roguelites and share horror-game clips. Their likely alternatives include an immediate browser game and a short clip they can understand without playing. We have no player interviews, acquisition baseline, or retention data for this choice. Treat the audience and the hook as hypotheses.

## Office Hours decision

| Approach | What it gives players | Cost |
| --- | --- | --- |
| Add more enemies, weapons, and floors | More things to discover | The opening remains crowded and the first new decision may arrive late |
| Lead with the checkout escape and build on department rules | A clear first scare, a learnable system, and room for different routes | Each encounter needs readable geometry, cues, and reward balance |
| Lead with an alternate challenge mode | A reason for experienced players to return together | Requires a complete first-run experience and can fragment a small audience |

Choose the checkout-led approach. The repo already has seed-driven layouts, floor fixtures, weapon upgrades, and retries. First test whether players understand one concrete interaction and then deliberately carry it into another run. Expand challenge modes after that outcome is observed.

## Player experience

1. **Start.** The title gives the player one obvious way into a shift. Keep the weapon and seed choices available. Teach movement, aim, and interaction when the player can act on them.
2. **Discover.** Let the checkout lane carry the explanation. Establish the mannequin’s position, let the player freeze it, and make the lights-to-escalator power tradeoff legible through the breaker, the world, and a short objective cue.
3. **Decide.** Preview both department rewards at the first exit. Cold Storage offers a timed scan route with healing and credits. Bulk Stockroom offers a timed arena objective that earns enough credits for a spin. The player can skip either work order and still progress. Use route, build, and current health to shape the choice.
4. **Learn.** On the end receipt, show what happened and give the player an immediate route back in. Same seed supports a deliberate retry. A fresh seed supports exploration. Surface one concrete reason to try a different tactic when the game has evidence for it.
5. **Share.** Prototype a portable shift link after the retry loop works. Carry the canonical seed and rules version, and consider loadout when comparing like-for-like. A seed reproduces the intended generated conditions within a rules version. Player choices and timing can produce different outcomes. Avoid claims of competitive parity when permanent perks differ.

## Presentation

Use the shuttered supermarket as the visual anchor. Show one sharply lit feature at a time, with readable aisle markers and a receipt-like results screen. Keep health, the current action, and danger visible during a fight. In menus, give the next action visual priority over stats and navigation. Build the reveal so a player can understand it with audio muted, then let the relay click and foot scrape do their own work. Respect touch, gamepad, reduced motion, and reduced flash settings.

## Validation and distribution

Record a 12-second clip from normal gameplay. In seconds 0–3 the beam freezes the mannequin. In seconds 3–7 the breaker cuts the checkout lights. In seconds 7–12 the mannequin moves and the player reaches the lit escalator. End with a single Play action to a browser demo, with itch.io HTML5 as the first candidate. Test two messages against the same build, one about rerouting the store and one about surviving the night. Use the same recruitment channel and observation window, and record counts from impression to play click to first meaningful action. Start with a small opt-in playtest and a single relevant community when posting is authorized. [itch.io HTML5 support](https://itch.io/docs/creators/html5) · [Valve trailer guidance](https://partner.steamgames.com/doc/store/trailer?language=english)

Use two rounds of eight fresh players with desktop and touch represented. Compare the current opening and the new slice using the same seeds. Rotate seed assignments between groups. Record counts and observed reasons. The initial gates are tuning targets for a small qualitative test.

| Signal | Initial gate |
| --- | --- |
| Hook comprehension after the 12-second muted clip | At least 6 of 8 can describe what the light or breaker does |
| Time from Play to control | Median of 20 seconds or less |
| First decision | At least 6 of 8 intentionally act on the checkout rule within 45 seconds of active play |
| Voluntary retry | At least 4 of 8 start another run within 60 seconds of the first receipt without prompting |
| Strategic variation | At least half of returning players deliberately change route, loadout, or tactic and can say why |
| Return | Invite an opt-in return 1–3 days later and report the count and reasons before setting a numeric retention target |

Collect observations manually or use temporary in-memory debug counters. Keep the frontend-only architecture and existing preferences. A passing build establishes technical readiness. Player growth and replay behavior need observation.

### First-shift observation sheet

Duplicate this sheet for each build. Record the build revision and date. Use the same mix of desktop, touch, and seeds for both rounds. Run the muted-clip test separately so it does not teach participants how to solve the uncoached opening.

Say “Try a shift. You can stop whenever you like.” Start the first timer at Play and the second at player control. Write down the first deliberate use of light or power, the route taken, and where the player hesitates. At the receipt, give them 60 seconds to choose freely. After they stop or choose another shift, ask “What made you choose that?” Record an early exit and its location even if they never reach a receipt.

| Player | Device / seed | Play to control (s) | First breaker or light action (s + action) | Route / order outcome | Receipt reached? | Retry within 60s? Same or new seed? | Player’s reason |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | | | | | | | |
| 2 | | | | | | | |
| 3 | | | | | | | |
| 4 | | | | | | | |
| 5 | | | | | | | |
| 6 | | | | | | | |
| 7 | | | | | | | |
| 8 | | | | | | | |

Report retries out of all eight starters and separately out of those who saw a receipt. If players miss the breaker, revisit the cue at the point they got lost. If they understand it but stop at the receipt, use their stated reasons to choose the next experiment. If they return to test a specific tactic, capture that moment for the discovery clip.

## Research that informed the decision

- Mega Crit’s balance talk describes using play data and community feedback together. Apply this to route selection and the reasons players abandon or repeat a work order. [Slay the Spire: Metrics Driven Design and Balance](https://www.gdcvault.com/play/1025731)
- Mega Crit’s marketability talk gives a precedent for treating how the game is explained as part of product design. Test a clip of Midnight Markdown’s actual power tradeoff. [Slay the Spire: Success through Marketability](https://www.gdcvault.com/play/1026463/)
- Mossmouth’s Daily Challenge is a precedent for packaging procedural levels as a shared challenge. Start with the existing seed and replay systems before deciding whether daily competition is worth building. [Spelunky Daily Challenge](https://spelunkyworld.com/dailychallenge/)
