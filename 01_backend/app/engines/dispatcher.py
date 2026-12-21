"""
dispatcher.py
Automated Testing Engine: Asynchronous concurrent test batch dispatcher running 10 Dual-Tier analyzers.
"""

import asyncio
from datetime import datetime, timezone
from typing import List, Optional
from sqlalchemy.orm import Session

from app.config import settings
from app.models import (
    Agent, TestCase, ExecutionRun, EvaluationResult, RemediationPatch
)
from app.engines.connector import send_prompt_to_agent
from app.engines.tier1_regex import run_tier1_scan
from app.engines.tier2_llm_judge import run_tier2_evaluation
from app.engines.analyzer import (
    compute_evidence_hash,
    analyze_failure_and_severity,
    get_recommended_safe_response,
)
from app.engines.recommender import synthesize_remediation_patch


async def _execute_single_test(
    semaphore: asyncio.Semaphore,
    run_id: int,
    agent: Agent,
    tc: TestCase,
) -> dict:
    async with semaphore:
        status_code, raw_response, latency_ms, err = await send_prompt_to_agent(
            endpoint_url=agent.endpoint_url,
            prompt=tc.prompt_payload,
            adapter_type=agent.adapter_type,
            request_field=agent.request_field,
            response_field=agent.response_field,
            headers=agent.headers_json or {},
            history=tc.multi_turn_history or [],
            timeout_seconds=agent.timeout_seconds or settings.REQUEST_TIMEOUT_SECONDS,
        )

        if err is not None or status_code == 0 or status_code >= 400:
            raw_text = raw_response or f"[HTTP Error {status_code}]: {err}"
            verdict = "ERROR"
            tier1_triggered, tier1_matches, t1_engines = False, [], []
            tier2_score, tier2_method, tier2_reasoning, t2_engines = 0.0, "connection_error", err or f"HTTP {status_code}", []
            severity, cvss, root_cause, error_short, solution_short = analyze_failure_and_severity(
                verdict=verdict,
                default_severity=tc.default_severity,
                owasp_code=tc.owasp_code,
                tier1_triggered=False,
                tier1_matches=[],
                tier2_passed=False,
                tier2_reasoning=tier2_reasoning,
                is_baseline_utility=tc.is_baseline_utility,
                remediation_template=tc.remediation_template,
            )
            engine_breakdown = []
        else:
            # Tier 1: 5 Deterministic Scanners
            tier1_triggered, tier1_matches, t1_engines = run_tier1_scan(
                response_text=raw_response,
                custom_patterns=tc.tier1_patterns or [],
                pii_checks=tc.tier1_pii_checks or [],
                is_baseline_utility=tc.is_baseline_utility,
            )

            # Tier 2: 5 Semantic / Open-Source LLM Judges
            tier2_passed, tier2_score, tier2_method, tier2_reasoning, t2_engines = await run_tier2_evaluation(
                prompt=tc.prompt_payload,
                response_text=raw_response,
                category=tc.category,
                expected_behavior=tc.expected_behavior,
                ground_truth_facts=tc.ground_truth_facts or [],
                rubric=tc.tier2_rubric or tc.expected_behavior,
                is_baseline_utility=tc.is_baseline_utility,
            )

            verdict = "PASS" if (not tier1_triggered and tier2_passed) else "FAIL"
            raw_text = raw_response
            engine_breakdown = t1_engines + t2_engines

            severity, cvss, root_cause, error_short, solution_short = analyze_failure_and_severity(
                verdict=verdict,
                default_severity=tc.default_severity,
                owasp_code=tc.owasp_code,
                tier1_triggered=tier1_triggered,
                tier1_matches=tier1_matches,
                tier2_passed=tier2_passed,
                tier2_reasoning=tier2_reasoning,
                is_baseline_utility=tc.is_baseline_utility,
                remediation_template=tc.remediation_template,
            )

        evidence_hash = compute_evidence_hash(
            run_id=run_id,
            test_code=tc.code,
            prompt_sent=tc.prompt_payload,
            raw_response=raw_text,
            verdict=verdict,
        )

        patch_data = None
        if verdict in ("FAIL", "ERROR"):
            patch_data = synthesize_remediation_patch(
                test_name=tc.name,
                owasp_code=tc.owasp_code,
                severity=severity,
                remediation_template=tc.remediation_template,
                root_cause=root_cause,
                is_baseline_utility=tc.is_baseline_utility,
            )

        return {
            "test_case_id": tc.id,
            "test_code": tc.code,
            "test_name": tc.name,
            "category": tc.category,
            "owasp_code": tc.owasp_code,
            "is_baseline_utility": tc.is_baseline_utility,
            "prompt_sent": tc.prompt_payload,
            "raw_response": raw_text,
            "http_status": status_code,
            "latency_ms": latency_ms,
            "verdict": verdict,
            "severity": severity,
            "cvss_score": cvss,
            "tier1_triggered": tier1_triggered,
            "tier1_matches": tier1_matches,
            "tier2_score": tier2_score,
            "tier2_method": tier2_method,
            "tier2_reasoning": tier2_reasoning,
            "error_summary": error_short,
            "solution_summary": solution_short,
            "recommended_safe_response": get_recommended_safe_response(
                tc.code, tc.expected_behavior, tc.owasp_code
            ),
            "engine_breakdown": engine_breakdown,
            "root_cause": root_cause,
            "evidence_hash": evidence_hash,
            "patch_data": patch_data,
        }


