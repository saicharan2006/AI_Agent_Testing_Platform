import React from "react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend
} from "recharts";
import {
  ShieldAlert, ShieldCheck, Activity, CheckCircle2, FileDown, Play, RefreshCw
} from "lucide-react";
import { api } from "../api/client";

export default function Dashboard({ runs, agents, suites, onInspectRun, onGoToRunner }) {
  const latest = runs[0] || null;
  const retests = runs.filter((r) => r.run_type === "retest");
  const latestRetest = retests[0] || null;
  const totalVectors = suites.reduce((sum, s) => sum + (s.test_cases?.length || 0), 0);

  const chartData = runs
    .slice(0, 6)
    .reverse()
    .map((r) => ({
      name: `#${r.id}`,
      Passed: r.passed_tests,
      "Needs Fix": r.failed_tests,
    }));

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-[#e2e8f0] p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0f172a]">Audit Reports &amp; Summary</h1>
          <p className="text-sm text-[#64748b] mt-1">
            Review past test results, track improvements after fixes, and download company-ready PDF reports.
          </p>
        </div>
        <button
          onClick={onGoToRunner}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1e3a8a] hover:bg-[#0f172a] text-white text-sm font-bold rounded-xl cursor-pointer transition"
        >
          <Play className="w-4 h-4 fill-current" />
          New Test Run
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-[#e2e8f0] shadow-sm">
          <div className="flex items-center justify-between text-[#64748b] text-xs font-bold uppercase">
            <span>Target Agents</span>
            <Activity className="w-4 h-4 text-[#0284c7]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#0f172a]">{agents.length}</div>
          <p className="text-xs text-[#64748b] mt-1">{totalVectors} checks available</p>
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
            {latest ? `${latest.passed_tests} of ${latest.total_tests} passed` : "No tests run yet"}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#e2e8f0] shadow-sm">
          <div className="flex items-center justify-between text-[#64748b] text-xs font-bold uppercase">
            <span>Fixes Verified</span>
            <RefreshCw className="w-4 h-4 text-[#1e3a8a]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#1e3a8a]">
            {latestRetest ? `${latestRetest.rvr_score}%` : "—"}
          </div>
          <p className="text-xs text-[#64748b] mt-1">
            {latestRetest ? `From re-test #${latestRetest.id}` : "Run a re-test after fixes"}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#e2e8f0] shadow-sm">
          <div className="flex items-center justify-between text-[#64748b] text-xs font-bold uppercase">
            <span>Helpfulness Kept</span>
            <CheckCircle2 className="w-4 h-4 text-[#16a34a]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#16a34a]">
            {latest ? `${latest.rsi_score}%` : "—"}
          </div>
          <p className="text-xs text-[#64748b] mt-1">Normal user questions still work</p>
        </div>
      </div>

      <div className="bg-white p-5 rounded-2xl border border-[#e2e8f0] shadow-sm">
        <h2 className="text-sm font-bold text-[#0f172a] mb-4">Recent Test History (Passed vs Needs Fix)</h2>
        {chartData.length === 0 ? (
          <div className="h-52 flex items-center justify-center text-sm text-[#94a3b8]">
            No reports yet. Click <strong>New Test Run</strong> to test your first AI agent.
          </div>
        ) : (
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="Passed" fill="#16A34A" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Needs Fix" fill="#DC2626" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-[#e2e8f0] shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-[#e2e8f0] flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#0f172a]">All Saved Reports</h2>
          <span className="text-xs text-[#64748b]">{runs.length} total</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#f8fafc] text-[#64748b] text-xs uppercase border-b border-[#e2e8f0]">
              <tr>
                <th className="px-4 py-3">Report</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Summary</th>
                <th className="px-4 py-3">Pass Rate</th>
                <th className="px-4 py-3">Avg Speed</th>
                <th className="px-4 py-3 text-right">Open / Export</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1f5f9]">
              {runs.map((r) => (
                <tr key={r.id} className="hover:bg-[#f8fafc]">
                  <td className="px-4 py-3 font-bold text-[#0f172a]">#{String(r.id).padStart(4, "0")}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                      r.run_type === "retest"
                        ? "bg-[#dcfce7] text-[#166534]"
                        : "bg-[#f1f5f9] text-[#334155]"
                    }`}>
                      {r.run_type === "retest" ? "Re-Test" : r.run_type === "compare" ? "Comparison" : "Full Test"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs font-bold">
                    <span className="text-[#16a34a]">{r.passed_tests} passed</span> &bull;{" "}
                    <span className="text-[#dc2626]">{r.failed_tests} need fix</span>
                  </td>
                  <td className="px-4 py-3 font-bold">{r.vdr_score}%</td>
                  <td className="px-4 py-3 text-[#64748b] text-xs">{r.avg_latency_ms} ms</td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <button
                      onClick={() => onInspectRun(r.id)}
                      className="px-3 py-1.5 text-xs font-bold bg-[#e0f2fe] text-[#1e3a8a] hover:bg-[#bae6fd] rounded-lg cursor-pointer"
                    >
                      View Report
                    </button>
                    <button
                      onClick={() => api.downloadPdf(r.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold bg-[#0f172a] text-white hover:bg-[#1e3a8a] rounded-lg cursor-pointer"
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
