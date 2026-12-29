"""Lambda handler for Officer drive lifecycle and Student drive listing."""

from __future__ import annotations

import logging
import os
import re
import uuid
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

from common.auth import (
    AuthError,
    error_response,
    json_response,
    parse_json_body,
    require_officer,
    require_student,
)
from common.db import (
    MAX_PDF_BYTES,
    PRESIGNED_EXPIRY_SECONDS,
    create_presigned_get_url,
    create_presigned_put_url,
    get_s3_client,
    get_table,
    parse_iso_utc,
    query_all,
    scan_all,
    to_dynamo_value,
    utc_now_iso,
    write_audit,
)
from common.pdf_extractor import (
    ExtractionFailedError,
    ScannedPdfError,
    extract_draft_rules_with_gemini,
    extract_text_from_pdf_bytes,
)
from common.rule_engine import evaluate_eligibility, normalize_allowed_branches

LOGGER = logging.getLogger(__name__)
VALID_CUSTOM_OPS = {">=", "<=", ">", "<", "==", "!=", "in"}
DRIVE_PDF_KEY_RE = re.compile(r"^drive-pdfs/[A-Za-z0-9_-]+\.pdf$")


def _validate_drive_pdf_key(pdf_s3_key: Any) -> str:
    if not isinstance(pdf_s3_key, str) or not DRIVE_PDF_KEY_RE.match(pdf_s3_key.strip()):
        raise AuthError(400, "VALIDATION_ERROR", "pdf_s3_key must be a valid drive-pdfs/ PDF key.")
    return pdf_s3_key.strip()


def _validate_decimal(
    value: Any,
    field: str,
    min_val: float,
    max_val: float | None = None,
    strict_gt: bool = False,
) -> Decimal:
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        raise AuthError(400, "VALIDATION_ERROR", f"{field} must be a number.")
    try:
        dec = Decimal(str(value))
    except InvalidOperation as exc:
        raise AuthError(400, "VALIDATION_ERROR", f"{field} is not a valid number.") from exc
    if not dec.is_finite():
        raise AuthError(400, "VALIDATION_ERROR", f"{field} must be finite.")
    min_dec = Decimal(str(min_val))
    if (strict_gt and dec <= min_dec) or (not strict_gt and dec < min_dec):
        op_str = ">" if strict_gt else ">="
        raise AuthError(400, "VALIDATION_ERROR", f"{field} must be {op_str} {min_val}.")
    if max_val is not None and dec > Decimal(str(max_val)):
        raise AuthError(400, "VALIDATION_ERROR", f"{field} must be <= {max_val}.")
    return dec


