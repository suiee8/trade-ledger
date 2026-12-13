"""Disposable same-origin production asset server for the Lighthouse runner."""
import sys
from pathlib import Path

import uvicorn
from starlette.middleware.gzip import GZipMiddleware
from starlette.staticfiles import StaticFiles

from trade_ledger.main import app

assets = GZipMiddleware(StaticFiles(directory=Path(sys.argv[2]), html=True))


async def dispatch(scope, receive, send):
    if scope["type"] != "http" or scope["path"].startswith(("/api/", "/health")):
        await app(scope, receive, send)
    else:
        await assets(scope, receive, send)


uvicorn.run(dispatch, host="127.0.0.1", port=int(sys.argv[1]), access_log=False, proxy_headers=False)
