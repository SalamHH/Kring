"""uvicorn's access log without the client's IP address or the query string (spec §8.8, M2 step 13).

The query string can hold what someone typed into the address search (`/v1/geocode/search?q=`)
or a place's centre (`/v1/events/preview?lat=…&lon=…`). Together with the IP address in Render's
log, that would tie a person's connection to a home address. So each access-log line keeps the
method, the path without the query, the HTTP version and the status, and the IP becomes «-».
"""

from __future__ import annotations

import logging

ACCESS_LOGGER = "uvicorn.access"


class PrivateAccessLog(logging.Filter):
    """Rewrites uvicorn's access record: args are (client, method, path, http_version, status)."""

    def filter(self, record: logging.LogRecord) -> bool:
        args = record.args
        if isinstance(args, tuple) and len(args) == 5:
            _client, method, path, version, status = args
            record.args = ("-", method, str(path).split("?", 1)[0], version, status)
        return True


def install() -> None:
    """Add the filter to uvicorn's access logger, once."""
    logger = logging.getLogger(ACCESS_LOGGER)
    if not any(isinstance(f, PrivateAccessLog) for f in logger.filters):
        logger.addFilter(PrivateAccessLog())
