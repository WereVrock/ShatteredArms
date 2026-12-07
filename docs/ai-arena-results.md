# AI arena results (experimental tier vs best_possible)

> **INVALID: everything in the old tables below.** They were measured while
> `FormationFactory.createGridUnit` built rows reversed for facing != 0, which
> biased the red side. Fixed 2026-12-06 (origin = back row for any facing).
> Re-measure before trusting any old number.

## Current results (after the fix)

Tools: `src/headless/arenaConsole.js` (`start`, `startBot`, `tier`), bots in
`PlayerBots.js`, metrics in `ArenaMetrics.js`. One set = 4 games (side x build order).
Per-game margin sd is about 0.8, so 16 games give a CI of about +-0.4; 32 games +-0.3.

| Run | Games | W-L-D | Margin | Notes |
|---|---|---|---|---|
| experimental (== best) vs best, control | 32 | 12-11-9 | +0.03 | spread 3.2 s, gapMax 9.1 |
| best-copy vs straightAttack bot | 16 | 8-8-0 | +0.04 | lossRatio 1.03 |
| best-copy vs holdDefence bot | 16 | 10-3-3 | +0.33 | lossRatio 0.76 |
| L1 (infantry axis + laggard cap) vs straightAttack | 16 | 4-9-3 | -0.26 | slows approach; FAILED gate |
| L2 lineSync vs straightAttack | 16 | 5-8-3 | -0.27 | lossRatio 1.50; FAILED gate |
| L2 lineSync vs holdDefence | 16 | 10-2-4 | +0.41 | neutral vs base |
| L2 lineSync vs best | 32 | 14-13-5 | +0.03 | neutral |
| L2b (lineSync + laggard cap) vs straightAttack | 16 | 4-11-1 | -0.50 | FAILED gate |

Conclusion so far: L1 and L2 do not reduce contact spread and cost first-contact time.
Both stay OFF (flags in `AITierConfig.experimental`). Remaining design items (L3, L4, A1,
T1-T3, R1, D1) are untouched.

## Strategy round (2026-12-06): experimental = fixes + oblique order + officer targeting

Margin per cell, 8 games unless noted (one game sd ~0.8, so a cell moves +-0.5 on noise;
read the means, not single cells). Runner: `python tools/arena_run.py tools/jobs/<job>.json`;
watch single battles in `tools/battle-viewer.html`.

| Arena | Opponent | best_possible | new experimental |
|---|---|---|---|
| archers | best | -0.01 (16) | +1.00 |
| archers | edgeStack / holdDefence / skirmish / straightAttack | -0.95 / -0.88 / -0.93 / -0.25 | -0.23 / -0.07 / +0.08 / +1.00 |
| cavalry | best | -0.17 | +0.14 |
| cavalry | edgeStack / holdDefence / skirmish / straightAttack | +0.72 / +0.41 / +0.37 / +0.36 | +1.00 / +1.00 / +0.55 / +0.33 |
| infantry | best | +0.50 (4) | +0.50 (24 games over 3 runs: about +0.75) |
| infantry | edgeStack / holdDefence / skirmish / straightAttack | -0.53 / +0.16 / +0.18 / +0.21 | -0.09 / +1.00 / +0.60 / +0.38 |
| mixed | best | +0.03 (4) | -0.25 (all mixed-vs-best runs together: about -0.05) |
| mixed | edgeStack / holdDefence / skirmish / straightAttack | +0.73 / +0.12 / -0.38 / -0.04 | +0.71 / +0.87 / +0.75 / +0.37 |
| **mean of shared cells** | | **-0.00** | **+0.48** |

What each flag does (all in `AITierConfig.experimental`):
- `obliqueOrder` (TeamAI `_obliqueAssignments`, LineBehavior `_planOrder`, BattleLineFormation): no
  infantry reserve; before contact every line unit is paired with one enemy front unit (an enemy unit
  standing behind another counts as their reserve and is skipped); a spare unit goes round the
  enemy's end unit on the cavalry side. Pairs lock within 10 m so the enemy's shuffle at contact
  does not swap them. Infantry vs best went from about -0.25 to about +0.8.
