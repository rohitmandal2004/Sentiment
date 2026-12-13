"""
tests/test_aspects_stage3.py
----------------------------
Tests for Stage 3 Dynamic Aspect Discovery:
- Sentence splitting and contrast-clause splitting (`but`, `however`, `par`, `lekin`)
- spaCy noun phrase / noun candidate extraction with stop-list + frequency filtering
- MiniLM embedding + Agglomerative clustering named by most frequent member
- Editable domain presets (`food_delivery`, `smartphones`) merged with discovered aspects
- Partial rerun on PUT /datasets/{id}/aspects (rename, merge, delete affects ONLY targeted aspects)
- Live FastAPI GET & PUT /datasets/default/aspects integration test
"""

from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import patch

import pandas as pd
from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.aspects.discovery import (
    apply_aspect_edits,
    cluster_candidates,
    discover_and_merge_aspects,
    extract_aspect_candidates,
    load_dataset_aspects,
    load_domain_preset,
    save_dataset_aspects,
    score_dataset_aspects,
    split_contrast_clauses,
    split_sentences,
)
from backend.database import get_connection
from backend.main import app


class StubEngine:
    """Fast deterministic sentiment stub for isolated aspect-scoring unit tests."""

    def predict(self, texts: list[str], use_cache: bool = True, job_budget=None):
        out = []
        for t in texts:
            low = t.lower()
            if any(w in low for w in ["great", "fast", "amazing", "crisp", "good"]):
                out.append({"label": "positive", "raw_label": "positive", "score": 0.85, "confidence": 0.9, "uncertain": False})
            elif any(w in low for w in ["late", "bad", "drain", "cold", "blurry"]):
                out.append({"label": "negative", "raw_label": "negative", "score": -0.8, "confidence": 0.88, "uncertain": False})
            else:
                out.append({"label": "neutral", "raw_label": "neutral", "score": 0.0, "confidence": 0.7, "uncertain": False})
        return out


def test_contrast_clause_splitting_english_and_hinglish():
    s1 = "Food was great but delivery was late."
    c1 = split_contrast_clauses(s1)
    assert len(c1) == 2
    assert "food was great" in c1[0].lower()
    assert "delivery was late" in c1[1].lower()

    s2 = "Camera bahut acchi hai lekin battery drain fast hoti hai, par display smooth hai."
    c2 = split_contrast_clauses(s2)
    assert len(c2) == 3

    sents = split_sentences("Great meal. Delivery arrived late! Packaging leaked.")
    assert len(sents) == 3


def test_spacy_candidate_extraction_and_clustering_food_delivery():
    food_reviews = [
        "Biryani taste was amazing and delivery speed was fast.",
        "The delivery time during rain is slow, though food quality is fresh.",
        "Packaging leaked inside the bag, lekin rider behaviour polite tha.",
        "Payment glitch in checkout app and hidden surge fees cost extra.",
        "Pizza packaging sealed properly and taste was delicious.",
        "Delivery speed improved, par customer support refund took forever.",
        "Fresh biryani portion size and crisp packaging for dinner.",
        "App crashed twice at payment and surge fee was costly.",
    ]
    preset = load_domain_preset("food_delivery")
    assert "delivery_time" in preset["seed_aspects"]
    assert "food_quality" in preset["seed_aspects"]

    counts = extract_aspect_candidates(
        food_reviews,
        stop_words=set(preset["stop_words"]),
        min_freq=2,
        max_candidates=30,
    )
    assert len(counts) > 0
    assert "dinner" not in counts  # filtered by food_delivery stop-list

    clusters = cluster_candidates(counts)
    assert len(clusters) >= 2
    for cl in clusters:
        assert cl["name"] == cl["members"][0]

    merged = discover_and_merge_aspects(food_reviews, domain="food_delivery")
    names = {a["aspect_name"] for a in merged}
    assert {"delivery_time", "food_quality", "packaging"} <= names


