import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def normalize_database_url(raw_url: str) -> str:
    """Normalize Render/Railway postgres:// URLs for SQLAlchemy + psycopg v3."""
    url = raw_url.strip()
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+psycopg://", 1)
    if url.startswith("postgresql://"):
        return url.replace("postgresql://", "postgresql+psycopg://", 1)
    return url


DATABASE_URL: str = normalize_database_url(
    os.getenv(
        "DATABASE_URL",
        "postgresql+psycopg://pgowner:pgowner_pass@localhost:5432/pg_management",
    )
)
UPLOAD_DIR: Path = Path(os.getenv("UPLOAD_DIR", str(BASE_DIR / "uploads")))
if not UPLOAD_DIR.is_absolute():
    UPLOAD_DIR = BASE_DIR / UPLOAD_DIR
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

RAW_ORIGINS: str = os.getenv("ALLOWED_ORIGINS") or os.getenv("CORS_ORIGINS") or "*"
ALLOWED_ORIGINS: list[str] = [
    origin.strip() for origin in RAW_ORIGINS.split(",") if origin.strip()
]

MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB
ALLOWED_UPLOAD_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".pdf"}
