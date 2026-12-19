"""Unit tests for the evaluation scoring logic (no Gemini call)."""

from ae_model.evaluate_extraction import score_receipt, summarize

# Manifest (ground truth) uses `quantity`; service responses use `raw_quantity`.
EXPECTED = {
    "file": "x.png",
    "expected_status": "success",
    "expected_items": [
        {"code": "BRG-001", "quantity": 10},
        {"code": "BRG-002", "quantity": 12},
        {"code": None, "quantity": 3},
    ],
}


def test_perfect_response():
    resp = {"status": "ok", "needs_review": True, "items": [
        {"product_id": "BRG-001", "raw_quantity": 10},
        {"product_id": "BRG-002", "raw_quantity": 12},
        {"product_id": None, "raw_quantity": 3},
    ]}
    r = score_receipt(EXPECTED, resp)
    assert r["status_correct"] and r["true_positive_products"] == 2
    assert r["qty_correct"] == 2 and r["unregistered_flagged"] == 1
    s = summarize([r])
    assert s["product_f1"] == 1.0 and s["quantity_accuracy_on_matched"] == 1.0


def test_wrong_product_and_qty():
    resp = {"status": "ok", "items": [
        {"product_id": "BRG-001", "raw_quantity": 9},
        {"product_id": "BRG-009", "raw_quantity": 12},
    ]}
    s = summarize([score_receipt(EXPECTED, resp)])
    assert s["product_precision"] == 0.5 and s["product_recall"] == 0.5
    assert s["quantity_accuracy_on_matched"] == 0.0


def test_failed_expected_requires_matching_error_code():
    exp = {"file": "b.jpg", "expected_status": "failed", "expected_error_code": "IMAGE_UNREADABLE"}
    assert score_receipt(exp, {"status": "failed", "error_code": "IMAGE_UNREADABLE"})["status_correct"]
    assert not score_receipt(exp, {"status": "failed", "error_code": "NOT_A_RECEIPT"})["status_correct"]
    assert not score_receipt(exp, {"status": "http_503"})["status_correct"]
