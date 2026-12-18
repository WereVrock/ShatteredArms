// Credits overlay, opened from the main menu. Sound credits come from
// audio/SfxCatalog.js, so a new sound file shows up here automatically.
// CC-BY entries MUST stay visible here (their license requires credit).
import { SFX_FILES } from '../audio/SfxCatalog.js';

const LICENSE_URL = {
  'CC-BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC-BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'CC0': 'https://creativecommons.org/publicdomain/zero/1.0/'
};

function el(tag, css, text) {
  const n = document.createElement(tag);
  if (css) n.style.cssText = css;
  if (text != null) n.textContent = text;
  return n;
}

function link(href, text) {
  const a = el('a', 'color:#d8b878;', text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}

function soundLine(f) {
  const row = el('div', 'padding:6px 0;border-bottom:1px solid rgba(176,136,72,0.2);font-size:14px;line-height:1.4;');
  row.append(`"${f.title}" by `, link('https://' + f.url, f.author), ' — ');
  row.append(link(LICENSE_URL[f.license] || LICENSE_URL['CC0'], f.license));
  return row;
}

export function showCredits() {
  const overlay = el('div',
    'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,0.75);display:flex;' +
    'align-items:center;justify-content:center;padding:12px;box-sizing:border-box;');
  const box = el('div',
    'width:min(640px,100%);max-height:100%;overflow-y:auto;box-sizing:border-box;padding:18px 20px;' +
    'background:linear-gradient(180deg,rgba(38,30,22,0.98),rgba(20,16,12,0.98));color:#eee;' +
    'border:2px solid #6a4a1e;border-radius:8px;box-shadow:inset 0 0 0 1px #b08848;font-family:inherit;');
  const onKey = e => {
    if (e.code !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    close();
  };
  const close = () => {
    window.removeEventListener('keydown', onKey, true);
    overlay.remove();
  };
  window.addEventListener('keydown', onKey, true);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });

  box.append(el('h2', 'margin:0 0 12px;color:#d8b878;text-align:center;', 'Credits'));

  box.append(el('h3', 'margin:14px 0 4px;color:#d8b878;font-size:16px;', 'Sound effects'));
  box.append(el('p', 'margin:0 0 8px;font-size:13px;opacity:0.8;',
    'From freesound.org. Pitch is varied slightly in game; the audio is otherwise unchanged.'));

  const groups = [
    ['Licensed under Creative Commons Attribution', SFX_FILES.filter(f => f.license.startsWith('CC-BY'))],
    ['Public domain (CC0) — thanks to', SFX_FILES.filter(f => !f.license.startsWith('CC-BY'))]
  ];
  for (const [head, files] of groups) {
    if (!files.length) continue;
    box.append(el('div', 'margin:12px 0 2px;font-weight:bold;font-size:14px;', head));
    for (const f of files) box.append(soundLine(f));
  }

  const btn = el('button',
    'display:block;margin:18px auto 0;padding:10px 28px;font-size:16px;cursor:pointer;color:#eee;' +
    'background:#2a2f3a;border:1px solid #6a4a1e;border-radius:6px;', 'Close');
  btn.onclick = close;
  box.append(btn);

  overlay.append(box);
  document.body.append(overlay);
  return close;
}
