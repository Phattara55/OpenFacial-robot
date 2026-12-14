"""Run the OpenFacial robot preview using only the Python standard library."""
import argparse
import http.server
from pathlib import Path
from urllib.parse import unquote, urlsplit
import webbrowser

ROOT = Path(__file__).resolve().parent
EXTENSIONS = {
    '.mjs':'text/javascript', '.js':'text/javascript', '.wasm':'application/wasm',
    '.glb':'model/gltf-binary', '.bin':'application/octet-stream',
    '.task':'application/octet-stream', '.svg':'image/svg+xml', '.png':'image/png',
    '.css':'text/css', '.html':'text/html', '.json':'application/json'
}

class Preview(http.server.SimpleHTTPRequestHandler):
    extensions_map = EXTENSIONS
    def __init__(self,*args,**kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def list_directory(self, path):
        self.send_error(404)

    def send_head(self):
        target = unquote(urlsplit(self.path).path).replace('\\','/')
        path = Path(self.translate_path(self.path)).resolve()
        base = path.parent
        if (any(s.startswith('.') for s in target.split('/'))
            or not path.is_relative_to(ROOT)
            or not (path == ROOT or (path.is_file() and path.suffix in EXTENSIONS
                    and base in {ROOT,ROOT/'assets',ROOT/'mirror',ROOT/'vendor',ROOT/'vendor/wasm'}))):
            self.send_error(404)
            return None
        return super().send_head()

    def end_headers(self):
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Permissions-Policy', 'camera=(self), microphone=()')
        self.send_header('Cache-Control','no-cache')
        super().end_headers()

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8774)
    parser.add_argument('--no-open', action='store_true')
    parser.add_argument('--offline', action='store_true',
                        help='Use a manually installed vendor/face_landmarker.task')
    args = parser.parse_args()
    if args.offline and not (ROOT/'vendor/face_landmarker.task').is_file():
        parser.error('Install vendor/face_landmarker.task first. See README.md.')
    with http.server.ThreadingHTTPServer(('127.0.0.1',args.port),Preview) as server:
        url = f'http://127.0.0.1:{server.server_port}/' + ('?offline' if args.offline else '')
        print(url,flush=True)
        if not args.no_open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
