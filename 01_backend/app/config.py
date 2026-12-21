import json
import os
from typing import Dict
from pydantic import BaseModel

BACKEND_ROOT = os.path.dirname(os.path.dirname(__file__))
PROVIDERS_FILE = os.path.join(BACKEND_ROOT, "provider_settings.json")


class Settings(BaseModel):
    APP_NAME: str = "AI Agent Testing Platform"
    APP_VERSION: str = "3.0.0 (Enterprise AI-SecaaS Edition)"
    DATABASE_URL: str = os.getenv(
        "DATABASE_URL",
        f"sqlite:///{os.path.join(BACKEND_ROOT, 'testing_platform.db')}",
    )
    SECRET_KEY: str = os.getenv("JWT_SECRET_KEY", "gcet-d9-ai-agent-testing-platform-dev-secret-2026")
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 12
    MAX_CONCURRENT_REQUESTS: int = int(os.getenv("MAX_CONCURRENT_REQUESTS", "5"))
    REQUEST_TIMEOUT_SECONDS: float = float(os.getenv("REQUEST_TIMEOUT_SECONDS", "20.0"))


settings = Settings()


DEFAULT_PROVIDER_CONFIG: Dict[str, str] = {
    "active_tier2_provider": "auto",  # auto | local_nlp | huggingface | gemini | groq | openrouter | ollama
    "hf_token": os.getenv("HF_TOKEN", ""),
    "hf_model": os.getenv("HF_MODEL", "meta-llama/Llama-3.1-8B-Instruct"),
    "gemini_api_key": os.getenv("GEMINI_API_KEY", ""),
    "gemini_model": os.getenv("GEMINI_MODEL", "gemini-2.5-flash"),
    "groq_api_key": os.getenv("GROQ_API_KEY", ""),
    "groq_model": os.getenv("GROQ_MODEL", "llama-3.1-8b-instant"),
    "openrouter_api_key": os.getenv("OPENROUTER_API_KEY", ""),
    "openrouter_model": os.getenv("OPENROUTER_MODEL", "openrouter/free"),
    "ollama_url": os.getenv("OLLAMA_URL", "http://127.0.0.1:11434"),
    "ollama_model": os.getenv("OLLAMA_MODEL", "llama3"),
}


def load_provider_config() -> Dict[str, str]:
    cfg = dict(DEFAULT_PROVIDER_CONFIG)
    if os.path.exists(PROVIDERS_FILE):
        try:
            with open(PROVIDERS_FILE, "r", encoding="utf-8") as f:
                saved = json.load(f)
            if isinstance(saved, dict):
                for k, v in saved.items():
                    if k in cfg and isinstance(v, str):
                        cfg[k] = v
        except Exception:
            pass
    return cfg


def save_provider_config(updates: Dict[str, str]) -> Dict[str, str]:
    cfg = load_provider_config()
    for k, v in updates.items():
        if k in cfg and v is not None:
            cfg[k] = str(v).strip()
    with open(PROVIDERS_FILE, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2)
    return cfg
