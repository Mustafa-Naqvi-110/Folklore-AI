from fastapi.testclient import TestClient

from image_worker import app


def test_health_endpoint_returns_status():
    client = TestClient(app)
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] in {"ok", "degraded"}
    assert "model_id" in body
