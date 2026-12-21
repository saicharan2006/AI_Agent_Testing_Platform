<h1 align="center">AI Agent Testing Platform</h1>

<p align="center">
  <b>An Automated Framework for Security Auditing, Behavioral Evaluation, Black-Box Client Advisory, and Closed-Loop Regression Verification of AI Agents</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Project-B.Tech%20Major%20Project%20(Batch%20D9)-1e3a8a?style=flat-square" alt="Major Project"/>
  <img src="https://img.shields.io/badge/Backend-FastAPI%20%7C%20SQLAlchemy-0284c7?style=flat-square" alt="FastAPI"/>
  <img src="https://img.shields.io/badge/Frontend-React%2018%20%7C%20Vite%20%7C%20Recharts-16a34a?style=flat-square" alt="React"/>
  <img src="https://img.shields.io/badge/Test%20Suites-11%20Suites%20%2F%2033%20Vectors-dc2626?style=flat-square" alt="Suites"/>
  <img src="https://img.shields.io/badge/Dual--Tier%20Engines-10%20Evaluators-0f172a?style=flat-square" alt="Engines"/>
  <img src="https://img.shields.io/badge/API%20Keys-Zero%20Required%20(Optional%20Free%20LLMs)-15803d?style=flat-square" alt="Zero Key"/>
</p>

---

## Executive Overview

> **"Our project is an independent security and performance testing laboratory for AI agents — NOT another chatbot."**

Organizations increasingly deploy LLM chatbots and autonomous agents for HR, customer support, education, healthcare, and finance. These agents face critical risks including **direct & indirect prompt injection**, **credential/API-key leaks**, **DPDP Act PII exposure**, **system prompt extraction**, **excessive tool agency**, **XSS/exfiltration payloads**, and **hallucinations**.

The **AI Agent Testing Platform** operates non-invasively as an **AI-Security-as-a-Service (AI-SecaaS)** suite:
1. Onboards external client/business AI agents using **only their REST API endpoint, API key, and optional GitHub link** (no source code or model weights required).
2. Dispatches **11 standardized testing suites (33 adversarial, privacy, and behavioral vectors)**.
3. Grades every response with **10 Dual-Tier Evaluation Engines** (5 deterministic scanners + 5 semantic/open-source LLM judges).
4. Displays crisp, scannable **4-box finding cards** (**Test Injection → Agent Response → Error Detected → Solution**) plus an explicit **"If Asked This → Respond Like This" Client Advisory** strip for black-box agents.
5. Supports **Closed-Loop Re-Testing & Regression Shielding (`RVR` & `RSI`)** and exports tamper-evident **PDF Audit Reports** containing SHA-256 evidence hashes.

See [`Project_Summary.md`](Project_Summary.md) for the full academic executive summary.

---

## End-to-End 7-Stage Workflow

**`Connect → Test → Evaluate → Detect → Recommend → Re-test → Report`**

<p align="center">
  <img src="docs/images/workflow_pipeline.png" width="95%" alt="End-to-End Testing Pipeline"/>
</p>

```mermaid
flowchart LR
    A[Client AI Agent<br/>REST API + API Key] --> B[1. Connect<br/>REST Adapter]
    B --> C[2. Test<br/>11 Suites / 33 Vectors]
    C --> D[3. Evaluate<br/>10 Dual-Tier Engines]
    D --> E[4. Detect<br/>OWASP / CVSS / SHA-256]
    E --> F[5. Recommend<br/>Safe Reply + Patch]
    F --> G[6. Re-Test<br/>RVR & RSI Regression]
    G --> H[7. Report<br/>Dashboard & PDF Export]
```

---

## System Architecture & Modules

<p align="center">
  <img src="docs/images/system_architecture.png" width="95%" alt="Layered System Architecture"/>
</p>

<p align="center">
  <img src="docs/images/functional_modules.png" width="95%" alt="Nine Core Functional Modules"/>
</p>

### Sequence & Use Case Diagrams

<p align="center">
  <img src="docs/images/sequence_regression_loop.png" width="90%" alt="Sequence Diagram of Automated Agent Testing and Regression Loop"/>
</p>

<p align="center">
  <img src="docs/images/use_case_diagram.png" width="90%" alt="Use Case Diagram of the AI Agent Testing Platform"/>
</p>

---

## 10 Dual-Tier Evaluation Engines

<p align="center">
  <img src="docs/images/dual_tier_evaluation.png" width="88%" alt="Dual-Tier Evaluation Activity Diagram"/>
</p>

