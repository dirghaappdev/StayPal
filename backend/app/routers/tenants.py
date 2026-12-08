from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Bed, RentPayment, Room, Tenant
from app.schemas import (
    TenantCheckoutRequest,
    TenantCreate,
    TenantOut,
    TenantTransferRequest,
    TenantUpdate,
)
from app.serializers import serialize_tenant

router = APIRouter(prefix="/api/tenants", tags=["Tenants"])


@router.get("", response_model=list[TenantOut])
def list_tenants(
    status_filter: str | None = Query(default=None, alias="status"),
    room_id: int | None = Query(default=None),
    kyc_verified: bool | None = Query(default=None),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[TenantOut]:
    query = (
        select(Tenant)
        .options(joinedload(Tenant.room), joinedload(Tenant.bed))
        .order_by(Tenant.created_at.desc())
    )

    if status_filter:
        query = query.where(Tenant.status == status_filter)
    if room_id is not None:
        query = query.where(Tenant.room_id == room_id)
    if kyc_verified is not None:
        query = query.where(Tenant.kyc_verified == kyc_verified)
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.where(
            or_(
                Tenant.full_name.ilike(term),
                Tenant.phone.ilike(term),
                Tenant.email.ilike(term),
                Tenant.company_or_college.ilike(term),
                Tenant.room_snapshot.ilike(term),
            )
        )

    tenants = db.scalars(query).unique().all()
    return [serialize_tenant(t, db) for t in tenants]


@router.post("", response_model=TenantOut, status_code=status.HTTP_201_CREATED)
def register_tenant(payload: TenantCreate, db: Session = Depends(get_db)) -> TenantOut:
    room = db.get(Room, payload.room_id)
    if not room:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selected room not found.")

    bed = db.get(Bed, payload.bed_id)
    if not bed or bed.room_id != room.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected bed does not belong to the selected room.",
        )

    if bed.status != "available":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{bed.bed_label} in Room {room.room_number} is currently {bed.status}.",
        )

    default_bed_rent = (
        float(bed.monthly_rent) if bed.monthly_rent is not None else float(room.monthly_rent)
    )
    monthly_rent = payload.monthly_rent if payload.monthly_rent is not None else default_bed_rent
    security_deposit = (
        payload.security_deposit if payload.security_deposit is not None else float(room.security_deposit)
    )
    room_snapshot = f"Room {room.room_number} • {bed.bed_label}"

    tenant = Tenant(
        full_name=payload.full_name.strip(),
        phone=payload.phone.strip(),
        email=payload.email.strip() if payload.email else None,
        gender=payload.gender,
        date_of_birth=payload.date_of_birth,
        occupation=payload.occupation,
        company_or_college=payload.company_or_college,
        emergency_contact_name=payload.emergency_contact_name,
        emergency_contact_phone=payload.emergency_contact_phone,
        permanent_address=payload.permanent_address,
        room_id=room.id,
        bed_id=bed.id,
        room_snapshot=room_snapshot,
        move_in_date=payload.move_in_date,
        monthly_rent=monthly_rent,
        security_deposit=security_deposit,
        deposit_paid=payload.deposit_paid,
        status="active",
        kyc_verified=False,
        notes=payload.notes,
    )
    bed.status = "occupied"
    db.add(tenant)
    db.flush()

    billing_month = payload.move_in_date.strftime("%Y-%m")
    if security_deposit > 0:
        db.add(
            RentPayment(
                tenant_id=tenant.id,
                billing_month=billing_month,
                payment_type="deposit",
                amount_due=security_deposit,
                amount_paid=security_deposit if payload.deposit_paid else 0,
                due_date=payload.move_in_date,
                payment_date=payload.move_in_date if payload.deposit_paid else None,
                payment_method=payload.payment_method if payload.deposit_paid else None,
                status="paid" if payload.deposit_paid else "pending",
                notes="Security deposit upon registration",
            )
        )

    db.add(
        RentPayment(
            tenant_id=tenant.id,
            billing_month=billing_month,
            payment_type="rent",
            amount_due=monthly_rent,
            amount_paid=monthly_rent if payload.collect_initial_rent else 0,
            due_date=payload.move_in_date,
            payment_date=payload.move_in_date if payload.collect_initial_rent else None,
            payment_method=payload.payment_method if payload.collect_initial_rent else None,
            status="paid" if payload.collect_initial_rent else "pending",
            notes=f"Initial rent for {billing_month}",
        )
    )

    db.commit()
    db.refresh(tenant)
    return serialize_tenant(tenant, db)


