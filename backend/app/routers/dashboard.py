from datetime import date
from decimal import Decimal
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Bed, RentPayment, Room, Tenant
from app.schemas import DashboardSummary
from app.serializers import serialize_payment, serialize_tenant

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


@router.get("/summary", response_model=DashboardSummary)
def get_dashboard_summary(db: Session = Depends(get_db)) -> DashboardSummary:
    rooms = db.scalars(select(Room)).all()
    beds = db.scalars(select(Bed)).all()
    tenants = db.scalars(
        select(Tenant)
        .options(joinedload(Tenant.room), joinedload(Tenant.bed))
        .order_by(Tenant.created_at.desc())
    ).unique().all()
    payments = db.scalars(
        select(RentPayment)
        .options(
            joinedload(RentPayment.tenant).joinedload(Tenant.room),
            joinedload(RentPayment.tenant).joinedload(Tenant.bed),
        )
        .order_by(RentPayment.created_at.desc())
    ).unique().all()

    total_beds = len(beds)
    occupied_beds = sum(1 for b in beds if b.status == "occupied")
    available_beds = sum(1 for b in beds if b.status == "available")
    maintenance_beds = sum(1 for b in beds if b.status == "maintenance")
    occupancy_rate = round((occupied_beds / total_beds) * 100, 1) if total_beds > 0 else 0.0

    active_tenants = sum(1 for t in tenants if t.status == "active")
    notice_period_tenants = sum(1 for t in tenants if t.status == "notice_period")
    kyc_pending_tenants = sum(
        1 for t in tenants if t.status in ("active", "notice_period") and not t.kyc_verified
    )

    current_month = date.today().strftime("%Y-%m")
    collected_this_month = sum(
        p.amount_paid for p in payments if p.billing_month == current_month
    )
    unpaid = [p for p in payments if p.status != "paid"]
    pending_dues_total = sum(max(Decimal("0"), p.amount_due - p.amount_paid) for p in unpaid)

    return DashboardSummary(
        total_rooms=len(rooms),
        total_beds=total_beds,
        occupied_beds=occupied_beds,
        available_beds=available_beds,
        maintenance_beds=maintenance_beds,
        occupancy_rate=occupancy_rate,
        active_tenants=active_tenants,
        notice_period_tenants=notice_period_tenants,
        kyc_pending_tenants=kyc_pending_tenants,
        current_month=current_month,
        collected_this_month=float(collected_this_month),
        pending_dues_total=float(pending_dues_total),
        pending_dues_count=len(unpaid),
        recent_tenants=[serialize_tenant(t, db) for t in tenants[:5]],
        pending_payments=[serialize_payment(p) for p in unpaid[:6]],
    )
