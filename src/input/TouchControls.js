// Battle touch controls. Translates finger gestures into the mouse events the
// desktop controllers already handle, so selection, orders, deployment and
// multiplayer forwarding stay in one place. Built only on touch devices.
//
//   tap own unit            select
//   tap ground / enemy      move / attack (double tap ground: direct march)
//   hold ground, then drag  draw the formation line (width + facing)
//   hold a unit             unit info
//   one finger drag         pan (box select while the box button is on)
//   pinch                   zoom
//   two finger drag         rotate (sideways) and tilt (up / down)

const MOVE_THRESHOLD_PX = 10;
const HOLD_MS = 400;
const DOUBLE_TAP_MS = 350;
const DOUBLE_TAP_PX = 30;
const PICK_RADIUS_PX = 34;
const PINCH_ZOOM_PER_PX = 0.04;
// A small screen has the bars over its lower third, so the camera starts
// further out, over the own army and pulled back a little, which lifts the
// army above them.
const START_ZOOM_OUT = 8;
const START_PULL_BACK = 4;

export class TouchControls {
  constructor({ canvas, sceneSetup, selectionController, orderDragController, toolbar, onUnitInfo, onTouch }) {
    this.canvas = canvas;
    this.sceneSetup = sceneSetup;
    this.selection = selectionController;
    this.orders = orderDragController;
    this.toolbar = toolbar;
    this.onUnitInfo = onUnitInfo;
    this.onTouch = onTouch;

    this.selection.pickRadiusPx = PICK_RADIUS_PX;
    this._frameOwnArmy();

    this.mode = 'idle'; // idle | pending | pan | box | formation | two | done
    this.start = null;
    this.last = null;
    this.pair = null;
    this._holdTimer = null;
    this._lastTap = null;

    const opts = { passive: false };
    canvas.addEventListener('touchstart', (e) => this._onStart(e), opts);
    canvas.addEventListener('touchmove', (e) => this._onMove(e), opts);
    canvas.addEventListener('touchend', (e) => this._onEnd(e), opts);
    canvas.addEventListener('touchcancel', (e) => this._onCancel(e), opts);
  }

  _frameOwnArmy() {
    const scene = this.sceneSetup;
    scene.zoomCamera(START_ZOOM_OUT);
    const centers = [...this.selection.unitsById.values()]
      .filter((u) => this.selection.isControllable(u) && u.getAliveSoldiers().length > 0)
      .map((u) => u.getCenter());
    const mean = (axis) => centers.length
      ? centers.reduce((sum, c) => sum + c[axis], 0) / centers.length
      : scene.cameraTarget[axis];
    scene.panCamera(
      mean('x') - scene.cameraTarget.x + Math.sin(scene.cameraYaw) * START_PULL_BACK,
      mean('z') - scene.cameraTarget.z + Math.cos(scene.cameraYaw) * START_PULL_BACK
    );
  }

  _point(touch) {
    return { x: touch.clientX, y: touch.clientY };
  }

  _mouse(type, button, p, shiftKey = false) {
    this.canvas.dispatchEvent(new MouseEvent(type, {
      button, shiftKey, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true
    }));
  }

  _click(button, p, shiftKey = false) {
    this._mouse('mousedown', button, p, shiftKey);
    this._mouse('mouseup', button, p, shiftKey);
  }

  _onStart(e) {
    // Stops the browser's own scrolling and its synthetic mouse events.
    e.preventDefault();
    if (this.onTouch) this.onTouch();

    if (e.targetTouches.length >= 2) {
      this._abortGesture();
      this.mode = 'two';
      this.pair = this._measurePair(e.targetTouches);
      return;
    }
    this.mode = 'pending';
    this.start = this.last = this._point(e.targetTouches[0]);
    this._holdTimer = setTimeout(() => this._onHold(), HOLD_MS);
  }

  _onHold() {
    this._holdTimer = null;
    if (this.mode !== 'pending') return;

    const unit = this._unitAt(this.start);
    const hasSelection = this.selection.selectedUnits.size > 0;

    if (hasSelection && (!unit || unit.selected)) {
      this._mouse('mousedown', 2, this.start);
      if (!this.orders.isOrderDragging) return;
      // The desktop virtual cursor offsets the line end from the pointer;
      // under a finger the line should end where the finger is.
      this.orders._cursorOffset.x = 0;
      this.orders._cursorOffset.z = 0;
      document.body.style.cursor = '';
      this.mode = 'formation';
      this._buzz();
    } else if (unit) {
      this.mode = 'done';
      this._buzz();
      if (this.onUnitInfo) this.onUnitInfo(unit);
    }
  }

