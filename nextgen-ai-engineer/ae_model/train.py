"""Train a receipt-item-to-product matcher from labelled aliases.

Input CSV columns: raw_name, product_id. Optional negatives CSV (raw_name) holds names of
products that are NOT in the catalog; they are never used as training labels, only to pick
an acceptance threshold that keeps unknown products unmatched.

Model selection (n-gram range x regularisation C) and threshold selection use only the
training split (stratified cross-validation) plus half of the negatives. The held-out test
split and the other half of the negatives are scored once, at the end.
"""

import argparse
import json
import re
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, f1_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from sklearn.pipeline import make_pipeline

NGRAM_RANGES = {"char_2_4": (2, 4), "char_3_5": (3, 5)}
C_GRID = [1, 10, 30, 100]
THRESHOLD_GRID = [round(t, 2) for t in np.arange(0.30, 0.91, 0.05)]
SEED = 42


def normalize(value: str) -> str:
    value = str(value).casefold()
    value = re.sub(r"[^\w\s]", " ", value)
    return " ".join(value.split())


def load_data(path: Path) -> pd.DataFrame:
    data = pd.read_csv(path, dtype=str)
    required = {"raw_name", "product_id"}
    missing = required - set(data.columns)
    if missing:
        raise ValueError(f"Kolom wajib belum ada: {', '.join(sorted(missing))}")
    data = data[list(required)].dropna().copy()
    data["name"] = data["raw_name"].map(normalize)
    data["product_id"] = data["product_id"].str.strip()
    data = data[(data["name"] != "") & (data["product_id"] != "")]
    conflicts = data.groupby("name")["product_id"].nunique()
    if (conflicts > 1).any():
        examples = ", ".join(conflicts[conflicts > 1].index[:5])
        raise ValueError(f"Nama barang memiliki label produk berbeda: {examples}")
    return data.drop_duplicates(["name", "product_id"]).reset_index(drop=True)


def load_negatives(path: Path | None) -> list[str]:
    if path is None or not path.exists():
        return []
    names = pd.read_csv(path, dtype=str)["raw_name"].dropna().map(normalize)
    return sorted({n for n in names if n})


def split_by_product(data: pd.DataFrame, seed: int = SEED):
    """Hold out distinct aliases for every product; never leak identical text."""
    if data["product_id"].nunique() < 2:
        raise ValueError("Perlu sedikitnya dua produk berlabel untuk melatih model.")
    counts = data.groupby("product_id")["name"].nunique()
    too_small = counts[counts < 3]
    if not too_small.empty:
        raise ValueError(
            "Setiap produk perlu minimal tiga variasi nama berbeda. "
            f"Produk belum cukup: {', '.join(too_small.index.astype(str))}"
        )
    test_indices = []
    for _, group in data.groupby("product_id", sort=True):
        test_indices.extend(group.sample(n=max(1, round(len(group) * 0.25)), random_state=seed).index)
    test = data.loc[test_indices].copy()
    train = data.drop(test_indices).copy()
    return train, test


def build_model(ngram_range: tuple[int, int], c_value: float):
    return make_pipeline(
        TfidfVectorizer(analyzer="char", ngram_range=ngram_range),
        LogisticRegression(C=c_value, max_iter=5000, random_state=SEED),
    )


def acceptance_stats(confidence, correct, neg_confidence, threshold: float) -> dict:
    accepted = confidence >= threshold
    return {
        "threshold": threshold,
        "accepted_correct_rate": round(float((accepted & correct).mean()), 4),
        "wrong_accepted": int((accepted & ~correct).sum()),
        "unregistered_accepted": int((neg_confidence >= threshold).sum()) if len(neg_confidence) else 0,
        "unregistered_total": int(len(neg_confidence)),
    }


def pick_threshold(confidence, correct, neg_confidence) -> dict:
    """Lowest threshold with zero wrong matches and zero unregistered names accepted."""
    for threshold in THRESHOLD_GRID:
        stats = acceptance_stats(confidence, correct, neg_confidence, threshold)
        if stats["wrong_accepted"] == 0 and stats["unregistered_accepted"] == 0:
            return stats
    return acceptance_stats(confidence, correct, neg_confidence, THRESHOLD_GRID[-1])


