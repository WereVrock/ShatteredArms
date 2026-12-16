import { legacySkeletonTypeId } from '../../../config/SkeletonMigration.js';

// ===== ch1/pools.js =====
// Chapter 1, the randomly drawn nodes (pools A to E, west to east) and the
// random companion. Each is a short, self-contained scene with a cost.
// Every day costs 1 food on top of the day itself.
// U = a skeleton of that human line (faction types `skeleton*`), L = a living one.
const U = (typeId, n) => ({ typeId: legacySkeletonTypeId(typeId) || typeId, n });
const L = (typeId, n) => ({ typeId, n });

// A camp: rest, patch up, or call replacements out of the tribe.
function camp({ title, blurb, lines, food = 2 }) {
  return {
    title, type: 'camp', blurb,
    beats: {
      start: {
        lines,
        choices: [
          { label: 'Rest a full day.', hint: `1 day. Heal 50% of the wounded. +${food + 1} food from hunting.`,
            do: [{ linger: 1 }, { healAll: 0.5 }, { food: food + 1 }, { end: true }] },
          { label: 'Call up spears from the tribe.', hint: 'Up to 20 refill your goblin units. They leave the walkers.',
            do: [{ draft: 20 }, { end: true }] },
          { label: 'Patch up and keep moving.', hint: 'No delay. Heal 15%.', do: [{ healAll: 0.15 }, { end: true }] }
        ]
      }
    }
  };
}

