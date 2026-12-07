# THE UNBURIED — a Warlord's Saga (experimental campaign)

Separate from the old campaign (`src/campaign/`). Everything lives in `src/saga/`.
Entry: Main Menu → **Saga (Experimental)**. Own save slot. Nothing in the old campaign was changed.

## One-paragraph pitch

Someone has opened the Cairn of Nine Names and taken the **Cords**, the knotted rolls that keep the
clan's dead at rest. Upriver a bell is waking the human graveyards. **Brakk Thistlemaw**, warlord of
the Mudbanner, follows the thieves east, and behind the warband walks everyone who cannot fight.
This is not about saving the world. It is about getting a tribe across the river country to the salt
alive, and getting its dead back.

## Themes

- **Who do you carry.** Speed, food and the old ones pull against each other.
- **Remembering vs refusing to let go.** The goblin answer is to say the name and put the dead down.
  The villain cannot do the second half.
- **Time is the enemy.** Every kindness costs a day, and the Tide does not stop.

## The tribe (what is at stake)

- **Tribe** (folk, starts 140) and **Food** (days, starts 12). Both are always on screen.
- Each day the tribe eats 1 food; foraging units bring 1 each, Skree 1 every second day.
- No food: 6 folk lost a day. Tide 1 day behind or closer: 4 a day. Tide catches the column: 10
  (won) or 35 (lost).
- Goblin units are refilled from the tribe (camps), so a death in battle is a person from that column.
- Tribe at 0, or the Warlord dead twice: the saga ends.

## The Pale Tide (the pursuit mechanic)

The Seamstress rings her **Bone Bell** and the dead of the river rise. Her Second Host walks behind
Brakk at the pace of the warband and never tires. It is shown on the map as a pale fog rolling in from
the left.

- **Gap**: how many days of road lie between the warband and the Tide's vanguard.
- Moving to the next node costs nothing: the Tide advances at the same speed.
- **Lingering costs gap**: camping (1 day), side errands, burying the dead, fights that go long.
  Some choices buy gap: a rearguard, a burnt bridge, a sacrificed unit.
- Gap 2 or less: Tide pickets (a skeleton unit) join the enemies of ordinary fights.
- Gap 0: **The Tide Catches You**. A forced battle at the current node. Winning pushes the Tide back
  to gap 2 but the next catch is harder (the Tide `level` rises).
- Quests carry **deadlines in days**. Alder-on-Tallow burns on day 8 whether you are there or not.

## Splitting the army (the design rule: no giant battles)

No fight is "bring everything". Every battle has a **field cap** (3 or 4 units).

1. **Detachments** (map screen): *Scout*, *Forage* (food, small risk), *Rearguard* (holds the Tide
   back, bleeds soldiers).
2. **Two-front nodes**: the Main Column is played in real time; the Second Column is simulated first.
   A losing column pulls back at 55% strength; it is not wiped out.
3. Matchups matter against the dead: swords do 1.5x, spears 0.7x, arrows 0.6x. The muster screen says
   so and the default split gives the Second Column the swords.

## Cast

**Brakk Thistlemaw** (player). Warlord; terse. His mother's name is on the Cords.
**Gimmel Wick**. Cairn-warden; keeps the names. Has a secret (chapter 2).
**Hadra**. Elder who speaks for the walking tribe: what it eats, who is falling behind.
**Companions** (one per saga): **Pip Nettle** (scouts), **Odo Pell** (guide: wild country takes 1 day),
**Skree** (hounds; brings food).
**Hesper Dunmoor**. Reeve of Alder-on-Tallow; will trade a bridge for spears.
**Kreel Splitfang**. Warlord of the Red Tusk; the road through his heights has a price.
**The Tallyman**. Counts the living in advance. Boss of chapter 1.
**The Seamstress** (Ysmerel Orrow). Undertaker of drowned Saltmere. Gentle, patient. Wants an end to
funerals.

## The world

The **Tallow Marches**, a river basin. The Tallow runs from the **Knuckles** (goblin cairn hills),
through the **Fens** (Mudbanner land), past the human river towns (**Alder-on-Tallow**,
**Millhaven**, **Heron Ferry**) and into the sea at **Saltmere**, a human port that sank during the
Last War forty years ago. The Seamstress holds the drowned half of it.

Goblin dead cannot yet rise: the Names bind them. Human dead can. That is why, in chapter 1, the
Tide is made of human skeletons: the Drowned Levy, the old war dead of the river churchyards. She
needs the Nine Cords to raise the goblin dead too (chapter 2: the horror of seeing them rise).

*(Art note: goblin skeletons do not exist as models yet. They arrive in chapter 2. Until then the
Tide is human skeletons. See "Model work" at the end.)*

---

# CHAPTER OUTLINES

## Chapter 1 — Bones in the Reeds (detailed below)

