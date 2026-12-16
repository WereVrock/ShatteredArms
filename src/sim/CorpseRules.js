// Corpse rules the sim needs from the player's settings. The sim never reads
// settings itself (headless runs have none): main.js copies the
// "Permanent corpses" setting here. On (default) = dead chargob beasts and
// Orc Chargob Riders are solid obstacles; off = corpses block nobody.
export const CorpseRules = { permanent: true };