def _validate_rule_group(raw: Any, allow_nested_any_of: bool = False) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise AuthError(400, "VALIDATION_ERROR", "rules must be a JSON object.")

    cleaned: dict[str, Any] = {}

    if raw.get("min_cgpa") is not None:
        cleaned["min_cgpa"] = _validate_decimal(raw["min_cgpa"], "min_cgpa", 0.0, 10.0)
    else:
        cleaned["min_cgpa"] = None

    if raw.get("min_10th_pct") is not None:
        cleaned["min_10th_pct"] = _validate_decimal(raw["min_10th_pct"], "min_10th_pct", 0.0, 100.0)
    else:
        cleaned["min_10th_pct"] = None

    if raw.get("min_12th_pct") is not None:
        cleaned["min_12th_pct"] = _validate_decimal(raw["min_12th_pct"], "min_12th_pct", 0.0, 100.0)
    else:
        cleaned["min_12th_pct"] = None

    if raw.get("max_active_backlogs") is not None:
        val = raw["max_active_backlogs"]
        if isinstance(val, bool) or not isinstance(val, int) or val < 0 or val > 50:
            raise AuthError(
                400,
                "VALIDATION_ERROR",
                "max_active_backlogs must be an integer between 0 and 50.",
            )
        cleaned["max_active_backlogs"] = val
    else:
        cleaned["max_active_backlogs"] = None

    branches_raw = raw.get("allowed_branches")
    if branches_raw is None:
        cleaned["allowed_branches"] = []
    elif isinstance(branches_raw, list):
        for b in branches_raw:
            if not isinstance(b, str) or not b.strip():
                raise AuthError(400, "VALIDATION_ERROR", "allowed_branches must contain non-empty strings.")
        cleaned["allowed_branches"] = normalize_allowed_branches(branches_raw)
    else:
        raise AuthError(400, "VALIDATION_ERROR", "allowed_branches must be a list.")

    years_raw = raw.get("allowed_passing_years")
    if years_raw is None:
        cleaned["allowed_passing_years"] = []
    elif isinstance(years_raw, list):
        norm_years: list[int] = []
        seen_y: set[int] = set()
        for y in years_raw:
            if isinstance(y, bool) or not isinstance(y, int) or y < 2000 or y > 2100:
                raise AuthError(
                    400,
                    "VALIDATION_ERROR",
                    "allowed_passing_years must contain valid integer years (2000-2100).",
                )
            if y not in seen_y:
                seen_y.add(y)
                norm_years.append(y)
        cleaned["allowed_passing_years"] = norm_years
    else:
        raise AuthError(400, "VALIDATION_ERROR", "allowed_passing_years must be a list.")

    custom_raw = raw.get("custom_rules")
    if custom_raw is None:
        cleaned["custom_rules"] = []
    elif isinstance(custom_raw, list):
        norm_custom: list[dict[str, Any]] = []
        for idx, cr in enumerate(custom_raw):
            if not isinstance(cr, dict):
                raise AuthError(400, "VALIDATION_ERROR", f"custom_rules[{idx}] must be an object.")
            field = cr.get("field")
            op = cr.get("op")
            label = cr.get("label")
            if not isinstance(field, str) or not field.strip():
                raise AuthError(400, "VALIDATION_ERROR", f"custom_rules[{idx}].field is required.")
            if op not in VALID_CUSTOM_OPS:
                raise AuthError(
                    400,
                    "VALIDATION_ERROR",
                    f"custom_rules[{idx}].op must be one of {sorted(VALID_CUSTOM_OPS)}.",
                )
            if "value" not in cr or cr["value"] is None:
                raise AuthError(400, "VALIDATION_ERROR", f"custom_rules[{idx}].value is required.")
            if op == "in" and not isinstance(cr["value"], list):
                raise AuthError(400, "VALIDATION_ERROR", f"custom_rules[{idx}].value must be a list for 'in'.")
            if label is not None and not isinstance(label, str):
                raise AuthError(400, "VALIDATION_ERROR", f"custom_rules[{idx}].label must be a string.")
            norm_custom.append(
                {
                    "field": field.strip(),
                    "op": op,
                    "value": to_dynamo_value(cr["value"]),
                    "label": (label.strip() if isinstance(label, str) and label.strip() else f"{field.strip()} {op} {cr['value']}"),
                }
            )
        cleaned["custom_rules"] = norm_custom
    else:
        raise AuthError(400, "VALIDATION_ERROR", "custom_rules must be a list.")

    if allow_nested_any_of:
        allow_placed = raw.get("allow_already_placed", True)
        if not isinstance(allow_placed, bool):
            raise AuthError(400, "VALIDATION_ERROR", "allow_already_placed must be a boolean.")
        cleaned["allow_already_placed"] = allow_placed

        mult_raw = raw.get("dream_offer_multiplier", 1.5)
        cleaned["dream_offer_multiplier"] = _validate_decimal(
            mult_raw, "dream_offer_multiplier", 1.0, 10.0
        )

        any_of_raw = raw.get("any_of")
        if any_of_raw is None:
            cleaned["any_of"] = []
        elif isinstance(any_of_raw, list):
            cleaned["any_of"] = [_validate_rule_group(grp, allow_nested_any_of=False) for grp in any_of_raw]
        else:
            raise AuthError(400, "VALIDATION_ERROR", "any_of must be a list of rule groups.")

    return cleaned


