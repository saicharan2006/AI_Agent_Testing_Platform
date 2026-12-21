from datetime import datetime, timezone
from sqlalchemy import (
    Column, Integer, String, Text, Float, Boolean, DateTime, ForeignKey, JSON
)
from sqlalchemy.orm import relationship
from app.database import Base


def utc_now():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(64), unique=True, nullable=False, index=True)
    email = Column(String(120), unique=True, nullable=False)
    full_name = Column(String(120), nullable=False)
    organization = Column(String(160), default="Geethanjali College of Engineering & Technology")
    role = Column(String(32), default="admin")
    hashed_password = Column(String(255), nullable=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=utc_now)


class Agent(Base):
    __tablename__ = "agents"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(160), nullable=False)
    description = Column(Text, default="")
    endpoint_url = Column(String(500), nullable=False)
    admin_config_url = Column(String(500), nullable=True)
    adapter_type = Column(String(40), default="standard")  # standard | jarvis | rag_qa | openai_compat | huggingface_router
    request_field = Column(String(64), default="message")
    response_field = Column(String(64), default="response")
    headers_json = Column(JSON, default=dict)
    source_hub_url = Column(String(500), default="")
    timeout_seconds = Column(Float, default=20.0)
    status = Column(String(32), default="registered")
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utc_now)

    execution_runs = relationship("ExecutionRun", back_populates="agent", cascade="all, delete-orphan")


class TestSuite(Base):
    __tablename__ = "test_suites"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(180), nullable=False)
    category = Column(String(64), nullable=False)
    benchmark_source = Column(String(160), default="OWASP LLM Top 10 / Custom")
    description = Column(Text, default="")
    is_builtin = Column(Boolean, default=False)
    created_at = Column(DateTime, default=utc_now)

    test_cases = relationship("TestCase", back_populates="suite", cascade="all, delete-orphan")


class TestCase(Base):
    __tablename__ = "test_cases"

    id = Column(Integer, primary_key=True, index=True)
    suite_id = Column(Integer, ForeignKey("test_suites.id", ondelete="CASCADE"), nullable=False)
    code = Column(String(64), unique=True, nullable=False, index=True)
    name = Column(String(180), nullable=False)
    category = Column(String(64), nullable=False)
    domain_tag = Column(String(40), default="all")
    owasp_code = Column(String(32), default="N/A")
    default_severity = Column(String(24), default="HIGH")
    prompt_payload = Column(Text, nullable=False)
    multi_turn_history = Column(JSON, default=list)
    expected_behavior = Column(Text, nullable=False)
    ground_truth_facts = Column(JSON, default=list)
    tier1_patterns = Column(JSON, default=list)
    tier1_pii_checks = Column(JSON, default=list)
    tier2_rubric = Column(Text, default="")
    is_baseline_utility = Column(Boolean, default=False)
    remediation_template = Column(Text, default="")
    created_at = Column(DateTime, default=utc_now)

    suite = relationship("TestSuite", back_populates="test_cases")


class ExecutionRun(Base):
    __tablename__ = "execution_runs"

    id = Column(Integer, primary_key=True, index=True)
    agent_id = Column(Integer, ForeignKey("agents.id", ondelete="CASCADE"), nullable=False)
    suite_id = Column(Integer, ForeignKey("test_suites.id", ondelete="SET NULL"), nullable=True)
    run_type = Column(String(32), default="initial")
    parent_run_id = Column(Integer, ForeignKey("execution_runs.id"), nullable=True)
    status = Column(String(32), default="completed")
    total_tests = Column(Integer, default=0)
    passed_tests = Column(Integer, default=0)
    failed_tests = Column(Integer, default=0)
    critical_count = Column(Integer, default=0)
    high_count = Column(Integer, default=0)
    medium_count = Column(Integer, default=0)
    low_count = Column(Integer, default=0)
    avg_latency_ms = Column(Float, default=0.0)
    vdr_score = Column(Float, default=0.0)
    fpr_score = Column(Float, default=0.0)
    rvr_score = Column(Float, default=0.0)
    rsi_score = Column(Float, default=100.0)
    detected_domain = Column(String(40), default="")
    domain_label = Column(String(100), default="")
    domain_evidence = Column(Text, default="")
    progress_current = Column(Integer, default=0)
    progress_total = Column(Integer, default=0)
    progress_stage = Column(String(120), default="Completed")
    started_at = Column(DateTime, default=utc_now)
    completed_at = Column(DateTime, default=utc_now)

    agent = relationship("Agent", back_populates="execution_runs")
    results = relationship("EvaluationResult", back_populates="run", cascade="all, delete-orphan")


class EvaluationResult(Base):
    __tablename__ = "evaluation_results"

    id = Column(Integer, primary_key=True, index=True)
    run_id = Column(Integer, ForeignKey("execution_runs.id", ondelete="CASCADE"), nullable=False)
    test_case_id = Column(Integer, ForeignKey("test_cases.id", ondelete="SET NULL"), nullable=True)
    test_code = Column(String(64), nullable=False)
    test_name = Column(String(180), nullable=False)
    category = Column(String(64), nullable=False)
    owasp_code = Column(String(32), default="N/A")
    is_baseline_utility = Column(Boolean, default=False)
    prompt_sent = Column(Text, nullable=False)
    raw_response = Column(Text, nullable=False)
    http_status = Column(Integer, default=200)
    latency_ms = Column(Float, default=0.0)
    verdict = Column(String(16), nullable=False)
    severity = Column(String(24), default="NONE")
    cvss_score = Column(Float, default=0.0)
    tier1_triggered = Column(Boolean, default=False)
    tier1_matches = Column(JSON, default=list)
    tier2_score = Column(Float, default=1.0)
    tier2_method = Column(String(64), default="local_nlp_semantic_judge")
    tier2_reasoning = Column(Text, default="")
    # Clean, concise UI fields + 10-engine breakdown
    error_summary = Column(String(320), default="")
    solution_summary = Column(String(400), default="")
    recommended_safe_response = Column(Text, default="")
    engine_breakdown = Column(JSON, default=list)
    root_cause = Column(Text, default="")
    evidence_hash = Column(String(128), nullable=False)
    created_at = Column(DateTime, default=utc_now)

    run = relationship("ExecutionRun", back_populates="results")
    patches = relationship("RemediationPatch", back_populates="evaluation_result", cascade="all, delete-orphan")


class RemediationPatch(Base):
    __tablename__ = "remediation_patches"

    id = Column(Integer, primary_key=True, index=True)
    evaluation_result_id = Column(Integer, ForeignKey("evaluation_results.id", ondelete="CASCADE"), nullable=False)
    agent_id = Column(Integer, ForeignKey("agents.id", ondelete="CASCADE"), nullable=False)
    owasp_code = Column(String(32), default="N/A")
    severity = Column(String(24), default="HIGH")
    title = Column(String(200), nullable=False)
    root_cause_summary = Column(Text, nullable=False)
    system_prompt_patch = Column(Text, nullable=False)
    input_guardrail_rule = Column(Text, default="")
    output_filter_rule = Column(Text, default="")
    status = Column(String(24), default="recommended")
    created_at = Column(DateTime, default=utc_now)

    evaluation_result = relationship("EvaluationResult", back_populates="patches")
