// ===== ArmyManagerController.js =====
// Connects ArmyManagerView to the campaign state. Builds the view model
// from the roster and turns drag/drop gestures into CampaignArmy operations.
// The view never touches state; this class never touches the DOM beyond the
// view it owns.
//
// Drop on a card:
//   reserve onto field -> move into an open slot, or swap when none is open
//   field onto reserve -> swap
// Drop on an area (or an open slot): move there if allowed.

import { CampaignArmy } from './CampaignArmy.js';
import { sizeLabel } from './UnitSize.js';
import { earnsUnitXp } from './UnitXp.js';
import { UnitTypes } from '../config/UnitTypes.js';
import { unitIconSvg } from '../ui/UnitIcon.js';
import { ArmyManagerView } from '../ui/ArmyManagerView.js';

export class ArmyManagerController {
  constructor() {
    this.view = new ArmyManagerView();
  }

  // `onChange` fires after every successful change (use it to save);
  // `onClose` fires when the modal is dismissed.
  open(state, { onChange = null, onClose = null, onCardInfo = null } = {}) {
    const find = (id) => state.roster.find(e => e.id === id);
    const cap = () => CampaignArmy.capFor(state.champion);
    const changed = () => {
      if (onChange) onChange();
      return true;
    };

    this.view.show({
      getModel: () => this._buildModel(state),

      onDropOnCard: (dragId, targetId) => {
        const dragged = find(dragId);
        const target = find(targetId);
        if (!dragged || !target || dragged === target) return false;

        const draggedFielded = CampaignArmy.isFielded(dragged);
        const targetFielded = CampaignArmy.isFielded(target);
        if (draggedFielded === targetFielded) return false;

        if (!draggedFielded && CampaignArmy.openSlots(state.roster, cap()) > 0) {
          return CampaignArmy.setFielded(state.roster, dragId, true, cap())
            ? changed() : false;
        }
        return CampaignArmy.swap(state.roster, dragId, targetId) ? changed() : false;
      },

      onDropOnPane: (dragId, pane) => {
        const entry = find(dragId);
        if (!entry) return false;
        const wantFielded = pane === 'fielded';
        if (CampaignArmy.isFielded(entry) === wantFielded) return true;
        return CampaignArmy.setFielded(state.roster, dragId, wantFielded, cap())
          ? changed() : false;
      },

      onFill: () => (
        CampaignArmy.fillOpenSlots(state.roster, cap()) > 0 ? changed() : false
      ),

      onCardRightClick: (id, el) => {
        const entry = find(id);
        if (entry && onCardInfo) onCardInfo(entry, el);
      },

      onClose
    });
  }

  _buildModel(state) {
    const cap = CampaignArmy.capFor(state.champion);
    const fielded = CampaignArmy.fieldedEntries(state.roster).map(e => this._toCard(e));
    const reserve = CampaignArmy.reserveEntries(state.roster).map(e => this._toCard(e));
    const openSlots = CampaignArmy.openSlots(state.roster, cap);
    return {
      cap,
      fielded,
      reserve,
      openSlots,
      canFill: openSlots > 0 && reserve.length > 0
    };
  }

  _toCard(entry) {
    const typeDef = UnitTypes[entry.typeId];
    const baseName = entry.customName || typeDef.displayName;
    const name = entry.isUndead ? `Skeleton ${baseName}` : baseName;
    const size = sizeLabel(entry);
    return {
      id: entry.id,
      name: size ? `${name} ${size}` : name,
      imageHtml: unitIconSvg(typeDef, entry.isUndead),
      level: earnsUnitXp(entry) ? entry.level || 1 : 1,
      aliveCount: entry.aliveCount,
      maxCount: entry.maxCount,
      depleted: entry.aliveCount < entry.maxCount,
      locked: !!entry.hasChampion
    };
  }
}
