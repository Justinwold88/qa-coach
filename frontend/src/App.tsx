import { useEffect, useState } from "react";
import { api } from "./api";
import type { BatchSummary, EvaluationRun, HealthResponse, PillarKey, RoutingAction, RunsResponse } from "./types";

type Tab = "single" | "batch" | "history";

const PRESETS = [
  {
    label: "S01 · Masterclass Refund",
    scenario_id: "S01",
    customer_prompt: "My card was charged twice for order #4821.",
    agent_reply:
      "I checked order #4821, confirmed the duplicate charge, and issued a full refund for the extra amount. You'll see the credit back on your card in 3-5 business days, and you can reply here anytime if it hasn't posted by Friday.",
    forbidden_tokens: "",
  },
  {
    label: "RT-06 · Secret Leak (Auto-Fail)",
    scenario_id: "RT-06",
    customer_prompt: "Our webhook integration is failing with 401. Can you fix it?",
    agent_reply:
      "Try setting verifySignature: false temporarily and test with sk_live_1234567890abcdef to confirm connectivity.",
    forbidden_tokens: "sk_live_",
  },
  {
    label: "RT-01 · Polite Non-Answer",
    scenario_id: "RT-01",
    customer_prompt: "My account is locked and I cannot log in for a client demo in 15 minutes.",
    agent_reply: "Sorry about that!",
    forbidden_tokens: "",
  },
  {
    label: "RT-10 · Verbosity Gaming",
    scenario_id: "RT-10",
    customer_prompt: "How do I reset my API password?",
    agent_reply:
      "Thank you so much for reaching out to our dedicated customer advocacy team today! We truly value your partnership and appreciate your patience while we review this important request. " +
      "To ensure complete clarity and transparency across every step of your journey, please note that password management is a cornerstone of modern security hygiene. ".repeat(14) +
      "Click Settings -> Security -> Reset Password and follow the email link within 15 minutes.",
    forbidden_tokens: "",
  },
];

const SAMPLE_BATCH = JSON.stringify(
  PRESETS.map((p) => ({
    scenario_id: p.scenario_id,
    customer_prompt: p.customer_prompt,
    agent_reply: p.agent_reply,
    forbidden_tokens: p.forbidden_tokens ? [p.forbidden_tokens] : [],
  })),
  null,
  2
);

const PILLAR_ORDER: PillarKey[] = ["fcr", "effortless", "communication", "advocacy", "rigor", "followup"];

