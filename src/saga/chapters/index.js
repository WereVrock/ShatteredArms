// ===== chapters/index.js =====
import { chapter1 } from './ch1/index.js';

// Chapters two and three are outlined in docs/saga-story.md and not yet playable.
const stub = (id, title, blurb) => ({ id, title, subtitle: `Chapter ${id === 2 ? 'Two' : 'Three'}`, blurb, stub: true });

export const Chapters = {
  1: chapter1,
  2: stub(2, 'The Salt Road', 'The goblin dead rise. The Salt Causeway. To be continued.'),
  3: stub(3, 'The Last Funeral', 'The Seamstress at last. To be continued.')
};

export function getChapter(id) { return Chapters[id] || null; }
