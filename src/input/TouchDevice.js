// True on phones and tablets (the PRIMARY pointer is a finger). A PC with a
// touchscreen still reports a fine pointer, so it keeps the desktop UI.
// ?touch=1 / ?touch=0 forces it, for testing on a PC.
export function isTouchDevice() {
  const forced = new URLSearchParams(window.location.search).get('touch');
  if (forced !== null) return forced !== '0';
  return !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
}
