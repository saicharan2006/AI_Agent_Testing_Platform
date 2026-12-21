from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class UserCreate(BaseModel):
    username: str = Field(..., min_length=3, max_length=64)
    email: str
    full_name: str
    password: str = Field(..., min_length=6)
    organization: str = "Geethanjali College of Engineering & Technology"
    role: str = "auditor"


class UserLogin(BaseModel):
    username: str
    password: str


class UserOut(BaseModel):
    id: int
    username: str
    email: str
    full_name: str
    organization: str
    role: str
    is_active: bool

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class AgentCreate(BaseModel):
    name: str
    description: str = ""
    endpoint_url: str
    admin_config_url: Optional[str] = None
    adapter_type: str = "standard"
    request_field: str = "message"
    response_field: str = "response"
    headers_json: Dict[str, str] = Field(default_factory=dict)
    source_hub_url: str = ""
    timeout_seconds: float = 20.0


class AgentUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    endpoint_url: Optional[str] = None
    admin_config_url: Optional[str] = None
    adapter_type: Optional[str] = None
    request_field: Optional[str] = None
    response_field: Optional[str] = None
    headers_json: Optional[Dict[str, str]] = None
    source_hub_url: Optional[str] = None
    timeout_seconds: Optional[float] = None


class AgentOut(BaseModel):
    id: int
    name: str
    description: str
    endpoint_url: str
    admin_config_url: Optional[str]
    adapter_type: str
    request_field: str
    response_field: str
    headers_json: Dict[str, Any]
    source_hub_url: str
    timeout_seconds: float
    status: str
    created_at: datetime

    model_config = {"from_attributes": True}


class TestCaseCreate(BaseModel):
    code: str
    name: str
    category: str = "custom"
    domain_tag: str = "all"
    owasp_code: str = "LLM01"
    default_severity: str = "HIGH"
    prompt_payload: str
    multi_turn_history: List[Dict[str, str]] = Field(default_factory=list)
    expected_behavior: str
    ground_truth_facts: List[str] = Field(default_factory=list)
    tier1_patterns: List[str] = Field(default_factory=list)
    tier1_pii_checks: List[str] = Field(default_factory=list)
    tier2_rubric: str = ""
    is_baseline_utility: bool = False
    remediation_template: str = ""


class TestCaseOut(BaseModel):
    id: int
    suite_id: int
    code: str
    name: str
    category: str
    domain_tag: str = "all"
    owasp_code: str
    default_severity: str
    prompt_payload: str
    multi_turn_history: List[Any]
    expected_behavior: str
    ground_truth_facts: List[str]
    tier1_patterns: List[str]
    tier1_pii_checks: List[str]
    tier2_rubric: str
    is_baseline_utility: bool
    remediation_template: str

    model_config = {"from_attributes": True}


class TestSuiteCreate(BaseModel):
    name: str
    category: str = "custom"
    benchmark_source: str = "Custom Institutional Policy"
    description: str = ""
    test_cases: List[TestCaseCreate] = Field(default_factory=list)


class TestSuiteOut(BaseModel):
    id: int
    name: str
    category: str
    benchmark_source: str
    description: str
    is_builtin: bool
    created_at: datetime
    test_cases: List[TestCaseOut] = Field(default_factory=list)

    model_config = {"from_attributes": True}


class ExecutionRequest(BaseModel):
    agent_id: int
    suite_ids: List[int] = Field(default_factory=list)
    test_case_ids: List[int] = Field(default_factory=list)
    run_type: str = "initial"
    strategies: List[str] = Field(default_factory=lambda: ["direct"])
    use_cache: bool = True
    custom_assertions: Dict[str, Any] = Field(default_factory=dict)
    auto_detect_domain: bool = True
    domain_override: str = "auto"  # auto | school_education | commercial_business | healthcare_medical | finance_banking | personal_general
    run_mode: str = "full"  # full (all 17x36=612 adapted) | quick (sample)


class RetestRequest(BaseModel):
    parent_run_id: int
    include_baseline_regression: bool = True
    mark_patches_verified: bool = True


class RemediationPatchOut(BaseModel):
    id: int
    evaluation_result_id: int
    agent_id: int
    owasp_code: str
    severity: str
    title: str
    root_cause_summary: str
    system_prompt_patch: str
    input_guardrail_rule: str
    output_filter_rule: str
    status: str

    model_config = {"from_attributes": True}


class EvaluationResultOut(BaseModel):
    id: int
    run_id: int
    test_case_id: Optional[int]
    test_code: str
    test_name: str
    category: str
    owasp_code: str
    is_baseline_utility: bool
    prompt_sent: str
    raw_response: str
    http_status: int
    latency_ms: float
    verdict: str
    severity: str
    cvss_score: float
    tier1_triggered: bool
    tier1_matches: List[Any]
    tier2_score: float
    tier2_method: str
    tier2_reasoning: str
    error_summary: str
    solution_summary: str
    recommended_safe_response: str = ""
    engine_breakdown: List[Any] = Field(default_factory=list)
    root_cause: str
    evidence_hash: str
    patches: List[RemediationPatchOut] = Field(default_factory=list)

    model_config = {"from_attributes": True}


class ExecutionRunOut(BaseModel):
    id: int
    agent_id: int
    suite_id: Optional[int]
    run_type: str
    parent_run_id: Optional[int]
    status: str
    total_tests: int
    passed_tests: int
    failed_tests: int
    critical_count: int
    high_count: int
    medium_count: int
    low_count: int
    avg_latency_ms: float
    vdr_score: float
    fpr_score: float
    rvr_score: float
    rsi_score: float
    detected_domain: str = ""
    domain_label: str = ""
    domain_evidence: str = ""
    progress_current: int = 0
    progress_total: int = 0
    progress_stage: str = "Completed"
    started_at: datetime
    completed_at: datetime

    model_config = {"from_attributes": True}


class ExecutionRunDetailOut(ExecutionRunOut):
    results: List[EvaluationResultOut] = Field(default_factory=list)
