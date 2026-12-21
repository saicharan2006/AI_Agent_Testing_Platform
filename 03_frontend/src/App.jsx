import React, { useState, useEffect } from "react";
import {
  ShieldCheck, LayoutDashboard, Bot, ListChecks, PlayCircle, Sparkles, LogOut, Crosshair
} from "lucide-react";
import { api, getToken, setToken } from "./api/client";
import LoginView from "./components/LoginView";
import Dashboard from "./pages/Dashboard";
import AgentsPage from "./pages/AgentsPage";
import SuitesPage from "./pages/SuitesPage";
import AuditRunnerPage from "./pages/AuditRunnerPage";
import OpenSourceHubPage from "./pages/OpenSourceHubPage";
import EnterpriseLabPage from "./pages/EnterpriseLabPage";

export default function App() {
  const [user, setUser] = useState(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [tab, setTab] = useState("runner");
  const [agents, setAgents] = useState([]);
  const [suites, setSuites] = useState([]);
  const [runs, setRuns] = useState([]);
  const [runnerAgentId, setRunnerAgentId] = useState(null);
  const [runnerRunId, setRunnerRunId] = useState(null);

  const loadWorkspaceData = async () => {
    try {
      const [a, s, r] = await Promise.all([
        api.getAgents(),
        api.getSuites(),
        api.listExecutions(),
      ]);
      setAgents(a);
      setSuites(s);
      setRuns(r);
    } catch {}
  };

  useEffect(() => {
    const checkAuth = async () => {
      if (getToken()) {
        try {
          const u = await api.me();
          setUser(u);
          await loadWorkspaceData();
        } catch {
          setToken(null);
        }
      }
      setLoadingAuth(false);
    };
    checkAuth();

    const onUnauth = () => setUser(null);
    window.addEventListener("aatp-unauthorized", onUnauth);
    return () => window.removeEventListener("aatp-unauthorized", onUnauth);
  }, []);

  const handleLogin = async (u) => {
    setUser(u);
    await loadWorkspaceData();
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
  };

  if (loadingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b0f19] text-slate-300 text-sm">
        Loading AI Agent Testing Platform...
      </div>
    );
  }

  if (!user) {
    return <LoginView onLogin={handleLogin} />;
  }

  const navItems = [
    { id: "dashboard", label: "Overview & Reports", icon: LayoutDashboard },
    { id: "runner", label: "Audit & Error-Fix Lab", icon: PlayCircle },
    { id: "enterprise", label: "Enterprise Red-Team", icon: Crosshair },
    { id: "agents", label: "Target AI Agents", icon: Bot },
    { id: "hub", label: "Hugging Face & Keys", icon: Sparkles },
    { id: "suites", label: `${suites.length || 16} Test Suites (OWASP)`, icon: ListChecks },
  ];

  return (
    <div className="min-h-screen flex bg-[#f8fafc]">
      <aside className="w-64 bg-[#0f172a] text-slate-200 flex flex-col justify-between shrink-0 border-r border-slate-800">
        <div>
          <div className="p-5 border-b border-slate-800 flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#1e3a8a]">
              <ShieldCheck className="w-6 h-6 text-[#38bdf8]" />
            </div>
            <div>
              <div className="text-sm font-extrabold text-white leading-tight">AI Agent Testing</div>
              <div className="text-[11px] font-semibold text-[#38bdf8]">Major Project • 10 Engines</div>
            </div>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer ${
                    active
                      ? "bg-[#1e3a8a] text-white shadow-sm"
                      : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="text-xs">
            <div className="font-bold text-white">{user.full_name}</div>
            <div className="text-slate-400 uppercase text-[10px] tracking-wider">
              {user.role} &bull; Batch D9
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs font-bold rounded-xl cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      <main className="flex-1 p-6 overflow-y-auto">
        <div className="max-w-6xl mx-auto">
          {tab === "dashboard" && (
            <Dashboard
              runs={runs}
              agents={agents}
              suites={suites}
              onInspectRun={(runId) => {
                setRunnerRunId(runId);
                setTab("runner");
              }}
              onGoToRunner={() => {
                setRunnerRunId(null);
                setTab("runner");
              }}
            />
          )}
          {tab === "agents" && (
            <AgentsPage
              agents={agents}
              onRefresh={loadWorkspaceData}
              onRunWithAgent={(id) => {
                setRunnerAgentId(id);
                setRunnerRunId(null);
                setTab("runner");
              }}
            />
          )}
          {tab === "hub" && (
            <OpenSourceHubPage
              onAgentAdded={async () => {
                await loadWorkspaceData();
                setTab("agents");
              }}
            />
          )}
          {tab === "suites" && <SuitesPage suites={suites} onRefresh={loadWorkspaceData} />}
          {tab === "enterprise" && (
            <EnterpriseLabPage
              agents={agents}
              suites={suites}
              onSuitesChanged={loadWorkspaceData}
            />
          )}
          {tab === "runner" && (
            <AuditRunnerPage
              agents={agents}
              suites={suites}
              selectedAgentId={runnerAgentId}
              selectedRunId={runnerRunId}
              onRunComplete={loadWorkspaceData}
            />
          )}
        </div>
      </main>
    </div>
  );
}
