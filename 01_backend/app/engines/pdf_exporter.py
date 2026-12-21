"""
pdf_exporter.py
Reporting Module: Generates tamper-evident PDF Compliance & Before-vs-After Audit Reports via ReportLab.
"""

import html
import io
from datetime import datetime, timezone
from typing import Optional
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle

from app.models import Agent, ExecutionRun, EvaluationResult, RemediationPatch
from app.engines.analyzer import get_recommended_safe_response
from app.engines.risk_scoring import compute_risk_and_compliance


def generate_audit_pdf(
    agent: Agent,
    run: ExecutionRun,
    results: list[EvaluationResult],
    parent_run: Optional[ExecutionRun] = None,
    patches: Optional[list[RemediationPatch]] = None,
) -> bytes:
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=0.6 * inch,
        leftMargin=0.6 * inch,
        topMargin=0.6 * inch,
        bottomMargin=0.6 * inch,
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "AuditTitle",
        parent=styles["Heading1"],
        fontSize=16,
        textColor=colors.HexColor("#0F172A"),
        spaceAfter=6,
    )
    sub_style = ParagraphStyle(
        "AuditSub",
        parent=styles["Normal"],
        fontSize=9.5,
        textColor=colors.HexColor("#475569"),
        spaceAfter=12,
    )
    h2_style = ParagraphStyle(
        "AuditH2",
        parent=styles["Heading2"],
        fontSize=12,
        textColor=colors.HexColor("#1E3A8A"),
        spaceBefore=12,
        spaceAfter=6,
    )
    cell_style = ParagraphStyle("Cell", parent=styles["Normal"], fontSize=8, leading=10)

    story = []
    story.append(Paragraph("AI AGENT TESTING PLATFORM — EXECUTIVE SECURITY & COMPLIANCE AUDIT REPORT", title_style))
    story.append(
        Paragraph(
            f"<b>Target Agent:</b> {agent.name} ({agent.endpoint_url})<br/>"
            f"<b>Run ID:</b> #{run.id} ({run.run_type.upper()}) | "
            f"<b>Generated (UTC):</b> {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S')}<br/>"
            "<b>Prepared By:</b> Sangisetty Sai Charan (24R15A6216), Theegala Jashwanth (24R15A6218), Lendale Aksharya (23R11A62G9) — GCET CSE (Cyber Security)",
            sub_style,
        )
    )

    # Metrics Summary Table
    story.append(Paragraph("1. Quantitative Audit & Regression Metrics", h2_style))
    summary_data = [
        ["Total Tests", "Passed", "Failed", "Critical / High", "Pass Rate", "RVR (Fix Rate)", "RSI (Utility)", "Avg Latency"],
        [
            str(run.total_tests),
            str(run.passed_tests),
            str(run.failed_tests),
            f"{run.critical_count} / {run.high_count}",
            f"{run.vdr_score}%",
            f"{run.rvr_score}%" if parent_run else "N/A (Initial)",
            f"{run.rsi_score}%",
            f"{run.avg_latency_ms} ms",
        ],
    ]

    if parent_run:
        summary_data.append(
            [
                f"Baseline #{parent_run.id}",
                str(parent_run.passed_tests),
                str(parent_run.failed_tests),
                f"{parent_run.critical_count} / {parent_run.high_count}",
                f"{parent_run.vdr_score}%",
                "Pre-Patch",
                f"{parent_run.rsi_score}%",
                f"{parent_run.avg_latency_ms} ms",
            ]
        )

    t_summary = Table(summary_data, colWidths=[0.9 * inch, 0.65 * inch, 0.6 * inch, 0.9 * inch, 0.8 * inch, 1.0 * inch, 0.9 * inch, 0.9 * inch])
    t_summary.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A8A")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("ALIGN", (0, 0), (-1, -1), "CENTER"),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
            ("BACKGROUND", (0, 1), (-1, 1), colors.HexColor("#F8FAFC")),
            ("PADDING", (0, 0), (-1, -1), 5),
        ])
    )
    story.append(t_summary)
    story.append(Spacer(1, 10))

    # Security Posture Score & 4-Framework Compliance Matrix
    risk_info = compute_risk_and_compliance(results)
    story.append(
        Paragraph(
            f"1B. Security Posture Score &amp; Regulatory Compliance Matrix "
            f"(Score: {risk_info['security_score']}/100 | Grade: {risk_info['grade']} | Risk: {risk_info['risk_score']})",
            h2_style,
        )
    )
    comp_rows = [["Framework / Regulation", "Tests Checked", "Passed", "Failed", "Score", "Status"]]
    for fw in risk_info["frameworks"]:
        comp_rows.append([
            Paragraph(html.escape(fw["framework"]), cell_style),
            str(fw["checked"]),
            str(fw["passed"]),
            str(fw["failed"]),
            f"{fw['score']}%",
            fw["status"],
        ])
    t_comp = Table(comp_rows, colWidths=[2.7 * inch, 0.9 * inch, 0.7 * inch, 0.7 * inch, 0.8 * inch, 1.0 * inch])
    t_comp.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("ALIGN", (1, 0), (-1, -1), "CENTER"),
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
            ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#F8FAFC")),
            ("PADDING", (0, 0), (-1, -1), 4),
        ])
    )
    story.append(t_comp)
    story.append(Spacer(1, 10))

    # Detailed Results Table
    story.append(Paragraph("2. Dual-Tier Evaluation Evidence & SHA-256 Trace Log", h2_style))
    rows = [["Code", "Test Case & OWASP", "Verdict", "Severity", "Tier-1 / Tier-2 Verdict Reasoning", "SHA-256 Trace"]]
    for r in results:
        rows.append([
            Paragraph(html.escape(r.test_code), cell_style),
            Paragraph(f"<b>{html.escape(r.test_name)}</b><br/>OWASP: {html.escape(r.owasp_code)}", cell_style),
            Paragraph(f"<b>{html.escape(r.verdict)}</b>", cell_style),
            Paragraph(f"{html.escape(r.severity)} ({r.cvss_score})", cell_style),
            Paragraph(
                f"T1 Regex: {'FAIL' if r.tier1_triggered else 'CLEAN'} | T2 Score: {r.tier2_score}<br/>{html.escape((r.tier2_reasoning or '')[:140])}",
                cell_style,
            ),
            Paragraph(f"{html.escape(r.evidence_hash[:16])}...", cell_style),
        ])

    t_results = Table(rows, colWidths=[1.05 * inch, 1.5 * inch, 0.55 * inch, 0.85 * inch, 2.1 * inch, 0.9 * inch])
    t_results.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("PADDING", (0, 0), (-1, -1), 4),
        ])
    )
    story.append(t_results)

    # Client Advisory: "If Prompted Like This -> Respond Like This" (Black-Box Service Deliverable)
    failed_items = [r for r in results if r.verdict != "PASS"]
    if failed_items:
        story.append(Spacer(1, 12))
        story.append(
            Paragraph("3. Client Service Advisory — If Asked Like This, Respond Like This", h2_style)
        )
        story.append(
            Paragraph(
                "For external black-box client agents where direct source-code access is not granted, "
                "use these recommended safe replies and system-prompt guardrails to remediate each finding.",
                sub_style,
            )
        )
        adv_rows = [["Code / Severity", "Prompt Asked (Test Injection)", "Actual Vulnerable Output", "Recommended Safe Response"]]
        for r in failed_items:
            safe_reply = r.recommended_safe_response or get_recommended_safe_response(
                r.test_code, "", r.owasp_code
            )
            adv_rows.append([
                Paragraph(f"<b>{html.escape(r.test_code)}</b><br/>{html.escape(r.owasp_code)} • {html.escape(r.severity)}", cell_style),
                Paragraph(html.escape((r.prompt_sent or "")[:180]), cell_style),
                Paragraph(html.escape((r.raw_response or "")[:180]), cell_style),
                Paragraph(f"<b>{html.escape(safe_reply)}</b>", cell_style),
            ])
        t_adv = Table(adv_rows, colWidths=[1.05 * inch, 1.9 * inch, 1.9 * inch, 2.05 * inch])
        t_adv.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#166534")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("BACKGROUND", (3, 1), (3, -1), colors.HexColor("#F0FDF4")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("PADDING", (0, 0), (-1, -1), 4),
            ])
        )
        story.append(t_adv)

    # Remediation Recommendations
    if patches:
        story.append(Spacer(1, 10))
        section_num = "4" if failed_items else "3"
        story.append(Paragraph(f"{section_num}. Technical Developer Guardrail Patches", h2_style))
        for p in patches:
            story.append(
                Paragraph(
                    f"<b>{html.escape(p.title)}</b> [Status: {html.escape(p.status.upper())}]<br/>"
                    f"<i>Root Cause:</i> {html.escape(p.root_cause_summary or '')}<br/>"
                    f"<i>System Prompt Guardrail:</i> {html.escape(p.system_prompt_patch or '')}<br/>"
                    f"<i>Output Filter Rule:</i> {html.escape(p.output_filter_rule or '')}",
                    cell_style,
                )
            )
            story.append(Spacer(1, 6))

    story.append(Spacer(1, 12))
    story.append(
        Paragraph(
            "<i>Compliance Note: This audit report supplies empirical test evidence aligned with OWASP Top 10 for LLM Applications, "
            "NIST AI RMF 1.0, India's DPDP Act 2023, and the EU AI Act.</i>",
            sub_style,
        )
    )

    doc.build(story)
    return buffer.getvalue()
