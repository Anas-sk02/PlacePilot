"""Lambda handler for Applications, Snapshots, Offer Transactions, and Bulk CSV Rounds."""

from __future__ import annotations

import csv
import io
import logging
import os
from datetime import datetime, timezone
from decimal import Decimal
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
    get_dynamodb_client,
    get_table,
    parse_iso_utc,
    query_all,
    scan_all,
    serialize_dynamo_item,
    serialize_dynamo_val,
    to_dynamo_value,
    utc_audit_timestamp,
    utc_now_iso,
    write_audit,
)
from common.rule_engine import check_dream_offer_threshold, evaluate_eligibility

LOGGER = logging.getLogger(__name__)
MAX_CSV_ROWS = 5000
RESULT_TO_STATUS = {
    "PASSED": "SHORTLISTED",
    "REJECTED": "REJECTED",
    "SELECTED": "SELECTED",
}
TERMINAL_OFFER_STATUSES = {"OFFER_ACCEPTED", "SUPERSEDED", "DECLINED"}
TERMINAL_ROUND_STATUSES = TERMINAL_OFFER_STATUSES | {"REJECTED"}


def _sanitize_remarks(raw: str | None) -> str:
    if not raw:
        return ""
    cleaned = raw.strip()
    while cleaned and cleaned[0] in {"=", "+", "-", "@"}:
        cleaned = cleaned[1:].lstrip()
    return cleaned


def _get_drive_rules(drive: dict[str, Any] | None, app: dict[str, Any]) -> dict[str, Any]:
    if drive and isinstance(drive.get("rules"), dict):
        return drive["rules"]
    return (app.get("snapshot") or {}).get("rules") or {}


# ---------------------------------------------------------------------------
# Student Endpoints
# ---------------------------------------------------------------------------


def handle_post_apply(event: dict[str, Any], drive_id: str) -> dict[str, Any]:
    student_id = require_student(event)
    if not drive_id.strip():
        raise AuthError(400, "VALIDATION_ERROR", "drive_id is required.")

    drive = get_table("DRIVES_TABLE").get_item(Key={"drive_id": drive_id}).get("Item")
    if not drive or drive.get("status") == "DRAFT":
        return error_response(404, "DRIVE_NOT_FOUND", "Placement drive not found.")
    if drive.get("status") == "CLOSED":
        return error_response(409, "DRIVE_CLOSED", "This placement drive is closed.")

    try:
        deadline_dt = parse_iso_utc(drive["deadline"])
    except (KeyError, ValueError):
        return error_response(409, "DEADLINE_PASSED", "Drive deadline is invalid or passed.")

    if datetime.now(timezone.utc) > deadline_dt:
        return error_response(409, "DEADLINE_PASSED", "Application deadline has passed.")

    student = get_table("STUDENTS_TABLE").get_item(Key={"student_id": student_id}).get("Item")
    if not student:
        return error_response(404, "STUDENT_NOT_FOUND", "Student profile not found.")

    custom_fields = scan_all(get_table("CUSTOM_FIELDS_TABLE"))
    required_custom_fields = [cf["field_key"] for cf in custom_fields if cf.get("required")]

    eligibility = evaluate_eligibility(
        student=student,
        rules=drive.get("rules") or {},
        drive_ctc_lpa=drive["ctc_lpa"],
        required_custom_fields=required_custom_fields,
    )
    if eligibility["status"] != "ELIGIBLE":
        return error_response(
            403,
            eligibility["status"],
            eligibility["reasons"][0],
            details=eligibility,
        )

    now = utc_now_iso()
    snapshot = {
        "student": {
            "name": student.get("name"),
            "roll_no": student.get("roll_no"),
            "branch": student.get("branch"),
            "passing_year": student.get("passing_year"),
            "cgpa": student.get("cgpa"),
            "tenth_pct": student.get("tenth_pct"),
            "twelfth_pct": student.get("twelfth_pct"),
            "active_backlogs": student.get("active_backlogs"),
            "custom_attributes": student.get("custom_attributes") or {},
        },
        "rules": drive.get("rules") or {},
        "ctc_lpa": drive["ctc_lpa"],
        "eligibility": eligibility,
    }

    app_item = to_dynamo_value(
        {
            "drive_id": drive_id,
            "student_id": student_id,
            "company_name": drive["company_name"],
            "role": drive["role"],
            "ctc_lpa": drive["ctc_lpa"],
            "status": "APPLIED",
            "current_round": "Applied",
            "round_history": [],
            "snapshot": snapshot,
            "applied_at": now,
            "updated_at": now,
        }
    )

    apps_table = get_table("APPLICATIONS_TABLE")
    try:
        apps_table.put_item(
            Item=app_item,
            ConditionExpression="attribute_not_exists(student_id)",
        )
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
            return error_response(
                409,
                "ALREADY_APPLIED",
                "You have already applied to this placement drive.",
            )
        raise

    write_audit(
        entity_id=drive_id,
        actor_id=student_id,
        actor_role="Student",
        action="APPLY",
        details={
            "student_id": student_id,
            "roll_no": student.get("roll_no"),
            "cgpa": student.get("cgpa"),
        },
    )

    public_app = {k: v for k, v in app_item.items() if k != "snapshot"}
    return json_response(201, {"application": public_app})


