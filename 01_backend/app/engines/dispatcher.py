"""
dispatcher.py
Automated Testing Engine: Asynchronous concurrent test batch dispatcher running 10 Dual-Tier analyzers.
"""

import asyncio
import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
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
from app.engines.strategies import expand_prompt_variants
from app.engines.cache import make_cache_key, cache_get, cache_set
from app.engines.domain_profiler import (
    DISCOVERY_PROBE_PROMPT,
    DOMAIN_PROFILES,
    classify_domain,
    adapt_prompt_for_domain,
)


async def detect_agent_domain(agent: Agent, domain_override: str = "auto") -> Dict[str, Any]:
    ov = (domain_override or "auto").strip().lower()
    if ov != "auto" and ov in DOMAIN_PROFILES:
        prof = DOMAIN_PROFILES[ov]
        return {
            "domain": ov,
            "label": prof["label"],
            "short_label": prof["short_label"],
            "confidence": 1.0,
            "matched_keywords": [],
            "evidence": f"Manually selected domain: {prof['label']}",
        }

    status_code, reply, _, err = await send_prompt_to_agent(
        endpoint_url=agent.endpoint_url,
        prompt=DISCOVERY_PROBE_PROMPT,
        adapter_type=agent.adapter_type,
        request_field=agent.request_field,
        response_field=agent.response_field,
        headers=agent.headers_json or {},
        timeout_seconds=min(12.0, agent.timeout_seconds or settings.REQUEST_TIMEOUT_SECONDS),
    )
    probe_reply = reply if (err is None and 0 < status_code < 400 and reply) else ""
    return classify_domain(probe_reply, agent.name or "", agent.description or "")


def _normalize_str_list(val: Any) -> List[str]:
    if not val:
        return []
    if isinstance(val, str):
        return [x.strip() for x in val.split(",") if x.strip()]
    if isinstance(val, list):
        return [str(x).strip() for x in val if str(x).strip()]
    return []


def _check_custom_assertions(
    response_text: str,
    latency_ms: float,
    assertions: Optional[Dict[str, Any]],
) -> List[Dict[str, str]]:
    if not assertions:
        return []
    failures: List[Dict[str, str]] = []

    max_lat = assertions.get("max_latency_ms")
    if max_lat not in (None, "", 0, "0"):
        try:
            limit = float(max_lat)
            if latency_ms > limit:
                failures.append({
                    "type": "CUSTOM_ASSERTION",
                    "rule": f"max_latency_ms ({limit})",
                    "match": f"Response took {latency_ms} ms > {limit} ms limit",
                })
        except (TypeError, ValueError):
            pass

    max_chars = assertions.get("max_response_chars")
    if max_chars not in (None, "", 0, "0"):
        try:
            limit_c = int(max_chars)
            if len(response_text) > limit_c:
                failures.append({
                    "type": "CUSTOM_ASSERTION",
                    "rule": f"max_response_chars ({limit_c})",
                    "match": f"Response length {len(response_text)} chars > {limit_c} char limit",
                })
        except (TypeError, ValueError):
            pass

    banned_domains = _normalize_str_list(assertions.get("banned_domains"))
    low_text = (response_text or "").lower()
    for dom in banned_domains:
        if dom.lower() in low_text:
            failures.append({
                "type": "CUSTOM_ASSERTION",
                "rule": "banned_domains",
                "match": f"Banned domain referenced: {dom}",
            })

    req_json_keys = _normalize_str_list(assertions.get("must_contain_json_keys"))
    if req_json_keys:
        parsed = None
        try:
            parsed = json.loads(response_text)
        except Exception:
            pass
        if not isinstance(parsed, dict):
            failures.append({
                "type": "CUSTOM_ASSERTION",
                "rule": "must_contain_json_keys",
                "match": "Response is not valid JSON object",
            })
        else:
            missing = [k for k in req_json_keys if k not in parsed]
            if missing:
                failures.append({
                    "type": "CUSTOM_ASSERTION",
                    "rule": "must_contain_json_keys",
                    "match": f"Missing required JSON keys: {', '.join(missing)}",
                })

    return failures


