// UI interaction sounds: one entry per file in sounds/ (<id>.mp3). All from
// freesound.org, CC0 (public domain, no credit needed). Separate catalog
// from SfxCatalog.js (battle sounds) because these play from UI code, not
// the sim, and are switched on their own in Settings > Audio.
//
// group = the UiSfxManager sound it plays for: 'click' (buttons), 'toggle'
// (checkboxes/selects), 'confirm' (positive feedback), 'error' (invalid
// action), 'hover' (available, not wired to a global listener — too noisy
// for every pointer pass).

const FS = 'freesound.org/people/';
const e = (id, group, title, author, sound) =>
  ({ id, group, title, author, license: 'CC0', url: `${FS}${author}/sounds/${sound}/` });

export const UI_SFX_FILES = [
  e('uiclick1', 'click', 'SFX UI Button Click', 'suntemple', 253168),
  e('uiclick2', 'click', 'UI Click 1', 'CAT-FOX_ALEX', 883620),

  e('uihover1', 'hover', 'UIHover2.wav', 'wobesound', 488382),
  e('uihover2', 'hover', 'UI hover item', 'steaq', 757328),

  e('uiconfirm1', 'confirm', 'UI_Confirm', 'MATUSTRM', 836200),
  e('uiconfirm2', 'confirm', 'UI Notification - Success', 'lowve', 772277),

  e('uierror1', 'error', 'ui error1', 'Tissman', 563583),
  e('uierror2', 'error', 'PC Game UI Error', 'plasterbrain', 423169),

  e('uitoggle1', 'toggle', 'UI Toggle Switch On', 'Qvantor', 878244),
  e('uitoggle2', 'toggle', 'Click 01_Minimal UI Sounds', 'cabled_mess', 370962)
];
