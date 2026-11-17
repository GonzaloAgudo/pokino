"""Servidor local para probar Pokino sin caché: python tools/devserver.py [puerto]."""
import functools
import http.server
import pathlib
import sys


class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5180
    root = pathlib.Path(__file__).resolve().parent.parent / 'public'
    handler = functools.partial(NoCache, directory=str(root))
    http.server.ThreadingHTTPServer(('', port), handler).serve_forever()