def _validate_drive_payload(body: dict[str, Any]) -> dict[str, Any]:
    company_name = body.get("company_name")
    role = body.get("role")
    ctc_lpa = body.get("ctc_lpa")
    location = body.get("location", "")
    description = body.get("description", "")
    deadline = body.get("deadline")
    pdf_s3_key = body.get("pdf_s3_key")
    rules = body.get("rules")

    if not isinstance(company_name, str) or not company_name.strip():
        raise AuthError(400, "VALIDATION_ERROR", "company_name must be a non-empty string.")
    if not isinstance(role, str) or not role.strip():
        raise AuthError(400, "VALIDATION_ERROR", "role must be a non-empty string.")
    ctc_dec = _validate_decimal(ctc_lpa, "ctc_lpa", 0.0, None, strict_gt=True)
    if not isinstance(location, str):
        raise AuthError(400, "VALIDATION_ERROR", "location must be a string.")
    if not isinstance(description, str):
        raise AuthError(400, "VALIDATION_ERROR", "description must be a string.")
    if not isinstance(deadline, str) or not deadline.strip():
        raise AuthError(400, "VALIDATION_ERROR", "deadline must be an ISO-8601 UTC timestamp.")
    try:
        parsed_deadline = parse_iso_utc(deadline)
    except ValueError as exc:
        raise AuthError(400, "VALIDATION_ERROR", "deadline must be a valid ISO-8601 timestamp.") from exc

    if pdf_s3_key is not None:
        cleaned_pdf: str | None = _validate_drive_pdf_key(pdf_s3_key)
    else:
        cleaned_pdf = None

    validated_rules = _validate_rule_group(rules if rules is not None else {}, allow_nested_any_of=True)

    return {
        "company_name": company_name.strip(),
        "role": role.strip(),
        "ctc_lpa": ctc_dec,
        "location": location.strip(),
        "description": description.strip(),
        "deadline": parsed_deadline.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "pdf_s3_key": cleaned_pdf,
        "rules": validated_rules,
    }


# ---------------------------------------------------------------------------
# Officer Handlers
# ---------------------------------------------------------------------------


def handle_get_officer_drives(event: dict[str, Any]) -> dict[str, Any]:
    require_officer(event)
    drives = scan_all(get_table("DRIVES_TABLE"))
    drives.sort(key=lambda d: d.get("created_at", ""), reverse=True)
    return json_response(200, {"drives": drives})


def handle_post_officer_drive(event: dict[str, Any]) -> dict[str, Any]:
    officer_id = require_officer(event)
    body = parse_json_body(event)
    validated = _validate_drive_payload(body)

    now = utc_now_iso()
    drive_item = {
        "drive_id": str(uuid.uuid4()),
        **validated,
        "status": "DRAFT",
        "created_by": officer_id,
        "created_at": now,
        "published_at": None,
        "closed_at": None,
        "updated_at": now,
    }

    get_table("DRIVES_TABLE").put_item(Item=drive_item)
    return json_response(201, {"drive": drive_item})


