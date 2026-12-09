from __future__ import annotations

import os
from pathlib import Path
from flask import Flask, send_from_directory
from flask_cors import CORS

from .models import init_db
from .routes import api_bp


def create_app(test_config: dict | None = None) -> Flask:
    static_dir = Path(__file__).resolve().parent / "static"
    app = Flask(__name__, static_folder=str(static_dir), static_url_path="")

    db_url = os.environ.get("DATABASE_URL", "sqlite:///qa_coach.db")
    if db_url.startswith("postgres://"):
        db_url = db_url.replace("postgres://", "postgresql+psycopg://", 1)
    elif db_url.startswith("postgresql://") and "+psycopg" not in db_url:
        db_url = db_url.replace("postgresql://", "postgresql+psycopg://", 1)

    app.config.update(
        DATABASE_URL=db_url,
        TESTING=False,
    )
    if test_config:
        app.config.update(test_config)

    CORS(app, resources={r"/api/*": {"origins": os.environ.get("CORS_ORIGINS", "*")}})
    init_db(app.config["DATABASE_URL"])
    app.register_blueprint(api_bp, url_prefix="/api/v1")

    @app.after_request
    def add_security_headers(resp):
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        resp.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return resp

    @app.route("/", defaults={"path": ""})
    @app.route("/<path:path>")
    def serve_spa(path: str):
        if static_dir.exists():
            candidate = static_dir / path
            if path and candidate.is_file():
                return send_from_directory(static_dir, path)
            index_file = static_dir / "index.html"
            if index_file.is_file():
                return send_from_directory(static_dir, "index.html")
        return {"service": "qa-coach-api", "status": "ok", "docs": "/api/v1/health"}, 200

    return app
