// ===== render/MenuBattleBoot.js =====
// The menu battle is the first WebGL context the game asks for. A browser that
// refuses one (GPU process disabled, or the page blocked after a context loss)
// must not take the whole boot down with it.

import { MainMenuBattleView } from './MainMenuBattleView.js';

const NO_VIEW = { attachTo() {}, onUserToggle() {}, hide() {} };

export function createMenuBattleView() {
  try {
    return new MainMenuBattleView();
  } catch (error) {
    console.error('[gl] no WebGL context at boot', error);
    showNoGraphicsNotice();
    return NO_VIEW;
  }
}

function showNoGraphicsNotice() {
  const el = document.createElement('div');
  el.style.cssText = [
    'position:fixed', 'left:50%', 'top:50%', 'transform:translate(-50%,-50%)',
    'z-index:100000', 'padding:18px 24px', 'border-radius:8px',
    'width:min(380px,84vw)',
    'background:rgba(20,16,12,0.96)', 'color:#eadfc8',
    'border:1px solid #8a7448', 'font:15px/1.45 sans-serif', 'text-align:center'
  ].join(';');

  const title = document.createElement('div');
  title.textContent = '3D graphics could not start';
  title.style.cssText = 'font-size:18px;font-weight:bold';

  const body = document.createElement('div');
  body.textContent = 'Your browser is refusing graphics to the game. Close the browser ' +
    'completely and open it again. If that does not help, restart the computer.';
  body.style.marginTop = '10px';

  const button = document.createElement('button');
  button.textContent = 'Try again';
  button.style.cssText = 'display:block;margin:12px auto 0;padding:6px 18px;cursor:pointer';
  button.addEventListener('click', () => window.location.reload());

  el.append(title, body, button);
  document.body.appendChild(el);
}
