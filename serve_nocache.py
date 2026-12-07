"""Static server that tells browsers never to cache (phones keep old ES modules).

Run:  python serve_nocache.py [port]     (default 8014)
"""
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class NoCache(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8014
print(f'Serving on 0.0.0.0:{port} (no cache)')
ThreadingHTTPServer(('0.0.0.0', port), NoCache).serve_forever()
