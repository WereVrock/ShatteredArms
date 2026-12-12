// Tuning panel of the sandbox. Edits ChargobHerdConfig in memory only; the
// game changes when the exported values are copied into the config file.
// Goading (charge) has no controls here on purpose.
import { ChargobHerdConfig as H } from '../config/ChargobHerdConfig.js';
import { TIPS, GROUPS, DISTANCE_KEYS, attachTip } from './tips.js';

const STORE = 'chargobsim.tuning.v1';
const DEFAULTS = { ...H };

// [key, label, min, max, step]; a plain string starts a group. Texts: tips.js.
const SLIDERS = [
  'Genel',
  ['speedMult', 'Sürü hızı x', 0.5, 3, 0.05],
  ['panic', 'Panik', 0, 3, 0.05],
  ['power', 'İtme gücü', 0.25, 3, 0.05],
  'Goblinlerin yeri (öne geçme)',
  ['openAngle', 'Açıklık, dururken (rad)', 0.8, 5, 0.05],
  ['driveOpenAngle', 'Açıklık, sürerken (rad)', 0.8, 5.5, 0.05],
  ['keepOff', 'Düşmandan uzak dur', 0, 60, 1],
  ['keepSoft', 'Yaklaşırken fren payı', 0, 40, 1],
  ['moveOffset', 'Yürürken ileri kayma', 0, 80, 2],
  ['ringMargin', 'Sürüye mesafe', 8, 50, 1],
  ['look', 'Yay ileri bakış (rad)', 0.1, 1.5, 0.05],
  ['detourExtra', 'Dolaşma payı', 0, 30, 1],
  ['handSpeed', 'Goblin max hız (px/s)', 40, 300, 5],
  ['handSteer', 'Slota takip (1/s)', 1, 15, 0.5],
  ['headTurn', 'Birlik dönüş hızı', 0.5, 6, 0.1],
  ['backR', 'Beast itme menzili', 5, 40, 1],
  ['backK', 'Beast itme gücü', 0, 12, 0.5],
  'Beast hareketi',
  ['beastSpeed', 'Beast max hız', 40, 250, 5],
  ['beastDrag', 'Sürtünme', 0.5, 6, 0.1],
  ['cohesion', 'Toplanma', 0, 5, 0.1],
  ['sepR', 'Ayrılma mesafesi', 6, 30, 1],
  ['sepK', 'Ayrılma gücü', 0, 60, 1],
  ['pushR', 'Goblin itme menzili', 15, 70, 1],
  ['pushForce', 'Goblin itme kuvveti', 50, 800, 10],
  ['pushback', 'Pushback', 0, 600, 10],
  ['jitter', 'Titreşim', 0, 100, 1],
  'Sakin yürüyüş (yalpalamama)',
  ['calmSideDamp', 'Yana hız sönümü (1/s)', 0, 20, 0.5],
  ['calmSideMax', 'Kalan yana hız', 0, 60, 1],
  ['panicFear', 'Yüksek panik: korku eşiği', 0, 60, 1],
  ['panicShock', 'Yüksek panik: şok eşiği', 0, 10, 0.5],
  'Yürüyüş',
  ['arriveR', 'Varış yarıçapı', 3, 40, 1],
  ['slowR', 'Yavaşlama yarıçapı', 20, 200, 5],
  'Savaş ve korku',
  ['engageR', 'Savaş algı yarıçapı', 40, 300, 5],
  ['pushMin', 'Savaşta min baskı', 0, 1, 0.05],
  ['handlerTargetPenalty', 'Goblin hedef cezası', 1, 20, 0.5],
  ['fearK', 'Korku çarpanı', 0, 3, 0.05],
  ['fearR', 'Korku menzili', 10, 120, 5],
  ['fearF', 'Korku kuvveti', 0, 100, 2],
  ['fearMax', 'Korku tavanı', 0, 150, 5],
  ['fearBreak', 'Dövüşten kopma eşiği', 0, 60, 1],
  ['ctrlNone', 'Kontrol yok (goblin/beast)', 0, 3, 0.1],
  ['ctrlFull', 'Tam kontrol (goblin/beast)', 0.5, 4, 0.1],
  ['looseBoost', 'Kontrolsüz korku artışı', 0, 8, 0.25],
  ['shockAdd', 'Ölüm şoku', 0, 3, 0.1],
  ['shockDecay', 'Şok sönmesi (1/s)', 0, 1, 0.01],
  ['shockFear', 'Şokun korkuya etkisi', 0, 2, 0.05],
  'Stray',
  ['strayMargin', 'Hat dışı payı', 0, 40, 1],
  ['strayTime', 'Dışarıda kalma süresi', 0.05, 2, 0.05],
  ['strayOutward', 'Dışa min hız', 0, 40, 1],
  ['strayRunDist', 'Stray koşu mesafesi (m)', 0, 40, 1],
  ['boltPerShock', 'Şokta kaçma şansı', 0, 0.2, 0.005],
  ['fetchFrac', 'Getiren goblin oranı', 0, 1, 0.05],
  ['fetchReach', 'Yakalama menzili', 8, 50, 1],
  ['fetchSpeed', 'Getirilen stray hızı', 10, 100, 5],
  ['fetchEnemyR', 'Düşman dibinden alma', 0, 80, 2],
  'Başıboş beast',
  ['loneRange', 'Yakında goblin menzili', 20, 150, 5],
  ['loneDelay', 'Yalnız kalma süresi (s)', 0, 10, 0.5],
  ['loneChargePct', 'Charge şansı (%/s)', 0, 40, 1]
];

