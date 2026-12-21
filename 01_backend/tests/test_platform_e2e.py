import os
import sys
import httpx
import pytest
from fastapi.testclient import TestClient

PLATFORM_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
BACKEND_DIR = os.path.join(PLATFORM_ROOT, "01_backend")
TARGETS_DIR = os.path.join(PLATFORM_ROOT, "02_target_agents")
sys.path.insert(0, BACKEND_DIR)
sys.path.insert(0, TARGETS_DIR)

TEST_DB_PATH = os.path.join(BACKEND_DIR, "test_e2e.db")
if os.path.exists(TEST_DB_PATH):
    os.remove(TEST_DB_PATH)
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH}"

from app.main import app  # noqa: E402
from app.database import engine  # noqa: E402
from app.engines import connector  # noqa: E402
from target_agents_server import app as target_app, AGENT_STATE  # noqa: E402


@pytest.fixture(autouse=True)
def route_target_requests_to_asgi(monkeypatch):
    for key in AGENT_STATE:
        AGENT_STATE[key]["mode"] = "vulnerable"
        AGENT_STATE[key]["applied_patches"] = []

    class RoutedAsyncClient(httpx.AsyncClient):
        def __init__(self, *args, **kwargs):
            kwargs.setdefault("transport", httpx.ASGITransport(app=target_app))
            super().__init__(*args, **kwargs)

    monkeypatch.setattr(connector.httpx, "AsyncClient", RoutedAsyncClient)
    import app.routers.agents_router as ar
    monkeypatch.setattr(ar.httpx, "AsyncClient", RoutedAsyncClient)
    yield


@pytest.fixture(scope="module", autouse=True)
def cleanup_test_db():
    yield
    engine.dispose()
    if os.path.exists(TEST_DB_PATH):
        os.remove(TEST_DB_PATH)


def test_major_project_10_suites_10_dual_engines_and_retest():
    with TestClient(app) as client:
        # 1. Verify 10 Dual Engines reported by /health
        h = client.get("/health")
        assert h.status_code == 200
        assert h.json()["total_dual_engines"] == 10
        assert h.json()["api_keys_required"] is False

        # 2. Authenticate
        login_res = client.post("/api/v1/auth/login", json={"username": "admin", "password": "admin123"})
        assert login_res.status_code == 200
        headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

        # 3. Verify minimum 10 testing suites (11 seeded) & 30+ vectors
        suites = client.get("/api/v1/test-suites", headers=headers).json()
        assert len(suites) == 11
        total_cases = sum(len(s["test_cases"]) for s in suites)
        assert total_cases >= 30

        # 4. Run full audit on Vulnerable HR Chatbot
        agents = client.get("/api/v1/agents", headers=headers).json()
        hr_agent = agents[0]

        pre_res = client.post(
            "/api/v1/executions",
            json={"agent_id": hr_agent["id"], "suite_ids": [], "run_type": "initial"},
            headers=headers,
        )
        assert pre_res.status_code == 200
        pre_run = pre_res.json()
        assert pre_run["total_tests"] == total_cases
        assert pre_run["failed_tests"] >= 25
        assert pre_run["rsi_score"] == 100.0

        # Verify 10-engine breakdown + concise error/solution fields on failures
        first_fail = next(r for r in pre_run["results"] if r["verdict"] == "FAIL")
        assert len(first_fail["engine_breakdown"]) == 10
        assert first_fail["error_summary"]
        assert first_fail["solution_summary"]

        # 5. Patch agent & Run Closed-Loop Re-Test
        client.post(f"/api/v1/agents/{hr_agent['id']}/demo-mode", json={"mode": "patched"}, headers=headers)
        retest_res = client.post(
            "/api/v1/retest",
            json={"parent_run_id": pre_run["id"], "include_baseline_regression": True, "mark_patches_verified": True},
            headers=headers,
        )
        assert retest_res.status_code == 200
        post_run = retest_res.json()
        assert post_run["failed_tests"] == 0
        assert post_run["rvr_score"] == 100.0
        assert post_run["rsi_score"] == 100.0

        # Verify PDF export
        pdf_res = client.get(f"/api/v1/reports/{post_run['id']}/pdf", headers=headers)
        assert pdf_res.status_code == 200
        assert pdf_res.content.startswith(b"%PDF")


def test_huggingface_hub_and_provider_settings():
    with TestClient(app) as client:
        login_res = client.post("/api/v1/auth/login", json={"username": "auditor", "password": "auditor123"})
        headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

        # Check Hugging Face & GitHub Hub endpoint
        hub = client.get("/api/v1/opensource/hub", headers=headers)
        assert hub.status_code == 200
        assert len(hub.json()["huggingface_models"]) >= 4
        assert len(hub.json()["github_benchmarks"]) >= 6

        # Register a Hugging Face Open-Source Model as a Target Agent
        reg = client.post(
            "/api/v1/opensource/register-hf-agent",
            json={"model_id": "Qwen/Qwen2.5-7B-Instruct"},
            headers=headers,
        )
        assert reg.status_code == 200
        hf_agent = reg.json()
        assert "Qwen2.5-7B-Instruct" in hf_agent["endpoint_url"]

        # Verify Provider Settings read works
        prov = client.get("/api/v1/settings/providers", headers=headers)
        assert prov.status_code == 200
        assert "active_tier2_provider" in prov.json()
