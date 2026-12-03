"""Unit tests for the provider-agnostic LLM wrapper; all HTTP is mocked."""

from __future__ import annotations

import asyncio
import json
import os
import unittest
from collections.abc import AsyncIterator
from unittest.mock import patch

import httpx

from src.lib import llm


def openai_response(text: str) -> httpx.Response:
    return httpx.Response(200, json={"choices": [{"message": {"content": text}}]})


def gemini_response(text: str) -> httpx.Response:
    return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": text}]}}]})


def sse_response(*chunks: str) -> httpx.Response:
    body = "".join(f"data: {json.dumps({'choices': [{'delta': {'content': chunk}}]})}\n\n" for chunk in chunks)
    return httpx.Response(200, content=(body + "data: [DONE]\n\n").encode())


class FailingStream(httpx.AsyncByteStream):
    def __init__(self, before_output: bool):
        self.before_output = before_output

    async def __aiter__(self) -> AsyncIterator[bytes]:
        if self.before_output:
            raise httpx.ReadError("synthetic stream failure")
        yield b'data: {"choices":[{"delta":{"content":"one"}}]}\n\n'
        yield b'data: {"choices":[{"delta":{"content":"two"}}]}\n\n'
        raise httpx.ReadError("synthetic stream failure")

    async def aclose(self) -> None:
        return None


class LLMWrapperTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        llm.reset_llm_state_for_testing()
        self.env = patch.dict(os.environ, {
            "OPENROUTER_KEYS": "or-0,or-1,or-2",
            "GROQ_API_KEY": "groq-key",
            "GEMINI_API_KEY": "gemini-key",
            "LLM_FALLBACK_ORDER": "openrouter,groq,gemini",
            "LLM_MAX_RETRIES": "0",
            "LLM_TIMEOUT_MS": "1000",
            "LLM_CACHE_TTL_SEC": "60",
        }, clear=False)
        self.env.start()

    def tearDown(self) -> None:
        self.env.stop()
        llm.reset_llm_state_for_testing()

    async def test_key_rotation_starts_each_call_at_the_next_key(self) -> None:
        seen: list[str] = []

        def handler(request: httpx.Request) -> httpx.Response:
            seen.append(request.headers["Authorization"])
            return openai_response("ok")

        llm.set_http_transport_for_testing(httpx.MockTransport(handler))
        indexes = [(await llm.callLLM(prompt=f"prompt-{number}")).keyIndex for number in range(4)]
        self.assertEqual(indexes, [0, 1, 2, 0])
        self.assertEqual(seen, ["Bearer or-0", "Bearer or-1", "Bearer or-2", "Bearer or-0"])

    async def test_openrouter_rate_limits_all_keys_then_groq_succeeds(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(429) if request.url.host == "openrouter.ai" else openai_response("groq answer")

        llm.set_http_transport_for_testing(httpx.MockTransport(handler))
        result = await llm.callLLM(prompt="fallback")
        self.assertEqual((result.text, result.provider, result.keyIndex), ("groq answer", "groq", 0))

    async def test_unauthorized_openrouter_key_is_skipped_permanently(self) -> None:
        os.environ["OPENROUTER_KEYS"] = "or-bad,or-good"
        os.environ["LLM_FALLBACK_ORDER"] = "openrouter"
        seen: list[str] = []

        def handler(request: httpx.Request) -> httpx.Response:
            key = request.headers["Authorization"]
            seen.append(key)
            return httpx.Response(401) if key == "Bearer or-bad" else openai_response("good")

        llm.set_http_transport_for_testing(httpx.MockTransport(handler))
        first = await llm.callLLM(prompt="first")
        second = await llm.callLLM(prompt="second")
        self.assertEqual((first.keyIndex, second.keyIndex), (1, 1))
        self.assertEqual(seen.count("Bearer or-bad"), 1)

    async def test_all_rate_limited_raises_llm_error_for_every_provider(self) -> None:
        os.environ["OPENROUTER_KEYS"] = "or-0"
        llm.set_http_transport_for_testing(httpx.MockTransport(lambda _: httpx.Response(429)))
        with self.assertRaises(llm.LLMError) as caught:
            await llm.callLLM(prompt="all fail")
        self.assertEqual([failure.provider for failure in caught.exception.providers], ["openrouter", "groq", "gemini"])

    async def test_retries_5xx_without_falling_back(self) -> None:
        calls = 0

        def handler(_: httpx.Request) -> httpx.Response:
            nonlocal calls
            calls += 1
            return httpx.Response(503) if calls == 1 else openai_response("retried")

        os.environ["LLM_MAX_RETRIES"] = "1"
        llm._sleep = lambda _: asyncio.sleep(0)  # type: ignore[assignment]
        llm.set_http_transport_for_testing(httpx.MockTransport(handler))
        result = await llm.callLLM(prompt="retry")
        self.assertEqual((result.text, result.provider, calls), ("retried", "openrouter", 2))

    async def test_normalizes_gemini_response(self) -> None:
        os.environ["LLM_FALLBACK_ORDER"] = "gemini"
        llm.set_http_transport_for_testing(httpx.MockTransport(lambda _: gemini_response("gemini answer")))
        result = await llm.callLLM(prompt="gemini")
        self.assertEqual((result.text, result.provider), ("gemini answer", "gemini"))

    async def test_cache_hit_does_not_make_a_second_http_request(self) -> None:
        calls = 0

        def handler(_: httpx.Request) -> httpx.Response:
            nonlocal calls
            calls += 1
            return openai_response("cached answer")

        llm.set_http_transport_for_testing(httpx.MockTransport(handler))
        first = await llm.callLLM(prompt="cache")
        second = await llm.callLLM(prompt="cache")
        self.assertFalse(first.cached)
        self.assertEqual((second.text, second.provider, second.keyIndex, second.cached), ("cached answer", "cache", -1, True))
        self.assertEqual(calls, 1)

    async def test_expired_cache_makes_a_new_http_request(self) -> None:
        now = [0.0]
        llm.set_cache_store(llm.InMemoryLRUCache(clock=lambda: now[0]))
        calls = 0

        def handler(_: httpx.Request) -> httpx.Response:
            nonlocal calls
            calls += 1
            return openai_response(f"answer-{calls}")

        os.environ["LLM_CACHE_TTL_SEC"] = "1"
        llm.set_http_transport_for_testing(httpx.MockTransport(handler))
        await llm.callLLM(prompt="expires")
        now[0] = 2.0
        result = await llm.callLLM(prompt="expires")
        self.assertEqual((calls, result.text, result.cached), (2, "answer-2", False))

    async def test_stream_failure_after_output_never_falls_back(self) -> None:
        groq_calls = 0

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal groq_calls
            if request.url.host == "openrouter.ai":
                return httpx.Response(200, stream=FailingStream(before_output=False))
            groq_calls += 1
            return sse_response("unexpected")

        llm.set_http_transport_for_testing(httpx.MockTransport(handler))
        received: list[str] = []
        with self.assertRaises(llm.LLMStreamError) as caught:
            async for event in llm.callLLMStream(prompt="stream partial"):
                received.append(event.delta)
        self.assertEqual((received, caught.exception.provider, groq_calls), (["one", "two"], "openrouter", 0))

    async def test_stream_failure_before_output_falls_back(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            if request.url.host == "openrouter.ai":
                return httpx.Response(200, stream=FailingStream(before_output=True))
            return sse_response("fallback", " stream")

        llm.set_http_transport_for_testing(httpx.MockTransport(handler))
        received = [event.delta async for event in llm.callLLMStream(prompt="stream fallback")]
        self.assertEqual(received, ["fallback", " stream"])

    async def test_timeout_falls_back_to_next_provider(self) -> None:
        async def handler(request: httpx.Request) -> httpx.Response:
            if request.url.host == "openrouter.ai":
                await asyncio.sleep(0.05)
            return openai_response("groq after timeout")

        os.environ["LLM_TIMEOUT_MS"] = "10"
        llm.set_http_transport_for_testing(httpx.MockTransport(handler))
        result = await llm.callLLM(prompt="timeout")
        self.assertEqual((result.text, result.provider), ("groq after timeout", "groq"))