def handle_put_officer_drive(event: dict[str, Any], drive_id: str) -> dict[str, Any]:
    require_officer(event)
    if not drive_id.strip():
        raise AuthError(400, "VALIDATION_ERROR", "drive_id is required.")

    drives_table = get_table("DRIVES_TABLE")
    existing = drives_table.get_item(Key={"drive_id": drive_id}).get("Item")
    if not existing:
        return error_response(404, "DRIVE_NOT_FOUND", "Drive not found.")
    if existing.get("status") == "CLOSED":
        return error_response(409, "DRIVE_CLOSED", "Closed drives cannot be edited.")

    body = parse_json_body(event)
    validated = _validate_drive_payload(body)
    now = utc_now_iso()

    try:
        drives_table.update_item(
            Key={"drive_id": drive_id},
            UpdateExpression=(
                "SET company_name = :cn, #rl = :rl, ctc_lpa = :ctc, #loc = :loc, "
                "description = :desc, deadline = :dl, pdf_s3_key = :pdf, #rules = :rules, updated_at = :ua"
            ),
            ConditionExpression="#st <> :closed",
            ExpressionAttributeNames={
                "#rl": "role",
                "#loc": "location",
                "#rules": "rules",
                "#st": "status",
            },
            ExpressionAttributeValues={
                ":cn": validated["company_name"],
                ":rl": validated["role"],
                ":ctc": validated["ctc_lpa"],
                ":loc": validated["location"],
                ":desc": validated["description"],
                ":dl": validated["deadline"],
                ":pdf": validated["pdf_s3_key"],
                ":rules": validated["rules"],
                ":ua": now,
                ":closed": "CLOSED",
            },
        )
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
            return error_response(409, "DRIVE_CLOSED", "Closed drives cannot be edited.")
        raise

    updated = drives_table.get_item(Key={"drive_id": drive_id}).get("Item")
    return json_response(200, {"drive": updated})


def handle_publish_drive(event: dict[str, Any], drive_id: str) -> dict[str, Any]:
    officer_id = require_officer(event)
    if not drive_id.strip():
        raise AuthError(400, "VALIDATION_ERROR", "drive_id is required.")

    drives_table = get_table("DRIVES_TABLE")
    drive = drives_table.get_item(Key={"drive_id": drive_id}).get("Item")
    if not drive:
        return error_response(404, "DRIVE_NOT_FOUND", "Drive not found.")
    if drive.get("status") != "DRAFT":
        return error_response(
            409,
            "ALREADY_PUBLISHED_OR_CLOSED",
            f"Only DRAFT drives can be published (current status: {drive.get('status')}).",
        )

    try:
        deadline_dt = parse_iso_utc(drive["deadline"])
    except (KeyError, ValueError):
        return error_response(400, "INVALID_RULES_OR_DEADLINE", "Drive deadline is invalid.")

    if deadline_dt <= datetime.now(timezone.utc):
        return error_response(
            400,
            "INVALID_RULES_OR_DEADLINE",
            "Drive deadline must be in the future before publishing.",
        )

    now = utc_now_iso()
    try:
        drives_table.update_item(
            Key={"drive_id": drive_id},
            UpdateExpression="SET #st = :pub, published_at = :pa, updated_at = :ua",
            ConditionExpression="#st = :draft",
            ExpressionAttributeNames={"#st": "status"},
            ExpressionAttributeValues={
                ":pub": "PUBLISHED",
                ":draft": "DRAFT",
                ":pa": now,
                ":ua": now,
            },
        )
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
            return error_response(409, "ALREADY_PUBLISHED_OR_CLOSED", "Drive is no longer in DRAFT status.")
        raise

    write_audit(
        entity_id=drive_id,
        actor_id=officer_id,
        actor_role="Officer",
        action="PUBLISH_DRIVE",
        details={"rules": drive.get("rules", {}), "ctc_lpa": drive.get("ctc_lpa")},
    )
    return json_response(
        200,
        {"drive_id": drive_id, "status": "PUBLISHED", "published_at": now},
    )


