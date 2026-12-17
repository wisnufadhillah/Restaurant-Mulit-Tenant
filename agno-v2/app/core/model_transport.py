"""Count and validate each model HTTP request before forwarding it."""
import json
import threading
import httpx
from .execution_gateway import RequestBudget, BudgetExceeded
from .error_metadata import safe_error_metadata


class RotatingOpenRouterTransport(httpx.AsyncBaseTransport):
    """Retry OpenRouter rate limits with the next configured server-side key."""

    def __init__(self, inner: httpx.AsyncBaseTransport, keys: list[str]):
        cleaned = [key.strip() for key in keys if key.strip()]
        if not cleaned:
            raise ValueError('At least one OpenRouter key is required')
        self.inner = inner
        self.keys = cleaned
        self._next_index = 0
        self._invalid_keys: set[str] = set()
        self._lock = threading.Lock()

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        body = await request.aread()
        with self._lock:
            start = self._next_index % len(self.keys)
            self._next_index = (self._next_index + 1) % len(self.keys)
        last_response: httpx.Response | None = None
        for offset in range(len(self.keys)):
            index = (start + offset) % len(self.keys)
            key = self.keys[index]
            with self._lock:
                if key in self._invalid_keys:
                    continue
            headers = request.headers.copy()
            headers['Authorization'] = f'Bearer {key}'
            retry = httpx.Request(request.method, request.url, headers=headers, content=body, extensions=request.extensions)
            response = await self.inner.handle_async_request(retry)
            if response.status_code in (401, 403):
                with self._lock:
                    self._invalid_keys.add(key)
                await response.aclose()
                continue
            if response.status_code == 429:
                if last_response is not None:
                    await last_response.aclose()
                last_response = response
                continue
            return response
        if last_response is not None:
            return last_response
        return httpx.Response(401, request=request)

    async def aclose(self):
        await self.inner.aclose()


class BudgetTransport(httpx.AsyncBaseTransport):
    def __init__(self, inner: httpx.AsyncBaseTransport, budget: RequestBudget, model_id: str):
        self.inner = inner
        self.budget = budget
        self.model_id = model_id
        self.budget_exhausted = False
        self.failed = False
        self.events = []

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        if request.method != 'POST' or str(request.url) != 'https://openrouter.ai/api/v1/chat/completions':
            raise ValueError('Unexpected model endpoint')
        payload = json.loads(await request.aread())
        if payload.get('model') != self.model_id or not self.model_id.endswith(':free'):
            raise ValueError('Model request violates configured model')
        if any(key in payload for key in ('models', 'route', 'plugins', 'provider')):
            raise ValueError('Routing and plugin overrides are not allowed')
        try:
            self.budget.consume()
        except BudgetExceeded:
            self.budget_exhausted = True
            raise
        try:
            response = await self.inner.handle_async_request(request)
        except Exception as error:
            self.failed = True
            category = 'timeout' if isinstance(error, httpx.TimeoutException) else 'transport_error'
            self.events.append({'attempt': self.budget.used, 'http_status': None, 'category': category})
            raise
        status = response.status_code
        category = 'ok'
        if status >= 400:
            self.failed = True
            category = {400: 'invalid_request', 401: 'authentication', 402: 'credit_or_quota', 403: 'access_denied', 404: 'endpoint_or_model_missing', 429: 'rate_limited'}.get(status, 'upstream_error' if status >= 500 else 'http_error')
        elif status >= 300:
            self.failed = True
            category = 'redirect_rejected'
        event = {'attempt': self.budget.used, 'http_status': status, 'category': category}
        if status >= 400:
            original_response = response
            body = bytearray()
            try:
                async for chunk in response.aiter_bytes():
                    body.extend(chunk)
                    if len(body) > 65536:
                        raise ValueError('Upstream error payload exceeds safe limit')
                event.update(safe_error_metadata(status, response.headers, bytes(body)))
                response = httpx.Response(status, headers=response.headers, content=bytes(body), request=request)
            finally:
                await original_response.aclose()
        self.events.append(event)
        return response

    async def aclose(self):
        await self.inner.aclose()
