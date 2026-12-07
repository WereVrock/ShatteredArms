// ===== Characters.js =====
// Speakers of the Saga. `look` picks the portrait drawn by SagaPortrait.
export const Characters = {
  narr:      { name: '', look: null, color: '#b9a98a', narration: true },
  brakk:     { name: 'Brakk Thistlemaw', look: 'goblin-warlord', color: '#9bc16a' },
  wick:      { name: 'Gimmel Wick', look: 'goblin-elder', color: '#c8b27a' },
  hadra:     { name: 'Hadra', look: 'goblin-hag', color: '#c9a58a' },
  pip:       { name: 'Pip Nettle', look: 'goblin-kid', color: '#b8d27a' },
  skree:     { name: 'Skree', look: 'goblin-hag', color: '#a7a06a' },
  odo:       { name: 'Odo Pell', look: 'human-rogue', color: '#c89a72' },
  hesper:    { name: 'Hesper Dunmoor', look: 'human-reeve', color: '#d0a47c' },
  kreel:     { name: 'Kreel Splitfang', look: 'goblin-rival', color: '#d26a5a' },
  tallyman:  { name: 'The Tallyman', look: 'skeleton-coat', color: '#e5ddc8' },
  seamstress:{ name: 'The Seamstress', look: 'veil', color: '#c9b6e0' },
  levy:      { name: 'The Levy', look: 'skeleton', color: '#d8d2c0' },
  folk:      { name: '', look: 'human', color: '#c89a72' },
  goblin:    { name: '', look: 'goblin', color: '#9bc16a' }
};

export function speakerOf(id) {
  return Characters[id] || { name: id, look: 'human', color: '#c8b27a' };
}
