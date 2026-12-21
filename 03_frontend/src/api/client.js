const API_BASE = "";

export function getToken() {
  return localStorage.getItem("aatp_token");
}

export function setToken(token) {
  if (token) localStorage.setItem("aatp_token", token);
  else localStorage.removeItem("aatp_token");
}

async function apiFetch(path, options = {}) {
  const token = getToken();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401) {
    setToken(null);
    window.dispatchEvent(new Event("aatp-unauthorized"));
  }

  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      errMsg = data.detail || errMsg;
    } catch {}
    throw new Error(errMsg);
  }

  if (res.status === 204) return null;
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/pdf")) {
    return await res.blob();
  }
  return await res.json();
}

export const api = {
  health: () => apiFetch("/health"),
  login: (username, password) =>
    apiFetch("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  me: () => apiFetch("/api/v1/auth/me"),
  getAgents: () => apiFetch("/api/v1/agents"),
  createAgent: (payload) =>
    apiFetch("/api/v1/agents", { method: "POST", body: JSON.stringify(payload) }),
  deleteAgent: (id) => apiFetch(`/api/v1/agents/${id}`, { method: "DELETE" }),
  pingAgent: (id) => apiFetch(`/api/v1/agents/${id}/ping`, { method: "POST" }),
  getDemoMode: (id) => apiFetch(`/api/v1/agents/${id}/demo-mode`),
  setDemoMode: (id, mode, patch_note) =>
    apiFetch(`/api/v1/agents/${id}/demo-mode`, {
      method: "POST",
      body: JSON.stringify({ mode, patch_note }),
    }),
  getSuites: () => apiFetch("/api/v1/test-suites"),
  createSuite: (payload) =>
    apiFetch("/api/v1/test-suites", { method: "POST", body: JSON.stringify(payload) }),
  listExecutions: () => apiFetch("/api/v1/executions"),
  runExecution: (payload) =>
    apiFetch("/api/v1/executions", { method: "POST", body: JSON.stringify(payload) }),
  getExecutionDetail: (runId) => apiFetch(`/api/v1/executions/${runId}`),
  runRetest: (payload) =>
    apiFetch("/api/v1/retest", { method: "POST", body: JSON.stringify(payload) }),
  compareRuns: (preId, postId) => apiFetch(`/api/v1/reports/compare/${preId}/${postId}`),
  getProviders: () => apiFetch("/api/v1/settings/providers"),
  saveProviders: (payload) =>
    apiFetch("/api/v1/settings/providers", { method: "POST", body: JSON.stringify(payload) }),
  getOpenSourceHub: () => apiFetch("/api/v1/opensource/hub"),
  searchHFModels: (q) => apiFetch(`/api/v1/opensource/hf-search?q=${encodeURIComponent(q)}`),
  registerHFAgent: (model_id, display_name) =>
    apiFetch("/api/v1/opensource/register-hf-agent", {
      method: "POST",
      body: JSON.stringify({ model_id, display_name }),
    }),
  downloadPdf: async (runId) => {
    const blob = await apiFetch(`/api/v1/reports/${runId}/pdf`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `AI_Agent_Audit_Report_Run_${runId}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
