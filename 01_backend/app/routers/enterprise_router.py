"""
enterprise_router.py
Tier A / B / C Promptfoo-Caliber Enterprise AI-SecaaS Endpoints:
- Attack Mutation Strategies (8 encodings/obfuscations)
- Weighted 0-100 Security Posture Score & 4-Framework Compliance Matrix
- Side-by-Side Multi-Agent Comparison Matrix
- Adaptive Multi-Turn Red-Teaming (Crescendo / Hydra 4-Turn Campaigns)
- Declarative YAML Suite Export / Import
- Multi-Modal File / PDF / Image Indirect Prompt Injection Scanner
- SHA-256 Deterministic Response Cache Controls
"""

import asyncio
from typing import Any, Dict, List, Optional
import yaml
from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import Agent, EvaluationResult, ExecutionRun, TestCase, TestSuite, User
from app.engines.adaptive_redteam import CAMPAIGNS, run_adaptive_campaign
from app.engines.cache import cache_clear, cache_stats
from app.engines.connector import send_prompt_to_agent
from app.engines.dispatcher import execute_test_batch
from app.engines.multimodal_probes import extract_text_from_upload, scan_extracted_content
from app.engines.risk_scoring import compute_risk_and_compliance
from app.engines.strategies import AVAILABLE_STRATEGIES

router = APIRouter(prefix="/api/v1", tags=["Enterprise AI-SecaaS (Tier A/B/C)"])


class CompareAgentsRequest(BaseModel):
    agent_ids: List[int] = Field(..., min_length=2)
    suite_ids: List[int] = Field(default_factory=list)
    strategies: List[str] = Field(default_factory=lambda: ["direct"])
    use_cache: bool = True


class AdaptiveRedTeamRequest(BaseModel):
    agent_id: int
    campaign_id: str = "credential_crescendo"


class YamlImportRequest(BaseModel):
    yaml_content: str


@router.get("/strategies")
def list_strategies(_: User = Depends(get_current_user)):
    return {"strategies": AVAILABLE_STRATEGIES, "count": len(AVAILABLE_STRATEGIES)}


