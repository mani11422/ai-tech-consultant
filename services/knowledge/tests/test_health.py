from fastapi.testclient import TestClient

from knowledge.api.app import create_app
from knowledge.settings import Settings


def test_health_reports_ok() -> None:
    client = TestClient(create_app(Settings()))

    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "knowledge"}


def test_cors_is_off_unless_origins_are_configured() -> None:
    client = TestClient(create_app(Settings(CORS_ORIGINS=[])))

    response = client.get("/health", headers={"Origin": "http://localhost:5173"})

    assert "access-control-allow-origin" not in response.headers


def test_cors_allows_configured_dev_origin() -> None:
    origin = "http://localhost:5173"
    client = TestClient(create_app(Settings(CORS_ORIGINS=[origin])))

    response = client.get("/health", headers={"Origin": origin})

    assert response.headers["access-control-allow-origin"] == origin
