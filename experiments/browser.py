"""Run a page of this repository in a headless Chromium browser and collect what it posts.

The page is served from the repository root on 127.0.0.1. It sends records with
POST /__chunk and finishes with POST /__done. Used by run_study.py (the
simulation study) and run_tests.py (the browser test suite).

Needs Microsoft Edge, Google Chrome or Chromium. Set BROWSER to use one
installed somewhere else.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

CANDIDATES = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
]
NAMES = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "msedge", "microsoft-edge", "chrome"]


def find_browser() -> str | None:
    if os.environ.get("BROWSER") and Path(os.environ["BROWSER"]).exists():
        return os.environ["BROWSER"]
    for path in CANDIDATES:
        if Path(path).exists():
            return path
    for name in NAMES:
        found = shutil.which(name)
        if found:
            return found
    return None


class Handler(SimpleHTTPRequestHandler):
    # Module scripts need a JavaScript MIME type; the Windows registry can map .js to text/plain.
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript"}

    def log_message(self, *args) -> None:  # keep the console quiet
        pass

    def do_POST(self) -> None:  # noqa: N802 (http.server naming)
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        self.server.inbox(self.path, json.loads(body or b"null"))  # type: ignore[attr-defined]
        self.send_response(204)
        self.end_headers()


def run_page(path: str, on_chunk=None, timeout: float = 3600.0) -> dict:
    """Open http://127.0.0.1:PORT/<path> headless; call on_chunk(data) per /__chunk; return the /__done body."""
    browser = find_browser()
    if browser is None:
        raise RuntimeError("no Edge, Chrome or Chromium found; set BROWSER to a Chromium-based browser")
    done: dict = {}
    finished = threading.Event()

    def inbox(route: str, data) -> None:
        if route == "/__chunk" and on_chunk:
            on_chunk(data)
        elif route == "/__done":
            done.update(data or {})
            finished.set()

    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(ROOT)))
    server.inbox = inbox  # type: ignore[attr-defined]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_address[1]}/{path}"
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        args = [browser, "--headless=new", "--disable-gpu", "--disable-extensions", "--no-first-run",
                "--no-default-browser-check", "--disable-background-networking",
                "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
                f"--user-data-dir={profile}", url]
        if os.environ.get("CI"):
            args.insert(1, "--no-sandbox")
        proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            start = time.monotonic()
            while not finished.wait(1.0):
                if proc.poll() is not None:
                    raise RuntimeError(f"the browser exited before {path} finished")
                if time.monotonic() - start > timeout:
                    raise TimeoutError(f"{path} did not finish within {timeout:.0f} s")
        finally:
            proc.terminate()
            try:
                proc.wait(10)
            except subprocess.TimeoutExpired:
                proc.kill()
            server.shutdown()
            time.sleep(0.5)  # let the browser release the profile folder
    return done
