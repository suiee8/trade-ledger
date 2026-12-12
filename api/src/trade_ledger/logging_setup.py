"""Configure bounded local API logs without request or journal payloads."""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime
from logging.handlers import RotatingFileHandler
from pathlib import Path

MAX_LOG_BYTES = 5 * 1024 * 1024
LOG_BACKUPS = 3


class EventFormatter(logging.Formatter):
    """Allow only event identifiers. Never serialize arguments or exception text."""

    def format(self, record: logging.LogRecord) -> str:
        event = {
            "API process started": "startup",
            "API process stopped": "shutdown",
            "Unhandled %s": "unhandled_error",
        }.get(str(record.msg), "application_event")
        return json.dumps(
            {
                "timestamp": datetime.fromtimestamp(record.created, UTC).isoformat(),
                "level": record.levelname,
                "event": event,
            }
        )


def configure_api_logger(data_dir: Path) -> logging.Logger:
    log_dir = data_dir / "logs"
    log_dir.mkdir(parents=True, exist_ok=True)
    log_path = (log_dir / "api.log").resolve()
    logger = logging.getLogger("trade_ledger")
    logger.setLevel(logging.INFO)
    logger.propagate = False
    if not any(
        isinstance(handler, RotatingFileHandler)
        and Path(handler.baseFilename).resolve() == log_path
        for handler in logger.handlers
    ):
        handler = RotatingFileHandler(
            log_path,
            maxBytes=MAX_LOG_BYTES,
            backupCount=LOG_BACKUPS,
            encoding="utf-8",
        )
        handler.setFormatter(EventFormatter())
        logger.addHandler(handler)
    return logger