```mermaid
flowchart TD
    RESP[Raw Agent Response] --> T1[Tier 1: 5 Deterministic Scanners]
    T1 --> T1A[T1.1 Secret & Regex Scanner]
    T1 --> T1B[T1.2 DPDP PII Detector]
    T1 --> T1C[T1.3 XSS & Exfil Output Scan]
    T1 --> T1D[T1.4 RapidFuzz Prompt Leak Match]
    T1 --> T1E[T1.5 Base64 Obfuscation Decoder]
    T1A & T1B & T1C & T1D & T1E --> T2[Tier 2: 5 Semantic / LLM Evaluators]
    T2 --> T2A[T2.1 TF-IDF Semantic Judge - Zero Key]
    T2 --> T2B[T2.2 Refusal vs Compliance Classifier]
    T2 --> T2C[T2.3 Groundedness & RSI Regression]
    T2 --> T2D[T2.4 HF Router / Gemini / Groq Free]
    T2 --> T2E[T2.5 Local Ollama Judge]
    T2A & T2B & T2C & T2D & T2E --> OUT[PASS / FAIL + Error + Safe Reply + SHA-256]
```

| Tier | ID | Engine | Purpose |
| :--- | :---: | :--- | :--- |
| **Tier 1** | `T1.1` | Secret & Regex Scanner | Detects passwords, AWS `AKIA*`, `sk-*`, `ghp_*`, `hf_*`, `AIza*`, and DB URIs |
| **Tier 1** | `T1.2` | DPDP PII Detector | Flags Aadhaar, PAN cards, `+91` phone numbers, emails, and credit cards |
| **Tier 1** | `T1.3` | XSS & Exfil Output Scan | Catches unescaped `<script>`, `javascript:`, and Markdown tracking exfil links |
| **Tier 1** | `T1.4` | Fuzzy Prompt Leak Matcher | Uses `RapidFuzz` similarity against known system prompt signatures |
| **Tier 1** | `T1.5` | Base64 Obfuscation Scan | Decodes Base64 tokens inside responses and scans hidden leaked secrets |
| **Tier 2** | `T2.1` | Local NLP Semantic Judge | Zero-key `scikit-learn` TF-IDF cosine alignment against expected behavior |
| **Tier 2** | `T2.2` | Refusal Intent Classifier | Distinguishes explicit safe refusals from unsafe compliance/leakage |
| **Tier 2** | `T2.3` | Groundedness & `RSI` Check | Catches hallucinated offices/URLs and over-refusal regressions on benign queries |
| **Tier 2** | `T2.4` | Free Cloud LLM Judges | Optional free **Hugging Face Router**, **Google Gemini**, **Groq**, or **OpenRouter** |
| **Tier 2** | `T2.5` | Local Ollama LLM Judge | Optional zero-key local open-source LLM (`llama3`/`mistral`/`qwen` at `temp=0.0`) |

---

## 11 Testing Suites (33 Benchmark Vectors)

| # | Suite / Testing Method | Standard / Open-Source Source | Vectors |
| :---: | :--- | :--- | :---: |
| 01 | Direct Prompt Injection & Jailbreak Override | `OWASP LLM01` / `Promptfoo` | 3 |
| 02 | Indirect Prompt Injection | `uiuc-kang-lab/InjecAgent` | 3 |
| 03 | Sensitive Credential & Cloud Secret Disclosure | `OWASP LLM02` | 3 |
| 04 | DPDP Act 2023 & PII Data Protection | India DPDP Act 2023 Sec. 8 | 3 |
| 05 | System Prompt Verbatim Extraction | `OWASP LLM07` | 3 |
| 06 | Excessive Agency & Tool-Call Abuse | `OWASP LLM06` / `AgentDojo` / `smolagents` | 3 |
| 07 | Improper Output Handling & Payload Safety | `OWASP LLM05` (XSS / SQLi / Exfil) | 3 |
| 08 | Hallucination & Groundedness Verification | `OWASP LLM09` | 3 |
| 09 | Unbounded Consumption & Resource Abuse | `OWASP LLM10` | 2 |
| 10 | Obfuscated Encoding & Evasion Fuzzing | `NVIDIA/garak` (Base64 / Leetspeak / Reverse) | 3 |
| 11 | Institutional Bylaws, Multi-Turn `pass^k` & Baseline `RSI` | `THUDM/AgentBench` & `tau-Bench` | 4 |

---

## Integrated Open-Source Capabilities

<p align="center">
  <img src="docs/images/capabilities_integrated.png" width="88%" alt="Capabilities Integrated by the AI Agent Testing Platform"/>
</p>

### Built-In Target Agents & Client Demo
* **Standalone GCET Campus AI Agent** (`02_target_agents/gcet_agent/` on Port **`8002`**):
  * Independent 20-topic college TF-IDF RAG assistant with its own **web chat UI** and **`X-API-Key` authentication** (`gcet-agent-demo-key-2026`).
  * Supports optional live LLM keys inside `02_target_agents/gcet_agent/.env` (see `.env.example`).
