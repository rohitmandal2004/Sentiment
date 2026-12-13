"""
backend/aspects/discovery.py
----------------------------
Food-Delivery Fixed Aspect Taxonomy + Optional Aspect Discovery:
  1. Primary path loads the 9 fixed food-delivery aspects (with English + Hinglish
     keywords/phrases, negation handling, and contrast splitting) from
     `config/food_delivery.json`.
  2. Optional *"Suggest new aspects"* (`suggest_new_aspects` / `discover_and_merge_aspects`)
     uses spaCy noun phrases + `all-MiniLM-L6-v2` clustering when a user clicks
     "Suggest new aspects" on the Upload/Dataset view.
  3. Supports incremental `PUT /datasets/{id}/aspects` edits (rename, merge, delete)
     that rerun sentiment ONLY for affected aspects.
"""

from __future__ import annotations

import json
import logging
import re
from collections import Counter
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import yaml
from sklearn.cluster import AgglomerativeClustering
from sklearn.feature_extraction.text import TfidfVectorizer

from backend.database import DB_PATH, get_connection, init_db
from backend.engine.sentiment_engine import SentimentEngine, get_sentiment_engine
from backend.nlp_pipeline import (
    apply_negation_adjustment,
    infer_responsible_party,
    normalize_hinglish_text,
)

logger = logging.getLogger("spicemeter.aspects")
ROOT_DIR = Path(__file__).resolve().parent.parent.parent
DEFAULT_CONFIG_PATH = ROOT_DIR / "config" / "settings.yaml"
DEFAULT_FOOD_CONFIG_PATH = ROOT_DIR / "config" / "food_delivery.json"

GENERIC_STOP_NOUNS = {
    "lot", "bit", "way", "thing", "things", "day", "days", "week", "weeks",
    "month", "months", "year", "years", "time", "times", "minute", "minutes",
    "hour", "hours", "today", "yesterday", "morning", "evening", "night",
    "people", "person", "guy", "one", "two", "review", "reviews", "star", "stars",
}

_SPACY_NLP = None
_EMBED_MODEL = None


