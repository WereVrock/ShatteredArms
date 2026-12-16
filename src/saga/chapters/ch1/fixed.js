import { legacySkeletonTypeId } from '../../../config/SkeletonMigration.js';

// ===== ch1/fixed.js =====
// Chapter 1, the handcrafted chokepoint nodes. Randomised beats live in
// slots (see ch1/index.js `slots`) and resolve through "slot:<name>".
// A beat with `branch` never shows its own lines: put lines in the target beat.
//
// Undead enemies are human skeletons (goblins cannot rise yet, see the story
// doc). n = soldiers in the unit.
// U = a skeleton of that human line (faction types `skeleton*`), L = a living one.
const U = (typeId, n) => ({ typeId: legacySkeletonTypeId(typeId) || typeId, n });
const L = (typeId, n) => ({ typeId, n });

const MAIN_QUEST = { quest: { id: 'salt', title: 'Reach the salt',
  text: 'Lead the tribe past Ashwater Chapel, where the dead cannot follow. The cart with the Cords went the same way.' } };

const BRIDGE_QUEST = (text) => ({ quest: { id: 'alder-bridge', title: 'Hold Alder Bridge', text, deadlineDay: 8,
  onFail: [{ flag: 'alder_missed' }] } });

export const fixedScripts = {

  // ------------------------------------------------------------------ start
  slagmire: {
    title: 'Slagmire',
    type: 'story',
    blurb: 'The Cairn of Nine Names, open.',
    beats: {
      start: {
        lines: [
          ['narr', 'The Cairn of Nine Names has been opened. The stones are stacked beside the hole, in order. The three sentries lie where they stood.'],
          ['wick', 'The cord-chest is gone.'],
          ['brakk', 'My mother\'s stone?'],
          ['wick', 'Untouched. Her name was in the chest.'],
          ['brakk', 'They lifted the third stone first. Who knows to do that?'],
          ['narr', 'Wick does not answer. Upriver, far off, a bell is ringing.'],
          ['wick', 'That bell wakes the human graveyards. There are many of them between here and the hills. By tonight they will be walking this way.'],
          ['hadra', 'A hundred and forty of us cannot fight, Brakk. Some of the old cannot walk a full day. Say what happens to them.']
        ],
        choices: [
          { label: '"Everyone walks. We carry those who cannot."', hint: '1 day. All 140 come with you.',
            do: [{ linger: 1 }, { flag: 'carried_all' }, { counter: { honor: 1 } }, MAIN_QUEST, { goto: 'walk' }] },
          { label: '"Those who can keep pace come. The rest hide in the reeds."', hint: 'No delay. 30 stay behind.',
            do: [{ folk: -30 }, { flag: 'left_old' }, { counter: { fear: 1 } }, MAIN_QUEST, { goto: 'left' }] }
        ]
      },
      walk: {
        lines: [
          ['narr', 'Doors are pulled off their hinges and made into litters. It takes until the next dawn.'],
          ['hadra', 'We will keep up as long as we can. When we cannot, I will tell you.'],
          ['wick', 'East, past the chapel at Ashwater, the ground turns to salt. The dead do not cross salt.']
        ],
        choices: [{ label: 'East.', do: [{ end: true }] }]
      },
      left: {
        lines: [
          ['narr', 'Nobody argues. An old man takes off his boots and gives them to a child who has none.'],
          ['hadra', 'I will remember which of us were fast enough.'],
          ['wick', 'East, past the chapel at Ashwater, the ground turns to salt. The dead do not cross salt.']
        ],
        choices: [{ label: 'East.', do: [{ end: true }] }]
      }
    }
  },

  // ------------------------------------------------------------------ Alder
  alder: {
    title: 'Alder-on-Tallow',
    type: 'story',
    blurb: 'A human village behind a stockade, above the only bridge.',
    beats: {
      start: {
        branch: [
          { cond: { flag: 'alder_saved' }, goto: 'after_saved' },
          { cond: { flag: 'alder_half' }, goto: 'after_half' },
          { cond: { flag: 'alder_lost' }, goto: 'counted' },
          { cond: { dayAtLeast: 9 }, goto: 'counted' },
          { goto: 'gate' }
        ]
      },
      gate: {
        lines: [
          ['narr', 'An oak stockade, a bridge below it. A woman on the wall holds a spear and has not slept in some days.'],
          ['hesper', 'Stop there. What do you want?'],
          ['brakk', 'A cart. It came this way.'],
          ['hesper', 'Four nights ago. Men in long coats, walking in step. They left this on my gate.'],
          ['narr', 'A notice, in careful handwriting: *Alder-on-Tallow will be counted on the eighth day. Please have everyone present.*'],
          ['wick', 'The Tallyman. Her clerk. What he counts, he takes.']
        ],
        choices: [{ label: 'Hear her out.', do: [{ goto: 'slot:alderComplication' }] }]
      },

      // --- Random complication: one of three, drawn when the map is made.
      comp_son: {
        lines: [
          ['hesper', 'My son went down to the mill ford at dusk. Tam. He is nine. If I leave this wall, the others leave it too.'],
          ['brakk', 'You would ask a goblin.'],
          ['hesper', 'I have asked everyone else.']
        ],
        choices: [
          { label: '"We will look for him."', hint: 'The ford is beside Alder Bridge.',
            do: [{ flag: 'hesper_ally' }, { flag: 'alder_boy' }, { counter: { honor: 1 } },
                 { quest: { id: 'alder-boy', title: 'Find Tam Dunmoor', text: 'Hesper\'s son went to the mill ford, beside Alder Bridge.', deadlineDay: 8 } },
                 { goto: 'deal' }] },
          { label: '"I have my own children to move."', do: [{ goto: 'deal' }] }
        ]
      },
      comp_granary: {
        lines: [
          ['narr', 'She opens the granary doors a hand\'s width. Inside, in the dark, some thirty dead stand shoulder to shoulder, facing the back wall.'],
          ['hesper', 'They walked in two nights ago. They have not moved since.'],
          ['wick', 'They are waiting to be counted. When he arrives they will turn round.'],
          ['hesper', 'I have the parish book. Every burial for sixty years. Is that any use to you?']
        ],
        choices: [
          { label: 'Let Wick read the dead back to rest.', hint: '1 day. They will not rise again.',
            do: [{ linger: 1 }, { flag: 'granary_laid' }, { flag: 'hesper_ally' }, { counter: { honor: 1, buried: 1 } }, { goto: 'granary_laid' }] },
          { label: 'Burn the granary.', hint: 'The village loses its grain.',
            do: [{ flag: 'granary_burnt' }, { counter: { fear: 1 } }, { goto: 'deal' }] },
          { label: 'Leave them standing.', hint: 'They will join the attack on the bridge.',
            do: [{ flag: 'granary_dead' }, { goto: 'deal' }] }
        ]
      },
      granary_laid: {
        lines: [
          ['narr', 'Wick reads one name at a time. At the sixth, a figure sits down. By evening there are only bones on the floor.'],
          ['hesper', 'My husband was the ninth name.'],
          ['wick', 'He is down now.']
        ],
        choices: [{ label: 'Now the bridge.', do: [{ goto: 'deal' }] }]
      },
      comp_prisoner: {
        lines: [
          ['narr', 'A goblin sits in the stocks by the gate, lip split, ribs showing.'],
          ['hesper', 'He was in the bean rows. Forty gold, or he hangs on market day.'],
          ['goblin', 'Rutt, of the Fen Rags. There are fourteen of us in the reeds. Get me out and they are yours.']
        ],
        choices: [
          { label: 'Pay for him.', hint: '40 gold. 14 fighters join.', cond: { gold: 40 },
            do: [{ gold: -40 }, { flag: 'hesper_ally' }, { recruit: { typeId: 'goblinSlave', n: 14, name: 'The Fen Rags' } }, { goto: 'deal' }] },
          { label: 'Take him by force.', hint: '14 fighters join. Hesper will not forget it.',
            do: [{ flag: 'hesper_hostile' }, { counter: { fear: 1 } }, { recruit: { typeId: 'goblinSlave', n: 14, name: 'The Fen Rags' } }, { goto: 'deal_hostile' }] },
          { label: 'Leave him there.', do: [{ goto: 'deal' }] }
        ]
      },

      deal: {
        lines: [
          ['hesper', 'I have thirty spears. They can hold the mill ford. They cannot hold the ford and the bridge.'],
          ['hesper', 'Be on the bridge by the eighth day. Do that and your people eat from our stores.'],
          ['brakk', 'And if we cross tonight and keep walking?'],
          ['hesper', 'Then you will hear the bell behind you and know where it has been.']
        ],
        choices: [
          { label: 'Agree, and rest a day inside the wall.', hint: '1 day. Heal 40%. +4 food.',
            do: [{ linger: 1 }, { healAll: 0.4 }, { food: 4 }, { flag: 'hesper_deal' },
                 BRIDGE_QUEST('Alder is counted on day 8. Be at the bridge by then.'), { end: true }] },
          { label: 'Agree, and keep moving.', hint: 'No delay. +2 food.',
            do: [{ food: 2 }, { flag: 'hesper_deal' },
                 BRIDGE_QUEST('Alder is counted on day 8. Be at the bridge by then.'), { end: true }] },
          { label: '"We do not die for your village."',
            do: [{ flag: 'alder_ignored' }, { counter: { fear: 1 } }, { goto: 'refused' }] }
        ]
      },
      deal_hostile: {
        lines: [
          ['hesper', 'You broke my stocks in front of my own people.'],
          ['hesper', 'The count is on the eighth day. I will be at the ford. Hold the bridge or do not. There will be no bread from me.']
        ],
        choices: [{ label: 'Go.', do: [{ flag: 'hesper_deal' },
          BRIDGE_QUEST('Alder is counted on day 8. Hesper will hold the ford; she gives you nothing.'), { end: true }] }]
      },
      refused: {
        lines: [['hesper', 'Then go. Take your children and go.']],
        choices: [{ label: 'Leave Alder.', do: [{ end: true }] }]
      },

      after_saved: {
        lines: [
          ['narr', 'The gate stands open. Nobody on the wall raises a weapon.'],
          ['hesper', 'Eat. Sleep. Nobody here will say one word against it.']
        ],
        choices: [
          { label: 'Rest a day.', hint: '1 day. Heal 40%. +3 food.', do: [{ linger: 1 }, { healAll: 0.4 }, { food: 3 }, { end: true }] },
          { label: 'Take bread and go.', hint: '+2 food.', do: [{ food: 2 }, { end: true }] }
        ]
      },
      after_half: {
        lines: [
          ['narr', 'Half the roofs are gone. People are loading what is left onto handcarts.'],
          ['hesper', 'We are leaving too. There is nothing to spare. I am sorry for that.']
        ],
        choices: [{ label: 'Let them work.', do: [{ end: true }] }]
      },
      counted: {
        lines: [
          ['narr', 'The gate is open. Tables are laid. Beds are made. There is nobody, and no blood.'],
          ['wick', 'He counted them.'],
          ['narr', 'In the storehouse some sacks are still tied.']
        ],
        choices: [
          { label: 'Take the grain.', hint: '+4 food.', do: [{ food: 4 }, { flag: 'alder_lost' }, { end: true }] },
          { label: 'Touch nothing.', do: [{ flag: 'alder_lost' }, { counter: { honor: 1 } }, { end: true }] }
        ]
      }
    }
  },

  // ------------------------------------------------------------------ Alder Bridge
  'alder-bridge': {
    title: 'Alder Bridge',
    type: 'boss',
    blurb: 'The bridge and the mill ford below it. Two fronts if it comes to a fight.',
    two: true,
    beats: {
      start: {
        branch: [
          { cond: { dayAtLeast: 12 }, goto: 'gone' },
          { cond: { flag: 'alder_ignored' }, goto: 'refused_arrive' },
          { cond: [{ not: 'hesper_deal' }, { dayAtMost: 8 }], goto: 'unmet' },
          { cond: { not: 'hesper_deal' }, goto: 'unmet_late' },
          { cond: { dayAtMost: 8 }, goto: 'ontime' },
          { goto: 'late' }
        ]
      },
      gone: {
        lines: [
          ['narr', 'The bridge is empty. On the slope above, the village stands with its doors open and no smoke from any chimney.'],
          ['wick', 'It is finished here. Days ago.']
        ],
        choices: [{ label: 'Cross.', do: [{ flag: 'alder_lost' }, { questFail: 'alder-bridge' }, { questFail: 'alder-boy' }, { end: true }] }]
      },
      unmet: {
        lines: [
          ['narr', 'A village militia stands on the bridge. On the north road the dead are walking down to them in file, behind a tall one in a long coat.'],
          ['hesper', 'Goblins. I am Hesper, reeve of Alder. I have thirty spears and two crossings. Will you take one?']
        ],
        choices: [
          { label: 'Take the bridge. Send help to the ford.', hint: 'A fight on two fronts.',
            do: [{ flag: 'hesper_deal' }, { battle: 'bridge_ontime' }] },
          { label: 'Cross while they are busy.',
            do: [{ flag: 'alder_lost' }, { counter: { fear: 1 } }, { end: true }] }
        ]
      },
      unmet_late: {
        lines: [
          ['narr', 'The village above the bridge is burning. A few humans still hold the far end with spears. The dead have the near end, and your road.']
        ],
        choices: [{ label: 'Cut a way across.', hint: 'A fight on two fronts: bridge and ford.', do: [{ battle: 'bridge_late' }] }]
      },
      ontime: {
        lines: [
          ['narr', 'Day {day}. The dead come down the north road in file. At their head, a tall one in a long coat, with a tally-stick and a lantern.'],
          ['tallyman', 'Alder-on-Tallow. Three hundred and twelve persons. Please stand where you can be seen.'],
          ['hesper', 'Take the bridge. The ford is mine, but thirty spears will not hold it long. Send what you can.']
        ],
        choices: [{ label: 'Split the warband.', hint: 'Main Column: the bridge. Second Column: the mill ford.',
          do: [{ battle: 'bridge_ontime' }] }]
      },
      late: {
        lines: [
          ['narr', 'Day {day}. The mill is burning. The ford is full of dead and Hesper\'s line has bent back to the houses.'],
          ['hesper', 'You are late. Fight anyway.']
        ],
        choices: [{ label: 'Split the warband.', hint: 'Main Column: the bridge. Second Column: the burning ford.',
          do: [{ battle: 'bridge_late' }] }]
      },
      refused_arrive: {
        lines: [
          ['narr', 'Alder is burning. The dead hold the bridge you need to cross. Hesper stands on her wall and does not look down at you.'],
          ['tallyman', 'A party of goblins. Not on today\'s list. Please wait.']
        ],
        choices: [{ label: 'Force the crossing.', hint: 'Two fronts, and nobody beside you.', do: [{ battle: 'bridge_none' }] }]
      },

      // Outcomes (both = bridge and ford, main = bridge only, side = ford only, none = neither)
      saved: {
        branch: [
          { cond: { flag: 'hesper_hostile' }, goto: 'saved_cold' },
          { goto: 'saved_warm' }
        ]
      },
      saved_warm: {
        lines: [
          ['narr', 'The file breaks on the bridge and at the ford. The Tallyman lowers his lantern, bows, and walks back up the north road.'],
          ['narr', 'Tam Dunmoor was in the mill loft the whole time. He will not let go of his mother\'s coat.', { flag: 'alder_boy' }],
          ['hesper', 'Our stores are open to your people. Some of mine want to march with you. I will not stop them.']
        ],
        choices: [{ label: 'Take them.', hint: 'Militia join. +6 food.',
          do: [{ flag: 'alder_saved' }, { flag: 'hesper_ally' }, { questDone: 'alder-bridge' }, { questDone: 'alder-boy' },
               { counter: { honor: 2 } }, { gold: 60 }, { food: 6 },
               { recruit: { typeId: 'spearman', n: 15, name: 'Alder Militia' } },
               { recruit: { typeId: 'archer', n: 12, name: 'Alder Bowmen' } },
               { gap: 1 }, { end: true }] }]
      },
      saved_cold: {
        lines: [
          ['narr', 'The file breaks on the bridge and at the ford. The Tallyman lowers his lantern, bows, and walks back up the north road.'],
          ['hesper', 'You held. I will not pretend you did not. Now take your people over and do not come back.']
        ],
        choices: [{ label: 'Cross.',
          do: [{ flag: 'alder_saved' }, { questDone: 'alder-bridge' }, { questDone: 'alder-boy' }, { gold: 60 }, { gap: 1 }, { end: true }] }]
      },
      bridge_only: {
        lines: [
          ['narr', 'The bridge holds. The ford does not. The mill is a black wheel standing in the water.'],
          ['hesper', 'Twenty of my thirty. We cannot stay here now.']
        ],
        choices: [
          { label: 'Give them coin for the road.', hint: '30 gold. Some of her spears join.', cond: { gold: 30 },
            do: [{ gold: -30 }, { flag: 'alder_half' }, { flag: 'hesper_ally' }, { counter: { honor: 1 } },
                 { recruit: { typeId: 'spearman', n: 8, name: 'Alder Militia' } },
                 { questDone: 'alder-bridge' }, { questFail: 'alder-boy' }, { end: true }] },
          { label: 'We have our own to feed.',
            do: [{ flag: 'alder_half' }, { questDone: 'alder-bridge' }, { questFail: 'alder-boy' }, { end: true }] }
        ]
      },
      ford_only: {
        lines: [
          ['narr', 'The ford holds and the bridge does not. The dead are in the village for an hour before they are driven out.'],
          ['narr', 'Tam Dunmoor is found under the mill stairs, alive.', { flag: 'alder_boy' }],
          ['hesper', 'There are still people to move. That is more than I expected.']
        ],
        choices: [{ label: 'Move on.', do: [{ flag: 'alder_half' }, { flag: 'hesper_ally' }, { questDone: 'alder-bridge' },
          { questDone: 'alder-boy' }, { gold: 40 }, { food: 2 }, { end: true }] }]
      },
      lost: {
        lines: [
          ['narr', 'There is no last stand. The file simply keeps coming until there is nobody left in front of it.'],
          ['tallyman', 'Three hundred and twelve. Complete. Thank you.']
        ],
        choices: [{ label: 'Get your people away from the river.', hint: '20 of the tribe are lost in the dark.',
          do: [{ flag: 'alder_lost' }, { folk: -20 }, { questFail: 'alder-bridge' }, { questFail: 'alder-boy' }, { end: true }] }]
      }
    },
    battles: {
      bridge_ontime: {
        title: 'Alder Bridge', biome: 'river', cap: 3,
        enemy: [U('spearmanNoShield', 14), U('swordsmanNoShield', 12), U('archer', 10)],
        extra: [{ cond: { flag: 'granary_dead' }, enemy: [U('swordsmanNoShield', 28)] }],
        second: { title: 'The Mill Ford', cap: 2, enemy: [U('spearman', 12), U('spearmanNoShield', 12)] },
        reward: [70, 95],
        outcomes: { both: 'saved', main: 'bridge_only', side: 'ford_only', none: 'lost' }
      },
      bridge_late: {
        title: 'Alder Bridge, burning', biome: 'river', cap: 3,
        enemy: [U('spearmanNoShield', 14), U('swordsmanNoShield', 14), U('archer', 12), U('spearman', 12)],
        extra: [{ cond: { flag: 'granary_dead' }, enemy: [U('swordsmanNoShield', 28)] }],
        second: { title: 'The Burning Ford', cap: 2, enemy: [U('spearman', 14), U('swordsmanNoShield', 12)] },
        reward: [50, 75],
        outcomes: { both: 'bridge_only', main: 'bridge_only', side: 'ford_only', none: 'lost' }
      },
      bridge_none: {
        title: 'Alder Bridge, alone', biome: 'river', cap: 3,
        enemy: [U('spearmanNoShield', 14), U('swordsmanNoShield', 14), U('archer', 12), U('spearman', 12)],
        second: { title: 'The Mill Ford', cap: 2, enemy: [U('spearman', 14), U('swordsmanNoShield', 12), U('archer', 10)] },
        reward: [40, 60],
        outcomes: { both: 'bridge_only', main: 'bridge_only', side: 'lost', none: 'lost' }
      }
    }
  },

  // ------------------------------------------------------------------ Red Tusk
  'kreel-camp': {
    title: 'The Red Tusk Camp',
    type: 'story',
    blurb: 'Another goblin warlord, on high ground, behind a wall.',
    beats: {
      start: {
        lines: [
          ['narr', 'Red Tusk banners on the ridge. A ditch, a stake wall, cook fires. Kreel Splitfang comes out to meet you with his bows behind him.'],
          ['kreel', 'Thistlemaw. I watched your column for an hour. Warriors in front, everyone else dragging behind.'],
          ['brakk', 'Yours walked too, once.'],
          ['kreel', 'I stopped waiting for them.']
        ],
        choices: [{ label: '"What do you want?"', do: [{ goto: 'slot:kreelGambit' }] }]
      },
      gambit_banner: {
        lines: [
          ['kreel', 'Thirty of my blades march with you. Under my banner. Yours is folded and carried.'],
          ['wick', 'A folded banner is how a clan ends, boy.'],
          ['kreel', 'Clans end in other ways. You can hear one behind you.']
        ],
        choices: [
          { label: 'Fold the banner.', hint: '30 raiders join.', do: [{ flag: 'kreel_ally' }, { counter: { honor: -1 } }, { goto: 'allied' }] },
          { label: 'Refuse.', do: [{ flag: 'kreel_rival' }, { counter: { honor: 1 } }, { goto: 'rival' }] }
        ]
      },
      gambit_food: {
        lines: [
          ['kreel', 'My stores are low. Six days of your food buys thirty of my blades.'],
          ['hadra', 'Six days is the children\'s share, Brakk.']
        ],
        choices: [
          { label: 'Pay in food.', hint: '-6 food. 30 raiders join.', cond: { food: 6 },
            do: [{ food: -6 }, { flag: 'kreel_ally' }, { goto: 'allied' }] },
          { label: 'Refuse.', do: [{ flag: 'kreel_rival' }, { goto: 'rival' }] }
        ]
      },
      gambit_shelter: {
        lines: [
          ['kreel', 'Leave your slow ones here. I have a wall and high ground. You march light and reach the chapel before it closes.'],
          ['wick', 'He counts what he is given. I do not know what he does with the count.'],
          ['hadra', 'Forty of us would not see another week of walking. That is also true.']
        ],
        choices: [
          { label: 'Leave forty with him.', hint: '40 leave the column. You gain 1 day on the Tide.',
            do: [{ folk: -40 }, { gap: 1 }, { flag: 'folk_with_kreel' }, { goto: 'sheltered' }] },
          { label: 'Nobody stays.', do: [{ flag: 'kreel_rival' }, { counter: { honor: 1 } }, { goto: 'rival' }] }
        ]
      },
      sheltered: {
        lines: [
          ['narr', 'Forty go in through the gate. Some of them look back until it shuts. Kreel does not say when, or whether, you will see them again.']
        ],
        choices: [{ label: 'March.', do: [{ journal: 'Forty of the tribe stayed behind Kreel\'s wall.' }, { end: true }] }]
      },
      allied: {
        lines: [
          ['kreel', 'Good. One thing, so we understand each other. If the choice is between my blades and your mothers, I will not need long.']
        ],
        choices: [{ label: 'March. Keep him in sight.',
          do: [{ recruit: { typeId: 'goblinSwordsman', n: 30, name: 'Red Tusk Raiders', level: 2 } },
               { journal: 'The Red Tusk raiders joined the march.' }, { end: true }] }]
      },
      rival: {
        lines: [
          ['kreel', 'Then walk. Know this, because we were young together: the coat-men have a list, and your name is near the top of it.']
        ],
        choices: [
          { label: 'Leave the camp.', do: [{ end: true }] },
          { label: 'Take his stores by force.', hint: 'A hard fight. Food and gold if you win.', do: [{ flag: 'kreel_fought' }, { battle: 'kreel_fight' }] }
        ]
      },
      fought_won: {
        lines: [
          ['narr', 'The wall is down. Kreel sits in the ditch holding his arm and watches your people carry out his sacks.'],
          ['kreel', 'Now you are a warlord. How does it sit?']
        ],
        choices: [{ label: 'Do not answer.', do: [{ gold: 80 }, { food: 6 }, { counter: { fear: 2 } }, { end: true }] }]
      },
      fought_lost: {
        lines: [['kreel', 'Go. I will not waste arrows on you. The dead are a day closer than when you started.']],
        choices: [{ label: 'Fall back down the hill.', do: [{ end: true }] }]
      }
    },
    battles: {
      kreel_fight: {
        title: 'The Red Tusk Wall', biome: 'highland', cap: 3,
        enemy: [L('goblinSwordsman', 24), L('goblinSpearman', 24), L('goblinArcher', 18)],
        reward: [80, 110],
        onWin: 'fought_won', onLoss: 'fought_lost'
      }
    }
  },

  // ------------------------------------------------------------------ the chapel
  'drowned-chapel': {
    tideAware: true,
    title: 'The Drowned Chapel',
    type: 'boss',
    blurb: 'The way to the salt runs past it. The cart is inside.',
    two: true,
    beats: {
      start: {
        lines: [
          ['narr', 'Ashwater Chapel stands in black water, roofless. In the nave, a white cart. Beyond it a stone causeway runs east, and the land at the end of it is white.'],
          ['narr', 'Salt.'],
          ['tallyman', 'Warlord Thistlemaw. You are expected. Persons with you: {folk}, and those who carry weapons.'],
          ['tallyman', 'She has asked that you not be harmed. The others are not mentioned.'],
          ['narr', 'Red Tusk raiders close up on your flank and wait for your word.', { flag: 'kreel_ally' }],
          ['brakk', 'Then the others are going past you.']
        ],
        choices: [{ label: 'Look at the ground.', do: [{ goto: 'where' }] }]
      },
      where: {
        branch: [
          { cond: { gapAtMost: 1 }, goto: 'tide_here' },
          { goto: 'standing' }
        ]
      },
      tide_here: {
        lines: [
          ['narr', 'The bell, behind you, close. The road you came by is grey with shoulders from one side to the other.'],
          ['hadra', 'There is nowhere to wait, Brakk. We cross while you fight or we do not cross.']
        ],
        choices: [
          { label: 'Hold the nave and the causeway.', hint: 'The Tide joins the fight. Main Column: the nave. Second Column: the causeway.',
            do: [{ battle: 'chapel_tide' }] }
        ]
      },
      standing: {
        lines: [
          ['narr', 'The Tide is about {gap} days back. The causeway is narrow and there are dead on it. The tribe cannot cross until it is held.'],
          ['wick', 'The cart is in the nave. The children are on the road. You will want to be in both places.']
        ],
        choices: [
          { label: 'Storm the nave. Send a column to the causeway.', hint: 'Main Column: the nave. Second Column: the causeway.',
            do: [{ battle: 'chapel_main' }] },
          { label: 'The same, with Wick speaking the Naming as you go in.', hint: 'Many of the dead in the nave will lie down.',
            cond: { flag: 'knows_the_rite' }, do: [{ battle: 'chapel_rite' }] }
        ]
      },

      // Outcomes
      voice: {
        lines: [
          ['narr', 'The Tallyman folds at the knees. His lantern goes out in the water. The chest on the cart is open.'],
          ['narr', 'From inside it comes the small, clear note of a bone whistle.']
        ],
        choices: [{ label: 'Listen.', do: [{ goto: 'slot:seamstressVoice' }] }]
      },
      voice_gentle: {
        lines: [
          ['seamstress', 'Brakk. You carried the old ones all this way. I know what that costs.'],
          ['seamstress', 'You will lose more of them. Cold, fever, age. Come to Saltmere and nobody you love will ever be put in the ground again.']
        ],
        choices: [{ label: '"Give back what you took."', do: [{ goto: 'ending' }] }]
      },
      voice_certain: {
        lines: [
          ['seamstress', 'You think the salt is the end of it. It is only the edge of my own country.'],
          ['seamstress', 'You are walking your people to my door, Brakk. I have only to leave it open.']
        ],
        choices: [{ label: '"Give back what you took."', do: [{ goto: 'ending' }] }]
      },
      voice_offer: {
        lines: [
          ['seamstress', 'Your dead will not rise for a stranger. They will rise for a name they know.'],
          ['seamstress', 'Be that voice for me, and the living of your tribe will not be touched. Not one.']
        ],
        choices: [{ label: '"Give back what you took."', do: [{ goto: 'ending' }] }]
      },
      ending: {
        lines: [
          ['seamstress', 'You have what was left in the chest. The rest are with me. I have set a place for you at Saltmere. And one for your mother.'],
          ['brakk', 'Do not say her name.'],
          ['seamstress', 'I say it every morning.'],
          ['narr', 'The whistle stops. Wick gathers the knotted cords out of the chest and counts them twice.']
        ],
        choices: [{ label: 'Take the tribe onto the salt.', do: [{ questDone: 'salt' }, { chapterEnd: true }] }]
      },
      lost_here: {
        lines: [
          ['narr', 'The nave is lost. What is left of the column gets out along the causeway in the dark, carrying whoever can be lifted.'],
          ['narr', 'They do not stop until the ground crunches underfoot. The cart is gone. So is the chest.'],
          ['wick', 'We are alive. She has the names.']
        ],
        choices: [{ label: 'Count who is left.', do: [{ flag: 'chapel_lost' }, { questDone: 'salt' }, { chapterEnd: true }] }]
      }
    },
    battles: {
      chapel_main: {
        title: 'The Nave of Ashwater', biome: 'ruins', cap: 4,
        enemy: [U('spearman', 14), U('swordsman', 14), U('swordsmanNoShield', 12), U('archer', 12)],
        second: { title: 'The Causeway', cap: 2, enemy: [U('spearmanNoShield', 14), U('swordsmanNoShield', 14)] },
        reward: [110, 140],
        outcomes: { both: 'voice', main: 'voice', side: 'lost_here', none: 'lost_here' },
        outcomeFx: {
          both: [{ counter: { cords: 3 } }],
          main: [{ counter: { cords: 2 } }, { folk: -25 }],
          none: [{ folk: -40 }]
        }
      },
      chapel_rite: {
        title: 'The Nave of Ashwater', biome: 'ruins', cap: 4,
        enemy: [U('spearman', 14), U('swordsman', 14)],
        second: { title: 'The Causeway', cap: 2, enemy: [U('spearmanNoShield', 14), U('swordsmanNoShield', 14)] },
        reward: [110, 140],
        outcomes: { both: 'voice', main: 'voice', side: 'lost_here', none: 'lost_here' },
        outcomeFx: {
          both: [{ counter: { cords: 3 } }],
          main: [{ counter: { cords: 2 } }, { folk: -25 }],
          none: [{ folk: -40 }]
        }
      },
      chapel_tide: {
        title: 'The Drowned Chapel', biome: 'ruins', cap: 4,
        enemy: [U('spearman', 14), U('swordsman', 14), U('swordsmanNoShield', 12), U('archer', 12), U('spearmanNoShield', 14)],
        second: { title: 'The Causeway', cap: 2, enemy: [U('spearmanNoShield', 16), U('swordsmanNoShield', 14), U('archer', 10)] },
        reward: [90, 120],
        outcomes: { both: 'voice', main: 'voice', side: 'lost_here', none: 'lost_here' },
        outcomeFx: {
          both: [{ counter: { cords: 2 } }, { folk: -10 }],
          main: [{ counter: { cords: 1 } }, { folk: -40 }],
          side: [{ folk: -10 }],
          none: [{ folk: -60 }]
        }
      }
    }
  }
};
