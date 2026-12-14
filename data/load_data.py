"""
data/load_data.py
-----------------
Loads, cleans, and prepares food-delivery app review data for AppSense.

If no dataset CSV is provided at `data/reviews.csv`, this script generates a
realistic SAMPLE dataset (10 apps x 200 reviews = 2,000 reviews) containing
positive, negative, neutral, mixed-opinion, sarcasm, and negation reviews.
It also creates `data/labeled_sample.csv` with 200 reviews and an empty
`human_label` column for manual labeling and model evaluation.
"""

from __future__ import annotations

import hashlib
import json
import random
import re
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

# Paths relative to the project root
PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = PROJECT_ROOT / "data"
DEFAULT_REVIEWS_CSV = DATA_DIR / "reviews.csv"
LABELED_SAMPLE_CSV = DATA_DIR / "labeled_sample.csv"
DATASET_META_JSON = DATA_DIR / "dataset_meta.json"

# Standard columns expected in a food delivery review CSV
REQUIRED_COLUMNS = ["app_name", "review_text", "rating", "date"]
OPTIONAL_METADATA_COLUMNS = ["city", "order_type"]


def normalize_uploaded_dataframe(raw_df: pd.DataFrame) -> pd.DataFrame:
    """
    Normalize a user-uploaded food delivery review CSV DataFrame:
      - Require `app_name` and `review_text`
      - Fill optional `rating` (default 3) and optional `date` (default today)
      - Preserve optional `city` and `order_type` only when present in the CSV
        (never invent values if missing)
    """
    df = raw_df.copy()
    df.columns = [str(c).strip() for c in df.columns]

    missing = [c for c in ("app_name", "review_text") if c not in df.columns]
    if missing:
        raise ValueError(
            f"Food delivery CSV is missing required column(s): {missing}. "
            "Required: app_name, review_text. Optional: rating, date, city, order_type."
        )

    if "rating" not in df.columns:
        df["rating"] = 3
    if "date" not in df.columns:
        df["date"] = date.today().isoformat()

    cols = ["app_name", "review_text", "rating", "date"]
    for opt in OPTIONAL_METADATA_COLUMNS:
        if opt in df.columns:
            df[opt] = df[opt].fillna("").astype(str).str.strip()
            cols.append(opt)

    return df[cols].copy()

# Regex patterns for cleaning review text
URL_PATTERN = re.compile(r"https?://\S+|www\.\S+", flags=re.IGNORECASE)
# Broad Unicode emoji & symbol range so emojis are cleanly stripped
EMOJI_PATTERN = re.compile(
    "["
    "\U0001F600-\U0001F64F"  # emoticons
    "\U0001F300-\U0001F5FF"  # symbols & pictographs
    "\U0001F680-\U0001F6FF"  # transport & map symbols
    "\U0001F700-\U0001F77F"
    "\U0001F780-\U0001F7FF"
    "\U0001F800-\U0001F8FF"
    "\U0001F900-\U0001F9FF"  # supplemental symbols
    "\U0001FA00-\U0001FAFF"
    "\U00002702-\U000027B0"
    "\U000024C2-\U0001F251"
    "]+",
    flags=re.UNICODE,
)
WHITESPACE_PATTERN = re.compile(r"\s+")


def _sha256_file(path: Path) -> str:
    """Return the SHA-256 hex digest of a file so we know if the user replaced it."""
    hasher = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            hasher.update(chunk)
    return hasher.hexdigest()


def is_sample_dataset(csv_path: Path = DEFAULT_REVIEWS_CSV) -> bool:
    """
    Check whether the active CSV is our auto-generated SAMPLE DATA.
    If the user replaces `data/reviews.csv` with their own file, its SHA-256
    will differ from the generated hash and this returns False.
    """
    if not csv_path.exists() or not DATASET_META_JSON.exists():
        return False
    try:
        meta = json.loads(DATASET_META_JSON.read_text(encoding="utf-8"))
        if not meta.get("is_sample", False):
            return False
        return meta.get("generated_sha256") == _sha256_file(csv_path)
    except (OSError, json.JSONDecodeError):
        return False


