"""Stage 5: Dataset Ingestion, Validation, and Resumable Background Jobs."""

from backend.pipeline.ingestion import (
    auto_detect_column_mapping,
    create_dataset_record,
    create_job_record,
    detect_csv_encoding,
    detect_review_language,
    find_idempotent_dataset,
    get_dataset_record,
    get_job_record,
    load_upload_config,
    run_dataset_analysis_job,
    update_dataset_mapping,
    validate_and_clean_with_report,
)

__all__ = [
    "load_upload_config",
    "detect_csv_encoding",
    "detect_review_language",
    "auto_detect_column_mapping",
    "validate_and_clean_with_report",
    "find_idempotent_dataset",
    "create_dataset_record",
    "get_dataset_record",
    "update_dataset_mapping",
    "create_job_record",
    "get_job_record",
    "run_dataset_analysis_job",
]