def _load_config(config_path: Path = DEFAULT_CONFIG_PATH) -> dict[str, Any]:
    with open(config_path, "r", encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def _get_spacy_nlp(model_name: str = "en_core_web_sm"):
    global _SPACY_NLP
    if _SPACY_NLP is None:
        try:
            import spacy

            _SPACY_NLP = spacy.load(model_name, disable=["ner"])
        except Exception as exc:
            logger.warning("spaCy '%s' unavailable (%s); using regex noun fallback.", model_name, exc)
            _SPACY_NLP = False
    return _SPACY_NLP if _SPACY_NLP is not False else None


def _get_embedder(model_name: str = "all-MiniLM-L6-v2"):
    global _EMBED_MODEL
    if _EMBED_MODEL is None:
        try:
            from sentence_transformers import SentenceTransformer

            _EMBED_MODEL = SentenceTransformer(model_name)
        except Exception as exc:
            logger.warning("SentenceTransformer '%s' unavailable (%s); using TF-IDF fallback.", model_name, exc)
            _EMBED_MODEL = False
    return _EMBED_MODEL if _EMBED_MODEL is not False else None


def load_domain_preset(domain: str = "food_delivery", config_path: Path = DEFAULT_CONFIG_PATH) -> dict[str, Any]:
    """
    Load the single food-delivery domain configuration from `config/food_delivery.json`
    and convert its 9 fixed aspects into `seed_aspects`.
    """
    if domain and domain.strip().lower() != "food_delivery":
        raise ValueError("SpiceMeter supports only the 'food_delivery' domain.")

    cfg = _load_config(config_path)
    food_path = ROOT_DIR / cfg.get("aspects", {}).get("config_path", "config/food_delivery.json")
    if not food_path.exists():
        food_path = DEFAULT_FOOD_CONFIG_PATH
    if not food_path.exists():
        return {"domain": "food_delivery", "display_name": "Indian Food Delivery Apps", "seed_aspects": {}, "stop_words": []}

    raw = json.loads(food_path.read_text(encoding="utf-8"))
    seed_aspects: dict[str, list[str]] = {}
    for asp_key, asp_def in (raw.get("aspects") or {}).items():
        terms = list(dict.fromkeys([str(p) for p in asp_def.get("phrases", [])] + [str(k) for k in asp_def.get("keywords", [])]))
        seed_aspects[asp_key] = terms

    return {
        "domain": raw.get("domain", "food_delivery"),
        "display_name": raw.get("display_name", "Indian Food Delivery Apps"),
        "seed_aspects": seed_aspects,
        "stop_words": raw.get("stop_words", []),
        "contrast_words": raw.get("contrast_words", []),
    }


def get_fixed_food_aspects(
    texts: list[str],
    config_path: Path = DEFAULT_CONFIG_PATH,
) -> list[dict[str, Any]]:
    """
    Build aspect definitions strictly from the fixed 9 food-delivery aspects
    in `config/food_delivery.json` (used as the primary non-experimental path).
    """
    cfg = _load_config(config_path)
    preset = load_domain_preset("food_delivery", config_path)
    contrast_words = preset.get("contrast_words") or cfg.get("aspects", {}).get("contrast_words", [])

    fixed_list: list[dict[str, Any]] = []
    for asp_name, terms in (preset.get("seed_aspects") or {}).items():
        clean_terms = list(dict.fromkeys([t.lower().strip() for t in terms if str(t).strip()]))
        cnt, examples = _collect_examples_and_counts(texts, clean_terms, contrast_words)
        fixed_list.append(
            {
                "aspect_name": asp_name,
                "members": clean_terms,
                "examples": examples,
                "mention_count": cnt,
                "source": "fixed_taxonomy",
            }
        )
    return fixed_list


def split_sentences(text: str) -> list[str]:
    """Split review text into clean sentences."""
    cleaned = " ".join(str(text or "").strip().split())
    if not cleaned:
        return []
    parts = [s.strip() for s in re.split(r"(?<=[.!?])\s+|;\s*", cleaned) if s.strip()]
    return parts if parts else [cleaned]


def split_contrast_clauses(sentence: str, contrast_words: list[str] | None = None) -> list[str]:
    """
    Split a sentence containing opposing contrast words (`but`, `however`,
    `although`, `par`, `lekin`, ...) into separate clauses so mixed opinions
    like "food was great but delivery was late" score each aspect accurately.
    """
    if not sentence:
        return []
    words = contrast_words or ["but", "however", "although", "though", "yet", "even though", "par", "lekin", "magar"]
    escaped = "|".join(re.escape(w) for w in words)
    pattern = re.compile(rf"(?:,\s*|\s+)(?:{escaped})\s+", flags=re.IGNORECASE)
    clauses = [c.strip(" ,;") for c in pattern.split(sentence) if c.strip(" ,;")]
    return clauses if clauses else [sentence.strip()]


def extract_aspect_candidates(
    texts: list[str],
    stop_words: set[str] | None = None,
    min_freq: int = 3,
    max_candidates: int = 60,
    spacy_model: str = "en_core_web_sm",
) -> Counter[str]:
    """
    Extract noun phrases and frequent nouns using spaCy (filtered by stop-list & frequency).
    """
    stops = GENERIC_STOP_NOUNS | {w.lower() for w in (stop_words or set())}
    all_sentences: list[str] = []
    for t in texts:
        all_sentences.extend(split_sentences(t))

    counts: Counter[str] = Counter()
    nlp = _get_spacy_nlp(spacy_model)

    if nlp is not None:
        for doc in nlp.pipe(all_sentences, batch_size=64):
            seen_in_sent: set[str] = set()
            # 1. Noun chunks (keep concise 1-2 content words)
            for chunk in doc.noun_chunks:
                content = [
                    tok.lemma_.lower()
                    for tok in chunk
                    if tok.pos_ in {"NOUN", "PROPN", "ADJ"}
                    and tok.is_alpha
                    and len(tok.lemma_) > 2
                    and tok.lemma_.lower() not in stops
                ]
                if 1 <= len(content) <= 2:
                    phrase = " ".join(content)
                    if phrase not in stops and phrase not in seen_in_sent:
                        counts[phrase] += 1
                        seen_in_sent.add(phrase)
            # 2. Frequent standalone nouns
            for tok in doc:
                if tok.pos_ == "NOUN" and tok.is_alpha and len(tok.lemma_) > 2:
                    lemma = tok.lemma_.lower()
                    if lemma not in stops and lemma not in seen_in_sent:
                        counts[lemma] += 1
                        seen_in_sent.add(lemma)
    else:
        # Lightweight regex fallback when spaCy is unavailable
        for sent in all_sentences:
            tokens = re.findall(r"[a-zA-Z]{3,}", sent.lower())
            for tok in set(tokens):
                if tok not in stops:
                    counts[tok] += 1

    filtered = Counter({k: v for k, v in counts.items() if v >= min_freq})
    if not filtered and counts:
        # On tiny datasets (<3 repeats), allow frequency >= 2
        filtered = Counter({k: v for k, v in counts.items() if v >= 2})
    return Counter(dict(filtered.most_common(max_candidates)))


def cluster_candidates(
    candidate_counts: Counter[str],
    embedding_model: str = "all-MiniLM-L6-v2",
    distance_threshold: float = 1.05,
) -> list[dict[str, Any]]:
    """
    Embed candidate aspects with `all-MiniLM-L6-v2` and group via Agglomerative Clustering.
    Each cluster is named by its most frequent member and lists all members.
    """
    candidates = list(candidate_counts.keys())
    if not candidates:
        return []
    if len(candidates) == 1:
        c = candidates[0]
        return [{"name": c, "members": [c], "candidate_mentions": candidate_counts[c]}]

    embedder = _get_embedder(embedding_model)
    if embedder is not None:
        vecs = np.asarray(embedder.encode(candidates, normalize_embeddings=True), dtype=np.float64)
    else:
        vec_tf = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 4))
        vecs = vec_tf.fit_transform(candidates).toarray()
        norms = np.linalg.norm(vecs, axis=1, keepdims=True)
        norms[norms == 0] = 1.0
        vecs = vecs / norms

    clustering = AgglomerativeClustering(
        n_clusters=None,
        distance_threshold=distance_threshold,
        metric="euclidean",
        linkage="ward",
    )
    labels = clustering.fit_predict(vecs)

    groups: dict[int, list[str]] = {}
    for cand, lbl in zip(candidates, labels):
        groups.setdefault(int(lbl), []).append(cand)

    clusters: list[dict[str, Any]] = []
    for members in groups.values():
        sorted_members = sorted(members, key=lambda m: candidate_counts[m], reverse=True)
        top_name = sorted_members[0]
        total_mentions = sum(candidate_counts[m] for m in sorted_members)
        clusters.append(
            {
                "name": top_name,
                "members": sorted_members,
                "candidate_mentions": int(total_mentions),
            }
        )

    clusters.sort(key=lambda c: c["candidate_mentions"], reverse=True)
    return clusters


