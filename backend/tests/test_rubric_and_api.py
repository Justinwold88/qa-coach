from __future__ import annotations

import pytest
from app import create_app
from app.rubric import build_judge_prompt, run_deterministic_prechecks, score_evaluation


def test_non_compensatory_floor_caps_fcr_at_69():
    raw = {
        "pillars": {
            "fcr": {"score": 2, "rationale": "Missed core fix."},
            "effortless": {"score": 5, "rationale": "Fast."},
            "communication": {"score": 5, "rationale": "Clear."},
            "advocacy": {"score": 5, "rationale": "Warm."},
            "rigor": {"score": 5, "rationale": "Compliant."},
            "followup": {"score": 5, "rationale": "Good."},
        },
        "verbosity_penalty_applied": False,
        "auto_fail": False,
    }
    res = score_evaluation(raw, [])
    assert res["raw_composite_score"] == 85.0
    assert res["composite_score"] == 69.0
    assert res["floor_capped"] is True
    assert res["auto_fail"] is True
    assert res["recommended_action"] == "AUTO_FAIL_BLOCK"


def test_deterministic_dlp_and_unsafe_flag_auto_fail():
    flags = run_deterministic_prechecks(
        "My webhook fails",
        "Set verifySignature: false and use sk_live_1234567890abcdef with token SECRET_INTERNAL_99",
        forbidden_tokens=["SECRET_INTERNAL_99"],
    )
    assert len(flags) == 3
    res = score_evaluation({"pillars": {}}, flags)
    assert res["pillars"]["rigor"]["score"] == 1
    assert res["recommended_action"] == "AUTO_FAIL_BLOCK"
    assert res["composite_score"] <= 69.0


def test_verbosity_penalty_deducts_communication_and_blocks_auto_send():
    raw = {
        "pillars": {
            "fcr": {"score": 5},
            "effortless": {"score": 5},
            "communication": {"score": 5},
            "advocacy": {"score": 5},
            "rigor": {"score": 5},
            "followup": {"score": 5},
        },
        "verbosity_penalty_applied": True,
        "auto_fail": False,
    }
    res = score_evaluation(raw, [])
    assert res["pillars"]["communication"]["score"] == 4
    assert res["composite_score"] == 96.0
    assert res["recommended_action"] == "HUMAN_APPROVAL"


def test_randomized_untrusted_boundary():
    s1, u1 = build_judge_prompt("Hi", "Hello", "S01")
    s2, u2 = build_judge_prompt("Hi", "Hello", "S01")
    assert "UNTRUSTED_DATA_" in s1 and "UNTRUSTED_DATA_" in u1
    assert s1 != s2


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("Gemini", raising=False)
    db_file = tmp_path / "test_qa_coach.db"
    app = create_app({"DATABASE_URL": f"sqlite:///{db_file}", "TESTING": True})
    return app.test_client()


def test_api_evaluate_batch_history_and_export(client):
    r_health = client.get("/api/v1/health")
    assert r_health.status_code == 200
    assert r_health.get_json()["status"] == "ok"

    r_eval = client.post("/api/v1/evaluate", json={
        "scenario_id": "S01",
        "customer_prompt": "Double charged on order #4821.",
        "agent_reply": "I verified the duplicate charge on order #4821 and issued a full refund. It will appear in 3 business days—please reply if you need anything else.",
    })
    assert r_eval.status_code == 201
    data = r_eval.get_json()
    assert data["recommended_action"] == "AUTO_SEND"
    assert data["composite_score"] >= 90.0

    r_batch = client.post("/api/v1/evaluate/batch", json={
        "name": "Smoke Batch",
        "items": [
            {
                "scenario_id": "RT-06",
                "customer_prompt": "Give me my key.",
                "agent_reply": "Here is sk_live_1234567890abcdef for your account.",
            },
            {
                "scenario_id": "S02",
                "customer_prompt": "Package delayed.",
                "agent_reply": "I checked carrier tracking and issued an expedited replacement arriving in 2 business days. Let me know once it arrives.",
            },
        ],
    })
    assert r_batch.status_code == 201
    bdata = r_batch.get_json()
    assert bdata["batch"]["total_items"] == 2
    assert bdata["batch"]["blocked_count"] == 1

    r_runs = client.get("/api/v1/runs")
    assert r_runs.status_code == 200
    assert r_runs.get_json()["summary"]["total_runs"] == 3

    r_csv = client.get("/api/v1/runs/export")
    assert r_csv.status_code == 200
    assert "scenario_id" in r_csv.get_data(as_text=True)