- `officerTargeting` (FocusFireCoordinator `_pickOfficerTarget`): a unit whose officers all die
  shatters, and arrows land anywhere in the target unit, so a unit down to ONE living officer
  breaks after about as many hits as killing one man takes. Archers focus such units first.
  Archers vs holdDefence -0.83 -> 0.00, archers vs best +0.64 -> +1.00.
- Fixes from the round before: `archerFireDiscipline`, `pursuitDiscipline`, `focusFireInReach`,
  `cavOverkillCap`, `routedLineIsNoLine`.
- Tried and left off (no measurable gain): `reserveTiming` (reserve strikes the unit grinding
  down an ally; it arrives too late), `runUnderFire` (infantry runs inside enemy bow range; note
  the line's forward cap keeps approach goals under `runMinGoalDist`, so the line never runs).
- Also off: `cavRearCharge` (cav waits outside the enemy's open flank, prefers a pinned foot unit
  within 20 m and goes round to its rear, where the officers stand) and `cavCounterCharge` (cav hits
  enemy cav stuck in melee). Job `rear2`, mixed+cavalry x 4 opponents: mean exp +0.52, rear +0.41,
  rear+counter +0.52; mixed vs best +0.35 / +0.41 / +0.22. The rear charge does break the pinned unit
  in replays, but the blue cav hit-and-run makes the counter trigger flicker.

## Mistake-driven rules (2026-12-06): 5 games per step vs best_possible

Method: `tools/battle-analyse.js` `runSeries()` in `tools/battle-viewer.html` (5 games, both sides,
both build orders), read every BREAK timeline, name the mistake, add a rule. One game swings -1..+1,
so a rule stays only if it removes the mistake seen in replays. `cavFlankGuard` (FlankerBehavior):

| Step | Mistake seen | Rule | Mixed | Cavalry |
|---|---|---|---|---|
| 0 | - | baseline | -0.23 | -0.34 |
| 1 | our line end open, enemy cav rolls it up | nearest free cav stands guard off the end facing the threat | +0.34 | |
| 2/2b | guard idles vs a weaker cav / drops its charge | charge when it engages our foot or we outnumber 1.3x; charge sticks | +0.60 | -0.34 |
| 4 | our cav spread wide, theirs massed | pair cav by lateral rank, wait opposite the partner | | -0.08 |
| 5 | guard alone vs 4 cav | step back behind the end unit: WORSE (opened the flank), removed | | -0.64 |
| 6 | same | spare free cav join the guard; group strength vs enemy mass within 12 m | | +0.17 |
| 7 | archers ridden down with no line left | `archerRunToCav`: run to our nearest free cav (rarely fires) | | -0.11 |
| 8 | guard charges in alone to help a melee | that trigger needs our group >= 0.6x their mass | +0.31 | +0.36 |

Still open: the enemy masses all its cav on our end guard at contact and breaks it before help
arrives; archers die late to stray cav once both lines are gone.

### Influence map (heat map), step by step

`src/ai/InfluenceMap.js` (flag `influenceMap`): each standing unit spreads heat = men x kind weight,
falling to 0 at a kind radius (cav 26 m, foot 10, archers 8). `threat`, `support`, `safety`,
`safestNear`. TeamAI puts it on `worldCtx.influence`; behaviors are wired to it one at a time.

| Step | Mistake seen | Rule | Mixed | Cavalry |
|---|---|---|---|---|
| H1 | archers stand still while enemy cav WALKS up (the old threat check needs a charge speed) | `archerSafeSpot`: our spot's safety (support - 1.5 x threat) < 0 under enemy cav heat -> move to the safest ring point, never towards the cav. Replaces `archerRunToCav` | -0.60 (losses were cav, not archers) | -0.69, +0.20, **+0.60** (archer deaths to cav 4/5 -> 1/5, and later) |
| H2 | two enemy cav together crush our lone cav; our second cav waits outside | `cavGuardHeat`: densest enemy cav mass gets guards first, until our strength meets 0.8 x its heat; our cav already fighting in that mass count for the help charge | -0.66 then **+0.20** | +0.05 (noise vs +0.60) |

| H3 | archers stand in the open, nobody guards them | `archerGuard`: (1) the archer's safe-spot candidates include a point 5 m behind each of our foot units, seen from the nearest enemy cav; (2) when enemy cav is within 20 m of an unsafe archer, the nearest free foot unit within 25 m steps 4 m in between; (3) one cav escorts the archers (charges enemy cav within 12 m of them, else stands 5 m off them toward the cav), ONLY while the archer's spot is unsafe | -0.51 (the losses are the cav fight from H2, not archers) | permanent escort -0.65; conditional escort **+0.77** (our archer survived 4/5; killed by cav once in 10 games) |

Still open after H3: our second cav gets caught by enemy foot on its way to help; at contact
best still lands all 4 cav on our end cav (cavalry arena, us = blue). In mixed, blue-horse-5 breaks
at t~400-410 to two red cav while blue-horse-6 is hitting red spears.

# Old results (INVALID, kept for history)

Setup: `src/headless/AiArena.js`, 4 scenarios (mixed, cavalry, archers, infantry; no chargobs),
sides swapped every game, 3000-tick cap. Margin = (own - enemy) / (own + enemy) non-routing
soldiers at the end, from the candidate's view. Control (best vs best, 16 games): margin +0.007.

| Variant | Games | W-L-D | Margin |
|---|---|---|---|
| best vs best (control) | 16 | 7-6-3 | +0.007 |
| experimental (plans + norm + concentration + reflex) | 16 | 6-9-1 | -0.22 |
| ... without plans | 16 | 5-7-4 | -0.156 |
| concentration only | 16 | 6-9-1 | -0.101 |
| plans + normalized select only | 16 | 7-5-4 | +0.043 |
| flank reflex only (4 s, radius 7) | 16 | 9-7-0 | +0.108 |
| flank reflex only, rerun | 32 | 12-14-6 | -0.066 |
| plans + reflex | 16 | 8-7-1 | +0.008 |
| reflex 6 s, radius 10 | 16 | 6-8-2 | -0.13 |
| decision interval 5 ticks | partial | about even | - |
| all reserves deployed at once, no plans, concentration x3 | 16 | 7-7-2 | - |
| forced offence | 16 | 6-6-4 | - |
| forced defence | 16 | 4-12-0 | - |

Reading: 16 games is noise-level (+-0.1); the flank reflex swung from +0.108 to -0.066 on a rerun.
Nothing beat best. Forced defence is clearly worse. The blue side wins the symmetric mixed and
infantry setups whichever tier plays it (a side bias in the sim worth a look).

## L3 light (frontageSpread) — first gain

`frontageSpread` (TeamAI `worldCtx.targetCounts`, penalty in `LineAssault._pickNearest`: x(1+0.35*(n-1)) once 2+ others already target the enemy). ON in `experimental`.

| Run | Games | W-L-D | Margin |
|---|---|---|---|
| vs straightAttack (mixed+infantry) | 32 | 20-7-5 | +0.32 +-0.27 (base +0.04); lossRatio 0.93 (base 1.03) |
| vs best, all 4 arenas | 64 | 28-20-16 | +0.08 +-0.19 (control +0.03); cavalry +0.27, archers +0.15, mixed +0.06, infantry -0.15 |

## Random armies (2026-12-07): `tools/random-armies.js`

16 seeded random armies (humans + hobgoblins, 2-5 foot, 0-2 archers, 0-3 cav, 12-18 men a unit),
matched on UnitPower: 4 mirrored, 4 equal power (within 3%), 4 with +10% for the tested tier, 4 with
+10% for best. Control = best vs best on the same seeds (same sides and build orders).

| Group | experimental vs best | control (best vs best) |
|---|---|---|
| mirror | +0.50 (+1, -1, +1, +1) | +0.17 (+1, +1, -1, -0.32) |
| equal power | -0.21 (-1, +1, -1, +0.16) | -0.56 (-1, -1, -0.51, +0.26) |
| tested tier +10% | 0.00 (+1, +1, -1, -1) | +0.12 (+1, +1, -0.52, -1) |
| best +10% | -1.00 (4 losses) | -1.00 (4 losses) |
| all 16 | -0.18 | -0.32 |

Paired difference experimental - control: +0.14 a game (noise level). 9 of 16 games end the same
whichever AI plays: the army decides them. Exp turned 3 control losses into wins (seeds 1002, 1003,
1005) and lost 3 the control won or nearly won (1001, 1006, 1010). "Equal" UnitPower is not an equal
army (control -0.56). Next: paired runs over more seeds, analyse only the games whose result differs.

### Duplicate format (2026-12-07 night): `runDuplicateFast` in `tools/random-armies.js`

Each seed builds two different random armies A and B of about equal UnitPower. The tested tier
plays A against best on B, then B against best on A; the pair sum cancels the army edge. Games
run in parallel module workers (`tools/arena-worker.js`, 20 at a time, ~8 min per 120 games).
Control best vs best: +0.01 (120 games), so the format is fair.

Ablation vs best_possible (mean margin per game, SE ~0.06-0.07):

| Variant | seeds 3000-3059 (120 games) | seeds 4000-4079 (160 games) |
|---|---|---|
| experimental | +0.07 | +0.12 |
| best (control) | +0.01 | |
| exp without cav guard rules (cavFlankGuard, cavGuardHeat) | -0.04 | |
| exp without archer rules (archerSafeSpot, archerGuard) | +0.10 | |
| exp without obliqueOrder | +0.20 | +0.14 |
| exp without obliqueOrder and archer rules | | +0.12 |
| exp without frontageSpread | +0.02 | |
| exp without officerTargeting | -0.06 | |
| exp without the old fixes | +0.04 | |

Reading: experimental is about +0.10 over best on random armies (about 2 SE). The cav guard rules
and officer targeting carry it; obliqueOrder, the archer rules and the old fixes are neutral here.

Army finding (both AIs): at equal UnitPower the side WITH archers loses to a side without
(about -0.57 per game, exp and best alike; both with archers: about even). Shields facing the shot
block bows 98% (0.70 x 1.4 bow mult), so archers behind our line shooting a shielded front kill
almost nobody (one replay: 0 kills during the whole approach). Either UnitPower overprices archers
or archers must shoot from the side (block 0.28 at 90 degrees, 0 from behind).

Arrow-exposure test (flags `arrowExposure`: focus fire picks the target whose shields face away
from our archers; `archerFlankFire`: archers walk to a side spot when their target is >65% covered).
Both are in code, off in every tier (`AIConfig.arrowExposure`, `ai/ArrowExposure.js`).

| Variant vs best | seeds 4000-4079 | seeds 5000-5079 | both (320 games) |
|---|---|---|---|
| experimental | +0.12 | +0.04 | +0.08 |
| exp + arrowExposure + archerFlankFire | +0.17 | -0.02 | +0.08 |

The +0.17 on the first seeds was noise: on fresh seeds it fell back. The archer rules do not help.
Experimental over all three seed blocks (440 games): about +0.08 vs best, about 2-3 SE.

Where it goes wrong: pairs lost with BOTH armies (4034, 4064, 4070, 4072) show no shared mistake;
the same unit breaks in both games, the fight is a close melee won by a few seconds of flank contact.
Single rule tweaks now move the result by less than the noise (SE 0.06 per 160 games), so finding
rules by watching 5 games no longer works. Next method: measure one idea at a time over 300+ games,
or change something larger (stance choice, when to engage) rather than per-behavior details.
`obliqueNeedsWidth` (oblique only when our line is at least as wide), on top of the archer flags,
seeds 5000-5079: +0.02 (vs +0.04 plain experimental, -0.02 with only the archer flags). Neutral; off.