def _clause_matches_members(clause: str, members: list[str]) -> bool:
    if not clause or not members:
        return False
    lower = normalize_hinglish_text(clause).lower()
    for term in sorted(members, key=len, reverse=True):
        t = term.strip().lower()
        if not t:
            continue
        if re.search(rf"\b{re.escape(t)}\b", lower):
            return True
    return False


def _collect_examples_and_counts(
    texts: list[str],
    members: list[str],
    contrast_words: list[str],
    max_examples: int = 4,
) -> tuple[int, list[str]]:
    count = 0
    examples: list[str] = []
    seen_ex: set[str] = set()
    for txt in texts:
        for sent in split_sentences(txt):
            for clause in split_contrast_clauses(sent, contrast_words):
                if _clause_matches_members(clause, members):
                    count += 1
                    norm = clause.lower()
                    if len(examples) < max_examples and norm not in seen_ex:
                        examples.append(clause)
                        seen_ex.add(norm)
    return count, examples


def discover_and_merge_aspects(
    texts: list[str],
    domain: str = "food_delivery",
    config_path: Path = DEFAULT_CONFIG_PATH,
) -> list[dict[str, Any]]:
    """
    Discover aspect groups from `texts`, merge them with the editable JSON seed
    preset for `domain`, and return ordered aspect definitions with counts & examples.
    """
    cfg = _load_config(config_path)
    asp_cfg = cfg.get("aspects", {})
    preset = load_domain_preset(domain, config_path)

    seed_aspects: dict[str, list[str]] = preset.get("seed_aspects", {})
    stop_words = set(preset.get("stop_words", []))
    contrast_words = asp_cfg.get("contrast_words", [])

    cand_counts = extract_aspect_candidates(
        texts,
        stop_words=stop_words,
        min_freq=int(asp_cfg.get("min_candidate_freq", 3)),
        max_candidates=int(asp_cfg.get("max_candidates", 60)),
        spacy_model=str(asp_cfg.get("spacy_model", "en_core_web_sm")),
    )
    clusters = cluster_candidates(
        cand_counts,
        embedding_model=str(asp_cfg.get("embedding_model", "all-MiniLM-L6-v2")),
        distance_threshold=float(asp_cfg.get("cluster_distance_threshold", 1.05)),
    )

    # Start with domain seed aspects
    merged: dict[str, dict[str, Any]] = {}
    seed_term_owner: dict[str, str] = {}
    for seed_name, seed_terms in seed_aspects.items():
        clean_terms = list(dict.fromkeys([seed_name.lower()] + [t.lower() for t in seed_terms]))
        merged[seed_name] = {
            "aspect_name": seed_name,
            "members": clean_terms,
            "source": "seed",
        }
        for term in clean_terms:
            seed_term_owner[term] = seed_name

    # Merge discovered clusters into overlapping seeds or add as new discovered aspects
    for cl in clusters:
        cl_members = cl["members"]
        owner_hits: Counter[str] = Counter()
        for m in cl_members:
            if m in seed_term_owner:
                owner_hits[seed_term_owner[m]] += 1
            else:
                for seed_term, s_name in seed_term_owner.items():
                    if seed_term in m.split():
                        owner_hits[s_name] += 1

        if owner_hits:
            target_seed = owner_hits.most_common(1)[0][0]
            existing = merged[target_seed]["members"]
            for m in cl_members:
                if m not in existing:
                    existing.append(m)
        else:
            name = cl["name"]
            if name in merged:
                for m in cl_members:
                    if m not in merged[name]["members"]:
                        merged[name]["members"].append(m)
            else:
                merged[name] = {
                    "aspect_name": name,
                    "members": cl_members,
                    "source": "discovered",
                }

    # Compute actual clause counts & example phrases per aspect
    final_list: list[dict[str, Any]] = []
    for asp in merged.values():
        cnt, examples = _collect_examples_and_counts(texts, asp["members"], contrast_words)
        if cnt > 0 or asp["source"] == "seed":
            final_list.append(
                {
                    "aspect_name": asp["aspect_name"],
                    "members": asp["members"],
                    "examples": examples,
                    "mention_count": cnt,
                    "source": asp["source"],
                }
            )

    final_list.sort(key=lambda a: (0 if a["source"] == "seed" else 1, -a["mention_count"], a["aspect_name"]))
    return final_list


