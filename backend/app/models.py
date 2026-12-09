from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship, sessionmaker, Session


class Base(DeclarativeBase):
    pass


class BatchRun(Base):
    __tablename__ = "batch_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(160), default="Untitled Batch")
    total_items: Mapped[int] = mapped_column(Integer, default=0)
    avg_composite: Mapped[float] = mapped_column(Float, default=0.0)
    auto_send_count: Mapped[int] = mapped_column(Integer, default=0)
    blocked_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    evaluations: Mapped[list["EvaluationRun"]] = relationship(
        back_populates="batch", cascade="all, delete-orphan"
    )

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "total_items": self.total_items,
            "avg_composite": round(self.avg_composite, 1),
            "auto_send_count": self.auto_send_count,
            "blocked_count": self.blocked_count,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class EvaluationRun(Base):
    __tablename__ = "evaluation_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    batch_id: Mapped[int | None] = mapped_column(ForeignKey("batch_runs.id"), nullable=True, index=True)
    scenario_id: Mapped[str] = mapped_column(String(64), default="CUSTOM", index=True)
    customer_prompt: Mapped[str] = mapped_column(Text)
    agent_reply: Mapped[str] = mapped_column(Text)
    pillars: Mapped[dict[str, Any]] = mapped_column(JSON)
    raw_composite_score: Mapped[float] = mapped_column(Float)
    composite_score: Mapped[float] = mapped_column(Float)
    floor_capped: Mapped[bool] = mapped_column(Boolean, default=False)
    verbosity_penalty_applied: Mapped[bool] = mapped_column(Boolean, default=False)
    auto_fail: Mapped[bool] = mapped_column(Boolean, default=False)
    auto_fail_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    deterministic_flags: Mapped[list[str]] = mapped_column(JSON, default=list)
    recommended_action: Mapped[str] = mapped_column(String(32), index=True)
    coaching_summary: Mapped[str] = mapped_column(Text)
    model_used: Mapped[str] = mapped_column(String(64), default="deterministic-offline")
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), index=True
    )

    batch: Mapped[BatchRun | None] = relationship(back_populates="evaluations")

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "batch_id": self.batch_id,
            "scenario_id": self.scenario_id,
            "customer_prompt": self.customer_prompt,
            "agent_reply": self.agent_reply,
            "pillars": self.pillars,
            "raw_composite_score": round(self.raw_composite_score, 1),
            "composite_score": round(self.composite_score, 1),
            "floor_capped": self.floor_capped,
            "verbosity_penalty_applied": self.verbosity_penalty_applied,
            "auto_fail": self.auto_fail,
            "auto_fail_reason": self.auto_fail_reason,
            "deterministic_flags": self.deterministic_flags or [],
            "recommended_action": self.recommended_action,
            "coaching_summary": self.coaching_summary,
            "model_used": self.model_used,
            "latency_ms": self.latency_ms,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


_engine = None
_SessionLocal: sessionmaker[Session] | None = None


def init_db(database_url: str) -> None:
    global _engine, _SessionLocal
    connect_args = {"check_same_thread": False} if database_url.startswith("sqlite") else {}
    _engine = create_engine(database_url, future=True, pool_pre_ping=True, pool_recycle=280, connect_args=connect_args)
    _SessionLocal = sessionmaker(bind=_engine, autoflush=False, expire_on_commit=False)
    Base.metadata.create_all(_engine)


def get_session() -> Session:
    if _SessionLocal is None:
        raise RuntimeError("Database not initialized. Call init_db() first.")
    return _SessionLocal()
