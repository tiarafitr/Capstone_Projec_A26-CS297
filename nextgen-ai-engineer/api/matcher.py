"""Catalog product matcher combining exact alias lookup and trained ML model."""

from pathlib import Path
import sys
from typing import Optional

import joblib

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from ae_model.train import normalize  # noqa: E402
from api.schemas import CatalogItem  # noqa: E402

DEFAULT_MODEL_PATH = ROOT_DIR / "ae_model" / "artifacts" / "product_matcher.joblib"
# Fallback only for old artifacts that stored a bare pipeline without a tuned threshold.
FALLBACK_THRESHOLD = 0.7


class CatalogMatcher:
    """Match receipt item names to FS catalog items.

    The acceptance threshold is chosen by ae_model/train.py (cross-validation on training
    data plus unregistered names) and stored next to the model in the joblib artifact.
    """

    def __init__(self, model_path: Path = DEFAULT_MODEL_PATH, threshold: Optional[float] = None):
        self.model_path = model_path
        self._model = None
        stored_threshold = None
        if model_path.exists():
            artifact = joblib.load(model_path)
            if isinstance(artifact, dict):
                self._model = artifact["model"]
                stored_threshold = artifact.get("threshold")
            else:
                self._model = artifact
        self.threshold = float(threshold if threshold is not None else stored_threshold or FALLBACK_THRESHOLD)

    @property
    def is_loaded(self) -> bool:
        return self._model is not None

    def match(
        self, raw_name: Optional[str], catalog: list[CatalogItem]
    ) -> tuple[Optional[str], Optional[float]]:
        """Return (catalog_id, match_confidence) or (None, confidence) below threshold."""
        normalized_query = normalize(raw_name or "")
        if not normalized_query or not catalog:
            return None, None

        # 1. Exact normalized match on catalog name or aliases.
        code_to_id: dict[str, str] = {}
        for entry in catalog:
            if entry.code:
                code_to_id[entry.code.strip().upper()] = entry.id
            candidates = [entry.name, *entry.aliases]
            for candidate in candidates:
                if normalize(candidate) == normalized_query:
                    return entry.id, 1.0

        if self._model is None:
            return None, None

        # 2. Trained TF-IDF + LogisticRegression prediction mapped via product code.
        probabilities = self._model.predict_proba([normalized_query])[0]
        best_idx = int(probabilities.argmax())
        best_code = str(self._model.classes_[best_idx]).strip().upper()
        confidence = round(float(probabilities[best_idx]), 4)

        catalog_id = code_to_id.get(best_code)
        if catalog_id and confidence >= self.threshold:
            return catalog_id, confidence
        return None, confidence if catalog_id else None
