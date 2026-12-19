"""Regression tests: abbreviations must be matched by the model, not only exact aliases.

Before tuning, every model prediction scored 0.2-0.4 against a hard-coded 0.86 threshold,
so all abbreviations were silently rejected. These tests guard against that regression.
"""

import pytest

from api.matcher import CatalogMatcher
from api.schemas import CatalogItem
from ae_model.evaluate_extraction import DEFAULT_CATALOG, load_catalog

CATALOG = [CatalogItem(**c) for c in load_catalog(DEFAULT_CATALOG)]
MATCHER = CatalogMatcher()


def test_threshold_loaded_from_artifact():
    assert 0.3 <= MATCHER.threshold <= 0.9


@pytest.mark.parametrize(
    "raw, code",
    [("BRS MED SPR", "BRG-001"), ("MYK GRG SWT 1L", "BRG-002"), ("INDM GRG ORI", "BRG-007"),
     ("INDM AYM BWG", "BRG-009"), ("KPL API SST", "BRG-011"), ("LE MIN 600ML", "BRG-016"),
     ("ROTI AOKA", "BRG-019")],
)
def test_receipt_abbreviations_are_matched(raw, code):
    product_id, confidence = MATCHER.match(raw, CATALOG)
    assert product_id == code
    assert confidence >= MATCHER.threshold


@pytest.mark.parametrize("raw", ["Sampo Sunsilk Saset", "MIZONE 500ML", "Rokok Surya 12", "Gas LPG 3kg"])
def test_unregistered_products_stay_unmatched(raw):
    product_id, _ = MATCHER.match(raw, CATALOG)
    assert product_id is None