def handle_get_student_applications(event: dict[str, Any]) -> dict[str, Any]:
    student_id = require_student(event)
    student = get_table("STUDENTS_TABLE").get_item(Key={"student_id": student_id}).get("Item")
    if not student:
        return error_response(404, "STUDENT_NOT_FOUND", "Student profile not found.")

    apps = query_all(
        get_table("APPLICATIONS_TABLE"),
        IndexName="student_id-index",
        KeyConditionExpression=Key("student_id").eq(student_id),
    )
    apps.sort(key=lambda a: a.get("applied_at", ""), reverse=True)

    drives_table = get_table("DRIVES_TABLE")
    active_drive_id = student.get("active_accepted_drive_id")
    highest_ctc = student.get("highest_ctc_lpa") or Decimal("0")

    enriched: list[dict[str, Any]] = []
    for app in apps:
        can_accept = False
        accept_block_reason: str | None = None
        can_decline = False

        if app.get("status") == "SELECTED":
            can_decline = True
            if active_drive_id and active_drive_id != app["drive_id"]:
                drive = drives_table.get_item(Key={"drive_id": app["drive_id"]}).get("Item")
                rules = _get_drive_rules(drive, app)
                if rules.get("allow_already_placed", True) is False:
                    can_accept = False
                    accept_block_reason = "Drive is restricted to unplaced students only"
                else:
                    mult = rules.get("dream_offer_multiplier", 1.5)
                    new_ctc = drive.get("ctc_lpa") if drive else app.get("ctc_lpa")
                    passes, req_ctc, _ = check_dream_offer_threshold(highest_ctc, new_ctc, mult)
                    if passes:
                        can_accept = True
                    else:
                        accept_block_reason = (
                            f"Dream-Offer policy requires CTC >= {req_ctc} LPA ({mult}x current {highest_ctc} LPA)"
                        )
            else:
                can_accept = True

        enriched.append(
            {
                "drive_id": app["drive_id"],
                "company_name": app.get("company_name"),
                "role": app.get("role"),
                "ctc_lpa": app.get("ctc_lpa"),
                "status": app.get("status"),
                "current_round": app.get("current_round"),
                "round_history": app.get("round_history") or [],
                "applied_at": app.get("applied_at"),
                "can_accept_offer": can_accept,
                "accept_block_reason": accept_block_reason,
                "can_decline_offer": can_decline,
            }
        )

    return json_response(200, {"applications": enriched})


