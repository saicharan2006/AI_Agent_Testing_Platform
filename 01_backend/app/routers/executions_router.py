from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Agent, TestCase, ExecutionRun, EvaluationResult, User
from app.schemas import ExecutionRequest, ExecutionRunOut, ExecutionRunDetailOut, EvaluationResultOut
from app.auth import get_current_user
from app.engines.dispatcher import execute_test_batch

router = APIRouter(tags=["Test Execution & Evaluation"])


@router.post("/api/v1/executions", response_model=ExecutionRunDetailOut)
async def trigger_execution(
    req: ExecutionRequest,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    agent = db.query(Agent).filter(Agent.id == req.agent_id).first()
    if not agent:
        raise HTTPException(status_code=404, detail="Target agent not found.")

    query = db.query(TestCase)
    if req.test_case_ids:
        cases = query.filter(TestCase.id.in_(req.test_case_ids)).order_by(TestCase.id.asc()).all()
    elif req.suite_ids:
        cases = query.filter(TestCase.suite_id.in_(req.suite_ids)).order_by(TestCase.id.asc()).all()
    else:
        cases = query.order_by(TestCase.id.asc()).all()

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
    )
    return (
        db.query(ExecutionRun)
        .options(joinedload(ExecutionRun.results).joinedload(EvaluationResult.patches))
        .filter(ExecutionRun.id == run.id)
        .first()
    )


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
