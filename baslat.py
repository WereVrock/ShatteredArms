# gatsavida-launcher
"""Bulundugu klasoru run.json ayarlariyla yerel sunucuda acar. Uygulamadan bagimsizdir."""
import functools
import http.server
import json
import os
import socket
import sys
import webbrowser
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent
CSP = (
    "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; "
    "style-src 'self' 'unsafe-inline'; connect-src 'self' data: blob:; "
    "frame-src 'none'; object-src 'none'; form-action 'none'"
)


def settings():
    """run.json istege baglidir; gecersiz alan yerine varsayilan kullanilir."""
    try:
        data = json.loads((ROOT / "run.json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        data = {}
    if not isinstance(data, dict):
        data = {}
    port = data.get("port")
    if type(port) is not int or not 1024 <= port <= 65535 or port == 8765:
        port = 8870
    title = "".join(c for c in str(data.get("title") or ROOT.name) if c.isprintable())[:80]
    entry = str(data.get("entry") or "index.html")
    target = (ROOT / entry).resolve()
    if ROOT not in target.parents or not target.is_file():
        entry = "index.html"
    return title, port, entry, data.get("open_browser") is not False, data.get("lan") is not False


def lan_ip():
    """Telefonun erisecegi yerel IPv4 adresi (paket gonderilmez, yalnizca arayuz secilir)."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("10.255.255.255", 1))
        return sock.getsockname()[0]
    except OSError:
        return None
    finally:
        sock.close()


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
        ".json": "application/json", ".svg": "image/svg+xml", ".wasm": "application/wasm",
    }

    def end_headers(self):
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(http.server.ThreadingHTTPServer):
    allow_reuse_address = os.name != "nt"


def main():
    for stream in (sys.stdout, sys.stderr):
        if stream:
            stream.reconfigure(errors="replace")
    title, port, entry, open_browser, lan = settings()
    bind = "0.0.0.0" if lan else "127.0.0.1"
    if not (ROOT / entry).is_file():
        raise SystemExit(f"{entry} bulunamadi")
    handler = functools.partial(Handler, directory=str(ROOT))
    try:
        server = Server((bind, port), handler)
    except OSError:
        print(f"{port} portu dolu, bos bir port seciliyor.", flush=True)
        server = Server((bind, 0), handler)
    url = f"http://127.0.0.1:{server.server_port}/{quote(entry)}"
    print(title, flush=True)
    print(url, flush=True)
    ip = lan_ip() if lan else None
    if ip:
        print(f"Telefon (ayni Wi-Fi): http://{ip}:{server.server_port}/{quote(entry)}", flush=True)
    print("Kapatmak icin bu pencereyi kapat.", flush=True)
    if open_browser:
        webbrowser.open(url)
    with server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()