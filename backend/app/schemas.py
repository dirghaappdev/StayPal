from datetime import date, datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator


FlatType = Literal["studio", "1bhk", "2bhk", "other"]
SharingType = Literal["single", "double", "triple", "quad", "five", "custom"]
BedStatus = Literal["available", "occupied", "maintenance"]
TenantStatus = Literal["active", "notice_period", "checked_out"]
GenderType = Literal["male", "female", "other"]
DocType = Literal["aadhaar", "pan", "passport", "voter_id", "driving_license", "photo", "other"]
PaymentType = Literal["rent", "deposit", "maintenance", "other"]
PaymentMethod = Literal["upi", "cash", "bank_transfer", "card", "other"]
PaymentStatus = Literal["pending", "partial", "paid", "overdue"]


class BedTenantSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    phone: str
    status: str


class BedOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    room_id: int
    bed_label: str
    monthly_rent: float
    status: BedStatus
    occupant: BedTenantSummary | None = None


class BedUpdate(BaseModel):
    bed_label: str | None = Field(default=None, min_length=1, max_length=30)
    monthly_rent: float | None = Field(default=None, gt=0)
    status: Literal["available", "maintenance"] | None = None


class BedCreateItem(BaseModel):
    bed_label: str = Field(..., min_length=1, max_length=30)
    monthly_rent: float = Field(..., gt=0)


class RoomCreate(BaseModel):
    room_number: str = Field(..., min_length=1, max_length=30)
    floor: str = Field(default="Ground", min_length=1, max_length=30)
    flat_type: FlatType = "other"
    flat_type_label: str | None = Field(default=None, max_length=60)
    sharing_type: SharingType = "double"
    total_beds: int | None = Field(default=None, ge=1, le=20)
    monthly_rent: float = Field(..., gt=0)
    security_deposit: float = Field(default=0, ge=0)
    amenities: list[str] = Field(default_factory=list)
    notes: str | None = None
    beds: list[BedCreateItem] | None = None


class RoomUpdate(BaseModel):
    room_number: str | None = Field(default=None, min_length=1, max_length=30)
    floor: str | None = Field(default=None, min_length=1, max_length=30)
    flat_type: FlatType | None = None
    flat_type_label: str | None = Field(default=None, max_length=60)
    sharing_type: SharingType | None = None
    monthly_rent: float | None = Field(default=None, gt=0)
    security_deposit: float | None = Field(default=None, ge=0)
    amenities: list[str] | None = None
    notes: str | None = None


class RoomOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    room_number: str
    floor: str
    flat_type: str = "other"
    flat_type_label: str | None = None
    sharing_type: str
    total_beds: int
    monthly_rent: float
    security_deposit: float
    amenities: list[str]
    notes: str | None
    created_at: datetime
    occupied_beds: int = 0
    available_beds: int = 0
    beds: list[BedOut] = Field(default_factory=list)


class PgConfigBedIn(BaseModel):
    id: int | None = None
    bed_label: str = Field(..., min_length=1, max_length=30)
    monthly_rent: float = Field(..., gt=0)


class PgConfigFlatIn(BaseModel):
    id: int | None = None
    room_number: str = Field(..., min_length=1, max_length=30)
    floor: str = Field(..., min_length=1, max_length=30)
    flat_type: FlatType = "other"
    flat_type_label: str | None = Field(default=None, max_length=60)
    security_deposit: float = Field(default=0, ge=0)
    amenities: list[str] = Field(default_factory=list)
    notes: str | None = None
    beds: list[PgConfigBedIn] = Field(..., min_length=1, max_length=20)


class PgConfigApplyRequest(BaseModel):
    flats: list[PgConfigFlatIn] = Field(default_factory=list)
    deleted_flat_ids: list[int] = Field(default_factory=list)


class PgConfigSummary(BaseModel):
    total_floors: int
    total_flats: int
    total_beds: int
    flats: list[RoomOut]


class TenantDocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    tenant_id: int
    doc_type: str
    doc_number: str | None
    file_name: str
    content_type: str
    file_size: int
    uploaded_at: datetime


