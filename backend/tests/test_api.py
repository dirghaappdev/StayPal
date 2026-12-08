import asyncio
import os
import tempfile
from datetime import date
from pathlib import Path

_TEST_DIR = Path(tempfile.mkdtemp(prefix="pgnest_test_"))
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DIR / 'test_pg.db'}"
os.environ["UPLOAD_DIR"] = str(_TEST_DIR / "uploads")

import httpx  # noqa: E402
import pytest  # noqa: E402

from app.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def reset_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


def test_full_pg_owner_workflow():
    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            # 1. Health check
            health_res = await client.get("/api/health")
            assert health_res.status_code == 200
            assert health_res.json()["status"] == "ok"

            # 2. Create room with double sharing -> 2 beds auto-created
            room_res = await client.post(
                "/api/rooms",
                json={
                    "room_number": "101",
                    "floor": "1st Floor",
                    "sharing_type": "double",
                    "monthly_rent": 8500,
                    "security_deposit": 17000,
                    "amenities": ["AC", "WiFi"],
                },
            )
            assert room_res.status_code == 201, room_res.text
            room = room_res.json()
            assert room["total_beds"] == 2
            assert room["available_beds"] == 2
            bed_a = room["beds"][0]
            bed_b = room["beds"][1]

            # 3. Register tenant into Bed A
            today_str = date.today().isoformat()
            tenant_res = await client.post(
                "/api/tenants",
                json={
                    "full_name": "Aarav Mehta",
                    "phone": "9876543210",
                    "email": "aarav@example.com",
                    "gender": "male",
                    "occupation": "Working Professional",
                    "company_or_college": "Acme Tech",
                    "room_id": room["id"],
                    "bed_id": bed_a["id"],
                    "move_in_date": today_str,
                    "deposit_paid": True,
                    "collect_initial_rent": False,
                    "payment_method": "upi",
                },
            )
            assert tenant_res.status_code == 201, tenant_res.text
            tenant = tenant_res.json()
            assert tenant["status"] == "active"
            assert tenant["deposit_paid"] is True
            assert tenant["pending_dues"] == 8500.0

            # Double-booking Bed A must fail
            dup_res = await client.post(
                "/api/tenants",
                json={
                    "full_name": "Another Person",
                    "phone": "9111111111",
                    "room_id": room["id"],
                    "bed_id": bed_a["id"],
                    "move_in_date": today_str,
                },
            )
            assert dup_res.status_code == 400

            # 4. Upload KYC document & verify KYC
            upload_res = await client.post(
                f"/api/tenants/{tenant['id']}/documents",
                data={"doc_type": "aadhaar", "doc_number": "XXXX-XXXX-1234"},
                files={"file": ("aadhaar.png", b"\x89PNG\r\n\x1a\nfake-image", "image/png")},
            )
            assert upload_res.status_code == 201, upload_res.text
            doc = upload_res.json()

            file_res = await client.get(f"/api/documents/{doc['id']}/file")
            assert file_res.status_code == 200
            assert file_res.content.startswith(b"\x89PNG")

            kyc_res = await client.patch(
                f"/api/tenants/{tenant['id']}/kyc-verify", json={"kyc_verified": True}
            )
            assert kyc_res.status_code == 200
            assert kyc_res.json()["kyc_verified"] is True

            # 5. Record rent payment
            payments_res = await client.get(f"/api/payments?tenant_id={tenant['id']}")
            assert payments_res.status_code == 200
            rent_payment = next(p for p in payments_res.json() if p["payment_type"] == "rent")
            pay_update = await client.patch(
                f"/api/payments/{rent_payment['id']}",
                json={"amount_paid": 8500, "payment_method": "upi", "reference_number": "UPI-9988"},
            )
            assert pay_update.status_code == 200
            assert pay_update.json()["status"] == "paid"

            # 6. Transfer tenant to Bed B and then checkout
            transfer_res = await client.post(
                f"/api/tenants/{tenant['id']}/transfer",
                json={"new_room_id": room["id"], "new_bed_id": bed_b["id"]},
            )
            assert transfer_res.status_code == 200
            assert transfer_res.json()["bed_id"] == bed_b["id"]

            checkout_res = await client.post(
                f"/api/tenants/{tenant['id']}/checkout",
                json={"move_out_date": today_str, "notes": "Completed stay"},
            )
            assert checkout_res.status_code == 200
            assert checkout_res.json()["status"] == "checked_out"

            # Room should have 2 available beds again
            room_after = (await client.get(f"/api/rooms/{room['id']}")).json()
            assert room_after["available_beds"] == 2

            # 7. Dashboard summary works
            dash = await client.get("/api/dashboard/summary")
            assert dash.status_code == 200
            assert dash.json()["total_rooms"] == 1

    asyncio.run(_run())


