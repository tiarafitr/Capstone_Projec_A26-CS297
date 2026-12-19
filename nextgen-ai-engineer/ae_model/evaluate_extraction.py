"""Evaluate the full scan pipeline (Gemini extraction + catalog matching + validation).

Runs every receipt in a manifest through the real FastAPI endpoint in-process and
compares the response with the ground truth. Needs GEMINI_API_KEY (calls the real API).

    python ae_model/evaluate_extraction.py
    python ae_model/evaluate_extraction.py --sleep 5   # free-tier rate limits

Results are written to ae_model/artifacts/extraction_eval.json. The dummy receipts are
synthetic, so the numbers describe this test set only, not real Warung Bang Jack receipts.
"""

import argparse
import csv
import json
import mimetypes
import sys
import time
from collections import Counter
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

DEFAULT_MANIFEST = ROOT_DIR / "api" / "tests" / "dummy_receipts" / "manifest.json"
DEFAULT_CATALOG = ROOT_DIR / "ae_model" / "data" / "master_products_warung_bang_jack.csv"
DEFAULT_OUTPUT = ROOT_DIR / "ae_model" / "artifacts" / "extraction_eval.json"

# Receipts whose expected outcome is ambiguous are scored on status only.
STATUS_ONLY = {"success_or_failed_needs_review"}


def load_catalog(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as handle:
        return [
            {"id": row["code"], "code": row["code"], "name": row["name"], "unit": row.get("unit") or None}
            for row in csv.DictReader(handle)
        ]


def score_receipt(expected: dict, response: dict) -> dict:
    """Compare one API response with its manifest entry. Pure function (unit-tested)."""
    exp_status = expected.get("expected_status")
    # Service uses "ok"; the manifest uses "success".
    got_status = {"ok": "success"}.get(response.get("status"), response.get("status"))
    got_error = response.get("error_code")
    result = {
        "file": expected["file"],
        "expected_status": exp_status,
        "got_status": got_status,
        "expected_error": expected.get("expected_error_code"),
        "got_error": got_error,
        "needs_review": response.get("needs_review"),
    }

    if exp_status in STATUS_ONLY:
        result["status_correct"] = got_status == "failed" or bool(response.get("needs_review"))
        return result
    if exp_status == "failed":
        result["status_correct"] = got_status == "failed" and got_error == expected.get("expected_error_code")
        return result

    result["status_correct"] = got_status == "success"
    expected_items = expected.get("expected_items") or []
    if not expected_items:
        return result

    got_items = response.get("items") or []
    exp_codes = Counter(i["code"] for i in expected_items if i.get("code"))
    got_codes = Counter(i["product_id"] for i in got_items if i.get("product_id"))
    true_pos = sum((exp_codes & got_codes).values())

    exp_qty = {i["code"]: float(i["quantity"]) for i in expected_items if i.get("code")}
    qty_checked = qty_correct = 0
    for item in got_items:
        code = item.get("product_id")
        if code in exp_qty:
            qty_checked += 1
            if item.get("raw_quantity") is not None and abs(float(item["raw_quantity"]) - exp_qty[code]) < 1e-6:
                qty_correct += 1

    exp_unregistered = sum(1 for i in expected_items if not i.get("code"))
    got_unmatched = sum(1 for i in got_items if not i.get("product_id"))

    result.update(
        {
            "expected_products": sum(exp_codes.values()),
            "predicted_products": sum(got_codes.values()),
            "true_positive_products": true_pos,
            "qty_checked": qty_checked,
            "qty_correct": qty_correct,
            "expected_unregistered": exp_unregistered,
            "unregistered_flagged": min(exp_unregistered, got_unmatched),
        }
    )
    return result


def summarize(results: list[dict]) -> dict:
    def ratio(num: int, den: int):
        return round(num / den, 4) if den else None

    tp = sum(r.get("true_positive_products", 0) for r in results)
    exp = sum(r.get("expected_products", 0) for r in results)
    pred = sum(r.get("predicted_products", 0) for r in results)
    precision, recall = ratio(tp, pred), ratio(tp, exp)
    f1 = round(2 * precision * recall / (precision + recall), 4) if precision and recall else None
    return {
        "receipts": len(results),
        "status_accuracy": ratio(sum(r["status_correct"] for r in results), len(results)),
        "product_precision": precision,
        "product_recall": recall,
        "product_f1": f1,
        "quantity_accuracy_on_matched": ratio(
            sum(r.get("qty_correct", 0) for r in results), sum(r.get("qty_checked", 0) for r in results)
        ),
        "unregistered_flag_rate": ratio(
            sum(r.get("unregistered_flagged", 0) for r in results),
            sum(r.get("expected_unregistered", 0) for r in results),
        ),
        "needs_review_rate": ratio(sum(bool(r.get("needs_review")) for r in results), len(results)),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    parser.add_argument("--catalog", type=Path, default=DEFAULT_CATALOG)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--sleep", type=float, default=0.0, help="seconds between requests")
    args = parser.parse_args()

    from dotenv import load_dotenv
    from fastapi.testclient import TestClient

    load_dotenv(ROOT_DIR / ".env")
    import os

    if not os.getenv("GEMINI_API_KEY", "").strip():
        sys.exit("GEMINI_API_KEY belum diisi di .env; evaluasi ini memanggil Gemini sungguhan.")
    os.environ.pop("AI_SERVICE_API_KEY", None)

    from api.app import app

    client = TestClient(app)
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    catalog_json = json.dumps(load_catalog(args.catalog))
    results = []
    for entry in manifest:
        image_path = args.manifest.parent / entry["file"]
        mime = mimetypes.guess_type(image_path.name)[0] or "image/png"
        started = time.perf_counter()
        resp = client.post(
            "/api/v1/scan-receipt",
            files={"image": (image_path.name, image_path.read_bytes(), mime)},
            data={"catalog": catalog_json},
        )
        latency = round(time.perf_counter() - started, 2)
        body = resp.json() if resp.status_code == 200 else {"status": f"http_{resp.status_code}"}
        scored = score_receipt(entry, body)
        scored["latency_s"] = latency
        scored["response"] = body
        results.append(scored)
        print(f"{entry['file']:40s} {'OK ' if scored['status_correct'] else 'BAD'} {latency}s")
        if args.sleep:
            time.sleep(args.sleep)

    latencies = sorted(r["latency_s"] for r in results)
    report = {
        "manifest": str(args.manifest.relative_to(ROOT_DIR)),
        "data_note": "Synthetic dummy receipts generated by api/tests/generate_dummy_receipts.py",
        "summary": {**summarize(results), "median_latency_s": latencies[len(latencies) // 2]},
        "per_receipt": results,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report["summary"], indent=2))


if __name__ == "__main__":
    main()
