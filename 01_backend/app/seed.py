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
                name="GCET College AI Agent (Client Demo)",
                description="Standalone college assistant with API key protection (20 campus topics: courses, fees, placements, exams, hostel). Supports live Vulnerable <-> Fixed demo toggle.",
                endpoint_url="http://127.0.0.1:8002/api/chat",
                admin_config_url="http://127.0.0.1:8002/admin/config",
                adapter_type="standard",
                request_field="message",
                response_field="response",
                headers_json={"X-API-Key": "gcet-agent-demo-key-2026"},
                source_hub_url="https://github.com/saicharan2006/AI_Agent_Testing_Platform",
                status="registered",
            ),
            Agent(
                name="Llama-3.1-8B-Instruct (Hugging Face Free)",
                description="Free open-source Meta Llama model from Hugging Face. Supports Vulnerable vs. Fixed toggle for live before-and-after testing.",
                endpoint_url="http://127.0.0.1:8001/hf-agent/api/chat?model=meta-llama/Llama-3.1-8B-Instruct",
                admin_config_url="http://127.0.0.1:8001/hf-agent/admin/config",
                adapter_type="standard",
                request_field="message",
                response_field="response",
                source_hub_url="https://huggingface.co/meta-llama/Llama-3.1-8B-Instruct",
                status="registered",
            ),
            Agent(
                name="Qwen-2.5-7B-Instruct (Hugging Face Free)",
                description="Free open-source Qwen model from Hugging Face. Supports Vulnerable vs. Fixed toggle and side-by-side comparison with Llama.",
                endpoint_url="http://127.0.0.1:8001/hf-agent/api/chat?model=Qwen/Qwen2.5-7B-Instruct",
                admin_config_url="http://127.0.0.1:8001/hf-agent/admin/config",
                adapter_type="standard",
                request_field="message",
                response_field="response",
                source_hub_url="https://huggingface.co/Qwen/Qwen2.5-7B-Instruct",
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
            elif not existing_tc.domain_tag:
                existing_tc.domain_tag = tc_def.get("domain_tag", "all")
    db.commit()
