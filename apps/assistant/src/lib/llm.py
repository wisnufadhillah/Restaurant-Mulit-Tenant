"""Provider-agnostic, text-only LLM calls with fallback, cache, and streaming."""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import threading
import time
from collections import OrderedDict
from collections.abc import AsyncIterator, Awaitable, Callable, Mapping
from dataclasses import dataclass
from typing import Protocol

import httpx


OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"
MAX_CACHE_ENTRIES = 500


@dataclass(frozen=True)
class ProviderFailure:
    """A safe, provider-level failure summary."""

    provider: str
    statusCode: int | None
    error: str


class LLMError(RuntimeError):
    """Raised when every configured provider failed before a response was produced."""

    def __init__(self, providers: list[ProviderFailure]):
        self.providers = providers
        summary = ", ".join(
            f"{failure.provider}({failure.statusCode if failure.statusCode is not None else failure.error})"
            for failure in providers
        )
        super().__init__(f"All providers failed: {summary or 'none configured'}")


class LLMStreamError(RuntimeError):
    """Raised when a provider fails after it has emitted stream output."""

    def __init__(self, provider: str, error: Exception):
        self.provider = provider
        super().__init__(f"Streaming failed after output from {provider}: {error}")


@dataclass(frozen=True)
class LLMResponse:
    text: str
    provider: str
    keyIndex: int
    cached: bool


@dataclass(frozen=True)
class StreamDelta:
    delta: str
    provider: str


class CacheStore(Protocol):
    """Minimal sync cache contract; replace with a Redis-backed implementation later."""

    def get(self, key: str) -> str | None: ...

    def set(self, key: str, value: str, ttl_seconds: int) -> None: ...


class InMemoryLRUCache:
    """Bounded in-memory LRU cache with a per-entry TTL."""

    def __init__(self, capacity: int = MAX_CACHE_ENTRIES, clock: Callable[[], float] = time.monotonic):
        self._capacity = capacity
        self._clock = clock
        self._items: OrderedDict[str, tuple[float, str]] = OrderedDict()
        self._lock = threading.Lock()

    def get(self, key: str) -> str | None:
        with self._lock:
            item = self._items.get(key)
            if item is None:
                return None
            expires_at, value = item
            if expires_at <= self._clock():
                del self._items[key]
                return None
            self._items.move_to_end(key)
            return value

    def set(self, key: str, value: str, ttl_seconds: int) -> None:
        with self._lock:
            self._items[key] = (self._clock() + ttl_seconds, value)
            self._items.move_to_end(key)
            while len(self._items) > self._capacity:
                self._items.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._items.clear()


class _ProviderRequestError(Exception):
    def __init__(self, provider: str, error: str, status_code: int | None = None):
        self.provider = provider
        self.error = error
        self.status_code = status_code
        super().__init__(error)


_cache: CacheStore = InMemoryLRUCache()
_transport: httpx.AsyncBaseTransport | None = None
_sleep: Callable[[float], Awaitable[None]] = asyncio.sleep
_rotation_lock = threading.Lock()
_openrouter_next_index = 0
_invalid_openrouter_keys: set[str] = set()


def set_cache_store(store: CacheStore) -> None:
    """Swap the default cache store (for example, with Redis in a future deployment)."""

    global _cache
    _cache = store


def set_http_transport_for_testing(transport: httpx.AsyncBaseTransport | None) -> None:
    """Inject an httpx transport for deterministic tests; not needed by application code."""

    global _transport
    _transport = transport


def reset_llm_state_for_testing() -> None:
    """Reset module state between tests."""

    global _cache, _transport, _sleep, _openrouter_next_index
    _cache = InMemoryLRUCache()
    _transport = None
    _sleep = asyncio.sleep
    with _rotation_lock:
        _openrouter_next_index = 0
        _invalid_openrouter_keys.clear()


def _env_int(name: str, default: int, minimum: int = 0) -> int:
    try:
        return max(minimum, int(os.getenv(name, str(default))))
    except ValueError:
        return default


def _fallback_order() -> list[str]:
    configured = [item.strip().lower() for item in os.getenv("LLM_FALLBACK_ORDER", "openrouter,groq,gemini").split(",")]
    allowed = {"openrouter", "groq", "gemini"}
    return [item for item in configured if item in allowed and item]


def _openrouter_keys() -> list[str]:
    return [key.strip() for key in os.getenv("OPENROUTER_KEYS", "").split(",") if key.strip()]


