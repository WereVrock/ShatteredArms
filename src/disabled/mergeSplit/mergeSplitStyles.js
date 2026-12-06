// ===== mergeSplitStyles.js =====
// DISABLED (merge / split). Army manager styles removed from ArmyManagerStyles.js.

export const MERGE_SPLIT_STYLE_TEXT = `
  .amv-card.amv-merge-target {
    border-color: #e0c060;
    box-shadow: 0 0 10px rgba(224, 192, 96, 0.55);
  }
  .amv-split-btn {
    margin-top: 2px;
    padding: 2px 12px;
    font-family: inherit;
    font-size: 10.5px;
    letter-spacing: 0.8px;
    text-transform: uppercase;
    color: #b8c8dc;
    background: #2a3342;
    border: 1px solid #3f4d63;
    border-radius: 4px;
    cursor: pointer;
    transition: background 0.1s, border-color 0.1s, color 0.1s;
  }
  .amv-split-btn:hover {
    background: #34425a;
    border-color: #6a8ac0;
    color: #eef2f8;
  }
  .amv-menu {
    position: absolute;
    z-index: 5;
    min-width: 230px;
    max-width: 300px;
    padding: 6px;
    background: #1a1f28;
    border: 1px solid #3a4a5e;
    border-radius: 8px;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.65);
    box-sizing: border-box;
  }
  .amv-menu-title {
    padding: 4px 8px 6px;
    font-size: 11px;
    color: #8a9ab0;
    letter-spacing: 1.4px;
    text-transform: uppercase;
  }
  .amv-menu-item {
    display: block;
    width: 100%;
    margin-top: 4px;
    padding: 7px 10px;
    text-align: left;
    font-family: inherit;
    color: #dde5ee;
    background: #232a36;
    border: 1px solid #2a3544;
    border-radius: 5px;
    cursor: pointer;
    box-sizing: border-box;
    transition: background 0.1s, border-color 0.1s;
  }
  .amv-menu-item:hover { background: #2e3a4e; border-color: #6a8ac0; }
  .amv-menu-label { display: block; font-size: 13px; font-weight: 600; }
  .amv-menu-detail {
    display: block;
    margin-top: 2px;
    font-size: 11px;
    color: #7a8a9e;
    font-variant-numeric: tabular-nums;
  }

`;