def handle_close_drive(event: dict[str, Any], drive_id: str) -> dict[str, Any]:
    officer_id = require_officer(event)
    if not drive_id.strip():
        raise AuthError(400, "VALIDATION_ERROR", "drive_id is required.")

    drives_table = get_table("DRIVES_TABLE")
    drive = drives_table.get_item(Key={"drive_id": drive_id}).get("Item")
    if not drive:
        return error_response(404, "DRIVE_NOT_FOUND", "Drive not found.")
    if drive.get("status") != "PUBLISHED":
        return error_response(
            409,
            "DRIVE_NOT_PUBLISHED",
            f"Only PUBLISHED drives can be closed (current status: {drive.get('status')}).",
        )

    now = utc_now_iso()
    try:
        drives_table.update_item(
            Key={"drive_id": drive_id},
            UpdateExpression="SET #st = :closed, closed_at = :ca, updated_at = :ua",
            ConditionExpression="#st = :pub",
            ExpressionAttributeNames={"#st": "status"},
            ExpressionAttributeValues={
                ":closed": "CLOSED",
                ":pub": "PUBLISHED",
                ":ca": now,
                ":ua": now,
            },
        )
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
            return error_response(409, "DRIVE_NOT_PUBLISHED", "Drive is no longer PUBLISHED.")
        raise

    write_audit(
        entity_id=drive_id,
        actor_id=officer_id,
        actor_role="Officer",
        action="CLOSE_DRIVE",
        details={},
    )
    return json_response(
        200,
        {"drive_id": drive_id, "status": "CLOSED", "closed_at": now},
    )


def handle_upload_pdf_url(event: dict[str, Any]) -> dict[str, Any]:
    require_officer(event)
    body = parse_json_body(event)
    content_type = body.get("content_type")
    file_size = body.get("file_size")

    if content_type != "application/pdf":
        raise AuthError(400, "VALIDATION_ERROR", "content_type must be 'application/pdf'.")
    if file_size is not None:
        if isinstance(file_size, bool) or not isinstance(file_size, int) or file_size < 1 or file_size > MAX_PDF_BYTES:
            raise AuthError(
                400,
                "VALIDATION_ERROR",
                f"file_size must be between 1 and {MAX_PDF_BYTES} bytes.",
            )

    s3_key = f"drive-pdfs/{uuid.uuid4().hex}.pdf"
    upload_url = create_presigned_put_url(
        s3_key,
        content_type="application/pdf",
        content_length=file_size,
        expires_in=PRESIGNED_EXPIRY_SECONDS,
    )
    return json_response(
        200,
        {
            "upload_url": upload_url,
            "s3_key": s3_key,
            "expires_in_seconds": PRESIGNED_EXPIRY_SECONDS,
        },
    )


def _presign_drive_pdf(drive_id: str, require_visible_to_student: bool) -> dict[str, Any]:
    if not drive_id.strip():
        raise AuthError(400, "VALIDATION_ERROR", "drive_id is required.")

    drive = get_table("DRIVES_TABLE").get_item(Key={"drive_id": drive_id}).get("Item")
    if not drive:
        return error_response(404, "DRIVE_NOT_FOUND", "Drive not found.")

    if require_visible_to_student and drive.get("status") not in {"PUBLISHED", "CLOSED"}:
        return error_response(403, "DRIVE_NOT_PUBLISHED", "This drive is not published yet.")

    pdf_s3_key = drive.get("pdf_s3_key")
    if not isinstance(pdf_s3_key, str) or not DRIVE_PDF_KEY_RE.match(pdf_s3_key.strip()):
        return error_response(
            404,
            "PDF_NOT_ATTACHED",
            "No company JD PDF has been uploaded for this drive.",
        )

    download_url = create_presigned_get_url(
        pdf_s3_key.strip(),
        expires_in=PRESIGNED_EXPIRY_SECONDS,
    )
    return json_response(
        200,
        {
            "download_url": download_url,
            "expires_in_seconds": PRESIGNED_EXPIRY_SECONDS,
        },
    )


def handle_get_officer_drive_pdf_url(event: dict[str, Any], drive_id: str) -> dict[str, Any]:
    require_officer(event)
    return _presign_drive_pdf(drive_id, require_visible_to_student=False)


def handle_get_student_drive_pdf_url(event: dict[str, Any], drive_id: str) -> dict[str, Any]:
    require_student(event)
    return _presign_drive_pdf(drive_id, require_visible_to_student=True)


