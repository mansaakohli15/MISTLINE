"""Tiny local HTTP server that forwards requests to handler.lambda_handler.

Run from the repository root:
    python -m backend.local_server
"""

from __future__ import annotations

from http.server import BaseHTTPRequestHandler, HTTPServer
import os
from urllib.parse import parse_qsl, urlsplit

from backend.handler import lambda_handler


class _LambdaBridgeHandler(BaseHTTPRequestHandler):
    def _dispatch(self) -> None:
        parsed = urlsplit(self.path)
        query_params = {k: v for k, v in parse_qsl(parsed.query, keep_blank_values=True)}

        content_length = int(self.headers.get("Content-Length", "0") or "0")
        body = self.rfile.read(content_length).decode("utf-8") if content_length > 0 else None

        event = {
            "rawPath": parsed.path,
            "queryStringParameters": query_params or None,
            "headers": {k.lower(): v for k, v in self.headers.items()},
            "body": body,
            "isBase64Encoded": False,
            "requestContext": {
                "http": {
                    "method": self.command,
                    "path": parsed.path,
                }
            },
        }

        response = lambda_handler(event, None)
        self.send_response(int(response.get("statusCode", 500)))
        for key, value in response.get("headers", {}).items():
            self.send_header(key, str(value))
        self.end_headers()

        response_body = response.get("body", "")
        if response_body:
            self.wfile.write(str(response_body).encode("utf-8"))

    def do_GET(self) -> None:  # noqa: N802
        self._dispatch()

    def do_POST(self) -> None:  # noqa: N802
        self._dispatch()

    def do_OPTIONS(self) -> None:  # noqa: N802
        self._dispatch()

    def do_DELETE(self) -> None:  # noqa: N802
        self._dispatch()

    def do_PUT(self) -> None:  # noqa: N802
        self._dispatch()


def main() -> None:
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8000"))
    server = HTTPServer((host, port), _LambdaBridgeHandler)
    print(f"MISTLINE local backend listening on http://{host}:{port}")
    print("Storage: in-memory (resets when stopped). Not deployed to AWS.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping local backend.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