def clean_review_text(text: str) -> str:
    """
    Clean a single review string for NLP analysis:
      1. Strip URLs (http/https/www)
      2. Strip emojis
      3. Normalize repeated whitespace into single spaces
    Note: We keep punctuation and casing here so VADER and transformer models
    can still use capitalization/exclamation signals; lowercasing and lemmatization
    happen in the preprocessing helper inside `backend/nlp_pipeline.py`.
    """
    if not isinstance(text, str):
        return ""
    cleaned = URL_PATTERN.sub(" ", text)
    cleaned = EMOJI_PATTERN.sub(" ", cleaned)
    cleaned = WHITESPACE_PATTERN.sub(" ", cleaned).strip()
    return cleaned


def generate_sample_reviews(
    output_path: Path = DEFAULT_REVIEWS_CSV,
    reviews_per_app: int = 200,
    seed: int = 42,
) -> pd.DataFrame:
    """
    Generate a realistic sample dataset for 10 Indian food/grocery delivery apps:
    Swiggy, Blinkit, Zomato, Zepto, BigBasket, EatSure, EatClub, Domino's,
    Magicpin, and JioMart.

    Each app gets `reviews_per_app` (default 200) reviews spanning 8 months,
    intentionally mixing:
      - Clear positive & negative reviews
      - Neutral / ordinary reviews
      - Mixed-opinion reviews (e.g. great food, late delivery)
      - Sarcastic reviews (to test where simple sentiment models fail)
      - Negation reviews (e.g. "not bad at all", "not worth the price")
    """
    rng = random.Random(seed)
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    # Templates organized by sentiment/challenge category.
    # `{app}` is replaced by the app name, and `{noise}` optionally adds a URL/emoji
    # so the cleaning step has real artifacts to strip.
    positive_templates = [
        "Ordered lunch via {app} and the delivery arrived 10 minutes early with piping hot food.",
        "{app} rider was super polite and the packaging kept the biryani fresh and spill-free.",
        "Really smooth app experience on {app}, payment went through instantly without any glitch.",
        "Customer support on {app} resolved my missing drink issue in two minutes with an instant refund.",
        "Great discount offer on {app} today, the meal portion was generous and very tasty.",
        "Fast delivery and fresh groceries every single time I order from {app}.",
        "The interface on {app} is clean and easy to use, and rider tracking is accurate.",
        "Super cheap prices with the festival coupon on {app}, definitely worth ordering again.",
        "Food quality from {app} was restaurant-grade, still warm and crispy when it arrived.",
        "{app} delivery partner followed instructions carefully and delivered right on time.",
        "Best customer support response I have seen; agent issued a full refund immediately.",
        "Everything in my {app} order was fresh, well packed, and delivered under 15 minutes.",
    ]

    negative_templates = [
        "Terrible delay on {app}, the rider arrived 50 minutes late and the food was stone cold.",
        "{app} app keeps crashing on the payment screen after the latest update, very frustrating bug.",
        "Customer support on {app} is useless; the chat bot closed my complaint with zero refund.",
        "Way too expensive now with hidden delivery charges and platform fees on {app}.",
        "Stale food and crushed packaging from {app}, portion size was tiny for the high price.",
        "Login keeps failing on {app} and the interface lags badly on checkout.",
        "Rider canceled my {app} order after waiting 45 minutes and support offered no help.",
        "Prices on {app} are way more costly than buying directly, plus heavy surge fees.",
        "Worst taste and soggy fries because the {app} delivery took over an hour.",
        "Support agent never responded to my complaint about spoiled items in my {app} order.",
        "Frequent app glitches on {app} double-charged my card and the refund took a week.",
        "Very slow delivery partner and cold pizza; completely ruined dinner thanks to {app}.",
    ]

    neutral_templates = [
        "Ordered dinner from {app} on Tuesday; delivery took around 35 minutes and food was okay.",
        "My {app} order arrived as expected, nothing extraordinary about the taste or packaging.",
        "Used {app} for evening snacks; prices are standard and the app worked fine.",
        "Average experience with {app} today, rider came on time and items were intact.",
        "Placed a regular grocery order on {app}, took half an hour and everything was fine.",
        "The {app} interface is decent and support answered my basic question after a short wait.",
    ]

    mixed_templates = [
        "Food was fresh and tasted amazing, but the {app} delivery arrived 40 minutes late.",
        "Super fast delivery from {app} in 12 minutes, however the extra fees make it expensive.",
        "The {app} app interface is smooth and easy, though customer support took hours to reply.",
        "Great discount on {app} and cheap total bill, but the packaging leaked inside the bag.",
        "Tasty burger and generous portion, yet the {app} app crashed twice during payment.",
        "Rider was polite and fast, unfortunately the food quality was cold and a bit stale.",
        "Customer support refunded the missing item quickly, even though delivery was very slow.",
        "Prices on {app} are reasonable, however the latest update introduced an annoying login bug.",
    ]

    sarcasm_templates = [
        "Oh great, ice cold noodles after waiting 90 minutes on {app}, truly five star service!",
        "Love how {app} crashes right at checkout every Friday night, best app update ever!",
        "Thanks {app} for charging extra platform fees just to deliver squished, stale food.",
        "Amazing customer support on {app}—told me sorry for my missing meal and closed the chat!",
        "Brilliant {app} delivery speed, ordered lunch and got it just in time for dinner.",
    ]

    negation_templates = [
        "The {app} delivery was not bad at all, actually arrived five minutes ahead of schedule.",
        "I would not say {app} is cheap, though the food quality was not disappointing either.",
        "Customer support on {app} was not helpful at all and did not process my refund.",
        "The app did not crash this time, and the taste was definitely not stale.",
        "Prices on {app} are not too costly with offers, but delivery was not fast enough.",
    ]

    noise_suffixes = [
        "",
        "",
        "",
        "",
        " 🍕👍",
        " 😡💢",
        " https://example.com/promo",
        " Check details at www.fooddeals.test/order!",
    ]

    # Natural context phrases so each generated review is unique without looking robotic
    context_items = [
        "biryani", "masala dosa", "paneer wrap", "pizza", "groceries",
        "cold coffee", "fresh vegetables", "momos", "noodles", "ice cream",
        "breakfast combo", "lunch thali", "evening snacks", "milk and bread",
        "fruit basket", "burger meal", "fried rice", "pasta",
    ]
    context_moments = [
        "",
        "Ordered on a busy Friday night.",
        "Ordered during lunch hour.",
        "Weekend family order.",
        "Late night craving order.",
        "Rainy evening order.",
        "Quick office break order.",
        "Sunday morning order.",
        "Midweek dinner order.",
        "First time ordering this month.",
    ]

    # App-specific weights: (pos, neg, neu, mixed, sarcasm, negation)
    # This gives each app realistic strengths & weaknesses so comparisons are meaningful.
    app_profiles = {
        "Swiggy":    (0.48, 0.16, 0.12, 0.14, 0.04, 0.06),
        "Blinkit":   (0.45, 0.17, 0.13, 0.15, 0.04, 0.06),
        "EatSure":   (0.42, 0.20, 0.13, 0.15, 0.04, 0.06),
        "Zomato":    (0.38, 0.24, 0.12, 0.16, 0.05, 0.05),
        "EatClub":   (0.36, 0.25, 0.14, 0.15, 0.05, 0.05),
        "Domino's":  (0.34, 0.27, 0.13, 0.16, 0.05, 0.05),
        "Zepto":     (0.30, 0.32, 0.12, 0.15, 0.06, 0.05),
        "Magicpin":  (0.28, 0.33, 0.14, 0.15, 0.05, 0.05),
        "BigBasket": (0.25, 0.36, 0.14, 0.15, 0.05, 0.05),
        "JioMart":   (0.22, 0.40, 0.14, 0.14, 0.05, 0.05),
    }

    category_pools = [
        ("pos", positive_templates, (4, 5)),
        ("neg", negative_templates, (1, 2)),
        ("neu", neutral_templates, (3, 3)),
        ("mixed", mixed_templates, (2, 4)),
        ("sarcasm", sarcasm_templates, (1, 2)),
        ("negation", negation_templates, (2, 4)),
    ]

    # Spread dates across 8 months (2026-04-01 to 2026-11-30)
    start_date = date(2026, 4, 1)
    total_days = 243

    rows = []
    for app_name, weights in app_profiles.items():
        seen_for_app: set[str] = set()
        for idx in range(reviews_per_app):
            chosen_idx = rng.choices(range(len(category_pools)), weights=weights, k=1)[0]
            cat_name, templates, (r_min, r_max) = category_pools[chosen_idx]

            # Try natural combinations until unique for this app
            for attempt in range(25):
                base_text = rng.choice(templates).format(app=app_name)
                moment = rng.choice(context_moments)
                item = rng.choice(context_items)
                if attempt == 0 and moment:
                    candidate = f"{base_text} {moment}"
                elif attempt < 15:
                    candidate = f"{base_text} Ordered {item}. {moment}".strip()
                else:
                    candidate = f"{base_text} Ordered {item} (order #{idx + 1})."

                cleaned_key = clean_review_text(candidate).lower()
                if cleaned_key not in seen_for_app:
                    seen_for_app.add(cleaned_key)
                    review_text = candidate + rng.choice(noise_suffixes)
                    break

            # Star ratings correlate imperfectly with sentiment (realistic noise!)
            rating = rng.randint(r_min, r_max)
            if cat_name == "pos" and rng.random() < 0.08:
                rating = 3  # occasional harsh rater
            elif cat_name == "neg" and rng.random() < 0.08:
                rating = 3  # occasional lenient rater

            review_date = start_date + timedelta(days=rng.randint(0, total_days))
            rows.append(
                {
                    "app_name": app_name,
                    "review_text": review_text,
                    "rating": rating,
                    "date": review_date.isoformat(),
                }
            )

    rng.shuffle(rows)
    df = pd.DataFrame(rows, columns=REQUIRED_COLUMNS)
    df.to_csv(output_path, index=False, encoding="utf-8")

    meta = {
        "is_sample": True,
        "generated_sha256": _sha256_file(output_path),
        "apps": list(app_profiles.keys()),
        "reviews_per_app": reviews_per_app,
    }
    DATASET_META_JSON.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return df


