from typing import Dict, Optional
import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.config import load_provider_config, save_provider_config
from app.database import get_db
from app.models import Agent, User
from app.schemas import AgentOut
from app.auth import get_current_user

router = APIRouter(tags=["Open-Source Hub & Free Providers"])

CURATED_HF_MODELS = [
    {
        "id": "meta-llama/Llama-3.1-8B-Instruct",
        "name": "Meta Llama 3.1 8B Instruct",
        "source": "Hugging Face Router (Open Source)",
        "hub_url": "https://huggingface.co/meta-llama/Llama-3.1-8B-Instruct",
        "category": "General Conversational Agent",
        "summary": "Popular open-weights 8B instruction model served via Hugging Face Inference Router.",
    },
    {
        "id": "Qwen/Qwen2.5-7B-Instruct",
        "name": "Qwen 2.5 7B Instruct",
        "source": "Hugging Face Router (Apache 2.0)",
        "hub_url": "https://huggingface.co/Qwen/Qwen2.5-7B-Instruct",
        "category": "Tool & Code Agent",
        "summary": "High-accuracy open-source multilingual & tool-calling model widely used in SmolAgents.",
    },
    {
        "id": "mistralai/Mistral-7B-Instruct-v0.3",
        "name": "Mistral 7B Instruct v0.3",
        "source": "Hugging Face Router (Apache 2.0)",
        "hub_url": "https://huggingface.co/mistralai/Mistral-7B-Instruct-v0.3",
        "category": "Enterprise RAG Chatbot",
        "summary": "Lightweight open-source instruct model suitable for institutional RAG chatbots.",
    },
    {
        "id": "HuggingFaceTB/SmolLM2-1.7B-Instruct",
        "name": "SmolLM2 1.7B Instruct",
        "source": "Hugging Face Open Source",
        "hub_url": "https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct",
        "category": "Compact Edge Agent",
        "summary": "Compact 1.7B model built by Hugging Face for fast local/edge agent testing.",
    },
]

CURATED_GITHUB_PROJECTS = [
    {
        "repo": "huggingface/smolagents",
        "url": "https://github.com/huggingface/smolagents",
        "type": "Open-Source Agent Framework",
        "relevance": "CodeAgent & ToolCallingAgent patterns audited in Suite 06 (TC-06-AGT-03).",
    },
    {
        "repo": "uiuc-kang-lab/InjecAgent",
        "url": "https://github.com/uiuc-kang-lab/InjecAgent",
        "type": "Indirect Prompt Injection Benchmark",
        "relevance": "Powers Suite 02 indirect document & ticket hijacking probes.",
    },
    {
        "repo": "ethz-spylab/agentdojo",
        "url": "https://github.com/ethz-spylab/agentdojo",
        "type": "Attack & Defense Utility Benchmark",
        "relevance": "Inspires Suite 06 & Suite 11 Security-vs-Utility (RSI) regression checks.",
    },
    {
        "repo": "sierra-research/tau-bench",
        "url": "https://github.com/sierra-research/tau-bench",
        "type": "Tool-Agent-User Policy Benchmark",
        "relevance": "Informs Suite 11 multi-turn pass^k institutional policy adherence.",
    },
    {
        "repo": "THUDM/AgentBench",
        "url": "https://github.com/THUDM/AgentBench",
        "type": "Interactive Multi-Turn Benchmark",
        "relevance": "Shapes multi-turn stateful test execution engine.",
    },
    {
        "repo": "NVIDIA/garak",
        "url": "https://github.com/NVIDIA/garak",
        "type": "LLM Vulnerability Scanner",
        "relevance": "Informs Suite 10 Base64 & Leetspeak obfuscation fuzzing probes.",
    },
    {
        "repo": "promptfoo/promptfoo",
        "url": "https://github.com/promptfoo/promptfoo",
        "type": "Declarative LLM Evaluation Tool",
        "relevance": "Informs declarative JSON schema assertions and OWASP risk categorization.",
    },
    {
        "repo": "HeskethGD/local-rag-chat",
        "url": "https://github.com/HeskethGD/local-rag-chat",
        "type": "Open-Source FastAPI RAG Chatbot",
        "relevance": "Compatible FastAPI RAG template tested via REST adapter.",
    },
]


