"""
cache.py
Deterministic SHA-256 Response Cache for high-speed repeat enterprise scans.
"""

import hashlib
import time
from typing import Any, Dict, Optional, Tuple

_CACHE: Dict[str, Tuple[int, str, float, float]] = {}  # key -> (status, text, orig_latency_ms, ts)
_STATS = {"hits": 0, "misses": 0, "saved_ms": 0.0}


def make_cache_key(endpoint_url: str, adapter_type: str, prompt: str, history_len: int = 0) -> str:
    raw = f"{endpoint_url}|{adapter_type}|{history_len}|{prompt}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def cache_get(key: str, ttl_seconds: int = 300) -> Optional[Tuple[int, str, float]]:
    entry = _CACHE.get(key)
    if not entry:
        _STATS["misses"] += 1
        return None
    status_code, text, orig_lat, ts = entry
    if time.time() - ts > ttl_seconds:
        _CACHE.pop(key, None)
        _STATS["misses"] += 1
        return None
    _STATS["hits"] += 1
    _STATS["saved_ms"] = round(_STATS["saved_ms"] + orig_lat, 2)
    return status_code, text, 0.5  # near-zero cached latency


def cache_set(key: str, status_code: int, text: str, latency_ms: float) -> None:
    if 200 <= status_code < 300 and text:
        _CACHE[key] = (status_code, text, latency_ms, time.time())


def cache_stats() -> Dict[str, Any]:
    return {
        "entries": len(_CACHE),
        "hits": _STATS["hits"],
        "misses": _STATS["misses"],
        "saved_ms": _STATS["saved_ms"],
    }


def cache_clear() -> Dict[str, Any]:
    _CACHE.clear()
    _STATS["hits"] = 0
    _STATS["misses"] = 0
    _STATS["saved_ms"] = 0.0
    return {"cleared": True, **cache_stats()}
