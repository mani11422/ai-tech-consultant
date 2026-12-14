from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from scoping.errors import (
    BaselineNotApproved,
    InvalidModelOutput,
    LLMUnavailable,
    ModelRefused,
    NotFound,
    PasscodeRequired,
    PromptNotFound,
    RateLimited,
    ScopingError,
    SpendCapReached,
    TranscriptTooLong,
    UnpricedModel,
    VersionAlreadyApproved,
)

STATUS_BY_ERROR: dict[type[ScopingError], int] = {
    LLMUnavailable: 503,
    InvalidModelOutput: 502,
    ModelRefused: 422,
    SpendCapReached: 429,
    UnpricedModel: 500,
    PromptNotFound: 500,
    BaselineNotApproved: 409,
    VersionAlreadyApproved: 409,
    NotFound: 404,
    PasscodeRequired: 401,
    RateLimited: 429,
    TranscriptTooLong: 422,
}


def register_error_handlers(app: FastAPI) -> None:
    async def handle(_: Request, exc: Exception) -> JSONResponse:
        status = next((code for cls, code in STATUS_BY_ERROR.items() if isinstance(exc, cls)), 500)
        return JSONResponse(
            status_code=status, content={"error": type(exc).__name__, "detail": str(exc)}
        )

    app.add_exception_handler(ScopingError, handle)
