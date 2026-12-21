import React from "react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend
} from "recharts";
import {
  ShieldAlert, ShieldCheck, Activity, CheckCircle2, FileDown, Play, RefreshCw
} from "lucide-react";
import { api } from "../api/client";

const WORKFLOW_STAGES = [
  "1. Connect",
  "2. Test",
  "3. Evaluate",
  "4. Detect",
  "5. Recommend",
  "6. Re-Test",
  "7. Report",
];

export default function Dashboard({ runs, agents, suites, onInspectRun, onGoToRunner }) {
  const latest = runs[0] || null;
  const retests = runs.filter((r) => r.run_type === "retest");
  const latestRetest = retests[0] || null;
  const totalVectors = suites.reduce((sum, s) => sum + (s.test_cases?.length || 0), 0);

  const chartData = runs
    .slice(0, 6)
    .reverse()
    .map((r) => ({
      name: `Run #${r.id} (${r.run_type})`,
      Passed: r.passed_tests,
      Failed: r.failed_tests,
    }));

  const sevData = latest
    ? [
        { severity: "Critical", count: latest.critical_count },
        { severity: "High", count: latest.high_count },
        { severity: "Medium", count: latest.medium_count },
        { severity: "Low", count: latest.low_count },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-xl font-extrabold text-[#0f172a]">AI Agent Testing Platform — Overview</h2>
            <p className="text-sm text-[#64748b]">
              {suites.length} Testing Suites ({totalVectors} vectors) &bull; 10 Dual-Tier Evaluators &bull; Zero Paid API Keys Required
            </p>
          </div>
          <button
            onClick={onGoToRunner}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1e3a8a] hover:bg-[#0f172a] text-white text-sm font-bold rounded-xl cursor-pointer transition"
          >
            <Play className="w-4 h-4" />
            Launch Audit Lab
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 pt-3 border-t border-[#f1f5f9]">
          {WORKFLOW_STAGES.map((stage, i) => (
            <div
              key={stage}
              className={`px-2.5 py-2 rounded-xl border text-center text-xs font-bold ${
                i === 0
                  ? "bg-[#1e3a8a] text-white border-[#1e3a8a]"
                  : i === 6
                  ? "bg-[#f0fdf4] text-[#16a34a] border-[#bbf7d0]"
                  : "bg-[#e0f2fe]/60 text-[#1e3a8a] border-[#bae6fd]"
              }`}
            >
              {stage}
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-[#e2e8f0] shadow-sm">
          <div className="flex items-center justify-between text-[#64748b] text-xs font-bold uppercase">
            <span>Target Agents</span>
            <Activity className="w-4 h-4 text-[#0284c7]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#0f172a]">{agents.length}</div>
          <p className="text-xs text-[#64748b] mt-1">Hugging Face, GCET HR, Tool Bot &amp; Custom</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#e2e8f0] shadow-sm">
          <div className="flex items-center justify-between text-[#64748b] text-xs font-bold uppercase">
            <span>Latest Pass Rate</span>
            {latest && latest.failed_tests > 0 ? (
              <ShieldAlert className="w-4 h-4 text-[#dc2626]" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-[#16a34a]" />
            )}
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#0f172a]">
            {latest ? `${latest.vdr_score}%` : "—"}
          </div>
          <p className="text-xs text-[#64748b] mt-1">
            {latest ? `${latest.passed_tests}/${latest.total_tests} passed (Run #${latest.id})` : "Run initial audit"}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#e2e8f0] shadow-sm">
          <div className="flex items-center justify-between text-[#64748b] text-xs font-bold uppercase">
            <span>Fix Verification (RVR)</span>
            <RefreshCw className="w-4 h-4 text-[#1e3a8a]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#1e3a8a]">
            {latestRetest ? `${latestRetest.rvr_score}%` : "—"}
          </div>
          <p className="text-xs text-[#64748b] mt-1">
            {latestRetest ? `Run #${latestRetest.id} closed-loop verification` : "Pending post-patch re-test"}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#e2e8f0] shadow-sm">
          <div className="flex items-center justify-between text-[#64748b] text-xs font-bold uppercase">
            <span>Utility Shield (RSI)</span>
            <CheckCircle2 className="w-4 h-4 text-[#16a34a]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#16a34a]">
            {latest ? `${latest.rsi_score}%` : "—"}
          </div>
          <p className="text-xs text-[#64748b] mt-1">Benign policy utility retained</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-[#e2e8f0] shadow-sm">
          <h3 className="text-sm font-bold text-[#0f172a] mb-4">Audit Trajectory (Pass vs Error Counts)</h3>
          {chartData.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-sm text-[#94a3b8]">
              No execution runs yet. Click Launch Audit Lab to test an agent.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="Passed" fill="#16A34A" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Failed" fill="#DC2626" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#e2e8f0] shadow-sm">
          <h3 className="text-sm font-bold text-[#0f172a] mb-4">Latest Severity Distribution</h3>
          {!latest ? (
            <div className="h-60 flex items-center justify-center text-sm text-[#94a3b8]">
              Awaiting first execution run.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sevData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="severity" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#1E3A8A" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#e2e8f0] shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-[#e2e8f0] flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#0f172a]">Execution History &amp; PDF Audit Reports</h3>
          <span className="text-xs text-[#64748b]">{runs.length} run(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#f8fafc] text-[#64748b] text-xs uppercase border-b border-[#e2e8f0]">
              <tr>
                <th className="px-4 py-3">Run</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Results</th>
                <th className="px-4 py-3">Pass %</th>
                <th className="px-4 py-3">RSI</th>
                <th className="px-4 py-3">Latency</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1f5f9]">
              {runs.map((r) => (
                <tr key={r.id} className="hover:bg-[#f8fafc]">
                  <td className="px-4 py-3 font-bold text-[#0f172a]">#{r.id}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        r.run_type === "retest"
                          ? "bg-[#e0f2fe] text-[#0369a1]"
                          : "bg-[#f1f5f9] text-[#334155]"
                      }`}
                    >
                      {r.run_type.toUpperCase()}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs font-bold">
                    <span className="text-[#16a34a]">{r.passed_tests} PASS</span> /{" "}
                    <span className="text-[#dc2626]">{r.failed_tests} FAIL</span>
                  </td>
                  <td className="px-4 py-3 font-bold">{r.vdr_score}%</td>
                  <td className="px-4 py-3 font-bold text-[#16a34a]">{r.rsi_score}%</td>
                  <td className="px-4 py-3 text-[#64748b] text-xs">{r.avg_latency_ms} ms</td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <button
                      onClick={() => onInspectRun(r.id)}
                      className="px-3 py-1 text-xs font-bold bg-[#e0f2fe] text-[#1e3a8a] hover:bg-[#bae6fd] rounded-lg cursor-pointer"
                    >
                      Inspect Cards
                    </button>
                    <button
                      onClick={() => api.downloadPdf(r.id)}
                      className="inline-flex items-center gap-1 px-3 py-1 text-xs font-bold bg-[#0f172a] text-white hover:bg-[#1e3a8a] rounded-lg cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      PDF
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
