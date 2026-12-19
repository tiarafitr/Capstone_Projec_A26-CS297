"""Unit tests for CatalogMatcher and Kontrak API FS-AE schemas."""

import unittest

from api.matcher import CatalogMatcher
from api.schemas import CatalogItem, ScanReceiptResponse, ScannedItem


class CatalogMatcherTests(unittest.TestCase):
    def setUp(self) -> None:
        self.matcher = CatalogMatcher()
        self.catalog = [
            CatalogItem(
                id="uuid-brg-007",
                code="BRG-007",
                name="Indomie Goreng Original",
                unit="bungkus",
                aliases=["INDM GRG"],
            ),
            CatalogItem(
                id="uuid-brg-011",
                code="BRG-011",
                name="Kopi Hitam Kapal Api Saset",
                unit="saset",
                aliases=[],
            ),
            CatalogItem(
                id="uuid-brg-016",
                code="BRG-016",
                name="Air Mineral Le Minerale 600ml",
                unit="botol",
                aliases=[],
            ),
        ]

    def test_exact_alias_match_returns_confidence_one(self) -> None:
        product_id, confidence = self.matcher.match("indm grg", self.catalog)
        self.assertEqual(product_id, "uuid-brg-007")
        self.assertEqual(confidence, 1.0)

    def test_trained_model_loaded(self) -> None:
        self.assertTrue(self.matcher.is_loaded)

    def test_unregistered_or_empty_returns_none(self) -> None:
        product_id, confidence = self.matcher.match("", self.catalog)
        self.assertIsNone(product_id)
        self.assertIsNone(confidence)

        product_id_unknown, confidence_unknown = self.matcher.match(
            "SABUN CUCI PIRING X999", self.catalog
        )
        self.assertIsNone(product_id_unknown)
        if confidence_unknown is not None:
            self.assertLess(confidence_unknown, self.matcher.threshold)


class ContractSchemaTests(unittest.TestCase):
    def test_success_response_schema(self) -> None:
        resp = ScanReceiptResponse(
            status="ok",
            items=[
                ScannedItem(
                    line_no=1,
                    raw_text="KAPAL API SASET 2 RCG",
                    raw_name="KAPAL API SASET",
                    raw_quantity=2,
                    raw_unit="RCG",
                    ai_confidence=0.94,
                    product_id="uuid-brg-011",
                    match_confidence=0.91,
                )
            ],
            model="gemini-3.1-flash-lite+char_2_4",
            request_id="req-001",
        )
        self.assertEqual(resp.status, "ok")
        self.assertEqual(len(resp.items), 1)

    def test_failed_response_schema(self) -> None:
        resp = ScanReceiptResponse(
            status="failed",
            error_code="IMAGE_UNREADABLE",
            error_message="Foto terlalu buram. Foto ulang dengan cahaya cukup.",
            items=[],
        )
        self.assertEqual(resp.status, "failed")
        self.assertEqual(resp.error_code, "IMAGE_UNREADABLE")


if __name__ == "__main__":
    unittest.main()