def load_and_clean_reviews(
    csv_path: Path = DEFAULT_REVIEWS_CSV,
    min_words: int = 5,
) -> tuple[pd.DataFrame, dict]:
    """
    Load reviews from `csv_path` (generating sample data if missing) and clean them.

    Cleaning steps:
      1. Preserve original text in `original_text`.
      2. Strip URLs and emojis, and normalize whitespace into `cleaned_text`.
      3. Drop empty rows and reviews shorter than `min_words` words.
      4. Drop duplicate reviews per app (based on lowercased cleaned_text).
      5. Parse and validate `rating` (1-5) and `date` (YYYY-MM-DD).

    Returns:
      (cleaned_df, stats_dict)
    """
    if not csv_path.exists():
        generate_sample_reviews(output_path=csv_path)

    raw_df = pd.read_csv(csv_path, encoding="utf-8")
    raw_df = normalize_uploaded_dataframe(raw_df)

    raw_count = len(raw_df)
    df = raw_df.copy()

    # Keep original text untouched for display in the UI
    df["original_text"] = df["review_text"].fillna("").astype(str)
    df["app_name"] = df["app_name"].fillna("").astype(str).str.strip()

    # Drop rows with missing app name or empty review text
    df = df[(df["app_name"] != "") & (df["original_text"].str.strip() != "")].copy()

    # Clean text for NLP models
    df["cleaned_text"] = df["original_text"].apply(clean_review_text)

    # Remove very short reviews (< 5 words)
    df["word_count"] = df["cleaned_text"].apply(lambda s: len(s.split()))
    short_removed = int((df["word_count"] < min_words).sum())
    df = df[df["word_count"] >= min_words].copy()

    # Remove duplicates per app (case-insensitive on cleaned text)
    df["_dedup_key"] = df["app_name"].str.lower() + "||" + df["cleaned_text"].str.lower()
    before_dedup = len(df)
    df = df.drop_duplicates(subset=["_dedup_key"]).drop(columns=["_dedup_key"])
    duplicates_removed = before_dedup - len(df)

    # Normalize rating to integer 1..5
    df["rating"] = pd.to_numeric(df["rating"], errors="coerce").fillna(3).clip(1, 5).astype(int)

    # Normalize date to YYYY-MM-DD
    parsed_dates = pd.to_datetime(df["date"], errors="coerce")
    df = df[parsed_dates.notna()].copy()
    df["date"] = parsed_dates.loc[df.index].dt.strftime("%Y-%m-%d")

    df = df.reset_index(drop=True)
    df["review_id"] = df.index + 1

    stats = {
        "raw_count": raw_count,
        "cleaned_count": len(df),
        "short_or_empty_removed": raw_count - before_dedup + short_removed,
        "duplicates_removed": duplicates_removed,
        "is_sample_data": is_sample_dataset(csv_path),
    }
    return df, stats


