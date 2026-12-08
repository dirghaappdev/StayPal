from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text

from app.config import ALLOWED_ORIGINS
from app.database import Base, engine
from app.routers import dashboard, demo, documents, payments, pg_config, rooms, settings, tenants


def _ensure_clean_schema() -> None:
    """Create database tables idempotently at startup and add any new columns."""
    Base.metadata.create_all(bind=engine)
    inspector = inspect(engine)
    room_cols = {col["name"] for col in inspector.get_columns("rooms")}
    bed_cols = {col["name"] for col in inspector.get_columns("beds")}

    with engine.begin() as conn:
        if "flat_type" not in room_cols:
            conn.execute(
                text("ALTER TABLE rooms ADD COLUMN flat_type VARCHAR(40) NOT NULL DEFAULT 'other'")
            )
        if "flat_type_label" not in room_cols:
            conn.execute(text("ALTER TABLE rooms ADD COLUMN flat_type_label VARCHAR(60)"))
        if "monthly_rent" not in bed_cols:
            conn.execute(text("ALTER TABLE beds ADD COLUMN monthly_rent NUMERIC(10, 2)"))


_ensure_clean_schema()

app = FastAPI(
    title="PGNest — PG Management API",
    description="FastAPI backend for PG Owners to manage rooms, beds, tenant registration, KYC documents, and rent payments.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False if "*" in ALLOWED_ORIGINS else True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(dashboard.router)
app.include_router(rooms.router)
app.include_router(pg_config.router)
app.include_router(tenants.router)
app.include_router(documents.router)
app.include_router(payments.router)
app.include_router(demo.router)
app.include_router(settings.router)


@app.get("/api/health", tags=["Health"])
def health_check() -> dict[str, str]:
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
    return {"status": "ok", "service": "pgnest-fastapi", "database": "connected"}