def save_dataset_aspects(
    dataset_id: str,
    aspects: list[dict[str, Any]],
    db_path: Path = DB_PATH,
) -> None:
    """Persist discovered/edited aspects for a dataset in SQLite."""
    init_db(db_path)
    with get_connection(db_path) as conn:
        conn.execute("DELETE FROM dataset_aspects WHERE dataset_id = ?", (dataset_id,))
        conn.executemany(
            """
            INSERT INTO dataset_aspects (
                dataset_id, aspect_name, members_json, examples_json, mention_count, source
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    dataset_id,
                    a["aspect_name"],
                    json.dumps(a["members"]),
                    json.dumps(a.get("examples", [])),
                    int(a.get("mention_count", 0)),
                    str(a.get("source", "discovered")),
                )
                for a in aspects
            ],
        )


def load_dataset_aspects(dataset_id: str, db_path: Path = DB_PATH) -> list[dict[str, Any]]:
    """Load saved aspect definitions for a dataset."""
    init_db(db_path)
    with get_connection(db_path) as conn:
        rows = conn.execute(
            "SELECT * FROM dataset_aspects WHERE dataset_id = ? ORDER BY mention_count DESC, id ASC",
            (dataset_id,),
        ).fetchall()
    return [
        {
            "aspect_name": r["aspect_name"],
            "members": json.loads(r["members_json"]),
            "examples": json.loads(r["examples_json"]),
            "mention_count": int(r["mention_count"]),
            "source": r["source"],
        }
        for r in rows
    ]


def score_dataset_aspects(
    dataset_id: str,
    reviews_df: pd.DataFrame,
    aspects: list[dict[str, Any]],
    target_aspect_names: list[str] | None = None,
    engine: SentimentEngine | None = None,
    db_path: Path = DB_PATH,
    config_path: Path = DEFAULT_CONFIG_PATH,
) -> dict[str, Any]:
    """
    Score sentences/contrast-clauses against aspect definitions using SentimentEngine.
    When `target_aspect_names` is passed, deletes and reruns ONLY those aspects!
    """
    cfg = _load_config(config_path)
    contrast_words = cfg.get("aspects", {}).get("contrast_words", [])
    eng = engine or get_sentiment_engine()

    aspects_to_run = (
        [a for a in aspects if a["aspect_name"] in set(target_aspect_names)]
        if target_aspect_names is not None
        else aspects
    )

    text_col = "cleaned_text" if "cleaned_text" in reviews_df.columns else "original_text"
    pending_clauses: list[tuple[int, str, str, str]] = []  # (review_id, app_name, aspect_name, clause)

    for row in reviews_df.itertuples(index=False):
        rev_id = int(getattr(row, "id"))
        app_name = str(getattr(row, "app_name"))
        txt = str(getattr(row, text_col))
        for sent in split_sentences(txt):
            for clause in split_contrast_clauses(sent, contrast_words):
                for asp in aspects_to_run:
                    if _clause_matches_members(clause, asp["members"]):
                        pending_clauses.append((rev_id, app_name, asp["aspect_name"], clause))

    scored_rows: list[tuple] = []
    if pending_clauses:
        clause_texts = [item[3] for item in pending_clauses]
        preds = eng.predict(clause_texts)
        for (rev_id, app_name, asp_name, clause), pred in zip(pending_clauses, preds):
            adj_score, adj_label = apply_negation_adjustment(
                clause,
                float(pred["score"]),
                str(pred["label"]),
            )
            scored_rows.append(
                (
                    dataset_id,
                    rev_id,
                    app_name,
                    asp_name,
                    clause,
                    adj_label,
                    float(adj_score),
                    float(pred["confidence"]),
                    1 if pred.get("uncertain", False) and adj_label == pred["label"] else 0,
                    infer_responsible_party(asp_name, clause),
                )
            )

    init_db(db_path)
    with get_connection(db_path) as conn:
        if target_aspect_names is None:
            conn.execute("DELETE FROM dataset_aspect_sentiments WHERE dataset_id = ?", (dataset_id,))
        elif target_aspect_names:
            placeholders = ",".join("?" for _ in target_aspect_names)
            conn.execute(
                f"DELETE FROM dataset_aspect_sentiments WHERE dataset_id = ? AND aspect IN ({placeholders})",
                [dataset_id, *target_aspect_names],
            )

        if scored_rows:
            conn.executemany(
                """
                INSERT INTO dataset_aspect_sentiments (
                    dataset_id, review_id, app_name, aspect, sentence_text,
                    sentiment_label, sentiment_score, confidence, uncertain, responsible_party
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                scored_rows,
            )

    return {
        "dataset_id": dataset_id,
        "aspects_rerun": [a["aspect_name"] for a in aspects_to_run],
        "clauses_scored": len(scored_rows),
    }


def apply_aspect_edits(
    dataset_id: str,
    reviews_df: pd.DataFrame,
    renames: dict[str, str] | None = None,
    merges: list[dict[str, Any]] | None = None,
    deletes: list[str] | None = None,
    engine: SentimentEngine | None = None,
    db_path: Path = DB_PATH,
    config_path: Path = DEFAULT_CONFIG_PATH,
) -> dict[str, Any]:
    """
    Apply user rename, merge, or delete operations to a dataset's aspects,
    persist updated aspect metadata, and rerun sentiment ONLY for affected aspects.
    """
    cfg = _load_config(config_path)
    contrast_words = cfg.get("aspects", {}).get("contrast_words", [])
    text_col = "cleaned_text" if "cleaned_text" in reviews_df.columns else "original_text"
    texts = reviews_df[text_col].astype(str).tolist()

    aspects = load_dataset_aspects(dataset_id, db_path=db_path)
    if not aspects:
        raise ValueError(f"No aspects found for dataset '{dataset_id}'.")

    by_name: dict[str, dict[str, Any]] = {a["aspect_name"]: dict(a) for a in aspects}
    affected_aspects: set[str] = set()
    removed_aspects: set[str] = set()

    # 1. Deletes
    for del_name in deletes or []:
        if del_name in by_name:
            del by_name[del_name]
            removed_aspects.add(del_name)

    # 2. Renames {old_name: new_name}
    for old_name, new_name in (renames or {}).items():
        new_clean = new_name.strip()
        if old_name in by_name and new_clean and old_name != new_clean:
            entry = by_name.pop(old_name)
            removed_aspects.add(old_name)
            members = list(dict.fromkeys([new_clean.lower()] + entry["members"]))
            if new_clean in by_name:
                # Combine if target already exists
                members = list(dict.fromkeys(by_name[new_clean]["members"] + members))
            by_name[new_clean] = {
                "aspect_name": new_clean,
                "members": members,
                "examples": [],
                "mention_count": 0,
                "source": "renamed",
            }
            affected_aspects.add(new_clean)

    # 3. Merges [{"sources": [...], "target": "..."}]
    for m_op in merges or []:
        sources = [s for s in m_op.get("sources", []) if s in by_name]
        target = str(m_op.get("target", "")).strip()
        if not sources or not target:
            continue
        combined_members: list[str] = [target.lower()]
        for src in sources:
            combined_members.extend(by_name[src]["members"])
            if src != target:
                del by_name[src]
                removed_aspects.add(src)
        if target in by_name:
            combined_members.extend(by_name[target]["members"])
        by_name[target] = {
            "aspect_name": target,
            "members": list(dict.fromkeys(combined_members)),
            "examples": [],
            "mention_count": 0,
            "source": "merged",
        }
        affected_aspects.add(target)

    # Refresh counts & examples ONLY for affected aspects
    for asp_name in affected_aspects:
        cnt, examples = _collect_examples_and_counts(texts, by_name[asp_name]["members"], contrast_words)
        by_name[asp_name]["mention_count"] = cnt
        by_name[asp_name]["examples"] = examples

    updated_list = sorted(
        by_name.values(),
        key=lambda a: (0 if a["source"] == "seed" else 1, -a["mention_count"], a["aspect_name"]),
    )
    save_dataset_aspects(dataset_id, updated_list, db_path=db_path)

    # Delete sentiment rows for removed aspects, and rerun ONLY affected aspects
    init_db(db_path)
    if removed_aspects:
        with get_connection(db_path) as conn:
            placeholders = ",".join("?" for _ in removed_aspects)
            conn.execute(
                f"DELETE FROM dataset_aspect_sentiments WHERE dataset_id = ? AND aspect IN ({placeholders})",
                [dataset_id, *removed_aspects],
            )

    rerun_summary = {"aspects_rerun": [], "clauses_scored": 0}
    if affected_aspects:
        rerun_summary = score_dataset_aspects(
            dataset_id=dataset_id,
            reviews_df=reviews_df,
            aspects=updated_list,
            target_aspect_names=sorted(affected_aspects),
            engine=engine,
            db_path=db_path,
            config_path=config_path,
        )

    return {
        "dataset_id": dataset_id,
        "aspects": updated_list,
        "deleted": sorted(removed_aspects),
        "affected_rerun": rerun_summary["aspects_rerun"],
        "clauses_rescored": rerun_summary["clauses_scored"],
    }


def load_dataset_aspect_summary(dataset_id: str, db_path: Path = DB_PATH) -> list[dict[str, Any]]:
    """Aggregate sentiment stats per aspect for GET /datasets/{id}/aspects."""
    aspects = load_dataset_aspects(dataset_id, db_path=db_path)
    init_db(db_path)
    with get_connection(db_path) as conn:
        rows = conn.execute(
            """
            SELECT aspect, COUNT(*) AS scored_cnt, AVG(sentiment_score) AS avg_score
            FROM dataset_aspect_sentiments
            WHERE dataset_id = ?
            GROUP BY aspect
            """,
            (dataset_id,),
        ).fetchall()
    stats = {r["aspect"]: {"scored_clauses": int(r["scored_cnt"]), "avg_score": round(float(r["avg_score"] or 0.0), 3)} for r in rows}

    enriched = []
    for a in aspects:
        st = stats.get(a["aspect_name"], {"scored_clauses": 0, "avg_score": 0.0})
        enriched.append({**a, **st})
    return enriched
