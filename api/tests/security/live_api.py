"""A real loopback socket reserved until the test server exits."""

from __future__ import annotations

import socket
import threading
import time
from collections.abc import Generator
from contextlib import contextmanager
from typing import cast

import httpx
import uvicorn
from fastapi.testclient import TestClient

from trade_ledger.main import create_app
from trade_ledger.settings import Settings


@contextmanager
def live_api(config: Settings) -> Generator[TestClient, None, None]:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        url = f"http://127.0.0.1:{sock.getsockname()[1]}"
        server = uvicorn.Server(
            uvicorn.Config(
                create_app(config), access_log=False, log_level="warning", proxy_headers=False
            )
        )
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            deadline = time.monotonic() + 30
            while not server.started:
                if not thread.is_alive() or time.monotonic() >= deadline:
                    raise RuntimeError("API startup failed")
                time.sleep(0.05)
            with httpx.Client(
                base_url=url, headers={"X-Ledger-Client": "web"}, trust_env=False, timeout=150
            ) as client:
                yield cast(TestClient, client)
        finally:
            server.should_exit = True
            thread.join(10)
            if thread.is_alive():
                raise RuntimeError("API cleanup failed")