def handle_accept_offer(event: dict[str, Any], drive_id: str) -> dict[str, Any]:
    student_id = require_student(event)
    if not drive_id.strip():
        raise AuthError(400, "VALIDATION_ERROR", "drive_id is required.")

    apps_table = get_table("APPLICATIONS_TABLE")
    app = apps_table.get_item(Key={"drive_id": drive_id, "student_id": student_id}).get("Item")
    if not app:
        return error_response(404, "APPLICATION_NOT_FOUND", "Application not found.")
    if app.get("status") != "SELECTED":
        return error_response(
            409,
            "INVALID_OFFER_STATE",
            f"Only a SELECTED offer can be accepted (current status: {app.get('status')}).",
        )

    student = get_table("STUDENTS_TABLE").get_item(Key={"student_id": student_id}).get("Item")
    if not student:
        return error_response(404, "STUDENT_NOT_FOUND", "Student profile not found.")

    drive = get_table("DRIVES_TABLE").get_item(Key={"drive_id": drive_id}).get("Item")
    new_ctc = drive.get("ctc_lpa") if drive else app.get("ctc_lpa")
    rules = _get_drive_rules(drive, app)
    mult = rules.get("dream_offer_multiplier", 1.5)
    old_drive_id = student.get("active_accepted_drive_id")

    if old_drive_id and old_drive_id != drive_id:
        if rules.get("allow_already_placed", True) is False:
            return error_response(
                403,
                "ALREADY_PLACED_BLOCKED",
                "This drive does not allow accepting an offer after you are already placed.",
            )
        highest_ctc = student.get("highest_ctc_lpa") or Decimal("0")
        passes, req_ctc, new_ctc_dec = check_dream_offer_threshold(highest_ctc, new_ctc, mult)
        if not passes:
            return error_response(
                403,
                "DREAM_OFFER_THRESHOLD_NOT_MET",
                f"Offer CTC ({new_ctc_dec} LPA) does not meet Dream-Offer threshold ({req_ctc} LPA).",
                details={
                    "required_ctc_lpa": req_ctc,
                    "new_ctc_lpa": new_ctc_dec,
                    "current_highest_ctc_lpa": highest_ctc,
                },
            )

    now = utc_now_iso()
    apps_table_name = os.environ["APPLICATIONS_TABLE"]
    students_table_name = os.environ["STUDENTS_TABLE"]
    audit_table_name = os.environ["AUDIT_LOG_TABLE"]
    client = get_dynamodb_client()

    transact_items: list[dict[str, Any]] = [
        {
            "Update": {
                "TableName": apps_table_name,
                "Key": {"drive_id": {"S": drive_id}, "student_id": {"S": student_id}},
                "UpdateExpression": "SET #st = :accepted, updated_at = :ua",
                "ConditionExpression": "#st = :selected",
                "ExpressionAttributeNames": {"#st": "status"},
                "ExpressionAttributeValues": {
                    ":accepted": {"S": "OFFER_ACCEPTED"},
                    ":selected": {"S": "SELECTED"},
                    ":ua": {"S": now},
                },
            }
        }
    ]

    if old_drive_id and old_drive_id != drive_id:
        transact_items.append(
            {
                "Update": {
                    "TableName": apps_table_name,
                    "Key": {"drive_id": {"S": old_drive_id}, "student_id": {"S": student_id}},
                    "UpdateExpression": "SET #st = :superseded, updated_at = :ua",
                    "ConditionExpression": "#st = :accepted",
                    "ExpressionAttributeNames": {"#st": "status"},
                    "ExpressionAttributeValues": {
                        ":superseded": {"S": "SUPERSEDED"},
                        ":accepted": {"S": "OFFER_ACCEPTED"},
                        ":ua": {"S": now},
                    },
                }
            }
        )
        student_condition = "active_accepted_drive_id = :odid"
        student_expr_vals = {
            ":true": {"BOOL": True},
            ":ctc": serialize_dynamo_val(new_ctc),
            ":ndid": {"S": drive_id},
            ":odid": {"S": old_drive_id},
            ":ua": {"S": now},
        }
    else:
        student_condition = "attribute_not_exists(active_accepted_drive_id) OR active_accepted_drive_id = :null_val"
        student_expr_vals = {
            ":true": {"BOOL": True},
            ":ctc": serialize_dynamo_val(new_ctc),
            ":ndid": {"S": drive_id},
            ":null_val": {"NULL": True},
            ":ua": {"S": now},
        }

    transact_items.append(
        {
            "Update": {
                "TableName": students_table_name,
                "Key": {"student_id": {"S": student_id}},
                "UpdateExpression": (
                    "SET placed_status = :true, highest_ctc_lpa = :ctc, "
                    "active_accepted_drive_id = :ndid, updated_at = :ua"
                ),
                "ConditionExpression": student_condition,
                "ExpressionAttributeValues": student_expr_vals,
            }
        }
    )

    transact_items.append(
        {
            "Put": {
                "TableName": audit_table_name,
                "Item": serialize_dynamo_item(
                    {
                        "entity_id": student_id,
                        "timestamp": utc_audit_timestamp(),
                        "actor_id": student_id,
                        "actor_role": "Student",
                        "action": "OFFER_ACCEPTED",
                        "details": {
                            "drive_id": drive_id,
                            "ctc_lpa": new_ctc,
                            "superseded_drive_id": old_drive_id,
                        },
                    }
                ),
            }
        }
    )

    try:
        client.transact_write_items(TransactItems=transact_items)
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == "TransactionCanceledException":
            return error_response(
                409,
                "INVALID_OFFER_STATE",
                "Offer state changed concurrently. Refresh and try again.",
            )
        raise

    return json_response(
        200,
        {
            "status": "OFFER_ACCEPTED",
            "drive_id": drive_id,
            "superseded_drive_id": old_drive_id,
            "placed_status": True,
            "highest_ctc_lpa": new_ctc,
        },
    )


