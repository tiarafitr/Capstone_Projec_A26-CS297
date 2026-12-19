"""Unit tests for item validation rules."""

import pytest

from api.schemas import CatalogItem, ScannedItem
from api.validation import Issue, normalize_unit, validate_items

CATALOG = [
    CatalogItem(id="beras", name="Beras Medium Super", unit="kg"),
    CatalogItem(id="mie", name="Indomie Goreng Original", unit="bungkus"),
]


def _item(**kwargs) -> ScannedItem:
    base = dict(line_no=1, raw_name="x", raw_quantity=1, raw_unit=None, ai_confidence=0.9, product_id="mie")
    base.update(kwargs)
    return ScannedItem(**base)


_KEYS = {"name": "raw_name", "quantity": "raw_quantity", "unit": "raw_unit", "confidence": "ai_confidence"}


def _issues(**kwargs) -> list[str]:
    kwargs = {_KEYS.get(k, k): v for k, v in kwargs.items()}
    return validate_items([_item(**kwargs)], CATALOG)[0].issues


def test_clean_item_has_no_issues():
    assert _issues(unit="BKS", quantity=40) == []


@pytest.mark.parametrize("qty, expected", [(None, Issue.QUANTITY_UNREADABLE), (0, Issue.QUANTITY_INVALID),
                                           (-3, Issue.QUANTITY_INVALID)])
def test_quantity_rules(qty, expected):
    assert expected in _issues(quantity=qty)


def test_fraction_always_flagged_because_backend_stock_is_integer():
    assert _issues(product_id="beras", unit="kg", quantity=2.5) == [Issue.QUANTITY_NOT_INTEGER]
    assert Issue.QUANTITY_NOT_INTEGER in _issues(unit="bks", quantity=1.5)


def test_new_ds_package_units():
    assert Issue.UNIT_CONVERSION_NEEDED in _issues(product_id="beras", unit="karung")
    assert normalize_unit("PEti") == "peti"


def test_unmatched_and_missing_name():
    issues = _issues(name=None, product_id=None)
    assert Issue.NAME_UNREADABLE in issues
    assert Issue.NO_MATCH in issues


def test_low_confidence():
    assert Issue.LOW_CONFIDENCE in _issues(confidence=0.4)


def test_unit_mismatch_vs_package_conversion():
    assert Issue.UNIT_MISMATCH in _issues(unit="kg")
    assert Issue.UNIT_CONVERSION_NEEDED in _issues(unit="DUS")


def test_unknown_catalog_unit_is_not_flagged():
    catalog = [CatalogItem(id="mie", name="Indomie", unit=None)]
    assert validate_items([_item(raw_unit="dus")], catalog)[0].issues == []


def test_duplicate_product_on_same_receipt():
    items = validate_items([_item(line_no=1), _item(line_no=2)], CATALOG)
    assert all(Issue.DUPLICATE_PRODUCT in item.issues for item in items)


def test_normalize_unit():
    assert normalize_unit(" BTL. ") == "botol"
    assert normalize_unit("Sachet") == "saset"
    assert normalize_unit(None) is None


def test_unrecognized_unit_not_double_flagged_as_mismatch():
    issues = _issues(unit="s")
    assert Issue.UNIT_UNRECOGNIZED in issues
    assert Issue.UNIT_MISMATCH not in issues


def test_canonicalize_units_uses_catalog_spelling_only_for_synonyms():
    from api.validation import canonicalize_units

    catalog = [CatalogItem(id="kopi", name="Kapal Api", unit="sachet"),
               CatalogItem(id="mie", name="Indomie", unit="bungkus")]
    items = [_item(product_id="kopi", raw_unit="SST"), _item(product_id="mie", raw_unit="DUS"),
             _item(product_id=None, raw_unit="BKS")]
    out = canonicalize_units(items, catalog)
    assert [i.raw_unit for i in out] == ["sachet", "DUS", "BKS"]
    assert [i.raw_unit_original for i in out] == ["SST", "DUS", "BKS"]