const TOGGLES = [
  ['noFront', 'Goblinler ön açıklığa girmez'],
  ['turnFirst', 'Önce dön, sonra yürü'],
  ['autoFace', 'Boştayken düşmana dön'],
  ['combatPush', 'Savaşta baskı sürsün'],
  ['selfSave', 'Goblin dibindeki düşmana vurur'],
  ['beastFirst', 'Düşman önce beaste vurur'],
  ['fear', 'Korku'],
  ['handlerValue', 'Goblin ölümü sürüyü sarsar'],
  ['strayOn', 'Stray']
];

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function changed() {
  return Object.keys(DEFAULTS).filter((k) => H[k] !== DEFAULTS[k]);
}

function save() {
  const out = {};
  for (const k of changed()) out[k] = { v: H[k], base: DEFAULTS[k] };
  localStorage.setItem(STORE, JSON.stringify(out));
}

// A stored value is dropped once the file's default has moved.
function load() {
  try {
    const data = JSON.parse(localStorage.getItem(STORE) || '{}');
    for (const [k, e] of Object.entries(data)) {
      if (k in DEFAULTS && DEFAULTS[k] === e.base) H[k] = e.v;
    }
  } catch { /* unreadable storage: keep the defaults */ }
}

export function exportText() {
  const keys = changed();
  if (keys.length === 0) return '// değişiklik yok';
  return keys.map((k) => `  ${k}: ${H[k]},   // eski: ${DEFAULTS[k]}`).join('\n');
}

function footerOf(key) {
  return () => {
    const metres = (v) => (DISTANCE_KEYS.has(key) ? ` px (${+(v * H.metersPerPx).toFixed(1)} m)` : '');
    const show = (v) => (typeof v === 'boolean' ? (v ? 'açık' : 'kapalı') : `${+v.toFixed(3)}${metres(v)}`);
    const hint = typeof DEFAULTS[key] === 'number' ? '  ·  çift tık: dosya değeri' : '';
    return `${key}  ·  şimdi: ${show(H[key])}  ·  dosyada: ${show(DEFAULTS[key])}${hint}`;
  };
}

export function buildTuning(root) {
  load();
  const refreshers = [];
  const output = el('textarea', { rows: 8, readOnly: true, className: 'export' });
  const commit = () => {
    save();
    output.value = exportText();
    for (const r of refreshers) r();
  };

  for (const [key, label] of TOGGLES) {
    const box = el('input', { type: 'checkbox' });
    box.onchange = () => { H[key] = box.checked; commit(); };
    const row = el('label', { className: 'toggle' }, box, ' ' + label);
    refreshers.push(() => { box.checked = H[key]; row.classList.toggle('changed', H[key] !== DEFAULTS[key]); });
    attachTip(row, TIPS[key], footerOf(key));
    root.append(row);
  }

  for (const s of SLIDERS) {
    if (typeof s === 'string') {
      const heading = el('h3', { textContent: s + '  ⓘ' });
      attachTip(heading, { title: s, ...GROUPS[s] });
      root.append(heading);
      continue;
    }
    const [key, label, min, max, step] = s;
    const range = el('input', { type: 'range', min, max, step });
    const value = el('span', { className: 'value' });
    const name = el('span', { textContent: label });
    const row = el('div', { className: 'slider' }, name, range, value);
    range.oninput = () => { H[key] = Number(range.value); commit(); };
    row.ondblclick = () => { H[key] = DEFAULTS[key]; commit(); };
    refreshers.push(() => {
      range.value = H[key];
      value.textContent = String(Math.round(H[key] * 1000) / 1000);
      row.classList.toggle('changed', H[key] !== DEFAULTS[key]);
    });
    attachTip(row, TIPS[key], footerOf(key));
    root.append(row);
  }

  const reset = el('button', { textContent: 'Ayarları sıfırla' });
  reset.onclick = () => { Object.assign(H, DEFAULTS); commit(); };
  const copy = el('button', { textContent: 'Değişenleri kopyala' });
  copy.onclick = () => navigator.clipboard.writeText(exportText());
  const heading = el('h3', { textContent: 'Değişen değerler (ChargobHerdConfig.js)  ⓘ' });
  attachTip(heading, TIPS.export);
  attachTip(reset, TIPS.resetTuning);
  attachTip(copy, TIPS.copy);
  root.append(heading, output, reset, copy);
  commit();
}
