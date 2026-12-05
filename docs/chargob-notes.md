# Chargob: tuning sandbox and what must not get lost

## Sandbox

`chargob-sim.html` (serve the folder, e.g. `start_server.bat`, then open
`http://localhost:8014/chargob-sim.html`). Code in `src/chargobsim/`. It runs
the game's own `BattleSimulation` with real unit types and roster sizes, so
tune here, then copy the "changed values" box into
`src/config/ChargobHerdConfig.js`. Behaviour changes go in `src/sim/Chargob*.js`
and show up in both. The old px prototype (`../chargob test/ct`) is no longer
the place to tune.

## Not in the sandbox, but must stay in the game

The user (2026-12-05): charge and stray catching are not needed in the
simulation, but must not be removed from the game.

- **Charge / goad**: in the game and working (`ChargobPoke`, `ChargobCharge`,
  `ChargobTrample`, the player's charge button). Keep it when changing the herd.
  The sandbox has no goad button; its "auto charge" checkbox is off by default.
- **Stray catching**: back in the game since 2026-12-05 (`ChargobFetch`).
  `docs/chargob-legacy/` keeps the pre-port code for reference only.

## Rules the user set (2026-12-05)

- Handlers never walk into the enemy (`keepOff`); they drive the beasts from
  behind, also on an attack order.
- A walking herd that is not in high panic does not stray sideways.
- A beast with no handler near scatters and charges off at random.

Measured in the sandbox after that change (36/12, current defaults): the herd
marches at about the beasts' walk, no strays; attacking one spear or sword unit
cost 0 handlers; against goblin lines 1-4, against 2 spearmen + cavalry far
more. Enemies faster than a goblin can still reach the handlers.