class TenantCreate(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., min_length=7, max_length=20)
    email: str | None = Field(default=None, max_length=120)
    gender: GenderType = "male"
    date_of_birth: date | None = None
    occupation: str | None = Field(default=None, max_length=80)
    company_or_college: str | None = Field(default=None, max_length=150)
    emergency_contact_name: str | None = Field(default=None, max_length=120)
    emergency_contact_phone: str | None = Field(default=None, max_length=20)
    permanent_address: str | None = None

    room_id: int
    bed_id: int
    move_in_date: date
    monthly_rent: float | None = Field(default=None, gt=0)
    security_deposit: float | None = Field(default=None, ge=0)
    deposit_paid: bool = False
    collect_initial_rent: bool = False
    payment_method: PaymentMethod | None = "upi"
    notes: str | None = None

    @field_validator("email", mode="before")
    @classmethod
    def empty_email_to_none(cls, value: str | None) -> str | None:
        if isinstance(value, str) and not value.strip():
            return None
        return value


class TenantUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    phone: str | None = Field(default=None, min_length=7, max_length=20)
    email: str | None = Field(default=None, max_length=120)
    gender: GenderType | None = None
    date_of_birth: date | None = None
    occupation: str | None = Field(default=None, max_length=80)
    company_or_college: str | None = Field(default=None, max_length=150)
    emergency_contact_name: str | None = Field(default=None, max_length=120)
    emergency_contact_phone: str | None = Field(default=None, max_length=20)
    permanent_address: str | None = None
    monthly_rent: float | None = Field(default=None, gt=0)
    security_deposit: float | None = Field(default=None, ge=0)
    deposit_paid: bool | None = None
    status: Literal["active", "notice_period"] | None = None
    kyc_verified: bool | None = None
    notes: str | None = None


class TenantTransferRequest(BaseModel):
    new_room_id: int
    new_bed_id: int
    update_rent_to_room_default: bool = False


class TenantCheckoutRequest(BaseModel):
    move_out_date: date | None = None
    notes: str | None = None


class TenantOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    phone: str
    email: str | None
    gender: str
    date_of_birth: date | None
    occupation: str | None
    company_or_college: str | None
    emergency_contact_name: str | None
    emergency_contact_phone: str | None
    permanent_address: str | None
    room_id: int | None
    bed_id: int | None
    room_snapshot: str | None
    room_number: str | None = None
    bed_label: str | None = None
    move_in_date: date
    move_out_date: date | None
    monthly_rent: float
    security_deposit: float
    deposit_paid: bool
    status: str
    kyc_verified: bool
    notes: str | None
    created_at: datetime
    updated_at: datetime
    documents_count: int = 0
    pending_dues: float = 0.0


class PaymentCreate(BaseModel):
    tenant_id: int
    billing_month: str = Field(..., pattern=r"^\d{4}-\d{2}$")
    payment_type: PaymentType = "rent"
    amount_due: float = Field(..., gt=0)
    amount_paid: float = Field(default=0, ge=0)
    due_date: date | None = None
    payment_date: date | None = None
    payment_method: PaymentMethod | None = None
    reference_number: str | None = Field(default=None, max_length=100)
    notes: str | None = None


class PaymentUpdate(BaseModel):
    amount_paid: float | None = Field(default=None, ge=0)
    payment_date: date | None = None
    payment_method: PaymentMethod | None = None
    status: PaymentStatus | None = None
    reference_number: str | None = Field(default=None, max_length=100)
    notes: str | None = None


class GenerateMonthlyRentRequest(BaseModel):
    billing_month: str = Field(..., pattern=r"^\d{4}-\d{2}$")
    due_day: int = Field(default=5, ge=1, le=28)


class PaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    tenant_id: int
    tenant_name: str = ""
    tenant_phone: str = ""
    room_label: str | None = None
    floor: str | None = None
    room_number: str | None = None
    billing_month: str
    payment_type: str
    amount_due: float
    amount_paid: float
    due_date: date | None
    payment_date: date | None
    payment_method: str | None
    status: str
    reference_number: str | None
    notes: str | None
    created_at: datetime
    updated_at: datetime


class DashboardSummary(BaseModel):
    total_rooms: int
    total_beds: int
    occupied_beds: int
    available_beds: int
    maintenance_beds: int
    occupancy_rate: float
    active_tenants: int
    notice_period_tenants: int
    kyc_pending_tenants: int
    current_month: str
    collected_this_month: float
    pending_dues_total: float
    pending_dues_count: int
    recent_tenants: list[TenantOut]
    pending_payments: list[PaymentOut]


class PgSettingsOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    upi_id: str
    payee_name: str


class PgSettingsUpdate(BaseModel):
    upi_id: str = Field(default="", max_length=120)
    payee_name: str = Field(default="PGNest", min_length=1, max_length=120)
