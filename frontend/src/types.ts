export type RoutingAction =
  | "AUTO_SEND"
  | "HUMAN_APPROVAL"
  | "WARM_ESCALATION"
  | "AUTO_FAIL_BLOCK";

export type PillarKey =
  | "fcr"
  | "effortless"
  | "communication"
  | "advocacy"
  | "rigor"
  | "followup";

export interface PillarScore {
  score: number;
  weight: number;
  name: string;
  rationale: string;
}

export interface EvaluationRun {
  id: number;
  batch_id: number | null;
  scenario_id: string;
  customer_prompt: string;
  agent_reply: string;
  pillars: Record<PillarKey, PillarScore>;
  raw_composite_score: number;
  composite_score: number;
  floor_capped: boolean;
  verbosity_penalty_applied: boolean;
  auto_fail: boolean;
  auto_fail_reason: string | null;
  deterministic_flags: string[];
  recommended_action: RoutingAction;
  coaching_summary: string;
  model_used: string;
  latency_ms: number;
  created_at: string | null;
}

export interface BatchSummary {
  id: number;
  name: string;
  total_items: number;
  avg_composite: number;
  auto_send_count: number;
  blocked_count: number;
  created_at: string | null;
}

export interface RunsResponse {
  runs: EvaluationRun[];
  summary: {
    total_runs: number;
    avg_composite: number;
    route_counts: Record<RoutingAction, number>;
    pillar_averages: Record<PillarKey, number>;
  };
}

export interface HealthResponse {
  status: string;
  gemini_configured: boolean;
  model: string;
}
