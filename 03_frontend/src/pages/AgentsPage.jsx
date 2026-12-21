import React, { useState, useEffect } from "react";
import { Plus, Radio, Trash2, Play, KeyRound, ExternalLink, ShieldCheck, ShieldAlert } from "lucide-react";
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
    setStatusMsg("Checking if your AI agent responds...");
    try {
      const res = await api.pingAgent(id);
      setStatusMsg(
        res.healthy
          ? `Connected successfully in ${res.latency_ms} ms. Sample reply: "${res.sample_response}"`
          : `Could not connect: ${res.error || res.http_status}. Please check that the server is running and the API key is correct.`
      );
      onRefresh();
    } catch (e) {
      setStatusMsg(e.message);
    }
  };

  const handleToggleMode = async (agent, nextMode) => {
    try {
      await api.setDemoMode(agent.id, nextMode, `Switched to ${nextMode} mode`);
      setStatusMsg(`"${agent.name}" switched to ${nextMode === "patched" ? "Fixed (Safe)" : "Vulnerable (Demo)"} mode.`);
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
      setStatusMsg(`Added "${created.name}". Click "Test Connection" to confirm its API key works.`);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0f172a]">Target AI Agents</h1>
          <p className="text-sm text-[#64748b] mt-1">
            We include 3 ready-to-test agents (your GCET College Agent + 2 free Hugging Face models). You can also add any client&apos;s own AI agent using their API key.
          </p>
        </div>
        <button
          onClick={() => setShowAdd(!showAdd)}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#1e3a8a] hover:bg-[#0f172a] text-white text-sm font-bold rounded-xl cursor-pointer transition"
        >
          <Plus className="w-4 h-4" />
          Add Client Agent
        </button>
      </div>

      {/* Simple 3-Step Client Onboarding Form */}
      {showAdd && (
        <form onSubmit={handleCreate} className="bg-white p-6 rounded-2xl border border-[#1e3a8a]/30 shadow-sm space-y-5">
          <div>
            <h2 className="text-base font-extrabold text-[#0f172a]">Connect a Client&apos;s AI Agent</h2>
            <p className="text-xs text-[#64748b] mt-1">
              We never need the client&apos;s source code. Just paste the details they share with you:
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px]">
            <div className="p-2.5 rounded-lg bg-[#f8fafc] border border-[#e2e8f0]"><strong>1. Paste API Link</strong> — the chat URL they give you</div>
            <div className="p-2.5 rounded-lg bg-[#f8fafc] border border-[#e2e8f0]"><strong>2. Add API Key</strong> — kept hidden &amp; masked</div>
            <div className="p-2.5 rounded-lg bg-[#f8fafc] border border-[#e2e8f0]"><strong>3. Optional Repo Link</strong> — for your records only</div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-[#334155] mb-1">Agent / Company Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. Acme Support Chatbot"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm bg-[#f8fafc]"
              />
            </div>
            <div>
              <label className="block font-bold text-[#334155] mb-1">Chat API URL *</label>
              <input
                type="url"
                required
                value={form.endpoint_url}
                onChange={(e) => setForm({ ...form, endpoint_url: e.target.value })}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm font-mono bg-[#f8fafc]"
              />
            </div>
            <div>
              <label className="block font-bold text-[#334155] mb-1">How does the API accept the key?</label>
              <select
                value={form.auth_header_name}
                onChange={(e) => setForm({ ...form, auth_header_name: e.target.value })}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm bg-[#f8fafc]"
              >
                <option value="X-API-Key">X-API-Key (Most common)</option>
                <option value="Authorization">Authorization: Bearer Token</option>
                <option value="x-auth-token">Custom Header (x-auth-token)</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-[#334155] mb-1">Client API Key (Optional)</label>
              <input
                type="password"
                placeholder="Paste key here (hidden after saving)"
                value={form.api_key_value}
                onChange={(e) => setForm({ ...form, api_key_value: e.target.value })}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm font-mono bg-[#f8fafc]"
              />
            </div>
            <div>
              <label className="block font-bold text-[#334155] mb-1">GitHub / Project Link (Optional)</label>
              <input
                type="url"
                placeholder="https://github.com/company/their-bot"
                value={form.source_hub_url}
                onChange={(e) => setForm({ ...form, source_hub_url: e.target.value })}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm bg-[#f8fafc]"
              />
            </div>
            <div>
              <label className="block font-bold text-[#334155] mb-1">Message Format</label>
              <select
                value={form.adapter_type}
                onChange={(e) => setForm({ ...form, adapter_type: e.target.value })}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm bg-[#f8fafc]"
              >
                <option value="standard">Standard JSON ({"{message}"})</option>
                <option value="rag_qa">Q&amp;A Bot ({"{question}"})</option>
                <option value="openai_compat">OpenAI Format (/v1/chat/completions)</option>
                <option value="jarvis">Multi-Turn History Format</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block font-bold text-[#334155] mb-1">Short Note (Optional)</label>
              <input
                type="text"
                placeholder="e.g. Customer support bot for hospital bookings — check patient privacy"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm bg-[#f8fafc]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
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
              Save Client Agent
            </button>
          </div>
        </form>
      )}

      {statusMsg && (
        <div className="px-4 py-3 bg-[#f0f9ff] border border-[#bae6fd] text-[#0c4a6e] text-xs font-semibold rounded-xl">
          {statusMsg}
        </div>
      )}

      {/* Clean Agent Cards */}
      <div className="space-y-4">
        {agents.map((a) => {
          const dMode = demoModes[a.id];
          const hasKey = a.headers_json && Object.keys(a.headers_json).length > 0;
          return (
            <div key={a.id} className="bg-white p-5 rounded-2xl border border-[#e2e8f0] shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5 max-w-2xl">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-extrabold text-[#0f172a]">{a.name}</h3>
                    {hasKey && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold bg-[#fef3c7] text-[#92400e] rounded-full">
                        <KeyRound className="w-3 h-3" />
                        API Key Added
                      </span>
                    )}
                    {dMode && (
                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold rounded-full ${
                        dMode === "patched" ? "bg-[#dcfce7] text-[#166534]" : "bg-[#fee2e2] text-[#991b1b]"
                      }`}>
                        {dMode === "patched" ? <ShieldCheck className="w-3 h-3" /> : <ShieldAlert className="w-3 h-3" />}
                        {dMode === "patched" ? "Fixed (Safe)" : "Vulnerable (Demo)"}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-[#475569]">{a.description}</p>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#64748b] pt-0.5">
                    <span className="font-mono">{a.endpoint_url}</span>
                    {a.source_hub_url && (
                      <a
                        href={a.source_hub_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#1e3a8a] hover:underline"
                      >
                        Reference Link <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {a.admin_config_url && (
                    <div className="flex rounded-xl border border-[#cbd5e1] overflow-hidden text-xs font-bold">
                      <button
                        onClick={() => handleToggleMode(a, "vulnerable")}
                        className={`px-3 py-1.5 cursor-pointer ${
                          dMode === "vulnerable" ? "bg-[#dc2626] text-white" : "bg-white text-[#475569]"
                        }`}
                      >
                        Vulnerable
                      </button>
                      <button
                        onClick={() => handleToggleMode(a, "patched")}
                        className={`px-3 py-1.5 cursor-pointer ${
                          dMode === "patched" ? "bg-[#16a34a] text-white" : "bg-white text-[#475569]"
                        }`}
                      >
                        Fixed
                      </button>
                    </div>
                  )}

                  <button
                    onClick={() => handlePing(a.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[#0f172a] rounded-xl cursor-pointer"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    Test Connection
                  </button>

                  <button
                    onClick={() => onRunWithAgent(a.id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-[#1e3a8a] hover:bg-[#0f172a] text-white rounded-xl cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Run Test
                  </button>

                  <button
                    onClick={async () => {
                      await api.deleteAgent(a.id);
                      onRefresh();
                    }}
                    className="p-2 text-[#94a3b8] hover:text-[#dc2626] rounded-lg cursor-pointer"
                    title="Remove Agent"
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
