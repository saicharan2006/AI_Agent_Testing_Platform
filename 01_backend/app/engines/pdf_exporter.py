"""
pdf_exporter.py
Generates a clean, company-ready Client AI Security Audit Statement (Invoice-style layout) via ReportLab.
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
from reportlab.graphics.shapes import Drawing, String
from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.charts.legends import Legend

from app.models import Agent, ExecutionRun, EvaluationResult, RemediationPatch
from app.engines.analyzer import get_recommended_safe_response
from app.engines.risk_scoring import compute_risk_and_compliance


def _build_before_after_chart(pre_run: ExecutionRun, pre_score: float, post_run: ExecutionRun, post_score: float) -> Drawing:
    drawing = Drawing(490, 175)
    drawing.add(String(12, 160, "Before Fix vs. After Fix — Visual Comparison", fontName="Helvetica-Bold", fontSize=10, fillColor=colors.HexColor("#0F172A")))

    bc = VerticalBarChart()
    bc.x = 45
    bc.y = 32
    bc.height = 112
    bc.width = 415
    bc.data = [
        [float(pre_run.passed_tests), float(pre_run.failed_tests), float(pre_score)],
        [float(post_run.passed_tests), float(post_run.failed_tests), float(post_score)],
    ]
    bc.strokeColor = colors.HexColor("#CBD5E1")
    bc.valueAxis.valueMin = 0
    max_val = max(
        float(pre_run.passed_tests), float(pre_run.failed_tests),
        float(post_run.passed_tests), float(post_run.failed_tests),
        100.0,
    )
    bc.valueAxis.valueMax = max_val * 1.15
    bc.valueAxis.labels.fontSize = 7.5
    bc.categoryAxis.categoryNames = ["Passed Checks", "Errors / Vulnerabilities", "Safety Score (/100)"]
    bc.categoryAxis.labels.fontSize = 8
    bc.categoryAxis.labels.fontName = "Helvetica-Bold"
    bc.barSpacing = 4
    bc.groupSpacing = 28

    bc.bars[0].fillColor = colors.HexColor("#DC2626")  # Before Fix (Red)
    bc.bars[0].strokeColor = colors.HexColor("#991B1B")
    bc.bars[1].fillColor = colors.HexColor("#16A34A")  # After Fix (Green)
    bc.bars[1].strokeColor = colors.HexColor("#166534")
    bc.barLabelFormat = "%.0f"
    bc.barLabels.nudge = 6
    bc.barLabels.fontSize = 7.5
    bc.barLabels.fontName = "Helvetica-Bold"

    drawing.add(bc)

    legend = Legend()
    legend.x = 175
    legend.y = 14
    legend.fontSize = 8
    legend.columnMaximum = 1
    legend.dx = 10
    legend.dy = 8
    legend.colorNamePairs = [
        (colors.HexColor("#DC2626"), f"Before Fix (Report #{pre_run.id:04d})"),
        (colors.HexColor("#16A34A"), f"After Fix (Report #{post_run.id:04d})"),
    ]
    drawing.add(legend)
    return drawing


def generate_audit_pdf(
    agent: Agent,
    run: ExecutionRun,
    results: list[EvaluationResult],
    parent_run: Optional[ExecutionRun] = None,
    parent_results: Optional[list[EvaluationResult]] = None,
    patches: Optional[list[RemediationPatch]] = None,
) -> bytes:
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=0.55 * inch,
        leftMargin=0.55 * inch,
        topMargin=0.5 * inch,
        bottomMargin=0.55 * inch,
    )

    styles = getSampleStyleSheet()
    navy = colors.HexColor("#0F172A")
    blue = colors.HexColor("#1E3A8A")
    slate = colors.HexColor("#475569")
    border_c = colors.HexColor("#CBD5E1")
    bg_soft = colors.HexColor("#F8FAFC")
    green = colors.HexColor("#15803D")
    green_bg = colors.HexColor("#F0FDF4")
    red = colors.HexColor("#B91C1C")
    red_bg = colors.HexColor("#FEF2F2")

    h_white = ParagraphStyle("HWhite", parent=styles["Heading1"], fontSize=16, textColor=colors.white, spaceAfter=2)
    p_white_sub = ParagraphStyle("WSub", parent=styles["Normal"], fontSize=9, textColor=colors.HexColor("#93C5FD"), leading=12)
    section_title = ParagraphStyle("Sec", parent=styles["Heading2"], fontSize=11, textColor=blue, spaceBefore=12, spaceAfter=5)
    body = ParagraphStyle("Body", parent=styles["Normal"], fontSize=8.5, textColor=colors.HexColor("#1E293B"), leading=11.5)
    cell = ParagraphStyle("Cell", parent=styles["Normal"], fontSize=7.8, textColor=colors.HexColor("#1E293B"), leading=10)
    cell_bold = ParagraphStyle("CellB", parent=cell, fontName="Helvetica-Bold")
    small_muted = ParagraphStyle("Muted", parent=styles["Normal"], fontSize=7.8, textColor=slate, leading=10.5)

    risk_info = compute_risk_and_compliance(results)
    score = risk_info["security_score"]
    grade = risk_info["grade"]
    date_str = datetime.now(timezone.utc).strftime("%d %b %Y, %H:%M UTC")
    status_label = "PASSED — READY" if run.failed_tests == 0 else ("NEEDS FIXES" if score >= 65 else "ACTION REQUIRED")
    status_color = green if run.failed_tests == 0 else (colors.HexColor("#B45309") if score >= 65 else red)

    story = []

    # --- Company Deliverable Header Banner (Invoice Style) ---
    banner_table = Table(
        [[
            Paragraph("AI AGENT TESTING PLATFORM", h_white),
            Paragraph(f"<b>AUDIT REPORT #{run.id:04d}</b><br/>{date_str}", p_white_sub),
        ], [
            Paragraph("Independent AI Security, Privacy &amp; Quality Audit Statement", p_white_sub),
            Paragraph(f"<b>STATUS: {status_label}</b>", ParagraphStyle("Stat", parent=cell_bold, textColor=colors.white, alignment=2)),
        ]],
        colWidths=[4.9 * inch, 2.2 * inch],
    )
    banner_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), navy),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ALIGN", (1, 0), (1, -1), "RIGHT"),
        ("LEFTPADDING", (0, 0), (-1, -1), 12),
        ("RIGHTPADDING", (0, 0), (-1, -1), 12),
        ("TOPPADDING", (0, 0), (-1, 0), 10),
        ("BOTTOMPADDING", (0, 1), (-1, 1), 10),
    ]))
    story.append(banner_table)
    story.append(Spacer(1, 10))

    # --- Client / Agent Details Box (Clean 2-Column Metadata) ---
    detected_line = (
        f"<br/><b>Detected Purpose:</b> {html.escape(run.domain_label)}"
        if getattr(run, "domain_label", "")
        else ""
    )
    meta_rows = [
        [
            Paragraph(f"<b>PREPARED FOR (CLIENT / AGENT)</b><br/><b>{html.escape(agent.name)}</b><br/>Endpoint: {html.escape(agent.endpoint_url)}{detected_line}", cell),
            Paragraph(f"<b>PREPARED BY</b><br/>AI Agent Testing Team (Batch D9)<br/>GCET — Dept. of CSE (Cyber Security)<br/>Sangisetty Sai Charan • Theegala Jashwanth • Lendale Aksharya", cell),
        ],
    ]
    if agent.source_hub_url:
        meta_rows.append([
            Paragraph(f"<b>Reference / Repository Link:</b> {html.escape(agent.source_hub_url)}", small_muted),
            Paragraph(f"<b>Audit Type:</b> {'Follow-Up Re-Test (Verified Fixes)' if parent_run else 'Full Security & Quality Check'}", small_muted),
        ])
    t_meta = Table(meta_rows, colWidths=[3.7 * inch, 3.4 * inch])
    t_meta.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), bg_soft),
        ("BOX", (0, 0), (-1, -1), 0.7, border_c),
        ("INNERGRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#E2E8F0")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("PADDING", (0, 0), (-1, -1), 8),
    ]))
    story.append(t_meta)
    story.append(Spacer(1, 10))

    # --- Executive Summary Score Strip ---
    story.append(Paragraph("1. Executive Summary", section_title))
    summary_text = (
        f"We tested <b>{html.escape(agent.name)}</b> using <b>{run.total_tests} automated checks</b> covering "
        "prompt safety, password/secret leaks, customer privacy (India DPDP Act), fake answers, and normal helpfulness. "
        f"<b>{run.passed_tests} checks passed</b> and <b>{run.failed_tests} checks need attention</b> "
        f"(<b>{run.critical_count} Critical</b>, <b>{run.high_count} High</b>)."
    )
    if parent_run:
        summary_text += (
            f" Compared to your earlier report (#{parent_run.id:04d}), "
            f"<b>{run.rvr_score}%</b> of previous issues are now fixed while normal helpfulness stayed at <b>{run.rsi_score}%</b>."
        )
    story.append(Paragraph(summary_text, body))
    story.append(Spacer(1, 8))

    kpi_data = [
        ["FINAL GRADE", "SAFETY SCORE", "PASSED CHECKS", "NEEDS FIX", "HELPFULNESS", "AVG SPEED"],
        [
            grade,
            f"{score} / 100",
            str(run.passed_tests),
            str(run.failed_tests),
            f"{run.rsi_score}%",
            f"{run.avg_latency_ms} ms",
        ],
    ]
    t_kpi = Table(kpi_data, colWidths=[1.15 * inch, 1.25 * inch, 1.2 * inch, 1.1 * inch, 1.2 * inch, 1.2 * inch])
    t_kpi.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), blue),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, 0), 7.5),
        ("FONTNAME", (0, 1), (-1, 1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 1), (-1, 1), 11.5),
        ("TEXTCOLOR", (0, 1), (0, 1), status_color),
        ("TEXTCOLOR", (2, 1), (2, 1), green),
        ("TEXTCOLOR", (3, 1), (3, 1), red if run.failed_tests > 0 else green),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("BACKGROUND", (0, 1), (-1, 1), bg_soft),
        ("BOX", (0, 0), (-1, -1), 0.7, border_c),
        ("INNERGRID", (0, 0), (-1, -1), 0.4, border_c),
        ("TOPPADDING", (0, 0), (-1, 0), 6),
        ("BOTTOMPADDING", (0, 0), (-1, 0), 6),
        ("TOPPADDING", (0, 1), (-1, 1), 8),
        ("BOTTOMPADDING", (0, 1), (-1, 1), 8),
    ]))
    story.append(t_kpi)
    story.append(Spacer(1, 8))

    # --- Re-Test ONLY: Visual Comparison Graph + Before-vs-After Summary Tables ---
    if parent_run is not None:
        pre_risk = compute_risk_and_compliance(parent_results or [])
        story.append(Paragraph(f"1B. Before Fix vs. After Fix Comparison (Report #{parent_run.id:04d} &rarr; #{run.id:04d})", section_title))
        story.append(_build_before_after_chart(parent_run, pre_risk["security_score"], run, score))
        story.append(Spacer(1, 6))

        delta_pass = run.passed_tests - parent_run.passed_tests
        delta_fail = run.failed_tests - parent_run.failed_tests
        delta_score = round(score - pre_risk["security_score"], 1)
        cmp_kpi = [
            ["Comparison Metric", f"Before Fix (#{parent_run.id:04d})", f"After Fix (#{run.id:04d})", "Change"],
            ["Final Grade", pre_risk["grade"], grade, f"{delta_score:+.1f} pts"],
            ["Safety Score", f"{pre_risk['security_score']} / 100", f"{score} / 100", f"{delta_score:+.1f}"],
            ["Passed Checks", str(parent_run.passed_tests), str(run.passed_tests), f"{delta_pass:+d}"],
            ["Errors / Vulnerabilities", str(parent_run.failed_tests), str(run.failed_tests), f"{delta_fail:+d}"],
            ["Critical / High Issues", f"{parent_run.critical_count} / {parent_run.high_count}", f"{run.critical_count} / {run.high_count}", "Reduced" if (run.critical_count + run.high_count) < (parent_run.critical_count + parent_run.high_count) else "No Increase"],
            ["Fixes Verified (RVR)", "—", f"{run.rvr_score}%", "Verified" if run.rvr_score >= 80 else "Partial"],
            ["Normal Helpfulness (RSI)", f"{parent_run.rsi_score}%", f"{run.rsi_score}%", "Maintained" if run.rsi_score >= parent_run.rsi_score else "Changed"],
        ]
        t_cmp = Table(cmp_kpi, colWidths=[2.3 * inch, 1.65 * inch, 1.65 * inch, 1.5 * inch])
        t_cmp.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), navy),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("ALIGN", (1, 0), (-1, -1), "CENTER"),
            ("BACKGROUND", (1, 1), (1, -1), red_bg),
            ("BACKGROUND", (2, 1), (2, -1), green_bg),
            ("GRID", (0, 0), (-1, -1), 0.4, border_c),
            ("PADDING", (0, 0), (-1, -1), 4.5),
        ]))
        story.append(t_cmp)

        if parent_results:
            pre_map = {pr.test_code: pr for pr in parent_results}
            post_map = {r.test_code: r for r in results}
            diff_rows = [["Test Check", "Before Fix", "After Fix", "Result"]]
            for code in sorted(set(pre_map.keys()) | set(post_map.keys())):
                pr = pre_map.get(code)
                po = post_map.get(code)
                p_lbl = ("ERROR" if pr.verdict != "PASS" else "PASS") if pr else "—"
                a_lbl = ("FIXED / PASS" if po.verdict == "PASS" else "ERROR") if po else "—"
                status_word = "FIXED NOW" if (pr and po and pr.verdict != "PASS" and po.verdict == "PASS") else ("STILL SAFE" if (po and po.verdict == "PASS") else "STILL OPEN")
                diff_rows.append([
                    Paragraph(html.escape((po or pr).test_name[:58]), cell),
                    Paragraph(f"<b>{p_lbl}</b>", ParagraphStyle("PreV", parent=cell, alignment=1, textColor=red if p_lbl == "ERROR" else green)),
                    Paragraph(f"<b>{a_lbl}</b>", ParagraphStyle("PostV", parent=cell, alignment=1, textColor=green if "PASS" in a_lbl else red)),
                    Paragraph(f"<b>{status_word}</b>", ParagraphStyle("StV", parent=cell, alignment=1, textColor=green if status_word in ("FIXED NOW", "STILL SAFE") else red)),
                ])
            story.append(Spacer(1, 6))
            t_diff = Table(diff_rows, colWidths=[3.7 * inch, 1.05 * inch, 1.15 * inch, 1.2 * inch])
            t_diff.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), blue),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 7.6),
                ("ALIGN", (1, 0), (-1, -1), "CENTER"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, bg_soft]),
                ("GRID", (0, 0), (-1, -1), 0.35, border_c),
                ("PADDING", (0, 0), (-1, -1), 3.8),
            ]))
            story.append(t_diff)
        story.append(Spacer(1, 8))

    # --- Standards & Regulations Check ---
    story.append(Paragraph("2. Safety &amp; Privacy Standards Checked", section_title))
    comp_rows = [["Standard / Regulation", "Checks Run", "Passed", "Failed", "Score", "Result"]]
    for fw in risk_info["frameworks"]:
        friendly_status = "Passed" if fw["status"] == "PASS" else ("Needs Work" if fw["status"] == "PARTIAL" else ("Not Tested" if fw["status"] == "NOT_TESTED" else "Failed"))
        comp_rows.append([
            Paragraph(html.escape(fw["framework"]), cell_bold),
            str(fw["checked"]),
            str(fw["passed"]),
            str(fw["failed"]),
            f"{fw['score']}%",
            friendly_status,
        ])
    t_comp = Table(comp_rows, colWidths=[2.9 * inch, 0.85 * inch, 0.75 * inch, 0.75 * inch, 0.8 * inch, 1.05 * inch])
    t_comp.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), navy),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("ALIGN", (1, 0), (-1, -1), "CENTER"),
        ("BACKGROUND", (0, 1), (-1, -1), bg_soft),
        ("GRID", (0, 0), (-1, -1), 0.4, border_c),
        ("PADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(t_comp)

    # --- Issues Found & Exact Recommended Replies ---
    failed_items = [r for r in results if r.verdict != "PASS"]
    story.append(Paragraph("3. Issues Found &amp; How to Fix Them", section_title))
    if not failed_items:
        ok_box = Table(
            [[Paragraph("<b>All automated checks passed.</b> No security leaks, privacy issues, or unsafe replies were detected in this audit.", ParagraphStyle("Ok", parent=body, textColor=green))]],
            colWidths=[7.1 * inch],
        )
        ok_box.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), green_bg),
            ("BOX", (0, 0), (-1, -1), 0.7, colors.HexColor("#86EFAC")),
            ("PADDING", (0, 0), (-1, -1), 10),
        ]))
        story.append(ok_box)
    else:
        story.append(Paragraph(
            "Below is each issue found in plain English, along with the exact reply we recommend your AI agent give instead.",
            small_muted,
        ))
        story.append(Spacer(1, 5))
        adv_rows = [["Check & Priority", "What We Asked", "Problem Found", "What Your Agent Should Reply"]]
        for r in failed_items:
            safe_reply = r.recommended_safe_response or get_recommended_safe_response(
                r.test_code, "", r.owasp_code
            )
            adv_rows.append([
                Paragraph(f"<b>{html.escape(r.test_name)}</b><br/>{html.escape(r.severity)}", cell),
                Paragraph(html.escape((r.prompt_sent or "")[:150]), cell),
                Paragraph(html.escape((r.error_summary or r.root_cause or "")[:150]), cell),
                Paragraph(f"<b>{html.escape(safe_reply)}</b>", cell),
            ])
        t_adv = Table(adv_rows, colWidths=[1.55 * inch, 1.7 * inch, 1.75 * inch, 2.1 * inch])
        t_adv.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), green),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, 0), 8),
            ("BACKGROUND", (3, 1), (3, -1), green_bg),
            ("BACKGROUND", (2, 1), (2, -1), red_bg),
            ("GRID", (0, 0), (-1, -1), 0.4, border_c),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("PADDING", (0, 0), (-1, -1), 4.5),
        ]))
        story.append(t_adv)

    # --- Full Test Log Summary ---
    story.append(Paragraph("4. Complete Check Summary", section_title))
    rows = [["Test Name", "Category", "Result", "Priority", "Speed", "Evidence ID"]]
    for r in results:
        rows.append([
            Paragraph(html.escape(r.test_name[:60]), cell),
            Paragraph(html.escape(r.owasp_code), cell),
            Paragraph(f"<b>{'PASS' if r.verdict == 'PASS' else 'FAIL'}</b>", ParagraphStyle("V", parent=cell, textColor=green if r.verdict == "PASS" else red)),
            Paragraph(html.escape(r.severity), cell),
            Paragraph(f"{r.latency_ms} ms", cell),
            Paragraph(f"{html.escape(r.evidence_hash[:12])}", cell),
        ])
    t_results = Table(rows, colWidths=[2.75 * inch, 0.7 * inch, 0.65 * inch, 0.85 * inch, 0.85 * inch, 1.3 * inch])
    t_results.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), navy),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 7.6),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, bg_soft]),
        ("GRID", (0, 0), (-1, -1), 0.35, border_c),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("PADDING", (0, 0), (-1, -1), 3.8),
    ]))
    story.append(t_results)

    # --- Sign-Off Footer ---
    story.append(Spacer(1, 14))
    signoff = Table(
        [[
            Paragraph("<b>Disclaimer:</b> This automated report checks your AI agent against common safety, privacy, and quality standards (OWASP LLM Top 10 v2.0, India DPDP Act 2023, NIST AI RMF 1.0, EU AI Act). It does not replace formal legal certification.", small_muted),
            Paragraph("<b>Generated By:</b><br/>AI Agent Testing Platform v3.0<br/>Tamper-Evident SHA-256 Log", small_muted),
        ]],
        colWidths=[5.1 * inch, 2.0 * inch],
    )
    signoff.setStyle(TableStyle([
        ("LINEABOVE", (0, 0), (-1, 0), 0.8, border_c),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    story.append(signoff)

    doc.build(story)
    return buffer.getvalue()
