from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Bed, Room, Tenant
from app.routers.rooms import sharing_type_for_count
from app.schemas import PgConfigApplyRequest, PgConfigSummary
from app.serializers import serialize_room

router = APIRouter(prefix="/api/pg-config", tags=["PG Configuration"])


def _build_pg_config_summary(db: Session) -> PgConfigSummary:
    rooms = (
        db.scalars(
            select(Room).options(joinedload(Room.beds)).order_by(Room.floor, Room.room_number)
        )
        .unique()
        .all()
    )
    serialized = [serialize_room(room, db) for room in rooms]
    floors = {r.floor for r in serialized}
    return PgConfigSummary(
        total_floors=len(floors),
        total_flats=len(serialized),
        total_beds=sum(r.total_beds for r in serialized),
        flats=serialized,
    )


@router.get("", response_model=PgConfigSummary)
def get_pg_config(db: Session = Depends(get_db)) -> PgConfigSummary:
    """Return current floor, flat, category, and per-bed pricing configuration."""
    return _build_pg_config_summary(db)


@router.put("", response_model=PgConfigSummary)
def apply_pg_config(
    payload: PgConfigApplyRequest, db: Session = Depends(get_db)
) -> PgConfigSummary:
    """Create, update, and remove flats/beds in bulk while protecting occupied beds."""
    seen_numbers: set[str] = set()
    for flat in payload.flats:
        num = flat.room_number.strip()
        if not num:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Every flat must have a non-empty flat/room number.",
            )
        if num in seen_numbers:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Duplicate flat number '{num}' in configuration.",
            )
        seen_numbers.add(num)

    incoming_ids = {f.id for f in payload.flats if f.id is not None}
    delete_ids = [fid for fid in set(payload.deleted_flat_ids) if fid not in incoming_ids]

    for flat_id in delete_ids:
        room = db.scalar(select(Room).options(joinedload(Room.beds)).where(Room.id == flat_id))
        if not room:
            continue
        active_tenant = db.scalar(
            select(Tenant).where(
                Tenant.room_id == room.id,
                Tenant.status.in_(["active", "notice_period"]),
            )
        )
        if active_tenant:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot remove Flat {room.room_number} while active tenants reside in it.",
            )
        db.delete(room)

    db.flush()

    existing_rooms = (
        db.scalars(select(Room).options(joinedload(Room.beds))).unique().all()
    )
    rooms_by_id = {r.id: r for r in existing_rooms}
    rooms_by_number = {r.room_number: r for r in existing_rooms}

    for flat in payload.flats:
        num = flat.room_number.strip()
        floor = flat.floor.strip()
        flat_label = (
            flat.flat_type_label.strip()
            if flat.flat_type == "other" and flat.flat_type_label and flat.flat_type_label.strip()
            else None
        )
        amenities = [a.strip() for a in flat.amenities if a.strip()]
        bed_rents = [b.monthly_rent for b in flat.beds]
        default_flat_rent = min(bed_rents)
        total_beds = len(flat.beds)
        sharing = sharing_type_for_count(total_beds)

        conflict = rooms_by_number.get(num)
        if conflict and conflict.id != flat.id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Flat number '{num}' already exists.",
            )

        if flat.id is not None:
            room = rooms_by_id.get(flat.id)
            if not room:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Flat with id {flat.id} not found.",
                )

            if room.room_number in rooms_by_number and rooms_by_number[room.room_number].id == room.id:
                del rooms_by_number[room.room_number]

            room.room_number = num
            room.floor = floor
            room.flat_type = flat.flat_type
            room.flat_type_label = flat_label
            room.sharing_type = sharing
            room.total_beds = total_beds
            room.monthly_rent = default_flat_rent
            room.security_deposit = flat.security_deposit
            room.amenities = amenities
            room.notes = flat.notes
            rooms_by_number[num] = room

            existing_beds = {b.id: b for b in room.beds}
            kept_bed_ids = {b.id for b in flat.beds if b.id is not None and b.id in existing_beds}

            for bed_id, bed in existing_beds.items():
                if bed_id not in kept_bed_ids:
                    active_bed_tenant = db.scalar(
                        select(Tenant).where(
                            Tenant.bed_id == bed.id,
                            Tenant.status.in_(["active", "notice_period"]),
                        )
                    )
                    if bed.status == "occupied" or active_bed_tenant is not None:
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"Cannot remove occupied bed '{bed.bed_label}' in Flat {num}.",
                        )
                    db.delete(bed)

            for bed_in in flat.beds:
                if bed_in.id is not None and bed_in.id in existing_beds:
                    bed = existing_beds[bed_in.id]
                    bed.bed_label = bed_in.bed_label.strip()
                    bed.monthly_rent = bed_in.monthly_rent
                else:
                    db.add(
                        Bed(
                            room_id=room.id,
                            bed_label=bed_in.bed_label.strip(),
                            monthly_rent=bed_in.monthly_rent,
                            status="available",
                        )
                    )
        else:
            room = Room(
                room_number=num,
                floor=floor,
                flat_type=flat.flat_type,
                flat_type_label=flat_label,
                sharing_type=sharing,
                total_beds=total_beds,
                monthly_rent=default_flat_rent,
                security_deposit=flat.security_deposit,
                amenities=amenities,
                notes=flat.notes,
            )
            db.add(room)
            db.flush()
            rooms_by_number[num] = room

            for bed_in in flat.beds:
                db.add(
                    Bed(
                        room_id=room.id,
                        bed_label=bed_in.bed_label.strip(),
                        monthly_rent=bed_in.monthly_rent,
                        status="available",
                    )
                )

    db.commit()
    return _build_pg_config_summary(db)