def test_partial_rerun_only_affects_edited_aspects(tmp_path):
    db_file = tmp_path / "stage3_partial.db"
    ds_id = "test_ds"
    df = pd.DataFrame(
        [
            {"id": 1, "app_name": "Swiggy", "cleaned_text": "Food was great but delivery was late."},
            {"id": 2, "app_name": "Swiggy", "cleaned_text": "Packaging leaked inside the bag and price was costly."},
            {"id": 3, "app_name": "Zomato", "cleaned_text": "Delivery rider arrived fast and food was hot."},
        ]
    )

    aspects = [
        {"aspect_name": "delivery", "members": ["delivery", "rider"], "examples": [], "mention_count": 2, "source": "seed"},
        {"aspect_name": "food quality", "members": ["food"], "examples": [], "mention_count": 2, "source": "seed"},
        {"aspect_name": "packaging", "members": ["packaging", "bag"], "examples": [], "mention_count": 1, "source": "discovered"},
        {"aspect_name": "price", "members": ["price", "costly"], "examples": [], "mention_count": 1, "source": "seed"},
    ]
    save_dataset_aspects(ds_id, aspects, db_path=db_file)

    stub = StubEngine()
    initial = score_dataset_aspects(ds_id, df, aspects, engine=stub, db_path=db_file)
    assert initial["clauses_scored"] >= 5

    # Now rename 'packaging' -> 'box packaging' and delete 'price'; 'delivery' & 'food quality' MUST NOT rerun!
    called_texts: list[str] = []
    orig_predict = stub.predict

    def spy_predict(texts, **kwargs):
        called_texts.extend(texts)
        return orig_predict(texts, **kwargs)

    with patch.object(stub, "predict", side_effect=spy_predict):
        res = apply_aspect_edits(
            dataset_id=ds_id,
            reviews_df=df,
            renames={"packaging": "box packaging"},
            deletes=["price"],
            engine=stub,
            db_path=db_file,
        )

    assert res["deleted"] == ["packaging", "price"]
    assert res["affected_rerun"] == ["box packaging"]
    # Only the packaging sentence should have been rescored — NOT delivery/food sentences
    assert len(called_texts) == 1
    assert "packaging" in called_texts[0].lower()

    remaining_names = {a["aspect_name"] for a in load_dataset_aspects(ds_id, db_path=db_file)}
    assert "box packaging" in remaining_names
    assert "price" not in remaining_names
    assert "delivery" in remaining_names

    with get_connection(db_file) as conn:
        rows = conn.execute(
            "SELECT DISTINCT aspect FROM dataset_aspect_sentiments WHERE dataset_id = ?",
            (ds_id,),
        ).fetchall()
    scored_aspects = {r["aspect"] for r in rows}
    assert "price" not in scored_aspects
    assert {"delivery", "food quality", "box packaging"} <= scored_aspects


def test_datasets_aspects_get_and_put_endpoints():
    with TestClient(app) as client:
        res_get = client.get("/datasets/default/aspects?domain=food_delivery")
        assert res_get.status_code == 200
        body = res_get.json()
        assert body["dataset_id"] == "default"
        assert len(body["aspects"]) >= 5

        first_names = [a["aspect_name"] for a in body["aspects"]]
        assert "delivery_time" in first_names
        assert "food_quality" in first_names
        assert len(first_names) == 9

        # Rename 'delivery_time' temporarily then restore cleanly
        res_put = client.put(
            "/datasets/default/aspects",
            json={"renames": {"delivery_time": "delivery speed"}},
        )
        assert res_put.status_code == 200
        put_body = res_put.json()
        assert "delivery speed" in put_body["affected_rerun"]
        updated_names = {a["aspect_name"] for a in put_body["aspects"]}
        assert "delivery speed" in updated_names

        # Restore original name cleanly so default DB stays tidy
        res_restore = client.put(
            "/datasets/default/aspects",
            json={"renames": {"delivery speed": "delivery_time"}},
        )
        assert res_restore.status_code == 200