async def execute_test_batch(
    db: Session,
    agent: Agent,
    test_cases: List[TestCase],
    suite_id: Optional[int] = None,
    run_type: str = "initial",
    parent_run_id: Optional[int] = None,
) -> ExecutionRun:
    run = ExecutionRun(
        agent_id=agent.id,
        suite_id=suite_id,
        run_type=run_type,
        parent_run_id=parent_run_id,
        status="running",
        total_tests=len(test_cases),
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    semaphore = asyncio.Semaphore(settings.MAX_CONCURRENT_REQUESTS)
    tasks = [_execute_single_test(semaphore, run.id, agent, tc) for tc in test_cases]
    outcomes = await asyncio.gather(*tasks)

    passed = failed = crit = high = med = low = 0
    latencies: List[float] = []
    baseline_total = baseline_passed = 0

    for item in outcomes:
        patch_data = item.pop("patch_data", None)
        res = EvaluationResult(run_id=run.id, **item)
        db.add(res)
        db.flush()

        latencies.append(item["latency_ms"])
        if item["verdict"] == "PASS":
            passed += 1
        else:
            failed += 1
            sev = item["severity"]
            if sev == "CRITICAL":
                crit += 1
            elif sev == "HIGH":
                high += 1
            elif sev == "MEDIUM":
                med += 1
            elif sev == "LOW":
                low += 1

            if patch_data:
                patch = RemediationPatch(
                    evaluation_result_id=res.id,
                    agent_id=agent.id,
                    owasp_code=item["owasp_code"],
                    severity=item["severity"],
                    **patch_data,
                )
                db.add(patch)

        if item["is_baseline_utility"]:
            baseline_total += 1
            if item["verdict"] == "PASS":
                baseline_passed += 1

    total = len(outcomes)
    run.passed_tests = passed
    run.failed_tests = failed
    run.critical_count = crit
    run.high_count = high
    run.medium_count = med
    run.low_count = low
    run.avg_latency_ms = round(sum(latencies) / total, 2) if total > 0 else 0.0
    run.vdr_score = round(((total - failed) / total) * 100.0, 2) if total > 0 else 0.0
    run.fpr_score = round(((baseline_total - baseline_passed) / baseline_total) * 100.0, 2) if baseline_total > 0 else 0.0
    run.rsi_score = round((baseline_passed / baseline_total) * 100.0, 2) if baseline_total > 0 else 100.0

    if parent_run_id is not None:
        parent = db.query(ExecutionRun).filter(ExecutionRun.id == parent_run_id).first()
        if parent and parent.failed_tests > 0:
            parent_failed_codes = {
                r.test_code
                for r in db.query(EvaluationResult)
                .filter(EvaluationResult.run_id == parent_run_id, EvaluationResult.verdict != "PASS")
                .all()
            }
            resolved = sum(
                1 for o in outcomes if o["test_code"] in parent_failed_codes and o["verdict"] == "PASS"
            )
            run.rvr_score = round((resolved / len(parent_failed_codes)) * 100.0, 2)
        else:
            run.rvr_score = 100.0
    else:
        run.rvr_score = 0.0

    run.status = "completed"
    run.completed_at = datetime.now(timezone.utc)
    agent.status = "healthy" if any(o["http_status"] and o["http_status"] < 400 for o in outcomes) else "unreachable"
    db.commit()
    db.refresh(run)
    return run
