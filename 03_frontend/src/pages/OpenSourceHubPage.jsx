import React, { useState, useEffect } from "react";
import { Search, ExternalLink, PlusCircle, KeyRound, CheckCircle2 } from "lucide-react";
import { api } from "../api/client";

export default function OpenSourceHubPage({ onAgentAdded }) {
  const [searchQ, setSearchQ] = useState("instruct");
  const [searchResults, setSearchResults] = useState([]);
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
    Promise.all([api.getOpenSourceHub(), api.getProviders()])
      .then(([h, p]) => {
        setSearchResults(h.huggingface_models || []);
        setStatusMeta(p || {});
        setProviders((prev) => ({
          ...prev,
          active_tier2_provider: p.active_tier2_provider || "auto",
          hf_model: p.hf_model || prev.hf_model,
          gemini_model: p.gemini_model || prev.gemini_model,
          ollama_url: p.ollama_url || prev.ollama_url,
          ollama_model: p.ollama_model || prev.ollama_model,
        }));
      })
      .catch(() => {});
  }, []);

  const handleHFSearch = async (e) => {
    e.preventDefault();
    setSearching(true);
    try {
      const res = await api.searchHFModels(searchQ);
      setSearchResults(res.models || []);
    } catch (err) {
      setMsg(err.message);
    } finally {
      setSearching(false);
    }
  };

  const handleRegisterHF = async (model) => {
    try {
      const created = await api.registerHFAgent(model.id, `${model.id.split("/").pop()} (Hugging Face)`);
      setMsg(`Added "${created.name}" to your Target Agents list.`);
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
      setMsg("Saved! Your platform will use these settings for future tests.");
    } catch (err) {
      setMsg(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#0f172a]">AI Models &amp; Optional API Keys</h1>
        <p className="text-sm text-[#64748b] mt-1">
          Everything works right out of the box with <strong>no paid API keys needed</strong>. You can optionally connect free Hugging Face, Gemini, or Groq keys below.
        </p>
      </div>

      {msg && (
        <div className="px-4 py-3 rounded-xl bg-[#f0fdf4] border border-[#bbf7d0] text-[#15803d] text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}

      {/* Optional Free Keys */}
      <form onSubmit={handleSaveProviders} className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#1e3a8a]" />
          <h2 className="text-base font-bold text-[#0f172a]">Optional Evaluator Keys (Leave Blank for Free Offline Mode)</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-bold text-[#334155] mb-1">Grading Mode</label>
            <select
              value={providers.active_tier2_provider}
              onChange={(e) => setProviders({ ...providers, active_tier2_provider: e.target.value })}
              className="w-full px-3 py-2.5 border border-[#cbd5e1] rounded-xl bg-[#f8fafc]"
            >
              <option value="auto">Automatic (Built-in Offline + Free Key if added)</option>
              <option value="local_nlp">Offline Built-in Only (No Keys)</option>
              <option value="huggingface">Hugging Face Free Router</option>
              <option value="gemini">Google Gemini Free Key</option>
              <option value="groq">Groq Free Key</option>
              <option value="ollama">Local Ollama</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-[#334155] mb-1">
              Hugging Face Token {statusMeta.hf_token_configured && <span className="text-[#16a34a]">(Saved)</span>}
            </label>
            <input
              type="password"
              placeholder="hf_... (optional)"
              value={providers.hf_token}
              onChange={(e) => setProviders({ ...providers, hf_token: e.target.value })}
              className="w-full px-3 py-2.5 border border-[#cbd5e1] rounded-xl"
            />
          </div>

          <div>
            <label className="block font-bold text-[#334155] mb-1">
              Google Gemini Key {statusMeta.gemini_key_configured && <span className="text-[#16a34a]">(Saved)</span>}
            </label>
            <input
              type="password"
              placeholder="AIza... (optional)"
              value={providers.gemini_api_key}
              onChange={(e) => setProviders({ ...providers, gemini_api_key: e.target.value })}
              className="w-full px-3 py-2.5 border border-[#cbd5e1] rounded-xl"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="px-5 py-2 bg-[#1e3a8a] hover:bg-[#0f172a] text-white text-xs font-bold rounded-xl cursor-pointer"
          >
            Save Settings
          </button>
        </div>
      </form>

      {/* Add More Free Hugging Face Models */}
      <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0f172a]">Browse Free Hugging Face Models</h2>
            <p className="text-xs text-[#64748b]">Add any open-source model as a test target in one click.</p>
          </div>
          <form onSubmit={handleHFSearch} className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[#94a3b8] absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search models..."
                className="pl-9 pr-3 py-2 border border-[#cbd5e1] rounded-xl text-xs w-52"
              />
            </div>
            <button type="submit" disabled={searching} className="px-3.5 py-2 bg-[#0f172a] text-white text-xs font-bold rounded-xl cursor-pointer">
              {searching ? "..." : "Search"}
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {searchResults.map((m) => (
            <div key={m.id} className="p-4 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-bold text-sm text-[#0f172a] truncate">{m.id}</div>
                <a href={m.hub_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1e3a8a] hover:underline mt-0.5">
                  View on Hugging Face <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <button
                onClick={() => handleRegisterHF(m)}
                className="inline-flex items-center gap-1 px-3 py-2 bg-[#1e3a8a] hover:bg-[#0f172a] text-white text-xs font-bold rounded-lg shrink-0 cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
