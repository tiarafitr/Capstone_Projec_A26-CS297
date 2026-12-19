"""Endpoint tests for /api/v1/scan-receipt with Gemini mocked out (no network, no API key)."""

import hashlib
import json

import pytest
from fastapi.testclient import TestClient

import api.app as app_module
from api.receipt_ocr import (
    AIServiceQuotaError,
    AIServiceTimeoutError,
    AIServiceUnavailableError,
    ExtractedReceiptItem,
    ReceiptExtractionResult,
)
from api.schemas import QualityInfo, ReceiptInfo

ENDPOINT = "/api/v1/scan-receipt"
PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"0" * 64

CATALOG = [
    {"id": "uuid-brg-007", "code": "BRG-007", "name": "Indomie Goreng Original",
     "unit": "bungkus", "aliases": ["INDM GRG"]},
    {"id": "uuid-brg-011", "code": "BRG-011", "name": "Kopi Hitam Kapal Api Saset",
     "unit": "saset", "aliases": []},
]


@pytest.fixture
def client(monkeypatch):
    monkeypatch.delenv("AI_SERVICE_API_KEY", raising=False)
    return TestClient(app_module.app)


def _mock_gemini(monkeypatch, result=None, exc=None):
    def fake(image_bytes, mime_type, model_name=None):
        if exc is not None:
            raise exc
        return result, "gemini-test"

    monkeypatch.setattr(app_module, "extract_receipt_with_gemini", fake)


def _post(client, data=PNG_BYTES, mime="image/png", catalog=CATALOG, headers=None):
    return client.post(
        ENDPOINT,
        files={"image": ("struk.png", data, mime)},
        data={"catalog": json.dumps(catalog) if not isinstance(catalog, str) else catalog},
        headers=headers or {},
    )


def _receipt(items, quality=None):
    return ReceiptExtractionResult(
        receipt=ReceiptInfo(supplier_name="TOKO UJI", receipt_number="INV-1", total_amount=112000),
        quality=quality or QualityInfo(),
        items=items,
    )


# ---------- success path ----------

def test_success_clean_receipt_no_review_needed(client, monkeypatch):
    _mock_gemini(monkeypatch, _receipt([
        ExtractedReceiptItem(line_no=1, name="INDM GRG", quantity=40, unit="bks", confidence=0.95),
    ]))
    resp = _post(client)
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["error_code"] is None
    assert body["supplier_name"] == "TOKO UJI"
    assert body["items"][0]["product_id"] == "uuid-brg-007"
    assert body["items"][0]["issues"] == []
    assert body["needs_review"] is False
    assert body["image_sha256"] == hashlib.sha256(PNG_BYTES).hexdigest()
    assert body["model"] == "gemini-test+char_2_4"


def test_success_with_issues_sets_needs_review(client, monkeypatch):
    _mock_gemini(monkeypatch, _receipt([
        ExtractedReceiptItem(line_no=1, name="INDM GRG", quantity=None, unit="bks", confidence=0.9),
        ExtractedReceiptItem(line_no=2, name="SABUN CUCI X999", quantity=3, unit="pcs", confidence=0.9),
        ExtractedReceiptItem(line_no=3, name="Kopi Hitam Kapal Api Saset", quantity=2, unit="renceng",
                             confidence=0.5),
    ]))
    body = _post(client).json()
    assert body["status"] == "ok"
    assert body["needs_review"] is True
    issues = [item["issues"] for item in body["items"]]
    assert "QUANTITY_UNREADABLE" in issues[0]
    assert "NO_MATCH" in issues[1]
    assert "UNIT_CONVERSION_NEEDED" in issues[2]
    assert "LOW_CONFIDENCE" in issues[2]


def test_cropped_photo_sets_needs_review_even_without_item_issues(client, monkeypatch):
    _mock_gemini(monkeypatch, _receipt(
        [ExtractedReceiptItem(line_no=1, name="INDM GRG", quantity=1, unit="bungkus", confidence=0.9)],
        quality=QualityInfo(is_cropped=True),
    ))
    body = _post(client).json()
    assert body["items"][0]["issues"] == []
    assert body["needs_review"] is True


