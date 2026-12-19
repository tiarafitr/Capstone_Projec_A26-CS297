"""Validation rules for extracted receipt items.

The AI service never changes stock. These rules only *flag* items that need a
human check before the backend records stock-in. Flags are additive fields on
the response, so existing consumers of Kontrak API FS-AE v1.0 keep working.
"""

from typing import Optional

from api.schemas import CatalogItem, ScannedItem

LOW_CONFIDENCE_THRESHOLD = 0.7

# Unit spellings commonly found on Indonesian wholesale receipts -> canonical unit.
UNIT_SYNONYMS = {
    "kg": "kg",
    "kilo": "kg",
    "kilogram": "kg",
    "g": "gram",
    "gr": "gram",
    "gram": "gram",
    "ons": "ons",
    "l": "liter",
    "lt": "liter",
    "ltr": "liter",
    "liter": "liter",
    "btl": "botol",
    "botol": "botol",
    "bks": "bungkus",
    "bk": "bungkus",
    "bungkus": "bungkus",
    "sst": "saset",
    "sachet": "saset",
    "saset": "saset",
    "pcs": "pcs",
    "pc": "pcs",
    "buah": "pcs",
    "bh": "pcs",
    "cup": "cup",
    "gelas": "cup",
    "dus": "dus",
    "box": "dus",
    "karton": "karton",
    "ctn": "karton",
    "krt": "karton",
    "renceng": "renceng",
    "rcg": "renceng",
    "rtg": "renceng",
    "lusin": "lusin",
    "lsn": "lusin",
    "pak": "pak",
    "pack": "pak",
    "pouch": "pouch",
    "pch": "pouch",
    "karung": "karung",
    "krg": "karung",
    "sak": "karung",
    "bal": "bal",
    "peti": "peti",
}

# Package units that hold several stock units (conversion per product: ae_model/data/satuan_dan_kemasan.csv).
PACKAGE_UNITS = {"dus", "karton", "renceng", "lusin", "pak", "karung", "bal", "peti"}

KNOWN_UNITS = set(UNIT_SYNONYMS.values())


class Issue:
    # Names aligned with backend/src/lib/matcher.js where the meaning is the same.
    NAME_UNREADABLE = "NAME_UNREADABLE"
    QUANTITY_UNREADABLE = "QUANTITY_UNREADABLE"
    QUANTITY_INVALID = "QUANTITY_INVALID"
    QUANTITY_NOT_INTEGER = "QUANTITY_NOT_INTEGER"
    NO_MATCH = "NO_MATCH"
    LOW_CONFIDENCE = "LOW_CONFIDENCE"
    UNIT_MISMATCH = "UNIT_MISMATCH"
    UNIT_CONVERSION_NEEDED = "UNIT_CONVERSION_NEEDED"
    DUPLICATE_PRODUCT = "DUPLICATE_PRODUCT"
    UNIT_UNRECOGNIZED = "UNIT_UNRECOGNIZED"


class ReceiptWarning:
    TOTAL_MISSING = "TOTAL_MISSING"
    POSSIBLY_CROPPED = "POSSIBLY_CROPPED"
    BLURRY = "BLURRY"


def normalize_unit(unit: Optional[str]) -> Optional[str]:
    if not unit:
        return None
    key = unit.strip().casefold().rstrip(".")
    return UNIT_SYNONYMS.get(key, key)


def validate_item(item: ScannedItem, catalog_by_id: dict[str, CatalogItem]) -> list[str]:
    """Return the list of issue codes for a single matched item."""
    issues: list[str] = []

    if not (item.raw_name or "").strip():
        issues.append(Issue.NAME_UNREADABLE)

    unit = normalize_unit(item.raw_unit)
    if item.raw_quantity is None:
        issues.append(Issue.QUANTITY_UNREADABLE)
    elif item.raw_quantity <= 0:
        issues.append(Issue.QUANTITY_INVALID)
    elif not float(item.raw_quantity).is_integer():
        # Backend stores stock quantities as integers (stock_movements.quantity integer),
        # so e.g. 2.5 kg must be decided by a human.
        issues.append(Issue.QUANTITY_NOT_INTEGER)

    if item.product_id is None:
        issues.append(Issue.NO_MATCH)

    if item.ai_confidence is not None and item.ai_confidence < LOW_CONFIDENCE_THRESHOLD:
        issues.append(Issue.LOW_CONFIDENCE)

    if unit and unit not in KNOWN_UNITS:
        issues.append(Issue.UNIT_UNRECOGNIZED)

    catalog_entry = catalog_by_id.get(item.product_id) if item.product_id else None
    catalog_unit = normalize_unit(catalog_entry.unit) if catalog_entry else None
    if unit in KNOWN_UNITS and catalog_unit and unit != catalog_unit:
        if unit in PACKAGE_UNITS:
            issues.append(Issue.UNIT_CONVERSION_NEEDED)
        else:
            issues.append(Issue.UNIT_MISMATCH)

    return issues


def validate_items(items: list[ScannedItem], catalog: list[CatalogItem]) -> list[ScannedItem]:
    """Attach issue codes to every item, including repeated products on one receipt."""
    catalog_by_id = {entry.id: entry for entry in catalog}
    seen_products: dict[str, int] = {}
    for item in items:
        if item.product_id:
            seen_products[item.product_id] = seen_products.get(item.product_id, 0) + 1

    validated: list[ScannedItem] = []
    for item in items:
        issues = validate_item(item, catalog_by_id)
        if item.product_id and seen_products[item.product_id] > 1:
            issues.append(Issue.DUPLICATE_PRODUCT)
        validated.append(item.model_copy(update={"issues": issues}))
    return validated


def receipt_warnings(receipt, quality) -> list[str]:
    """Receipt-level checks that do not rely on the model's own quality judgement."""
    warnings: list[str] = []
    if receipt is None or receipt.total_amount is None:
        warnings.append(ReceiptWarning.TOTAL_MISSING)
    if quality is not None and quality.is_cropped:
        warnings.append(ReceiptWarning.POSSIBLY_CROPPED)
    if quality is not None and quality.is_blurry:
        warnings.append(ReceiptWarning.BLURRY)
    return warnings


def canonicalize_units(items: list[ScannedItem], catalog: list[CatalogItem]) -> list[ScannedItem]:
    """Replace a receipt unit by the catalog spelling when both mean the same unit.

    The FS backend compares units literally (normalizeName), so "BKS" vs "bungkus" would be a
    false UNIT_MISMATCH. Only exact synonyms are rewritten; package units such as "dus" stay
    as read, because converting them needs a human decision.
    """
    catalog_by_id = {entry.id: entry for entry in catalog}
    result: list[ScannedItem] = []
    for item in items:
        update = {"raw_unit_original": item.raw_unit}
        entry = catalog_by_id.get(item.product_id) if item.product_id else None
        if entry and entry.unit and item.raw_unit:
            if normalize_unit(item.raw_unit) == normalize_unit(entry.unit):
                update["raw_unit"] = entry.unit
        result.append(item.model_copy(update=update))
    return result
