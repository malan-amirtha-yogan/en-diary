import time
from collections import deque

from fastapi import HTTPException, Request, status

from app.config import get_settings

# In memory on purpose. This counts requests, not journal data - the server
# still stores nothing about what the user wrote.
#
# Plain dict, not defaultdict: the gateway is reachable from the open internet,
# so every scanner that touches it is a distinct client host. Autovivifying a
# deque per host and never dropping it grows this map for the life of the
# process until it is killed for memory.
_hits: dict[str, deque[float]] = {}

# One sweep per this many calls, so the cost of walking the map is amortised
# and a burst from many hosts cannot be paid for on a single request.
_SWEEP_EVERY = 256
_since_sweep = 0


def _sweep(window_start: float) -> None:
    """Drops hosts with nothing left inside the window."""
    for client, hits in list(_hits.items()):
        while hits and hits[0] < window_start:
            hits.popleft()
        if not hits:
            del _hits[client]


async def rate_limit(request: Request) -> None:
    global _since_sweep

    settings = get_settings()
    client = request.client.host if request.client else "unknown"
    now = time.monotonic()
    window_start = now - settings.rate_limit_window_seconds

    _since_sweep += 1
    if _since_sweep >= _SWEEP_EVERY:
        _since_sweep = 0
        _sweep(window_start)

    hits = _hits.get(client)
    if hits is None:
        hits = deque()
    while hits and hits[0] < window_start:
        hits.popleft()

    if len(hits) >= settings.rate_limit_requests:
        # Kept, because it is still inside the window and still counts.
        _hits[client] = hits
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests. Wait a moment and try again.",
        )

    hits.append(now)
    _hits[client] = hits