def handle_decline_offer(event: dict[str, Any], drive_id: str) -> dict[str, Any]:
    student_id = require_student(event)
    if not drive_id.strip():
        raise AuthError(400, "VALIDATION_ERROR", "drive_id is required.")

    body = parse_json_body(event)
    if body.get("confirm") is not True:
        return error_response(
            400,
            "CONFIRMATION_REQUIRED",
            "Declining an offer is permanent; set confirm=true to proceed.",
        )

    apps_table = get_table("APPLICATIONS_TABLE")
    app = apps_table.get_item(Key={"drive_id": drive_id, "student_id": student_id}).get("Item")
    if not app:
        return error_response(404, "APPLICATION_NOT_FOUND", "Application not found.")

    now = utc_now_iso()
    try:
        apps_table.update_item(
            Key={"drive_id": drive_id, "student_id": student_id},
            UpdateExpression="SET #st = :declined, updated_at = :ua",
            ConditionExpression="#st = :selected",
            ExpressionAttributeNames={"#st": "status"},
            ExpressionAttributeValues={
                ":declined": "DECLINED",
                ":selected": "SELECTED",
                ":ua": now,
            },
        )
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
            return error_response(
                409,
                "INVALID_OFFER_STATE",
                f"Only a SELECTED offer can be declined (current status: {app.get('status')}).",
            )
        raise

    write_audit(
        entity_id=student_id,
        actor_id=student_id,
        actor_role="Student",
        action="OFFER_DECLINED",
        details={"drive_id": drive_id},
    )
    return json_response(200, {"drive_id": drive_id, "status": "DECLINED"})


# ---------------------------------------------------------------------------
# Officer Endpoints
# ---------------------------------------------------------------------------


def handle_get_drive_applications(event: dict[str, Any], drive_id: str) -> dict[str, Any]:
    require_officer(event)
    if not drive_id.strip():
        raise AuthError(400, "VALIDATION_ERROR", "drive_id is required.")

    drive = get_table("DRIVES_TABLE").get_item(Key={"drive_id": drive_id}).get("Item")
    if not drive:
        return error_response(404, "DRIVE_NOT_FOUND", "Placement drive not found.")

    apps = query_all(
        get_table("APPLICATIONS_TABLE"),
        KeyConditionExpression=Key("drive_id").eq(drive_id),
    )
    apps.sort(key=lambda a: a.get("applied_at", ""), reverse=True)
    return json_response(200, {"drive_id": drive_id, "applications": apps})