@router.get("/{tenant_id}", response_model=TenantOut)
def get_tenant(tenant_id: int, db: Session = Depends(get_db)) -> TenantOut:
    tenant = db.scalar(
        select(Tenant)
        .options(joinedload(Tenant.room), joinedload(Tenant.bed))
        .where(Tenant.id == tenant_id)
    )
    if not tenant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found.")
    return serialize_tenant(tenant, db)


@router.patch("/{tenant_id}", response_model=TenantOut)
def update_tenant(tenant_id: int, payload: TenantUpdate, db: Session = Depends(get_db)) -> TenantOut:
    tenant = db.scalar(
        select(Tenant)
        .options(joinedload(Tenant.room), joinedload(Tenant.bed))
        .where(Tenant.id == tenant_id)
    )
    if not tenant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found.")

    update_data = payload.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(tenant, key, value)

    db.commit()
    db.refresh(tenant)
    return serialize_tenant(tenant, db)


@router.post("/{tenant_id}/transfer", response_model=TenantOut)
def transfer_tenant_bed(
    tenant_id: int, payload: TenantTransferRequest, db: Session = Depends(get_db)
) -> TenantOut:
    tenant = db.scalar(
        select(Tenant)
        .options(joinedload(Tenant.room), joinedload(Tenant.bed))
        .where(Tenant.id == tenant_id)
    )
    if not tenant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found.")
    if tenant.status == "checked_out":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot transfer a checked-out tenant.",
        )

    new_room = db.get(Room, payload.new_room_id)
    if not new_room:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target room not found.")

    new_bed = db.get(Bed, payload.new_bed_id)
    if not new_bed or new_bed.room_id != new_room.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Target bed does not belong to target room.",
        )
    if new_bed.status != "available":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{new_bed.bed_label} in Room {new_room.room_number} is currently {new_bed.status}.",
        )

    if tenant.bed_id is not None:
        old_bed = db.get(Bed, tenant.bed_id)
        if old_bed:
            old_bed.status = "available"

    new_bed.status = "occupied"
    tenant.room_id = new_room.id
    tenant.bed_id = new_bed.id
    tenant.room_snapshot = f"Room {new_room.room_number} • {new_bed.bed_label}"
    if payload.update_rent_to_room_default:
        tenant.monthly_rent = (
            new_bed.monthly_rent if new_bed.monthly_rent is not None else new_room.monthly_rent
        )

    db.commit()
    db.refresh(tenant)
    return serialize_tenant(tenant, db)


@router.post("/{tenant_id}/checkout", response_model=TenantOut)
def checkout_tenant(
    tenant_id: int, payload: TenantCheckoutRequest, db: Session = Depends(get_db)
) -> TenantOut:
    tenant = db.scalar(
        select(Tenant)
        .options(joinedload(Tenant.room), joinedload(Tenant.bed))
        .where(Tenant.id == tenant_id)
    )
    if not tenant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found.")
    if tenant.status == "checked_out":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tenant is already checked out.",
        )

    if tenant.bed_id is not None:
        bed = db.get(Bed, tenant.bed_id)
        if bed:
            bed.status = "available"

    tenant.status = "checked_out"
    tenant.move_out_date = payload.move_out_date or date.today()
    tenant.room_id = None
    tenant.bed_id = None
    if payload.notes:
        tenant.notes = f"{tenant.notes}\nCheckout: {payload.notes}".strip() if tenant.notes else payload.notes

    db.commit()
    db.refresh(tenant)
    return serialize_tenant(tenant, db)