def _coerce_custom_rule_value(
    raw_val: Any,
    op: str,
    field_key: str,
    field_map: dict[str, dict[str, Any]],
) -> Any:
    cf = field_map.get(field_key)
    field_type = cf.get("field_type") if cf else None

    if op == "in" and isinstance(raw_val, str):
        items = [item.strip() for item in raw_val.split(",") if item.strip()]
        if field_type == "number":
            coerced_nums: list[Any] = []
            for item in items:
                try:
                    coerced_nums.append(Decimal(item))
                except InvalidOperation:
                    coerced_nums.append(item)
            return coerced_nums
        return items
    if field_type == "boolean" and isinstance(raw_val, str):
        norm = raw_val.strip().lower()
        if norm == "true":
            return True
        if norm == "false":
            return False
    if field_type == "number" and isinstance(raw_val, str):
        try:
            return Decimal(raw_val.strip())
        except InvalidOperation:
            return raw_val
    return raw_val


def _sanitize_extracted_rules(
    raw_rules: dict[str, Any],
    warnings: list[str],
) -> dict[str, Any]:
    """Validate extracted rules, stripping only invalid individual fields with warnings."""
    candidate = dict(raw_rules)
    checks: list[tuple[str, Any]] = [
        ("min_cgpa", None),
        ("min_10th_pct", None),
        ("min_12th_pct", None),
        ("max_active_backlogs", None),
        ("allowed_branches", []),
        ("allowed_passing_years", []),
        ("allow_already_placed", True),
        ("dream_offer_multiplier", 1.5),
        ("custom_rules", []),
    ]
    for field_name, fallback in checks:
        if field_name not in candidate:
            continue
        try:
            _validate_rule_group({field_name: candidate[field_name]}, allow_nested_any_of=(field_name in {"allow_already_placed", "dream_offer_multiplier"}))
        except AuthError as exc:
            warnings.append(f"Adjusted invalid AI '{field_name}' ({exc.message}); review carefully.")
            candidate[field_name] = fallback
    return _validate_rule_group(candidate, allow_nested_any_of=True)


def handle_extract_rules(event: dict[str, Any]) -> dict[str, Any]:
    require_officer(event)
    body = parse_json_body(event)
    cleaned_key = _validate_drive_pdf_key(body.get("pdf_s3_key"))

    bucket = os.environ["DOCUMENTS_BUCKET"]
    s3 = get_s3_client()
    try:
        obj = s3.get_object(Bucket=bucket, Key=cleaned_key)
        content_len = obj.get("ContentLength")
        if isinstance(content_len, int) and content_len > MAX_PDF_BYTES:
            raise AuthError(400, "VALIDATION_ERROR", f"PDF exceeds maximum size of {MAX_PDF_BYTES} bytes.")
        pdf_bytes = obj["Body"].read(MAX_PDF_BYTES + 1)
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code")
        if code in {"NoSuchKey", "404"}:
            return error_response(404, "PDF_NOT_FOUND", "Uploaded PDF was not found in storage.")
        raise

    if len(pdf_bytes) > MAX_PDF_BYTES:
        raise AuthError(400, "VALIDATION_ERROR", f"PDF exceeds maximum size of {MAX_PDF_BYTES} bytes.")

    try:
        pdf_text = extract_text_from_pdf_bytes(pdf_bytes)
    except ScannedPdfError as exc:
        return error_response(422, "SCANNED_PDF_NO_TEXT", str(exc))
    except ExtractionFailedError as exc:
        return error_response(400, "INVALID_PDF", str(exc))

    custom_fields = scan_all(get_table("CUSTOM_FIELDS_TABLE"))
    field_map = {cf["field_key"]: cf for cf in custom_fields}
    try:
        raw_result = extract_draft_rules_with_gemini(pdf_text, custom_fields)
    except ExtractionFailedError as exc:
        return error_response(502, "AI_EXTRACTION_FAILED", str(exc))

    warnings = list(raw_result.get("warnings") or [])
    raw_rules = dict(raw_result.get("rules") or {})
    filtered_custom: list[dict[str, Any]] = []
    for cr in raw_rules.get("custom_rules") or []:
        if not isinstance(cr, dict):
            continue
        fk = str(cr.get("field") or "").strip()
        if fk in field_map:
            cr_copy = dict(cr)
            cr_copy["value"] = _coerce_custom_rule_value(cr.get("value"), str(cr.get("op") or ""), fk, field_map)
            filtered_custom.append(cr_copy)
        elif fk:
            warnings.append(f"Ignored undefined custom field '{fk}' suggested by AI.")
    raw_rules["custom_rules"] = filtered_custom

    validated_rules = _sanitize_extracted_rules(raw_rules, warnings)

    ctc_val = raw_result.get("ctc_lpa")
    safe_ctc: Decimal | None = None
    if ctc_val is not None:
        try:
            safe_ctc = _validate_decimal(ctc_val, "ctc_lpa", 0.0, None, strict_gt=True)
        except AuthError:
            warnings.append("Extracted CTC was invalid; please enter CTC manually.")

    extracted = {
        "company_name": str(raw_result.get("company_name") or "").strip(),
        "role": str(raw_result.get("role") or "").strip(),
        "ctc_lpa": safe_ctc,
        "location": str(raw_result.get("location") or "").strip(),
        "description": str(raw_result.get("description") or "").strip(),
        "rules": validated_rules,
    }
    return json_response(200, {"extracted": extracted, "warnings": warnings})


