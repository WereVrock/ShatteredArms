// Registry of extra looks per ruin model. Variants 0-2 are the base builders in
// RuinModelBuilder; variant 3+ comes from here (index = variant - 3).
import { EXTRA_HUT_LOOKS } from './RuinVillageHuts.js';
import { TEMPLE_EXTRAS } from './RuinTempleExtras.js';
import { FORTRESS_EXTRAS } from './RuinFortressExtras.js';
import { TOMB_EXTRAS } from './RuinTombExtras.js';
import { AQUEDUCT_EXTRAS } from './RuinAqueductExtras.js';
import { VILLAGE_PROP_EXTRAS } from './RuinVillageProps.js';

export const BASE_LOOKS = 3;

export const EXTRA_LOOKS = {
  ...TEMPLE_EXTRAS,
  ...FORTRESS_EXTRAS,
  ...TOMB_EXTRAS,
  ...AQUEDUCT_EXTRAS,
  ...VILLAGE_PROP_EXTRAS,
  village_hut: EXTRA_HUT_LOOKS
};

export const ruinVariantCount = (modelId) => BASE_LOOKS + (EXTRA_LOOKS[modelId]?.length || 0);
