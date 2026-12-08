from datetime import date
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import RentPayment, Tenant
from app.schemas import GenerateMonthlyRentRequest, PaymentCreate, PaymentOut, PaymentUpdate
from app.serializers import compute_payment_status, serialize_payment

router = APIRouter(prefix="/api/payments", tags=["Rent & Payments"])


@router.get("", response_model=list[PaymentOut])
def list_payments(
    billing_month: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    payment_type: str | None = Query(default=None),
    tenant_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[PaymentOut]:
    query = (
        select(RentPayment)
        .options(
            joinedload(RentPayment.tenant).joinedload(Tenant.room),
            joinedload(RentPayment.tenant).joinedload(Tenant.bed),
        )
        .order_by(RentPayment.billing_month.desc(), RentPayment.created_at.desc())
    )

    if billing_month:
        query = query.where(RentPayment.billing_month == billing_month)
    if status_filter:
        query = query.where(RentPayment.status == status_filter)
    if payment_type:
        query = query.where(RentPayment.payment_type == payment_type)
    if tenant_id is not None:
        query = query.where(RentPayment.tenant_id == tenant_id)

    payments = db.scalars(query).unique().all()
    return [serialize_payment(p) for p in payments]


@router.get("/{payment_id}", response_model=PaymentOut)
def get_payment(payment_id: int, db: Session = Depends(get_db)) -> PaymentOut:
    payment = db.scalar(
        select(RentPayment)
        .options(
            joinedload(RentPayment.tenant).joinedload(Tenant.room),
            joinedload(RentPayment.tenant).joinedload(Tenant.bed),
        )
        .where(RentPayment.id == payment_id)
    )
    if not payment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Payment record not found.")
    return serialize_payment(payment)


@router.post("", response_model=PaymentOut, status_code=status.HTTP_201_CREATED)
def create_payment(payload: PaymentCreate, db: Session = Depends(get_db)) -> PaymentOut:
    tenant = db.scalar(
        select(Tenant)
        .options(joinedload(Tenant.room), joinedload(Tenant.bed))
        .where(Tenant.id == payload.tenant_id)
    )
    if not tenant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found.")

    computed_status = compute_payment_status(payload.amount_due, payload.amount_paid, payload.due_date)
    payment_date = payload.payment_date
    if payload.amount_paid > 0 and payment_date is None:
        payment_date = date.today()

    payment = RentPayment(
        tenant_id=tenant.id,
        billing_month=payload.billing_month,
        payment_type=payload.payment_type,
        amount_due=payload.amount_due,
        amount_paid=payload.amount_paid,
        due_date=payload.due_date,
        payment_date=payment_date,
        payment_method=payload.payment_method,
        status=computed_status,
        reference_number=payload.reference_number,
        notes=payload.notes,
    )
    db.add(payment)
    if payload.payment_type == "deposit" and computed_status == "paid":
        tenant.deposit_paid = True

    db.commit()
    db.refresh(payment)
    return serialize_payment(payment)


@router.post("/generate-monthly")
def generate_monthly_rent(
    payload: GenerateMonthlyRentRequest, db: Session = Depends(get_db)
) -> dict[str, int | str]:
    year_str, month_str = payload.billing_month.split("-")
    due_date = date(int(year_str), int(month_str), payload.due_day)

    active_tenants = db.scalars(
        select(Tenant).where(Tenant.status.in_(["active", "notice_period"]))
    ).all()

    created_count = 0
    skipped_count = 0

    for tenant in active_tenants:
        existing = db.scalar(
            select(RentPayment).where(
                RentPayment.tenant_id == tenant.id,
                RentPayment.billing_month == payload.billing_month,
                RentPayment.payment_type == "rent",
            )
        )
        if existing:
            skipped_count += 1
            continue

        db.add(
            RentPayment(
                tenant_id=tenant.id,
                billing_month=payload.billing_month,
                payment_type="rent",
                amount_due=tenant.monthly_rent,
                amount_paid=0,
                due_date=due_date,
                status=compute_payment_status(tenant.monthly_rent, Decimal("0"), due_date),
                notes=f"Monthly rent for {payload.billing_month}",
            )
        )
        created_count += 1

    db.commit()
    return {
        "billing_month": payload.billing_month,
        "created_count": created_count,
        "skipped_count": skipped_count,
    }


@router.patch("/{payment_id}", response_model=PaymentOut)
def update_payment(
    payment_id: int, payload: PaymentUpdate, db: Session = Depends(get_db)
) -> PaymentOut:
    payment = db.scalar(
        select(RentPayment)
        .options(
            joinedload(RentPayment.tenant).joinedload(Tenant.room),
            joinedload(RentPayment.tenant).joinedload(Tenant.bed),
        )
        .where(RentPayment.id == payment_id)
    )
    if not payment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Payment record not found.")

    if payload.amount_paid is not None:
        payment.amount_paid = Decimal(str(payload.amount_paid))
    if payload.payment_method is not None:
        payment.payment_method = payload.payment_method
    if payload.reference_number is not None:
        payment.reference_number = payload.reference_number
    if payload.notes is not None:
        payment.notes = payload.notes

    if payload.payment_date is not None:
        payment.payment_date = payload.payment_date
    elif payment.amount_paid > 0 and payment.payment_date is None:
        payment.payment_date = date.today()

    if payload.status is not None:
        payment.status = payload.status
        if payload.status == "paid" and payment.amount_paid < payment.amount_due:
            payment.amount_paid = payment.amount_due
            if payment.payment_date is None:
                payment.payment_date = date.today()
    else:
        payment.status = compute_payment_status(
            payment.amount_due, payment.amount_paid, payment.due_date
        )

    if payment.payment_type == "deposit" and payment.status == "paid" and payment.tenant:
        payment.tenant.deposit_paid = True

    db.commit()
    db.refresh(payment)
    return serialize_payment(payment)