def train(data_path: Path, output_dir: Path, negatives_path: Path | None = None) -> dict:
    data = load_data(data_path)
    train_set, test_set = split_by_product(data)
    negatives = load_negatives(negatives_path)
    rng = np.random.default_rng(SEED)
    shuffled = list(rng.permutation(negatives)) if negatives else []
    neg_tune, neg_test = shuffled[: len(shuffled) // 2], shuffled[len(shuffled) // 2 :]

    n_splits = int(min(4, train_set.groupby("product_id").size().min()))
    cv = StratifiedKFold(n_splits=n_splits, shuffle=True, random_state=SEED)

    candidates = {}
    for ngram_name, ngram_range in NGRAM_RANGES.items():
        for c_value in C_GRID:
            name = f"{ngram_name}_C{c_value}"
            model = build_model(ngram_range, c_value)
            oof = cross_val_predict(model, train_set["name"], train_set["product_id"], cv=cv, method="predict_proba")
            classes = np.unique(train_set["product_id"])
            oof_correct = classes[oof.argmax(1)] == train_set["product_id"].values
            model.fit(train_set["name"], train_set["product_id"])
            neg_conf = model.predict_proba(neg_tune).max(1) if neg_tune else np.array([])
            candidates[name] = {
                "ngram_range": list(ngram_range),
                "C": c_value,
                "cv_accuracy": round(float(oof_correct.mean()), 4),
                "cv_threshold": pick_threshold(oof.max(1), oof_correct, neg_conf),
            }

    # Selection on training data only: most aliases correctly accepted, then higher threshold, then smaller C.
    winner = max(
        candidates,
        key=lambda n: (
            candidates[n]["cv_threshold"]["accepted_correct_rate"],
            candidates[n]["cv_threshold"]["threshold"],
            -candidates[n]["C"],
        ),
    )
    threshold = candidates[winner]["cv_threshold"]["threshold"]

    # One-time held-out scoring for every candidate (reported, not used for selection).
    for name, info in candidates.items():
        model = build_model(tuple(info["ngram_range"]), info["C"]).fit(train_set["name"], train_set["product_id"])
        proba = model.predict_proba(test_set["name"])
        predicted = model.classes_[proba.argmax(1)]
        correct = predicted == test_set["product_id"].values
        neg_conf = model.predict_proba(neg_test).max(1) if neg_test else np.array([])
        info["test"] = {
            "accuracy": round(float(accuracy_score(test_set["product_id"], predicted)), 4),
            "macro_f1": round(float(f1_score(test_set["product_id"], predicted, average="macro", zero_division=0)), 4),
            **acceptance_stats(proba.max(1), correct, neg_conf, info["cv_threshold"]["threshold"]),
        }
        if name == winner:
            info["test"]["per_product"] = classification_report(
                test_set["product_id"], predicted, output_dict=True, zero_division=0
            )

    best = candidates[winner]
    final_model = build_model(tuple(best["ngram_range"]), best["C"]).fit(data["name"], data["product_id"])
    output_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": final_model, "threshold": threshold, "config": winner}, output_dir / "product_matcher.joblib")

    report = {
        "source_file": str(data_path),
        "negatives_file": str(negatives_path) if negatives else None,
        "rows": len(data),
        "products": int(data["product_id"].nunique()),
        "train_rows": len(train_set),
        "test_rows": len(test_set),
        "unregistered_tune": len(neg_tune),
        "unregistered_test": len(neg_test),
        "split_method": f"Distinct normalized aliases held out per product (25%); {n_splits}-fold stratified CV on train; seed {SEED}",
        "selection": "Highest share of CV aliases accepted correctly at the lowest threshold with zero wrong matches "
                     "and zero tuning-set unregistered names accepted; test set not used for selection",
        "candidates": candidates,
        "selected": winner,
        "threshold": threshold,
        "note": "Evaluates name matching only, not reading text from photos. Aliases are dummy data.",
    }
    (output_dir / "evaluation.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("dataset", type=Path, help="CSV with raw_name and product_id")
    parser.add_argument("--negatives", type=Path, default=Path(__file__).parent / "data" / "unregistered_names.csv",
                        help="CSV with raw_name of products NOT in the catalog")
    parser.add_argument("--output", type=Path, default=Path("artifacts"))
    args = parser.parse_args()
    result = train(args.dataset, args.output, args.negatives)
    print(f"{'kandidat':16s} {'cv_acc':>6s} {'thr':>5s} {'cv_ok':>6s} | {'test_acc':>8s} {'f1':>6s} {'ok@thr':>6s} {'neg':>5s}")
    for name, info in result["candidates"].items():
        t = info["test"]
        print(f"{name:16s} {info['cv_accuracy']:6.3f} {info['cv_threshold']['threshold']:5.2f} "
              f"{info['cv_threshold']['accepted_correct_rate']:6.3f} | {t['accuracy']:8.3f} {t['macro_f1']:6.3f} "
              f"{t['accepted_correct_rate']:6.3f} {t['unregistered_accepted']:>2d}/{t['unregistered_total']}")
    print(f"terpilih: {result['selected']}  threshold: {result['threshold']}")
