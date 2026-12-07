// Recorded battle sounds: one entry per file in sounds/ (<id>.mp3).
// All from freesound.org (hq mp3 previews). License is CC0 (no credit
// needed) or CC-BY (credit REQUIRED: keep sounds/CREDITS.txt and the in-game
// credits in step with this list). Never add NonCommercial or Sampling+.
//
// group = the SfxManager sound it plays for. Each file can be switched off
// on sfx-test.html (SettingsStore.sfxDisabled).

const FS = 'freesound.org/people/';
const e = (id, group, title, author, license, sound) =>
  ({ id, group, title, author, license, url: `${FS}${author}/sounds/${sound}/` });

export const SFX_FILES = [
  e('hit1', 'hit', 'Sword Impact', 'velcronator', 'CC0', 733887),
  e('hit2', 'hit', 'Sword hits the body', 'vdovitsky', 'CC0', 411122),
  e('hit3', 'hit', 'Sword Penetration', 'ethanchase7744', 'CC0', 474577),
  e('hit4', 'hit', 'Sword Hit', 'qubodup', 'CC0', 442769),
  e('hit5', 'hit', 'Slicing through flesh', 'NeoSpica', 'CC0', 504615),
  e('hit6', 'hit', 'Bloody Blade', 'Kreastricon62', 'CC0', 323525),
  e('hit7', 'hit', 'Sword Stab Body Hit', '-GeorgeDiamond-', 'CC-BY 4.0', 718259),
  e('hit8', 'hit', 'Tyrael - Sword Slice Flesh - 02', 'SoundFlakes', 'CC-BY 4.0', 492254),

  e('arrowhit1', 'arrowHit', 'Arrow', 'thecrow_br', 'CC0', 574044),
  e('arrowhit2', 'arrowHit', 'Arrow strike', 'plantmonkey', 'CC0', 410751),
  e('arrowhit3', 'arrowHit', 'Arrow Impact', 'Twisted_Euphoria', 'CC0', 205938),
  e('arrowhit4', 'arrowHit', 'Arrow_Hit_1', 'Mythmazter', 'CC0', 708223),
  e('arrowhit5', 'arrowHit', 'Bow Impact', 'EminYILDIRIM', 'CC0', 536066),

  e('fire1', 'fire', 'Bow Release 4', 'Ali_6868', 'CC0', 384917),
  e('fire2', 'fire', 'Arrow Loose and Flyby', 'saturdaysoundguy', 'CC0', 394180),
  e('fire3', 'fire', 'Bow_release', 'PorkMuncher', 'CC0', 263675),
  e('fire4', 'fire', 'Bow Release', 'sgossner', 'CC-BY 4.0', 209399),
  e('fire5', 'fire', 'Arrow_loose01', 'SonoFxAudio', 'CC-BY 4.0', 649335),
  e('fire6', 'fire', 'Regular Arrow Shot', 'brendan89', 'CC-BY 3.0', 321552),

  e('block1', 'block', 'My Sword Hit 1', 'freefire66', 'CC0', 175949),
  e('block2', 'block', 'Single Sword Hit', 'MTJohnson', 'CC0', 426322),
  e('block3', 'block', 'Swords Clash HQ #2', 'Christopherderp', 'CC0', 364530),
  e('block4', 'block', 'Sword_Clash (7)', 'JohnBuhr', 'CC0', 326868),
  e('block5', 'block', 'Sword Clash', 'loudernoises', 'CC0', 334169),
  e('block6', 'block', 'SwordClash09', '32cheeseman32', 'CC-BY 4.0', 180828),
  e('block7', 'block', 'Shield Bash Impact', 'Hybrid_V', 'CC-BY 3.0', 319590),
  e('block8', 'block', 'shield guard', 'nekoninja', 'CC0', 370203),
  e('block9', 'block', 'Shield Hit 1', 'FiveBrosStopMosYT', 'CC-BY 4.0', 558972),
  e('block10', 'block', 'Shield Slam 1', 'CTCollab', 'CC-BY 3.0', 223629),

  e('break1', 'break', 'Shield Breaking With Bludgeon', 'SoundFlakes', 'CC-BY 4.0', 492237),
  e('break2', 'break', 'Crate Break 4', 'kevinkace', 'CC0', 66780),
  e('break3', 'break', 'Wood Crate Destory 2', 'Bertsz', 'CC0', 500901),
  e('break4', 'break', 'wooden plank snap', 'Tomlija', 'CC-BY 3.0', 98056),

  e('death1', 'death', 'Grunt1 - Death Pain', 'tonsil5', 'CC0', 416839),
  e('death2', 'death', 'Grunt2 - Death Pain', 'tonsil5', 'CC0', 416838),
  e('death3', 'death', 'PainGrunts_09', 'MrFossy', 'CC0', 547209),
  e('death4', 'death', 'Male Death Sound', 'Blankened', 'CC0', 554443),
  e('death5', 'death', 'MaleDeathSound13', 'Blankened', 'CC0', 577032),
  e('death6', 'death', 'male_hurt9', 'micahlg', 'CC0', 413186),
  e('death7', 'death', 'pain1', 'DeltaCode', 'CC0', 668352),

  e('thud1', 'thud', 'Body fall', 'DylanTheFish', 'CC0', 417994),
  e('thud2', 'thud', 'BODY FALL - V HVY - DIRT', 'leonelmail', 'CC0', 504626),
  e('thud3', 'thud', 'Body falling on the ground 1', 'ihitokage', 'CC0', 395331)
];

// Synthesised fallback of a group, as a pseudo-file id (can be disabled too).
export const synthId = group => 'synth:' + group;
