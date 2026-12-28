"""Serves the built home page (dist/) as the sandbox home page."""
import functools
import http.server
import io
import os
import pathlib
import select

# Hard-coded port the home page URL is forwarded to; keep it unchanged.
PORT = 8089
INDEX = pathlib.Path(__file__).parent / 'dist' / 'index.html'


class Handler(http.server.SimpleHTTPRequestHandler):
    def send_head(self):
        path = self.path.partition('?')[0]
        if path not in ('/', '/index.html'):
            return super().send_head()

        # Send data-page-version with the HTML so the frontend knows
        # which version of index.html it loaded.
        with INDEX.open('rb') as page:
            version = os.fstat(page.fileno()).st_mtime_ns
            tag = f'<html data-page-version="{version}"'
            html = page.read().replace(b'<html', tag.encode(), 1)

        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(html)))
        self.end_headers()
        return io.BytesIO(html)

    def do_GET(self):
        if self.path == '/page-version':
            self.stream_page_version()
        else:
            super().do_GET()

    def stream_page_version(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.send_header('Cache-Control', 'no-store')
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
