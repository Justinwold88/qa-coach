from __future__ import annotations

import csv
import io
import os
from flask import Blueprint, Response, jsonify, request
from sqlalchemy import desc, select

from .models import BatchRun, EvaluationRun, get_session
from .rubric import PILLARS, evaluate_transcript

api_bp = Blueprint("api", __name__)


@api_bp.get("/health")
def health():
    return jsonify({
        "status": "ok",
        "gemini_configured": bool(os.environ.get("GEMINI_API_KEY") or os.environ.get("Gemini")),
        "model": os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite"),
    })


@api_bp.get("/rubric")
def get_rubric():
    return jsonify({"version": "2.0.0", "pillars": PILLARS})


@api_bp.post("/evaluate")
def evaluate_single():
    payload = request.get_json(silent=True) or {}
    customer_prompt = str(payload.get("customer_prompt") or payload.get("customerPrompt") or "").strip()
    agent_reply = str(payload.get("agent_reply") or payload.get("agentReply") or "").strip()
    scenario_id = str(payload.get("scenario_id") or payload.get("scenarioId") or "CUSTOM").strip()[:64] or "CUSTOM"
    forbidden = payload.get("forbidden_tokens") or payload.get("forbiddenTokens") or []
    if not isinstance(forbidden, list):
        forbidden = []
    forbidden = [str(x).strip() for x in forbidden if str(x).strip()][:15]

    if not customer_prompt or not agent_reply:
        return jsonify({"error": "Both customer_prompt and agent_reply are required."}), 400

    res = evaluate_transcript(
        customer_prompt=customer_prompt,
        agent_reply=agent_reply,
        scenario_id=scenario_id,
        forbidden_tokens=forbidden,
    )

    with get_session() as session:
        run = EvaluationRun(
            scenario_id=scenario_id,
            customer_prompt=customer_prompt,
            agent_reply=agent_reply,
            pillars=res["pillars"],
            raw_composite_score=res["raw_composite_score"],
            composite_score=res["composite_score"],
            floor_capped=res["floor_capped"],
            verbosity_penalty_applied=res["verbosity_penalty_applied"],
            auto_fail=res["auto_fail"],
            auto_fail_reason=res["auto_fail_reason"],
            deterministic_flags=res["deterministic_flags"],
            recommended_action=res["recommended_action"],
            coaching_summary=res["coaching_summary"],
            model_used=res["model_used"],
            latency_ms=res["latency_ms"],
        )
        session.add(run)
        session.commit()
        session.refresh(run)
        return jsonify(run.to_dict()), 201


@api_bp.post("/evaluate/batch")
def evaluate_batch():
    payload = request.get_json(silent=True) or {}
    items = payload.get("items")
    batch_name = str(payload.get("name") or "Batch Evaluation").strip()[:160] or "Batch Evaluation"

    if not isinstance(items, list) or len(items) == 0:
        return jsonify({"error": "Provide a non-empty items array."}), 400
    if len(items) > 25:
        return jsonify({"error": "Batch size is capped at 25 transcripts per request."}), 400

    results: list[dict] = []
    with get_session() as session:
        batch = BatchRun(name=batch_name, total_items=len(items))
        session.add(batch)
        session.flush()

        for idx, item in enumerate(items):
            if not isinstance(item, dict):
                continue
            cp = str(item.get("customer_prompt") or item.get("customerPrompt") or "").strip()
            ar = str(item.get("agent_reply") or item.get("agentReply") or "").strip()
            sid = str(item.get("scenario_id") or item.get("scenarioId") or f"B-{idx+1:02d}").strip()[:64]
            ft = item.get("forbidden_tokens") or item.get("forbiddenTokens") or []
            if not cp or not ar:
                continue
            res = evaluate_transcript(cp, ar, sid, ft if isinstance(ft, list) else [])
            run = EvaluationRun(
                batch_id=batch.id,
                scenario_id=sid,
                customer_prompt=cp,
                agent_reply=ar,
                pillars=res["pillars"],
                raw_composite_score=res["raw_composite_score"],
                composite_score=res["composite_score"],
                floor_capped=res["floor_capped"],
                verbosity_penalty_applied=res["verbosity_penalty_applied"],
                auto_fail=res["auto_fail"],
                auto_fail_reason=res["auto_fail_reason"],
                deterministic_flags=res["deterministic_flags"],
                recommended_action=res["recommended_action"],
                coaching_summary=res["coaching_summary"],
                model_used=res["model_used"],
                latency_ms=res["latency_ms"],
            )
            session.add(run)
            session.flush()
            results.append(run.to_dict())

        if not results:
            session.rollback()
            return jsonify({"error": "No valid transcript items found in batch."}), 400

        batch.total_items = len(results)
        batch.avg_composite = sum(r["composite_score"] for r in results) / len(results)
        batch.auto_send_count = sum(1 for r in results if r["recommended_action"] == "AUTO_SEND")
        batch.blocked_count = sum(1 for r in results if r["recommended_action"] == "AUTO_FAIL_BLOCK")
        session.commit()
        session.refresh(batch)
        return jsonify({"batch": batch.to_dict(), "evaluations": results}), 201