# ---------- failed (HTTP 200, status=failed) ----------

def test_not_a_receipt(client, monkeypatch):
    _mock_gemini(monkeypatch, ReceiptExtractionResult(is_receipt=False))
    body = _post(client).json()
    assert body["status"] == "failed"
    assert body["error_code"] == "NOT_A_RECEIPT"
    assert body["items"] == []
    assert body["needs_review"] is True


def test_image_unreadable(client, monkeypatch):
    _mock_gemini(monkeypatch, ReceiptExtractionResult(is_unreadable=True))
    assert _post(client).json()["error_code"] == "IMAGE_UNREADABLE"


def test_blurry_without_items_is_unreadable(client, monkeypatch):
    _mock_gemini(monkeypatch, ReceiptExtractionResult(quality=QualityInfo(is_blurry=True)))
    assert _post(client).json()["error_code"] == "IMAGE_UNREADABLE"


def test_no_items_found(client, monkeypatch):
    _mock_gemini(monkeypatch, ReceiptExtractionResult())
    assert _post(client).json()["error_code"] == "NO_ITEMS_FOUND"


# ---------- AI service failures ----------

@pytest.mark.parametrize(
    "exc, status",
    [
        (AIServiceQuotaError("kuota"), 429),
        (AIServiceTimeoutError("timeout"), 504),
        (AIServiceUnavailableError("down"), 503),
    ],
)
def test_ai_service_failures_map_to_http_status(client, monkeypatch, exc, status):
    _mock_gemini(monkeypatch, exc=exc)
    resp = _post(client)
    assert resp.status_code == status
    assert resp.json()["detail"]


def test_missing_gemini_key_returns_503(client, monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    resp = _post(client)
    assert resp.status_code == 503
    assert "GEMINI_API_KEY" in resp.json()["detail"]


# ---------- input validation (HTTP 400 / 401) ----------

def test_rejects_unsupported_mime(client, monkeypatch):
    _mock_gemini(monkeypatch, exc=AssertionError("must not be called"))
    assert _post(client, mime="application/pdf").status_code == 400


def test_rejects_empty_file(client, monkeypatch):
    _mock_gemini(monkeypatch, exc=AssertionError("must not be called"))
    assert _post(client, data=b"").status_code == 400


def test_rejects_oversized_file(client, monkeypatch):
    _mock_gemini(monkeypatch, exc=AssertionError("must not be called"))
    big = b"0" * (app_module.MAX_IMAGE_BYTES + 1)
    assert _post(client, data=big).status_code == 400


@pytest.mark.parametrize("catalog", ["{not json", '{"id": "x"}', '[{"code": "no-id-or-name"}]'])
def test_rejects_invalid_catalog(client, monkeypatch, catalog):
    _mock_gemini(monkeypatch, exc=AssertionError("must not be called"))
    assert _post(client, catalog=catalog).status_code == 400


def test_api_key_required_when_configured(client, monkeypatch):
    monkeypatch.setenv("AI_SERVICE_API_KEY", "rahasia")
    _mock_gemini(monkeypatch, ReceiptExtractionResult())
    assert _post(client).status_code == 401
    assert _post(client, headers={"X-API-Key": "salah"}).status_code == 401
    assert _post(client, headers={"X-API-Key": "rahasia"}).status_code == 200


def test_health(client):
    body = client.get("/health").json()
    assert body["status"] == "ok"
    assert body["model_loaded"] is True


def test_missing_total_and_truncated_unit_are_flagged(client, monkeypatch):
    """Regression: dummy receipt 07 is cropped but Gemini reported is_cropped=False."""
    _mock_gemini(monkeypatch, ReceiptExtractionResult(
        receipt=ReceiptInfo(receipt_number="BRK-1"),
        items=[ExtractedReceiptItem(line_no=1, name="Kopi Hitam Kapal Api Saset", quantity=24, unit="s",
                                    confidence=0.95)],
    ))
    body = _post(client).json()
    assert body["status"] == "ok"
    assert "TOTAL_MISSING" in body["warnings"]
    assert body["items"][0]["issues"] == ["UNIT_UNRECOGNIZED"]
    assert body["needs_review"] is True
