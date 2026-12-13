"""
eval/run.py
-----------
CLI entrypoint for running the SpiceMeter / VibeCheck evaluation suite:
    python -m eval.run
"""

from __future__ import annotations

from backend.eval.evaluator import SLICE_TAGS, run_full_evaluation


def _print_split_summary(title: str, split_data: dict) -> None:
    print(f"\n=== {title} ===")
    models = split_data.get("models", {})
    for name in ("vader", "huggingface", "ensemble"):
        m = models.get(name, {})
        if m.get("status") == "pending_stage_2":
            print(f"  {name:12s} | [pending Stage 2]")
            continue
        extra = ""
        if name == "ensemble" and "decided_accuracy" in m:
            extra = (
                f" | decided_acc={m['decided_accuracy']} "
                f"| uncertain={m['uncertain_count']}/{m['count']} ({m['uncertain_pct']}%) "
                f"| ece={m['calibration']['ece']}"
            )
        print(
            f"  {name:12s} | acc={m['accuracy']:.4f} | macro_f1={m['macro_f1']:.4f} "
            f"| n={m['count']} | cm={m['confusion_matrix']}{extra}"
        )

    ens_cal = models.get("ensemble", {}).get("calibration", {})
    if ens_cal and ens_cal.get("buckets"):
        print("  Ensemble calibration buckets (confidence vs actual accuracy):")
        for b in ens_cal["buckets"]:
            if b["count"] == 0:
                continue
            print(
                f"    - {b['bucket']:7s} (n={b['count']:3d}): avg_conf={b['avg_confidence']:.4f}, "
                f"actual_acc={b['actual_accuracy']:.4f}, gap={b['gap']:.4f}"
            )

    slices = split_data.get("slices", {})
    print("  Slice accuracy:")
    for tag in SLICE_TAGS:
        s = slices.get(tag, {})
        cnt = s.get("count", 0)
        if cnt == 0:
            print(f"    - {tag:10s}: n=0")
            continue
        parts = [f"vader={s.get('vader_accuracy')}", f"hf={s.get('huggingface_accuracy')}"]
        if s.get("ensemble_accuracy") is not None:
            parts.append(f"ens={s.get('ensemble_accuracy')}")
        print(f"    - {tag:10s} (n={cnt:3d}): " + ", ".join(parts))


def main() -> None:
    report = run_full_evaluation(save_json=True)
    ds = report["dataset"]
    print(f"SpiceMeter Evaluation @ {report['timestamp_utc']}")
    print(f"Dataset: {ds['path']} | source={ds['label_source']} | dev={ds['dev_rows']} | locked_test={ds['locked_test_rows']}")
    print(f"Models: {report['model_versions']}")

    _print_split_summary("DEV SET (60%)", report["dev"])
    _print_split_summary("LOCKED TEST SET (40%)", report["locked_test"])
    if report.get("golden_set"):
        _print_split_summary(f"GOLDEN SET ({report['golden_set']['count']} reviews)", report["golden_set"])

    overall_food = (report.get("overall") or {}).get("food_delivery_metrics")
    if overall_food:
        ad = overall_food["aspect_detection"]
        as_m = overall_food["aspect_sentiment"]
        rp = overall_food["responsible_party"]
        print("\n=== STEP 8 FOOD-DELIVERY SUBMETRICS (FULL SAMPLE) ===")
        print(f"  Aspect detection : P={ad['precision']:.4f} | R={ad['recall']:.4f} | F1={ad['f1']:.4f} (n={ad['evaluated_rows']})")
        print(f"  Aspect sentiment : acc={as_m['accuracy']} ({as_m['correct']}/{as_m['matched_count']})")
        print(f"  Responsible party: acc={rp['accuracy']} ({rp['correct']}/{rp['matched_count']})")
        print("  Language split:")
        for lang, stats in overall_food.get("language_split", {}).items():
            print(
                f"    - {lang:10s} (n={stats['count']:3d}): "
                f"vader={stats['vader_accuracy']} | hf={stats['huggingface_accuracy']} | "
                f"ens={stats['ensemble_accuracy']} (f1={stats['ensemble_macro_f1']}) | "
                f"multi={stats['multilingual_accuracy']}"
            )

    if report.get("saved_to"):
        print(f"\nSaved JSON report -> {report['saved_to']} (and eval/results/latest.json)")


if __name__ == "__main__":
    main()