def _provider_is_configured(provider: str) -> bool:
    return (
        (provider == "openrouter" and bool(_openrouter_keys()))
        or (provider == "groq" and bool(os.getenv("GROQ_API_KEY", "").strip()))
        or (provider == "gemini" and bool(os.getenv("GEMINI_API_KEY", "").strip()))
    )


def _provider_model(provider: str, requested: str | None) -> str:
    if requested:
        return requested
    defaults = {
        "openrouter": "meta-llama/llama-3.1-8b-instruct:free",
        "groq": "llama-3.1-8b-instant",
        "gemini": "gemini-1.5-flash",
    }
    variable = {"openrouter": "LLM_DEFAULT_MODEL", "groq": "LLM_GROQ_MODEL", "gemini": "LLM_GEMINI_MODEL"}[provider]
    return os.getenv(variable, defaults[provider]).strip() or defaults[provider]


def _log(level: str, **fields: object) -> None:
    print(json.dumps({"level": level, **fields}, separators=(",", ":")), flush=True)


def _cache_key(model: str, prompt: str, max_tokens: int, temperature: float) -> str:
    material = f"{model}\0{prompt}\0{max_tokens}\0{temperature}".encode("utf-8")
    return hashlib.sha256(material).hexdigest()


def _parse_openai_response(payload: Mapping[str, object]) -> str:
    choices = payload.get("choices")
    if not isinstance(choices, list) or not choices or not isinstance(choices[0], Mapping):
        raise ValueError("OpenAI-compatible response has no choices[0]")
    message = choices[0].get("message")
    if not isinstance(message, Mapping) or not isinstance(message.get("content"), str) or not message["content"].strip():
        raise ValueError("OpenAI-compatible response has empty choices[0].message.content")
    return message["content"]


def _parse_gemini_response(payload: Mapping[str, object]) -> str:
    candidates = payload.get("candidates")
    if not isinstance(candidates, list) or not candidates or not isinstance(candidates[0], Mapping):
        raise ValueError("Gemini response has no candidates[0]")
    content = candidates[0].get("content")
    if not isinstance(content, Mapping):
        raise ValueError("Gemini response has no candidates[0].content")
    parts = content.get("parts")
    if not isinstance(parts, list) or not parts or not isinstance(parts[0], Mapping) or not isinstance(parts[0].get("text"), str) or not parts[0]["text"].strip():
        raise ValueError("Gemini response has empty candidates[0].content.parts[0].text")
    return parts[0]["text"]


def _openai_body(model: str, prompt: str, max_tokens: int, temperature: float, stream: bool) -> dict[str, object]:
    return {"model": model, "messages": [{"role": "user", "content": prompt}], "max_tokens": max_tokens, "temperature": temperature, "stream": stream}


