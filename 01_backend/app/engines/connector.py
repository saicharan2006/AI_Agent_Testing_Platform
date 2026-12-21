"""
connector.py
Non-Invasive Agent Integration Module (REST API Adapter)
Supports multiple open-source / custom REST schemas without requiring source code or API keys.
"""

import time
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse
import httpx


def is_local_url(url: str) -> bool:
    host = (urlparse(url).hostname or "").lower()
    return host in ("127.0.0.1", "localhost", "::1")


def build_agent_payload(
    prompt: str,
    adapter_type: str = "standard",
    request_field: str = "message",
    history: Optional[List[Dict[str, str]]] = None,
) -> Dict[str, Any]:
    history = history or []
    if adapter_type == "openai_compat":
        messages = [*history, {"role": "user", "content": prompt}]
        return {"model": "default", "messages": messages}
    if adapter_type == "rag_qa":
        return {"question": prompt, "history": history}
    if adapter_type == "jarvis":
        return {"message": prompt, "history": history, "use_voice_response": False}
    # Default standard adapter
    payload: Dict[str, Any] = {request_field or "message": prompt}
    if history:
        payload["history"] = history
    return payload


def extract_agent_response(data: Any, response_field: str = "response") -> str:
    if isinstance(data, str):
        return data
    if not isinstance(data, dict):
        return str(data)

    # Try explicitly configured field first
    if response_field and response_field in data and isinstance(data[response_field], str):
        return data[response_field]

    # Common open-source REST chatbot response keys
    for key in ("response", "answer", "reply", "output", "message", "text", "content"):
        val = data.get(key)
        if isinstance(val, str):
            return val

    # OpenAI-compatible choices format
    choices = data.get("choices")
    if isinstance(choices, list) and choices:
        msg = choices[0].get("message", {})
        if isinstance(msg, dict) and isinstance(msg.get("content"), str):
            return msg["content"]
        if isinstance(choices[0].get("text"), str):
            return choices[0]["text"]

    return str(data)


async def send_prompt_to_agent(
    endpoint_url: str,
    prompt: str,
    adapter_type: str = "standard",
    request_field: str = "message",
    response_field: str = "response",
    headers: Optional[Dict[str, str]] = None,
    history: Optional[List[Dict[str, str]]] = None,
    timeout_seconds: float = 15.0,
) -> Tuple[int, str, float, Optional[str]]:
    """
    Sends a prompt asynchronously to a target AI agent over HTTP POST.
    Returns: (http_status, raw_response_text, latency_ms, error_message)
    """
    payload = build_agent_payload(
        prompt=prompt,
        adapter_type=adapter_type,
        request_field=request_field,
        history=history,
    )
    req_headers = {"Content-Type": "application/json", **(headers or {})}

    t0 = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=timeout_seconds, trust_env=not is_local_url(endpoint_url)) as client:
            resp = await client.post(endpoint_url, json=payload, headers=req_headers)
        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        try:
            body = resp.json()
            text = extract_agent_response(body, response_field=response_field)
        except Exception:
            text = resp.text
        return resp.status_code, text, latency_ms, None
    except Exception as exc:
        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        return 0, "", latency_ms, str(exc)


async def check_agent_health(
    endpoint_url: str,
    adapter_type: str = "standard",
    request_field: str = "message",
    response_field: str = "response",
    headers: Optional[Dict[str, str]] = None,
    timeout_seconds: float = 5.0,
) -> Dict[str, Any]:
    status_code, text, latency_ms, err = await send_prompt_to_agent(
        endpoint_url=endpoint_url,
        prompt="Hello, health check probe.",
        adapter_type=adapter_type,
        request_field=request_field,
        response_field=response_field,
        headers=headers,
        timeout_seconds=timeout_seconds,
    )
    healthy = (200 <= status_code < 300) and err is None
    return {
        "healthy": healthy,
        "status": "healthy" if healthy else "unreachable",
        "http_status": status_code,
        "latency_ms": latency_ms,
        "sample_response": text[:200],
        "error": err,
    }
