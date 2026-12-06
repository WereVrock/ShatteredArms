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
