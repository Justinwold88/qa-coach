import type { BatchSummary, EvaluationRun, HealthResponse, RunsResponse } from "./types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  health: () => request<HealthResponse>("/api/v1/health"),
  evaluateSingle: (payload: {
    scenario_id: string;
    customer_prompt: string;
    agent_reply: string;
    forbidden_tokens: string[];
  }) =>
    request<EvaluationRun>("/api/v1/evaluate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  evaluateBatch: (payload: {
    name: string;
    items: Array<{
      scenario_id?: string;
      customer_prompt: string;
      agent_reply: string;
      forbidden_tokens?: string[];
    }>;
  }) =>
    request<{ batch: BatchSummary; evaluations: EvaluationRun[] }>("/api/v1/evaluate/batch", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listRuns: (route?: string) =>
    request<RunsResponse>(route ? `/api/v1/runs?route=${encodeURIComponent(route)}` : "/api/v1/runs"),
  deleteRun: (id: number) =>
    request<{ deleted: number }>(`/api/v1/runs/${id}`, { method: "DELETE" }),
};
