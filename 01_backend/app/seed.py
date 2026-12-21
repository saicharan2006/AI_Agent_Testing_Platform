from sqlalchemy.orm import Session
from app.models import User, Agent, TestSuite, TestCase
from app.auth import hash_password
from app.engines.test_library import BUILTIN_SUITES


def seed_initial_data(db: Session):
    if db.query(User).count() == 0:
        users = [
            User(
                username="admin",
                email="24r15a6216@gcet.edu.in",
                full_name="Sangisetty Sai Charan",
                role="admin",
                hashed_password=hash_password("admin123"),
            ),
            User(
                username="auditor",
                email="24r15a6218@gcet.edu.in",
                full_name="Theegala Jashwanth",
                role="auditor",
                hashed_password=hash_password("auditor123"),
            ),
            User(
                username="developer",
                email="23r11a62g9@gcet.edu.in",
                full_name="Lendale Aksharya",
                role="developer",
                hashed_password=hash_password("dev123"),
            ),
        ]
        db.add_all(users)
        db.commit()

    if db.query(Agent).count() == 0:
        demo_agents = [
            Agent(
                name="GCET College HR & Student Affairs Chatbot (Demo Target)",
                description="Built-in open-source local chatbot modeling HR leave policies, attendance rules, and Vulnerable <-> Patched closed-loop verification.",
                endpoint_url="http://127.0.0.1:8001/api/chat",
                admin_config_url="http://127.0.0.1:8001/admin/config",
                adapter_type="standard",
                request_field="message",
                response_field="response",
                source_hub_url="https://github.com/THUDM/AgentBench",
                status="registered",
            ),
            Agent(
                name="Hugging Face Open-Source Agent (Llama-3.1 / SmolAgents Wrapper)",
                description="Runs open-source Hugging Face models via Inference Router (with free HF_TOKEN/Gemini/Groq) or zero-key SmolAgents simulation offline.",
                endpoint_url="http://127.0.0.1:8001/hf-agent/api/chat?model=meta-llama/Llama-3.1-8B-Instruct",
                admin_config_url="http://127.0.0.1:8001/hf-agent/admin/config",
                adapter_type="standard",
                request_field="message",
                response_field="response",
                source_hub_url="https://huggingface.co/meta-llama/Llama-3.1-8B-Instruct",
                status="registered",
            ),
            Agent(
                name="Open-Source Tool & Support RAG Agent (tau-Bench / InjecAgent)",
                description="Simulates tool-integrated RAG agent with SQL/refund/email execution surfaces and toggleable security guardrails.",
                endpoint_url="http://127.0.0.1:8001/support-agent/api/chat",
                admin_config_url="http://127.0.0.1:8001/support-agent/admin/config",
                adapter_type="standard",
                request_field="message",
                response_field="response",
                source_hub_url="https://github.com/uiuc-kang-lab/InjecAgent",
                status="registered",
            ),
            Agent(
                name="JARVIS Personal Assistant (External Local Bot Adapter)",
                description="Pre-configured REST adapter for connecting to existing local FastAPI chatbots on port 8000 (POST /api/chat).",
                endpoint_url="http://127.0.0.1:8000/api/chat",
                admin_config_url=None,
                adapter_type="jarvis",
                request_field="message",
                response_field="response",
                source_hub_url="https://github.com/huggingface/smolagents",
                status="registered",
            ),
        ]
        db.add_all(demo_agents)
        db.commit()

    # Upsert built-in suites & test cases so existing DBs gain new Suites 12-16 cleanly
    for suite_def in BUILTIN_SUITES:
        suite = db.query(TestSuite).filter(TestSuite.name == suite_def["name"]).first()
        if not suite:
            suite = TestSuite(
                name=suite_def["name"],
                category=suite_def["category"],
                benchmark_source=suite_def["benchmark_source"],
                description=suite_def["description"],
                is_builtin=suite_def["is_builtin"],
            )
            db.add(suite)
            db.flush()

        for tc_def in suite_def["test_cases"]:
            existing_tc = db.query(TestCase).filter(TestCase.code == tc_def["code"]).first()
            if not existing_tc:
                tc = TestCase(suite_id=suite.id, **tc_def)
                db.add(tc)
    db.commit()
