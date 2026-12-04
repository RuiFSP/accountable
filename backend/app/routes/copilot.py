"""One turn of the Copilot's conversation: messages in, text or tool calls out.

The route asks the model and nothing else — it never reads or writes a
record. The panel runs the tool calls it gets back through the app's own
routes as the signed-in user (copilot decision 1), so every turn is one
stateless exchange.
"""

from __future__ import annotations

import json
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
NOT_RUN = "Not run: the turn stopped here."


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
        *_answered(payload.messages),
    ]
    reply = copilot.ask(messages, model, request.app.state.settings.openrouter_api_key)
    return {"message": reply}


def _answered(messages: list[MessageIn]) -> list[dict]:
    """The conversation with every tool call answered, as the chat contract
    requires.

    A stopped turn can leave a call without its result — and a conversation
    with an unanswered call is one OpenAI-compatible APIs reject with a 400
    the panel would read as a network fault, on every question after it.
    Rather than forward a shape that cannot be asked, the route fills the
    gaps with a plain "not run" of its own; the panel shows the same
    sentence on its steps, so what the model reads matches what the user saw.
    """
    answered: list[dict] = []
    index = 0
    while index < len(messages):
        message = messages[index]
        answered.append(_wire(message))
        index += 1
        if message.role != "assistant" or not message.tool_calls:
            continue
        wanted = [call.id for call in message.tool_calls]
        names = {call.id: call.name for call in message.tool_calls}
        while index < len(messages) and messages[index].role == "tool":
            result = messages[index]
            answered.append(result.model_dump(exclude_none=True))
            if result.tool_call_id in wanted:
                wanted.remove(result.tool_call_id)
            index += 1
        for missing in wanted:
            answered.append(
                {
                    "role": "tool",
                    "name": names.get(missing, ""),
                    "tool_call_id": missing,
                    "content": NOT_RUN,
                }
            )
    return answered


def _wire(message: MessageIn) -> dict:
    """The message as the chat contract wants it on the wire, not as the
    panel reads it.

    The panel's tool call is flat — id, name, arguments as an object — and
    that is what this route accepts from it, both being ours. OpenRouter's
    providers reject that shape for the *next* hop: asked live with a tool
    result in the history, it answers "missing field `type`" and
    "missing field `function`" (400, 2026-12-04), so every real tool loop
    died on its second turn while the stub — pinned replies, no validation —
    passed every test. The wire format is type:"function" with
    function.arguments as a JSON string; the first turn carries no calls in
    it, which is why only the second turn ever reached this.
    """
    body = message.model_dump(exclude_none=True)
    calls = body.get("tool_calls")
    if calls:
        body["tool_calls"] = [
            {
                "id": call["id"],
                "type": "function",
                "function": {
                    "name": call["name"],
                    "arguments": json.dumps(call.get("arguments") or {}),
                },
            }
            for call in calls
        ]
    return body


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
