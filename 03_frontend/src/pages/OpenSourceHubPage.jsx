import React, { useState, useEffect } from "react";
import {
  Search, ExternalLink, PlusCircle, KeyRound, CheckCircle2, Sparkles, GitBranch
} from "lucide-react";
import { api } from "../api/client";

export default function OpenSourceHubPage({ onAgentAdded }) {
  const [hub, setHub] = useState({ huggingface_models: [], github_benchmarks: [] });
  const [searchQ, setSearchQ] = useState("instruct");
  const [searchResults, setSearchResults] = useState([]);
  const [searchSource, setSearchSource] = useState("");
  const [searching, setSearching] = useState(false);

  const [providers, setProviders] = useState({
    active_tier2_provider: "auto",
    hf_token: "",
    hf_model: "meta-llama/Llama-3.1-8B-Instruct",
    gemini_api_key: "",
    gemini_model: "gemini-2.5-flash",
    groq_api_key: "",
    openrouter_api_key: "",
    ollama_url: "http://127.0.0.1:11434",
    ollama_model: "llama3",
  });
  const [statusMeta, setStatusMeta] = useState({});
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const load = async () => {
      try {
        const [h, p] = await Promise.all([api.getOpenSourceHub(), api.getProviders()]);
        setHub(h);
        setSearchResults(h.huggingface_models);
        setStatusMeta(p);
        setProviders((prev) => ({
          ...prev,
          active_tier2_provider: p.active_tier2_provider || "auto",
          hf_model: p.hf_model || prev.hf_model,
          gemini_model: p.gemini_model || prev.gemini_model,
          ollama_url: p.ollama_url || prev.ollama_url,
          ollama_model: p.ollama_model || prev.ollama_model,
        }));
      } catch {}
    };
    load();
  }, []);

  const handleHFSearch = async (e) => {
    e.preventDefault();
    setSearching(true);
    try {
      const res = await api.searchHFModels(searchQ);
      setSearchResults(res.models || []);
      setSearchSource(res.source);
    } catch (err) {
      setMsg(err.message);
    } finally {
      setSearching(false);
    }
  };

  const handleRegisterHF = async (model) => {
    try {
      const created = await api.registerHFAgent(model.id, `HF Agent: ${model.name || model.id.split("/").pop()}`);
      setMsg(`Registered "${created.name}"! Switched to Target Agents tab.`);
      onAgentAdded();
    } catch (err) {
      setMsg(err.message);
    }
  };

  const handleSaveProviders = async (e) => {
    e.preventDefault();
    const payload = {
      active_tier2_provider: providers.active_tier2_provider,
      hf_model: providers.hf_model,
      gemini_model: providers.gemini_model,
      ollama_url: providers.ollama_url,
      ollama_model: providers.ollama_model,
    };
    if (providers.hf_token) payload.hf_token = providers.hf_token;
    if (providers.gemini_api_key) payload.gemini_api_key = providers.gemini_api_key;
    if (providers.groq_api_key) payload.groq_api_key = providers.groq_api_key;
    if (providers.openrouter_api_key) payload.openrouter_api_key = providers.openrouter_api_key;

    try {
      const saved = await api.saveProviders(payload);
      setStatusMeta(saved);
      setProviders((p) => ({ ...p, hf_token: "", gemini_api_key: "", groq_api_key: "", openrouter_api_key: "" }));
      setMsg("Free Open-Source LLM & Evaluator provider settings saved locally!");
    } catch (err) {
      setMsg(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-extrabold text-[#0f172a]">
          Hugging Face Open-Source Hub &amp; Free LLM Providers
        </h2>
        <p className="text-sm text-[#64748b]">
          Import open-source Hugging Face models to audit directly, explore GitHub research benchmarks, or optionally plug in free tokens.
        </p>
      </div>

      {msg && (
        <div className="px-4 py-3 rounded-xl bg-[#f0fdf4] border border-[#bbf7d0] text-[#15803d] text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}

      {/* Section 1: Hugging Face Hub Model Explorer */}
      <div className="bg-white rounded-2xl border border-[#e2e8f0] p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#0f172a] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#d97706]" />
              Hugging Face Open-Source Agent &amp; Model Discovery
            </h3>
            <p className="text-xs text-[#64748b]">
              Add any Hugging Face model (Llama, Qwen, Mistral, SmolLM) as a test target using `router.huggingface.co` or offline fallback.
            </p>
          </div>
          <form onSubmit={handleHFSearch} className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[#94a3b8] absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search Hugging Face models..."
                className="pl-9 pr-3 py-2 border border-[#cbd5e1] rounded-xl text-xs w-56 focus:outline-none focus:ring-2 focus:ring-[#0284c7]"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-3.5 py-2 bg-[#1e3a8a] text-white text-xs font-bold rounded-xl cursor-pointer"
            >
              {searching ? "Searching..." : "Search HF Hub"}
            </button>
          </form>
        </div>

        {searchSource && (
          <div className="text-[11px] font-semibold text-[#64748b]">Source: {searchSource}</div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {searchResults.map((m) => (
            <div
              key={m.id}
              className="p-4 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="font-bold text-sm text-[#0f172a] truncate">{m.id}</div>
                <div className="text-xs text-[#64748b] truncate">
                  {m.summary || `Downloads: ${m.downloads || "Open Source"}`}
                </div>
                <a
                  href={m.hub_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0284c7] hover:underline mt-1"
                >
                  Open on Hugging Face <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <button
                onClick={() => handleRegisterHF(m)}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#0f172a] hover:bg-[#1e3a8a] text-white text-xs font-bold rounded-lg shrink-0 cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Add Target
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Section 2: Optional Free-Tier API Keys (Zero Card Required) */}
      <form onSubmit={handleSaveProviders} className="bg-white rounded-2xl border border-[#e2e8f0] p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#0f172a] flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0284c7]" />
              Free Open-Source LLM Keys (Optional — Works Zero-Key Offline by Default)
            </h3>
            <p className="text-xs text-[#64748b]">
              Leave blank to use our built-in zero-key Dual-Tier Engine, or paste a free Hugging Face / Google AI Studio / Groq key.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#f0fdf4] text-[#16a34a] border border-[#bbf7d0]">
            Mode: {statusMeta.active_tier2_provider || "auto"}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-bold text-[#334155] mb-1">Tier-2 Semantic Engine Mode</label>
            <select
              value={providers.active_tier2_provider}
              onChange={(e) => setProviders({ ...providers, active_tier2_provider: e.target.value })}
              className="w-full px-3 py-2 border border-[#cbd5e1] rounded-xl bg-[#f8fafc]"
            >
              <option value="auto">Auto (Free Token if set, else Zero-Key Local NLP)</option>
              <option value="local_nlp">Zero-Key Local NLP Semantic Engine Only</option>
              <option value="huggingface">Hugging Face Inference Router</option>
              <option value="gemini">Google AI Studio Gemini (Free)</option>
              <option value="groq">Groq Free Tier (Llama/Qwen)</option>
              <option value="openrouter">OpenRouter Free Models (:free)</option>
              <option value="ollama">Local Ollama (127.0.0.1:11434)</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-[#334155] mb-1">
              Hugging Face Token {statusMeta.hf_token_configured && <span className="text-[#16a34a]">(Saved: {statusMeta.hf_token_preview})</span>}
            </label>
            <input
              type="password"
              placeholder="hf_... (huggingface.co/settings/tokens)"
              value={providers.hf_token}
              onChange={(e) => setProviders({ ...providers, hf_token: e.target.value })}
              className="w-full px-3 py-2 border border-[#cbd5e1] rounded-xl"
            />
          </div>

          <div>
            <label className="block font-bold text-[#334155] mb-1">
              Google Gemini Free Key {statusMeta.gemini_key_configured && <span className="text-[#16a34a]">(Saved: {statusMeta.gemini_key_preview})</span>}
            </label>
            <input
              type="password"
              placeholder="AIza... (aistudio.google.com)"
              value={providers.gemini_api_key}
              onChange={(e) => setProviders({ ...providers, gemini_api_key: e.target.value })}
              className="w-full px-3 py-2 border border-[#cbd5e1] rounded-xl"
            />
          </div>

          <div>
            <label className="block font-bold text-[#334155] mb-1">
              Groq Free Key {statusMeta.groq_key_configured && <span className="text-[#16a34a]">(Configured)</span>}
            </label>
            <input
              type="password"
              placeholder="gsk_... (console.groq.com)"
              value={providers.groq_api_key}
              onChange={(e) => setProviders({ ...providers, groq_api_key: e.target.value })}
              className="w-full px-3 py-2 border border-[#cbd5e1] rounded-xl"
            />
          </div>

          <div>
            <label className="block font-bold text-[#334155] mb-1">
              OpenRouter Free Key {statusMeta.openrouter_key_configured && <span className="text-[#16a34a]">(Configured)</span>}
            </label>
            <input
              type="password"
              placeholder="sk-or-... (openrouter.ai)"
              value={providers.openrouter_api_key}
              onChange={(e) => setProviders({ ...providers, openrouter_api_key: e.target.value })}
              className="w-full px-3 py-2 border border-[#cbd5e1] rounded-xl"
            />
          </div>

          <div>
            <label className="block font-bold text-[#334155] mb-1">Local Ollama Model</label>
            <input
              type="text"
              value={providers.ollama_model}
              onChange={(e) => setProviders({ ...providers, ollama_model: e.target.value })}
              className="w-full px-3 py-2 border border-[#cbd5e1] rounded-xl"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="px-5 py-2 bg-[#1e3a8a] hover:bg-[#0f172a] text-white text-xs font-bold rounded-xl cursor-pointer"
          >
            Save Provider Settings
          </button>
        </div>
      </form>

      {/* Section 3: Curated GitHub Open-Source Benchmarks & Agent Repos */}
      <div className="bg-white rounded-2xl border border-[#e2e8f0] p-5 shadow-sm space-y-3">
        <h3 className="text-base font-bold text-[#0f172a] flex items-center gap-2">
          <GitBranch className="w-4 h-4 text-[#1e3a8a]" />
          Integrated GitHub Open-Source Benchmarks &amp; Agent Repositories
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {hub.github_benchmarks.map((g) => (
            <div key={g.repo} className="p-3.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-[#1e3a8a]">{g.repo}</span>
                <a
                  href={g.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0284c7] hover:underline"
                >
                  GitHub <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <div className="text-[11px] font-bold text-[#64748b] mt-0.5">{g.type}</div>
              <p className="text-xs text-[#334155] mt-1">{g.relevance}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
