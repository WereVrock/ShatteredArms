// ===== OrderDelay.js =====
// Orders reach a unit late while its team's commander banner is down (see
// Commander.js). Unit.issueMoveOrder / issueFormationOrder / issueAttackOrder
// ask gateOrder() first: true = the order was queued here instead of run.
//
//   - Banner up, or no commander: nothing changes (false).
//   - Banner down: the order waits 2-5 s (CommanderConfig); a living captain in
//     the ordered unit takes a second off. One order waits per unit. A new order
//     of the same kind keeps the earlier due time (an AI that keeps adjusting
//     its target must not postpone itself forever); another kind starts fresh.
//   - Re-issuing the order that just ran does not wait again (the AI re-sends
//     its standing orders every cycle).
//   - Any real new order makes the commander's bannerman wave (link.wave()).
//
// The link ({ active, bannerDown, wave(), delaySecondsFor(unit) }) is written
// onto every unit of a team by CommanderSystem each tick.

import { CommanderConfig } from '../config/CommanderConfig.js';

const TICK_RATE_HZ = 15; // CombatConfig.tickRateHz

export function gateOrder(unit, kind, args, key) {
  const link = unit.commanderLink;
  if (!link || !link.active) return false;
  if (key !== unit._lastNotedOrder) {
    unit._lastNotedOrder = key;
    link.wave();
  }
  if (!link.bannerDown) {
    unit._pendingOrder = null;
    unit._lastOrderKey = null;
    return false;
  }
  if (!unit._pendingOrder && unit._lastOrderKey === key) return false;
  const pending = unit._pendingOrder;
  if (pending && pending.kind === kind) {
    pending.args = args;
    pending.key = key;
    return true;
  }
  unit._pendingOrder = {
    kind, args, key,
    ticks: Math.max(1, Math.round(link.delaySecondsFor(unit) * TICK_RATE_HZ))
  };
  return true;
}

// Seconds an order to `unit` waits: random in the configured range, less a
// second when one of the unit's captains lives.
export function rollDelaySeconds(unit) {
  const c = CommanderConfig;
  let sec = c.orderDelayMinSeconds + Math.random() * (c.orderDelayMaxSeconds - c.orderDelayMinSeconds);
  const captain = unit.soldiers.some(s => s.officer && s.officer.rank === 'captain' && s.isAlive());
  if (captain) sec = Math.max(c.minAfterRelief, sec - c.captainReliefSeconds);
  return sec;
}

// Once per tick (Unit.update): counts the waiting order down and runs it.
export function tickPendingOrder(unit) {
  const p = unit._pendingOrder;
  if (!p) return;
  if (--p.ticks > 0) return;
  unit._pendingOrder = null;
  unit._lastOrderKey = p.key;
  const a = p.args;
  if (p.kind === 'move') unit.issueMoveOrder(a[0], a[1], a[2], { ...(a[3] || {}), noDelay: true });
  else if (p.kind === 'formation') unit.issueFormationOrder(a[0], a[1], a[2], a[3], { ...(a[4] || {}), noDelay: true });
  else if (p.kind === 'attack') unit.issueAttackOrder(a[0], a[1], a[2], true);
}