def handle_simulate_drive(event: dict[str, Any]) -> dict[str, Any]:
    require_officer(event)
    body = parse_json_body(event)

    ctc_dec = _validate_decimal(body.get("ctc_lpa"), "ctc_lpa", 0.0, None, strict_gt=True)
    sim_rules = _validate_rule_group(body.get("rules") or {}, allow_nested_any_of=True)
    baseline_raw = body.get("baseline_rules")
    baseline_rules = (
        _validate_rule_group(baseline_raw, allow_nested_any_of=True)
        if baseline_raw is not None
        else None
    )

    custom_fields = scan_all(get_table("CUSTOM_FIELDS_TABLE"))
    required_custom_fields = [cf["field_key"] for cf in custom_fields if cf.get("required")]

    verified_students = query_all(
        get_table("STUDENTS_TABLE"),
        IndexName="verification_status-index",
        KeyConditionExpression=Key("verification_status").eq("VERIFIED"),
    )

    sim_count = 0
    base_count = 0
    branch_breakdown: dict[str, int] = {}

    for student in verified_students:
        sim_res = evaluate_eligibility(
            student=student,
            rules=sim_rules,
            drive_ctc_lpa=ctc_dec,
            required_custom_fields=required_custom_fields,
        )
        if sim_res["status"] == "ELIGIBLE":
            sim_count += 1
            branch = str(student.get("branch") or "UNKNOWN").strip().upper()
            branch_breakdown[branch] = branch_breakdown.get(branch, 0) + 1

        if baseline_rules is not None:
            base_res = evaluate_eligibility(
                student=student,
                rules=baseline_rules,
                drive_ctc_lpa=ctc_dec,
                required_custom_fields=required_custom_fields,
            )
            if base_res["status"] == "ELIGIBLE":
                base_count += 1

    if baseline_rules is None:
        base_count = sim_count

    return json_response(
        200,
        {
            "total_verified_students": len(verified_students),
            "simulated_eligible_count": sim_count,
            "baseline_eligible_count": base_count,
            "delta": sim_count - base_count,
            "branch_breakdown": dict(sorted(branch_breakdown.items())),
        },
    )


# ---------------------------------------------------------------------------
# Student Handler
# ---------------------------------------------------------------------------


