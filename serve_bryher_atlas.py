from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent


class AtlasHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/":
            self.send_response(302)
            self.send_header("Location", "/index.html")
            self.end_headers()
            return
        return super().do_GET()


class AtlasServer(ThreadingHTTPServer):
    allow_reuse_address = False


if __name__ == "__main__":
    try:
        server = AtlasServer(("127.0.0.1", 8000), AtlasHandler)
    except OSError as error:
        raise SystemExit(
            f"Could not start the atlas server on port 8000: {error}. "
            "Close the other process using port 8000 and try again."
        ) from error
    print("Serving the static Bryher Tidal Atlas at http://127.0.0.1:8000")
    print("Keep this terminal open while previewing locally; press Ctrl+C to stop.")
    server.serve_forever()
