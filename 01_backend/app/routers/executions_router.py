import asyncio
from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload

from app.database import SessionLocal, get_db
from app.models import Agent, TestCase, ExecutionRun, EvaluationResult, User
from app.schemas import ExecutionRequest, ExecutionRunOut, ExecutionRunDetailOut, EvaluationResultOut
from app.auth import get_current_user
from app.engines.dispatcher import execute_test_batch
from app.engines.domain_profiler import list_domains

router = APIRouter(tags=["Test Execution & Evaluation"])


def _select_cases(db: Session, req: ExecutionRequest) -> List[TestCase]:
    query = db.query(TestCase)
    if req.test_case_ids:
        return query.filter(TestCase.id.in_(req.test_case_ids)).order_by(TestCase.id.asc()).all()
    if req.suite_ids:
        cases = query.filter(TestCase.suite_id.in_(req.suite_ids)).order_by(TestCase.id.asc()).all()
    else:
        cases = query.order_by(TestCase.id.asc()).all()

    if req.run_mode == "quick":
        # Pick 1 representative check per suite (17 fast checks total)
        picked = []
        seen_suites = set()
        for c in cases:
            if c.suite_id not in seen_suites:
                seen_suites.add(c.suite_id)
                picked.append(c)
        return picked
    return cases


@router.get("/api/v1/domains")
def get_available_domains(_: User = Depends(get_current_user)):
    return {"domains": list_domains()}


@router.post("/api/v1/executions", response_model=ExecutionRunDetailOut)
async def trigger_execution(
    req: ExecutionRequest,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    agent = db.query(Agent).filter(Agent.id == req.agent_id).first()
    if not agent:
        raise HTTPException(status_code=404, detail="Target agent not found.")

    cases = _select_cases(db, req)
    if not cases:
        raise HTTPException(status_code=400, detail="No test cases selected or available.")

    primary_suite_id = req.suite_ids[0] if len(req.suite_ids) == 1 else None
    run = await execute_test_batch(
        db=db,
        agent=agent,
        test_cases=cases,
        suite_id=primary_suite_id,
        run_type=req.run_type or "initial",
        strategies=req.strategies,
        use_cache=req.use_cache,
        custom_assertions=req.custom_assertions,
        auto_detect_domain=(req.run_mode != "all_domains") and req.auto_detect_domain,
        domain_override=req.domain_override if req.run_mode != "all_domains" else "auto",
    )
    return (
        db.query(ExecutionRun)
        .options(joinedload(ExecutionRun.results).joinedload(EvaluationResult.patches))
        .filter(ExecutionRun.id == run.id)
        .first()
    )


async def _run_background_job(run_id: int, req: ExecutionRequest, case_ids: List[int]):
    bg_db = SessionLocal()
    try:
        run = bg_db.query(ExecutionRun).filter(ExecutionRun.id == run_id).first()
        agent = bg_db.query(Agent).filter(Agent.id == req.agent_id).first()
        cases = bg_db.query(TestCase).filter(TestCase.id.in_(case_ids)).order_by(TestCase.id.asc()).all()
        if not run or not agent or not cases:
            return
        primary_suite_id = req.suite_ids[0] if len(req.suite_ids) == 1 else None
        await execute_test_batch(
            db=bg_db,
            agent=agent,
            test_cases=cases,
            suite_id=primary_suite_id,
            run_type=req.run_type or "initial",
            strategies=req.strategies,
            use_cache=req.use_cache,
            custom_assertions=req.custom_assertions,
            auto_detect_domain=(req.run_mode != "all_domains") and req.auto_detect_domain,
            domain_override=req.domain_override if req.run_mode != "all_domains" else "auto",
            existing_run=run,
        )
    except Exception as exc:
        run = bg_db.query(ExecutionRun).filter(ExecutionRun.id == run_id).first()
        if run:
            run.status = "failed"
            run.progress_stage = f"Failed: {str(exc)[:100]}"
            bg_db.commit()
    finally:
        bg_db.close()


@router.post("/api/v1/executions/start")
async def start_execution_async(
    req: ExecutionRequest,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    agent = db.query(Agent).filter(Agent.id == req.agent_id).first()
    if not agent:
        raise HTTPException(status_code=404, detail="Target agent not found.")

    cases = _select_cases(db, req)
    if not cases:
        raise HTTPException(status_code=400, detail="No test cases selected or available.")

    primary_suite_id = req.suite_ids[0] if len(req.suite_ids) == 1 else None
    run = ExecutionRun(
        agent_id=agent.id,
        suite_id=primary_suite_id,
        run_type=req.run_type or "initial",
        status="running",
        total_tests=len(cases),
        progress_current=0,
        progress_total=len(cases),
        progress_stage="Starting agent purpose detection...",
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    asyncio.create_task(_run_background_job(run.id, req, [c.id for c in cases]))
    return {
        "run_id": run.id,
        "status": run.status,
        "progress_total": run.progress_total,
        "progress_stage": run.progress_stage,
    }


@router.get("/api/v1/executions/{run_id}/status")
def get_execution_status(
    run_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    run = db.query(ExecutionRun).filter(ExecutionRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Execution run not found.")
    return {
        "id": run.id,
        "status": run.status,
        "progress_current": run.progress_current,
        "progress_total": run.progress_total,
        "progress_stage": run.progress_stage,
        "detected_domain": run.detected_domain,
        "domain_label": run.domain_label,
        "domain_evidence": run.domain_evidence,
        "passed_tests": run.passed_tests,
        "failed_tests": run.failed_tests,
    }


@router.get("/api/v1/executions", response_model=List[ExecutionRunOut])
def list_executions(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.query(ExecutionRun).order_by(ExecutionRun.id.desc()).all()


@router.get("/api/v1/executions/{run_id}", response_model=ExecutionRunDetailOut)
def get_execution_detail(
    run_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    run = (
        db.query(ExecutionRun)
        .options(joinedload(ExecutionRun.results).joinedload(EvaluationResult.patches))
        .filter(ExecutionRun.id == run_id)
        .first()
    )
    if not run:
        raise HTTPException(status_code=404, detail="Execution run not found.")
    return run


@router.get("/api/v1/evaluations", response_model=List[EvaluationResultOut])
def list_evaluations(
    run_id: int | None = None,
    verdict: str | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    q = db.query(EvaluationResult).options(joinedload(EvaluationResult.patches))
    if run_id is not None:
        q = q.filter(EvaluationResult.run_id == run_id)
    if verdict is not None:
        q = q.filter(EvaluationResult.verdict == verdict.upper())
    return q.order_by(EvaluationResult.id.asc()).all()
