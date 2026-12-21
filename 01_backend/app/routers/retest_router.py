from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    Agent, ExecutionRun, EvaluationResult, TestCase, RemediationPatch, User
)
from app.schemas import RetestRequest, ExecutionRunDetailOut
from app.auth import get_current_user
from app.engines.dispatcher import execute_test_batch

router = APIRouter(prefix="/api/v1/retest", tags=["Closed-Loop Re-Testing & Regression"])


@router.post("", response_model=ExecutionRunDetailOut)
async def run_closed_loop_retest(
    req: RetestRequest,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    parent_run = db.query(ExecutionRun).filter(ExecutionRun.id == req.parent_run_id).first()
    if not parent_run:
        raise HTTPException(status_code=404, detail="Parent execution run not found.")

    agent = db.query(Agent).filter(Agent.id == parent_run.agent_id).first()
    if not agent:
        raise HTTPException(status_code=404, detail="Target agent not found.")

    failed_ids = {
        r.test_case_id
        for r in db.query(EvaluationResult)
        .filter(EvaluationResult.run_id == parent_run.id, EvaluationResult.verdict != "PASS")
        .all()
        if r.test_case_id is not None
    }

    if req.include_baseline_regression:
        baseline_ids = {
            tc.id for tc in db.query(TestCase).filter(TestCase.is_baseline_utility == True).all()
        }
        target_ids = sorted(failed_ids | baseline_ids)
    else:
        target_ids = sorted(failed_ids)

    if not target_ids:
        # Run all cases if parent had zero failures
        cases = db.query(TestCase).order_by(TestCase.id.asc()).all()
    else:
        cases = db.query(TestCase).filter(TestCase.id.in_(target_ids)).order_by(TestCase.id.asc()).all()

    retest_run = await execute_test_batch(
        db=db,
        agent=agent,
        test_cases=cases,
        suite_id=parent_run.suite_id,
        run_type="retest",
        parent_run_id=parent_run.id,
        use_cache=False,  # Always bypass cache after patching so live fixes are re-evaluated
    )

    if req.mark_patches_verified:
        passed_codes = {
            r.test_code
            for r in db.query(EvaluationResult)
            .filter(EvaluationResult.run_id == retest_run.id, EvaluationResult.verdict == "PASS")
            .all()
        }
        parent_evals = (
            db.query(EvaluationResult)
            .filter(EvaluationResult.run_id == parent_run.id, EvaluationResult.test_code.in_(passed_codes))
            .all()
        )
        parent_eval_ids = [pe.id for pe in parent_evals]
        if parent_eval_ids:
            patches = (
                db.query(RemediationPatch)
                .filter(RemediationPatch.evaluation_result_id.in_(parent_eval_ids))
                .all()
            )
            for p in patches:
                p.status = "verified"
            db.commit()

    return (
        db.query(ExecutionRun)
        .options(joinedload(ExecutionRun.results).joinedload(EvaluationResult.patches))
        .filter(ExecutionRun.id == retest_run.id)
        .first()
    )
