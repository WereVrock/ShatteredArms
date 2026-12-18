// Classic script, loaded BEFORE SharedSaveSync.js. Keeps profiles and saves in
// a ShatteredArms folder the player picked once (File System Access API:
// Chrome, Edge, Opera on desktop). Nothing is uploaded. Used only where there
// is no local server to do it (the deployed site).
//
// The picked folder's handle is remembered in IndexedDB. Browsers may ask for
// permission again on a later visit (one click). Private windows forget the
// handle, so they ask once per window.
// Public API: window.SaveFolder (used by Settings > Saves).
(function () {
  var supported = typeof window.showDirectoryPicker === 'function' && window.isSecureContext;
  var DECLINED = 'sa.saveFolder.declined'; // localStorage, "don't ask again"
  var FOLDER = 'ShatteredArms';
  var FILE = 'store.json';
  var core = null;
  var root = null;     // FileSystemDirectoryHandle of <picked>/ShatteredArms
  var picked = null;   // the folder the player picked
  var data = {};       // mirror of store.json
  var dirty = false;
  var writing = false;

  // ---- IndexedDB (remember the handle) ------------------------------------
  function idb() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open('sa.saveFolder', 1);
      req.onupgradeneeded = function () { req.result.createObjectStore('kv'); };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function idbGet() {
    return idb().then(function (db) {
      return new Promise(function (resolve) {
        var q = db.transaction('kv').objectStore('kv').get('dir');
        q.onsuccess = function () { resolve(q.result || null); };
        q.onerror = function () { resolve(null); };
      });
    }).catch(function () { return null; });
  }
  function idbPut(handle) {
    return idb().then(function (db) {
      return new Promise(function (resolve) {
        var tx = db.transaction('kv', 'readwrite');
        if (handle) tx.objectStore('kv').put(handle, 'dir');
        else tx.objectStore('kv').delete('dir');
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { resolve(); };
      });
    }).catch(function () {});
  }

  // ---- file access ----------------------------------------------------------
  function readFile(dir) {
    return dir.getFileHandle(FILE).then(function (fh) {
      return fh.getFile();
    }).then(function (f) { return f.text(); }).then(function (t) {
      var o = JSON.parse(t);
      return o && typeof o === 'object' ? o : {};
    }).catch(function () { return {}; });
  }

  function flush() {
    if (writing || !root) return;
    writing = true;
    dirty = false;
    var dir = root;
    dir.getFileHandle(FILE, { create: true }).then(function (fh) {
      return fh.createWritable();
    }).then(function (w) {
      return w.write(JSON.stringify(data)).then(function () { return w.close(); });
    }).catch(function (e) {
      console.warn('Save folder write failed', e);
    }).then(function () {
      writing = false;
      if (dirty) flush();
    });
  }

  var sink = {
    set: function (k, v) { data[k] = v; dirty = true; flush(); },
    remove: function (k) { delete data[k]; dirty = true; flush(); }
  };

  // Use `dir` (the picked folder) from now on. If the ShatteredArms folder
  // already has saves they win; if it is empty, this browser's saves seed it.
  function attach(dir) {
    return dir.getDirectoryHandle(FOLDER, { create: true }).then(function (sub) {
      return readFile(sub).then(function (stored) {
        picked = dir;
        root = sub;
        if (Object.keys(stored).length === 0) {
          data = core.localShared();
          if (Object.keys(data).length) { dirty = true; flush(); }
        } else {
          data = stored;
          core.applyStore(stored);
        }
        core.setSink(sink);
        core.mode = 'folder';
        try { localStorage.removeItem(DECLINED); } catch (e) {}
      });
    });
  }

  // ---- dialog ---------------------------------------------------------------
  // buttons: [{ label, primary, run }]; run() may be async and its result
  // resolves the dialog. If run() throws (picker cancelled) the dialog stays.
  function dialog(title, text, buttons) {
    return new Promise(function (resolve) {
      var back = document.createElement('div');
      Object.assign(back.style, {
        position: 'fixed', inset: '0', background: 'rgba(0,0,0,0.65)',
        zIndex: '2147483000', display: 'flex', alignItems: 'center',
        justifyContent: 'center', fontFamily: 'system-ui, sans-serif'
      });
      var box = document.createElement('div');
      Object.assign(box.style, {
        background: '#1b1f27', color: '#e8e8e8', border: '1px solid #4a5160',
        borderRadius: '8px', padding: '20px 22px', maxWidth: '440px',
        width: 'calc(100% - 40px)', boxSizing: 'border-box', lineHeight: '1.45'
      });
      var h = document.createElement('div');
      h.textContent = title;
      Object.assign(h.style, { fontSize: '18px', fontWeight: '600', marginBottom: '8px' });
      var p = document.createElement('div');
      p.textContent = text;
      Object.assign(p.style, { fontSize: '14px', opacity: '0.85', marginBottom: '16px' });
      var row = document.createElement('div');
      Object.assign(row.style, { display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' });
      buttons.forEach(function (b) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = b.label;
        Object.assign(btn.style, {
          background: b.primary ? '#3d6fb4' : '#2a2f3a', color: '#fff',
          border: '1px solid ' + (b.primary ? '#5b8fd4' : '#384050'),
          borderRadius: '4px', padding: '7px 14px', fontSize: '14px',
          fontFamily: 'inherit', cursor: 'pointer'
        });
        btn.addEventListener('click', function () {
          Promise.resolve().then(b.run).then(function (result) {
            back.remove();
            resolve(result);
          }, function (e) {
            if (e && e.name !== 'AbortError') console.warn('Save folder', e);
          });
        });
        row.appendChild(btn);
      });
      box.appendChild(h); box.appendChild(p); box.appendChild(row);
      back.appendChild(box);
      document.body.appendChild(back);
    });
  }

  function pickFolder() {
    return window.showDirectoryPicker({
      id: 'shattered-arms-saves', mode: 'readwrite', startIn: 'documents'
    });
  }

  function chooseFlow(text) {
    return dialog('Keep your saves on this computer?', text, [
      { label: 'Choose folder…', primary: true, run: function () {
          return pickFolder().then(function (dir) {
            return idbPut(dir).then(function () { return attach(dir); });
          }).then(function () { return 'ok'; });
      } },
      { label: 'Not now', run: function () { return 'later'; } },
      { label: "Don't ask again", run: function () {
          try { localStorage.setItem(DECLINED, '1'); } catch (e) {}
          return 'never';
      } }
    ]);
  }

  var ASK_TEXT =
    'Profiles and campaign saves are normally kept inside this browser only. ' +
    'Pick a folder (Documents is fine). A "ShatteredArms" folder is made in it ' +
    'and every browser or private window that uses the same folder shows the ' +
    'same profiles. Nothing is uploaded. If that folder already holds saves, ' +
    'they replace the ones in this browser.';

  function start(c) {
    core = c;
    if (!supported || !window.indexedDB) return Promise.resolve();
    return idbGet().then(function (handle) {
      if (handle) {
        return handle.queryPermission({ mode: 'readwrite' }).then(function (perm) {
          if (perm === 'granted') return attach(handle);
          return dialog('Saves folder', 'Allow Shattered Arms to use your saves folder "' +
            handle.name + '" again?', [
            { label: 'Allow', primary: true, run: function () {
                return handle.requestPermission({ mode: 'readwrite' }).then(function (p) {
                  if (p !== 'granted') return 'denied';
                  return attach(handle).then(function () { return 'ok'; });
                });
            } },
            { label: 'Not now', run: function () { return 'later'; } },
            { label: 'Stop using it', run: function () {
                return idbPut(null).then(function () {
                  try { localStorage.setItem(DECLINED, '1'); } catch (e) {}
                  return 'never';
                });
            } }
          ]);
        });
      }
      var declined = false;
      try { declined = localStorage.getItem(DECLINED) === '1'; } catch (e) {}
      if (declined) return null;
      return chooseFlow(ASK_TEXT);
    });
  }

  window.SaveFolder = {
    supported: supported,
    // 'server' | 'folder' | 'off' (supported, not set up) | 'unsupported'
    mode: function () {
      if (core && core.mode) return core.mode;
      return supported ? 'off' : 'unsupported';
    },
    folderName: function () { return picked ? picked.name : ''; },
    // Needs a user click (opens the picker).
    choose: function () {
      return pickFolder().then(function (dir) {
        return idbPut(dir).then(function () { return attach(dir); });
      });
    },
    disable: function () {
      core.setSink(null);
      core.mode = null;
      root = null; picked = null; data = {};
      try { localStorage.setItem(DECLINED, '1'); } catch (e) {}
      return idbPut(null);
    }
  };
  window.SaveFolderBackend = { start: start };
})();
