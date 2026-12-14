"""
tests/test_pipeline.py
----------------------
End-to-end verification of Step 2 (Data loading + NLP pipeline + SQLite cache + Evaluation).
"""

import sys
from pathlib import Path

# Ensure project root is on sys.path when invoked directly or via pytest
PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.evaluation import evaluate_models
from backend.nlp_pipeline import (
    analyze_single_review,
    analyze_vader,
    compute_app_summaries,
    compute_ranking,
    detect_aspects_in_clause,
    preprocess_text_steps,
    run_or_load_pipeline,
    split_into_clauses,
)
from data.load_data import LABELED_SAMPLE_CSV, clean_review_text, load_and_clean_reviews


def test_cleaning_and_preprocessing():
    raw = "Amazing biryani!! 🍕🔥 Check https://example.com/deal   now!  "
    cleaned = clean_review_text(raw)
    assert "http" not in cleaned
    assert "🍕" not in cleaned
    assert "  " not in cleaned

    steps = preprocess_text_steps("The riders were arriving late with cold meals.")
    assert "rider" in steps["lemmatized"]
    assert "the" not in steps["without_stopwords"]


def test_mixed_clause_aspect_detection():
    text = "food was great but delivery was late"
    clauses = split_into_clauses(text)
    assert len(clauses) == 2
    assert "food_quality" in detect_aspects_in_clause(clauses[0])
    assert "delivery_time" in detect_aspects_in_clause(clauses[1])


def test_vader_thresholds():
    assert analyze_vader("Fantastic food and super fast rider!")["label"] == "positive"
    assert analyze_vader("Terrible delay and awful cold food!")["label"] == "negative"


def test_full_pipeline_and_cache():
    reviews_df, aspects_df, meta = run_or_load_pipeline()
    assert len(reviews_df) == 2000
    assert set(reviews_df["app_name"].unique()) == {
        "Swiggy",
        "Blinkit",
        "Zomato",
        "Zepto",
        "BigBasket",
        "EatSure",
        "EatClub",
        "Domino's",
        "Magicpin",
        "JioMart",
    }
    assert meta["is_sample_data"] is True
    assert len(aspects_df) > 0
    assert LABELED_SAMPLE_CSV.exists()

    # Second call must load instantaneously from SQLite cache
    _, _, meta2 = run_or_load_pipeline()
    assert meta2["loaded_from_cache"] is True

    summaries = compute_app_summaries(reviews_df)
    assert len(summaries) == 10

    ranking = compute_ranking(reviews_df, aspects_df)
    assert len(ranking) == 10
    assert ranking[0]["rank"] == 1
    assert "Ranks #1" in ranking[0]["reason"]

    eval_result = evaluate_models()
    assert eval_result["total_sample_rows"] >= 400
    assert eval_result["evaluation_source"] == "human_labels"
    assert "vader" in eval_result and "huggingface" in eval_result
    assert len(eval_result["vader"]["confusion_matrix"]) == 3

    live = analyze_single_review("Food was delicious and fresh, but the delivery rider arrived late.")
    feature_names = {f["feature"] for f in live["detected_features"]}
    assert "food_quality" in feature_names
    assert "delivery_time" in feature_names
    print("\nPipeline summary:")
    print(f"  Model used: {meta['hf_model_name']}")
    print(f"  Total cleaned reviews: {len(reviews_df)}")
    print(f"  Aspect mentions extracted: {len(aspects_df)}")
    print("  Top ranked app:", ranking[0]["app_name"], "Score:", ranking[0]["final_score"])
    print("  Reason:", ranking[0]["reason"])


if __name__ == "__main__":
    test_cleaning_and_preprocessing()
    test_mixed_clause_aspect_detection()
    test_vader_thresholds()
    test_full_pipeline_and_cache()
    print("ALL PIPELINE CHECKS PASSED!")
