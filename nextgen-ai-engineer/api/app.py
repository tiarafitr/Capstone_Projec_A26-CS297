"""FastAPI service for receipt scanning; response shape matches the FS backend (KONTRAK-AI.md)."""

import hashlib
import json
import os
import uuid
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile

from api.matcher import CatalogMatcher
from api.receipt_ocr import (
    AIServiceQuotaError,
    AIServiceTimeoutError,
    AIServiceUnavailableError,
    extract_receipt_with_gemini,
)
from api.validation import canonicalize_units, receipt_warnings, validate_items
from api.schemas import CatalogItem, ScanReceiptResponse, ScannedItem

load_dotenv()

MAX_IMAGE_BYTES = 8 * 1024 * 1024  # 8 MB per Kontrak API FS-AE
ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}

app = FastAPI(
    title="POS Warung Bang Jack - AI Receipt Service",
    version="1.0.0",
    description="Layanan AI pembaca struk pembelian dan pencocokan katalog produk (Tim A26-CS297).",
)

matcher = CatalogMatcher()


def _verify_api_key(x_api_key: Optional[str]) -> None:
    expected_key = os.getenv("AI_SERVICE_API_KEY", "").strip()
    if expected_key and x_api_key != expected_key:
        raise HTTPException(status_code=401, detail="Invalid X-API-Key")


def _parse_catalog(catalog_raw: str) -> list[CatalogItem]:
    try:
        payload = json.loads(catalog_raw)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid catalog JSON: {exc}") from exc

    if not isinstance(payload, list):
        raise HTTPException(status_code=400, detail="catalog must be a JSON array")

    try:
        return [CatalogItem.model_validate(item) for item in payload]
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid catalog item schema: {exc}") from exc


def _failed_response(
    code: str,
    message: str,
    model_name: Optional[str],
    request_id: str,
    image_sha256: Optional[str] = None,
) -> ScanReceiptResponse:
    return ScanReceiptResponse(
        status="failed",
        error_code=code,
        error_message=message,
        items=[],
        model=model_name,
        request_id=request_id,
        needs_review=True,
        image_sha256=image_sha256,
    )


@app.get("/health")
def health_check() -> dict:
    return {
        "status": "ok",
        "model_loaded": matcher.is_loaded,
        "gemini_configured": bool(os.getenv("GEMINI_API_KEY", "").strip()),
    }


async def _handle_scan_receipt(
    image: UploadFile = File(...),
    catalog: str = Form("[]"),
    x_api_key: Optional[str] = Header(default=None, alias="X-API-Key"),
) -> ScanReceiptResponse:
    _verify_api_key(x_api_key)
    request_id = str(uuid.uuid4())[:12]

    if image.content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Format gambar harus JPEG, PNG, atau WebP.",
        )

    image_bytes = await image.read()
    if len(image_bytes) == 0:
        raise HTTPException(status_code=400, detail="File gambar kosong.")
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=400, detail="Ukuran gambar melebihi batas maksimal 8 MB.")

    catalog_items = _parse_catalog(catalog)
    image_sha256 = hashlib.sha256(image_bytes).hexdigest()

    try:
        extracted, gemini_model = extract_receipt_with_gemini(image_bytes, image.content_type)
    except AIServiceQuotaError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except AIServiceTimeoutError as exc:
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    except AIServiceUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    model_label = f"{gemini_model}+char_2_4"

    if not extracted.is_receipt:
        return _failed_response(
            "NOT_A_RECEIPT",
            extracted.failure_reason or "Foto yang diunggah bukan struk pembelian.",
            model_label,
            request_id,
            image_sha256,
        )

    if extracted.is_unreadable or (extracted.quality.is_blurry and not extracted.items):
        return _failed_response(
            "IMAGE_UNREADABLE",
            extracted.failure_reason or "Foto terlalu buram. Foto ulang dengan cahaya cukup.",
            model_label,
            request_id,
            image_sha256,
        )

    if not extracted.items:
        return _failed_response(
            "NO_ITEMS_FOUND",
            "Struk terbaca, tetapi tidak ditemukan baris barang.",
            model_label,
            request_id,
            image_sha256,
        )

    matched_items: list[ScannedItem] = []
    for idx, item in enumerate(extracted.items, start=1):
        product_id, match_confidence = matcher.match(item.name, catalog_items)
        matched_items.append(
            ScannedItem(
                line_no=item.line_no or idx,
                raw_text=item.raw_text,
                raw_name=item.name,
                raw_quantity=item.quantity,
                raw_unit=item.unit,
                ai_confidence=item.confidence,
                product_id=product_id,
                match_confidence=match_confidence,
            )
        )

    matched_items = validate_items(matched_items, catalog_items)
    matched_items = canonicalize_units(matched_items, catalog_items)
    quality = extracted.quality
    warnings = receipt_warnings(extracted.receipt, quality)
    needs_review = any(item.issues for item in matched_items) or bool(warnings)

    return ScanReceiptResponse(
        status="ok",
        supplier_name=extracted.receipt.supplier_name,
        receipt_number=extracted.receipt.receipt_number,
        receipt_date=extracted.receipt.receipt_date,
        total_amount=extracted.receipt.total_amount,
        quality=extracted.quality,
        items=matched_items,
        model=model_label,
        request_id=request_id,
        needs_review=needs_review,
        warnings=warnings,
        image_sha256=image_sha256,
    )


app.post("/api/v1/scan-receipt", response_model=ScanReceiptResponse)(_handle_scan_receipt)
# Aliases hidden from Swagger. The backend posts to whatever AI_SERVICE_URL holds,
# so any of these works; /api/v1/scan-receipt is the documented one.
app.post("/scan-receipt", response_model=ScanReceiptResponse, include_in_schema=False)(
    _handle_scan_receipt
)
app.post("/", response_model=ScanReceiptResponse, include_in_schema=False)(_handle_scan_receipt)