def handle_bulk_csv_rounds(event: dict[str, Any], drive_id: str) -> dict[str, Any]:
    officer_id = require_officer(event)
    if not drive_id.strip():
        raise AuthError(400, "VALIDATION_ERROR", "drive_id is required.")

    drive = get_table("DRIVES_TABLE").get_item(Key={"drive_id": drive_id}).get("Item")
    if not drive:
        return error_response(404, "DRIVE_NOT_FOUND", "Placement drive not found.")
    if drive.get("status") == "DRAFT":
        return error_response(
            409,
            "DRIVE_IS_DRAFT",
            "Publish the drive before uploading round results.",
        )

    body = parse_json_body(event)
    csv_content = body.get("csv_content")
    if not isinstance(csv_content, str) or not csv_content.strip():
        raise AuthError(400, "VALIDATION_ERROR", "csv_content must be a non-empty CSV string.")

    reader = csv.DictReader(io.StringIO(csv_content.strip()))
    if not reader.fieldnames:
        return error_response(400, "INVALID_CSV_HEADER", "CSV header is missing.")

    normalized_headers = {h.strip().lower() for h in reader.fieldnames if h}
    if not {"roll_no", "round", "result"}.issubset(normalized_headers):
        return error_response(
            400,
            "INVALID_CSV_HEADER",
            "CSV header must include roll_no, round, and result columns.",
        )

    rows = list(reader)
    if len(rows) > MAX_CSV_ROWS:
        raise AuthError(400, "VALIDATION_ERROR", f"CSV exceeds maximum of {MAX_CSV_ROWS} rows.")

    roll_table = get_table("ROLL_NUMBERS_TABLE")
    apps_table = get_table("APPLICATIONS_TABLE")
    now = utc_now_iso()

    updated_count = 0
    skipped_count = 0
    unknown_roll_numbers: list[str] = []
    not_applied_roll_numbers: list[str] = []
    already_rejected_roll_numbers: list[str] = []
    invalid_rows: list[dict[str, Any]] = []

    for idx, raw_row in enumerate(rows, start=2):
        row = {
            (k.strip().lower() if k else ""): (v.strip() if isinstance(v, str) else "")
            for k, v in raw_row.items()
        }
        roll_no = row.get("roll_no", "").upper()
        round_name = row.get("round", "")
        result_val = row.get("result", "").upper()
        remarks = _sanitize_remarks(row.get("remarks", ""))

        if not roll_no or not round_name or result_val not in RESULT_TO_STATUS:
            invalid_rows.append(
                {
                    "row": idx,
                    "roll_no": roll_no,
                    "reason": "Requires non-empty roll_no, round, and result in PASSED|REJECTED|SELECTED.",
                }
            )
            continue

        roll_rec = roll_table.get_item(Key={"roll_no": roll_no}).get("Item")
        if not roll_rec:
            unknown_roll_numbers.append(roll_no)
            continue

        student_id = roll_rec["student_id"]
        app = apps_table.get_item(Key={"drive_id": drive_id, "student_id": student_id}).get("Item")
        if not app:
            not_applied_roll_numbers.append(roll_no)
            continue

        if app.get("status") in TERMINAL_ROUND_STATUSES:
            skipped_count += 1
            if app.get("status") == "REJECTED":
                already_rejected_roll_numbers.append(roll_no)
            continue

        status_after = RESULT_TO_STATUS[result_val]
        history_entry = {
            "round": round_name,
            "result": result_val,
            "status_after": status_after,
            "remarks": remarks,
            "updated_by": officer_id,
            "updated_at": now,
        }
        try:
            apps_table.update_item(
                Key={"drive_id": drive_id, "student_id": student_id},
                UpdateExpression=(
                    "SET #st = :st, current_round = :cr, "
                    "round_history = list_append(if_not_exists(round_history, :empty), :entry), "
                    "updated_at = :ua"
                ),
                ConditionExpression="#st <> :acc AND #st <> :sup AND #st <> :dec AND #st <> :rej",
                ExpressionAttributeNames={"#st": "status"},
                ExpressionAttributeValues={
                    ":st": status_after,
                    ":cr": round_name,
                    ":empty": [],
                    ":entry": [history_entry],
                    ":ua": now,
                    ":acc": "OFFER_ACCEPTED",
                    ":sup": "SUPERSEDED",
                    ":dec": "DECLINED",
                    ":rej": "REJECTED",
                },
            )
            updated_count += 1
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
                skipped_count += 1
                if app.get("status") == "REJECTED":
                    already_rejected_roll_numbers.append(roll_no)
            else:
                raise

    write_audit(
        entity_id=drive_id,
        actor_id=officer_id,
        actor_role="Officer",
        action="BULK_ROUND_UPDATE",
        details={
            "total_rows": len(rows),
            "updated_count": updated_count,
            "skipped_count": skipped_count,
            "unknown_count": len(unknown_roll_numbers),
            "not_applied_count": len(not_applied_roll_numbers),
            "already_rejected_count": len(already_rejected_roll_numbers),
            "invalid_count": len(invalid_rows),
        },
    )

    return json_response(
        200,
        {
            "drive_id": drive_id,
            "total_rows": len(rows),
            "updated_count": updated_count,
            "skipped_count": skipped_count,
            "unknown_roll_numbers": unknown_roll_numbers,
            "not_applied_roll_numbers": not_applied_roll_numbers,
            "already_rejected_roll_numbers": already_rejected_roll_numbers,
            "invalid_rows": invalid_rows,
        },
    )


