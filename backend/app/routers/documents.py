from pathlib import Path
from uuid import uuid4
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import ALLOWED_UPLOAD_EXTENSIONS, MAX_UPLOAD_SIZE_BYTES, UPLOAD_DIR
from app.database import get_db
from app.models import Tenant, TenantDocument
from app.schemas import DocType, TenantDocumentOut

router = APIRouter(prefix="/api", tags=["KYC & Documents"])


class KycVerifyRequest(BaseModel):
    kyc_verified: bool


@router.get("/tenants/{tenant_id}/documents", response_model=list[TenantDocumentOut])
def list_tenant_documents(tenant_id: int, db: Session = Depends(get_db)) -> list[TenantDocumentOut]:
    tenant = db.get(Tenant, tenant_id)
    if not tenant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found.")

    docs = db.scalars(
        select(TenantDocument)
        .where(TenantDocument.tenant_id == tenant_id)
        .order_by(TenantDocument.uploaded_at.desc())
    ).all()
    return [TenantDocumentOut.model_validate(d) for d in docs]


@router.post(
    "/tenants/{tenant_id}/documents",
    response_model=TenantDocumentOut,
    status_code=status.HTTP_201_CREATED,
)
async def upload_tenant_document(
    tenant_id: int,
    doc_type: DocType = Form(...),
    doc_number: str | None = Form(default=None),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> TenantDocumentOut:
    tenant = db.get(Tenant, tenant_id)
    if not tenant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found.")

    original_name = Path(file.filename or "document").name
    ext = Path(original_name).suffix.lower()
    if ext not in ALLOWED_UPLOAD_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(ALLOWED_UPLOAD_EXTENSIONS))}",
        )

    content = await file.read()
    if len(content) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if len(content) > MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File size exceeds 10 MB limit.",
        )

    tenant_dir = UPLOAD_DIR / f"tenant_{tenant_id}"
    tenant_dir.mkdir(parents=True, exist_ok=True)
    stored_name = f"{uuid4().hex}{ext}"
    target_path = tenant_dir / stored_name
    target_path.write_bytes(content)

    doc = TenantDocument(
        tenant_id=tenant_id,
        doc_type=doc_type,
        doc_number=doc_number.strip() if doc_number and doc_number.strip() else None,
        file_name=original_name,
        stored_name=stored_name,
        file_path=str(target_path),
        content_type=file.content_type or "application/octet-stream",
        file_size=len(content),
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return TenantDocumentOut.model_validate(doc)


@router.get("/documents/{doc_id}/file")
def download_document(doc_id: int, db: Session = Depends(get_db)) -> FileResponse:
    doc = db.get(TenantDocument, doc_id)
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")

    file_path = Path(doc.file_path)
    if not file_path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Stored file missing on disk.")

    return FileResponse(
        path=file_path,
        media_type=doc.content_type,
        filename=doc.file_name,
    )


@router.delete("/documents/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(doc_id: int, db: Session = Depends(get_db)) -> None:
    doc = db.get(TenantDocument, doc_id)
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")

    file_path = Path(doc.file_path)
    if file_path.exists():
        file_path.unlink(missing_ok=True)

    db.delete(doc)
    db.commit()


@router.patch("/tenants/{tenant_id}/kyc-verify")
def set_kyc_status(
    tenant_id: int, payload: KycVerifyRequest, db: Session = Depends(get_db)
) -> dict[str, bool | int]:
    tenant = db.get(Tenant, tenant_id)
    if not tenant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found.")

    tenant.kyc_verified = payload.kyc_verified
    db.commit()
    return {"tenant_id": tenant_id, "kyc_verified": tenant.kyc_verified}
