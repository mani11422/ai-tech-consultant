from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from knowledge.api.errors import register_error_handlers
from knowledge.logs import configure_logging
from knowledge.settings import Settings, get_settings


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.log_level)

    app = FastAPI(title="knowledge")
    register_error_handlers(app)
    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "service": "knowledge", "llm_provider": settings.llm_provider}

    return app
