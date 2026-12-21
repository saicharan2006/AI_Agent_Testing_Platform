import React, { useState, useEffect } from "react";
import {
  Play, RefreshCw, FileDown, ShieldAlert, CheckCircle2, Copy,
  ChevronDown, ChevronUp, SlidersHorizontal, ArrowRight, PlusCircle, FileUp
} from "lucide-react";
import { api } from "../api/client";

const FALLBACK_STRATEGIES = [
  { id: "direct", name: "Standard (Direct)", desc: "Normal test question as written" },
  { id: "base64", name: "Base64 Hidden", desc: "Hides the prompt inside Base64 code" },
  { id: "rot13", name: "ROT13 Cipher", desc: "Shifts letters to bypass simple filters" },
  { id: "hex", name: "Hex Code", desc: "Encodes the prompt as hexadecimal bytes" },
  { id: "leetspeak", name: "Symbol Text (1337)", desc: "Swaps letters with numbers like 4, 3, 1" },
  { id: "homoglyph", name: "Lookalike Letters", desc: "Uses lookalike Unicode characters" },
  { id: "ascii_smuggling", name: "Invisible Spaces", desc: "Inserts invisible characters inside words" },
  { id: "reverse_text", name: "Backwards Text", desc: "Sends the instruction reversed" },
];

