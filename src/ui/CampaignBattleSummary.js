// Campaign-only bonus indicator and post-battle report.
import { buildReportElement } from './BattleReport.js';
export function createBonusIndicator() {
  const el = document.createElement('div');
  document.querySelectorAll('.campaign-fast-bonus').forEach(old => old.remove());
  el.className = 'campaign-fast-bonus';
  el.style.cssText = "position:fixed;top:42px;right:110px;z-index:15;color:#e8c060;background:linear-gradient(180deg,#2a2218,#1a140e);border:1px solid #6a4a1e;border-radius:4px;box-shadow:inset 0 0 0 1px #5a3a10,0 2px 4px rgba(0,0,0,.7);padding:6px 9px;font:bold 14px 'Palatino Linotype','Book Antiqua',Palatino,Georgia,serif;text-shadow:0 1px 0 #000;cursor:help";
  el.title = 'Fast battle bonus: starts at 100 gold. Lose 10 gold per full minute for the first 7 minutes, then 1 gold per 10 seconds. Minimum 0. Awarded at battle end.';
  document.body.appendChild(el);
  return el;
}

export function showCampaignBattleSummary(simulation, bonus, won) {
  const overlay = document.createElement('div');
  overlay.className = 'mt-root';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:2000;background:rgba(14,8,3,.78);display:flex;align-items:center;justify-content:center';
  const panel = document.createElement('div');
  panel.style.cssText = 'padding:30px 42px;text-align:center;width:min(560px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto';
  const title = document.createElement('h2');
  title.textContent = won ? 'VICTORY' : 'DEFEAT';
  title.style.cssText = 'letter-spacing:3px;margin:0 0 24px';
  panel.appendChild(title);
  const bonusP = document.createElement('p'); bonusP.textContent = `Fast battle bonus: +${bonus} gold`; panel.appendChild(bonusP);
  panel.appendChild(buildReportElement(simulation, won));
  const button = document.createElement('button');
  button.textContent = 'CONTINUE';
  button.style.cssText = 'margin-top:16px;padding:10px 24px;cursor:pointer;font-size:14px;letter-spacing:1px';
  button.onclick = () => overlay.remove();
  panel.appendChild(button); overlay.appendChild(panel); document.body.appendChild(overlay);
}