  _onMove(e) {
    e.preventDefault();
    if (this.mode === 'two') {
      if (e.targetTouches.length >= 2) this._movePair(this._measurePair(e.targetTouches));
      return;
    }
    if (!e.targetTouches.length) return;
    const p = this._point(e.targetTouches[0]);

    if (this.mode === 'pending') {
      if (Math.hypot(p.x - this.start.x, p.y - this.start.y) < MOVE_THRESHOLD_PX) return;
      this._clearHold();
      if (this.toolbar.boxMode) {
        this.mode = 'box';
        this._mouse('mousedown', 0, this.start, this.toolbar.multiMode);
      } else {
        this.mode = 'pan';
      }
    }

    if (this.mode === 'pan') this._pan(this.last, p);
    else if (this.mode === 'box') this._mouse('mousemove', 0, p);
    else if (this.mode === 'formation') this._mouse('mousemove', 2, p);
    this.last = p;
  }

  _onEnd(e) {
    e.preventDefault();
    if (this.mode === 'two' || this.mode === 'done') {
      // Wait for every finger to lift, so a pinch never ends in an order.
      this.mode = e.targetTouches.length ? 'done' : 'idle';
      return;
    }
    this._clearHold();
    if (this.mode === 'pending') {
      this._tap(this.start);
    } else if (this.mode === 'box') {
      this._mouse('mouseup', 0, this.last, this.toolbar.multiMode);
      this.toolbar.setBoxMode(false);
    } else if (this.mode === 'formation') {
      this._mouse('mouseup', 2, this.last);
    }
    this.mode = 'idle';
  }

  _onCancel(e) {
    e.preventDefault();
    this._abortGesture();
    this.mode = 'idle';
  }

  _abortGesture() {
    this._clearHold();
    if (this.mode === 'formation') {
      this.orders._abortDrag();
      this._mouse('mouseup', 2, this.last);
    } else if (this.mode === 'box') {
      this.selection._cancelDragSelect();
      this._mouse('mouseup', 0, this.last);
    }
  }

  _tap(p) {
    const unit = this._unitAt(p);
    if (unit && this.selection.isControllable(unit)) {
      if (this.toolbar.multiMode && unit.selected) {
        unit.selected = false;
        this.selection.selectedUnits.delete(unit);
      } else {
        this._click(0, p, this.toolbar.multiMode);
      }
      this._lastTap = null;
      return;
    }
    if (this.selection.selectedUnits.size === 0) return;

    const now = performance.now();
    const prev = this._lastTap;
    const isDouble = !!prev && now - prev.time < DOUBLE_TAP_MS
      && Math.hypot(p.x - prev.x, p.y - prev.y) < DOUBLE_TAP_PX;
    this._lastTap = { time: now, x: p.x, y: p.y };
    // Two fingertips never land within the mouse double-click radius, so
    // move the remembered click onto this tap, or far away if not a double.
    this.orders._lastRightDownScreenX = isDouble ? p.x : -1000;
    this.orders._lastRightDownScreenY = isDouble ? p.y : -1000;
    this._click(2, p);
  }

  _unitAt(p) {
    const id = this.selection.pickUnitAtScreen(p.x, p.y);
    return id ? this.selection.unitsById.get(id) || null : null;
  }

  // Drags the ground under the finger.
  _pan(from, to) {
    const a = this.orders._groundPickFromEvent({ clientX: from.x, clientY: from.y });
    const b = this.orders._groundPickFromEvent({ clientX: to.x, clientY: to.y });
    if (a && b) this.sceneSetup.panCamera(a.x - b.x, a.z - b.z);
  }

  _measurePair(touches) {
    const a = this._point(touches[0]);
    const b = this._point(touches[1]);
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      dist: Math.hypot(a.x - b.x, a.y - b.y)
    };
  }

  _movePair(next) {
    const prev = this.pair;
    this.pair = next;
    if (!prev) return;
    const scene = this.sceneSetup;
    const grow = next.dist - prev.dist;
    if (grow) scene.zoomCamera(-grow * PINCH_ZOOM_PER_PX);
    scene.orbitCamera(-(next.x - prev.x) * 0.005, (next.y - prev.y) * 0.003);
  }

  _clearHold() {
    if (this._holdTimer !== null) clearTimeout(this._holdTimer);
    this._holdTimer = null;
  }

  _buzz() {
    if (navigator.vibrate) navigator.vibrate(15);
  }
}
