from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine
from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass


def new_id() -> str:
    return str(uuid4())


def utcnow() -> datetime:
    return datetime.now(UTC)


def normalize_async_database_url(database_url: str) -> str:
    """Use the psycopg 3 async driver for PostgreSQL URLs (including Neon)."""
    if database_url.startswith("postgresql://"):
        return "postgresql+psycopg://" + database_url.removeprefix("postgresql://")
    if database_url.startswith("postgres://"):
        return "postgresql+psycopg://" + database_url.removeprefix("postgres://")
    return database_url


def create_database_engine(database_url: str) -> AsyncEngine:
    if not database_url.startswith("sqlite"):
        # Neon closes idle connections. Pre-ping and recycling keep the pool
        # healthy, and the bounded pool keeps bursts within connection limits.
        return create_async_engine(
            normalize_async_database_url(database_url),
            pool_size=5,
            max_overflow=10,
            pool_pre_ping=True,
            pool_recycle=300,
        )

    # SQLite allows one writer at a time. A deferred transaction that reads
    # during auth and writes later fails immediately with "database is
    # locked" when another request commits in between. Taking the write lock
    # at BEGIN makes concurrent requests wait their turn instead of failing.
    engine = create_async_engine(
        database_url,
        connect_args={"timeout": 30, "isolation_level": None},
        pool_size=10,
        max_overflow=20,
        pool_timeout=30,
    )

    @event.listens_for(engine.sync_engine, "connect")
    def set_sqlite_pragmas(dbapi_connection: Any, _record: Any) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA busy_timeout=30000")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    @event.listens_for(engine.sync_engine, "begin")
    def begin_immediate(conn: Any) -> None:
        conn.exec_driver_sql("BEGIN IMMEDIATE")

    return engine
