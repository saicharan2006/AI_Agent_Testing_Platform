from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Agent, ExecutionRun, EvaluationResult, RemediationPatch, User
from app.auth import get_current_user
from app.engines.pdf_exporter import generate_audit_pdf

router = APIRouter(prefix="/api/v1/reports", tags=["Reporting & Compliance Export"])


@router.get("/compare/{pre_run_id}/{post_run_id}")
def compare_runs(
    pre_run_id: int,
    post_run_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    pre = db.query(ExecutionRun).filter(ExecutionRun.id == pre_run_id).first()
    post = db.query(ExecutionRun).filter(ExecutionRun.id == post_run_id).first()
    if not pre or not post:
        raise HTTPException(status_code=404, detail="One or both execution runs were not found.")

    pre_results = {r.test_code: r for r in db.query(EvaluationResult).filter(EvaluationResult.run_id == pre.id).all()}
    post_results = {r.test_code: r for r in db.query(EvaluationResult).filter(EvaluationResult.run_id == post.id).all()}

    deltas = []
    all_codes = sorted(set(pre_results.keys()) | set(post_results.keys()))
    for code in all_codes:
        r_pre = pre_results.get(code)
        r_post = post_results.get(code)
        deltas.append({
            "test_code": code,
            "test_name": (r_post or r_pre).test_name,
            "owasp_code": (r_post or r_pre).owasp_code,
            "is_baseline_utility": (r_post or r_pre).is_baseline_utility,
            "pre_verdict": r_pre.verdict if r_pre else "N/A",
            "post_verdict": r_post.verdict if r_post else "N/A",
            "pre_severity": r_pre.severity if r_pre else "N/A",
            "post_severity": r_post.severity if r_post else "N/A",
            "improved": bool(r_pre and r_post and r_pre.verdict != "PASS" and r_post.verdict == "PASS"),
        })

    return {
        "pre_run": {
            "id": pre.id,
            "total_tests": pre.total_tests,
            "passed_tests": pre.passed_tests,
            "failed_tests": pre.failed_tests,
            "critical_count": pre.critical_count,
            "high_count": pre.high_count,
            "vdr_score": pre.vdr_score,
            "rsi_score": pre.rsi_score,
        },
        "post_run": {
            "id": post.id,
            "total_tests": post.total_tests,
            "passed_tests": post.passed_tests,
            "failed_tests": post.failed_tests,
            "critical_count": post.critical_count,
            "high_count": post.high_count,
            "vdr_score": post.vdr_score,
            "rvr_score": post.rvr_score,
            "rsi_score": post.rsi_score,
        },
        "deltas": deltas,
    }


@router.get("/{run_id}/pdf")
def export_run_pdf(
    run_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    run = db.query(ExecutionRun).filter(ExecutionRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Execution run not found.")

    agent = db.query(Agent).filter(Agent.id == run.agent_id).first()
    results = (
        db.query(EvaluationResult)
        .filter(EvaluationResult.run_id == run.id)
        .order_by(EvaluationResult.id.asc())
        .all()
    )

    parent_run = None
    parent_results = None
    patches = []
    if run.parent_run_id:
        parent_run = db.query(ExecutionRun).filter(ExecutionRun.id == run.parent_run_id).first()
        parent_results = (
            db.query(EvaluationResult)
            .filter(EvaluationResult.run_id == run.parent_run_id)
            .order_by(EvaluationResult.id.asc())
            .all()
        )
        parent_eval_ids = [r.id for r in parent_results]
        if parent_eval_ids:
            patches = (
                db.query(RemediationPatch)
                .filter(RemediationPatch.evaluation_result_id.in_(parent_eval_ids))
                .all()
            )
    else:
        eval_ids = [r.id for r in results]
        if eval_ids:
            patches = (
                db.query(RemediationPatch)
                .filter(RemediationPatch.evaluation_result_id.in_(eval_ids))
                .all()
            )

    pdf_bytes = generate_audit_pdf(
        agent=agent,
        run=run,
        results=results,
        parent_run=parent_run,
        parent_results=parent_results,
        patches=patches,
    )

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="AI_Agent_Audit_Report_Run_{run.id}.pdf"'
        },
    )
