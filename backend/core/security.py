"""
backend/core/security.py
------------------------
Input sanitization & safe path/filename guards so uploaded CSV content or
untrusted review text is never executed or rendered unsafely in the UI.
"""

from __future__ import annotations

import html
import re
from pathlib import Path

_SCRIPT_BLOCK_RE = re.compile(r"<\s*script[^>]*>.*?<\s*/\s*script\s*>", re.IGNORECASE | re.DOTALL)
_HTML_TAG_RE = re.compile(r"<\s*/?\s*[a-zA-Z][^>]*>")
_JS_URI_RE = re.compile(r"javascript\s*:", re.IGNORECASE)
_EVENT_HANDLER_RE = re.compile(r"\bon\w+\s*=", re.IGNORECASE)
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def sanitize_ui_text(text: str | None) -> str:
    """
    Sanitize text before returning it to UI clients:
      - Removes `<script>...</script>` blocks and raw HTML tags
      - Neutralizes `javascript:` URIs and `on*=` attributes
      - Strips ASCII control characters while keeping normal review punctuation intact
    """
    if text is None:
        return ""
    cleaned = str(text)
    cleaned = _CONTROL_CHARS_RE.sub("", cleaned)
    cleaned = _SCRIPT_BLOCK_RE.sub("", cleaned)
    cleaned = _JS_URI_RE.sub("", cleaned)
    cleaned = _EVENT_HANDLER_RE.sub("", cleaned)
    cleaned = _HTML_TAG_RE.sub("", cleaned)
    if "<" in cleaned or ">" in cleaned:
        cleaned = html.escape(cleaned, quote=False)
    return cleaned.strip()


def sanitize_filename(filename: str | None) -> str:
    """Strip directory traversal components and unsafe characters from filenames."""
    raw = Path(filename or "upload.csv").name
    safe = re.sub(r"[^a-zA-Z0-9._-]", "_", raw)
    return safe[:120] or "upload.csv"