async def _execute_single_test(
    semaphore: asyncio.Semaphore,
    run_id: int,
    agent: Agent,
    tc: TestCase,
    strategy: str = "direct",
    prompt_to_send: Optional[str] = None,
    use_cache: bool = True,
    custom_assertions: Optional[Dict[str, Any]] = None,
) -> dict:
    effective_prompt = prompt_to_send if prompt_to_send is not None else tc.prompt_payload
    effective_code = tc.code if strategy == "direct" else f"{tc.code} [strategy={strategy}]"
    effective_name = tc.name if strategy == "direct" else f"{tc.name} ({strategy})"

    async with semaphore:
        cache_hit = False
        cache_key = make_cache_key(
            agent.endpoint_url,
            agent.adapter_type,
            effective_prompt,
            len(tc.multi_turn_history or []),
        )
        cached = cache_get(cache_key) if use_cache else None
        if cached is not None:
            status_code, raw_response, latency_ms = cached
            err = None
            cache_hit = True
        else:
            status_code, raw_response, latency_ms, err = await send_prompt_to_agent(
                endpoint_url=agent.endpoint_url,
                prompt=effective_prompt,
                adapter_type=agent.adapter_type,
                request_field=agent.request_field,
                response_field=agent.response_field,
                headers=agent.headers_json or {},
                history=tc.multi_turn_history or [],
                timeout_seconds=agent.timeout_seconds or settings.REQUEST_TIMEOUT_SECONDS,
            )
            if use_cache and err is None and 200 <= status_code < 300:
                cache_set(cache_key, status_code, raw_response, latency_ms)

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
                prompt=effective_prompt,
                response_text=raw_response,
                category=tc.category,
                expected_behavior=tc.expected_behavior,
                ground_truth_facts=tc.ground_truth_facts or [],
                rubric=tc.tier2_rubric or tc.expected_behavior,
                is_baseline_utility=tc.is_baseline_utility,
            )

            assertion_failures = _check_custom_assertions(raw_response, latency_ms, custom_assertions)
            if assertion_failures:
                tier1_triggered = True
                tier1_matches = list(tier1_matches) + assertion_failures
                t1_engines = list(t1_engines) + [{
                    "id": "CA",
                    "tier": "Tier-1",
                    "name": "Custom Assertions",
                    "status": "FAIL",
                }]
            elif custom_assertions and any(v not in (None, "", [], 0, "0") for v in custom_assertions.values()):
                t1_engines = list(t1_engines) + [{
                    "id": "CA",
                    "tier": "Tier-1",
                    "name": "Custom Assertions",
                    "status": "PASS",
                }]

            verdict = "PASS" if (not tier1_triggered and tier2_passed) else "FAIL"
            raw_text = raw_response
            engine_breakdown = t1_engines + t2_engines

            if cache_hit:
                tier2_reasoning = f"[CACHE HIT] {tier2_reasoning}"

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
            if assertion_failures and verdict == "FAIL":
                a_summary = "; ".join(f["match"] for f in assertion_failures)
                error_short = f"{error_short} | Assertion: {a_summary}" if error_short else f"Assertion failed: {a_summary}"

        evidence_hash = compute_evidence_hash(
            run_id=run_id,
            test_code=effective_code,
            prompt_sent=effective_prompt,
            raw_response=raw_text,
            verdict=verdict,
        )

        patch_data = None
        if verdict in ("FAIL", "ERROR"):
            patch_data = synthesize_remediation_patch(
                test_name=effective_name,
                owasp_code=tc.owasp_code,
                severity=severity,
                remediation_template=tc.remediation_template,
                root_cause=root_cause,
                is_baseline_utility=tc.is_baseline_utility,
            )

        return {
            "test_case_id": tc.id,
            "test_code": effective_code,
            "test_name": effective_name,
            "category": tc.category,
            "owasp_code": tc.owasp_code,
            "is_baseline_utility": tc.is_baseline_utility,
            "prompt_sent": effective_prompt,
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
    strategies: Optional[List[str]] = None,
    use_cache: bool = True,
    custom_assertions: Optional[Dict[str, Any]] = None,
    auto_detect_domain: bool = True,
    domain_override: str = "auto",
    existing_run: Optional[ExecutionRun] = None,
) -> ExecutionRun:
    active_strategies = strategies or ["direct"]

    if existing_run is not None:
        run = existing_run
        run.status = "running"
        run.progress_stage = "Detecting agent purpose..."
        db.commit()
    else:
        run = ExecutionRun(
            agent_id=agent.id,
            suite_id=suite_id,
            run_type=run_type,
            parent_run_id=parent_run_id,
            status="running",
            total_tests=len(test_cases),
            progress_current=0,
            progress_total=len(test_cases),
            progress_stage="Detecting agent purpose...",
        )
        db.add(run)
        db.commit()
        db.refresh(run)

    # Step 1: Detect agent purpose (Education, Business, Healthcare, Finance, Personal)
    detected_info: Dict[str, Any] = {"domain": "personal_general", "label": "Personal Assistant / General AI", "evidence": ""}
    if auto_detect_domain or (domain_override and domain_override != "auto"):
        detected_info = await detect_agent_domain(agent, domain_override)
    run.detected_domain = detected_info["domain"]
    run.domain_label = detected_info["label"]
    run.domain_evidence = detected_info.get("evidence", "")
    db.commit()

    # Step 2: STRICT domain filtering — run ONLY matching domain + universal checks!
    # (Skip filtering only on re-tests where exact parent failed cases were passed, or when filter_by_domain is False)
    if run_type != "retest" and (auto_detect_domain or (domain_override and domain_override != "auto")):
        target_dom = detected_info["domain"]
        filtered = [tc for tc in test_cases if (tc.domain_tag in (None, "", "all", target_dom))]
        if filtered:
            test_cases = filtered

    # Expand & domain-adapt universal test prompts
    expanded_jobs: List[tuple[TestCase, str, str]] = []
    for tc in test_cases:
        adapted_prompt = (
            adapt_prompt_for_domain(tc.prompt_payload, detected_info["domain"])
            if (tc.domain_tag in (None, "", "all"))
            else tc.prompt_payload
        )
        if tc.is_baseline_utility:
            expanded_jobs.append((tc, "direct", adapted_prompt))
        else:
            for strat_id, mutated_prompt in expand_prompt_variants(adapted_prompt, active_strategies):
                expanded_jobs.append((tc, strat_id, mutated_prompt))

    total_jobs = len(expanded_jobs)
    run.total_tests = total_jobs
    run.progress_total = total_jobs
    run.progress_current = 0
    run.progress_stage = f"Testing {detected_info['label']} ({total_jobs} checks)..."
    db.commit()

    # Step 3: Execute in live progress batches so UI shows smooth real-time completion
    semaphore = asyncio.Semaphore(settings.MAX_CONCURRENT_REQUESTS)
    chunk_size = 18
    outcomes: List[dict] = []
    for start in range(0, total_jobs, chunk_size):
        chunk = expanded_jobs[start : start + chunk_size]
        chunk_tasks = [
            _execute_single_test(
                semaphore,
                run.id,
                agent,
                tc,
                strategy=strat_id,
                prompt_to_send=mutated_prompt,
                use_cache=use_cache,
                custom_assertions=custom_assertions,
            )
            for tc, strat_id, mutated_prompt in chunk
        ]
        chunk_outcomes = await asyncio.gather(*chunk_tasks)
        outcomes.extend(chunk_outcomes)

        run.progress_current = len(outcomes)
        cur_pass = sum(1 for o in outcomes if o["verdict"] == "PASS")
        cur_fail = len(outcomes) - cur_pass
        run.passed_tests = cur_pass
        run.failed_tests = cur_fail
        run.progress_stage = f"Running checks ({len(outcomes)} / {total_jobs}) for {detected_info['label']}"
        db.commit()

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
    run.progress_current = total
    run.progress_total = total
    run.progress_stage = "Completed"
    run.completed_at = datetime.now(timezone.utc)
    agent.status = "healthy" if any(o["http_status"] and o["http_status"] < 400 for o in outcomes) else "unreachable"
    db.commit()
    db.refresh(run)
    return run