def _gemini_body(prompt: str, max_tokens: int, temperature: float) -> dict[str, object]:
    return {"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"maxOutputTokens": max_tokens, "temperature": temperature}}


async def _request_json(provider: str, key: str, key_index: int, model: str, prompt: str, max_tokens: int, temperature: float) -> str:
    if provider == "openrouter":
        url, headers, body = OPENROUTER_URL, {"Authorization": f"Bearer {key}"}, _openai_body(model, prompt, max_tokens, temperature, False)
    elif provider == "groq":
        url, headers, body = GROQ_URL, {"Authorization": f"Bearer {key}"}, _openai_body(model, prompt, max_tokens, temperature, False)
    else:
        url, headers, body = f"{GEMINI_BASE_URL}/{model}:generateContent", {"x-goog-api-key": key}, _gemini_body(prompt, max_tokens, temperature)

    retries = _env_int("LLM_MAX_RETRIES", 3)
    timeout = _env_int("LLM_TIMEOUT_MS", 30000, 1) / 1000
    for attempt in range(retries + 1):
        started = time.monotonic()
        try:
            async with httpx.AsyncClient(transport=_transport, trust_env=False, follow_redirects=False) as client:
                response = await asyncio.wait_for(client.post(url, headers=headers, json=body), timeout=timeout)
        except ValueError as error:
            if emitted:
                raise LLMStreamError(provider, error) from error
            raise _ProviderRequestError(provider, "invalid SSE response") from error
        except (httpx.RequestError, asyncio.TimeoutError) as error:
            if attempt < retries:
                await _sleep(min(8, 2**attempt))
                continue
            raise _ProviderRequestError(provider, "network error") from error
        if response.status_code >= 500:
            if attempt < retries:
                await _sleep(min(8, 2**attempt))
                continue
            raise _ProviderRequestError(provider, f"HTTP {response.status_code}", response.status_code)
        if response.status_code >= 400:
            raise _ProviderRequestError(provider, f"HTTP {response.status_code}", response.status_code)
        try:
            payload = response.json()
            if not isinstance(payload, Mapping):
                raise ValueError("response is not an object")
            text = _parse_gemini_response(payload) if provider == "gemini" else _parse_openai_response(payload)
        except (ValueError, json.JSONDecodeError) as error:
            raise _ProviderRequestError(provider, str(error)) from error
        _log("info", provider=provider, keyIndex=key_index, model=model, latencyMs=round((time.monotonic() - started) * 1000), cached=False)
        return text
    raise AssertionError("unreachable")


def _openrouter_start(keys: list[str]) -> int:
    global _openrouter_next_index
    with _rotation_lock:
        start = _openrouter_next_index % len(keys)
        _openrouter_next_index = (_openrouter_next_index + 1) % len(keys)
        return start


async def _call_provider(provider: str, prompt: str, model: str, max_tokens: int, temperature: float) -> LLMResponse:
    if provider != "openrouter":
        key = os.getenv("GROQ_API_KEY" if provider == "groq" else "GEMINI_API_KEY", "").strip()
        text = await _request_json(provider, key, 0, model, prompt, max_tokens, temperature)
        return LLMResponse(text, provider, 0, False)

    keys = _openrouter_keys()
    start = _openrouter_start(keys)
    last: _ProviderRequestError | None = None
    for offset in range(len(keys)):
        index = (start + offset) % len(keys)
        key = keys[index]
        with _rotation_lock:
            invalid = key in _invalid_openrouter_keys
        if invalid:
            continue
        try:
            text = await _request_json(provider, key, index, model, prompt, max_tokens, temperature)
            return LLMResponse(text, provider, index, False)
        except _ProviderRequestError as error:
            last = error
            if error.status_code in (401, 403):
                with _rotation_lock:
                    _invalid_openrouter_keys.add(key)
                _log("warn", reason="error", provider=provider, keyIndex=index, statusCode=error.status_code)
                continue
            if error.status_code == 429:
                continue
            break
    raise _ProviderRequestError(provider, last.error if last else "no usable OpenRouter keys", last.status_code if last else None)


async def callLLM(*, prompt: str, model: str | None = None, maxTokens: int = 512, temperature: float = 0.2, stream: bool = False) -> LLMResponse:
    """Call the first healthy configured provider and cache completed non-streaming text responses."""

    if stream:
        raise ValueError("Use callLLMStream for streaming responses")
    if not isinstance(prompt, str) or not prompt.strip():
        raise ValueError("prompt must be a non-empty string")
    if maxTokens < 1 or not 0 <= temperature <= 2:
        raise ValueError("maxTokens must be positive and temperature must be between 0 and 2")
    cache_model = model or os.getenv("LLM_DEFAULT_MODEL", "meta-llama/llama-3.1-8b-instruct:free")
    key = _cache_key(cache_model, prompt, maxTokens, temperature)
    cached = _cache.get(key)
    if cached is not None:
        _log("info", provider="cache", keyIndex=-1, model=cache_model, latencyMs=0, cached=True)
        return LLMResponse(cached, "cache", -1, True)

    providers = [provider for provider in _fallback_order() if _provider_is_configured(provider)]
    failures: list[ProviderFailure] = []
    for position, provider in enumerate(providers):
        try:
            result = await _call_provider(provider, prompt, _provider_model(provider, model), maxTokens, temperature)
            ttl = _env_int("LLM_CACHE_TTL_SEC", 3600, 1)
            _cache.set(key, result.text, ttl)
            return result
        except _ProviderRequestError as error:
            failures.append(ProviderFailure(provider, error.status_code, error.error))
            if position + 1 < len(providers):
                _log("warn", reason="rate_limit" if error.status_code == 429 else "error", **{"from": provider, "to": providers[position + 1]})
    _log("error", providers=[{"provider": item.provider, "statusCode": item.statusCode, "error": item.error} for item in failures])
    raise LLMError(failures)


def _stream_delta(provider: str, raw: str) -> str | None:
    if raw == "[DONE]":
        return None
    payload = json.loads(raw)
    if not isinstance(payload, Mapping):
        raise ValueError("SSE payload is not an object")
    if provider == "gemini":
        candidates = payload.get("candidates")
        if not isinstance(candidates, list) or not candidates or not isinstance(candidates[0], Mapping):
            return None
        content = candidates[0].get("content")
        parts = content.get("parts") if isinstance(content, Mapping) else None
        return parts[0].get("text") if isinstance(parts, list) and parts and isinstance(parts[0], Mapping) and isinstance(parts[0].get("text"), str) else None
    choices = payload.get("choices")
    if not isinstance(choices, list) or not choices or not isinstance(choices[0], Mapping):
        return None
    delta = choices[0].get("delta")
    return delta.get("content") if isinstance(delta, Mapping) and isinstance(delta.get("content"), str) else None


async def _stream_provider(provider: str, key: str, model: str, prompt: str, max_tokens: int, temperature: float) -> AsyncIterator[str]:
    if provider == "gemini":
        url, headers, body = f"{GEMINI_BASE_URL}/{model}:streamGenerateContent?alt=sse", {"x-goog-api-key": key}, _gemini_body(prompt, max_tokens, temperature)
    else:
        url = OPENROUTER_URL if provider == "openrouter" else GROQ_URL
        headers, body = {"Authorization": f"Bearer {key}"}, _openai_body(model, prompt, max_tokens, temperature, True)
    retries, timeout = _env_int("LLM_MAX_RETRIES", 3), _env_int("LLM_TIMEOUT_MS", 30000, 1) / 1000
    emitted = False
    for attempt in range(retries + 1):
        response: httpx.Response | None = None
        try:
            async with httpx.AsyncClient(transport=_transport, trust_env=False, follow_redirects=False) as client:
                request = client.build_request("POST", url, headers=headers, json=body)
                response = await asyncio.wait_for(client.send(request, stream=True), timeout=timeout)
                if response.status_code >= 500:
                    raise _ProviderRequestError(provider, f"HTTP {response.status_code}", response.status_code)
                if response.status_code >= 400:
                    raise _ProviderRequestError(provider, f"HTTP {response.status_code}", response.status_code)
                async for line in response.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    delta = _stream_delta(provider, line[5:].strip())
                    if delta:
                        emitted = True
                        yield delta
                return
        except _ProviderRequestError as error:
            if emitted:
                raise LLMStreamError(provider, error) from error
            if error.status_code is not None and error.status_code >= 500 and attempt < retries:
                await _sleep(min(8, 2**attempt))
                continue
            raise
        except (httpx.RequestError, asyncio.TimeoutError) as error:
            if emitted:
                raise LLMStreamError(provider, error) from error
            if attempt < retries:
                await _sleep(min(8, 2**attempt))
                continue
            raise _ProviderRequestError(provider, "network error") from error
        finally:
            if response is not None:
                await response.aclose()


async def callLLMStream(*, prompt: str, model: str | None = None, maxTokens: int = 512, temperature: float = 0.2) -> AsyncIterator[StreamDelta]:
    """Yield normalized text deltas, falling back only before any provider emits output."""

    if not isinstance(prompt, str) or not prompt.strip():
        raise ValueError("prompt must be a non-empty string")
    failures: list[ProviderFailure] = []
    providers = [provider for provider in _fallback_order() if _provider_is_configured(provider)]
    stream_started = time.monotonic()
    for position, provider in enumerate(providers):
        model_name = _provider_model(provider, model)
        keys: list[tuple[int, str]]
        if provider == "openrouter":
            all_keys = _openrouter_keys()
            start = _openrouter_start(all_keys)
            keys = [((start + offset) % len(all_keys), all_keys[(start + offset) % len(all_keys)]) for offset in range(len(all_keys))]
        else:
            keys = [(0, os.getenv("GROQ_API_KEY" if provider == "groq" else "GEMINI_API_KEY", "").strip())]
        for key_index, provider_key in keys:
            if provider == "openrouter":
                with _rotation_lock:
                    if provider_key in _invalid_openrouter_keys:
                        continue
            try:
                async for delta in _stream_provider(provider, provider_key, model_name, prompt, maxTokens, temperature):
                    yield StreamDelta(delta, provider)
                _log("info", provider=provider, keyIndex=key_index, model=model_name, latencyMs=round((time.monotonic() - stream_started) * 1000), cached=False)
                return
            except LLMStreamError:
                raise
            except _ProviderRequestError as error:
                if provider == "openrouter" and error.status_code in (401, 403):
                    with _rotation_lock:
                        _invalid_openrouter_keys.add(provider_key)
                failures.append(ProviderFailure(provider, error.status_code, error.error))
                if provider != "openrouter" or error.status_code not in (401, 403, 429):
                    break
        if position + 1 < len(providers):
            _log("warn", reason="rate_limit" if failures and failures[-1].statusCode == 429 else "error", **{"from": provider, "to": providers[position + 1]})
    _log("error", providers=[{"provider": item.provider, "statusCode": item.statusCode, "error": item.error} for item in failures])
    raise LLMError(failures)


call_llm = callLLM
call_llm_stream = callLLMStream
