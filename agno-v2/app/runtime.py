"""Run the bounded Agno conversation core owned by this service."""
from .core.agent_factory import ModelSettings
from .core.conversation_runner import run_conversation

from .config import settings, validate_model_settings
from .backend import internal_headers


def model_settings():
    validate_model_settings()
    return ModelSettings(settings.model_id, settings.allowed_models, settings.model_api_key)


async def run_turn(request, *, model_settings_override=None, model_transport=None, api_transport=None, history=None):
    checked = model_settings_override or model_settings()
    headers = internal_headers({'x-internal-context': request.context, 'x-session-id': request.sessionId})
    reservation_context = request.reservationContext.model_dump() if request.reservationContext is not None else None
    return await run_conversation(request.message, checked, request.tenantSlug, headers,
        history=history,
        reservation_context=reservation_context,
        model_transport=model_transport, api_transport=api_transport,
        api_origin=settings.restaurant_api_base_url)