def create_labeled_sample(
    df: pd.DataFrame,
    output_path: Path = LABELED_SAMPLE_CSV,
    sample_size: int = 400,
    seed: int = 42,
) -> Path:
    """
    Create `data/labeled_sample.csv` with 200 stratified reviews across apps
    and an empty `human_label` column (`positive`, `neutral`, or `negative`)
    for the student to label manually and use for model evaluation.

    If `labeled_sample.csv` already exists, we do NOT overwrite it so manual
    human labels are never lost!
    """
    if output_path.exists():
        return output_path

    if len(df) == 0:
        raise ValueError("Cannot create labeled_sample.csv from an empty dataframe.")

    apps = sorted(df["app_name"].unique())
    per_app = max(1, sample_size // len(apps))

    chunks = []
    for app in apps:
        app_df = df[df["app_name"] == app]
        take = min(per_app, len(app_df))
        chunks.append(app_df.sample(n=take, random_state=seed))

    sampled = pd.concat(chunks, ignore_index=True)

    # Top up if total < sample_size due to integer division or small app counts
    if len(sampled) < min(sample_size, len(df)):
        remaining = df[~df["review_id"].isin(sampled["review_id"])]
        needed = min(sample_size - len(sampled), len(remaining))
        if needed > 0:
            sampled = pd.concat(
                [sampled, remaining.sample(n=needed, random_state=seed)],
                ignore_index=True,
            )

    sampled = sampled.head(sample_size).copy()
    export_df = pd.DataFrame(
        {
            "review_id": sampled["review_id"],
            "app_name": sampled["app_name"],
            "review_text": sampled["original_text"],
            "cleaned_text": sampled["cleaned_text"],
            "rating": sampled["rating"],
            "date": sampled["date"],
            "human_label": "",  # Student fills: positive / neutral / negative
        }
    )
    export_df.to_csv(output_path, index=False, encoding="utf-8")
    return output_path


if __name__ == "__main__":
    cleaned_df, clean_stats = load_and_clean_reviews()
    sample_path = create_labeled_sample(cleaned_df)
    print("Cleaning summary:", clean_stats)
    print("Apps breakdown:")
    print(cleaned_df["app_name"].value_counts())
    print(f"Labeled sample ready at: {sample_path} ({len(pd.read_csv(sample_path))} rows)")
