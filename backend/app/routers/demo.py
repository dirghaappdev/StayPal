from datetime import date, timedelta
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Bed, RentPayment, Room, Tenant
from app.routers.rooms import bed_label_for_index

router = APIRouter(prefix="/api/demo", tags=["Demo"])


@router.post("/seed", status_code=status.HTTP_201_CREATED)
def seed_demo_data(db: Session = Depends(get_db)) -> dict[str, str | int]:
    """Populate realistic sample rooms, beds, tenants, and payments when database is empty."""
    existing_room = db.scalar(select(Room.id))
    if existing_room is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Database already contains rooms. Clear data before seeding demo records.",
        )

    rooms_spec = [
        ("101", "1st Floor", "five", 5, 6500, 13000, ["AC", "Attached Bath", "WiFi", "Wardrobe"]),
        ("102", "1st Floor", "five", 5, 6500, 13000, ["AC", "WiFi", "Wardrobe", "Balcony"]),
        ("103", "1st Floor", "five", 5, 6200, 12000, ["WiFi", "Wardrobe", "RO Water"]),
        ("104", "1st Floor", "five", 5, 6200, 12000, ["WiFi", "Attached Bath", "Geyser"]),
        ("201", "2nd Floor", "five", 5, 6200, 12000, ["WiFi", "Attached Bath", "Geyser"]),
        ("202", "2nd Floor", "five", 5, 6200, 12000, ["WiFi", "Wardrobe", "RO Water"]),
        ("203", "2nd Floor", "five", 5, 6000, 12000, ["WiFi", "Wardrobe", "Power Backup"]),
        ("204", "2nd Floor", "five", 5, 6000, 12000, ["WiFi", "Balcony", "Geyser"]),
        ("301", "3rd Floor", "five", 5, 6000, 12000, ["WiFi", "Laundry Access", "Power Backup"]),
        ("302", "3rd Floor", "five", 5, 6000, 12000, ["WiFi", "Wardrobe", "RO Water"]),
        ("303", "3rd Floor", "five", 5, 5800, 11000, ["WiFi", "Laundry Access", "Study Desk"]),
        ("304", "3rd Floor", "five", 5, 5800, 11000, ["WiFi", "Balcony", "Power Backup"]),
        ("401", "4th Floor", "five", 5, 5800, 11000, ["WiFi", "Attached Bath", "Geyser"]),
        ("402", "4th Floor", "five", 5, 5800, 11000, ["WiFi", "Wardrobe", "RO Water"]),
        ("403", "4th Floor", "five", 5, 5600, 11000, ["WiFi", "Laundry Access", "Power Backup"]),
        ("404", "4th Floor", "five", 5, 5600, 11000, ["WiFi", "Balcony", "Study Desk"]),
    ]

    created_rooms: list[Room] = []
    beds_by_room: dict[str, list[Bed]] = {}
    for number, floor, sharing, total_beds, rent, deposit, amenities in rooms_spec:
        room = Room(
            room_number=number,
            floor=floor,
            sharing_type=sharing,
            total_beds=total_beds,
            monthly_rent=rent,
            security_deposit=deposit,
            amenities=amenities,
        )
        db.add(room)
        db.flush()
        created_rooms.append(room)
        room_beds = []
        for idx in range(total_beds):
            bed = Bed(room_id=room.id, bed_label=bed_label_for_index(idx), status="available")
            db.add(bed)
            room_beds.append(bed)
        db.flush()
        beds_by_room[number] = room_beds

    today = date.today()
    current_month = today.strftime("%Y-%m")
    tenants_spec = [
        {
            "full_name": "Aarav Sharma",
            "phone": "+91 98765 43210",
            "email": "aarav.sharma@example.com",
            "gender": "male",
            "occupation": "Working Professional",
            "company_or_college": "Infosys Ltd",
            "emergency_contact_name": "Rajesh Sharma",
            "emergency_contact_phone": "+91 98765 11111",
            "permanent_address": "14 Civil Lines, Jaipur, Rajasthan",
            "room_number": "101",
            "bed_idx": 0,
            "move_in_date": today - timedelta(days=45),
            "deposit_paid": True,
            "rent_paid": True,
            "kyc_verified": True,
            "status": "active",
        },
        {
            "full_name": "Rohan Kulkarni",
            "phone": "+91 98230 55412",
            "email": "rohan.k@example.com",
            "gender": "male",
            "occupation": "Working Professional",
            "company_or_college": "TCS Digital",
            "emergency_contact_name": "Sunita Kulkarni",
            "emergency_contact_phone": "+91 98230 22222",
            "permanent_address": "Kothrud, Pune, Maharashtra",
            "room_number": "102",
            "bed_idx": 0,
            "move_in_date": today - timedelta(days=20),
            "deposit_paid": True,
            "rent_paid": False,
            "kyc_verified": False,
            "status": "active",
        },
        {
            "full_name": "Vikram Nair",
            "phone": "+91 97412 88901",
            "email": "vikram.nair@example.com",
            "gender": "male",
            "occupation": "Student",
            "company_or_college": "RV College of Engineering",
            "emergency_contact_name": "Meera Nair",
            "emergency_contact_phone": "+91 97412 33333",
            "permanent_address": "Edappally, Kochi, Kerala",
            "room_number": "201",
            "bed_idx": 0,
            "move_in_date": today - timedelta(days=90),
            "deposit_paid": True,
            "rent_paid": True,
            "kyc_verified": True,
            "status": "notice_period",
        },
        {
            "full_name": "Karthik Reddy",
            "phone": "+91 90123 77889",
            "email": "karthik.r@example.com",
            "gender": "male",
            "occupation": "Working Professional",
            "company_or_college": "Razorpay",
            "emergency_contact_name": "Srinivas Reddy",
            "emergency_contact_phone": "+91 90123 44444",
            "permanent_address": "Madhapur, Hyderabad, Telangana",
            "room_number": "202",
            "bed_idx": 0,
            "move_in_date": today - timedelta(days=10),
            "deposit_paid": False,
            "rent_paid": False,
            "kyc_verified": False,
            "status": "active",
        },
    ]

    room_map = {r.room_number: r for r in created_rooms}
    for spec in tenants_spec:
        room = room_map[spec["room_number"]]
        bed = beds_by_room[spec["room_number"]][spec["bed_idx"]]
        bed.status = "occupied"

        tenant = Tenant(
            full_name=spec["full_name"],
            phone=spec["phone"],
            email=spec["email"],
            gender=spec["gender"],
            occupation=spec["occupation"],
            company_or_college=spec["company_or_college"],
            emergency_contact_name=spec["emergency_contact_name"],
            emergency_contact_phone=spec["emergency_contact_phone"],
            permanent_address=spec["permanent_address"],
            room_id=room.id,
            bed_id=bed.id,
            room_snapshot=f"Room {room.room_number} • {bed.bed_label}",
            move_in_date=spec["move_in_date"],
            monthly_rent=room.monthly_rent,
            security_deposit=room.security_deposit,
            deposit_paid=spec["deposit_paid"],
            status=spec["status"],
            kyc_verified=spec["kyc_verified"],
        )
        db.add(tenant)
        db.flush()

        db.add(
            RentPayment(
                tenant_id=tenant.id,
                billing_month=current_month,
                payment_type="deposit",
                amount_due=room.security_deposit,
                amount_paid=room.security_deposit if spec["deposit_paid"] else 0,
                due_date=spec["move_in_date"],
                payment_date=spec["move_in_date"] if spec["deposit_paid"] else None,
                payment_method="upi" if spec["deposit_paid"] else None,
                status="paid" if spec["deposit_paid"] else "pending",
                notes="Security deposit",
            )
        )
        db.add(
            RentPayment(
                tenant_id=tenant.id,
                billing_month=current_month,
                payment_type="rent",
                amount_due=room.monthly_rent,
                amount_paid=room.monthly_rent if spec["rent_paid"] else 0,
                due_date=today.replace(day=5),
                payment_date=today - timedelta(days=2) if spec["rent_paid"] else None,
                payment_method="upi" if spec["rent_paid"] else None,
                status="paid" if spec["rent_paid"] else "pending",
                notes=f"Monthly rent for {current_month}",
            )
        )

    db.commit()
    return {"message": "Demo data seeded successfully.", "rooms_created": len(created_rooms), "tenants_created": len(tenants_spec)}