def handle_get_student_drives(event: dict[str, Any]) -> dict[str, Any]:
    student_id = require_student(event)
    student = get_table("STUDENTS_TABLE").get_item(Key={"student_id": student_id}).get("Item")
    if not student:
        return error_response(404, "STUDENT_NOT_FOUND", "Student profile not found.")

    custom_fields = scan_all(get_table("CUSTOM_FIELDS_TABLE"))
    required_custom_fields = [cf["field_key"] for cf in custom_fields if cf.get("required")]

    drives = query_all(
        get_table("DRIVES_TABLE"),
        IndexName="status-deadline-index",
        KeyConditionExpression=Key("status").eq("PUBLISHED"),
    )

    my_apps = query_all(
        get_table("APPLICATIONS_TABLE"),
        IndexName="student_id-index",
        KeyConditionExpression=Key("student_id").eq(student_id),
    )
    app_by_drive = {app["drive_id"]: app for app in my_apps}

    now_dt = datetime.now(timezone.utc)
    enriched: list[dict[str, Any]] = []
    for drive in drives:
        drive_id = drive["drive_id"]
        eligibility = evaluate_eligibility(
            student=student,
            rules=drive.get("rules") or {},
            drive_ctc_lpa=drive.get("ctc_lpa") or 0,
            required_custom_fields=required_custom_fields,
        )
        existing_app = app_by_drive.get(drive_id)
        try:
            deadline_passed = now_dt > parse_iso_utc(drive["deadline"])
        except (KeyError, ValueError):
            deadline_passed = True

        enriched.append(
            {
                **drive,
                "eligibility": eligibility,
                "already_applied": existing_app is not None,
                "application_status": existing_app.get("status") if existing_app else None,
                "is_deadline_passed": deadline_passed,
            }
        )

    return json_response(200, {"drives": enriched})


# ---------------------------------------------------------------------------
# Router
# ---------------------------------------------------------------------------


def lambda_handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    """Dispatch Phase 2 Drive endpoints."""
    request_context = event.get("requestContext") or {}
    http = request_context.get("http") or {}
    method = (http.get("method") or event.get("httpMethod") or "").upper()
    path = http.get("path") or event.get("rawPath") or event.get("path") or ""
    path_params = event.get("pathParameters") or {}

    try:
        if method == "GET" and path == "/student/drives":
            return handle_get_student_drives(event)
        if path.startswith("/student/drives/"):
            parts = [p for p in path.split("/") if p]
            if method == "GET" and len(parts) == 4 and parts[3] == "pdf-url":
                drive_id = path_params.get("drive_id") or parts[2]
                return handle_get_student_drive_pdf_url(event, drive_id)

        if method == "GET" and path == "/officer/drives":
            return handle_get_officer_drives(event)
        if method == "POST" and path == "/officer/drives":
            return handle_post_officer_drive(event)

        if path.startswith("/officer/drives/"):
            parts = [p for p in path.split("/") if p]
            if method == "GET" and len(parts) == 4 and parts[3] == "pdf-url":
                drive_id = path_params.get("drive_id") or parts[2]
                return handle_get_officer_drive_pdf_url(event, drive_id)
            if method == "POST" and len(parts) == 3:
                if parts[2] == "upload-pdf-url":
                    return handle_upload_pdf_url(event)
                if parts[2] == "extract-rules":
                    return handle_extract_rules(event)
                if parts[2] == "simulate":
                    return handle_simulate_drive(event)
            if method == "PUT" and len(parts) == 3:
                drive_id = path_params.get("drive_id") or parts[2]
                return handle_put_officer_drive(event, drive_id)
            if method == "POST" and len(parts) == 4:
                drive_id = path_params.get("drive_id") or parts[2]
                action = parts[3]
                if action == "publish":
                    return handle_publish_drive(event, drive_id)
                if action == "close":
                    return handle_close_drive(event, drive_id)

        return error_response(404, "ROUTE_NOT_FOUND", f"No handler for {method} {path}.")
    except AuthError as exc:
        return error_response(exc.status_code, exc.code, exc.message)
    except Exception:
        LOGGER.exception("Unhandled error in drives handler for %s %s", method, path)
        return error_response(500, "INTERNAL_ERROR", "An unexpected server error occurred.")
