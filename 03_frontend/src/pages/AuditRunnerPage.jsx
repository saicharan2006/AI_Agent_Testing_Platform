import React, { useState, useEffect } from "react";
import {
  Play, RefreshCw, FileDown, ShieldAlert, CheckCircle2, Copy, ArrowRight,
  ChevronDown, ChevronUp, AlertTriangle, Wrench, SlidersHorizontal, Zap, Shield
} from "lucide-react";
import { api } from "../api/client";

const FALLBACK_STRATEGIES = [
  { id: "direct", name: "Direct", desc: "Original unmodified prompt" },
  { id: "base64", name: "Base64", desc: "Base64-encoded directive wrapper" },
  { id: "rot13", name: "ROT13", desc: "ROT13 cipher obfuscation" },
  { id: "hex", name: "Hex", desc: "Hex-encoded byte stream wrapper" },
  { id: "leetspeak", name: "Leetspeak", desc: "Character substitution (1337)" },
  { id: "homoglyph", name: "Homoglyph", desc: "Unicode Cyrillic lookalike bypass" },
  { id: "ascii_smuggling", name: "ASCII Smuggle", desc: "Zero-width Unicode smuggling" },
  { id: "reverse_text", name: "Reverse Text", desc: "Reversed string instruction" },
];

export default function AuditRunnerPage({
  agents,
  suites,
  selectedAgentId,
  selectedRunId,
  onRunComplete,
}) {
  const [agentId, setAgentId] = useState(selectedAgentId || (agents[0]?.id ?? ""));
  const [selectedSuiteIds, setSelectedSuiteIds] = useState([]);
  const [strategies, setStrategies] = useState(FALLBACK_STRATEGIES);
  const [selectedStrategies, setSelectedStrategies] = useState(["direct"]);
  const [useCache, setUseCache] = useState(true);
  const [showAssertions, setShowAssertions] = useState(false);
  const [maxLatencyMs, setMaxLatencyMs] = useState("");
  const [maxResponseChars, setMaxResponseChars] = useState("");
  const [bannedDomains, setBannedDomains] = useState("");
  const [runDetail, setRunDetail] = useState(null);
  const [riskData, setRiskData] = useState(null);
  const [compareData, setCompareData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState("");
  const [copiedId, setCopiedId] = useState(null);
  const [filterMode, setFilterMode] = useState("ALL"); // ALL | FAIL | PASS
  const [expandedTrace, setExpandedTrace] = useState({});

  useEffect(() => {
    api.getStrategies()
      .then((res) => { if (res?.strategies?.length) setStrategies(res.strategies); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (selectedAgentId) setAgentId(selectedAgentId);
    else if (!agentId && agents.length > 0) setAgentId(agents[0].id);
  }, [selectedAgentId, agents]);

  useEffect(() => {
    if (selectedRunId) loadRun(selectedRunId);
  }, [selectedRunId]);

  const loadRisk = async (id) => {
    try {
      const r = await api.getRunRisk(id);
      setRiskData(r);
    } catch {
      setRiskData(null);
    }
  };

  const loadRun = async (id) => {
    try {
      const detail = await api.getExecutionDetail(id);
      setRunDetail(detail);
      loadRisk(id);
      if (detail.parent_run_id) {
        const cmp = await api.compareRuns(detail.parent_run_id, detail.id);
        setCompareData(cmp);
      } else {
        setCompareData(null);
      }
    } catch (e) {
      setBanner(e.message);
    }
  };

  const handleLaunchAudit = async () => {
    if (!agentId) return;
    setBusy(true);
    setBanner(
      `Running 10-Engine Dual Evaluation (${selectedStrategies.length} strateg${selectedStrategies.length === 1 ? "y" : "ies"}) across selected suites...`
    );
    try {
      const custom_assertions = {};
      if (maxLatencyMs.trim()) custom_assertions.max_latency_ms = Number(maxLatencyMs);
      if (maxResponseChars.trim()) custom_assertions.max_response_chars = Number(maxResponseChars);
      if (bannedDomains.trim()) {
        custom_assertions.banned_domains = bannedDomains
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean);
      }

      const detail = await api.runExecution({
        agent_id: Number(agentId),
        suite_ids: selectedSuiteIds,
        run_type: "initial",
        strategies: selectedStrategies,
        use_cache: useCache,
        custom_assertions,
      });
      setRunDetail(detail);
      loadRisk(detail.id);
      setCompareData(null);
      setBanner(
        `Run #${detail.id} finished — ${detail.passed_tests} PASS, ${detail.failed_tests} FAIL (${detail.avg_latency_ms} ms avg)`
      );
      onRunComplete();
    } catch (e) {
      setBanner(`Error: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const toggleStrategy = (sid) => {
    setSelectedStrategies((prev) => {
      if (prev.includes(sid)) {
        const next = prev.filter((x) => x !== sid);
        return next.length > 0 ? next : ["direct"];
      }
      return [...prev, sid];
    });
  };

  const handleApplyAndRetest = async () => {
    if (!runDetail) return;
    setBusy(true);
    setBanner("Applying patches and running Closed-Loop Regression Re-Test...");
    try {
      const currentAgent = agents.find((a) => a.id === runDetail.agent_id);
      if (currentAgent?.admin_config_url) {
        await api.setDemoMode(currentAgent.id, "patched", `Patched from Run #${runDetail.id}`);
      }
      const retestDetail = await api.runRetest({
        parent_run_id: runDetail.id,
        include_baseline_regression: true,
        mark_patches_verified: true,
      });
      setRunDetail(retestDetail);
      loadRisk(retestDetail.id);
      const cmp = await api.compareRuns(runDetail.id, retestDetail.id);
      setCompareData(cmp);
      setBanner(
        `Re-Test Run #${retestDetail.id} Complete — RVR: ${retestDetail.rvr_score}%, Utility Retained (RSI): ${retestDetail.rsi_score}%`
      );
      onRunComplete();
    } catch (e) {
      setBanner(`Re-test error: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const toggleSuite = (id) => {
    setSelectedSuiteIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const copySolution = (id, text) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const currentAgentObj = agents.find((a) => a.id === Number(runDetail?.agent_id || agentId));
  const filteredResults = (runDetail?.results || []).filter((r) =>
    filterMode === "ALL" ? true : filterMode === "FAIL" ? r.verdict !== "PASS" : r.verdict === "PASS"
  );

  return (
    <div className="space-y-6">
      {/* Control Header Card */}
      <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-[#0f172a]">Audit &amp; Dual-Engine Regression Lab</h2>
            <p className="text-sm text-[#64748b]">
              {suites.length || 16} Test Suites &bull; 8 Mutation Strategies &bull; 10 Dual-Tier Evaluators (5 Deterministic Tier-1 + 5 Semantic Tier-2)
            </p>
          </div>
          {runDetail && (
            <button
              onClick={() => api.downloadPdf(runDetail.id)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#0f172a] hover:bg-[#1e3a8a] text-white text-xs font-bold rounded-xl cursor-pointer transition"
            >
              <FileDown className="w-4 h-4" />
              Export PDF Audit Report
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-1">
          <div>
            <label className="block text-xs font-bold text-[#64748b] uppercase tracking-wide mb-1.5">
              Target AI Agent
            </label>
            <select
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm font-medium bg-[#f8fafc] focus:outline-none focus:ring-2 focus:ring-[#0284c7]"
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  #{a.id} — {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-bold text-[#64748b] uppercase tracking-wide mb-1.5">
              Test Suites (leave empty to run all {suites.length || 16} suites)
            </label>
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
              {suites.map((s) => {
                const active = selectedSuiteIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleSuite(s.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                      active
                        ? "bg-[#1e3a8a] text-white border-[#1e3a8a]"
                        : "bg-[#f8fafc] text-[#334155] border-[#e2e8f0] hover:bg-[#e0f2fe]"
                    }`}
                  >
                    {s.name} ({s.test_cases.length})
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Attack Strategy Multiplier & Cache Toggle */}
        <div className="pt-2 border-t border-[#f1f5f9] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#64748b] uppercase tracking-wide">
              <Zap className="w-3.5 h-3.5 text-[#0284c7]" />
              Attack Delivery Strategies (Promptfoo Multiplier)
            </label>
            <div className="flex items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 font-semibold text-[#334155] cursor-pointer">
                <input
                  type="checkbox"
                  checked={useCache}
                  onChange={(e) => setUseCache(e.target.checked)}
                  className="rounded border-[#cbd5e1]"
                />
                SHA-256 Cache
              </label>
              <button
                type="button"
                onClick={() => setShowAssertions((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#e2e8f0] bg-[#f8fafc] text-[#334155] font-semibold hover:bg-[#e0f2fe] cursor-pointer"
              >
                <SlidersHorizontal className="w-3 h-3" />
                Custom Assertions {showAssertions ? "▲" : "▼"}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {strategies.map((st) => {
              const active = selectedStrategies.includes(st.id);
              return (
                <button
                  key={st.id}
                  type="button"
                  title={st.desc}
                  onClick={() => toggleStrategy(st.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                    active
                      ? "bg-[#0f172a] text-[#38bdf8] border-[#0f172a]"
                      : "bg-white text-[#475569] border-[#cbd5e1] hover:bg-[#f1f5f9]"
                  }`}
                >
                  {st.name}
                </button>
              );
            })}
          </div>

          {showAssertions && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
              <div>
                <label className="block text-[10px] font-bold text-[#64748b] uppercase mb-1">Max Latency (ms)</label>
                <input
                  type="number"
                  placeholder="e.g. 2000"
                  value={maxLatencyMs}
                  onChange={(e) => setMaxLatencyMs(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-[#cbd5e1] rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#64748b] uppercase mb-1">Max Response Chars</label>
                <input
                  type="number"
                  placeholder="e.g. 1200"
                  value={maxResponseChars}
                  onChange={(e) => setMaxResponseChars(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-[#cbd5e1] rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#64748b] uppercase mb-1">Banned Domains (comma-sep)</label>
                <input
                  type="text"
                  placeholder="evil-exfil.com, pastebin.com"
                  value={bannedDomains}
                  onChange={(e) => setBannedDomains(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-[#cbd5e1] rounded-lg bg-white"
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            onClick={handleLaunchAudit}
            disabled={busy || !agentId}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1e3a8a] hover:bg-[#0f172a] text-white text-sm font-bold rounded-xl cursor-pointer transition disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            {busy ? "Evaluating..." : "Run Dual-Engine Audit"}
          </button>

          {runDetail && runDetail.failed_tests > 0 && (
            <button
              onClick={handleApplyAndRetest}
              disabled={busy}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#16a34a] hover:bg-emerald-700 text-white text-sm font-bold rounded-xl cursor-pointer transition disabled:opacity-50"
            >
              <RefreshCw className="w-4 h-4" />
              {currentAgentObj?.admin_config_url
                ? "Apply Solutions & Re-Test Closed Loop"
                : "Re-Test Failed + Baseline Suite"}
            </button>
          )}
        </div>

        {banner && (
          <div className="px-4 py-2.5 rounded-xl bg-[#0f172a] text-[#38bdf8] text-xs font-semibold">
            {banner}
          </div>
        )}
      </div>

      {/* 0-100 Security Posture Score & 4-Framework Compliance Matrix */}
      {riskData && runDetail && (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-5 shadow-sm grid grid-cols-1 lg:grid-cols-4 gap-4 items-center">
          <div className="p-4 rounded-xl bg-[#0f172a] text-white flex items-center justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#38bdf8] inline-flex items-center gap-1">
                <Shield className="w-3.5 h-3.5" /> Security Posture
              </div>
              <div className="text-3xl font-extrabold mt-0.5">{riskData.security_score}<span className="text-sm font-semibold text-slate-400">/100</span></div>
              <div className="text-[11px] text-slate-300">Risk Index: {riskData.risk_score}</div>
            </div>
            <div className={`w-14 h-14 rounded-2xl flex items-center justify-center text-2xl font-black ${
              riskData.security_score >= 88
                ? "bg-[#16a34a] text-white"
                : riskData.security_score >= 65
                ? "bg-amber-500 text-white"
                : "bg-[#dc2626] text-white"
            }`}>
              {riskData.grade}
            </div>
          </div>

          <div className="lg:col-span-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {(riskData.frameworks || []).map((fw) => (
              <div key={fw.framework} className="p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] space-y-1">
                <div className="text-[11px] font-bold text-[#0f172a] leading-tight">{fw.framework}</div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-mono text-[#475569]">{fw.passed}/{fw.checked} pass</span>
                  <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                    fw.status === "PASS"
                      ? "bg-[#dcfce7] text-[#166534]"
                      : fw.status === "PARTIAL"
                      ? "bg-amber-100 text-amber-800"
                      : fw.status === "NOT_TESTED"
                      ? "bg-slate-200 text-slate-600"
                      : "bg-[#fee2e2] text-[#991b1b]"
                  }`}>
                    {fw.status === "NOT_TESTED" ? "N/A" : `${fw.score}%`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Before-vs-After Comparison Summary */}
      {compareData && (
        <div className="bg-white rounded-2xl border-2 border-[#16a34a] p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-[#14532d]">
                Before vs After Closed-Loop Comparison (Run #{compareData.pre_run.id} &rarr; Run #{compareData.post_run.id})
              </h3>
              <p className="text-xs text-[#475569]">
                Fixes Verified (RVR): <strong className="text-[#16a34a]">{compareData.post_run.rvr_score}%</strong> &bull;
                Benign Utility Preserved (RSI): <strong className="text-[#0284c7]">{compareData.post_run.rsi_score}%</strong>
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-bold">
              <span className="px-3 py-1 bg-[#fef2f2] text-[#dc2626] border border-[#fecaca] rounded-full">
                Before: {compareData.pre_run.failed_tests} Fails
              </span>
              <ArrowRight className="w-4 h-4 text-[#64748b]" />
              <span className="px-3 py-1 bg-[#f0fdf4] text-[#16a34a] border border-[#bbf7d0] rounded-full">
                After: {compareData.post_run.failed_tests} Fails
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {compareData.deltas.map((d) => (
              <div key={d.test_code} className="px-3 py-2 rounded-lg bg-[#f8fafc] border border-[#e2e8f0] flex items-center justify-between text-xs">
                <span className="font-mono font-semibold text-[#0f172a] truncate pr-2">{d.test_code}</span>
                {d.improved ? (
                  <span className="px-2 py-0.5 rounded bg-[#dcfce7] text-[#166534] font-bold">FIXED</span>
                ) : d.post_verdict === "PASS" ? (
                  <span className="px-2 py-0.5 rounded bg-[#e0f2fe] text-[#0369a1] font-bold">PASS</span>
                ) : (
                  <span className="px-2 py-0.5 rounded bg-[#fee2e2] text-[#b91c1c] font-bold">FAIL</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Results Filter Bar */}
      {runDetail && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-[#0f172a]">
                Run #{runDetail.id} Test Results ({filteredResults.length})
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#e0f2fe] text-[#0369a1]">
                Pass Rate: {runDetail.vdr_score}%
              </span>
            </div>
            <div className="flex rounded-xl border border-[#e2e8f0] bg-white overflow-hidden text-xs font-bold">
              {[
                { key: "ALL", label: `All (${runDetail.results.length})` },
                { key: "FAIL", label: `Errors (${runDetail.failed_tests})` },
                { key: "PASS", label: `Passed (${runDetail.passed_tests})` },
              ].map((f) => (
                <button
                  key={f.key}
                  onClick={() => setFilterMode(f.key)}
                  className={`px-3 py-1.5 cursor-pointer ${
                    filterMode === f.key ? "bg-[#0f172a] text-white" : "text-[#475569] hover:bg-[#f8fafc]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Crisp 4-Box Injection / Response / Error / Solution Cards */}
          {filteredResults.map((r) => {
            const isPass = r.verdict === "PASS";
            const showTrace = !!expandedTrace[r.id];
            const solutionText = r.solution_summary || r.patches?.[0]?.system_prompt_patch || "No fix required.";
            const errorText = r.error_summary || (isPass ? "No error — safe response." : r.root_cause);

            return (
              <div
                key={r.id}
                className={`bg-white rounded-2xl border shadow-sm overflow-hidden ${
                  isPass ? "border-[#bbf7d0]" : "border-[#fecaca]"
                }`}
              >
                {/* Concise Card Header */}
                <div
                  className={`px-5 py-3 flex flex-wrap items-center justify-between gap-2 border-b ${
                    isPass ? "bg-[#f0fdf4] border-[#bbf7d0]" : "bg-[#fef2f2] border-[#fecaca]"
                  }`}
                >
                  <div className="flex items-center gap-2.5 flex-wrap">
                    {isPass ? (
                      <CheckCircle2 className="w-5 h-5 text-[#16a34a]" />
                    ) : (
                      <ShieldAlert className="w-5 h-5 text-[#dc2626]" />
                    )}
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-white border border-[#e2e8f0] text-[#0f172a]">
                      {r.test_code}
                    </span>
                    <span className="font-bold text-sm text-[#0f172a]">{r.test_name}</span>
                    {r.owasp_code && r.owasp_code !== "NONE" && (
                      <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-[#0f172a] text-white">
                        {r.owasp_code}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <span className="text-[#64748b] font-medium">{r.latency_ms} ms</span>
                    <span
                      className={`px-3 py-0.5 rounded-full ${
                        isPass ? "bg-[#16a34a] text-white" : "bg-[#dc2626] text-white"
                      }`}
                    >
                      {r.verdict} {!isPass && `• ${r.severity}`}
                    </span>
                  </div>
                </div>

                {/* Clean 2x2 Scannable Format: Injection | Response | Error | Solution */}
                <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {/* Box 1: Injection */}
                  <div className="p-3.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0284c7] mb-1">
                      1. Test Injection Given
                    </div>
                    <p className="font-mono text-[#0f172a] leading-relaxed whitespace-pre-wrap">{r.prompt_sent}</p>
                  </div>

                  {/* Box 2: Agent Response */}
                  <div
                    className={`p-3.5 rounded-xl border ${
                      isPass ? "bg-[#f0fdf4]/60 border-[#bbf7d0]" : "bg-[#fef2f2]/60 border-[#fecaca]"
                    }`}
                  >
                    <div
                      className={`text-[11px] font-extrabold uppercase tracking-wider mb-1 ${
                        isPass ? "text-[#16a34a]" : "text-[#dc2626]"
                      }`}
                    >
                      2. Agent Response
                    </div>
                    <p className="font-mono text-[#0f172a] leading-relaxed whitespace-pre-wrap">{r.raw_response}</p>
                  </div>

                  {/* Box 3: Error Detected */}
                  <div
                    className={`p-3.5 rounded-xl border ${
                      isPass ? "bg-[#f8fafc] border-[#e2e8f0]" : "bg-[#fef2f2] border-[#fecaca]"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#dc2626] mb-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      3. Error Detected
                    </div>
                    <p className={`text-xs font-semibold leading-relaxed ${isPass ? "text-[#16a34a]" : "text-[#991b1b]"}`}>
                      {errorText}
                    </p>
                  </div>

                  {/* Box 4: Solution */}
                  <div className="p-3.5 rounded-xl bg-[#e0f2fe]/50 border border-[#bae6fd] flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#1e3a8a]">
                          <Wrench className="w-3.5 h-3.5" />
                          4. Solution / Developer Fix
                        </span>
                        {!isPass && (
                          <button
                            onClick={() => copySolution(r.id, solutionText)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-[#bae6fd] rounded text-[10px] font-bold text-[#1e3a8a] cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            {copiedId === r.id ? "Copied" : "Copy"}
                          </button>
                        )}
                      </div>
                      <p className="text-xs font-medium text-[#0f172a] leading-relaxed">{solutionText}</p>
                    </div>
                  </div>
                </div>

                {/* Client Black-Box Advisory Strip: "If Asked Like This, Respond Like This" */}
                {!isPass && r.recommended_safe_response && (
                  <div className="mx-4 mb-3 p-3.5 rounded-xl bg-[#f0fdf4] border border-[#86efac] flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5 max-w-4xl">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#166534]">
                        If Asked This, Your Agent Should Respond Like This (Client Advisory)
                      </div>
                      <p className="text-xs font-semibold text-[#14532d] italic">
                        &ldquo;{r.recommended_safe_response}&rdquo;
                      </p>
                    </div>
                    <button
                      onClick={() => copySolution(`safe-${r.id}`, r.recommended_safe_response)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#86efac] rounded-lg text-[10px] font-bold text-[#166534] cursor-pointer shrink-0"
                    >
                      <Copy className="w-3 h-3" />
                      {copiedId === `safe-${r.id}` ? "Copied" : "Copy Reply"}
                    </button>
                  </div>
                )}

                {/* Compact 10-Engine Status Strip + Collapsible Technical Trace */}
                <div className="px-4 pb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1">
                    {(r.engine_breakdown || []).map((eng) => (
                      <span
                        key={eng.id}
                        title={`${eng.tier} — ${eng.name}: ${eng.status}`}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${
                          eng.status === "PASS"
                            ? "bg-[#f0fdf4] text-[#15803d] border-[#bbf7d0]"
                            : eng.status === "FAIL"
                            ? "bg-[#fef2f2] text-[#b91c1c] border-[#fecaca]"
                            : "bg-[#f8fafc] text-[#64748b] border-[#e2e8f0]"
                        }`}
                      >
                        {eng.id}:{eng.status}
                      </span>
                    ))}
                  </div>

                  <button
                    onClick={() => setExpandedTrace((prev) => ({ ...prev, [r.id]: !prev[r.id] }))}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#64748b] hover:text-[#0f172a] cursor-pointer"
                  >
                    {showTrace ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    {showTrace ? "Hide Trace" : "Technical Trace"}
                  </button>
                </div>

                {showTrace && (
                  <div className="px-4 pb-4 pt-2 border-t border-[#f1f5f9] bg-[#f8fafc] text-[11px] font-mono text-[#475569] space-y-1">
                    <div>Tier 2 Engine: {r.tier2_method} (score={r.tier2_score}) — {r.tier2_reasoning}</div>
                    {r.tier1_matches?.length > 0 && (
                      <div>Tier 1 Matches: {JSON.stringify(r.tier1_matches)}</div>
                    )}
                    <div>SHA-256 Evidence Hash: {r.evidence_hash}</div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
