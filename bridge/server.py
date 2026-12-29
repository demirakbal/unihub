"""Start manually: python3 bridge/server.py --extension-id <Brave extension ID>.

Requires Python 3.9+. No startup hooks, upstream network client, or paid services.
Enter the same fresh session secret here and in the extension; it is never saved.
"""
import argparse
import getpass
import hmac
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import re
import socket

from contract import validate, validate_discovery, validate_pin
from store import Store

HOST, PORT = "127.0.0.1", 43127
MAX_BODY = 17 * 1024 * 1024
WRITE_ROUTES = {"/v1/observations", "/v1/courses/discover", "/v1/courses/pin"}
READ_ROUTES = {"/v1/snapshot", "/v1/courses"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--extension-id", required=True)
    args = parser.parse_args()
    if not re.fullmatch(r"[a-p]{32}", args.extension_id):
        parser.error("Use the exact ID shown by Brave for this unpacked extension.")
    secret = getpass.getpass("Fresh bridge session secret (32+ characters): ")
    if not re.fullmatch(r"[\x20-\x7e]{32,256}", secret):
        parser.error("Use a fresh ASCII secret of 32–256 characters.")
    origin = "chrome-extension://" + args.extension_id
    store = Store()

    class Handler(BaseHTTPRequestHandler):
        def setup(self):
            super().setup()
            self.connection.settimeout(15)

        def log_message(self, *_args):
            pass  # No URLs, request bodies, source text or credentials in logs.

        def reply(self, status, value=None, raw=None):
            body = raw if raw is not None else json.dumps(value or {}).encode()
            self.send_response(status)
            if self.headers.get("Origin") == origin:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Type", "application/pdf" if raw is not None else "application/json")
            if raw is not None:
                self.send_header("Content-Disposition", 'attachment; filename="original.pdf"')
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def trusted_origin(self):
            return (self.headers.get("Host") == f"{HOST}:{PORT}"
                    and self.headers.get("Origin") == origin)

        def authenticated(self):
            supplied = self.headers.get("Authorization", "")
            return (self.trusted_origin() and supplied.isascii() and hmac.compare_digest(
                supplied, "Bearer " + secret))

        def do_OPTIONS(self):
            if not self.trusted_origin() or self.path not in WRITE_ROUTES | READ_ROUTES and not re.fullmatch(r"/v1/originals/[a-f0-9]{64}", self.path):
                return self.reply(403)
            if self.headers.get("Access-Control-Request-Method") not in {"GET", "POST"}:
                return self.reply(403)
            requested = {h.strip().lower() for h in self.headers.get("Access-Control-Request-Headers", "").split(",") if h.strip()}
            if not requested <= {"authorization", "content-type"}:
                return self.reply(403)
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Methods", "GET, POST")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self):
            if not self.authenticated():
                return self.reply(403)
            try:
                if self.path == "/v1/snapshot":
                    return self.reply(200, store.snapshot())
                if self.path == "/v1/courses":
                    return self.reply(200, store.courses())
                match = re.fullmatch(r"/v1/originals/([a-f0-9]{64})", self.path)
                if match:
                    return self.reply(200, raw=store.document(match[1]))
                self.reply(404)
            except FileNotFoundError:
                self.reply(404)
            except Exception:
                self.reply(500, {"error": "LOCAL_READ_FAILED"})

        def do_POST(self):
            if not self.authenticated():
                return self.reply(403)
            read_request = self.path in READ_ROUTES or bool(re.fullmatch(
                r"/v1/originals/[a-f0-9]{64}", self.path))
            if self.path not in WRITE_ROUTES and not read_request:
                return self.reply(404)
            if self.headers.get("Content-Type") != "application/json" or self.headers.get("Transfer-Encoding"):
                return self.reply(415)
            try:
                length = int(self.headers.get("Content-Length", "0"))
                limit = MAX_BODY if self.path == "/v1/observations" else 512 * 1024
                if not 0 < length <= limit:
                    return self.reply(413)
                data = self.rfile.read(length)
                if len(data) != length:
                    return self.reply(400)
                payload = json.loads(data)
                if read_request:
                    # Read-only POST supports extension clients without relaxing
                    # Origin, Host or bearer authentication. No storage mutation.
                    if payload != {}:
                        return self.reply(400, {"error": "INVALID_REQUEST"})
                    return self.do_GET()
                if self.path == "/v1/courses/discover":
                    store.discover(validate_discovery(payload))
                    return self.reply(200, store.courses())
                if self.path == "/v1/courses/pin":
                    pin = validate_pin(payload)
                    store.pin(pin["courseKey"], pin["pinned"])
                    return self.reply(200, store.courses())
                request_id, item, raw = validate(payload)
                store.save(request_id, item, raw)
                self.reply(200, {"saved": True, "requestId": request_id})
            except (ValueError, KeyError, TypeError, OverflowError, RecursionError):
                self.reply(400, {"error": "INVALID_REQUEST"})
            except (socket.timeout, OSError):
                self.reply(503, {"error": "TRANSFER_OR_STORAGE_FAILED"})
            except Exception:
                self.reply(500, {"error": "LOCAL_WRITE_FAILED"})

    server = HTTPServer((HOST, PORT), Handler)
    print(f"Manual bridge listening on http://{HOST}:{PORT}. Ctrl-C stops it.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        store.db.close()


if __name__ == "__main__":
    main()
