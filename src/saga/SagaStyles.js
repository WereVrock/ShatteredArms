// ===== SagaStyles.js =====
// CSS of the Saga screens, injected once. Everything is scoped under .saga-root.
const STYLE_ID = 'saga-styles';

const CSS = `
body > .fs-toggle{z-index:2150 !important}
.champ-root{z-index:2200 !important}
.saga-root{position:fixed;inset:0;z-index:2100;display:none;color:#e6dcc6;font-family:Georgia,'Palatino Linotype',serif;
  background:radial-gradient(ellipse at 30% 20%,#2a2218 0%,#14110d 70%);overflow:hidden;zoom:var(--ui-font-scale,1)}
.saga-root.on{display:flex;flex-direction:column}
.saga-root *{box-sizing:border-box}
.saga-root button{font-family:inherit}
.saga-top{flex:0 0 auto;display:flex;align-items:center;gap:14px;padding:10px 16px;background:linear-gradient(180deg,#2a2016,#1a1510);
  border-bottom:2px solid #6a4a1e;box-shadow:0 2px 10px rgba(0,0,0,.6);flex-wrap:wrap}
.saga-chapter{font-size:15px;letter-spacing:.08em;color:#d8b878;font-weight:bold;margin-right:8px}
.saga-stat{font-size:14px;padding:3px 10px;border:1px solid #4a3a22;border-radius:4px;background:#1c1710;white-space:nowrap}
.saga-stat b{color:#f2dca0}
.saga-stat.tide-near{border-color:#8a3a4a;color:#f0b0b8;background:#2a1418}
.saga-stat.tide-far{border-color:#4a6a4a}
.saga-spacer{flex:1}
.saga-btn{background:linear-gradient(180deg,#5a4020,#3a2810);color:#f2dca0;border:1px solid #8a6a30;border-radius:5px;
  padding:7px 14px;font-size:14px;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,230,170,.18)}
.saga-btn:hover:not(:disabled){background:linear-gradient(180deg,#7a5a2c,#4a3414)}
.saga-btn:disabled{opacity:.4;cursor:default}
.saga-btn.big{padding:11px 26px;font-size:16px}
.saga-btn.ghost{background:transparent;border-color:#5a4a30;color:#b8a888}
.saga-btn.danger{border-color:#8a3a3a;color:#f0b0a8}
.saga-body{flex:1 1 auto;position:relative;min-height:0;display:flex}

/* --- map --- */
.saga-map3d{flex:1 1 auto;position:relative;min-width:0;min-height:0;overflow:hidden;cursor:grab;touch-action:none;user-select:none}
.saga-map3d canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.saga-labels{position:absolute;inset:0;overflow:hidden;pointer-events:none}
.saga-labels>div{position:absolute;left:0;top:0;white-space:nowrap}
.saga-area{margin:-9px 0 0 -70px;width:140px;text-align:center;font-size:13px;letter-spacing:.2em;text-transform:uppercase;color:#f2e6c4;opacity:.6;text-shadow:0 1px 3px #000,0 0 6px #000}
.saga-area.water{color:#a8d8f8}
.saga-tide{margin:-10px 0 0 -4px;font-size:13px;color:#e8d8ff;background:rgba(50,30,80,.85);border:1px solid #a888d8;border-radius:4px;padding:2px 8px}
.saga-site{margin:-13px 0 0 -13px;width:26px;height:26px;pointer-events:auto;cursor:pointer}
.saga-site .gl{display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:50%;border:2px solid #14100a;color:#fff4d8;font-size:14px}
.saga-site.dim .gl{width:18px;height:18px;margin:4px;opacity:.75}
.saga-site.next .gl{border-color:#f8e0a0;box-shadow:0 0 9px #f8e0a0}
.saga-site.here .gl{border-color:#9bd16a;box-shadow:0 0 11px #9bd16a}
.saga-site .nm,.saga-site .sb{position:absolute;left:13px;transform:translateX(-50%);text-shadow:0 1px 2px #000,0 0 5px #000;font-size:13px;color:#fff0cc;pointer-events:none}
.saga-site .nm{top:27px}
.saga-site .sb{top:42px;font-size:11.5px;font-style:italic;color:#c8bc98}
.saga-side{flex:0 0 290px;border-left:1px solid #4a3a22;background:rgba(18,14,10,.82);padding:12px;overflow-y:auto}
.saga-side h3{margin:4px 0 8px;font-size:14px;letter-spacing:.1em;color:#d8b878;text-transform:uppercase}
.saga-quest{border:1px solid #4a3a22;border-radius:5px;padding:7px 9px;margin-bottom:8px;background:#1d1812;font-size:13px;line-height:1.35}
.saga-quest b{color:#f2dca0}
.saga-quest .dl{color:#e0a060;font-size:12px;margin-top:3px}
.saga-quest.late .dl{color:#e06a6a}
.saga-quest.done{opacity:.55}
.saga-quest.failed{opacity:.55;border-color:#6a2a2a}
.saga-hint{font-size:12.5px;color:#a89878;line-height:1.4;margin:6px 0 10px}
.saga-legend{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px;color:#a89878;margin-top:6px}

/* --- dialogue --- */
.saga-scene{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:18px;min-height:0;
  background:radial-gradient(ellipse at 50% 0%,rgba(70,50,30,.45),rgba(10,8,6,.0) 70%)}
.saga-card{width:min(860px,100%);max-height:100%;display:flex;flex-direction:column;background:linear-gradient(180deg,rgba(40,31,22,.97),rgba(22,17,12,.97));
  border:2px solid #6a4a1e;border-radius:9px;box-shadow:0 0 0 1px #2a1a08,inset 0 0 0 1px #b0884833,0 14px 40px rgba(0,0,0,.7)}
.saga-card-head{padding:12px 18px 8px;border-bottom:1px solid #4a3a22;display:flex;align-items:baseline;gap:12px}
.saga-card-title{font-size:22px;color:#f2dca0;font-weight:bold;letter-spacing:.02em}
.saga-card-kind{font-size:12px;color:#a89878;letter-spacing:.14em;text-transform:uppercase}
.saga-log{flex:1 1 auto;overflow-y:auto;padding:12px 18px;min-height:120px;scrollbar-width:thin}
.saga-line{display:flex;gap:12px;margin:0 0 14px;opacity:.62;animation:saga-in .35s ease}
.saga-line.fresh{opacity:1}
@keyframes saga-in{from{opacity:0;transform:translateY(5px)}to{opacity:inherit;transform:none}}
.saga-portrait{flex:0 0 62px;height:62px;border-radius:50%;overflow:hidden;background:#0f0c08}
.saga-portrait-svg{width:100%;height:100%;display:block}
.saga-line.narr .saga-portrait{display:none}
.saga-who{font-size:12.5px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:2px}
.saga-text{font-size:17px;line-height:1.5;color:#e9dfc8}
.saga-line.narr .saga-text{color:#c9bc9a;font-style:normal;border-left:3px solid #6a4a1e;padding-left:12px}
.saga-text em{color:#f2dca0}
.saga-foot{padding:10px 18px 14px;border-top:1px solid #4a3a22;display:flex;flex-direction:column;gap:8px}
.saga-choice{text-align:left;padding:10px 14px;background:linear-gradient(180deg,#3c2c18,#2a1e10);border:1px solid #7a5a28;border-radius:6px;
  color:#f2e6c4;font-size:16px;cursor:pointer;display:flex;flex-direction:column;gap:2px}
.saga-choice:hover:not(:disabled){background:linear-gradient(180deg,#5a4020,#3a2a12);border-color:#c9a54a}
.saga-choice:disabled{opacity:.42;cursor:default}
.saga-choice .hint{font-size:12.5px;color:#c9a870}
.saga-continue{align-self:flex-end}

/* --- modal panels --- */
.saga-modal{position:absolute;inset:0;background:rgba(6,4,2,.72);display:flex;align-items:center;justify-content:center;z-index:5;padding:16px}
.saga-panel{width:min(980px,100%);max-height:100%;overflow-y:auto;background:linear-gradient(180deg,#2a2016,#17120d);border:2px solid #6a4a1e;
  border-radius:9px;padding:16px 20px;box-shadow:0 14px 40px rgba(0,0,0,.75);scrollbar-width:thin}
.saga-panel h2{margin:0 0 4px;font-size:24px;color:#f2dca0}
.saga-panel .sub{color:#a89878;font-size:14px;margin-bottom:12px;line-height:1.4}
.saga-panel .row{display:flex;gap:10px;align-items:center;justify-content:flex-end;margin-top:14px;flex-wrap:wrap}
.saga-units{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:8px}
.saga-unit{border:1px solid #4a3a22;border-radius:6px;background:#1d1812;padding:8px 10px;display:flex;flex-direction:column;gap:4px;font-size:14px}
.saga-unit.sel{border-color:#c9a54a;background:#2a2114}
.saga-unit.sel2{border-color:#6aa0c9;background:#141e28}
.saga-unit .nm{color:#f2dca0;font-weight:bold}
.saga-unit .lv{color:#a89878;font-size:12px;font-weight:normal}
.saga-bar{height:7px;border-radius:3px;background:#0c0a07;border:1px solid #3a2e1c;overflow:hidden}
.saga-bar i{display:block;height:100%;background:linear-gradient(90deg,#6a9a3a,#9ac45a)}
.saga-bar.low i{background:linear-gradient(90deg,#9a3a2a,#c4682a)}
.saga-unit select{background:#120e09;color:#e6dcc6;border:1px solid #5a4a30;border-radius:4px;padding:3px;font-size:13px}
.saga-unit .btns{display:flex;gap:6px;flex-wrap:wrap}
.saga-tag{font-size:11.5px;padding:1px 6px;border-radius:3px;border:1px solid #5a4a30;color:#c9b88a}
.saga-enemy{border:1px solid #6a2a2a;background:#201010;border-radius:6px;padding:8px 12px;margin:10px 0;font-size:14px;line-height:1.5}
.saga-toasts{position:absolute;right:14px;bottom:14px;display:flex;flex-direction:column;gap:6px;z-index:8;pointer-events:none;align-items:flex-end}
.saga-toast{background:rgba(30,22,14,.95);border:1px solid #8a6a30;border-radius:5px;padding:6px 12px;font-size:14px;color:#f2dca0;animation:saga-in .3s ease}
.saga-toast.tide{border-color:#8a3a5a;color:#e8b8d0}
.saga-toast.gold{color:#f4d268}
.saga-toast.hurt{border-color:#8a3a3a;color:#f0a8a0}
.saga-toast.heal{border-color:#4a8a4a;color:#b8e8a8}
.saga-toast.quest{border-color:#4a6aa0;color:#b8d0f0}
.saga-title-screen{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:30px;text-align:center}
.saga-title-screen h1{font-size:46px;margin:0;color:#f2dca0;letter-spacing:.04em;text-shadow:0 3px 8px #000}
.saga-title-screen .chap{font-size:14px;letter-spacing:.3em;color:#a89878;text-transform:uppercase}
.saga-title-screen .blurb{max-width:640px;font-size:18px;line-height:1.6;color:#cdbf9f}
.saga-shop-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}
.saga-offer{border:1px solid #6a4a1e;border-radius:6px;background:#1d1812;padding:10px;display:flex;flex-direction:column;gap:6px;font-size:14px}
.saga-offer .price{color:#f4d268;font-weight:bold}
.saga-progress{height:10px;border-radius:5px;background:#0c0a07;border:1px solid #3a2e1c;overflow:hidden;margin:14px 0}
.saga-progress i{display:block;height:100%;width:0;background:linear-gradient(90deg,#6a4a1e,#d8b878);transition:width .25s}
.saga-journal p{margin:0 0 7px;font-size:14px;line-height:1.4;color:#d0c4a6}
.saga-result-big{font-size:34px;font-weight:bold;letter-spacing:.06em;margin:0 0 6px}
.saga-result-big.win{color:#a8d878}
.saga-result-big.loss{color:#e07a6a}
.saga-lostlist{font-size:14px;line-height:1.55;color:#d0c4a6;margin:8px 0}
html.touch-ui .saga-side{flex-basis:220px}
@media (max-width:820px){.saga-body{flex-direction:column}.saga-side{flex-basis:auto;max-height:34%;border-left:0;border-top:1px solid #4a3a22}.saga-text{font-size:15.5px}}
`;

export function injectSagaStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}