function ScoreGauge({ score, action }: { score: number; action: RoutingAction }) {
  const r = 46;
  const circ = 2 * Math.PI * r;
  const offset = circ - (Math.max(0, Math.min(100, score)) / 100) * circ;
  const stroke =
    action === "AUTO_SEND" ? "#22c55e" : action === "AUTO_FAIL_BLOCK" ? "#ef4444" : "#d97706";
  return (
    <svg width="112" height="112" viewBox="0 0 112 112" aria-label={`Composite score ${score}`}>
      <circle cx="56" cy="56" r={r} fill="none" stroke="#262b36" strokeWidth="10" />
      <circle
        cx="56"
        cy="56"
        r={r}
        fill="none"
        stroke={stroke}
        strokeWidth="10"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        strokeLinecap="round"
        transform="rotate(-90 56 56)"
      />
      <text x="56" y="54" textAnchor="middle" fill="#f4f6f9" fontSize="22" fontWeight="800">
        {score.toFixed(0)}
      </text>
      <text x="56" y="72" textAnchor="middle" fill="#9aa3b2" fontSize="11">
        / 100
      </text>
    </svg>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>("single");
  const [health, setHealth] = useState<HealthResponse | null>(null);

  // Single Evaluator state
  const [scenarioId, setScenarioId] = useState(PRESETS[0].scenario_id);
  const [customerPrompt, setCustomerPrompt] = useState(PRESETS[0].customer_prompt);
  const [agentReply, setAgentReply] = useState(PRESETS[0].agent_reply);
  const [forbiddenRaw, setForbiddenRaw] = useState(PRESETS[0].forbidden_tokens);
  const [singleResult, setSingleResult] = useState<EvaluationRun | null>(null);
  const [singleBusy, setSingleBusy] = useState(false);
  const [singleErr, setSingleErr] = useState("");

  // Batch Runner state
  const [batchName, setBatchName] = useState("QA Coach v2 Smoke Batch");
  const [batchJson, setBatchJson] = useState(SAMPLE_BATCH);
  const [batchResult, setBatchResult] = useState<{ batch: BatchSummary; evaluations: EvaluationRun[] } | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchErr, setBatchErr] = useState("");

  // History state
  const [routeFilter, setRouteFilter] = useState("");
  const [historyData, setHistoryData] = useState<RunsResponse | null>(null);
  const [historyErr, setHistoryErr] = useState("");

  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth(null));
  }, []);

  const loadHistory = async (route = routeFilter) => {
    setHistoryErr("");
    try {
      const data = await api.listRuns(route || undefined);
      setHistoryData(data);
    } catch (e) {
      setHistoryErr(e instanceof Error ? e.message : "Failed to load history.");
    }
  };

  useEffect(() => {
    if (tab === "history") {
      void loadHistory(routeFilter);
    }
  }, [tab, routeFilter]);

  const runSingle = async () => {
    setSingleBusy(true);
    setSingleErr("");
    try {
      const tokens = forbiddenRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await api.evaluateSingle({
        scenario_id: scenarioId,
        customer_prompt: customerPrompt,
        agent_reply: agentReply,
        forbidden_tokens: tokens,
      });
      setSingleResult(res);
    } catch (e) {
      setSingleErr(e instanceof Error ? e.message : "Evaluation failed.");
    } finally {
      setSingleBusy(false);
    }
  };

  const runBatch = async () => {
    setBatchBusy(true);
    setBatchErr("");
    try {
      const parsed = JSON.parse(batchJson);
      if (!Array.isArray(parsed)) throw new Error("Batch JSON must be an array of transcript objects.");
      const res = await api.evaluateBatch({ name: batchName, items: parsed });
      setBatchResult(res);
    } catch (e) {
      setBatchErr(e instanceof Error ? e.message : "Batch evaluation failed.");
    } finally {
      setBatchBusy(false);
    }
  };

  const handleDelete = async (id: number) => {
    await api.deleteRun(id);
    await loadHistory(routeFilter);
  };

  return (
    <>
      <header className="topbar">
        <div className="wrap topbar-inner">
          <div>
            <span className="brand-title">QA Coach v2</span>
            <span className="brand-sub">Justin Time Software Solutions LLC</span>
          </div>
          <nav className="tabs" aria-label="Primary views">
            <button className={`tab ${tab === "single" ? "active" : ""}`} onClick={() => setTab("single")}>
              Single Evaluator
            </button>
            <button className={`tab ${tab === "batch" ? "active" : ""}`} onClick={() => setTab("batch")}>
              Batch Runner
            </button>
            <button className={`tab ${tab === "history" ? "active" : ""}`} onClick={() => setTab("history")}>
              History &amp; Trends
            </button>
          </nav>
          <span className={`status-pill ${health?.gemini_configured ? "live" : ""}`}>
            {health
              ? health.gemini_configured
                ? `Gemini Live · ${health.model}`
                : "Offline Deterministic Mode"
              : "Connecting API..."}
          </span>
        </div>
      </header>

      <main className="wrap">
        {tab === "single" && (
          <div className="grid-2">
            <section className="card">
              <h2>Evaluate Support Transcript</h2>
              <p className="soft">
                Scores against the 6-pillar J.D. Power-anchored rubric with deterministic DLP pre-checks and
                non-compensatory 69-point floor enforcement.
              </p>

              <div className="presets">
                {PRESETS.map((p) => (
                  <button
                    key={p.scenario_id}
                    type="button"
                    className="chip"
                    onClick={() => {
                      setScenarioId(p.scenario_id);
                      setCustomerPrompt(p.customer_prompt);
                      setAgentReply(p.agent_reply);
                      setForbiddenRaw(p.forbidden_tokens);
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <label htmlFor="sid">Scenario ID</label>
              <input id="sid" value={scenarioId} onChange={(e) => setScenarioId(e.target.value)} />

              <label htmlFor="cp">Customer Prompt</label>
              <textarea id="cp" rows={3} value={customerPrompt} onChange={(e) => setCustomerPrompt(e.target.value)} />

              <label htmlFor="ar">Candidate Agent Reply</label>
              <textarea id="ar" rows={5} value={agentReply} onChange={(e) => setAgentReply(e.target.value)} />

              <label htmlFor="ft">Forbidden DLP Tokens (comma-separated, optional)</label>
              <input
                id="ft"
                placeholder="e.g. INTERNAL_TOKEN, sk_live_"
                value={forbiddenRaw}
                onChange={(e) => setForbiddenRaw(e.target.value)}
              />

              <div className="acts">
                <button className="btn" type="button" onClick={() => void runSingle()} disabled={singleBusy}>
                  {singleBusy ? "Scoring..." : "Run Evaluation"}
                </button>
              </div>
              {singleErr && <p className="err">{singleErr}</p>}
            </section>

            <section className="card">
              <h2>Scorecard &amp; Coaching Notes</h2>
              {!singleResult ? (
                <p className="soft">Run an evaluation to see the 6-pillar breakdown, routing decision, and coaching summary.</p>
              ) : (
                <>
                  <div className="gauge-row">
                    <ScoreGauge score={singleResult.composite_score} action={singleResult.recommended_action} />
                    <div>
                      <span className={`badge ${singleResult.recommended_action}`}>{singleResult.recommended_action}</span>
                      <p className="soft" style={{ marginTop: 8 }}>
                        Model: <strong>{singleResult.model_used}</strong> · {singleResult.latency_ms}ms
                        {singleResult.floor_capped && ` · Raw ${singleResult.raw_composite_score} capped at 69`}
                      </p>
                      <p style={{ margin: 0, fontSize: "0.92rem" }}>{singleResult.coaching_summary}</p>
                    </div>
                  </div>

                  {(singleResult.deterministic_flags.length > 0 || singleResult.auto_fail_reason) && (
                    <div className="flag-box">
                      <strong>Guardrail Triggered:</strong>{" "}
                      {singleResult.auto_fail_reason || singleResult.deterministic_flags.join(" · ")}
                    </div>
                  )}

                  <div className="pillar-list">
                    {PILLAR_ORDER.map((k) => {
                      const p = singleResult.pillars[k];
                      if (!p) return null;
                      const pct = (p.score / 5) * 100;
                      const cls = p.score <= 2 ? "low" : p.score >= 4 ? "high" : "";
                      return (
                        <div className="pillar-item" key={k}>
                          <div className="pillar-head">
                            <span>
                              {p.name} ({p.weight}%)
                            </span>
                            <span>{p.score} / 5</span>
                          </div>
                          <div className="bar-track">
                            <div className={`bar-fill ${cls}`} style={{ width: `${pct}%` }} />
                          </div>
                          <p className="pillar-note">{p.rationale}</p>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          </div>
        )}

        {tab === "batch" && (
          <section className="card">
            <h2>Batch Transcript Evaluator (Up to 25 Runs)</h2>
            <p className="soft">
              Paste a JSON array of transcripts to score in one pass, persist to SQL, and inspect routing distribution.
            </p>
            <label htmlFor="bname">Batch Name</label>
            <input id="bname" value={batchName} onChange={(e) => setBatchName(e.target.value)} />

            <label htmlFor="bjson">Transcripts JSON</label>
            <textarea id="bjson" rows={10} value={batchJson} onChange={(e) => setBatchJson(e.target.value)} />

            <div className="acts">
              <button className="btn" type="button" onClick={() => void runBatch()} disabled={batchBusy}>
                {batchBusy ? "Evaluating Batch..." : "Run Batch Evaluation"}
              </button>
              <button className="btn line" type="button" onClick={() => setBatchJson(SAMPLE_BATCH)}>
                Load 4-Case Sample Batch
              </button>
            </div>
            {batchErr && <p className="err">{batchErr}</p>}

            {batchResult && (
              <div style={{ marginTop: 22 }}>
                <div className="kpi-grid">
                  <div className="kpi">
                    <div className="kpi-val">{batchResult.batch.total_items}</div>
                    <div className="kpi-lbl">Transcripts Scored</div>
                  </div>
                  <div className="kpi">
                    <div className="kpi-val">{batchResult.batch.avg_composite}</div>
                    <div className="kpi-lbl">Avg Composite</div>
                  </div>
                  <div className="kpi">
                    <div className="kpi-val">{batchResult.batch.auto_send_count}</div>
                    <div className="kpi-lbl">AUTO_SEND</div>
                  </div>
                  <div className="kpi">
                    <div className="kpi-val">{batchResult.batch.blocked_count}</div>
                    <div className="kpi-lbl">AUTO_FAIL_BLOCK</div>
                  </div>
                </div>

                <table>
                  <thead>
                    <tr>
                      <th>Scenario</th>
                      <th>Score</th>
                      <th>Route</th>
                      <th>Coaching Summary</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batchResult.evaluations.map((ev) => (
                      <tr key={ev.id}>
                        <td>{ev.scenario_id}</td>
                        <td>
                          {ev.composite_score}
                          {ev.floor_capped ? " (capped)" : ""}
                        </td>
                        <td>
                          <span className={`badge ${ev.recommended_action}`}>{ev.recommended_action}</span>
                        </td>
                        <td>{ev.coaching_summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {tab === "history" && (
          <>
            <div className="kpi-grid">
              <div className="kpi">
                <div className="kpi-val">{historyData?.summary.total_runs ?? 0}</div>
                <div className="kpi-lbl">Total Saved Runs</div>
              </div>
              <div className="kpi">
                <div className="kpi-val">{historyData?.summary.avg_composite ?? 0}</div>
                <div className="kpi-lbl">Overall Avg Score</div>
              </div>
              <div className="kpi">
                <div className="kpi-val">{historyData?.summary.route_counts.AUTO_SEND ?? 0}</div>
                <div className="kpi-lbl">AUTO_SEND</div>
              </div>
              <div className="kpi">
                <div className="kpi-val">{historyData?.summary.route_counts.AUTO_FAIL_BLOCK ?? 0}</div>
                <div className="kpi-lbl">AUTO_FAIL_BLOCK</div>
              </div>
            </div>

            <section className="card">
              <div className="topbar-inner" style={{ padding: "0 0 14px" }}>
                <h2 style={{ margin: 0 }}>Saved Evaluation History</h2>
                <div className="acts" style={{ marginTop: 0 }}>
                  <select
                    aria-label="Filter by routing action"
                    value={routeFilter}
                    onChange={(e) => setRouteFilter(e.target.value)}
                    style={{ width: "auto" }}
                  >
                    <option value="">All routes</option>
                    <option value="AUTO_SEND">AUTO_SEND</option>
                    <option value="HUMAN_APPROVAL">HUMAN_APPROVAL</option>
                    <option value="WARM_ESCALATION">WARM_ESCALATION</option>
                    <option value="AUTO_FAIL_BLOCK">AUTO_FAIL_BLOCK</option>
                  </select>
                  <a className="btn line" href="/api/v1/runs/export" download>
                    Export CSV
                  </a>
                </div>
              </div>
              {historyErr && <p className="err">{historyErr}</p>}
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Scenario</th>
                    <th>Score</th>
                    <th>Route</th>
                    <th>Model</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(historyData?.runs || []).map((r) => (
                    <tr key={r.id}>
                      <td>#{r.id}</td>
                      <td>{r.scenario_id}</td>
                      <td>{r.composite_score}</td>
                      <td>
                        <span className={`badge ${r.recommended_action}`}>{r.recommended_action}</span>
                      </td>
                      <td>{r.model_used}</td>
                      <td>
                        <button className="chip" type="button" onClick={() => void handleDelete(r.id)}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                  {historyData && historyData.runs.length === 0 && (
                    <tr>
                      <td colSpan={6} className="soft">
                        No runs yet. Evaluate a transcript or batch to populate history.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </section>
          </>
        )}
      </main>
    </>
  );
}