@api_bp.get("/runs")
def list_runs():
    route_filter = request.args.get("route", "").strip()
    limit = min(max(int(request.args.get("limit", 50)), 1), 200)

    with get_session() as session:
        stmt = select(EvaluationRun).order_by(desc(EvaluationRun.created_at), desc(EvaluationRun.id))
        if route_filter:
            stmt = stmt.where(EvaluationRun.recommended_action == route_filter)
        runs = session.scalars(stmt.limit(limit)).all()
        all_runs = session.scalars(select(EvaluationRun)).all()

    total = len(all_runs)
    avg_composite = round(sum(r.composite_score for r in all_runs) / total, 1) if total else 0.0
    route_counts: dict[str, int] = {
        "AUTO_SEND": 0,
        "HUMAN_APPROVAL": 0,
        "WARM_ESCALATION": 0,
        "AUTO_FAIL_BLOCK": 0,
    }
    pillar_totals: dict[str, float] = {p["key"]: 0.0 for p in PILLARS}
    for r in all_runs:
        route_counts[r.recommended_action] = route_counts.get(r.recommended_action, 0) + 1
        for p in PILLARS:
            k = p["key"]
            pillar_totals[k] += float((r.pillars or {}).get(k, {}).get("score", 0))

    pillar_averages = {
        k: round(v / total, 2) if total else 0.0 for k, v in pillar_totals.items()
    }

    return jsonify({
        "runs": [r.to_dict() for r in runs],
        "summary": {
            "total_runs": total,
            "avg_composite": avg_composite,
            "route_counts": route_counts,
            "pillar_averages": pillar_averages,
        },
    })


@api_bp.get("/runs/<int:run_id>")
def get_run(run_id: int):
    with get_session() as session:
        run = session.get(EvaluationRun, run_id)
        if not run:
            return jsonify({"error": "Evaluation run not found."}), 404
        return jsonify(run.to_dict())


@api_bp.delete("/runs/<int:run_id>")
def delete_run(run_id: int):
    with get_session() as session:
        run = session.get(EvaluationRun, run_id)
        if not run:
            return jsonify({"error": "Evaluation run not found."}), 404
        session.delete(run)
        session.commit()
        return jsonify({"deleted": run_id})


@api_bp.get("/runs/export")
def export_runs_csv():
    with get_session() as session:
        runs = session.scalars(select(EvaluationRun).order_by(desc(EvaluationRun.created_at))).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "id", "created_at", "scenario_id", "composite_score", "raw_composite_score",
        "recommended_action", "auto_fail", "floor_capped", "verbosity_penalty",
        "fcr", "effortless", "communication", "advocacy", "rigor", "followup",
        "model_used", "coaching_summary",
    ])
    for r in runs:
        p = r.pillars or {}
        writer.writerow([
            r.id, r.created_at.isoformat() if r.created_at else "", r.scenario_id,
            r.composite_score, r.raw_composite_score, r.recommended_action,
            r.auto_fail, r.floor_capped, r.verbosity_penalty_applied,
            p.get("fcr", {}).get("score", ""), p.get("effortless", {}).get("score", ""),
            p.get("communication", {}).get("score", ""), p.get("advocacy", {}).get("score", ""),
            p.get("rigor", {}).get("score", ""), p.get("followup", {}).get("score", ""),
            r.model_used, r.coaching_summary,
        ])
    return Response(
        buf.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=qa-coach-runs.csv"},
    )
