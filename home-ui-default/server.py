"""Serves the built home page (dist/) as the sandbox home page."""
import functools
import http.server
import pathlib
import select

# Hard-coded port the home page URL is forwarded to; keep it unchanged.
PORT = 8089
INDEX = pathlib.Path(__file__).parent / 'dist' / 'index.html'


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/page-version':
            self.stream_page_version()
        else:
            super().do_GET()

    def stream_page_version(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.end_headers()
        timeout = 3
        tab_closed = False
        while INDEX.exists() and not tab_closed:
            build_time = INDEX.stat().st_mtime_ns
            message = f'data: {build_time}\n\n'
            self.wfile.write(message.encode())
            # Check if the socket is closed, waiting up to `timeout` seconds.
            # The browser sends nothing else here, so readable means closed.
            readable, _, _ = select.select([self.connection], [], [], timeout)
            tab_closed = self.connection in readable


handler = functools.partial(Handler, directory=INDEX.parent)
# 0.0.0.0, because the forwarded traffic comes from outside this container.
http.server.ThreadingHTTPServer(('0.0.0.0', PORT), handler).serve_forever()
