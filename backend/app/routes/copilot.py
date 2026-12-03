"""One turn of the Copilot's conversation: messages in, text or tool calls out.

The route asks the model and nothing else — it never reads or writes a
record. The panel runs the tool calls it gets back through the app's own
routes as the signed-in user (copilot decision 1), so every turn is one
stateless exchange.
"""

from typing import Any

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from app import copilot, db, documents

router = APIRouter(prefix="/api/copilot", tags=["copilot"])

ROLES = ("user", "assistant", "tool")
NO_MESSAGE = "The conversation has no message to answer."
NO_SYSTEM = (
    "A system message is not part of the conversation: the Copilot brings its own."
)
NO_CALL = "A tool result must name the call it answers."


class ToolCallIn(BaseModel):
    id: str
    name: str
    arguments: dict[str, Any] = {}


class MessageIn(BaseModel):
    role: str
    content: str | None = None
    tool_calls: list[ToolCallIn] | None = None
    tool_call_id: str | None = None
    name: str | None = None


class TurnIn(BaseModel):
    messages: list[MessageIn]


@router.post("")
def turn(payload: TurnIn, request: Request) -> dict:
    """One stateless turn: the conversation in, the assistant's reply out —
    the answer's text or the tool calls to run, never both."""
    _checked(payload.messages)
    with db.get_engine().connect() as connection:
        model = documents.current_settings(connection)["copilot_model"]
    messages = [
        {"role": "system", "content": copilot.system_prompt()},
        *[message.model_dump(exclude_none=True) for message in payload.messages],
    ]
    reply = copilot.ask(messages, model, request.app.state.settings.openrouter_api_key)
    return {"message": reply}


def _checked(messages: list[MessageIn]) -> None:
    """The conversation's shape, in the plain words the panel shows.

    A turn is the user's messages, the assistant's replies and the tool
    results they ask for — the system prompt is the route's own, so one
    arriving from the panel is refused rather than run twice.
    """
    if not any(message.role == "user" for message in messages):
        raise HTTPException(status_code=400, detail=NO_MESSAGE)
    if any(message.role not in ROLES for message in messages):
        raise HTTPException(status_code=400, detail=NO_SYSTEM)
    if any(message.role == "tool" and not message.tool_call_id for message in messages):
        raise HTTPException(status_code=400, detail=NO_CALL)
