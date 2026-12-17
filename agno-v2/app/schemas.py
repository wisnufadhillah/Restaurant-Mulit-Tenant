from typing import Any

from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    message: str = Field(min_length=1)
    tenant_id: str = Field(min_length=1)
    session_id: str = Field(default="agno-v2-default", min_length=1)
    allow_mutations: bool = False


class ChatResponse(BaseModel):
    session_id: str
    content: str
    tool_calls: list[dict[str, Any]] = Field(default_factory=list)


class ReservationContext(BaseModel):
    model_config = {"extra": "forbid", "strict": True}
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    time: str = Field(pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    partySize: int = Field(ge=1, le=12)
    guestName: str = Field(min_length=1, max_length=120)
    guestPhone: str = Field(pattern=r"^\+[1-9]\d{7,14}$")
    idempotencyKey: str = Field(pattern=r"^[A-Za-z0-9_-]{16,128}$")
    creatorToken: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")
    nonce: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")


class GatewayRequest(BaseModel):
    model_config = {"extra": "forbid", "strict": True}
    message: str = Field(min_length=1, max_length=2000)
    tenantSlug: str = Field(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$", max_length=80)
    sessionId: str = Field(min_length=1, max_length=128)
    context: str = Field(min_length=1, max_length=4096)
    history: list[dict[str, str]] = Field(default_factory=list, max_length=12)
    reservationContext: ReservationContext | None = None