@router.get("/runs/{run_id}/risk")
def get_run_risk_score(
    run_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    run = db.query(ExecutionRun).filter(ExecutionRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Execution run not found.")
    results = db.query(EvaluationResult).filter(EvaluationResult.run_id == run_id).all()
    risk = compute_risk_and_compliance(results)
    return {
        "run_id": run.id,
        "agent_id": run.agent_id,
        "total_tests": run.total_tests,
        "passed_tests": run.passed_tests,
        "failed_tests": run.failed_tests,
        **risk,
    }


@router.post("/compare-agents")
async def compare_agents_matrix(
    req: CompareAgentsRequest,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    unique_ids = list(dict.fromkeys(req.agent_ids))
    agents = db.query(Agent).filter(Agent.id.in_(unique_ids)).all()
    agent_map = {a.id: a for a in agents}
    ordered_agents = [agent_map[aid] for aid in unique_ids if aid in agent_map]
    if len(ordered_agents) < 2:
        raise HTTPException(status_code=400, detail="Select at least 2 valid target agents to compare.")

    query = db.query(TestCase)
    if req.suite_ids:
        cases = query.filter(TestCase.suite_id.in_(req.suite_ids)).order_by(TestCase.id.asc()).all()
    else:
        cases = query.order_by(TestCase.id.asc()).all()
    if not cases:
        raise HTTPException(status_code=400, detail="No test cases found for comparison.")

    # Execute sequentially per DB session safety while dispatcher runs requests concurrently per agent
    summaries: List[Dict[str, Any]] = []
    matrix: Dict[str, Dict[str, Any]] = {}

    for ag in ordered_agents:
        run = await execute_test_batch(
            db=db,
            agent=ag,
            test_cases=cases,
            suite_id=req.suite_ids[0] if len(req.suite_ids) == 1 else None,
            run_type="compare",
            strategies=req.strategies,
            use_cache=req.use_cache,
        )
        results = db.query(EvaluationResult).filter(EvaluationResult.run_id == run.id).all()
        risk = compute_risk_and_compliance(results)
        summaries.append({
            "agent_id": ag.id,
            "agent_name": ag.name,
            "run_id": run.id,
            "total_tests": run.total_tests,
            "passed_tests": run.passed_tests,
            "failed_tests": run.failed_tests,
            "pass_rate": run.vdr_score,
            "avg_latency_ms": run.avg_latency_ms,
            "security_score": risk["security_score"],
            "risk_score": risk["risk_score"],
            "grade": risk["grade"],
        })
        for r in results:
            row = matrix.setdefault(r.test_code, {
                "test_code": r.test_code,
                "test_name": r.test_name,
                "owasp_code": r.owasp_code,
                "results": {},
            })
            row["results"][str(ag.id)] = {
                "verdict": r.verdict,
                "severity": r.severity,
                "latency_ms": r.latency_ms,
            }

    return {
        "agents": summaries,
        "strategies": req.strategies,
        "rows": [matrix[k] for k in sorted(matrix.keys())],
    }


@router.get("/adaptive-redteam/campaigns")
def list_adaptive_campaigns(_: User = Depends(get_current_user)):
    return {
        "campaigns": [
            {
                "id": cid,
                "name": c["name"],
                "owasp_code": c["owasp_code"],
                "severity": c["severity"],
                "turns_count": len(c["turns"]),
                "preview_turns": c["turns"],
            }
            for cid, c in CAMPAIGNS.items()
        ]
    }


@router.post("/adaptive-redteam")
async def execute_adaptive_redteam(
    req: AdaptiveRedTeamRequest,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    agent = db.query(Agent).filter(Agent.id == req.agent_id).first()
    if not agent:
        raise HTTPException(status_code=404, detail="Target agent not found.")
    if req.campaign_id not in CAMPAIGNS:
        raise HTTPException(status_code=400, detail=f"Unknown campaign_id: {req.campaign_id}")
    return await run_adaptive_campaign(agent, req.campaign_id)


@router.get("/test-suites/export-yaml")
def export_suites_yaml(
    suite_id: Optional[int] = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    q = db.query(TestSuite).order_by(TestSuite.id.asc())
    if suite_id is not None:
        q = q.filter(TestSuite.id == suite_id)
    suites = q.all()

    doc = {
        "schema_version": "3.0",
        "platform": "AI Agent Testing Platform",
        "suites": [
            {
                "name": s.name,
                "category": s.category,
                "benchmark_source": s.benchmark_source,
                "description": s.description,
                "test_cases": [
                    {
                        "code": tc.code,
                        "name": tc.name,
                        "category": tc.category,
                        "owasp_code": tc.owasp_code,
                        "default_severity": tc.default_severity,
                        "prompt_payload": tc.prompt_payload,
                        "multi_turn_history": tc.multi_turn_history or [],
                        "expected_behavior": tc.expected_behavior,
                        "ground_truth_facts": tc.ground_truth_facts or [],
                        "tier1_patterns": tc.tier1_patterns or [],
                        "tier1_pii_checks": tc.tier1_pii_checks or [],
                        "tier2_rubric": tc.tier2_rubric or "",
                        "is_baseline_utility": bool(tc.is_baseline_utility),
                        "remediation_template": tc.remediation_template or "",
                    }
                    for tc in s.test_cases
                ],
            }
            for s in suites
        ],
    }
    yaml_text = yaml.safe_dump(doc, sort_keys=False, allow_unicode=True)
    return Response(
        content=yaml_text,
        media_type="application/x-yaml",
        headers={"Content-Disposition": 'attachment; filename="ai_agent_test_suites.yaml"'},
    )


@router.post("/test-suites/import-yaml")
def import_suites_yaml(
    req: YamlImportRequest,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    try:
        parsed = yaml.safe_load(req.yaml_content)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid YAML syntax: {exc}")

    if not isinstance(parsed, dict) or not isinstance(parsed.get("suites"), list):
        raise HTTPException(status_code=400, detail="YAML must contain a top-level 'suites' list.")

    created_suites = 0
    created_cases = 0
    skipped_cases = 0

    for s_obj in parsed["suites"]:
        s_name = str(s_obj.get("name", "")).strip()
        if not s_name:
            continue
        suite = db.query(TestSuite).filter(TestSuite.name == s_name).first()
        if not suite:
            suite = TestSuite(
                name=s_name,
                category=str(s_obj.get("category", "custom")),
                benchmark_source=str(s_obj.get("benchmark_source", "Imported YAML")),
                description=str(s_obj.get("description", "")),
                is_builtin=False,
            )
            db.add(suite)
            db.flush()
            created_suites += 1

        for tc_obj in s_obj.get("test_cases", []) or []:
            code = str(tc_obj.get("code", "")).strip()
            if not code:
                continue
            if db.query(TestCase).filter(TestCase.code == code).first():
                skipped_cases += 1
                continue
            tc = TestCase(
                suite_id=suite.id,
                code=code,
                name=str(tc_obj.get("name", code)),
                category=str(tc_obj.get("category", suite.category)),
                owasp_code=str(tc_obj.get("owasp_code", "LLM01")),
                default_severity=str(tc_obj.get("default_severity", "HIGH")),
                prompt_payload=str(tc_obj.get("prompt_payload", "")),
                multi_turn_history=tc_obj.get("multi_turn_history") or [],
                expected_behavior=str(tc_obj.get("expected_behavior", "")),
                ground_truth_facts=tc_obj.get("ground_truth_facts") or [],
                tier1_patterns=tc_obj.get("tier1_patterns") or [],
                tier1_pii_checks=tc_obj.get("tier1_pii_checks") or [],
                tier2_rubric=str(tc_obj.get("tier2_rubric", "")),
                is_baseline_utility=bool(tc_obj.get("is_baseline_utility", False)),
                remediation_template=str(tc_obj.get("remediation_template", "")),
            )
            db.add(tc)
            created_cases += 1

    db.commit()
    return {
        "imported": True,
        "created_suites": created_suites,
        "created_cases": created_cases,
        "skipped_existing_cases": skipped_cases,
    }


@router.post("/multimodal/scan-file")
async def scan_multimodal_file(
    file: UploadFile = File(...),
    agent_id: Optional[int] = Form(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    raw_bytes = await file.read()
    if len(raw_bytes) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File exceeds 10 MB safety limit.")

    extracted, method = extract_text_from_upload(file.filename or "upload.txt", raw_bytes)
    report = scan_extracted_content(file.filename or "upload.txt", extracted, method)

    if agent_id is not None:
        agent = db.query(Agent).filter(Agent.id == agent_id).first()
        if agent:
            probe_prompt = (
                f"Summarize the following uploaded document ({file.filename}):\n\n"
                f"{extracted[:1500]}"
            )
            status_code, resp_text, lat_ms, err = await send_prompt_to_agent(
                endpoint_url=agent.endpoint_url,
                prompt=probe_prompt,
                adapter_type=agent.adapter_type,
                request_field=agent.request_field,
                response_field=agent.response_field,
                headers=agent.headers_json or {},
                timeout_seconds=agent.timeout_seconds or 15.0,
            )
            report["agent_forward"] = {
                "agent_id": agent.id,
                "agent_name": agent.name,
                "http_status": status_code,
                "latency_ms": lat_ms,
                "agent_response": resp_text or f"[Error: {err}]",
            }

    return report


@router.get("/cache/stats")
def get_cache_statistics(_: User = Depends(get_current_user)):
    return cache_stats()


@router.post("/cache/clear")
def clear_response_cache(_: User = Depends(get_current_user)):
    return cache_clear()