Brakk finds the cairn of Slagmire opened and the Nine Cords gone. He follows the bone-cart's tracks
down the Tallow, through human towns that hate him, to the Drowned Chapel at Ashwater where the
Tallyman is waiting. Every day he lingers, the dead behind him get closer. Ends on a stand at
the chapel: whatever you recovered, whoever you saved or abandoned, is what you bring to the
Seamstress's door. She speaks, for the first time, and invites him.

## Chapter 2 — The Salt Road

The Seamstress has the Cords and now the goblin dead rise, Brakk's own father among them. The Tide
is no longer an army but a **procession**: the Tide level has become a literal funeral march, and
it walks *toward* Saltmere to join her. Brakk needs the other clans. Map regions: **Red Tusk
Highlands**, **Hollow-Eye Steppes**, **The Salt Causeway**. Each clan node is a negotiation with
demands, and Kreel Splitfang is both rival and the only man who can open the causeway. Midchapter,
Gimmel Wick confesses: he gave her the Cords, because she promised the names would never be
forgotten. Brakk decides his fate (exile / execute / keep him). Hesper's militia (if allied) arrives
at the causeway; if not, it is a goblin-only march. The chapter's set piece is the **Salt Causeway**:
a tide-flooded road where the army must be split in three (causeway, boats, flank) with two columns
auto-resolved. Ends with the gates of Saltmere and a first sight of the Ossuary.

## Chapter 3 — The Last Funeral

Drowned Saltmere. Fights through the **Choir of the Quiet** (her human cult), the **Ossuary
Cathedral** and the **Long Drawer**, the vault where every dead of the Marches is stitched into a
single body. We learn her truth: her daughter died in the Last War and was never buried, because
Ysmerel could not bring herself to say goodbye. Endings (driven by flags: names spoken, allies
kept, Wick's fate, whether Brakk buried or burned):

- **The Name-Keeper**. Brakk speaks every name aloud, the Tide lies down. The Seamstress last.
- **The Crown**. Brakk takes the Bone Crown. Undying, unburied, feared. Remembered by no one.
- **The Bargain**. Spare her, use her Host against the human kingdoms. A dark road to a lonely throne.

---

# CHAPTER 1 IN DETAIL — Bones in the Reeds

Open country, FTL style: 26 places joined by roads, wild tracks and ferries (data in
`src/saga/chapters/ch1/region.js`, drawn in 3D with placeholder shapes by `SagaMap3D.js`).
Move to a neighbouring place; going back is allowed. Road 1 day, marsh/hill/forest 2 days,
ferry 1 day and 10 gold. The Pale Tide walks east 11 map units a day, so detours let it closer.
Starting gap: 4. Starting day: 0. Starting gold: 120.

## Map: what is where

| Where | Place |
|---|---|
| South-west | **Slagmire** (start, the opened cairn), the Slag Fens |
| North-west | The Knuckles (hill tracks, ferry from Slagmire) |
| Middle, east to west | The Tallow river: crossed by ferries and **Alder Bridge** (two-front, day 8) |
| North, one third | **Alder-on-Tallow** (Hesper, the deadline quest) |
| South, middle | Crow Wood (slow forest tracks) |
| North, two thirds | **Red Tusk Camp** (Kreel), the Red Tusk Heights |
| East end | **The Drowned Chapel** (goal), Ashwater Lowlands, then drowned Saltmere |

Only the chapel is required. Unnamed places draw their content from pool A (west) to pool E (east);
a companion is somewhere in band B. Neighbouring places show their kind, scouts show more.

## Randomised story beats

- **Companion**: Pip / Odo / Skree.
- **Alder complication**: the reeve's son is missing / the granary holds the dead / a goblin sits in
  the stocks.
- **Kreel's price**: fold your banner / pay 6 days of food / leave forty of the tribe with him.
- **The Seamstress at the chapel**: gentle / certain / making an offer.
- Everything else is dealt from five pools (west to east); see `chapters/ch1/pools.js`.

## The fixed places

1. **Slagmire** (start). Carry everyone (1 day) or leave thirty in the reeds. Quest: *Reach the salt*.
2. **Alder-on-Tallow**. Hesper's deal: hold the bridge by **day 8**.
3. **Alder Bridge**. Two fronts. On time, late (burning), alone, or gone after day 12.
4. **Red Tusk Camp**. Kreel's price, or take his stores by force.
5. **The Drowned Chapel** (goal). The Tide may already be there. Cairn knowledge (`knows_the_rite`)
   thins the dead. The Cords counted at the end carry into chapter 2.

---

# Writing rules

- Serious and short. No jokes, no banter.
- Every node is a choice with a visible cost (days, food, people).
- Nothing in a hint reveals a lie the character could not know.
- Goblins swear by names, never by gods.

# Model work this story would want (later)

- **Goblin skeletons** (chapter 2: the Named rise). Needs a bone body with goblin proportions;
  `supportsUndead` flips on in `RaceConfig.goblin` when it exists.
- **Bone cart**, **cairn stones**, **toll bridge** and **chapel ruin** scenery props.
- **Tallyman** unit look: tall skeleton, long coat, tally-stick (a unique `Officer` look).
