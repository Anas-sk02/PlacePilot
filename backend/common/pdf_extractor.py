"""PDF text extraction via pypdf and draft rule JSON extraction via Gemini API."""

from __future__ import annotations

import io
import json
import os
import urllib.error
import urllib.request
from typing import Any

from pypdf import PdfReader

from common.db import get_secret_param

MAX_PDF_PAGES = 50
MAX_TEXT_CHARS = 30000

GEMINI_RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "company_name": {"type": "STRING"},
        "role": {"type": "STRING"},
        "ctc_lpa": {"type": "NUMBER", "nullable": True},
        "location": {"type": "STRING"},
        "description": {"type": "STRING"},
        "rules": {
            "type": "OBJECT",
            "properties": {
                "min_cgpa": {"type": "NUMBER", "nullable": True},
                "min_10th_pct": {"type": "NUMBER", "nullable": True},
                "min_12th_pct": {"type": "NUMBER", "nullable": True},
                "max_active_backlogs": {"type": "INTEGER", "nullable": True},
                "allowed_branches": {
                    "type": "ARRAY",
                    "items": {"type": "STRING"},
                },
                "allowed_passing_years": {
                    "type": "ARRAY",
                    "items": {"type": "INTEGER"},
                },
                "allow_already_placed": {"type": "BOOLEAN"},
                "dream_offer_multiplier": {"type": "NUMBER"},
                "custom_rules": {
                    "type": "ARRAY",
                    "items": {
                        "type": "OBJECT",
                        "properties": {
                            "field": {"type": "STRING"},
                            "op": {
                                "type": "STRING",
                                "enum": [">=", "<=", ">", "<", "==", "!=", "in"],
                            },
                            "value": {"type": "STRING"},
                            "label": {"type": "STRING"},
                        },
                        "required": ["field", "op", "value", "label"],
                    },
                },
            },
            "required": [
                "allowed_branches",
                "allowed_passing_years",
                "allow_already_placed",
                "dream_offer_multiplier",
                "custom_rules",
            ],
        },
        "warnings": {
            "type": "ARRAY",
            "items": {"type": "STRING"},
        },
    },
    "required": ["company_name", "role", "location", "description", "rules", "warnings"],
}


class ScannedPdfError(Exception):
    """Raised when a PDF contains zero selectable text."""


class ExtractionFailedError(Exception):
    """Raised when PDF reading or Gemini extraction fails."""


def extract_text_from_pdf_bytes(pdf_bytes: bytes) -> str:
    """Extract selectable text from digital PDF bytes; raise ScannedPdfError if empty."""
    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
    except Exception as exc:
        raise ExtractionFailedError("Unable to read PDF file.") from exc

    chunks: list[str] = []
    for page in reader.pages[:MAX_PDF_PAGES]:
        text = (page.extract_text() or "").strip()
        if text:
            chunks.append(text)

    combined = "\n\n".join(chunks).strip()
    if not combined:
        raise ScannedPdfError(
            "No extractable text found in PDF. Please enter rules manually."
        )
    return combined[:MAX_TEXT_CHARS]


def _build_prompt(pdf_text: str, custom_fields: list[dict[str, Any]]) -> str:
    fields_desc = (
        json.dumps(
            [
                {
                    "field_key": f["field_key"],
                    "label": f["label"],
                    "field_type": f["field_type"],
                }
                for f in custom_fields
            ]
        )
        if custom_fields
        else "[]"
    )
    return (
        "You are a campus placement assistant extracting structured eligibility rules from a "
        "company job description PDF. Extract ONLY facts explicitly stated in the text. "
        "If a numeric criterion (min_cgpa, min_10th_pct, min_12th_pct, max_active_backlogs, ctc_lpa) "
        "is not mentioned, set it to null and add a brief note in warnings. "
        "Normalize branch names to short uppercase codes like CSE, IT, ECE, EEE, ME, CE; if all branches are allowed, return an empty array []. "
        "Only emit custom_rules using field keys from the defined college custom fields below when applicable.\n\n"
        f"Defined college custom fields: {fields_desc}\n\n"
        f"Job Description Text:\n{pdf_text}"
    )


def extract_draft_rules_with_gemini(
    pdf_text: str,
    custom_fields: list[dict[str, Any]],
) -> dict[str, Any]:
    """Call Gemini API (gemini-2.5-flash) with responseSchema and return parsed JSON."""
    try:
        api_key = get_secret_param("GEMINI_API_KEY", "gemini-api-key").strip()
    except Exception as exc:
        raise ExtractionFailedError("Gemini API key is not configured.") from exc
    if not api_key:
        raise ExtractionFailedError("Gemini API key is empty.")
    model = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

    payload = {
        "contents": [
            {
                "parts": [{"text": _build_prompt(pdf_text, custom_fields)}],
            }
        ],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json",
            "responseSchema": GEMINI_RESPONSE_SCHEMA,
        },
    }

    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            raw_body = resp.read().decode("utf-8")
    except urllib.error.HTTPError as exc:
        raise ExtractionFailedError(f"Gemini API returned HTTP {exc.code}.") from exc
    except Exception as exc:
        raise ExtractionFailedError("Gemini API request failed.") from exc

    try:
        parsed_resp = json.loads(raw_body)
        text_out = parsed_resp["candidates"][0]["content"]["parts"][0]["text"]
        return json.loads(text_out)
    except (KeyError, IndexError, TypeError, json.JSONDecodeError) as exc:
        raise ExtractionFailedError("Gemini API returned malformed structured JSON.") from exc