def test_pg_configuration_floors_flat_types_and_bed_pricing():
    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            # Configure 3 floors, 4 flats across Studio / 1BHK / 2BHK / Other with custom per-bed costs
            cfg_res = await client.put(
                "/api/pg-config",
                json={
                    "deleted_flat_ids": [],
                    "flats": [
                        {
                            "room_number": "G01",
                            "floor": "Ground Floor",
                            "flat_type": "studio",
                            "security_deposit": 15000,
                            "amenities": ["WiFi", "AC"],
                            "beds": [
                                {"bed_label": "Studio Bed 1", "monthly_rent": 8500},
                                {"bed_label": "Studio Bed 2", "monthly_rent": 7500},
                            ],
                        },
                        {
                            "room_number": "101",
                            "floor": "1st Floor",
                            "flat_type": "1bhk",
                            "security_deposit": 12000,
                            "amenities": ["WiFi"],
                            "beds": [
                                {"bed_label": "Hall Bed", "monthly_rent": 6000},
                                {"bed_label": "Bedroom Bed", "monthly_rent": 7200},
                            ],
                        },
                        {
                            "room_number": "201",
                            "floor": "2nd Floor",
                            "flat_type": "2bhk",
                            "security_deposit": 12000,
                            "amenities": ["WiFi", "Balcony"],
                            "beds": [
                                {"bed_label": "Hall Bed 1", "monthly_rent": 5800},
                                {"bed_label": "Master Bed", "monthly_rent": 7800},
                                {"bed_label": "Balcony Bed", "monthly_rent": 6500},
                            ],
                        },
                        {
                            "room_number": "202",
                            "floor": "2nd Floor",
                            "flat_type": "other",
                            "flat_type_label": "3BHK Duplex",
                            "security_deposit": 14000,
                            "amenities": ["AC"],
                            "beds": [
                                {"bed_label": "Suite Bed", "monthly_rent": 9500},
                            ],
                        },
                    ],
                },
            )
            assert cfg_res.status_code == 200, cfg_res.text
            cfg = cfg_res.json()
            assert cfg["total_floors"] == 3
            assert cfg["total_flats"] == 4
            assert cfg["total_beds"] == 8

            flat_201 = next(f for f in cfg["flats"] if f["room_number"] == "201")
            assert flat_201["flat_type"] == "2bhk"
            master_bed = next(b for b in flat_201["beds"] if b["bed_label"] == "Master Bed")
            assert master_bed["monthly_rent"] == 7800.0

            flat_202 = next(f for f in cfg["flats"] if f["room_number"] == "202")
            assert flat_202["flat_type"] == "other"
            assert flat_202["flat_type_label"] == "3BHK Duplex"

            # Register tenant on Master Bed without explicit rent -> should inherit bed's 7800 cost
            today_str = date.today().isoformat()
            tenant_res = await client.post(
                "/api/tenants",
                json={
                    "full_name": "Priya Nair",
                    "phone": "9876500001",
                    "room_id": flat_201["id"],
                    "bed_id": master_bed["id"],
                    "move_in_date": today_str,
                    "deposit_paid": False,
                    "collect_initial_rent": False,
                },
            )
            assert tenant_res.status_code == 201, tenant_res.text
            assert tenant_res.json()["monthly_rent"] == 7800.0

            # Attempting to delete occupied flat 201 must fail
            del_fail = await client.put(
                "/api/pg-config",
                json={
                    "deleted_flat_ids": [flat_201["id"]],
                    "flats": [f for f in cfg["flats"] if f["id"] != flat_201["id"]],
                },
            )
            assert del_fail.status_code == 400

            # GET /api/pg-config matches saved state
            get_res = await client.get("/api/pg-config")
            assert get_res.status_code == 200
            assert get_res.json()["total_flats"] == 4

    asyncio.run(_run())
