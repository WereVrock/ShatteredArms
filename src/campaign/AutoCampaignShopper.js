import { CampaignRoster } from './CampaignRoster.js';
import { CampaignConfig } from './CampaignConfig.js';
import { CampaignArmy } from './CampaignArmy.js';
import { UnitFamilies } from './UnitFamilies.js';
import { UnitTypes } from '../config/UnitTypes.js';
import { computeUnitPrice } from './UnitPreview.js';
import { canUpgrade, previewUpgrade, upgrade } from './UnitSize.js';

// Buying behaviour of the automated campaign player. Pure data on the
// campaign state: no UI, no storage.
//
// Virtual players play by the same rules the human player does — same
// unit cap, same upgrade rules. They do NOT cheat past the cap:
//
//   - Initial selection: every round rolls two distinct offers (same rule
//     as CampaignFlow._rollInitialOffer) and takes a RANDOM affordable one.
//     Initial picks are 5 units, always under any cap, so they all field.
//   - After a win: buys random affordable offers while a purchase is
//     USEFUL — i.e. there is an open fielded slot. Left-over gold goes to
//     reinforcing one depleted unit and upgrading one fielded unit.

function priceOfOffer(offer) {
  const typeDef = UnitTypes[offer.typeId];
  const size = CampaignConfig.defaultSizes[offer.typeId];
  return computeUnitPrice({
    typeDef,
    isUndead: offer.isUndead,
    aliveCount: size,
    championCostMultipliers: null
  });
}

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function rollDistinctOffers(state) {
  const excluded = new Set(state.roster.map(e => e.typeId));
  const offers = [];
  let attempts = 0;
  while (offers.length < CampaignConfig.initialOffersPerRound && attempts < 500) {
    attempts++;
    const offer = UnitFamilies.randomOffer({
      skeletonChance: CampaignConfig.skeletonOfferChance,
      armyRace: state.armyRace
    });
    if (excluded.has(offer.typeId)) continue;
    if (offers.some(o => o.typeId === offer.typeId)) continue;
    offers.push(offer);
  }
  return offers;
}

function reinforcePrice(entry) {
  return computeUnitPrice({
    typeDef: UnitTypes[entry.typeId],
    isUndead: entry.isUndead,
    aliveCount: entry.maxCount,
    championCostMultipliers: null
  });
}

function upgradePrice(entry) {
  return computeUnitPrice({
    typeDef: UnitTypes[entry.typeId],
    isUndead: entry.isUndead,
    aliveCount: previewUpgrade(entry).added,
    championCostMultipliers: null
  });
}

function reinforceDepleted(state) {
  if (state.recoveredThisReward) return;
  const candidates = state.roster.filter(
    e => e.aliveCount < e.maxCount && reinforcePrice(e) <= state.gold
  );
  if (candidates.length === 0) return;
  candidates.sort(
    (a, b) => a.aliveCount / a.maxCount - b.aliveCount / b.maxCount
  );
  const target = candidates[0];
  state.gold -= reinforcePrice(target);
  CampaignRoster.recoverUnit(state.roster, target.id);
  state.recoveredThisReward = true;
}

function upgradeOne(state) {
  if (state.upgradedThisReward) return;
  const candidates = state.roster.filter(
    e => CampaignArmy.isFielded(e) && canUpgrade(e) && upgradePrice(e) <= state.gold
  );
  if (candidates.length === 0) return;
  const target = pickRandom(candidates);
  state.gold -= upgradePrice(target);
  upgrade(target);
  state.upgradedThisReward = true;
}

export const AutoCampaignShopper = {
  pickStartingArmy(state) {
    const cap = CampaignArmy.capFor(state.champion);
    for (let round = 0; round < CampaignConfig.initialPickRounds; round++) {
      const offers = rollDistinctOffers(state);
      const affordable = offers.filter(o => priceOfOffer(o) <= state.gold);
      if (affordable.length === 0) continue;
      const chosen = pickRandom(affordable);
      state.gold -= priceOfOffer(chosen);
      const entry = CampaignRoster.addUnit(
        state.roster, chosen.typeId, chosen.isUndead
      );
      CampaignArmy.placeNew(state.roster, entry, cap);
    }
  },

  shopAfterWin(state) {
    const cap = CampaignArmy.capFor(state.champion);
    const offers = (state.rewardOptions || []).slice();

    for (;;) {
      if (CampaignArmy.openSlots(state.roster, cap) <= 0) break;
      const affordable = offers.filter(o => priceOfOffer(o) <= state.gold);
      if (affordable.length === 0) break;

      const chosen = pickRandom(affordable);
      offers.splice(offers.indexOf(chosen), 1);
      state.gold -= priceOfOffer(chosen);
      const bought = CampaignRoster.addUnit(
        state.roster, chosen.typeId, chosen.isUndead
      );
      CampaignArmy.placeNew(state.roster, bought, cap);
    }
    state.rewardOptions = offers;

    reinforceDepleted(state);
    upgradeOne(state);
  }
};
