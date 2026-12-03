# Store power and combat pacing

Player goal: “I outsmarted the store.” Give players time to read an aisle, use its fixtures, and see the result before the next threat arrives.

## First prototype

Stage one checkout lane, one circuit of ceiling lights, one nearby escalator, and one breaker in Main Market. Build on the [Checkout Stalker encounter](checkout-stalker.md).

- Start with the escalator powered. The breaker clearly labels both circuits, and lights on the floor guide the player to each destination.
- Power **Checkout** to turn on a visible pool of ceiling light and disable that escalator. A mannequin freezes while its center is in the lit pool, just as it does in the flashlight beam. Shelves cast shadows so the player can see where the trick works.
- Power **Escalator** to enable the local exit and put Checkout back in shadow. A soft relay click and the first foot scrape mark the change. Give the mannequin the same short hesitation it has after losing the flashlight. The path from the breaker to the escalator should be reachable at normal movement speed.
- Use a reusable switch with a three-second cooldown as a starting point. Show its selected circuit and when the switch is ready. Keep an open aisle available in either power state, and let players walk away from the encounter.

The intended discovery is to lure the mannequin under the lights, freeze it, then switch power back and leave while it starts moving again.

## Give each department a rule

Make the room change the player's route. Show the rule through a visible fixture, an audible cue, and a safe place to observe it. Start with Checkout, then consider one department at a time.

| Department | What the player can do |
| --- | --- |
| Checkout | Use ceiling lights to pin a mannequin, then cut the lights to power an exit. |
| Cold Storage | Flip on the defroster to clear the frosted shortcut. The compressor draws the next patrol toward the sound, so the player can leave by the other aisle. |
| Receiving | Drop a security shutter to split a pursuing group. The shutter also separates the player from any supplies left on the far side. Keep a longer route around it. |
| Wet Market | Open a drain to clear a slippery path. The alternative is to leave it wet and bait a charging enemy into sliding past the turn. |

Use recognizable landmarks and consistent rules within each department. Shuffle the approach and surrounding shelves between runs so players can apply what they learned to new routes. Introduce one environmental rule per encounter before combining any of them.

## Slow the pressure curve

The current intro spawns five cans, then the early schedule sends two at a time roughly every 1.4–1.75 seconds. That stacks pressure before a new player has much time to learn the store.

1. **First 15 seconds.** Start with one visible can and send singles roughly every four seconds, with at most three enemies active near the player. Keep the first checkout attempt clear of regular spawns nearby for the encounter's short window.
2. **15–45 seconds.** Alternate 8–12 seconds of pressure with roughly five seconds without reinforcements. Start with a cap of five active enemies in the player's area, and introduce one charger or ranged attacker at a time. Existing enemies can still pursue during the lull.
3. **Later shifts.** Start tuning at eight active enemies near the player. Raise difficulty with enemy pairings and route decisions. Give a boss the room by holding regular reinforcements during its opening pattern. Keep adaptive difficulty from shortening lulls or bypassing the nearby caps.

Treat these numbers as playtest defaults. Check XP and credit gain with fewer kills, and move early rewards to the first encounter or objective if the first upgrade arrives too late.

## Camera and depth

Keep the top-down view and give the checkout a sense of height. The first shot to tune is rounding the register: the aisle ahead comes into view as the tall shelf edge slides across the foreground, and the mannequin's feet stay grounded in the light.

1. **Ease into the next aisle.** Extend the existing smooth follow with a small lead in the direction of sustained movement, starting at up to one tile. Ease it back when the player stops and keep the lead smaller on portrait screens. Pivoting the flashlight can reveal the aisle without pulling the camera side to side.
2. **Give fixtures tops and faces.** Keep shelf bases, collision, and shadows anchored to the same floor coordinates. Add visible front faces and let only raised shelf tops shift a few pixels relative to their bases as the camera moves. Fade any foreground face that hides the player, an interaction cue, or an enemy attack warning. The floor and all gameplay positions use the same camera transform.
3. **Let the lights reveal depth.** When Checkout powers on, show light landing on the floor and catching the register face. Keep the interactive light boundary clear. The raised artwork can sell height while the grounded shadow still tells the player where the mannequin will freeze.
4. **Keep combat framing steady.** Hold a stable zoom during movement, aiming, and dash. Use gentle zoom changes for floor arrivals when control is already paused. Offer a reduced-motion setting that keeps the same view with steady follow, fixed zoom, and no decorative parallax.

Prototype the camera lead, one raised shelf, and its shadows in Checkout before applying the treatment to other departments. Verify that pointer and touch aim, the flashlight mask, and the HUD stay aligned through a turn, a resize, and a floor transition.

## Playtest

- Start a fresh run without coaching. Watch for a deliberate lure, a switch back to Escalator, and a successful exit.
- Verify that a player can read the breaker and cross a lane at normal speed without taking damage simply to learn how the room works. Check that the visual cues work with sound muted.
- Observe the first minute on desktop and touch. Count nearby enemies and overlapping attacks, and note whether the player gets a lull with enough time to pick a route. If players still spend the opening circling continuously, lower the nearby cap or lengthen the lull before adding another room rule.
- Walk across the checkout, make a sharp U-turn, and dash through an entrance. The next lane should be easier to see, the shelf should feel taller than the register, and the player and attack warnings should stay readable at every point.
