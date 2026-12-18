// Classic script (not a module), loaded in index.html before any code reads
// localStorage. Makes profiles and saves the same in every browser, private
// window and tab, by mirroring the save keys (PREFIXES) to a "sink":
//
//   1. the local static server (serve_nocache.py, /api/store) -> a file in the
//      user's data folder. Synchronous, no questions asked.
//   2. otherwise (Cloudflare etc.) a folder the player picks once, through
//      SaveFolderBackend.js (File System Access API; Chrome / Edge / Opera).
//   3. otherwise nothing: saves stay in this browser's localStorage.
//
// window.__saveSyncReady resolves when the first load from the sink is done;
// index.html waits for it before importing the game modules.
// window.SaveSyncCore is the small API the folder backend uses.
(function () {
  var URL = '/api/store';
  var PREFIXES = ['sa.profiles.v1', 'battle-prototype-campaign-v', 'shattered-arms-saga-v1'];
  var ls;
  try { ls = window.localStorage; void ls.length; } catch (e) {
    window.__saveSyncReady = Promise.resolve();
    return;
  }

  function shared(key) {
    for (var i = 0; i < PREFIXES.length; i++) {
      if (typeof key === 'string' && key.indexOf(PREFIXES[i]) === 0) return true;
    }
    return false;
  }

  function localShared() {
    var out = {};
    for (var i = 0; i < ls.length; i++) {
      var k = ls.key(i);
      if (shared(k)) out[k] = ls.getItem(k);
    }
    return out;
  }

  // Replace this browser's save keys with the sink's.
  function applyStore(data) {
    Object.keys(localShared()).forEach(function (k) { ls.removeItem(k); });
    Object.keys(data).forEach(function (k) {
      if (shared(k) && typeof data[k] === 'string') ls.setItem(k, data[k]);
    });
  }

  // sink = { set(key, value), remove(key) } or null.
  var sink = null;
  var proto = Storage.prototype;
  var origSet = proto.setItem;
  var origRemove = proto.removeItem;
  proto.setItem = function (key, value) {
    origSet.call(this, key, value);
    if (sink && this === ls && shared(key)) {
      try { sink.set(key, String(value)); } catch (e) {}
    }
  };
  proto.removeItem = function (key) {
    origRemove.call(this, key);
    if (sink && this === ls && shared(key)) {
      try { sink.remove(key); } catch (e) {}
    }
  };

  var core = {
    shared: shared,
    localShared: localShared,
    applyStore: applyStore,
    setSink: function (s) { sink = s; }
  };
  window.SaveSyncCore = core;
  window.__saveSyncReady = Promise.resolve();

  function xhr(method, body) {
    var r = new XMLHttpRequest();
    r.open(method, URL, false);
    if (body) r.setRequestHeader('Content-Type', 'application/json');
    r.send(body ? JSON.stringify(body) : null);
    return r;
  }

  // Only a machine's own / LAN server can have the endpoint; do not probe (and
  // log a 404) on the deployed site.
  var h = location.hostname;
  var local = h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h) || /^\d+\.\d+\.\d+\.\d+$/.test(h);
  var server = null;
  try {
    var r = local ? xhr('GET') : { status: 0 };
    if (r.status === 200) {
      server = JSON.parse(r.responseText);
      if (!server || typeof server !== 'object') server = null;
    }
  } catch (e) { server = null; }

  if (server) {
    try {
      var mine = localShared();
      if (Object.keys(server).length === 0) {
        if (Object.keys(mine).length) xhr('POST', { set: mine });
      } else {
        applyStore(server);
      }
    } catch (e) { return; }
    core.mode = 'server';
    sink = {
      set: function (k, v) { var s = {}; s[k] = v; xhr('POST', { set: s }); },
      remove: function (k) { xhr('POST', { remove: [k] }); }
    };
    return;
  }

  // No local server: let the folder backend (if the browser can) take over.
  if (window.SaveFolderBackend) {
    window.__saveSyncReady = window.SaveFolderBackend.start(core).catch(function (e) {
      console.warn('Save folder unavailable', e);
    });
  }
})();
