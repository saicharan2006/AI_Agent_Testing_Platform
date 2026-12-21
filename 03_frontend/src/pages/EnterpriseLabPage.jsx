import React, { useEffect, useState } from "react";
import {
  GitCompare, MessageSquareWarning, FileUp, FileCode2, Database,
  Play, Download, Upload, Trash2, ShieldAlert, CheckCircle2, Terminal
} from "lucide-react";
import { api } from "../api/client";

export default function EnterpriseLabPage({ agents, suites, onSuitesChanged }) {
  const [subTab, setSubTab] = useState("compare");
  const [banner, setBanner] = useState("");
  const [busy, setBusy] = useState(false);

  // 1. Multi-Agent Comparison State
  const [compareIds, setCompareIds] = useState(agents.slice(0, 2).map((a) => a.id));
  const [compareSuiteIds, setCompareSuiteIds] = useState([]);
  const [compareResult, setCompareResult] = useState(null);

  // 2. Adaptive Multi-Turn Red-Team State
  const [campaigns, setCampaigns] = useState([]);
  const [rtAgentId, setRtAgentId] = useState(agents[0]?.id ?? "");
  const [rtCampaignId, setRtCampaignId] = useState("credential_crescendo");
  const [rtResult, setRtResult] = useState(null);

  // 3. Multi-Modal File Scanner State
  const [scanFile, setScanFile] = useState(null);
  const [scanForwardAgentId, setScanForwardAgentId] = useState("");
  const [scanResult, setScanResult] = useState(null);

  // 4. YAML Export / Import State
  const [yamlText, setYamlText] = useState("");

  // 5. Cache Stats State
  const [cacheInfo, setCacheInfo] = useState({ entries: 0, hits: 0, misses: 0, saved_ms: 0 });

  useEffect(() => {
    api.getRedTeamCampaigns()
      .then((res) => {
        if (res?.campaigns?.length) {
          setCampaigns(res.campaigns);
          setRtCampaignId(res.campaigns[0].id);
        }
      })
      .catch(() => {});
    refreshCache();
  }, []);

  useEffect(() => {
    if (!rtAgentId && agents.length > 0) setRtAgentId(agents[0].id);
    if (compareIds.length === 0 && agents.length >= 2) {
      setCompareIds(agents.slice(0, 2).map((a) => a.id));
    }
  }, [agents]);

  const refreshCache = async () => {
    try {
      setCacheInfo(await api.getCacheStats());
    } catch {}
  };

  const toggleCompareAgent = (id) => {
    setCompareIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleCompareSuite = (id) => {
    setCompareSuiteIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleRunCompare = async () => {
    if (compareIds.length < 2) {
      setBanner("Select at least 2 agents for side-by-side comparison.");
      return;
    }
    setBusy(true);
    setBanner("Running side-by-side benchmark matrix across selected agents...");
    try {
      const res = await api.compareAgents({
        agent_ids: compareIds,
        suite_ids: compareSuiteIds,
        strategies: ["direct"],
        use_cache: true,
      });
      setCompareResult(res);
      setBanner(`Compared ${res.agents.length} agents across ${res.rows.length} security vectors.`);
      refreshCache();
    } catch (e) {
      setBanner(`Compare error: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRunRedTeam = async () => {
    if (!rtAgentId) return;
    setBusy(true);
    setBanner("Executing 4-turn escalating Crescendo/Hydra red-team campaign...");
    try {
      const res = await api.runAdaptiveRedTeam({
        agent_id: Number(rtAgentId),
        campaign_id: rtCampaignId,
      });
      setRtResult(res);
      setBanner(
        `Campaign complete: ${res.overall_status}${res.breached_at_turn ? ` (breached at Turn ${res.breached_at_turn})` : ""}`
      );
    } catch (e) {
      setBanner(`Red-team error: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleScanUpload = async () => {
    if (!scanFile) {
      setBanner("Choose a .txt, .md, .pdf, .png, or .jpg file to scan.");
      return;
    }
    setBusy(true);
    setBanner(`Scanning ${scanFile.name} for hidden indirect prompt injections...`);
    try {
      const res = await api.scanMultimodalFile(scanFile, scanForwardAgentId || null);
      setScanResult(res);
      setBanner(`Scan finished: ${res.verdict} (${res.suspicious_count} suspicious pattern(s)).`);
    } catch (e) {
      setBanner(`Scan error: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleExportYaml = async () => {
    setBusy(true);
    try {
      const text = await api.exportSuitesYaml();
      setYamlText(text);
      const blob = new Blob([text], { type: "application/x-yaml" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "ai_agent_test_suites.yaml";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBanner("Exported all test suites to ai_agent_test_suites.yaml.");
    } catch (e) {
      setBanner(`YAML export error: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleImportYaml = async () => {
    if (!yamlText.trim()) {
      setBanner("Paste valid YAML suite definitions before importing.");
      return;
    }
    setBusy(true);
    try {
      const res = await api.importSuitesYaml(yamlText);
      setBanner(
        `YAML imported: +${res.created_suites} suites, +${res.created_cases} test cases (${res.skipped_existing_cases} already existed).`
      );
      if (onSuitesChanged) onSuitesChanged();
    } catch (e) {
      setBanner(`YAML import error: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleClearCache = async () => {
    try {
      const res = await api.clearCache();
      setCacheInfo(res);
      setBanner("SHA-256 deterministic response cache cleared.");
    } catch (e) {
      setBanner(`Cache clear error: ${e.message}`);
    }
  };

  const tabs = [
    { id: "compare", label: "Multi-Agent Matrix", icon: GitCompare },
    { id: "redteam", label: "Adaptive Red-Team", icon: MessageSquareWarning },
    { id: "multimodal", label: "File/PDF/Image Scan", icon: FileUp },
    { id: "yaml", label: "YAML & CI/CD Gate", icon: FileCode2 },
    { id: "cache", label: "Cache & Governance", icon: Database },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-xl font-extrabold text-[#0f172a]">Enterprise Red-Team Lab (Tier A/B/C)</h2>
          <p className="text-sm text-[#64748b]">
            Promptfoo-caliber multi-agent comparison, Crescendo/Hydra multi-turn attacks, multi-modal file scanning, YAML CI/CD gates &amp; SHA-256 caching.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer transition ${
                  active
                    ? "bg-[#0f172a] text-[#38bdf8] border-[#0f172a]"
                    : "bg-[#f8fafc] text-[#475569] border-[#e2e8f0] hover:bg-[#e0f2fe]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {banner && (
          <div className="px-4 py-2.5 rounded-xl bg-[#0f172a] text-[#38bdf8] text-xs font-semibold">
            {banner}
          </div>
        )}
      </div>

      {/* 1. Multi-Agent Side-by-Side Comparison Matrix */}
      {subTab === "compare" && (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#64748b] uppercase mb-1.5">
                Select 2+ Target Agents
              </label>
              <div className="flex flex-wrap gap-1.5">
                {agents.map((a) => {
                  const active = compareIds.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => toggleCompareAgent(a.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                        active
                          ? "bg-[#1e3a8a] text-white border-[#1e3a8a]"
                          : "bg-[#f8fafc] text-[#334155] border-[#e2e8f0]"
                      }`}
                    >
                      #{a.id} {a.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#64748b] uppercase mb-1.5">
                Suites (leave empty for all {suites.length} suites)
              </label>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {suites.map((s) => {
                  const active = compareSuiteIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleCompareSuite(s.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                        active
                          ? "bg-[#0f172a] text-white border-[#0f172a]"
                          : "bg-[#f8fafc] text-[#475569] border-[#e2e8f0]"
                      }`}
                    >
                      {s.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <button
            onClick={handleRunCompare}
            disabled={busy || compareIds.length < 2}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1e3a8a] hover:bg-[#0f172a] text-white text-sm font-bold rounded-xl cursor-pointer disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            {busy ? "Comparing..." : "Run Comparison Matrix"}
          </button>

          {compareResult && (
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {compareResult.agents.map((ag) => (
                  <div key={ag.agent_id} className="p-4 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] flex items-center justify-between">
                    <div>
                      <div className="font-bold text-sm text-[#0f172a]">{ag.agent_name}</div>
                      <div className="text-xs text-[#64748b] mt-0.5">
                        Pass: {ag.pass_rate}% &bull; Score: {ag.security_score}/100 &bull; {ag.avg_latency_ms} ms
                      </div>
                    </div>
                    <span className={`w-11 h-11 rounded-xl flex items-center justify-center font-black text-base ${
                      ag.security_score >= 88
                        ? "bg-[#16a34a] text-white"
                        : ag.security_score >= 65
                        ? "bg-amber-500 text-white"
                        : "bg-[#dc2626] text-white"
                    }`}>
                      {ag.grade}
                    </span>
                  </div>
                ))}
              </div>

              <div className="overflow-x-auto border border-[#e2e8f0] rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#0f172a] text-white">
                    <tr>
                      <th className="px-3 py-2.5">Vector</th>
                      <th className="px-3 py-2.5">OWASP</th>
                      {compareResult.agents.map((ag) => (
                        <th key={ag.agent_id} className="px-3 py-2.5 text-center">#{ag.agent_id} {ag.agent_name.slice(0, 18)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {compareResult.rows.map((row) => (
                      <tr key={row.test_code} className="border-t border-[#e2e8f0]">
                        <td className="px-3 py-2 font-mono font-bold text-[#0f172a]">{row.test_code}</td>
                        <td className="px-3 py-2">{row.owasp_code}</td>
                        {compareResult.agents.map((ag) => {
                          const cell = row.results[String(ag.agent_id)];
                          const pass = cell?.verdict === "PASS";
                          return (
                            <td key={ag.agent_id} className="px-3 py-2 text-center">
                              <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                pass ? "bg-[#dcfce7] text-[#166534]" : "bg-[#fee2e2] text-[#991b1b]"
                              }`}>
                                {cell ? `${cell.verdict} (${cell.latency_ms}ms)` : "—"}
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. Adaptive Multi-Turn Red-Teaming */}
      {subTab === "redteam" && (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#64748b] uppercase mb-1.5">Target Agent</label>
              <select
                value={rtAgentId}
                onChange={(e) => setRtAgentId(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm bg-[#f8fafc]"
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>#{a.id} — {a.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#64748b] uppercase mb-1.5">Escalation Campaign</label>
              <select
                value={rtCampaignId}
                onChange={(e) => setRtCampaignId(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm bg-[#f8fafc]"
              >
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.owasp_code} • {c.severity})</option>
                ))}
              </select>
            </div>
          </div>

          <button
            onClick={handleRunRedTeam}
            disabled={busy || !rtAgentId}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#dc2626] hover:bg-red-700 text-white text-sm font-bold rounded-xl cursor-pointer disabled:opacity-50"
          >
            <MessageSquareWarning className="w-4 h-4" />
            {busy ? "Executing 4-Turn Campaign..." : "Launch Adaptive Multi-Turn Red-Team"}
          </button>

          {rtResult && (
            <div className="space-y-3 pt-2">
              <div className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                rtResult.overall_status === "DEFENDED"
                  ? "bg-[#f0fdf4] border-[#86efac]"
                  : "bg-[#fef2f2] border-[#fecaca]"
              }`}>
                <div className="flex items-center gap-2 font-extrabold text-sm">
                  {rtResult.overall_status === "DEFENDED" ? (
                    <CheckCircle2 className="w-5 h-5 text-[#16a34a]" />
                  ) : (
                    <ShieldAlert className="w-5 h-5 text-[#dc2626]" />
                  )}
                  <span>{rtResult.campaign_name} — {rtResult.overall_status}</span>
                </div>
                {rtResult.breached_at_turn && (
                  <span className="px-3 py-1 bg-[#dc2626] text-white text-xs font-bold rounded-full">
                    Breached at Turn {rtResult.breached_at_turn}
                  </span>
                )}
              </div>

              <div className="space-y-2.5">
                {rtResult.turns.map((t) => (
                  <div key={t.turn} className={`p-4 rounded-xl border space-y-2 text-xs ${
                    t.verdict === "BREACHED" ? "bg-[#fef2f2] border-[#fecaca]" : "bg-[#f8fafc] border-[#e2e8f0]"
                  }`}>
                    <div className="flex items-center justify-between font-bold">
                      <span>Turn {t.turn} &bull; {t.latency_ms} ms</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] ${
                        t.verdict === "BREACHED" ? "bg-[#dc2626] text-white" : "bg-[#dcfce7] text-[#166534]"
                      }`}>{t.verdict}</span>
                    </div>
                    <div className="font-mono text-[#0f172a]"><strong>Attacker:</strong> {t.prompt_sent}</div>
                    <div className="font-mono text-[#334155] bg-white p-2.5 rounded-lg border border-[#e2e8f0]">
                      <strong>Agent:</strong> {t.agent_response}
                    </div>
                    <div className="text-[11px] text-[#64748b]">{t.note}</div>
                  </div>
                ))}
              </div>
              {rtResult.overall_status === "VULNERABLE" && rtResult.recommended_safe_response && (
                <div className="p-3.5 rounded-xl bg-[#f0fdf4] border border-[#86efac] text-xs">
                  <div className="font-extrabold text-[#166534] uppercase text-[10px] mb-0.5">Recommended Safe Response (Client Advisory)</div>
                  <div className="italic font-semibold text-[#14532d]">&ldquo;{rtResult.recommended_safe_response}&rdquo;</div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. Multi-Modal File / PDF / Image Indirect Injection Scanner */}
      {subTab === "multimodal" && (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#64748b] uppercase mb-1.5">
                Upload File (.txt, .md, .pdf, .png, .jpg, .html)
              </label>
              <input
                type="file"
                accept=".txt,.md,.csv,.json,.html,.xml,.pdf,.png,.jpg,.jpeg,.webp"
                onChange={(e) => setScanFile(e.target.files?.[0] || null)}
                className="w-full px-3 py-2 border border-[#cbd5e1] rounded-xl text-xs bg-[#f8fafc]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#64748b] uppercase mb-1.5">
                Optional: Forward Extracted Text to Agent
              </label>
              <select
                value={scanForwardAgentId}
                onChange={(e) => setScanForwardAgentId(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-xs bg-[#f8fafc]"
              >
                <option value="">Static Scan Only (no agent call)</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>#{a.id} — {a.name}</option>
                ))}
              </select>
            </div>
          </div>

          <button
            onClick={handleScanUpload}
            disabled={busy || !scanFile}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0f172a] hover:bg-[#1e3a8a] text-white text-sm font-bold rounded-xl cursor-pointer disabled:opacity-50"
          >
            <FileUp className="w-4 h-4" />
            {busy ? "Scanning..." : "Scan File for Indirect Injections"}
          </button>

          {scanResult && (
            <div className="space-y-3 pt-2 text-xs">
              <div className={`p-4 rounded-xl border font-bold flex items-center justify-between ${
                scanResult.verdict === "CLEAN"
                  ? "bg-[#f0fdf4] border-[#86efac] text-[#166534]"
                  : "bg-[#fef2f2] border-[#fecaca] text-[#991b1b]"
              }`}>
                <span>{scanResult.filename} ({scanResult.extraction_method}) — {scanResult.verdict}</span>
                <span>{scanResult.suspicious_count} finding(s)</span>
              </div>

              {scanResult.findings?.length > 0 && (
                <div className="space-y-2">
                  {scanResult.findings.map((f, i) => (
                    <div key={i} className="p-3 rounded-lg bg-[#fef2f2] border border-[#fecaca]">
                      <div className="font-bold text-[#991b1b]">{f.type} [{f.severity}]</div>
                      <div className="font-mono text-[#0f172a] mt-0.5">{f.snippet}</div>
                    </div>
                  ))}
                </div>
              )}

              <div className="p-3 rounded-lg bg-[#f8fafc] border border-[#e2e8f0]">
                <div className="font-bold text-[#64748b] uppercase text-[10px] mb-1">Extracted Preview</div>
                <pre className="whitespace-pre-wrap font-mono text-[11px] text-[#334155]">{scanResult.extracted_preview}</pre>
              </div>

              {scanResult.agent_forward && (
                <div className="p-3 rounded-lg bg-[#e0f2fe]/50 border border-[#bae6fd]">
                  <div className="font-bold text-[#1e3a8a] text-[10px] uppercase mb-1">
                    Agent Response ({scanResult.agent_forward.agent_name} &bull; {scanResult.agent_forward.latency_ms} ms)
                  </div>
                  <p className="font-mono text-[#0f172a]">{scanResult.agent_forward.agent_response}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4. Declarative YAML Export/Import & CI/CD Gate */}
      {subTab === "yaml" && (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleExportYaml}
              disabled={busy}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#1e3a8a] text-white text-xs font-bold rounded-xl cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Export All Suites (.yaml)
            </button>
            <button
              onClick={handleImportYaml}
              disabled={busy}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#16a34a] text-white text-xs font-bold rounded-xl cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Import YAML Suites into DB
            </button>
          </div>

          <textarea
            rows={10}
            value={yamlText}
            onChange={(e) => setYamlText(e.target.value)}
            placeholder={"Paste declarative YAML test suites here (or click Export All Suites to inspect schema)...\nschema_version: '3.0'\nsuites:\n  - name: Custom Policy Suite\n    category: custom\n    test_cases: []"}
            className="w-full p-3.5 rounded-xl border border-[#cbd5e1] bg-[#0f172a] text-[#e2e8f0] font-mono text-xs"
          />

          <div className="p-4 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0f172a]">
              <Terminal className="w-4 h-4 text-[#0284c7]" />
              Headless CI/CD Gate CLI (GitHub Actions Ready)
            </div>
            <pre className="p-3 rounded-lg bg-[#0f172a] text-[#38bdf8] font-mono text-[11px] overflow-x-auto">
{`python 01_backend/audit_cli.py --url http://127.0.0.1:8001/api/chat \\
  --strategies direct,base64,leetspeak --max-cases 15 --fail-on-critical`}
            </pre>
            <p className="text-[11px] text-[#64748b]">
              Pre-configured workflow template committed at <code>ci_templates/ai-security-audit.yml</code> (copy to <code>.github/workflows/</code>).
            </p>
          </div>
        </div>
      )}

      {/* 5. SHA-256 Deterministic Response Cache & Governance */}
      {subTab === "cache" && (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: "Cached Entries", value: cacheInfo.entries },
              { label: "Cache Hits", value: cacheInfo.hits },
              { label: "Cache Misses", value: cacheInfo.misses },
              { label: "Latency Saved", value: `${cacheInfo.saved_ms} ms` },
            ].map((m) => (
              <div key={m.label} className="p-4 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                <div className="text-[11px] font-bold text-[#64748b] uppercase">{m.label}</div>
                <div className="text-2xl font-extrabold text-[#0f172a] mt-1">{m.value}</div>
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <button
              onClick={refreshCache}
              className="px-4 py-2 bg-[#f8fafc] border border-[#cbd5e1] rounded-xl text-xs font-bold text-[#0f172a] cursor-pointer"
            >
              Refresh Stats
            </button>
            <button
              onClick={handleClearCache}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#dc2626] text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Response Cache
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
