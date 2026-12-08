from datetime import date, datetime
from decimal import Decimal
from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Room(Base):
    """Represents a PG room with sharing capacity and pricing defaults."""

    __tablename__ = "rooms"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    room_number: Mapped[str] = mapped_column(String(30), unique=True, nullable=False, index=True)
    floor: Mapped[str] = mapped_column(String(30), nullable=False, default="Ground")
    flat_type: Mapped[str] = mapped_column(String(40), nullable=False, default="other")
    flat_type_label: Mapped[str | None] = mapped_column(String(60), nullable=True)
    sharing_type: Mapped[str] = mapped_column(String(20), nullable=False, default="double")
    total_beds: Mapped[int] = mapped_column(Integer, nullable=False, default=2)
    monthly_rent: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    security_deposit: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=0)
    amenities: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    beds: Mapped[list["Bed"]] = relationship(
        "Bed", back_populates="room", cascade="all, delete-orphan", order_by="Bed.id"
    )
    tenants: Mapped[list["Tenant"]] = relationship("Tenant", back_populates="room")


class Bed(Base):
    """Represents an individual bed inside a PG room."""

    __tablename__ = "beds"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    room_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    bed_label: Mapped[str] = mapped_column(String(30), nullable=False)
    monthly_rent: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="available")

    room: Mapped["Room"] = relationship("Room", back_populates="beds")
    tenants: Mapped[list["Tenant"]] = relationship("Tenant", back_populates="bed")


class Tenant(Base):
    """Represents a PG tenant, their room/bed assignment, and onboarding details."""

    __tablename__ = "tenants"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    phone: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    email: Mapped[str | None] = mapped_column(String(120), nullable=True)
    gender: Mapped[str] = mapped_column(String(20), nullable=False, default="male")
    date_of_birth: Mapped[date | None] = mapped_column(Date, nullable=True)
    occupation: Mapped[str | None] = mapped_column(String(80), nullable=True)
    company_or_college: Mapped[str | None] = mapped_column(String(150), nullable=True)
    emergency_contact_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    emergency_contact_phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    permanent_address: Mapped[str | None] = mapped_column(Text, nullable=True)

    room_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("rooms.id", ondelete="SET NULL"), nullable=True, index=True
    )
    bed_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("beds.id", ondelete="SET NULL"), nullable=True, index=True
    )
    room_snapshot: Mapped[str | None] = mapped_column(String(60), nullable=True)

    move_in_date: Mapped[date] = mapped_column(Date, nullable=False)
    move_out_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    monthly_rent: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    security_deposit: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=0)
    deposit_paid: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="active", index=True)
    kyc_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    room: Mapped["Room | None"] = relationship("Room", back_populates="tenants")
    bed: Mapped["Bed | None"] = relationship("Bed", back_populates="tenants")
    documents: Mapped[list["TenantDocument"]] = relationship(
        "TenantDocument", back_populates="tenant", cascade="all, delete-orphan"
    )
    payments: Mapped[list["RentPayment"]] = relationship(
        "RentPayment", back_populates="tenant", cascade="all, delete-orphan"
    )


class TenantDocument(Base):
    """Stores metadata for uploaded KYC / ID proof documents of a tenant."""

    __tablename__ = "tenant_documents"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    tenant_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True
    )
    doc_type: Mapped[str] = mapped_column(String(40), nullable=False)
    doc_number: Mapped[str | None] = mapped_column(String(60), nullable=True)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    stored_name: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str] = mapped_column(String(500), nullable=False)
    content_type: Mapped[str] = mapped_column(String(120), nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)
    uploaded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    tenant: Mapped["Tenant"] = relationship("Tenant", back_populates="documents")


class RentPayment(Base):
    """Tracks monthly rent, security deposit, and miscellaneous dues for a tenant."""

    __tablename__ = "rent_payments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    tenant_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True
    )
    billing_month: Mapped[str] = mapped_column(String(7), nullable=False, index=True)
    payment_type: Mapped[str] = mapped_column(String(30), nullable=False, default="rent")
    amount_due: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    amount_paid: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=0)
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    payment_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    payment_method: Mapped[str | None] = mapped_column(String(30), nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending", index=True)
    reference_number: Mapped[str | None] = mapped_column(String(100), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    tenant: Mapped["Tenant"] = relationship("Tenant", back_populates="payments")


class PgSettings(Base):
    """Stores PG-level configuration such as owner UPI ID for rent collection links."""

    __tablename__ = "pg_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    upi_id: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    payee_name: Mapped[str] = mapped_column(String(120), nullable=False, default="PGNest")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