export const poolScripts = {

  // ======================================================== POOL A (west)
  'heron-ferry': {
    title: 'The Ferry', type: 'battle', blurb: 'A flat boat on a rope. Someone is already aboard.',
    beats: {
      start: {
        lines: [
          ['narr', 'Twelve dead stand on the ferry in rows, facing downriver. The ferryman hauls the rope. He has been dead longer than they have.'],
          ['wick', 'Each of them has a paper tied at the wrist. *Returning soon.* That is her hand.']
        ],
        choices: [
          { label: 'Take the ferry from them.', hint: 'A fight. The toll box is aboard.', do: [{ battle: 'main' }] },
          { label: 'Walk the column round upstream.', hint: '1 day.', do: [{ linger: 1 }, { end: true }] }
        ]
      },
      win: {
        lines: [['narr', 'The boat is yours for an hour. In the ferryman\'s box: coins, and a sack of dried fish.']],
        choices: [{ label: 'Take both.', do: [{ gold: 20 }, { food: 2 }, { end: true }] }]
      }
    },
    battles: {
      main: { title: 'The Ferry', biome: 'river', cap: 3, enemy: [U('spearmanNoShield', 12), U('spearman', 12), U('archer', 10)],
        reward: [60, 85], onWin: 'win', onLoss: null }
    }
  },

  'eel-market': {
    title: 'The Eel Market', type: 'market', blurb: 'Goblin traders on lashed punts, about to leave.',
    beats: {
      start: {
        lines: [
          ['narr', 'Forty punts lashed together. Half the traders are already untying.'],
          ['goblin', 'Buy now or not at all. We go downriver tonight. Spears for hire, smoked eel, whatever you can carry.']
        ],
        choices: [
          { label: 'Trade.', do: [{ shop: { kind: 'goblin', offers: 3, heal: true, title: 'The Eel Market' } }] },
          { label: 'Walk on.', do: [{ end: true }] }
        ]
      }
    }
  },

  'weeping-cairn': {
    title: 'The Weeping Cairns', type: 'shrine', blurb: 'An old goblin burial ground.',
    beats: {
      start: {
        lines: [
          ['narr', 'A hundred cairns on a rise. The stones are wet though it has not rained.'],
          ['wick', 'They hear the bell. Nobody has said their names in a generation. If I say them now they will stay down.']
        ],
        choices: [
          { label: 'Wait while he says them.', hint: '1 day. The tribe takes heart: heal 25%.',
            do: [{ linger: 1 }, { healAll: 0.25 }, { counter: { honor: 1, buried: 1 } }, { goto: 'named' }] },
          { label: 'Take the grave goods.', hint: '+60 gold. The Tide gains 1 day.',
            do: [{ gold: 60 }, { gap: -1 }, { counter: { fear: 1 } }, { goto: 'robbed' }] },
          { label: 'Pass by.', do: [{ end: true }] }
        ]
      },
      named: {
        lines: [['narr', 'By the second hour the tribe is saying them with him. The stones dry from the top down.']],
        choices: [{ label: 'Go on.', do: [{ end: true }] }]
      },
      robbed: {
        lines: [
          ['narr', 'Bronze rings, a good blade, a child\'s bead.'],
          ['wick', 'They will walk now. You woke them.']
        ],
        choices: [{ label: 'Go on.', do: [{ end: true }] }]
      }
    }
  },

  'drowned-orchard': {
    title: 'The Drowned Orchard', type: 'event', blurb: 'Fruit trees standing in flood water.',
    beats: {
      start: {
        lines: [
          ['narr', 'Ripe apples in spring, in a foot of brown water. On every trunk a paper tag: *Returning soon.*'],
          ['hadra', 'The children have not had fruit since autumn.'],
          ['wick', 'This is her planting. I would not put it in a child.']
        ],
        choices: [
          { label: 'Gather it.', hint: '+5 food. The Tide gains 1 day.', do: [{ food: 5 }, { gap: -1 }, { goto: 'gathered' }] },
          { label: 'Read the tags. Learn her hand.', hint: '1 day.', do: [{ linger: 1 }, { flag: 'knows_her_hand' }, { goto: 'tags' }] },
          { label: 'Keep the children away and move on.', do: [{ end: true }] }
        ]
      },
      gathered: {
        lines: [['narr', 'Nobody falls sick. But all that night the bell sounds nearer, as if it had been told where you are.']],
        choices: [{ label: 'Go on.', do: [{ end: true }] }]
      },
      tags: {
        lines: [
          ['narr', 'Hundreds of tags, one hand. Every one bears the same date: the day the last war ended, forty years ago.'],
          ['brakk', 'She has been waiting that long.'],
          ['wick', 'And practising.']
        ],
        choices: [{ label: 'Go on.', do: [{ end: true }] }]
      }
    }
  },

  'toll-goblins': {
    title: 'The Rope', type: 'battle', blurb: 'Another clan holds a crossing.',
    beats: {
      start: {
        branch: [{ cond: { counter: { fear: 2 } }, goto: 'known' }, { goto: 'toll' }]
      },
      toll: {
        lines: [
          ['narr', 'A rope across the causeway and thin goblins behind it with bows. They have children too, further back.'],
          ['goblin', 'Three days of food or fifty gold. We are not moving it for less.']
        ],
        choices: [
          { label: 'Pay in food.', hint: '-3 food.', cond: { food: 3 }, do: [{ food: -3 }, { end: true }] },
          { label: 'Pay in gold.', hint: '-50 gold.', cond: { gold: 50 }, do: [{ gold: -50 }, { end: true }] },
          { label: 'Cut the rope.', hint: 'A fight with goblins.', do: [{ battle: 'main' }] }
        ]
      },
      known: {
        lines: [
          ['goblin', 'Thistlemaw. We heard what you did on the way here. Take the road. Please.'],
          ['narr', 'The rope is on the ground before you reach it.']
        ],
        choices: [{ label: 'Walk through.', do: [{ end: true }] }]
      },
      win: {
        lines: [
          ['narr', 'The bows scatter into the reeds. Their stores are in a dugout by the post.'],
          ['hadra', 'There were children back there, Brakk.']
        ],
        choices: [
          { label: 'Take the stores.', hint: '+4 food.', do: [{ food: 4 }, { counter: { fear: 1 } }, { end: true }] },
          { label: 'Leave them the stores. Let them follow.', hint: '+20 join the tribe.', do: [{ folk: 20 }, { counter: { honor: 1 } }, { end: true }] }
        ]
      }
    },
    battles: {
      main: { title: 'The Rope', biome: 'marsh', cap: 3, enemy: [L('goblinSwordsman', 16), L('goblinArcher', 14)],
        reward: [45, 70], onWin: 'win', onLoss: null }
    }
  },

  'hunters-camp': camp({
    title: 'Hunters\' Camp', blurb: 'A dry hollow with a fire pit.',
    lines: [
      ['narr', 'A hunters\' camp, left in a hurry. The ash is still soft. There are snares set in the reeds.'],
      ['hadra', 'One night, Brakk. Feet are bleeding.']
    ]
  }),

  // ======================================================== POOL B
  'strangers-on-the-road': {
    title: 'A Stranger on the Road', type: 'companion', tags: ['companion'], blurb: 'Someone is following your drum.',
    beats: {
      start: { branch: [{ goto: 'slot:companion' }] },

      pip: {
        lines: [
          ['narr', 'A boy of fourteen sits on a log with a drum across his knees. The drum has an arrow through it.'],
          ['pip', 'Dunnock clan. There were two hundred and four. I have thirty-one names. I say them while I walk so I do not lose any.'],
          ['wick', 'Say me the fifth.'],
          ['pip', 'Ulla. She cut reeds. She laughed before she finished a story.'],
          ['brakk', 'Can you run?']
        ],
        choices: [
          { label: 'Take him as runner.', hint: 'You see farther on the map.',
            do: [{ flag: 'companion_pip' }, { journal: 'Pip, last of the Dunnock, joined as runner.' }, { end: true }] },
          { label: 'Put him with the children.', hint: '+1 to the tribe.', do: [{ folk: 1 }, { end: true }] }
        ]
      },

      odo: {
        lines: [
          ['narr', 'A man in a militia coat with the badge cut off. He watched your column for a long time before he stood up.'],
          ['odo', 'Odo Pell. I was a sergeant until my company started marching in step. I left that night.'],
          ['odo', 'I know every track in this valley that is not a road. Thirty gold.'],
          ['wick', 'He ran from his own.'],
          ['odo', 'And I am alive to guide you.']
        ],
        choices: [
          { label: 'Pay him.', hint: '30 gold. Wild country takes 1 day instead of 2.',
            cond: { gold: 30 }, do: [{ gold: -30 }, { flag: 'companion_odo' }, { journal: 'Odo Pell joined as guide.' }, { end: true }] },
          { label: 'Send him off.', do: [{ end: true }] }
        ]
      },

      skree: {
        lines: [
          ['narr', 'An old goblin woman comes up the bank with five war hounds around her legs.'],
          ['skree', 'Skree, of the Gutter Pack. What is left of it is these.'],
          ['skree', 'They hunt, they smell the dead before you hear the bell, and they go where I go.']
        ],
        choices: [
          { label: 'Take her and the pack.', hint: 'Hounds join. +1 food every second day.',
            do: [{ flag: 'companion_skree' }, { recruit: { typeId: 'goblinHoundHandler', fallbackGold: 60 } }, { journal: 'Skree and the Gutter Pack joined.' }, { end: true }] },
          { label: 'We cannot feed hounds.', do: [{ end: true }] }
        ]
      }
    }
  },

  'bone-cart-raiders': {
    title: 'The Second Cart', type: 'battle', blurb: 'A cart with wrapped wheels, fallen behind.',
    beats: {
      start: {
        lines: [
          ['narr', 'A white cart with cloth on its wheels, one axle cracked, its escort standing around it waiting for orders.'],
          ['wick', 'Under the cover. Red thread. That is Cord.']
        ],
        choices: [
          { label: 'Take the cart.', hint: 'A fight. Part of what was stolen.', do: [{ battle: 'main' }] },
          { label: 'Let it be. The tribe comes first.', do: [{ end: true }] }
        ]
      },
      win: {
        lines: [
          ['narr', 'One bundle of knotted thread, no longer than a forearm. Wick runs the first knot through his fingers.'],
          ['wick', '"Ushka, who held the ford at Nine Elms and was afraid of geese." Somebody knew that. Somebody still does.']
        ],
        choices: [{ label: 'Carry it.', do: [{ counter: { cords: 1, honor: 1 } }, { end: true }] }]
      }
    },
    battles: {
      main: { title: 'The Second Cart', biome: 'marsh', cap: 3, enemy: [U('spearman', 12), U('swordsmanNoShield', 12), U('archer', 10)],
        reward: [55, 80], onWin: 'win', onLoss: null }
    }
  },

  'smugglers-barge': {
    title: 'The Smugglers\' Barge', type: 'market', blurb: 'Hired swords and grain, for coin.',
    beats: {
      start: {
        lines: [
          ['narr', 'A long green barge under the willows, loaded to the rail. The men on it have their hands near their knives.'],
          ['folk', 'Coin first. We sell grain, and we have a few men who have not decided where to go.']
        ],
        choices: [
          { label: 'Trade.', do: [{ shop: { kind: 'human', offers: 3, heal: true, title: 'The Smugglers\' Barge' } }] },
          { label: 'Move on.', do: [{ end: true }] }
        ]
      }
    }
  },

  'boathouse-camp': camp({
    title: 'The Boathouse', blurb: 'A dry boathouse on stilts.',
    lines: [
      ['narr', 'A boathouse on stilts with nets still hanging. A note on the door: *Gone to my sister. Use what you need.*'],
      ['hadra', 'There is room for the sick to lie down off the ground.']
    ]
  }),

  'ferrymans-debt': {
    title: 'The Old Man at the Jetty', type: 'event', blurb: 'A man waits by the water for someone.',
    beats: {
      start: {
        lines: [
          ['narr', 'An old man sits at the end of a jetty. A boat of the dead is moored in midstream.'],
          ['folk', 'Third from the front is my wife. Marnie Dace. I know how she stands. You have someone who says names.']
        ],
        choices: [
          { label: 'Have Wick say her name with him.', hint: '1 day. He knows a back way.',
            do: [{ linger: 1 }, { counter: { honor: 1, buried: 1 } }, { goto: 'named' }] },
          { label: 'We cannot stop for one.', do: [{ end: true }] }
        ]
      },
      named: {
        lines: [
          ['narr', 'Wick says it. The old man says it after him. Out on the water, one figure sits down.'],
          ['folk', 'There is a punt channel behind the island. It will put the bell well behind you.']
        ],
        choices: [{ label: 'Take the channel.', hint: 'You gain 2 days on the Tide.', do: [{ gap: 2 }, { end: true }] }]
      }
    }
  },

  // ======================================================== POOL C
  'counting-party': {
    title: 'The Counting Party', type: 'battle', blurb: 'The dead, with a ledger.',
    beats: {
      start: {
        lines: [
          ['narr', 'Dead in long coats around a well. One holds a ledger and turns its head as your column comes into sight.'],
          ['tallyman', 'Goblins. Armed: noted. Unarmed: {folk}. Please remain where you are.'],
          ['wick', 'His voice, in another throat. If that count reaches him, he will know our numbers.']
        ],
        choices: [
          { label: 'Take the ledger.', hint: 'A fight.', do: [{ battle: 'main' }] },
          { label: 'Back away and go round.', hint: '1 day.', do: [{ linger: 1 }, { end: true }] }
        ]
      },
      win: {
        lines: [
          ['narr', 'Pages of numbers, village by village. On the last, in a different, rounder hand: *Thistlemaw. To be invited, not harmed.*'],
          ['wick', 'She wants you alive.']
        ],
        choices: [{ label: 'Burn it.', do: [{ flag: 'invited' }, { gap: 1 }, { end: true }] }]
      }
    },
    battles: {
      main: { title: 'The Counting Party', biome: 'woodland', cap: 3, enemy: [U('spearman', 12), U('swordsmanNoShield', 12), U('archer', 10)],
        reward: [65, 90], onWin: 'win', onLoss: null }
    }
  },

  'reed-ambush': {
    title: 'The Reed Road', type: 'battle', blurb: 'A narrow road between two reed banks.', two: true,
    beats: {
      start: {
        lines: [
          ['narr', 'The column is strung out along the reed road when the banks on both sides begin to move.'],
          ['skree', 'Both sides. The pack has both.', { flag: 'companion_skree' }],
          ['hadra', 'We are in the middle, Brakk. All of us.']
        ],
        choices: [{ label: 'Hold both banks.', hint: 'Main Column: east bank. Second Column: west bank. A bank that fails lets the dead into the tribe.',
          do: [{ battle: 'main' }] }]
      },
      both: {
        lines: [['narr', 'Both banks hold. The tribe walks through between them without looking left or right.']],
        choices: [{ label: 'Close up the column.', do: [{ end: true }] }]
      },
      half: {
        lines: [['narr', 'One bank gives way. They are among the litters before anyone can turn round.']],
        choices: [{ label: 'Gather who is left.', do: [{ folk: -15 }, { end: true }] }]
      },
      none: {
        lines: [['narr', 'Both banks give way. It is a long time before the road is quiet.']],
        choices: [{ label: 'Gather who is left.', do: [{ folk: -35 }, { food: -3 }, { end: true }] }]
      }
    },
    battles: {
      main: {
        title: 'The East Bank', biome: 'marsh', cap: 3,
        enemy: [U('spearmanNoShield', 12), U('swordsmanNoShield', 12), U('archer', 10)],
        second: { title: 'The West Bank', cap: 2, enemy: [U('spearman', 12), U('swordsmanNoShield', 12)] },
        reward: [70, 95],
        outcomes: { both: 'both', main: 'half', side: 'half', none: 'none' }
      }
    }
  },

  'fever': {
    title: 'Fever', type: 'event', blurb: 'The column has stopped on its own.',
    beats: {
      start: {
        lines: [
          ['narr', 'A farmyard. Twelve of the tribe lie on the straw, shaking. The others stand well back.'],
          ['hadra', 'Two days on their feet will kill them. One night under a roof might not.']
        ],
        choices: [
          { label: 'Stop until the fever turns.', hint: '1 day.', do: [{ linger: 1 }, { counter: { honor: 1 } }, { goto: 'turned' }] },
          { label: 'Buy medicine from the farm\'s last tenant.', hint: '-40 gold. No delay.', cond: { gold: 40 }, do: [{ gold: -40 }, { goto: 'turned' }] },
          { label: 'Leave them water and move.', hint: '12 of the tribe stay behind.', do: [{ folk: -12 }, { counter: { fear: 1 } }, { goto: 'left' }] }
        ]
      },
      turned: {
        lines: [['hadra', 'Ten will walk. Two will be carried. That is better than I said.']],
        choices: [{ label: 'Move.', do: [{ end: true }] }]
      },
      left: {
        lines: [['narr', 'One of them asks Wick to take her name with him. He does. He asks the other eleven for theirs before he will leave.']],
        choices: [{ label: 'Move.', do: [{ end: true }] }]
      }
    }
  },

  'widows-well': {
    title: 'The Well', type: 'event', blurb: 'One good well and one person guarding it.',
    beats: {
      start: {
        lines: [
          ['narr', 'An old human woman stands in front of the only clean well for miles, holding a hay fork. Two children watch from the door.'],
          ['folk', 'Take your water. Then take them. I cannot walk, and what is coming will not be stopped by me.']
        ],
        choices: [
          { label: 'Take the children.', hint: '+2 to the tribe. Clean water: heal 25%.',
            do: [{ folk: 2 }, { healAll: 0.25 }, { counter: { honor: 1 } }, { goto: 'taken' }] },
          { label: 'Water only. We have our own.', hint: 'Heal 25%.', do: [{ healAll: 0.25 }, { goto: 'refused' }] }
        ]
      },
      taken: {
        lines: [['narr', 'She does not wave. She turns the pail over, sits down on it, and faces the road you came by.']],
        choices: [{ label: 'Go on.', do: [{ end: true }] }]
      },
      refused: {
        lines: [['narr', 'The children are still in the doorway when the last of your column passes.']],
        choices: [{ label: 'Go on.', do: [{ end: true }] }]
      }
    }
  },

  'lost-cord': {
    title: 'The Weir', type: 'event', blurb: 'Something red is caught in a broken weir.',
    beats: {
      start: {
        lines: [
          ['narr', 'A broken mill weir, the water fast and deep. Caught on a snag in the middle: a knotted red cord.'],
          ['wick', 'It fell from the cart. The next rise of the river will take it to the sea.']
        ],
        choices: [
          { label: 'Send fighters in on a rope.', hint: 'Some of them will not come out. Recover the Cord.',
            do: [{ hurt: 0.2 }, { counter: { cords: 1, honor: 1 } }, { goto: 'rescued' }] },
          { label: 'Pay boatmen to fetch it.', hint: '-40 gold. Recover the Cord.', cond: { gold: 40 },
            do: [{ gold: -40 }, { counter: { cords: 1 } }, { goto: 'rescued' }] },
          { label: 'Let it go.', do: [{ end: true }] }
        ]
      },
      rescued: {
        lines: [['wick', '"Orrin Greybird, who threw first at Sullow." There. He is still with us.']],
        choices: [{ label: 'Move on.', do: [{ end: true }] }]
      }
    }
  },

  'hounds-in-the-cellar': {
    title: 'The Burnt Inn', type: 'event', blurb: 'Something is alive under the floor.',
    beats: {
      start: {
        lines: [
          ['narr', 'A burnt inn. Dead stand motionless around the cellar hatch. From under it come hounds, hoarse from days of barking.']
        ],
        choices: [
          { label: 'Clear the dead and open the hatch.', hint: 'A fight. Hounds join.', do: [{ battle: 'main' }] },
          { label: 'Walk past.', do: [{ end: true }] }
        ]
      },
      win: {
        lines: [['narr', 'The hounds come up thin and half mad, and then lie down among your fighters as though they had always been there. Their handler\'s stores are below.']],
        choices: [{ label: 'Take them.', do: [{ recruit: { typeId: 'goblinHoundHandler', fallbackGold: 50 } }, { food: 3 }, { end: true }] }]
      }
    },
    battles: {
      main: { title: 'The Burnt Inn', biome: 'woodland', cap: 3, enemy: [U('spearman', 12), U('swordsmanNoShield', 12)],
        reward: [45, 65], onWin: 'win', onLoss: null }
    }
  },

  // ======================================================== POOL D
  'stragglers': {
    title: 'The Tail of the Column', type: 'battle', blurb: 'The slowest have fallen behind.',
    beats: {
      start: {
        lines: [
          ['narr', 'Pip runs up from the rear, out of breath.', { flag: 'companion_pip' }],
          ['hadra', 'Twenty of the slow ones never came over the last rise. There are dead between us and them.']
        ],
        choices: [
          { label: 'Go back for them.', hint: 'A fight.', do: [{ battle: 'main' }] },
          { label: 'Keep walking.', hint: '20 of the tribe are lost.', do: [{ folk: -20 }, { counter: { fear: 1 } }, { goto: 'left' }] }
        ]
      },
      win: {
        lines: [['narr', 'They are in a sheepfold, holding the gate shut with their backs. All twenty walk out.']],
        choices: [{ label: 'Bring them up.', do: [{ counter: { honor: 1 } }, { end: true }] }]
      },
      lost: {
        lines: [['narr', 'You cannot reach the fold. The shouting stops before you have finished falling back.']],
        choices: [{ label: 'Keep walking.', do: [{ folk: -20 }, { end: true }] }]
      },
      left: {
        lines: [['narr', 'Nobody at the front looks back. Hadra does, for as long as there is anything to see.']],
        choices: [{ label: 'Keep walking.', do: [{ end: true }] }]
      }
    },
    battles: {
      main: { title: 'The Sheepfold', biome: 'highland', cap: 3, enemy: [U('spearmanNoShield', 14), U('swordsmanNoShield', 12), U('archer', 10)],
        reward: [45, 65], onWin: 'win', onLoss: 'lost' }
    }
  },

  'choir-of-the-quiet': {
    title: 'The Quiet Choir', type: 'elite', blurb: 'Living humans who walk with her.',
    beats: {
      start: {
        lines: [
          ['narr', 'In a roofless church, living people in grey hum one low note. Around them the dead stand perfectly still. Their packs are full.'],
          ['wick', 'They chose this. The note keeps the dead calm, and the dead keep them company.']
        ],
        choices: [
          { label: 'Attack.', hint: 'A hard fight. Gold, food, a skill point.', do: [{ battle: 'main' }] },
          { label: 'Take the long way round.', hint: '1 day.', do: [{ linger: 1 }, { end: true }] }
        ]
      },
      win: {
        lines: [
          ['narr', 'The note stops. A woman in grey, bleeding, holds the hand of the dead thing beside her.'],
          ['folk', 'He is my brother. Where would you have had me go?']
        ],
        choices: [{ label: 'Take what they carried.', do: [{ gold: 60 }, { food: 4 }, { point: 1 }, { end: true }] }]
      }
    },
    battles: {
      main: { title: 'The Roofless Church', biome: 'ruins', cap: 4,
        enemy: [L('swordsman', 14), L('archer', 12), U('swordsmanNoShield', 12), U('spearman', 12)],
        reward: [110, 150], onWin: 'win', onLoss: null }
    }
  },

  'wedding-on-the-road': {
    title: 'The Other Column', type: 'event', blurb: 'Human refugees with carts.',
    beats: {
      start: {
        lines: [
          ['narr', 'Sixty humans with handcarts, going the same way as you. A few of them carry bows. All of them look at your spears.'],
          ['folk', 'We have grain and nobody who can fight. You have fighters. Let us walk behind your people.']
        ],
        choices: [
          { label: 'Let them walk with you.', hint: '1 day to join the columns. +5 food, 10 bows, 30 more to protect.',
            do: [{ linger: 1 }, { food: 5 }, { folk: 30 }, { counter: { honor: 1 } }, { recruit: { typeId: 'archer', n: 10, name: 'Cart Folk Bows' } }, { goto: 'joined' }] },
          { label: 'Take the grain and leave them.', hint: '+8 food.', do: [{ food: 8 }, { counter: { fear: 2, honor: -1 } }, { goto: 'robbed' }] },
          { label: 'Go your own way.', do: [{ end: true }] }
        ]
      },
      joined: {
        lines: [['narr', 'By evening a goblin child and a human child are riding the same cart. Neither mother likes it. Neither stops it.']],
        choices: [{ label: 'Go on.', do: [{ end: true }] }]
      },
      robbed: {
        lines: [['wick', 'Somebody will say their names. It will not be us.']],
        choices: [{ label: 'Go on.', do: [{ end: true }] }]
      }
    }
  },

  'roadside-shrine': {
    title: 'The Name Wall', type: 'shrine', blurb: 'A human shrine covered in scratched names.',
    beats: {
      start: {
        lines: [
          ['narr', 'A wooden saint in a hollow of the cliff, and the rock around it scratched all over with names, years deep.'],
          ['wick', 'They do it too.']
        ],
        choices: [
          { label: 'Let the tribe cut its dead into the rock.', hint: '1 day. Skill point.', do: [{ linger: 1 }, { counter: { honor: 1 } }, { point: 1 }, { goto: 'cut' }] },
          { label: 'Take the offerings.', hint: '+50 gold.', do: [{ gold: 50 }, { counter: { fear: 1 } }, { end: true }] },
          { label: 'Pass by.', do: [{ end: true }] }
        ]
      },
      cut: {
        lines: [['narr', 'Brakk cuts his mother\'s name last, and deeper than the others.']],
        choices: [{ label: 'Walk on.', do: [{ end: true }] }]
      }
    }
  },

  'grey-market': {
    title: 'The Quarry Market', type: 'market', blurb: 'Seasoned goblin companies for hire. Dear.',
    beats: {
      start: {
        lines: [
          ['narr', 'A tented camp in a quarry: goblin companies without a clan, and a quartermaster selling what the dead have no use for.'],
          ['goblin', 'Proven fighters and dry grain. Prices are what they are. There is no next market.']
        ],
        choices: [
          { label: 'Trade.', do: [{ shop: { kind: 'elite', offers: 3, heal: true, title: 'The Quarry Market' } }] },
          { label: 'Walk on.', do: [{ end: true }] }
        ]
      }
    }
  },

  'burnt-mill-camp': camp({
    title: 'The Burnt Mill', blurb: 'One wall still standing.', food: 1,
    lines: [
      ['narr', 'A mill burnt by its own owner so that nothing would be left to count. One wall keeps the wind off. The cellar is dry.']
    ]
  }),

  // ======================================================== POOL E (east)
  'last-hearth': {
    title: 'The Shepherd\'s Hut', type: 'camp', blurb: 'A roof and a hearth, near the end.',
    beats: {
      start: {
        lines: [
          ['narr', 'A shepherd\'s hut above the lowlands. The youngest are put inside. Everyone else sleeps against the walls.']
        ],
        choices: [
          { label: 'Rest the whole night.', hint: '1 day. Heal 60%.', do: [{ linger: 1 }, { healAll: 0.6 }, { goto: 'talk' }] },
          { label: 'Call up spears from the tribe.', hint: 'Up to 25 refill your goblin units.', do: [{ draft: 25 }, { end: true }] },
          { label: 'Sleep an hour and march.', hint: 'No delay. Heal 20%.', do: [{ healAll: 0.2 }, { end: true }] }
        ]
      },
      talk: {
        lines: [
          ['brakk', 'If I do not get off that causeway, who says my name?'],
          ['wick', 'I will.'],
          ['brakk', 'And if you do not either?'],
          ['wick', 'Then the children will have to have learned it. Sleep, boy.']
        ],
        choices: [{ label: 'Sleep.', do: [{ end: true }] }]
      }
    }
  },

  'armourers-wreck': {
    title: 'The Broken Wagon', type: 'market', blurb: 'A merchant\'s wagon in the ditch.',
    beats: {
      start: {
        lines: [
          ['narr', 'A wagon in the ditch with a broken wheel. Its owner and his guards sit beside it with their weapons across their knees.'],
          ['folk', 'I cannot haul any of this. Make me an offer and it is yours, the men too if they agree.']
        ],
        choices: [
          { label: 'Trade.', do: [{ shop: { kind: 'human', offers: 3, heal: true, title: 'The Broken Wagon' } }] },
          { label: 'Go on.', do: [{ end: true }] }
        ]
      }
    }
  },

  'causeway-sentries': {
    title: 'The Watch Line', type: 'elite', blurb: 'The dead stand in a line across the lowland.',
    beats: {
      start: {
        lines: [
          ['narr', 'Across the flats, evenly spaced as fence posts, stand her dead. Behind them a baggage sledge.'],
          ['wick', 'They are placed to see who comes. Break them and she is blind this side of the chapel.']
        ],
        choices: [
          { label: 'Break the line.', hint: 'A hard fight. The Tide loses 1 day.', do: [{ battle: 'main' }] },
          { label: 'Wait for dark and slip between them.', hint: '1 day.', do: [{ linger: 1 }, { end: true }] }
        ]
      },
      win: {
        lines: [['narr', 'The sledge holds silver and salt meat taken from a dozen villages.']],
        choices: [{ label: 'Load it.', do: [{ gold: 40 }, { food: 3 }, { gap: 1 }, { end: true }] }]
      }
    },
    battles: {
      main: { title: 'The Watch Line', biome: 'river', cap: 4,
        enemy: [U('spearman', 14), U('swordsman', 14), U('spearmanNoShield', 12), U('archer', 12)],
        reward: [100, 140], onWin: 'win', onLoss: null }
    }
  },

  'eve-of-names': {
    title: 'Wick\'s Fire', type: 'event', blurb: 'Wick asks you to sit with him.',
    beats: {
      start: {
        lines: [
          ['wick', 'Sit. There are words that put a standing corpse down. The Naming. A warden learns it. A warlord never has.'],
          ['brakk', 'Why now?'],
          ['wick', 'Because I may not reach the chapel. And you should have something to say there besides threats.']
        ],
        choices: [
          { label: 'Learn it.', hint: '1 day. Skill point. Opens a choice at the chapel.',
            do: [{ linger: 1 }, { flag: 'knows_the_rite' }, { point: 1 }, { end: true }] },
          { label: '"I will use the sword."', do: [{ end: true }] }
        ]
      }
    }
  }
};
