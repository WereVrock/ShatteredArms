// Body of Settings → Saves: where profiles and campaign saves are kept.
// Only shown when the browser can keep them in a folder the player picks
// (window.SaveFolder, see src/storage/SaveFolderBackend.js).
export class SaveFolderPage {
  constructor(buildSectionHeader) {
    this._buildHeader = buildSectionHeader;
    this.el = document.createElement('div');
    this._render();
  }

  static available() {
    const sf = window.SaveFolder;
    return !!sf && sf.supported && sf.mode() !== 'server';
  }

  _render() {
    const sf = window.SaveFolder;
    const mode = sf.mode();
    this.el.innerHTML = '';

    const note = document.createElement('div');
    Object.assign(note.style, { fontSize: '12px', opacity: '0.6', lineHeight: '1.35', marginBottom: '8px' });
    note.textContent = mode === 'folder'
      ? 'Profiles and saves are kept in the folder "' + sf.folderName() + '/ShatteredArms" on this computer. ' +
        'Nothing is uploaded. Any browser using the same folder shows the same profiles.'
      : 'Profiles and saves are kept inside this browser only. Choose a folder to keep them on this ' +
        'computer instead, so every browser or private window shows the same profiles. Nothing is uploaded.';
    this.el.appendChild(note);

    this.el.appendChild(this._buildHeader('Save folder'));
    const row = document.createElement('div');
    Object.assign(row.style, { display: 'flex', gap: '8px', flexWrap: 'wrap', padding: '6px' });

    const choose = this._button(mode === 'folder' ? 'Change folder…' : 'Choose folder…');
    choose.addEventListener('click', () => {
      if (mode !== 'folder' || window.confirm(
        'Switch to another folder? If it already holds saves, they replace the ones in this browser.')) {
        sf.choose().then(() => this._render(), () => {});
      }
    });
    row.appendChild(choose);

    if (mode === 'folder') {
      const off = this._button('Stop using folder');
      off.addEventListener('click', () => {
        sf.disable().then(() => this._render());
      });
      row.appendChild(off);
    }
    this.el.appendChild(row);
  }

  _button(text) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = text;
    Object.assign(btn.style, {
      background: '#2a2f3a', color: '#e8e8e8', border: '1px solid #384050',
      borderRadius: '4px', padding: '3px 10px', fontSize: '13px',
      fontFamily: 'inherit', cursor: 'pointer'
    });
    return btn;
  }
}