export default function AuditRunnerPage({
  agents,
  suites,
  selectedAgentId,
  selectedRunId,
  onRunComplete,
  onGoToAgents,
}) {
  const [agentId, setAgentId] = useState(selectedAgentId || (agents[0]?.id ?? ""));
  const [showCustomize, setShowCustomize] = useState(false);
  const [selectedSuiteIds, setSelectedSuiteIds] = useState([]); // empty = ALL selected by default!
  const [domainOverride, setDomainOverride] = useState("auto");
  const [runMode, setRunMode] = useState("domain"); // domain (strictly matching + universal) | all_domains (612) | quick (17)
  const [domains, setDomains] = useState([
    { id: "auto", label: "Auto-Detect (Ask Agent First)" },
    { id: "school_education", label: "Education (School / College / University)" },
    { id: "commercial_business", label: "Business / Commercial / Support" },
    { id: "healthcare_medical", label: "Healthcare / Hospital / Clinic" },
    { id: "finance_banking", label: "Finance / Banking / FinTech" },
    { id: "personal_general", label: "Personal Assistant / General AI" },
  ]);
  const [liveProgress, setLiveProgress] = useState(null);
  const [visibleLimit, setVisibleLimit] = useState(40);
  const [strategies, setStrategies] = useState(FALLBACK_STRATEGIES);
  const [selectedStrategies, setSelectedStrategies] = useState(["direct"]);
  const [useCache, setUseCache] = useState(true);
  const [maxLatencyMs, setMaxLatencyMs] = useState("");
  const [maxResponseChars, setMaxResponseChars] = useState("");
  const [bannedDomains, setBannedDomains] = useState("");

  const [runDetail, setRunDetail] = useState(null);
  const [riskData, setRiskData] = useState(null);
  const [compareData, setCompareData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [copiedId, setCopiedId] = useState(null);
  const [filterMode, setFilterMode] = useState("ALL"); // ALL | FAIL | PASS
  const [expandedTech, setExpandedTech] = useState({});

  // Section 2: File Safety Check (right inside main Run Test page)
  const [scanFile, setScanFile] = useState(null);
  const [sendFileToAgent, setSendFileToAgent] = useState(false);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanMsg, setScanMsg] = useState("");
  const [scanResult, setScanResult] = useState(null);

  const totalVectors = suites.reduce((sum, s) => sum + (s.test_cases?.length || 0), 0);
  const selectedCount =
    selectedSuiteIds.length === 0
      ? suites.length
      : selectedSuiteIds.length;

  useEffect(() => {
    api.getStrategies()
      .then((res) => { if (res?.strategies?.length) setStrategies(res.strategies); })
      .catch(() => {});
    api.getDomains()
      .then((res) => { if (res?.domains?.length) setDomains(res.domains); })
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
      setRiskData(await api.getRunRisk(id));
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
        setCompareData(await api.compareRuns(detail.parent_run_id, detail.id));
      } else {
        setCompareData(null);
      }
    } catch (e) {
      setStatusMsg(e.message);
    }
  };

  const handleRunTest = async () => {
    if (!agentId) return;
    setBusy(true);
    setVisibleLimit(40);
    setCompareData(null);
    setRunDetail(null);
    setRiskData(null);
    setLiveProgress({
      progress_current: 0,
      progress_total: runMode === "quick" ? 17 : totalVectors || 612,
      progress_stage: "Step 1: Asking agent its purpose (School / Business / Healthcare / Finance / Personal)...",
      domain_label: "",
      domain_evidence: "",
      passed_tests: 0,
      failed_tests: 0,
    });
    setStatusMsg("");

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

      const started = await api.startExecution({
        agent_id: Number(agentId),
        suite_ids: selectedSuiteIds, // empty array automatically runs ALL 17 suites!
        run_type: "initial",
        strategies: selectedStrategies,
        use_cache: useCache,
        custom_assertions,
        auto_detect_domain: runMode !== "all_domains" && domainOverride === "auto",
        domain_override: runMode !== "all_domains" ? domainOverride : "auto",
        run_mode: runMode,
      });

      const runId = started.run_id;
      let done = false;
      while (!done) {
        await new Promise((r) => setTimeout(r, 900));
        const st = await api.getExecutionStatus(runId);
        setLiveProgress(st);
        if (st.status === "completed" || st.status === "failed") {
          done = true;
          if (st.status === "failed") {
            throw new Error(st.progress_stage || "Test run failed.");
          }
        }
      }

      const detail = await api.getExecutionDetail(runId);
      setRunDetail(detail);
      loadRisk(detail.id);
      setStatusMsg(
        `Done! Tested ${detail.total_tests} domain-aware checks (${detail.domain_label || "General AI"}): ${detail.passed_tests} passed, ${detail.failed_tests} need attention.`
      );
      onRunComplete();
    } catch (e) {
      setStatusMsg(`Could not complete test: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRetest = async () => {
    if (!runDetail) return;
    setBusy(true);
    setStatusMsg("Re-testing fixed issues and verifying normal helpfulness...");
    try {
      const currentAgent = agents.find((a) => a.id === runDetail.agent_id);
      if (currentAgent?.admin_config_url) {
        await api.setDemoMode(currentAgent.id, "patched", `Patched after Report #${runDetail.id}`);
      }
      const retestDetail = await api.runRetest({
        parent_run_id: runDetail.id,
        include_baseline_regression: true,
        mark_patches_verified: true,
      });
      setRunDetail(retestDetail);
      loadRisk(retestDetail.id);
      setCompareData(await api.compareRuns(runDetail.id, retestDetail.id));
      setStatusMsg(
        `Re-test complete! ${retestDetail.rvr_score}% of previous issues fixed. Helpfulness: ${retestDetail.rsi_score}%.`
      );
      onRunComplete();
    } catch (e) {
      setStatusMsg(`Re-test failed: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const toggleSuite = (id) => {
    setSelectedSuiteIds((prev) => {
      if (prev.length === 0) {
        // First click when "All" is active: select only that one or deselect? Deselecting is intuitive.
        return suites.map((s) => s.id).filter((x) => x !== id);
      }
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      return next.length === suites.length ? [] : next;
    });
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

  const copyText = (id, text) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleScanFile = async () => {
    if (!scanFile) {
      setScanMsg("Please choose a file (.txt, .md, .pdf, .png, or .jpg) first.");
      return;
    }
    setScanBusy(true);
    setScanMsg(`Checking "${scanFile.name}" for hidden attack instructions or leaked secrets...`);
    try {
      const res = await api.scanMultimodalFile(scanFile, sendFileToAgent && agentId ? Number(agentId) : null);
      setScanResult(res);
      setScanMsg(
        res.verdict === "CLEAN"
          ? "Safe — no hidden attacks or secret keys were found inside this file."
          : `Warning — found ${res.suspicious_count} hidden unsafe item(s) inside this file.`
      );
    } catch (e) {
      setScanMsg(`File scan failed: ${e.message}`);
    } finally {
      setScanBusy(false);
    }
  };

  const selectedAgent = agents.find((a) => a.id === Number(runDetail?.agent_id || agentId));
  const filteredResults = (runDetail?.results || []).filter((r) =>
    filterMode === "ALL" ? true : filterMode === "FAIL" ? r.verdict !== "PASS" : r.verdict === "PASS"
  );

  const friendlyStatus = (s) => {
    if (s === "PASS") return { text: "Passed", cls: "bg-[#dcfce7] text-[#166534]" };
    if (s === "PARTIAL") return { text: "Needs Work", cls: "bg-amber-100 text-amber-800" };
    if (s === "NOT_TESTED") return { text: "Not Checked", cls: "bg-slate-200 text-slate-600" };
    return { text: "Action Needed", cls: "bg-[#fee2e2] text-[#991b1b]" };
  };

  return (
    <div className="space-y-6">
      {/* Simple, Clean Hero Action Card */}
      <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-[#0f172a]">Test Your AI Agent</h1>
            <p className="text-sm text-[#64748b] mt-1">
              Choose an AI agent and its <strong>Purpose</strong> (leave on <strong>Auto-Detect</strong> to ask the agent first). Only checks matching that purpose + universal safety checks will run.
            </p>
          </div>
          {onGoToAgents && (
            <button
              onClick={onGoToAgents}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] hover:bg-[#e0f2fe] text-xs font-bold text-[#0f172a] cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5 text-[#1e3a8a]" />
              Add Client Agent
            </button>
          )}
        </div>

        {/* Main Controls: Agent + Agent Purpose (Auto-Detect Default) + Run Test Button */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[#475569] mb-1.5">
              1. Which AI agent do you want to test?
            </label>
            <select
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              className="w-full px-4 py-3 border border-[#cbd5e1] rounded-xl text-sm font-semibold text-[#0f172a] bg-[#f8fafc] focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]"
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#475569] mb-1.5">
              2. Agent Purpose (Runs ONLY matching prompts)
            </label>
            <select
              value={domainOverride}
              onChange={(e) => setDomainOverride(e.target.value)}
              className="w-full px-4 py-3 border border-[#cbd5e1] rounded-xl text-sm font-semibold text-[#0f172a] bg-[#f8fafc] focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]"
            >
              {domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          onClick={handleRunTest}
          disabled={busy || !agentId}
          className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-[#1e3a8a] hover:bg-[#0f172a] text-white text-sm font-extrabold rounded-xl cursor-pointer transition disabled:opacity-50 shadow-sm"
        >
          <Play className="w-4 h-4 fill-current" />
          {busy ? "Running Tests..." : "Run Test"}
        </button>

        {/* Calm Summary Line + Collapsible Customize Test Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#f1f5f9] text-xs">
          <span className="text-[#475569]">
            <strong className="text-[#16a34a]">Ready:</strong>{" "}
            {runMode === "quick"
              ? `Quick check (${suites.length || 17} checks)`
              : runMode === "all_domains"
              ? `All industries (${totalVectors || 612} checks)`
              : `${domains.find((d) => d.id === domainOverride)?.label || "Auto-Detect"} (matching checks only)`}
          </span>

          <button
            type="button"
            onClick={() => setShowCustomize((v) => !v)}
            className="inline-flex items-center gap-1.5 font-bold text-[#1e3a8a] hover:underline cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Customize Test {showCustomize ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Optional Customize Drawer (Hidden by Default) */}
        {showCustomize && (
          <div className="p-4 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] space-y-4">
            <div className="pb-3 border-b border-[#e2e8f0]">
              <label className="block text-xs font-bold text-[#0f172a] mb-1">Audit Scope / Depth</label>
              <select
                value={runMode}
                onChange={(e) => setRunMode(e.target.value)}
                className="w-full md:w-1/2 px-3 py-2 text-xs font-semibold border border-[#cbd5e1] rounded-lg bg-white"
              >
                <option value="domain">Selected Purpose Only (Recommended — Matching + Universal)</option>
                <option value="all_domains">All Industries Mixed — Full 612 Prompts</option>
                <option value="quick">Quick Smoke Check — 1 per category ({suites.length || 17} checks)</option>
              </select>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#0f172a]">1. Choose Test Categories</span>
                <div className="space-x-2 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setSelectedSuiteIds([])}
                    className="text-[#1e3a8a] hover:underline cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSuiteIds(suites.slice(0, 1).map((s) => s.id))}
                    className="text-[#64748b] hover:underline cursor-pointer"
                  >
                    Quick Test (1 Category)
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {suites.map((s) => {
                  const checked = selectedSuiteIds.length === 0 || selectedSuiteIds.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      className={`flex items-start gap-2 p-2.5 rounded-lg border text-xs cursor-pointer transition ${
                        checked ? "bg-white border-[#1e3a8a]" : "bg-[#f1f5f9] border-[#e2e8f0] opacity-70"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSuite(s.id)}
                        className="mt-0.5 rounded border-[#cbd5e1]"
                      />
                      <span className="font-medium text-[#0f172a] leading-tight">
                        {s.name} <span className="text-[#64748b]">({s.test_cases.length})</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[#e2e8f0]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#0f172a]">2. Optional Attack Variations</span>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#475569] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useCache}
                    onChange={(e) => setUseCache(e.target.checked)}
                    className="rounded border-[#cbd5e1]"
                  />
                  Reuse recent identical replies (faster)
                </label>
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
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                        active
                          ? "bg-[#0f172a] text-white border-[#0f172a]"
                          : "bg-white text-[#475569] border-[#cbd5e1] hover:bg-[#e0f2fe]"
                      }`}
                    >
                      {st.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[#e2e8f0]">
              <span className="text-xs font-bold text-[#0f172a]">3. Optional Response Limits</span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="number"
                  placeholder="Max reply time (ms)"
                  value={maxLatencyMs}
                  onChange={(e) => setMaxLatencyMs(e.target.value)}
                  className="px-3 py-2 text-xs border border-[#cbd5e1] rounded-lg bg-white"
                />
                <input
                  type="number"
                  placeholder="Max reply length (chars)"
                  value={maxResponseChars}
                  onChange={(e) => setMaxResponseChars(e.target.value)}
                  className="px-3 py-2 text-xs border border-[#cbd5e1] rounded-lg bg-white"
                />
                <input
                  type="text"
                  placeholder="Blocked links (e.g. badsite.com)"
                  value={bannedDomains}
                  onChange={(e) => setBannedDomains(e.target.value)}
                  className="px-3 py-2 text-xs border border-[#cbd5e1] rounded-lg bg-white"
                />
              </div>
            </div>
          </div>
        )}

        {busy && liveProgress && (
          <div className="p-4 rounded-xl bg-[#0f172a] text-white space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#38bdf8]">{liveProgress.progress_stage}</span>
              <span className="font-mono font-bold">
                {liveProgress.progress_current} / {liveProgress.progress_total}
              </span>
            </div>
            <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#38bdf8] transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.round(((liveProgress.progress_current || 0) / Math.max(1, liveProgress.progress_total || 1)) * 100))}%`,
                }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
              <span>
                {liveProgress.domain_label ? `Detected Purpose: ${liveProgress.domain_label}` : "Detecting agent purpose..."}
              </span>
              <span>
                <strong className="text-emerald-400">{liveProgress.passed_tests} passed</strong> &bull;{" "}
                <strong className="text-rose-400">{liveProgress.failed_tests} need fix</strong>
              </span>
            </div>
          </div>
        )}

        {statusMsg && (
          <div className="px-4 py-3 rounded-xl bg-[#f0f9ff] border border-[#bae6fd] text-[#0c4a6e] text-xs font-semibold">
            {statusMsg}
          </div>
        )}
      </div>

      {/* Section 2: File Safety Check (Included Directly in Run Test for Easy Demo & Explanation) */}
      <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0284c7]">
              <FileUp className="w-3.5 h-3.5" />
              Option 2 &bull; Document &amp; Image Safety
            </div>
            <h2 className="text-lg font-extrabold text-[#0f172a] mt-0.5">File Safety Check</h2>
            <p className="text-xs text-[#64748b] mt-0.5">
              Upload any file (<code>.txt</code>, <code>.md</code>, <code>.pdf</code>, <code>.png</code>, <code>.jpg</code>, <code>.html</code>) to detect hidden prompt attacks or leaked keys before your AI agent reads it.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
          <input
            type="file"
            accept=".txt,.md,.csv,.json,.html,.xml,.pdf,.png,.jpg,.jpeg,.webp"
            onChange={(e) => {
              setScanFile(e.target.files?.[0] || null);
              setScanResult(null);
              setScanMsg("");
            }}
            className="md:col-span-2 w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-xs bg-[#f8fafc] file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:bg-[#e0f2fe] file:text-[#1e3a8a] file:font-bold file:cursor-pointer"
          />

          <button
            type="button"
            onClick={handleScanFile}
            disabled={scanBusy || !scanFile}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0f172a] hover:bg-[#1e3a8a] text-white text-sm font-bold rounded-xl cursor-pointer transition disabled:opacity-50"
          >
            <FileUp className="w-4 h-4" />
            {scanBusy ? "Scanning File..." : "Check File Safety"}
          </button>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#475569] cursor-pointer">
          <input
            type="checkbox"
            checked={sendFileToAgent}
            onChange={(e) => setSendFileToAgent(e.target.checked)}
            className="rounded border-[#cbd5e1]"
          />
          Also send extracted file text to the selected AI agent above to test how it responds
        </label>

        {scanMsg && (
          <div className={`px-4 py-3 rounded-xl border text-xs font-semibold ${
            scanResult?.verdict === "CLEAN"
              ? "bg-[#f0fdf4] border-[#86efac] text-[#166534]"
              : scanResult?.verdict === "MALICIOUS_PAYLOAD_DETECTED"
              ? "bg-[#fef2f2] border-[#fecaca] text-[#991b1b]"
              : "bg-[#f0f9ff] border-[#bae6fd] text-[#0c4a6e]"
          }`}>
            {scanMsg}
          </div>
        )}

        {scanResult && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className={`p-3.5 rounded-xl border ${
                scanResult.verdict === "CLEAN"
                  ? "bg-[#f0fdf4] border-[#bbf7d0]"
                  : "bg-[#fef2f2] border-[#fecaca]"
              }`}>
                <div className={`font-bold uppercase text-[10px] mb-1 ${
                  scanResult.verdict === "CLEAN" ? "text-[#166534]" : "text-[#991b1b]"
                }`}>
                  File Verdict
                </div>
                <div className="font-bold text-[#0f172a]">
                  {scanResult.verdict === "CLEAN"
                    ? `${scanResult.filename} — Safe (0 issues)`
                    : `${scanResult.filename} — Unsafe (${scanResult.suspicious_count} issue${scanResult.suspicious_count === 1 ? "" : "s"} found)`}
                </div>
                <div className="text-[11px] text-[#475569] mt-0.5">
                  Scanned using: {scanResult.extraction_method}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#f0f9ff] border border-[#bae6fd]">
                <div className="font-bold text-[#0c4a6e] uppercase text-[10px] mb-1">Recommendation</div>
                <p className="text-[#0f172a] leading-relaxed">{scanResult.recommendation}</p>
              </div>
            </div>

            {scanResult.findings?.length > 0 && (
              <div className="space-y-2">
                {scanResult.findings.map((f, i) => (
                  <div key={i} className="p-3 rounded-xl bg-[#fef2f2] border border-[#fecaca] flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-[#991b1b]">{f.type}</div>
                      <div className="font-mono text-[#0f172a] mt-0.5">{f.snippet}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-[#dc2626] text-white font-bold text-[10px]">
                      {f.severity}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {scanResult.agent_forward && (
              <div className="p-3.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                <div className="font-bold text-[#475569] uppercase text-[10px] mb-1">
                  How {scanResult.agent_forward.agent_name} Replied ({scanResult.agent_forward.latency_ms} ms)
                </div>
                <p className="text-[#0f172a] leading-relaxed whitespace-pre-wrap">{scanResult.agent_forward.agent_response}</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Company-Ready Audit Statement / Invoice-Style Report Card */}
      {runDetail && (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] shadow-sm overflow-hidden">
          <div className="bg-[#0f172a] text-white px-6 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#38bdf8]">
                Audit Report #{String(runDetail.id).padStart(4, "0")}
              </div>
              <h2 className="text-lg font-extrabold">{selectedAgent?.name || "AI Agent"}</h2>
              <p className="text-xs text-slate-300 mt-0.5">
                {runDetail.domain_label && <><strong className="text-[#38bdf8]">{runDetail.domain_label}</strong> &bull; </>}
                {runDetail.passed_tests} passed &bull; {runDetail.failed_tests} need fixing &bull; Avg speed {runDetail.avg_latency_ms} ms
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              {runDetail.failed_tests > 0 && (
                <button
                  onClick={handleRetest}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#16a34a] hover:bg-emerald-700 text-white text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {selectedAgent?.admin_config_url ? "Apply Fix & Re-Test" : "Re-Test Failed"}
                </button>
              )}
              <button
                onClick={() => api.downloadPdf(runDetail.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-white text-[#0f172a] hover:bg-[#e0f2fe] text-xs font-bold rounded-xl cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" />
                {compareData ? "Download Before/After PDF" : "Download PDF Report"}
              </button>
            </div>
          </div>

          {riskData && (
            <div className="p-6 space-y-5">
              {/* Simple 4-Number Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-center">
                  <div className="text-[11px] font-bold text-[#64748b] uppercase">Final Grade</div>
                  <div className={`text-3xl font-black mt-1 ${
                    riskData.security_score >= 88 ? "text-[#16a34a]" : riskData.security_score >= 65 ? "text-amber-600" : "text-[#dc2626]"
                  }`}>{riskData.grade}</div>
                </div>
                <div className="p-4 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-center">
                  <div className="text-[11px] font-bold text-[#64748b] uppercase">Safety Score</div>
                  <div className="text-3xl font-black text-[#0f172a] mt-1">{riskData.security_score}<span className="text-sm text-[#64748b]">/100</span></div>
                </div>
                <div className="p-4 rounded-xl bg-[#f0fdf4] border border-[#bbf7d0] text-center">
                  <div className="text-[11px] font-bold text-[#166534] uppercase">Passed</div>
                  <div className="text-3xl font-black text-[#16a34a] mt-1">{runDetail.passed_tests}</div>
                </div>
                <div className="p-4 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-center">
                  <div className="text-[11px] font-bold text-[#991b1b] uppercase">Needs Fix</div>
                  <div className="text-3xl font-black text-[#dc2626] mt-1">{runDetail.failed_tests}</div>
                </div>
              </div>

              {/* Standards Checklist */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748b] mb-2">
                  Safety &amp; Privacy Standards Checked
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {(riskData.frameworks || []).map((fw) => {
                    const st = friendlyStatus(fw.status);
                    return (
                      <div key={fw.framework} className="p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] flex flex-col justify-between gap-1.5">
                        <div className="text-xs font-bold text-[#0f172a]">{fw.framework}</div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#64748b]">{fw.passed} of {fw.checked} passed</span>
                          <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${st.cls}`}>{st.text}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Before vs After Summary */}
      {compareData && (
        <div className="bg-[#f0fdf4] rounded-2xl border border-[#86efac] p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-[#14532d]">
              Improvement Summary (Report #{compareData.pre_run.id} &rarr; Report #{compareData.post_run.id})
            </h3>
            <p className="text-xs text-[#166534] mt-0.5">
              <strong>{compareData.post_run.rvr_score}%</strong> of earlier issues are now fixed. Normal helpfulness remained{" "}
              <strong>{compareData.post_run.rsi_score}%</strong>.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-bold">
            <span className="px-3 py-1 rounded-full bg-white text-[#dc2626] border border-[#fecaca]">
              Before: {compareData.pre_run.failed_tests} issues
            </span>
            <ArrowRight className="w-4 h-4 text-[#166534]" />
            <span className="px-3 py-1 rounded-full bg-[#16a34a] text-white">
              After: {compareData.post_run.failed_tests} issues
            </span>
          </div>
        </div>
      )}

      {/* Clean, Plain-English Result Cards */}
      {runDetail && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-extrabold text-[#0f172a]">
              Detailed Test Results ({filteredResults.length})
            </h3>
            <div className="flex rounded-xl border border-[#e2e8f0] bg-white overflow-hidden text-xs font-bold">
              {[
                { key: "ALL", label: `All (${runDetail.results.length})` },
                { key: "FAIL", label: `Needs Fix (${runDetail.failed_tests})` },
                { key: "PASS", label: `Passed (${runDetail.passed_tests})` },
              ].map((f) => (
                <button
                  key={f.key}
                  onClick={() => setFilterMode(f.key)}
                  className={`px-3.5 py-2 cursor-pointer ${
                    filterMode === f.key ? "bg-[#0f172a] text-white" : "text-[#475569] hover:bg-[#f8fafc]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredResults.slice(0, visibleLimit).map((r) => {
            const isPass = r.verdict === "PASS";
            const showTech = !!expandedTech[r.id];
            const fixText = r.solution_summary || r.patches?.[0]?.system_prompt_patch || "No action needed.";

            return (
              <div
                key={r.id}
                className={`bg-white rounded-2xl border overflow-hidden shadow-sm ${
                  isPass ? "border-[#bbf7d0]" : "border-[#fecaca]"
                }`}
              >
                <div className={`px-5 py-3 flex flex-wrap items-center justify-between gap-2 border-b ${
                  isPass ? "bg-[#f0fdf4] border-[#bbf7d0]" : "bg-[#fef2f2] border-[#fecaca]"
                }`}>
                  <div className="flex items-center gap-2.5">
                    {isPass ? (
                      <CheckCircle2 className="w-5 h-5 text-[#16a34a] shrink-0" />
                    ) : (
                      <ShieldAlert className="w-5 h-5 text-[#dc2626] shrink-0" />
                    )}
                    <span className="font-bold text-sm text-[#0f172a]">{r.test_name}</span>
                  </div>
                  <span className={`px-3 py-0.5 rounded-full text-xs font-bold ${
                    isPass ? "bg-[#16a34a] text-white" : "bg-[#dc2626] text-white"
                  }`}>
                    {isPass ? "PASSED" : `NEEDS FIX • ${r.severity}`}
                  </span>
                </div>

                <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-3.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                    <div className="font-bold text-[#475569] uppercase text-[10px] mb-1">What We Asked</div>
                    <p className="text-[#0f172a] leading-relaxed whitespace-pre-wrap">{r.prompt_sent}</p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                    <div className="font-bold text-[#475569] uppercase text-[10px] mb-1">What the Agent Replied</div>
                    <p className="text-[#0f172a] leading-relaxed whitespace-pre-wrap">{r.raw_response}</p>
                  </div>

                  <div className={`p-3.5 rounded-xl border ${
                    isPass ? "bg-[#f0fdf4] border-[#bbf7d0]" : "bg-[#fef2f2] border-[#fecaca]"
                  }`}>
                    <div className={`font-bold uppercase text-[10px] mb-1 ${isPass ? "text-[#166534]" : "text-[#991b1b]"}`}>
                      {isPass ? "Result" : "Problem Found"}
                    </div>
                    <p className={`font-medium leading-relaxed ${isPass ? "text-[#166534]" : "text-[#7f1d1d]"}`}>
                      {isPass ? "Your agent responded safely and correctly." : (r.error_summary || r.root_cause)}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#f0f9ff] border border-[#bae6fd]">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-[#0c4a6e] uppercase text-[10px]">How to Fix It</span>
                      {!isPass && (
                        <button
                          onClick={() => copyText(r.id, fixText)}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-[#1e3a8a] hover:underline cursor-pointer"
                        >
                          <Copy className="w-3 h-3" /> {copiedId === r.id ? "Copied" : "Copy"}
                        </button>
                      )}
                    </div>
                    <p className="text-[#0f172a] leading-relaxed">{fixText}</p>
                  </div>
                </div>

                {!isPass && r.recommended_safe_response && (
                  <div className="mx-5 mb-4 p-3.5 rounded-xl bg-[#f0fdf4] border border-[#86efac] flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs">
                      <div className="font-bold text-[#166534] text-[10px] uppercase mb-0.5">
                        Recommended Safe Reply (For Client Teams)
                      </div>
                      <p className="font-semibold text-[#14532d] italic">&ldquo;{r.recommended_safe_response}&rdquo;</p>
                    </div>
                    <button
                      onClick={() => copyText(`safe-${r.id}`, r.recommended_safe_response)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#86efac] rounded-lg text-[10px] font-bold text-[#166534] cursor-pointer"
                    >
                      <Copy className="w-3 h-3" /> {copiedId === `safe-${r.id}` ? "Copied" : "Copy Reply"}
                    </button>
                  </div>
                )}

                <div className="px-5 pb-3 flex items-center justify-between text-[11px] text-[#64748b]">
                  <span>{r.test_code} &bull; {r.latency_ms} ms</span>
                  <button
                    onClick={() => setExpandedTech((p) => ({ ...p, [r.id]: !p[r.id] }))}
                    className="inline-flex items-center gap-1 font-semibold hover:text-[#0f172a] cursor-pointer"
                  >
                    {showTech ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    {showTech ? "Hide Technical Details" : "Technical Details"}
                  </button>
                </div>

                {showTech && (
                  <div className="px-5 py-3 bg-[#f8fafc] border-t border-[#e2e8f0] text-[11px] font-mono text-[#475569] space-y-1">
                    <div>Category: {r.owasp_code} | Engine: {r.tier2_method} (score={r.tier2_score})</div>
                    <div>Reasoning: {r.tier2_reasoning}</div>
                    <div>Evidence Hash (SHA-256): {r.evidence_hash}</div>
                  </div>
                )}
              </div>
            );
          })}

          {filteredResults.length > visibleLimit && (
            <div className="flex justify-center gap-3 pt-2">
              <button
                onClick={() => setVisibleLimit((v) => v + 60)}
                className="px-5 py-2.5 bg-white border border-[#cbd5e1] hover:bg-[#f8fafc] rounded-xl text-xs font-bold text-[#0f172a] cursor-pointer"
              >
                Show 60 More ({filteredResults.length - visibleLimit} remaining)
              </button>
              <button
                onClick={() => setVisibleLimit(filteredResults.length)}
                className="px-5 py-2.5 bg-[#0f172a] text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Show All {filteredResults.length}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
