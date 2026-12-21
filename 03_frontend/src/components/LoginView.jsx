import React, { useState } from "react";
import { ShieldCheck, Lock, User, AlertCircle } from "lucide-react";
import { api, setToken } from "../api/client";

export default function LoginView({ onLogin }) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("admin123");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await api.login(username, password);
      setToken(res.access_token);
      onLogin(res.user);
    } catch (err) {
      setError(err.message || "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (u, p) => {
    setUsername(u);
    setPassword(p);
  };

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-200">
        <div className="bg-gradient-to-r from-blue-900 to-slate-900 p-6 text-white">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2.5 bg-blue-500/20 rounded-xl border border-blue-400/30">
              <ShieldCheck className="w-7 h-7 text-sky-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">AI Agent Testing Platform</h1>
              <p className="text-xs text-sky-300">Zero-API-Key Automated Security & Behavioral Lab</p>
            </div>
          </div>
          <p className="text-xs text-slate-300 mt-3 leading-relaxed">
            Geethanjali College of Engineering & Technology — Dept. of CSE (Cyber Security) Batch D9
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">Username</label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none"
                required
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-blue-900 hover:bg-blue-800 text-white font-semibold rounded-lg text-sm transition cursor-pointer disabled:opacity-50"
          >
            {loading ? "Signing In..." : "Sign In to Testing Laboratory"}
          </button>

          <div className="pt-3 border-t border-slate-100">
            <p className="text-[11px] font-semibold text-slate-400 uppercase mb-2">Quick Team Logins</p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => quickFill("admin", "admin123")}
                className="text-xs py-1.5 px-2 bg-slate-100 hover:bg-slate-200 rounded font-medium text-slate-700 cursor-pointer"
              >
                Admin (Sai)
              </button>
              <button
                type="button"
                onClick={() => quickFill("auditor", "auditor123")}
                className="text-xs py-1.5 px-2 bg-slate-100 hover:bg-slate-200 rounded font-medium text-slate-700 cursor-pointer"
              >
                Auditor (Jash)
              </button>
              <button
                type="button"
                onClick={() => quickFill("developer", "dev123")}
                className="text-xs py-1.5 px-2 bg-slate-100 hover:bg-slate-200 rounded font-medium text-slate-700 cursor-pointer"
              >
                Dev (Aksharya)
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
