from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from knowledge.errors import (
    EscalationAlreadyResolved,
    EscalationNotFound,
    InvalidModelOutput,
    KnowledgeError,
    LLMUnavailable,
    ModelRefused,
    PasscodeRequired,
    PromptNotFound,
    QuestionTooLong,
    RateLimited,
    SpendCapReached,
    UnpricedModel,
)

STATUS_BY_ERROR: dict[type[KnowledgeError], int] = {
    LLMUnavailable: 503,
    InvalidModelOutput: 502,
    ModelRefused: 422,
    SpendCapReached: 429,
    UnpricedModel: 500,
    PromptNotFound: 500,
    PasscodeRequired: 401,
    RateLimited: 429,
    EscalationNotFound: 404,
    EscalationAlreadyResolved: 409,
    QuestionTooLong: 422,
}


def register_error_handlers(app: FastAPI) -> None:
    async def handle(_: Request, exc: Exception) -> JSONResponse:
        status = next((code for cls, code in STATUS_BY_ERROR.items() if isinstance(exc, cls)), 500)
        return JSONResponse(
            status_code=status, content={"error": type(exc).__name__, "detail": str(exc)}
        )

    app.add_exception_handler(KnowledgeError, handle)
