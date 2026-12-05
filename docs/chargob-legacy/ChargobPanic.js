import { ChargobTension } from './ChargobTension.js';

// Compatibility shim. Panic became tension (see ChargobTension). Unit.js still
// imports this name for chargobPanicInfo().

export const ChargobPanic = {
  effective(b) {
    return ChargobTension.effective(b);
  },
  chargeThreshold() {
    return 100;
  },
  shouldCharge() {
    return false;
  },
  resistance() {
    return 0;
  },
  update(unit, line) {
    ChargobTension.update(unit, line);
  },
  summary(unit) {
    return ChargobTension.summary(unit);
  }
};