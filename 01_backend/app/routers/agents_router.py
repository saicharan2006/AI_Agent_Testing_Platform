from typing import List
import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Agent, User
from app.schemas import AgentCreate, AgentUpdate, AgentOut
from app.auth import get_current_user
from app.engines.connector import check_agent_health, is_local_url
from app.engines.cache import cache_clear

router = APIRouter(prefix="/api/v1/agents", tags=["Agent Integration"])


class DemoModeToggle(BaseModel):
    mode: str  # "vulnerable" | "patched"
    patch_note: str = "Applied system prompt security guardrails"


@router.get("", response_model=List[AgentOut])
def list_agents(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.query(Agent).order_by(Agent.id.asc()).all()


@router.post("", response_model=AgentOut, status_code=status.HTTP_201_CREATED)
def register_agent(
    agent_in: AgentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    agent = Agent(**agent_in.model_dump(), created_by=current_user.id)
    db.add(agent)
    db.commit()
    db.refresh(agent)
    return agent


@router.put("/{agent_id}", response_model=AgentOut)
def update_agent(
    agent_id: int,
    agent_in: AgentUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    agent = db.query(Agent).filter(Agent.id == agent_id).first()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found.")
    for k, v in agent_in.model_dump(exclude_unset=True).items():
        setattr(agent, k, v)
    db.commit()
    db.refresh(agent)
    return agent


@router.delete("/{agent_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_agent(
    agent_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    agent = db.query(Agent).filter(Agent.id == agent_id).first()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found.")
    db.delete(agent)
    db.commit()


@router.post("/{agent_id}/ping")
async def ping_agent(
    agent_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    agent = db.query(Agent).filter(Agent.id == agent_id).first()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found.")
    res = await check_agent_health(
        endpoint_url=agent.endpoint_url,
        adapter_type=agent.adapter_type,
        request_field=agent.request_field,
        response_field=agent.response_field,
        headers=agent.headers_json or {},
        timeout_seconds=min(8.0, agent.timeout_seconds or 5.0),
    )
    agent.status = res["status"]
    db.commit()
    return res


@router.get("/{agent_id}/demo-mode")
async def get_demo_mode(
    agent_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    agent = db.query(Agent).filter(Agent.id == agent_id).first()
    if not agent or not agent.admin_config_url:
        return {"supported": False, "mode": "external"}
    try:
        async with httpx.AsyncClient(timeout=4.0, trust_env=not is_local_url(agent.admin_config_url)) as client:
            r = await client.get(agent.admin_config_url)
        if r.status_code == 200:
            data = r.json()
            return {"supported": True, **data}
    except Exception as exc:
        return {"supported": True, "mode": "unreachable", "error": str(exc)}
    return {"supported": True, "mode": "unknown"}


@router.post("/{agent_id}/demo-mode")
async def set_demo_mode(
    agent_id: int,
    toggle: DemoModeToggle,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    agent = db.query(Agent).filter(Agent.id == agent_id).first()
    if not agent or not agent.admin_config_url:
        raise HTTPException(status_code=400, detail="Agent does not expose a demo admin config endpoint.")
    try:
        async with httpx.AsyncClient(timeout=4.0, trust_env=not is_local_url(agent.admin_config_url)) as client:
            r = await client.post(agent.admin_config_url, json=toggle.model_dump())
        r.raise_for_status()
        cache_clear()  # Invalidate cached responses whenever agent security mode changes
        return {"supported": True, **r.json()}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Failed to toggle demo agent mode: {exc}")
