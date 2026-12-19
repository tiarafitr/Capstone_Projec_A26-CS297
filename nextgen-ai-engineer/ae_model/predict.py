"""Suggest a catalog product for receipt text; always require human review."""

import argparse
import json
from pathlib import Path

import joblib

from train import normalize


def suggest(model_path: Path, raw_name: str) -> dict:
    if not normalize(raw_name):
        return {"raw_name": raw_name, "product_id": None, "confidence": None, "status": "needs_review"}
    artifact = joblib.load(model_path)
    model = artifact["model"] if isinstance(artifact, dict) else artifact
    threshold = artifact.get("threshold", 0.7) if isinstance(artifact, dict) else 0.7
    proba = model.predict_proba([normalize(raw_name)])[0]
    best = int(proba.argmax())
    confidence = round(float(proba[best]), 4)
    product_id = str(model.classes_[best]) if confidence >= threshold else None
    return {"raw_name": raw_name, "product_id": product_id, "confidence": confidence, "status": "needs_review"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    parser.add_argument("raw_name")
    args = parser.parse_args()
    print(json.dumps(suggest(args.model, args.raw_name), ensure_ascii=False))