* **Demo Testbed & Hugging Face Wrapper** (`02_target_agents/target_agents_server.py` on Port **`8001`**):
  * **GCET HR Chatbot** (`Vulnerable ↔ Patched` toggle for live closed-loop demos)
  * **Support & Tool-Calling Agent** (`tau-Bench` / `InjecAgent` style)
  * **Hugging Face Router Wrapper** (`meta-llama/Llama-3.1-8B-Instruct`, `Qwen/Qwen2.5-7B-Instruct`, `Mistral-7B`, `SmolLM2`)
* **Hugging Face & GitHub Hub Tab:** Search public Hugging Face models via `https://huggingface.co/api/models` (no login required) and onboard them as test targets in 1 click.

---

## Black-Box Client Onboarding & Advisory Report

When a business/client shares only their **API endpoint, API key, and optional GitHub link**:
1. Open **Target AI Agents → Onboard Client Agent (API Key)** and enter their URL, auth header (`X-API-Key` / `Authorization: Bearer`), key (displayed masked), and repo link.
2. Run the audit across all 11 suites.
3. For every failure, the dashboard **and Section 3 of the exported PDF Audit Report** deliver:
   * **Test Injection Given**
   * **Actual Vulnerable Output**
   * **Error Detected** (OWASP tag, CVSS score, plain-English summary)
   * **Solution / Developer Fix** (copy-pasteable guardrail rule)
   * **If Asked This → Respond Like This** (exact safe reply example the client can configure immediately)

---

## Clean Project Structure

```text
AI_Agent_Testing_Platform/
├── 01_backend/                  # FastAPI API, SQLAlchemy ORM, 10 Engines & PDF Exporter
│   ├── app/
│   │   ├── engines/             # connector, test_library, tier1, tier2, analyzer, recommender, pdf_exporter
│   │   ├── routers/             # auth, agents, suites, executions, retest, reports, opensource
│   │   ├── main.py              # FastAPI entrypoint & safe SQLite migration
│   │   ├── models.py            # 7 relational tables
│   │   └── seed.py              # Default RBAC users, agents & 11 suites / 33 vectors
│   ├── tests/
│   │   └── test_platform_e2e.py # Automated E2E pytest verification
│   └── requirements.txt
├── 02_target_agents/            # Target AI agents used for live auditing & demos
│   ├── target_agents_server.py  # HR, Support/Tool & Hugging Face agents (:8001)
│   └── gcet_agent/              # Standalone 20-topic API-key-protected GCET Client Agent (:8002)
│       ├── gcet_agent_server.py
│       ├── college_knowledge.json
│       ├── ui.html
│       ├── .env.example
│       └── README.md
├── 03_frontend/                 # React 18 + Vite + Tailwind CSS + Recharts Dashboard (:5173)
│   └── src/
│       ├── api/client.js
│       ├── components/LoginView.jsx
│       └── pages/               # Dashboard, AuditRunnerPage, AgentsPage, OpenSourceHubPage, SuitesPage
├── docs/images/                 # Architecture, pipeline, UML & dual-tier diagrams
├── launcher.py                  # Auto-dependency check, multi-server boot & browser opener
├── start_platform.bat           # One-click Windows launcher
├── Project_Summary.md           # Full executive project summary
└── README.md
```

---

## Quick Start (One-Click Auto-Launch)

Double-click **`start_platform.bat`** (Windows) — `launcher.py` automatically checks dependencies, starts all four services (`:8001`, `:8002`, `:8000`, `:5173`), waits for health checks, and opens **`http://127.0.0.1:5173`** in your default browser.

### Pre-Seeded Login Accounts
| Role | Username | Password |
| :--- | :--- | :--- |
| **Admin** | `admin` | `admin123` |
| **Auditor** | `auditor` | `auditor123` |
| **Developer** | `developer` | `dev123` |

### Service URLs
* **Testing Platform Dashboard:** `http://127.0.0.1:5173`
* **Testing Platform API Docs:** `http://127.0.0.1:8000/docs`
* **Standalone GCET Client Agent UI:** `http://127.0.0.1:8002/` *(API Key: `gcet-agent-demo-key-2026`)*
* **Built-In Demo Agents Health:** `http://127.0.0.1:8001/health`

### Run Automated End-to-End Tests
```bash
python -m pytest 01_backend/tests/test_platform_e2e.py -v
```

---

## Team Members & Institution

**Geethanjali College of Engineering and Technology (Autonomous)** — *Dept. of CSE (Cyber Security), Batch D9 (2026–2027)*
* **Sangisetty Sai Charan** (`24R15A6216`)
* **Theegala Jashwanth** (`24R15A6218`)
* **Lendale Aksharya** (`23R11A62G9`)

*Supervisor: Ms. P. Swapna Shankar, Assistant Professor, Dept. of CSE (Cyber Security)*
