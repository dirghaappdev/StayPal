from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Bed, Room, Tenant
from app.schemas import BedOut, BedUpdate, RoomCreate, RoomOut, RoomUpdate
from app.serializers import serialize_room

router = APIRouter(prefix="/api/rooms", tags=["Rooms & Beds"])

SHARING_BED_DEFAULTS = {
    "single": 1,
    "double": 2,
    "triple": 3,
    "quad": 4,
    "five": 5,
    "custom": 6,
}

COUNT_TO_SHARING = {
    1: "single",
    2: "double",
    3: "triple",
    4: "quad",
    5: "five",
}


def sharing_type_for_count(count: int) -> str:
    """Map a bed count to a normalized sharing type."""
    return COUNT_TO_SHARING.get(count, "custom")

DEFAULT_BED_LABELS = [
    "Hall Bed 1",
    "Hall Bed 2",
    "Bedroom Bed 1",
    "Bedroom Bed 2",
    "Midway Bed",
]


def bed_label_for_index(idx: int) -> str:
    """Return location-based bed label (2 Hall, 2 Bedroom, 1 Midway)."""
    if idx < len(DEFAULT_BED_LABELS):
        return DEFAULT_BED_LABELS[idx]
    return f"Extra Bed {idx + 1}"


@router.get("", response_model=list[RoomOut])
def list_rooms(db: Session = Depends(get_db)) -> list[RoomOut]:
    rooms = db.scalars(
        select(Room).options(joinedload(Room.beds)).order_by(Room.floor, Room.room_number)
    ).unique().all()
    return [serialize_room(room, db) for room in rooms]


@router.post("", response_model=RoomOut, status_code=status.HTTP_201_CREATED)
def create_room(payload: RoomCreate, db: Session = Depends(get_db)) -> RoomOut:
    existing = db.scalar(select(Room).where(Room.room_number == payload.room_number.strip()))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Room {payload.room_number} already exists.",
        )

    total_beds = (
        len(payload.beds)
        if payload.beds
        else (payload.total_beds or SHARING_BED_DEFAULTS[payload.sharing_type])
    )
    room = Room(
        room_number=payload.room_number.strip(),
        floor=payload.floor.strip(),
        flat_type=payload.flat_type,
        flat_type_label=(
            payload.flat_type_label.strip()
            if payload.flat_type == "other" and payload.flat_type_label
            else None
        ),
        sharing_type=payload.sharing_type,
        total_beds=total_beds,
        monthly_rent=payload.monthly_rent,
        security_deposit=payload.security_deposit,
        amenities=[a.strip() for a in payload.amenities if a.strip()],
        notes=payload.notes,
    )
    db.add(room)
    db.flush()

    if payload.beds:
        for item in payload.beds:
            db.add(
                Bed(
                    room_id=room.id,
                    bed_label=item.bed_label.strip(),
                    monthly_rent=item.monthly_rent,
                    status="available",
                )
            )
    else:
        for idx in range(total_beds):
            db.add(
                Bed(
                    room_id=room.id,
                    bed_label=bed_label_for_index(idx),
                    monthly_rent=payload.monthly_rent,
                    status="available",
                )
            )

    db.commit()
    db.refresh(room)
    return serialize_room(room, db)


@router.get("/{room_id}", response_model=RoomOut)
def get_room(room_id: int, db: Session = Depends(get_db)) -> RoomOut:
    room = db.scalar(select(Room).options(joinedload(Room.beds)).where(Room.id == room_id))
    if not room:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found.")
    return serialize_room(room, db)


@router.patch("/{room_id}", response_model=RoomOut)
def update_room(room_id: int, payload: RoomUpdate, db: Session = Depends(get_db)) -> RoomOut:
    room = db.scalar(select(Room).options(joinedload(Room.beds)).where(Room.id == room_id))
    if not room:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found.")

    update_data = payload.model_dump(exclude_unset=True)
    if "room_number" in update_data and update_data["room_number"]:
        new_num = update_data["room_number"].strip()
        dup = db.scalar(select(Room).where(Room.room_number == new_num, Room.id != room_id))
        if dup:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Room {new_num} already exists.",
            )
        update_data["room_number"] = new_num

    if "amenities" in update_data and update_data["amenities"] is not None:
        update_data["amenities"] = [a.strip() for a in update_data["amenities"] if a.strip()]

    for key, value in update_data.items():
        setattr(room, key, value)

    db.commit()
    db.refresh(room)
    return serialize_room(room, db)


@router.delete("/{room_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_room(room_id: int, db: Session = Depends(get_db)) -> None:
    room = db.scalar(select(Room).options(joinedload(Room.beds)).where(Room.id == room_id))
    if not room:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found.")

    active_occupant = db.scalar(
        select(Tenant).where(
            Tenant.room_id == room_id,
            Tenant.status.in_(["active", "notice_period"]),
        )
    )
    if active_occupant:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete a room that has active tenants. Check out or transfer tenants first.",
        )

    db.delete(room)
    db.commit()


@router.patch("/beds/{bed_id}", response_model=BedOut)
def update_bed(bed_id: int, payload: BedUpdate, db: Session = Depends(get_db)) -> BedOut:
    bed = db.get(Bed, bed_id)
    if not bed:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bed not found.")

    if payload.status is not None and bed.status == "occupied":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot change status of an occupied bed. Transfer or check out the tenant first.",
        )

    if payload.bed_label is not None:
        bed.bed_label = payload.bed_label.strip()
    if payload.monthly_rent is not None:
        bed.monthly_rent = payload.monthly_rent
    if payload.status is not None:
        bed.status = payload.status

    db.commit()
    db.refresh(bed)
    room = db.get(Room, bed.room_id)
    effective_rent = (
        float(bed.monthly_rent)
        if bed.monthly_rent is not None
        else (float(room.monthly_rent) if room else 0.0)
    )
    return BedOut(
        id=bed.id,
        room_id=bed.room_id,
        bed_label=bed.bed_label,
        monthly_rent=effective_rent,
        status=bed.status,  # type: ignore[arg-type]
        occupant=None,
    )
