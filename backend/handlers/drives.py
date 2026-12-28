"""Lambda handler for Officer drive lifecycle and Student drive listing."""

from __future__ import annotations

import logging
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
    get_table,
    parse_iso_utc,
    query_all,
    scan_all,
    to_dynamo_value,
    utc_now_iso,
    write_audit,
)
from common.rule_engine import evaluate_eligibility

LOGGER = logging.getLogger(__name__)
VALID_CUSTOM_OPS = {">=", "<=", ">", "<", "==", "!=", "in"}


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
        norm_branches: list[str] = []
        seen_b: set[str] = set()
        for b in branches_raw:
            if not isinstance(b, str) or not b.strip():
                raise AuthError(400, "VALIDATION_ERROR", "allowed_branches must contain non-empty strings.")
            norm = b.strip().upper()
            if norm not in seen_b:
                seen_b.add(norm)
                norm_branches.append(norm)
        cleaned["allowed_branches"] = norm_branches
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
        if (
            not isinstance(pdf_s3_key, str)
            or not pdf_s3_key.strip().startswith("drive-pdfs/")
            or not pdf_s3_key.strip().endswith(".pdf")
            or ".." in pdf_s3_key
        ):
            raise AuthError(400, "VALIDATION_ERROR", "pdf_s3_key must be under drive-pdfs/ as a PDF.")
        cleaned_pdf = pdf_s3_key.strip()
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

        if method == "GET" and path == "/officer/drives":
            return handle_get_officer_drives(event)
        if method == "POST" and path == "/officer/drives":
            return handle_post_officer_drive(event)

        if path.startswith("/officer/drives/"):
            parts = [p for p in path.split("/") if p]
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