# ---------------------------------------------------------------------------
# Router
# ---------------------------------------------------------------------------


def lambda_handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    """Dispatch Phase 2 Applications, Rounds CSV, and Offer endpoints."""
    request_context = event.get("requestContext") or {}
    http = request_context.get("http") or {}
    method = (http.get("method") or event.get("httpMethod") or "").upper()
    path = http.get("path") or event.get("rawPath") or event.get("path") or ""
    path_params = event.get("pathParameters") or {}

    try:
        if method == "GET" and path == "/student/applications":
            return handle_get_student_applications(event)

        if path.startswith("/student/drives/"):
            parts = [p for p in path.split("/") if p]
            if method == "POST" and len(parts) == 4 and parts[3] == "apply":
                drive_id = path_params.get("drive_id") or parts[2]
                return handle_post_apply(event, drive_id)

        if path.startswith("/student/applications/"):
            parts = [p for p in path.split("/") if p]
            if method == "POST" and len(parts) == 4:
                drive_id = path_params.get("drive_id") or parts[2]
                if parts[3] == "accept-offer":
                    return handle_accept_offer(event, drive_id)
                if parts[3] == "decline-offer":
                    return handle_decline_offer(event, drive_id)

        if path.startswith("/officer/drives/"):
            parts = [p for p in path.split("/") if p]
            if method == "GET" and len(parts) == 4 and parts[3] == "applications":
                drive_id = path_params.get("drive_id") or parts[2]
                return handle_get_drive_applications(event, drive_id)
            if method == "POST" and len(parts) == 5 and parts[3] == "rounds" and parts[4] == "bulk-csv":
                drive_id = path_params.get("drive_id") or parts[2]
                return handle_bulk_csv_rounds(event, drive_id)

        return error_response(404, "ROUTE_NOT_FOUND", f"No handler for {method} {path}.")
    except AuthError as exc:
        return error_response(exc.status_code, exc.code, exc.message)
    except Exception:
        LOGGER.exception("Unhandled error in applications handler for %s %s", method, path)
        return error_response(500, "INTERNAL_ERROR", "An unexpected server error occurred.")
