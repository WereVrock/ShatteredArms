"""Static server that tells browsers never to cache (phones keep old ES modules).

Run:  python serve_nocache.py [port]     (default 8014)
"""
import json
import os
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

def _user_data_dir():
    """Per-user data folder, like other programs use (not inside the project)."""
    if sys.platform == 'win32':
        base = os.environ.get('APPDATA') or os.path.expanduser('~')
    elif sys.platform == 'darwin':
        base = os.path.expanduser('~/Library/Application Support')
    else:
        base = os.environ.get('XDG_DATA_HOME') or os.path.expanduser('~/.local/share')
    return os.path.join(base, 'ShatteredArms')


# Profiles and saves live here, so every browser / private window / tab that
# opens this server sees the same ones (see src/storage/SharedSaveSync.js).
STORE_FILE = os.environ.get('SHATTERED_ARMS_STORE') or os.path.join(_user_data_dir(), 'store.json')
_lock = threading.Lock()


def _read_store():
    try:
        with open(STORE_FILE, encoding='utf-8') as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _write_store(data):
    os.makedirs(os.path.dirname(STORE_FILE), exist_ok=True)
    tmp = STORE_FILE + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f)
    os.replace(tmp, STORE_FILE)


class NoCache(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()

    def _json(self, code, obj):
        body = json.dumps(obj).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.split('?')[0] == '/api/store':
            with _lock:
                self._json(200, _read_store())
            return
        super().do_GET()

    def do_POST(self):
        if self.path.split('?')[0] != '/api/store':
            self.send_error(404)
            return
        try:
            n = int(self.headers.get('Content-Length', '0'))
            if n > 20_000_000:
                raise ValueError('too large')
            req = json.loads(self.rfile.read(n) or b'{}')
            with _lock:
                data = _read_store()
                for k, v in (req.get('set') or {}).items():
                    if isinstance(k, str) and isinstance(v, str):
                        data[k] = v
                for k in req.get('remove') or []:
                    data.pop(k, None)
                _write_store(data)
            self._json(200, {'ok': True})
        except (ValueError, OSError) as e:
            self._json(400, {'ok': False, 'error': str(e)})


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8014
print(f'Serving on 0.0.0.0:{port} (no cache)')
print(f'Profiles and saves: {STORE_FILE}')
ThreadingHTTPServer(('0.0.0.0', port), NoCache).serve_forever()
