// ===== ArmyManagerView.js =====
// Modal for arranging the campaign army. Two areas:
//   Fielded  - units that join the next battle (shows open slots)
//   Reserve  - units that stay home; only shown while it holds units
//
// Interaction (HTML5 drag and drop):
//   - drag a card to the other area to move it
//   - drop a reserve card on a fielded card to swap them
//   - double-click a card to send it to the other area
//   - "Fill open slots" fills the open slots from the reserve
//
// Pure UI. It renders what config.getModel() returns and reports gestures
// through callbacks that answer true (changed) or false (rejected).
//
// config = {
//   getModel() -> { cap, fielded: Card[], reserve: Card[], openSlots, canFill },
//   onDropOnCard(dragId, targetId) -> boolean,
//   onDropOnPane(dragId, 'fielded' | 'reserve') -> boolean,
//   onFill() -> boolean,
//   onCardRightClick(id, element),
//   onClose()
// }
// Card = { id, name, imageHtml, level, aliveCount, maxCount, depleted, locked }
//
// Styles live in ArmyManagerStyles.js (all classes prefixed `amv-`).

import { attachRankBadge } from './UnitRank.js';
import { ensureArmyManagerStyles } from './ArmyManagerStyles.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export class ArmyManagerView {
  constructor() {
    ensureArmyManagerStyles();
    this.root = el('div', 'amv-root');
    this.root.addEventListener('mousedown', (e) => this._onRootMouseDown(e));
    document.body.appendChild(this.root);

    this._config = null;
    this._dragId = null;
  }

  isOpen() {
    return this.root.style.display === 'flex';
  }

  show(config) {
    this._config = config;
    this._dragId = null;
    this._render();
    this.root.style.display = 'flex';
    if (!this._onKeyDown) this._onKeyDown = (e) => this._handleKey(e);
    document.addEventListener('keydown', this._onKeyDown);
  }

  close() {
    if (!this.isOpen()) return;
    this.root.style.display = 'none';
    if (this._onKeyDown) document.removeEventListener('keydown', this._onKeyDown);
    const cb = this._config ? this._config.onClose : null;
    this._config = null;
    this._dragId = null;
    if (cb) cb();
  }

  _handleKey(e) {
    if (e.code === 'Escape' && this.isOpen()) this.close();
  }

  // A click on the backdrop closes the modal.
  _onRootMouseDown(e) {
    if (e.target === this.root) this.close();
  }

  // --- rendering ---------------------------------------------------------

  _render() {
    const cfg = this._config;
    if (!cfg) return;
    this._endDrag();
    const model = cfg.getModel();
    const hasReserve = model.reserve.length > 0;

    this.root.innerHTML = '';
    const panel = el('div', 'amv-panel');
    panel.appendChild(this._buildHeader());

    const body = el('div', 'amv-body');
    body.appendChild(this._buildFieldedPane(model, hasReserve));
    if (hasReserve) body.appendChild(this._buildReservePane(model));
    panel.appendChild(body);

    panel.appendChild(this._buildFooter());
    this.root.appendChild(panel);
  }

  _buildHeader() {
    const header = el('div', 'amv-header');
    const text = el('div', 'amv-header-text');
    text.appendChild(el('div', 'amv-title', 'Manage army'));
    text.appendChild(el('div', 'amv-subtitle',
      'Only units in the Fielded area join the next battle.'));
    header.appendChild(text);

    const close = el('button', 'amv-close', '\u00d7');
    close.type = 'button';
    close.title = 'Close';
    close.addEventListener('click', () => this.close());
    header.appendChild(close);
    return header;
  }

  _buildFieldedPane(model, hasReserve) {
    const { pane, head, grid } = this._createPane(
      'fielded', 'Fielded', `${model.fielded.length}/${model.cap}`,
      'Joins the next battle'
    );

    const fill = el('button', 'amv-btn', 'Fill open slots');
    fill.type = 'button';
    fill.disabled = !model.canFill;
    fill.title = 'Move the healthiest reserve units into every open slot';
    fill.addEventListener('click', () => {
      this._apply(() => this._config.onFill(), fill);
    });
    head.appendChild(fill);

    for (const card of model.fielded) {
      grid.appendChild(this._buildCard(card, 'fielded', hasReserve));
    }
    for (let i = 0; i < model.openSlots; i++) {
      grid.appendChild(el('div', 'amv-slot', 'Open slot'));
    }
    return pane;
  }

  _buildReservePane(model) {
    const { pane, grid } = this._createPane(
      'reserve', 'Reserve', String(model.reserve.length),
      'Stays home, heals 15% of its soldiers back after the battle'
    );
    for (const card of model.reserve) {
      grid.appendChild(this._buildCard(card, 'reserve', true));
    }
    return pane;
  }

  _buildFooter() {
    const footer = el('div', 'amv-footer');
    footer.appendChild(el('div', 'amv-hint',
      'Drag between areas to change who fights, drop one unit on another to '
      + 'swap them, or double-click a unit to send it to the other area. '
      + 'You can bench any unit any time, even with open slots left — a '
      + 'rested unit heals 15% of its soldiers back after each battle it '
      + 'sits out.'));
    const done = el('button', 'amv-btn amv-primary', 'Done');
    done.type = 'button';
    done.addEventListener('click', () => this.close());
    footer.appendChild(done);
    return footer;
  }

  _createPane(key, title, count, note) {
    const pane = el('div', 'amv-pane' + (key === 'reserve' ? ' amv-reserve' : ''));
    const head = el('div', 'amv-pane-head');
    const titleEl = el('div', 'amv-pane-title', title);
    titleEl.appendChild(el('span', 'amv-pane-count', count));
    head.appendChild(titleEl);
    head.appendChild(el('div', 'amv-pane-note', note));
    pane.appendChild(head);

    const grid = el('div', 'amv-grid');
    pane.appendChild(grid);

    this._bindPaneDrop(pane, key);
    return { pane, head, grid };
  }

  _buildCard(card, paneKey, hasReserve) {
    const node = el('div', 'amv-card' + (card.locked ? ' amv-locked' : ''));
    node.dataset.id = card.id;
    node.title = card.locked
      ? `${card.name}: commander retinue, always fielded`
      : `${card.name}: drag to move, double-click to send to the other area`;

    const icon = el('div', 'amv-card-icon');
    icon.innerHTML = card.imageHtml || '';
    attachRankBadge(icon, card.level);
    node.appendChild(icon);

    node.appendChild(el('div', 'amv-card-name', card.name));
    node.appendChild(el('div',
      'amv-card-count' + (card.depleted ? ' amv-depleted' : ''),
      `${card.aliveCount}/${card.maxCount}`));
    if (card.locked) node.appendChild(el('div', 'amv-card-tag', 'Commander'));

    if (!card.locked) {
      node.draggable = true;
      node.addEventListener('dragstart', (e) => {
        this._dragId = card.id;
        e.dataTransfer.setData('text/plain', card.id);
        e.dataTransfer.effectAllowed = 'move';
        // Deferred so the browser snapshots the undimmed card as drag image.
        setTimeout(() => {
          if (this._dragId !== card.id) return;
          node.classList.add('amv-dragging');
        }, 0);
      });
      node.addEventListener('dragend', () => this._endDrag());

      node.addEventListener('dblclick', () => {
        const to = paneKey === 'fielded' ? 'reserve' : 'fielded';
        if (to === 'reserve' && !hasReserve) return;
        this._apply(() => this._config.onDropOnPane(card.id, to), node);
      });
    }

    node.addEventListener('dragover', (e) => {
      if (!this._dragId || this._dragId === card.id) return;
      e.preventDefault();
      node.classList.add('amv-drop-hover');
    });
    node.addEventListener('dragleave', () => node.classList.remove('amv-drop-hover'));
    node.addEventListener('drop', (e) => {
      if (!this._dragId || this._dragId === card.id) return;
      e.preventDefault();
      e.stopPropagation();
      const dragId = this._dragId;
      this._apply(() => this._config.onDropOnCard(dragId, card.id), node);
    });

    node.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this._config && this._config.onCardRightClick) {
        this._config.onCardRightClick(card.id, node);
      }
    });

    return node;
  }

  // --- drag helpers ------------------------------------------------------

  _bindPaneDrop(pane, key) {
    pane.addEventListener('dragover', (e) => {
      if (!this._dragId) return;
      e.preventDefault();
      pane.classList.add('amv-drop-hover');
    });
    pane.addEventListener('dragleave', (e) => {
      if (!pane.contains(e.relatedTarget)) pane.classList.remove('amv-drop-hover');
    });
    pane.addEventListener('drop', (e) => {
      if (!this._dragId) return;
      e.preventDefault();
      const dragId = this._dragId;
      this._apply(() => this._config.onDropOnPane(dragId, key), pane);
    });
  }

  _endDrag() {
    this._dragId = null;
    const marked = this.root.querySelectorAll(
      '.amv-dragging, .amv-drop-hover'
    );
    for (const n of marked) {
      n.classList.remove('amv-dragging', 'amv-drop-hover');
    }
  }

  // Runs a gesture callback. On success the whole view re-renders from the
  // model; on rejection the target shakes and nothing else changes.
  _apply(fn, target) {
    const ok = fn();
    this._endDrag();
    if (ok) {
      this._render();
      return;
    }
    target.classList.remove('amv-reject');
    void target.offsetWidth;
    target.classList.add('amv-reject');
    setTimeout(() => target.classList.remove('amv-reject'), 300);
  }
}