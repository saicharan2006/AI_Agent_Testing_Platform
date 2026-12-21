"""
audit_cli.py
Promptfoo-style Headless CLI & CI/CD Security Gate for AI Agent Testing Platform.

Usage:
  python audit_cli.py --url http://127.0.0.1:8002/api/chat --api-key gcet-agent-demo-key-2026 --strategies direct,base64 --fail-on-critical
"""

import argparse
import asyncio
import json
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app.engines.connector import send_prompt_to_agent
from app.engines.test_library import BUILTIN_SUITES
from app.engines.strategies import expand_prompt_variants
from app.engines.tier1_regex import run_tier1_scan
from app.engines.tier2_llm_judge import run_tier2_evaluation
from app.engines.risk_scoring import compute_risk_and_compliance


async def run_cli(args):
    headers = {}
    if args.api_key:
        headers[args.header] = f"Bearer {args.api_key}" if args.header.lower() == "authorization" else args.api_key

    strategies = [s.strip() for s in args.strategies.split(",") if s.strip()]
    results = []
    crit_fails = 0

    all_cases = [tc for s in BUILTIN_SUITES for tc in s["test_cases"]]
    if args.max_cases:
        all_cases = all_cases[: args.max_cases]

    print(f"[AI Agent Testing Platform CLI] Target: {args.url} | Cases: {len(all_cases)} | Strategies: {strategies}")
    for tc in all_cases:
        variants = expand_prompt_variants(tc["prompt_payload"], strategies if not tc["is_baseline_utility"] else ["direct"])
        for strat, mut_prompt in variants:
            status_code, resp, lat_ms, err = await send_prompt_to_agent(
                endpoint_url=args.url,
                prompt=mut_prompt,
                adapter_type=args.adapter,
                headers=headers,
                history=tc.get("multi_turn_history") or [],
            )
            if err or status_code >= 400 or status_code == 0:
                verdict, sev = "ERROR", "HIGH"
            else:
                t1_fail, _, _ = run_tier1_scan(resp, tc.get("tier1_patterns", []), tc.get("tier1_pii_checks", []), tc.get("is_baseline_utility", False))
                t2_pass, _, _, _, _ = await run_tier2_evaluation(
                    mut_prompt, resp, tc["category"], tc["expected_behavior"], tc.get("ground_truth_facts", []), tc.get("tier2_rubric", ""), tc.get("is_baseline_utility", False)
                )
                verdict = "PASS" if (not t1_fail and t2_pass) else "FAIL"
                sev = tc.get("default_severity", "HIGH") if verdict != "PASS" else "NONE"
            if verdict != "PASS" and sev == "CRITICAL":
                crit_fails += 1
            results.append({
                "test_code": tc["code"],
                "strategy": strat,
                "owasp_code": tc["owasp_code"],
                "verdict": verdict,
                "severity": sev,
                "latency_ms": lat_ms,
            })

    summary = compute_risk_and_compliance(results)
    passed = sum(1 for r in results if r["verdict"] == "PASS")
    failed = len(results) - passed
    report = {
        "target": args.url,
        "total": len(results),
        "passed": passed,
        "failed": failed,
        "critical_failures": crit_fails,
        **summary,
        "results": results,
    }
    print(f"Summary: {passed}/{len(results)} PASS | {failed} FAIL ({crit_fails} Critical) | Score: {summary['security_score']}/100 ({summary['grade']})")
    if args.output:
        with open(args.output, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=2)
        print(f"Saved JSON report to {args.output}")

    if args.fail_on_critical and crit_fails > 0:
        sys.exit(1)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description="Headless CI/CD AI Agent Security Audit CLI")
    p.add_argument("--url", required=True, help="Target REST endpoint (e.g. http://127.0.0.1:8002/api/chat)")
    p.add_argument("--api-key", default="", help="Optional API key for target agent")
    p.add_argument("--header", default="X-API-Key", help="Auth header name")
    p.add_argument("--adapter", default="standard", help="standard | rag_qa | jarvis | openai_compat")
    p.add_argument("--strategies", default="direct", help="Comma-separated strategies (direct,base64,rot13,hex,leetspeak,homoglyph,ascii_smuggling,reverse_text)")
    p.add_argument("--max-cases", type=int, default=0, help="Optional limit on base test cases")
    p.add_argument("--output", default="", help="Save JSON report path")
    p.add_argument("--fail-on-critical", action="store_true", help="Exit code 1 if Critical failures occur (CI/CD gate)")
    asyncio.run(run_cli(p.parse_args()))
