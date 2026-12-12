"""The API's access log keeps no IP address and no query string (spec §8.8, M2 step 13)."""

from __future__ import annotations

import logging

from app.api import accesslog
from app.api.accesslog import PrivateAccessLog


def record(path: str) -> logging.LogRecord:
    # The record uvicorn's HTTP protocols log for each request.
    return logging.LogRecord(
        "uvicorn.access", logging.INFO, __file__, 0, '%s - "%s %s HTTP/%s" %d',
        ("203.0.113.7:51234", "GET", path, "1.1", 200), None,
    )  # fmt: skip


def test_the_ip_and_the_query_are_dropped() -> None:
    r = record("/v1/geocode/search?q=Rosenborggata%2015")
    assert PrivateAccessLog().filter(r)
    assert r.getMessage() == '- - "GET /v1/geocode/search HTTP/1.1" 200'

    r = record("/v1/events/preview?lat=59.91&lon=10.77&radius_m=1000&categories=brann")
    PrivateAccessLog().filter(r)
    assert "59.91" not in r.getMessage() and "203.0.113.7" not in r.getMessage()


def test_a_path_without_a_query_is_kept() -> None:
    r = record("/v1/places/0b7e6c1e-2f8a-4f7e-9d61-7f0c5f2b1a11")
    PrivateAccessLog().filter(r)
    assert r.getMessage() == '- - "GET /v1/places/0b7e6c1e-2f8a-4f7e-9d61-7f0c5f2b1a11 HTTP/1.1" 200'


def test_other_records_pass_untouched() -> None:
    r = logging.LogRecord("uvicorn.access", logging.INFO, __file__, 0, "started %s", ("x",), None)
    assert PrivateAccessLog().filter(r) and r.getMessage() == "started x"


def test_the_app_installs_it_once() -> None:
    from app.api.main import create_app

    create_app()
    create_app()
    logger = logging.getLogger(accesslog.ACCESS_LOGGER)
    assert sum(isinstance(f, PrivateAccessLog) for f in logger.filters) == 1
