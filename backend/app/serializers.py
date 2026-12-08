from datetime import date
from decimal import Decimal
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Bed, RentPayment, Room, Tenant, TenantDocument
from app.schemas import BedOut, BedTenantSummary, PaymentOut, RoomOut, TenantOut


def compute_payment_status(
    amount_due: Decimal | float,
    amount_paid: Decimal | float,
    due_date: date | None = None,
) -> str:
    """Determine normalized payment status from amounts and due date."""
    due = Decimal(str(amount_due))
    paid = Decimal(str(amount_paid))
    if paid >= due:
        return "paid"
    if paid > 0:
        return "partial"
    if due_date is not None and due_date < date.today():
        return "overdue"
    return "pending"


def serialize_room(room: Room, db: Session) -> RoomOut:
    """Serialize a Room with nested beds and active occupant summaries."""
    active_tenants = db.scalars(
        select(Tenant).where(
            Tenant.room_id == room.id,
            Tenant.status.in_(["active", "notice_period"]),
        )
    ).all()
    occupant_by_bed = {t.bed_id: t for t in active_tenants if t.bed_id is not None}

    beds_out: list[BedOut] = []
    occupied_count = 0
    available_count = 0

    for bed in sorted(room.beds, key=lambda b: b.id):
        occupant = occupant_by_bed.get(bed.id)
        if bed.status == "occupied":
            occupied_count += 1
        elif bed.status == "available":
            available_count += 1

        beds_out.append(
            BedOut(
                id=bed.id,
                room_id=bed.room_id,
                bed_label=bed.bed_label,
                monthly_rent=float(bed.monthly_rent)
                if bed.monthly_rent is not None
                else float(room.monthly_rent),
                status=bed.status,  # type: ignore[arg-type]
                occupant=BedTenantSummary.model_validate(occupant) if occupant else None,
            )
        )

    return RoomOut(
        id=room.id,
        room_number=room.room_number,
        floor=room.floor,
        flat_type=room.flat_type or "other",
        flat_type_label=room.flat_type_label,
        sharing_type=room.sharing_type,
        total_beds=room.total_beds,
        monthly_rent=float(room.monthly_rent),
        security_deposit=float(room.security_deposit),
        amenities=list(room.amenities or []),
        notes=room.notes,
        created_at=room.created_at,
        occupied_beds=occupied_count,
        available_beds=available_count,
        beds=beds_out,
    )


def serialize_tenant(tenant: Tenant, db: Session) -> TenantOut:
    """Serialize a Tenant with room/bed info, document count, and pending dues."""
    doc_count = len(
        db.scalars(select(TenantDocument.id).where(TenantDocument.tenant_id == tenant.id)).all()
    )
    payments = db.scalars(
        select(RentPayment).where(RentPayment.tenant_id == tenant.id)
    ).all()
    pending_dues = sum(
        max(Decimal("0"), p.amount_due - p.amount_paid)
        for p in payments
        if p.status != "paid"
    )

    return TenantOut(
        id=tenant.id,
        full_name=tenant.full_name,
        phone=tenant.phone,
        email=tenant.email,
        gender=tenant.gender,
        date_of_birth=tenant.date_of_birth,
        occupation=tenant.occupation,
        company_or_college=tenant.company_or_college,
        emergency_contact_name=tenant.emergency_contact_name,
        emergency_contact_phone=tenant.emergency_contact_phone,
        permanent_address=tenant.permanent_address,
        room_id=tenant.room_id,
        bed_id=tenant.bed_id,
        room_snapshot=tenant.room_snapshot,
        room_number=tenant.room.room_number if tenant.room else None,
        bed_label=tenant.bed.bed_label if tenant.bed else None,
        move_in_date=tenant.move_in_date,
        move_out_date=tenant.move_out_date,
        monthly_rent=float(tenant.monthly_rent),
        security_deposit=float(tenant.security_deposit),
        deposit_paid=tenant.deposit_paid,
        status=tenant.status,
        kyc_verified=tenant.kyc_verified,
        notes=tenant.notes,
        created_at=tenant.created_at,
        updated_at=tenant.updated_at,
        documents_count=doc_count,
        pending_dues=float(pending_dues),
    )


def serialize_payment(payment: RentPayment) -> PaymentOut:
    """Serialize a RentPayment including tenant name, phone, floor, and room label."""
    tenant = payment.tenant
    room_label = tenant.room_snapshot if tenant else None
    floor = tenant.room.floor if tenant and tenant.room else None
    room_number = tenant.room.room_number if tenant and tenant.room else None
    if tenant and tenant.room and tenant.bed:
        room_label = f"Room {tenant.room.room_number} • {tenant.bed.bed_label}"

    return PaymentOut(
        id=payment.id,
        tenant_id=payment.tenant_id,
        tenant_name=tenant.full_name if tenant else "",
        tenant_phone=tenant.phone if tenant else "",
        room_label=room_label,
        floor=floor,
        room_number=room_number,
        billing_month=payment.billing_month,
        payment_type=payment.payment_type,
        amount_due=float(payment.amount_due),
        amount_paid=float(payment.amount_paid),
        due_date=payment.due_date,
        payment_date=payment.payment_date,
        payment_method=payment.payment_method,
        status=payment.status,
        reference_number=payment.reference_number,
        notes=payment.notes,
        created_at=payment.created_at,
        updated_at=payment.updated_at,
    )
