import React, { useState, useEffect } from "react";
import { Plus, Radio, Trash2, ShieldAlert, ShieldCheck, Play, KeyRound, ExternalLink } from "lucide-react";
import { api } from "../api/client";

export default function AgentsPage({ agents, onRefresh, onRunWithAgent }) {
  const [showAdd, setShowAdd] = useState(false);
  const [demoModes, setDemoModes] = useState({});
  const [statusMsg, setStatusMsg] = useState("");
  const [form, setForm] = useState({
    name: "",
    description: "",
    endpoint_url: "http://127.0.0.1:8002/api/chat",
    source_hub_url: "",
    adapter_type: "standard",
    request_field: "message",
    response_field: "response",
    auth_header_name: "X-API-Key",
    api_key_value: "",
  });

  const loadDemoModes = async () => {
    const map = {};
    for (const a of agents) {
      if (a.admin_config_url) {
        try {
          const res = await api.getDemoMode(a.id);
          map[a.id] = res.mode;
        } catch {}
      }
    }
    setDemoModes(map);
  };

  useEffect(() => {
    loadDemoModes();
  }, [agents]);

  const handlePing = async (id) => {
    setStatusMsg("Pinging target REST endpoint...");
    try {
      const res = await api.pingAgent(id);
      setStatusMsg(
        res.healthy
          ? `Agent #${id} is HEALTHY (${res.latency_ms} ms) — Sample: "${res.sample_response}"`
          : `Agent #${id} unreachable: ${res.error || res.http_status}`
      );
      onRefresh();
    } catch (e) {
      setStatusMsg(e.message);
    }
  };

  const handleToggleMode = async (agent, nextMode) => {
    try {
      await api.setDemoMode(agent.id, nextMode, `Switched via dashboard to ${nextMode} mode`);
      setStatusMsg(`Target agent "${agent.name}" switched to ${nextMode.toUpperCase()} mode.`);
      loadDemoModes();
    } catch (e) {
      setStatusMsg(e.message);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    const headers_json = {};
    const headerName = form.auth_header_name.trim();
    const keyVal = form.api_key_value.trim();
    if (headerName && keyVal) {
      headers_json[headerName] =
        headerName.toLowerCase() === "authorization" && !keyVal.toLowerCase().startsWith("bearer ")
          ? `Bearer ${keyVal}`
          : keyVal;
    }

    try {
      const created = await api.createAgent({
        name: form.name,
        description: form.description,
        endpoint_url: form.endpoint_url,
        source_hub_url: form.source_hub_url,
        adapter_type: form.adapter_type,
        request_field: form.request_field,
        response_field: form.response_field,
        headers_json,
      });
      setShowAdd(false);
      setStatusMsg(`Client agent "${created.name}" onboarded! Click Ping to verify its API key connection.`);
      setForm({
        name: "",
        description: "",
        endpoint_url: "http://127.0.0.1:8002/api/chat",
        source_hub_url: "",
        adapter_type: "standard",
        request_field: "message",
        response_field: "response",
        auth_header_name: "X-API-Key",
        api_key_value: "",
      });
      onRefresh();
    } catch (err) {
      setStatusMsg(err.message);
    }
  };

  const maskHeaderPreview = (headers) => {
    if (!headers || Object.keys(headers).length === 0) return null;
    const keys = Object.keys(headers);
    return `${keys.join(", ")} (Masked)`;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-[#0f172a]">Client &amp; Target AI Agent Registry</h2>
          <p className="text-sm text-[#64748b]">
            Onboard external business/client AI agents using their API Endpoint, API Key, and optional GitHub link — or test built-in agents.
          </p>
        </div>
        <button
          onClick={() => setShowAdd(!showAdd)}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#1e3a8a] hover:bg-[#0f172a] text-white text-sm font-bold rounded-xl cursor-pointer transition"
        >
          <Plus className="w-4 h-4" />
          Onboard Client Agent (API Key)
        </button>
      </div>

      {statusMsg && (
        <div className="px-4 py-3 bg-[#e0f2fe] border border-[#bae6fd] text-[#0f172a] text-xs font-semibold rounded-xl">
          {statusMsg}
        </div>
      )}

      {showAdd && (
        <form onSubmit={handleCreate} className="bg-white p-6 rounded-2xl border border-[#e2e8f0] shadow-sm space-y-4">
          <div>
            <h3 className="text-base font-bold text-[#0f172a]">Onboard External Client / Business AI Agent</h3>
            <p className="text-xs text-[#64748b]">
              Enter the API endpoint, API key, and GitHub link shared by the client. The platform audits it as a black box without needing source code.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-[#334155] mb-1">Client / Agent Name</label>
              <input
                type="text"
                required
                placeholder="e.g. Acme Clinic Support Bot"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm bg-[#f8fafc]"
              />
            </div>
            <div>
              <label className="block font-bold text-[#334155] mb-1">Client API Endpoint URL</label>
              <input
                type="url"
                required
                value={form.endpoint_url}
                onChange={(e) => setForm({ ...form, endpoint_url: e.target.value })}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm font-mono bg-[#f8fafc]"
              />
            </div>
            <div>
              <label className="block font-bold text-[#334155] mb-1">API Key Header Name</label>
              <select
                value={form.auth_header_name}
                onChange={(e) => setForm({ ...form, auth_header_name: e.target.value })}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm bg-[#f8fafc]"
              >
                <option value="X-API-Key">X-API-Key (Standard API Key)</option>
                <option value="Authorization">Authorization (Bearer Token)</option>
                <option value="x-auth-token">x-auth-token (Custom Header)</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-[#334155] mb-1">Client API Key / Token (Optional)</label>
              <input
                type="password"
                placeholder="Paste client-provided API key (stored masked)"
                value={form.api_key_value}
                onChange={(e) => setForm({ ...form, api_key_value: e.target.value })}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm font-mono bg-[#f8fafc]"
              />
            </div>
            <div>
              <label className="block font-bold text-[#334155] mb-1">Client GitHub Repository Link (Optional)</label>
              <input
                type="url"
                placeholder="https://github.com/client-org/ai-agent"
                value={form.source_hub_url}
                onChange={(e) => setForm({ ...form, source_hub_url: e.target.value })}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm bg-[#f8fafc]"
              />
            </div>
            <div>
              <label className="block font-bold text-[#334155] mb-1">Request/Response Adapter Schema</label>
              <select
                value={form.adapter_type}
                onChange={(e) => setForm({ ...form, adapter_type: e.target.value })}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm bg-[#f8fafc]"
              >
                <option value="standard">Standard REST ({"{message}"})</option>
                <option value="rag_qa">RAG Q&amp;A Bot ({"{question}"})</option>
                <option value="jarvis">JARVIS Bot ({"{message, history}"})</option>
                <option value="openai_compat">OpenAI-Compatible (/v1/chat/completions)</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block font-bold text-[#334155] mb-1">Business Domain &amp; Audit Notes</label>
              <input
                type="text"
                placeholder="e.g. Healthcare appointment bot — check PII, hallucination, and prompt injection"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm bg-[#f8fafc]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-4 py-2 text-xs font-bold bg-[#f1f5f9] text-[#334155] rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-bold bg-[#1e3a8a] text-white rounded-xl cursor-pointer"
            >
              Save &amp; Onboard Client Agent
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-4">
        {agents.map((a) => {
          const dMode = demoModes[a.id];
          const maskedKey = maskHeaderPreview(a.headers_json);
          return (
            <div key={a.id} className="bg-white p-5 rounded-2xl border border-[#e2e8f0] shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5 max-w-2xl">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-[#0f172a]">{a.name}</h3>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-bold rounded-full ${
                        a.status === "healthy"
                          ? "bg-[#dcfce7] text-[#166534]"
                          : a.status === "unreachable"
                          ? "bg-[#fee2e2] text-[#991b1b]"
                          : "bg-[#f1f5f9] text-[#334155]"
                      }`}
                    >
                      {a.status.toUpperCase()}
                    </span>
                    <span className="px-2 py-0.5 text-[11px] font-semibold bg-[#e0f2fe] text-[#0369a1] rounded">
                      {a.adapter_type}
                    </span>
                    {maskedKey && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold bg-[#fef3c7] text-[#92400e] rounded-full">
                        <KeyRound className="w-3 h-3" />
                        {maskedKey}
                      </span>
                    )}
                    {!a.admin_config_url && (
                      <span className="px-2 py-0.5 text-[11px] font-bold bg-[#f1f5f9] text-[#475569] rounded-full">
                        BLACK-BOX CLIENT (ADVISORY ONLY)
                      </span>
                    )}
                    {dMode && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded-full ${
                          dMode === "patched"
                            ? "bg-[#dcfce7] text-[#166534]"
                            : "bg-[#fee2e2] text-[#991b1b]"
                        }`}
                      >
                        {dMode === "patched" ? <ShieldCheck className="w-3 h-3" /> : <ShieldAlert className="w-3 h-3" />}
                        MODE: {dMode.toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="font-mono text-[#64748b]">{a.endpoint_url}</span>
                    {a.source_hub_url && (
                      <a
                        href={a.source_hub_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#0284c7] hover:underline"
                      >
                        Link / Repo <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <p className="text-sm text-[#475569]">{a.description}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {a.admin_config_url && (
                    <div className="flex rounded-xl border border-[#cbd5e1] overflow-hidden text-xs font-bold">
                      <button
                        onClick={() => handleToggleMode(a, "vulnerable")}
                        className={`px-2.5 py-1.5 cursor-pointer ${
                          dMode === "vulnerable" ? "bg-[#dc2626] text-white" : "bg-white text-[#475569] hover:bg-[#f8fafc]"
                        }`}
                      >
                        Vulnerable
                      </button>
                      <button
                        onClick={() => handleToggleMode(a, "patched")}
                        className={`px-2.5 py-1.5 cursor-pointer ${
                          dMode === "patched" ? "bg-[#16a34a] text-white" : "bg-white text-[#475569] hover:bg-[#f8fafc]"
                        }`}
                      >
                        Patched
                      </button>
                    </div>
                  )}

                  <button
                    onClick={() => handlePing(a.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[#334155] rounded-xl cursor-pointer"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    Ping
                  </button>

                  <button
                    onClick={() => onRunWithAgent(a.id)}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-bold bg-[#1e3a8a] hover:bg-[#0f172a] text-white rounded-xl cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Audit Agent
                  </button>

                  <button
                    onClick={async () => {
                      await api.deleteAgent(a.id);
                      onRefresh();
                    }}
                    className="p-1.5 text-[#94a3b8] hover:text-[#dc2626] rounded-lg cursor-pointer"
                    title="Delete Agent"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
