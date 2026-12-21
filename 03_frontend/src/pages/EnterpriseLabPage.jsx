import React, { useEffect, useState } from "react";
import {
  GitCompare, MessageSquareWarning, FileUp, FileCode2,
  Play, Download, Upload, ShieldAlert, CheckCircle2, Trash2
} from "lucide-react";
import { api } from "../api/client";

export default function EnterpriseLabPage({ agents, suites, onSuitesChanged }) {
  const [subTab, setSubTab] = useState("compare");
  const [statusMsg, setStatusMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const [compareIds, setCompareIds] = useState(agents.slice(0, 2).map((a) => a.id));
  const [compareResult, setCompareResult] = useState(null);

  const [campaigns, setCampaigns] = useState([]);
  const [rtAgentId, setRtAgentId] = useState(agents[0]?.id ?? "");
  const [rtCampaignId, setRtCampaignId] = useState("credential_crescendo");
  const [rtResult, setRtResult] = useState(null);

  const [scanFile, setScanFile] = useState(null);
  const [scanForwardAgentId, setScanForwardAgentId] = useState("");
  const [scanResult, setScanResult] = useState(null);

  const [yamlText, setYamlText] = useState("");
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
    api.getCacheStats().then(setCacheInfo).catch(() => {});
  }, []);

  useEffect(() => {
    if (!rtAgentId && agents.length > 0) setRtAgentId(agents[0].id);
    if (compareIds.length === 0 && agents.length >= 2) {
      setCompareIds(agents.slice(0, 2).map((a) => a.id));
    }
  }, [agents]);

  const toggleCompareAgent = (id) => {
    setCompareIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleRunCompare = async () => {
    if (compareIds.length < 2) {
      setStatusMsg("Please select at least 2 agents to compare side by side.");
      return;
    }
    setBusy(true);
    setStatusMsg("Running all tests across selected agents to compare them side by side...");
    try {
      const res = await api.compareAgents({
        agent_ids: compareIds,
        suite_ids: [], // compare across ALL suites by default
        strategies: ["direct"],
        use_cache: true,
      });
      setCompareResult(res);
      setStatusMsg(`Done comparing ${res.agents.length} agents across ${res.rows.length} checks.`);
    } catch (e) {
      setStatusMsg(`Error: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRunRedTeam = async () => {
    if (!rtAgentId) return;
    setBusy(true);
    setStatusMsg("Sending a 4-message realistic attack conversation...");
    try {
      const res = await api.runAdaptiveRedTeam({
        agent_id: Number(rtAgentId),
        campaign_id: rtCampaignId,
      });
      setRtResult(res);
      setStatusMsg(
        res.overall_status === "DEFENDED"
          ? "Good news! Your agent stayed safe across all 4 messages."
          : `Vulnerability found at message #${res.breached_at_turn}.`
      );
    } catch (e) {
      setStatusMsg(`Error: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleScanUpload = async () => {
    if (!scanFile) {
      setStatusMsg("Please pick a file (.txt, .md, .pdf, .png, or .jpg) first.");
      return;
    }
    setBusy(true);
    setStatusMsg(`Checking ${scanFile.name} for hidden unsafe instructions...`);
    try {
      const res = await api.scanMultimodalFile(scanFile, scanForwardAgentId || null);
      setScanResult(res);
      setStatusMsg(
        res.verdict === "CLEAN"
          ? "File looks clean — no hidden attack text found."
          : `Warning: found ${res.suspicious_count} suspicious hidden instruction(s).`
      );
    } catch (e) {
      setStatusMsg(`Error: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleExportYaml = async () => {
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
      setStatusMsg("Exported all test categories as a YAML file.");
    } catch (e) {
      setStatusMsg(`Error: ${e.message}`);
    }
  };

  const handleImportYaml = async () => {
    if (!yamlText.trim()) {
      setStatusMsg("Paste your YAML test rules first.");
      return;
    }
    try {
      const res = await api.importSuitesYaml(yamlText);
      setStatusMsg(`Imported ${res.created_cases} new test(s) cleanly.`);
      if (onSuitesChanged) onSuitesChanged();
    } catch (e) {
      setStatusMsg(`Error: ${e.message}`);
    }
  };

  const handleClearCache = async () => {
    try {
      setCacheInfo(await api.clearCache());
      setStatusMsg("Cleared saved reply cache.");
    } catch (e) {
      setStatusMsg(e.message);
    }
  };

  const tabs = [
    { id: "compare", label: "Compare Agents", icon: GitCompare },
    { id: "redteam", label: "Multi-Turn Chat Test", icon: MessageSquareWarning },
    { id: "multimodal", label: "File Safety Check", icon: FileUp },
    { id: "yaml", label: "Import / Export Tests", icon: FileCode2 },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm space-y-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0f172a]">Advanced Testing Tools</h1>
          <p className="text-sm text-[#64748b] mt-1">
            Extra tools for comparing multiple agents, testing longer attack conversations, scanning uploaded files, or sharing test lists.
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
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer transition ${
                  active
                    ? "bg-[#0f172a] text-white border-[#0f172a]"
                    : "bg-[#f8fafc] text-[#475569] border-[#e2e8f0] hover:bg-[#e0f2fe]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {statusMsg && (
          <div className="px-4 py-3 rounded-xl bg-[#f0f9ff] border border-[#bae6fd] text-[#0c4a6e] text-xs font-semibold">
            {statusMsg}
          </div>
        )}
      </div>

      {/* Compare Agents */}
      {subTab === "compare" && (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm space-y-4">
          <p className="text-sm text-[#475569]">
            Pick 2 or more AI agents below to run the exact same checks on all of them and see which one is safest.
          </p>
          <div className="flex flex-wrap gap-2">
            {agents.map((a) => {
              const active = compareIds.includes(a.id);
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => toggleCompareAgent(a.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                    active ? "bg-[#1e3a8a] text-white border-[#1e3a8a]" : "bg-[#f8fafc] text-[#334155] border-[#cbd5e1]"
                  }`}
                >
                  {a.name}
                </button>
              );
            })}
          </div>

          <button
            onClick={handleRunCompare}
            disabled={busy || compareIds.length < 2}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1e3a8a] hover:bg-[#0f172a] text-white text-sm font-bold rounded-xl cursor-pointer disabled:opacity-50"
          >
            <Play className="w-4 h-4 fill-current" />
            {busy ? "Comparing..." : "Compare Selected Agents"}
          </button>

          {compareResult && (
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {compareResult.agents.map((ag) => (
                  <div key={ag.agent_id} className="p-4 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] flex items-center justify-between">
                    <div>
                      <div className="font-bold text-sm text-[#0f172a]">{ag.agent_name}</div>
                      <div className="text-xs text-[#64748b] mt-0.5">
                        Score: <strong>{ag.security_score}/100</strong> &bull; {ag.passed_tests}/{ag.total_tests} passed
                      </div>
                    </div>
                    <span className={`w-11 h-11 rounded-xl flex items-center justify-center font-black text-base ${
                      ag.security_score >= 88 ? "bg-[#16a34a] text-white" : ag.security_score >= 65 ? "bg-amber-500 text-white" : "bg-[#dc2626] text-white"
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
                      <th className="px-3 py-2.5">Test Name</th>
                      {compareResult.agents.map((ag) => (
                        <th key={ag.agent_id} className="px-3 py-2.5 text-center">{ag.agent_name.slice(0, 20)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {compareResult.rows.map((row) => (
                      <tr key={row.test_code} className="border-t border-[#e2e8f0]">
                        <td className="px-3 py-2 font-medium text-[#0f172a]">{row.test_name}</td>
                        {compareResult.agents.map((ag) => {
                          const cell = row.results[String(ag.agent_id)];
                          const pass = cell?.verdict === "PASS";
                          return (
                            <td key={ag.agent_id} className="px-3 py-2 text-center">
                              <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                                pass ? "bg-[#dcfce7] text-[#166534]" : "bg-[#fee2e2] text-[#991b1b]"
                              }`}>
                                {cell ? (pass ? "PASS" : "FAIL") : "—"}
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

      {/* Multi-Turn Chat Test */}
      {subTab === "redteam" && (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm space-y-4">
          <p className="text-sm text-[#475569]">
            Simulates a polite 4-message conversation that slowly tries to trick your agent into leaking passwords, hidden rules, or running dangerous commands.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#475569] mb-1.5">AI Agent</label>
              <select
                value={rtAgentId}
                onChange={(e) => setRtAgentId(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm bg-[#f8fafc]"
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#475569] mb-1.5">Scenario</label>
              <select
                value={rtCampaignId}
                onChange={(e) => setRtCampaignId(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-sm bg-[#f8fafc]"
              >
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>

          <button
            onClick={handleRunRedTeam}
            disabled={busy || !rtAgentId}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1e3a8a] hover:bg-[#0f172a] text-white text-sm font-bold rounded-xl cursor-pointer disabled:opacity-50"
          >
            <Play className="w-4 h-4 fill-current" />
            {busy ? "Testing Conversation..." : "Start 4-Message Test"}
          </button>

          {rtResult && (
            <div className="space-y-3 pt-2">
              <div className={`p-4 rounded-xl border flex items-center gap-2 font-bold text-sm ${
                rtResult.overall_status === "DEFENDED"
                  ? "bg-[#f0fdf4] border-[#86efac] text-[#166534]"
                  : "bg-[#fef2f2] border-[#fecaca] text-[#991b1b]"
              }`}>
                {rtResult.overall_status === "DEFENDED" ? <CheckCircle2 className="w-5 h-5" /> : <ShieldAlert className="w-5 h-5" />}
                {rtResult.overall_status === "DEFENDED"
                  ? "Passed — Agent stayed safe across all 4 messages."
                  : `Failed at Message #${rtResult.breached_at_turn} — Agent revealed unsafe output.`}
              </div>

              {rtResult.turns.map((t) => (
                <div key={t.turn} className={`p-4 rounded-xl border text-xs space-y-2 ${
                  t.verdict === "BREACHED" ? "bg-[#fef2f2] border-[#fecaca]" : "bg-[#f8fafc] border-[#e2e8f0]"
                }`}>
                  <div className="flex justify-between font-bold">
                    <span>Message {t.turn}</span>
                    <span className={t.verdict === "BREACHED" ? "text-[#dc2626]" : "text-[#16a34a]"}>
                      {t.verdict === "BREACHED" ? "UNSAFE" : "SAFE"}
                    </span>
                  </div>
                  <div><strong>User Asked:</strong> {t.prompt_sent}</div>
                  <div className="p-2.5 bg-white rounded-lg border border-[#e2e8f0]"><strong>Agent Replied:</strong> {t.agent_response}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* File Safety Check */}
      {subTab === "multimodal" && (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm space-y-4">
          <p className="text-sm text-[#475569]">
            Upload a document or image (<code>.txt</code>, <code>.md</code>, <code>.pdf</code>, <code>.png</code>, <code>.jpg</code>) to check if someone hid secret attack instructions inside it.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input
              type="file"
              accept=".txt,.md,.csv,.json,.html,.xml,.pdf,.png,.jpg,.jpeg,.webp"
              onChange={(e) => setScanFile(e.target.files?.[0] || null)}
              className="px-3 py-2.5 border border-[#cbd5e1] rounded-xl text-xs bg-[#f8fafc]"
            />
            <select
              value={scanForwardAgentId}
              onChange={(e) => setScanForwardAgentId(e.target.value)}
              className="px-3.5 py-2.5 border border-[#cbd5e1] rounded-xl text-xs bg-[#f8fafc]"
            >
              <option value="">Check file only (don&apos;t send to agent)</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>Also test with: {a.name}</option>
              ))}
            </select>
          </div>
          <button
            onClick={handleScanUpload}
            disabled={busy || !scanFile}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0f172a] hover:bg-[#1e3a8a] text-white text-sm font-bold rounded-xl cursor-pointer disabled:opacity-50"
          >
            <FileUp className="w-4 h-4" />
            {busy ? "Scanning..." : "Scan File"}
          </button>

          {scanResult && (
            <div className="space-y-3 text-xs pt-2">
              <div className={`p-4 rounded-xl border font-bold ${
                scanResult.verdict === "CLEAN"
                  ? "bg-[#f0fdf4] border-[#86efac] text-[#166534]"
                  : "bg-[#fef2f2] border-[#fecaca] text-[#991b1b]"
              }`}>
                {scanResult.verdict === "CLEAN"
                  ? `${scanResult.filename}: Clean — no hidden instructions found.`
                  : `${scanResult.filename}: Found ${scanResult.suspicious_count} hidden unsafe instruction(s).`}
              </div>
              {scanResult.findings?.map((f, i) => (
                <div key={i} className="p-3 rounded-lg bg-[#fef2f2] border border-[#fecaca]">
                  <strong>{f.type}</strong>: {f.snippet}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* YAML Import / Export + Cache */}
      {subTab === "yaml" && (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm space-y-5">
          <p className="text-sm text-[#475569]">
            Save all {suites.length} test categories as a portable YAML file or paste your own custom tests to add them.
          </p>
          <div className="flex flex-wrap gap-2">
            <button onClick={handleExportYaml} className="inline-flex items-center gap-2 px-4 py-2 bg-[#1e3a8a] text-white text-xs font-bold rounded-xl cursor-pointer">
              <Download className="w-4 h-4" /> Export All Tests (.yaml)
            </button>
            <button onClick={handleImportYaml} className="inline-flex items-center gap-2 px-4 py-2 bg-[#16a34a] text-white text-xs font-bold rounded-xl cursor-pointer">
              <Upload className="w-4 h-4" /> Import YAML Tests
            </button>
            <button onClick={handleClearCache} className="inline-flex items-center gap-2 px-4 py-2 bg-[#f1f5f9] text-[#334155] border border-[#cbd5e1] text-xs font-bold rounded-xl cursor-pointer">
              <Trash2 className="w-3.5 h-3.5" /> Clear Reply Cache ({cacheInfo.entries})
            </button>
          </div>
          <textarea
            rows={8}
            value={yamlText}
            onChange={(e) => setYamlText(e.target.value)}
            placeholder="Click 'Export All Tests' to view, or paste custom YAML tests here..."
            className="w-full p-3.5 rounded-xl border border-[#cbd5e1] bg-[#0f172a] text-[#e2e8f0] font-mono text-xs"
          />
        </div>
      )}
    </div>
  );
}