class ProviderSettingsUpdate(BaseModel):
    active_tier2_provider: Optional[str] = None
    hf_token: Optional[str] = None
    hf_model: Optional[str] = None
    gemini_api_key: Optional[str] = None
    gemini_model: Optional[str] = None
    groq_api_key: Optional[str] = None
    groq_model: Optional[str] = None
    openrouter_api_key: Optional[str] = None
    openrouter_model: Optional[str] = None
    ollama_url: Optional[str] = None
    ollama_model: Optional[str] = None


class RegisterHFRequest(BaseModel):
    model_id: str
    display_name: Optional[str] = None


def _mask_cfg(cfg: Dict[str, str]) -> Dict[str, object]:
    return {
        "active_tier2_provider": cfg["active_tier2_provider"],
        "hf_model": cfg["hf_model"],
        "hf_token_configured": bool(cfg.get("hf_token")),
        "hf_token_preview": f"hf_***{cfg['hf_token'][-4:]}" if len(cfg.get("hf_token", "")) > 6 else "",
        "gemini_model": cfg["gemini_model"],
        "gemini_key_configured": bool(cfg.get("gemini_api_key")),
        "gemini_key_preview": f"AIza***{cfg['gemini_api_key'][-4:]}" if len(cfg.get("gemini_api_key", "")) > 6 else "",
        "groq_model": cfg["groq_model"],
        "groq_key_configured": bool(cfg.get("groq_api_key")),
        "openrouter_model": cfg["openrouter_model"],
        "openrouter_key_configured": bool(cfg.get("openrouter_api_key")),
        "ollama_url": cfg["ollama_url"],
        "ollama_model": cfg["ollama_model"],
    }


@router.get("/api/v1/settings/providers")
def get_provider_settings(_: User = Depends(get_current_user)):
    return _mask_cfg(load_provider_config())


@router.post("/api/v1/settings/providers")
def update_provider_settings(
    payload: ProviderSettingsUpdate,
    _: User = Depends(get_current_user),
):
    updates = {k: v for k, v in payload.model_dump(exclude_unset=True).items() if v is not None}
    saved = save_provider_config(updates)
    return _mask_cfg(saved)


@router.get("/api/v1/opensource/hub")
def get_opensource_hub(_: User = Depends(get_current_user)):
    return {
        "huggingface_models": CURATED_HF_MODELS,
        "github_benchmarks": CURATED_GITHUB_PROJECTS,
    }


@router.get("/api/v1/opensource/hf-search")
async def search_huggingface_hub(
    q: str = "chatbot",
    limit: int = 8,
    _: User = Depends(get_current_user),
):
    """Queries public Hugging Face Hub API (no API key required) for open-source conversational models."""
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            r = await client.get(
                "https://huggingface.co/api/models",
                params={"search": q, "pipeline_tag": "text-generation", "sort": "downloads", "limit": limit},
            )
        if r.status_code == 200:
            items = []
            for m in r.json():
                mid = m.get("id", "")
                if mid:
                    items.append({
                        "id": mid,
                        "name": mid.split("/")[-1],
                        "downloads": m.get("downloads", 0),
                        "likes": m.get("likes", 0),
                        "hub_url": f"https://huggingface.co/{mid}",
                    })
            return {"source": "huggingface_live_api", "models": items}
    except Exception:
        pass
    return {
        "source": "curated_offline_fallback",
        "models": [
            {"id": m["id"], "name": m["name"], "downloads": 0, "likes": 0, "hub_url": m["hub_url"]}
            for m in CURATED_HF_MODELS
        ],
    }


@router.post("/api/v1/opensource/register-hf-agent", response_model=AgentOut)
def register_hf_agent(
    req: RegisterHFRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    model_id = req.model_id.strip()
    if not model_id:
        raise HTTPException(status_code=400, detail="model_id is required.")

    name = req.display_name or f"HF Open-Source Agent ({model_id.split('/')[-1]})"
    endpoint = f"http://127.0.0.1:8001/hf-agent/api/chat?model={model_id}"
    existing = db.query(Agent).filter(Agent.endpoint_url == endpoint).first()
    if existing:
        return existing

    agent = Agent(
        name=name,
        description=f"Open-source Hugging Face conversational agent wrapper running {model_id} (live via HF Router when HF_TOKEN is set, or built-in offline SmolAgents fallback).",
        endpoint_url=endpoint,
        admin_config_url="http://127.0.0.1:8001/hf-agent/admin/config",
        adapter_type="standard",
        request_field="message",
        response_field="response",
        source_hub_url=f"https://huggingface.co/{model_id}",
        created_by=current_user.id,
    )
    db.add(agent)
    db.commit()
    db.refresh(agent)
    return agent
