# Merge / split (disabled)

Replaced by unit upgrades (`campaign/UnitSize.js`). Nothing imports this
folder. `UnitMerge.js` / `UnitSplit.js` are the data rules,
`ArmyMergeAll.js` / `ArmySplitMenu.js` / `mergeSplitStyles.js` the UI.

To bring it back, ArmyManagerController must again pass `canMerge`,
`onSplit` and card `splits`, and ArmyManagerView must render them (see git
history of those two files).
