"""Tests that Gemini SDK errors are mapped to the right service errors (SDK client mocked)."""

import httpx
import pytest
from google.genai import errors

import api.receipt_ocr as ocr


class _FakeModels:
    def __init__(self, exc=None, text=None):
        self._exc, self._text = exc, text

    def generate_content(self, **kwargs):
        if self._exc:
            raise self._exc
        return type("Resp", (), {"text": self._text})()


def _patch_client(monkeypatch, exc=None, text=None):
    captured = {}

    class FakeClient:
        def __init__(self, api_key, http_options=None):
            captured["timeout_ms"] = http_options.timeout if http_options else None
            captured["retry"] = http_options.retry_options if http_options else None
            self.models = _FakeModels(exc, text)

    monkeypatch.setenv("GEMINI_API_KEY", "dummy")
    monkeypatch.setattr("google.genai.Client", FakeClient)
    return captured


def test_quota_429_maps_to_quota_error(monkeypatch):
    _patch_client(monkeypatch, exc=errors.ClientError(429, {"error": {"message": "quota"}}))
    with pytest.raises(ocr.AIServiceQuotaError):
        ocr.extract_receipt_with_gemini(b"img", "image/png")


def test_other_api_error_maps_to_unavailable(monkeypatch):
    _patch_client(monkeypatch, exc=errors.ServerError(500, {"error": {"message": "boom"}}))
    with pytest.raises(ocr.AIServiceUnavailableError) as info:
        ocr.extract_receipt_with_gemini(b"img", "image/png")
    assert not isinstance(info.value, ocr.AIServiceQuotaError)


def test_timeout_maps_to_timeout_error(monkeypatch):
    _patch_client(monkeypatch, exc=httpx.ReadTimeout("slow"))
    with pytest.raises(ocr.AIServiceTimeoutError):
        ocr.extract_receipt_with_gemini(b"img", "image/png")


def test_timeout_setting_passed_in_milliseconds(monkeypatch):
    monkeypatch.setenv("GEMINI_TIMEOUT_SECONDS", "12")
    captured = _patch_client(monkeypatch, text='{"items": []}')
    result, model = ocr.extract_receipt_with_gemini(b"img", "image/png")
    assert captured["timeout_ms"] == 12000
    assert captured["retry"].attempts == 3 and 503 in captured["retry"].http_status_codes
    assert result.items == []


def test_invalid_json_from_model_is_unavailable(monkeypatch):
    _patch_client(monkeypatch, text="bukan json")
    with pytest.raises(ocr.AIServiceUnavailableError):
        ocr.extract_receipt_with_gemini(b"img", "image/png")
