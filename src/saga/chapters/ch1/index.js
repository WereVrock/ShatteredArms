// ===== ch1/index.js =====
// Chapter 1: Bones in the Reeds. Five fixed landmarks; the rest of the country is dealt per saga.
import { fixedScripts } from './fixed.js';
import { poolScripts } from './pools.js';
import { region } from './region.js';

export const chapter1 = {
  id: 1,
  title: 'Bones in the Reeds',
  subtitle: 'Chapter One',
  startGap: 4,
  intro: [
    ['narr', 'Last night someone opened the Cairn of Nine Names and carried off the Cords, the knotted rolls that keep your clan\'s dead at rest.'],
    ['narr', 'Upriver, a bell is waking the human graveyards. What climbs out of them is walking this way. It does not tire. Your people call it the Pale Tide.'],
    ['narr', 'You are Brakk Thistlemaw, warlord of the Mudbanner. The thieves went east. Your warband goes after them, and behind it walks everyone who cannot fight.']
  ],
  region,
  // Pool -> tags that must turn up somewhere in that band.
  guarantee: { B: ['companion'] },
  pools: {
    A: ['heron-ferry', 'eel-market', 'weeping-cairn', 'drowned-orchard', 'toll-goblins', 'hunters-camp'],
    B: ['strangers-on-the-road', 'bone-cart-raiders', 'smugglers-barge', 'boathouse-camp', 'ferrymans-debt'],
    C: ['counting-party', 'reed-ambush', 'fever', 'widows-well', 'lost-cord', 'hounds-in-the-cellar'],
    D: ['stragglers', 'choir-of-the-quiet', 'wedding-on-the-road', 'roadside-shrine', 'grey-market', 'burnt-mill-camp'],
    E: ['last-hearth', 'armourers-wreck', 'causeway-sentries', 'eve-of-names']
  },
  slots: {
    companion: ['pip', 'odo', 'skree'],
    alderComplication: ['comp_son', 'comp_granary', 'comp_prisoner'],
    kreelGambit: ['gambit_banner', 'gambit_food', 'gambit_shelter'],
    seamstressVoice: ['voice_gentle', 'voice_certain', 'voice_offer']
  },
  scripts: { ...fixedScripts, ...poolScripts }
};
