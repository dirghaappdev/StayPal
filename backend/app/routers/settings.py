from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import PgSettings
from app.schemas import PgSettingsOut, PgSettingsUpdate

router = APIRouter(prefix="/api/settings", tags=["Settings"])


def _get_or_create_settings(db: Session) -> PgSettings:
    settings = db.get(PgSettings, 1)
    if settings is None:
        settings = PgSettings(id=1, upi_id="", payee_name="PGNest")
        db.add(settings)
        db.commit()
        db.refresh(settings)
    return settings


@router.get("", response_model=PgSettingsOut)
def get_settings(db: Session = Depends(get_db)) -> PgSettingsOut:
    return PgSettingsOut.model_validate(_get_or_create_settings(db))


@router.put("", response_model=PgSettingsOut)
def update_settings(payload: PgSettingsUpdate, db: Session = Depends(get_db)) -> PgSettingsOut:
    settings = _get_or_create_settings(db)
    settings.upi_id = payload.upi_id.strip()
    settings.payee_name = payload.payee_name.strip() or "PGNest"
    db.commit()
    db.refresh(settings)
    return PgSettingsOut.model_validate(settings)
