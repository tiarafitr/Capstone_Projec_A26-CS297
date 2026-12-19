"""Pydantic schemas for the AI receipt service.

The response shape follows what the FS backend validates in
backend/src/lib/aiResponseSchema.js (repo tiarafitr/Capstone_Projec_A26-CS297, per KONTRAK-AI.md):
status "ok" | "failed", flat receipt fields, items with raw_name / raw_quantity / raw_unit.
Extra fields (issues, warnings, needs_review, image_sha256, ...) are ignored by the backend
validator, so they can be added without breaking it.
"""

from typing import Literal, Optional

from pydantic import BaseModel, Field


class CatalogItem(BaseModel):
    id: str
    code: Optional[str] = None
    name: str
    unit: Optional[str] = None
    aliases: list[str] = Field(default_factory=list)


class ReceiptInfo(BaseModel):
    supplier_name: Optional[str] = None
    receipt_number: Optional[str] = None
    receipt_date: Optional[str] = None
    total_amount: Optional[float] = None


class QualityInfo(BaseModel):
    is_blurry: bool = False
    is_cropped: bool = False
    notes: Optional[str] = None


ErrorCode = Literal["IMAGE_UNREADABLE", "NOT_A_RECEIPT", "NO_ITEMS_FOUND"]


class ScannedItem(BaseModel):
    line_no: int
    raw_text: Optional[str] = None
    raw_name: Optional[str] = None
    raw_quantity: Optional[float] = None
    # If the receipt unit is a known synonym of the catalog unit (e.g. "BKS" for "bungkus"),
    # this holds the catalog spelling so the backend's literal unit check passes.
    raw_unit: Optional[str] = None
    # Unit exactly as read from the receipt (extra field).
    raw_unit_original: Optional[str] = None
    # How clearly Gemini read this line (0..1).
    ai_confidence: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    # Catalog `id` suggested by the AE matcher; null when below the tuned threshold.
    product_id: Optional[str] = None
    match_confidence: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    # Extra (ignored by backend validator): validation flags, empty = no issue.
    issues: list[str] = Field(default_factory=list)


class ScanReceiptResponse(BaseModel):
    status: Literal["ok", "failed"]
    error_code: Optional[ErrorCode] = None
    error_message: Optional[str] = None
    supplier_name: Optional[str] = None
    receipt_number: Optional[str] = None
    receipt_date: Optional[str] = None
    total_amount: Optional[float] = None
    quality: Optional[QualityInfo] = None
    items: list[ScannedItem] = Field(default_factory=list)
    # Extra fields below are ignored by the backend validator but useful for the UI/logs.
    warnings: list[str] = Field(default_factory=list)
    needs_review: Optional[bool] = None
    image_sha256: Optional[str] = None
    model: Optional[str] = None
    request_id: Optional[str] = None
