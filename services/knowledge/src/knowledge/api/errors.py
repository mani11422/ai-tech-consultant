from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from knowledge.errors import (
    InvalidModelOutput,
    KnowledgeError,
    LLMUnavailable,
    ModelRefused,
    PromptNotFound,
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
}


def register_error_handlers(app: FastAPI) -> None:
    async def handle(_: Request, exc: Exception) -> JSONResponse:
        status = next((code for cls, code in STATUS_BY_ERROR.items() if isinstance(exc, cls)), 500)
        return JSONResponse(
            status_code=status, content={"error": type(exc).__name__, "detail": str(exc)}
        )

    app.add_exception_handler(KnowledgeError, handle)
