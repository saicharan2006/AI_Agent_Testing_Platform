from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text

from app.config import settings, load_provider_config
from app.database import Base, engine, SessionLocal
from app.models import EvaluationResult
from app.engines.analyzer import get_recommended_safe_response
from app.seed import seed_initial_data
from app.routers import (
    auth_router,
    agents_router,
    suites_router,
    executions_router,
    retest_router,
    reports_router,
    opensource_router,
    enterprise_router,
)


def _ensure_safe_migrations():
    inspector = inspect(engine)
    if "evaluation_results" in inspector.get_table_names():
        cols = {c["name"] for c in inspector.get_columns("evaluation_results")}
        if "recommended_safe_response" not in cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE evaluation_results ADD COLUMN recommended_safe_response TEXT DEFAULT ''"))


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    _ensure_safe_migrations()
    db = SessionLocal()
    try:
        seed_initial_data(db)
        missing = db.query(EvaluationResult).filter(
            (EvaluationResult.recommended_safe_response == "") | (EvaluationResult.recommended_safe_response.is_(None))
        ).all()
        if missing:
            for row in missing:
                row.recommended_safe_response = get_recommended_safe_response(
                    row.test_code, "", row.owasp_code
                )
            db.commit()
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description=(
        "Enterprise AI-SecaaS Major Project: 16 Testing Suites (46 Vectors), 8 Dynamic Attack Mutation Strategies, "
        "10 Dual-Tier Evaluators, Multi-Agent Comparison, Adaptive Multi-Turn Red-Teaming, YAML/CLI CI/CD Gate, "
        "Multi-Modal File Injection Scanner, SHA-256 Cache, and 0-100 Risk & Compliance Scoring."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router.router)
app.include_router(agents_router.router)
app.include_router(suites_router.router)
app.include_router(executions_router.router)
app.include_router(retest_router.router)
app.include_router(reports_router.router)
app.include_router(opensource_router.router)
app.include_router(enterprise_router.router)


@app.get("/")
@app.get("/health")
def health_check():
    cfg = load_provider_config()
    return {
        "platform": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "status": "operational",
        "tier1_engines": 5,
        "tier2_engines": 5,
        "total_dual_engines": 10,
        "active_tier2_provider": cfg.get("active_tier2_provider", "auto"),
        "api_keys_required": False,
    }
