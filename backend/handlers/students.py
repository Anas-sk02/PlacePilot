"""Lambda handler for Student profile/S3 endpoints and Officer verification/custom-field endpoints."""

from __future__ import annotations

import json
import logging
import os
import re
import uuid
from decimal import Decimal, InvalidOperation
from typing import Any

from boto3.dynamodb.conditions import Key
from boto3.dynamodb.types import TypeSerializer
from botocore.exceptions import ClientError

from common.auth import AuthError, error_response, json_response, require_officer, require_student
from common.db import (
    MAX_PDF_BYTES,
    PRESIGNED_EXPIRY_SECONDS,
    create_presigned_get_url,
    create_presigned_put_url,
    get_dynamodb_client,
    get_table,
    to_dynamo_value,
    utc_audit_timestamp,
    utc_now_iso,
    write_audit,
)

LOGGER = logging.getLogger(__name__)

ALLOWED_STUDENT_EDIT_FIELDS = {
    "name",
    "roll_no",
    "branch",
    "passing_year",
    "cgpa",
    "tenth_pct",
    "twelfth_pct",
    "active_backlogs",
    "resume_s3_key",
    "marksheet_s3_key",
    "custom_attributes",
}

PROTECTED_STUDENT_FIELDS = {
    "verification_status",
    "verification_remarks",
    "placed_status",
    "highest_ctc_lpa",
    "active_accepted_drive_id",
    "student_id",
    "email",
}

VERIFICATION_RESET_FIELDS = {
    "name",
    "roll_no",
    "branch",
    "passing_year",
    "cgpa",
    "tenth_pct",
    "twelfth_pct",
    "active_backlogs",
    "marksheet_s3_key",
    "custom_attributes",
}

FIELD_KEY_PATTERN = re.compile(r"^[a-z][a-z0-9_]{1,31}$")
VALID_CUSTOM_FIELD_TYPES = {"number", "text", "boolean"}
VALID_VERIFICATION_STATUSES = {"PENDING", "VERIFIED", "REJECTED"}
_SERIALIZER = TypeSerializer()


def _serialize_item(item: dict[str, Any]) -> dict[str, Any]:
    return {k: _SERIALIZER.serialize(v) for k, v in to_dynamo_value(item).items()}


def _serialize_val(val: Any) -> dict[str, Any]:
    return _SERIALIZER.serialize(to_dynamo_value(val))


def _parse_json_body(event: dict[str, Any]) -> dict[str, Any]:
    raw = event.get("body")
    if raw is None or raw == "":
        return {}
    if not isinstance(raw, str):
        raise AuthError(400, "INVALID_JSON", "Request body must be a JSON string.")
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise AuthError(400, "INVALID_JSON", f"Malformed JSON body: {exc.msg}") from exc
    if not isinstance(parsed, dict):
        raise AuthError(400, "INVALID_JSON", "Request body must be a JSON object.")
    return parsed


def _scan_all(table: Any) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    resp = table.scan()
    items.extend(resp.get("Items", []))
    while "LastEvaluatedKey" in resp:
        resp = table.scan(ExclusiveStartKey=resp["LastEvaluatedKey"])
        items.extend(resp.get("Items", []))
    return items


def _query_all(table: Any, **kwargs: Any) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    resp = table.query(**kwargs)
    items.extend(resp.get("Items", []))
    while "LastEvaluatedKey" in resp:
        resp = table.query(ExclusiveStartKey=resp["LastEvaluatedKey"], **kwargs)
        items.extend(resp.get("Items", []))
    return items


def _validate_decimal(value: Any, field: str, min_val: float, max_val: float) -> Decimal:
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        raise AuthError(400, "VALIDATION_ERROR", f"{field} must be a number.")
    try:
        dec = Decimal(str(value))
    except InvalidOperation as exc:
        raise AuthError(400, "VALIDATION_ERROR", f"{field} is not a valid number.") from exc
    if not dec.is_finite() or dec < Decimal(str(min_val)) or dec > Decimal(str(max_val)):
        raise AuthError(
            400,
            "VALIDATION_ERROR",
            f"{field} must be between {min_val} and {max_val}.",
        )
    return dec


def _validate_int(value: Any, field: str, min_val: int, max_val: int) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise AuthError(400, "VALIDATION_ERROR", f"{field} must be an integer.")
    if value < min_val or value > max_val:
        raise AuthError(
            400,
            "VALIDATION_ERROR",
            f"{field} must be between {min_val} and {max_val}.",
        )
    return value


def _load_custom_fields() -> list[dict[str, Any]]:
    cf_table = get_table("CUSTOM_FIELDS_TABLE")
    items = _scan_all(cf_table)
    items.sort(key=lambda x: x.get("created_at", ""))
    return items


def _validate_custom_attributes(
    raw_attrs: Any,
    existing_attrs: dict[str, Any],
    custom_fields: list[dict[str, Any]],
) -> dict[str, Any]:
    if not isinstance(raw_attrs, dict):
        raise AuthError(400, "VALIDATION_ERROR", "custom_attributes must be an object.")
    field_map = {f["field_key"]: f for f in custom_fields}
    merged = dict(existing_attrs or {})

    for key, val in raw_attrs.items():
        if key not in field_map:
            raise AuthError(
                400,
                "VALIDATION_ERROR",
                f"Unknown custom attribute '{key}'.",
            )
        if val is None or val == "":
            merged.pop(key, None)
            continue
        ftype = field_map[key]["field_type"]
        if ftype == "number":
            if isinstance(val, bool) or not isinstance(val, (int, float, Decimal)):
                raise AuthError(
                    400,
                    "VALIDATION_ERROR",
                    f"Custom attribute '{key}' must be a number.",
                )
            dec = Decimal(str(val))
            if not dec.is_finite():
                raise AuthError(
                    400,
                    "VALIDATION_ERROR",
                    f"Custom attribute '{key}' must be a finite number.",
                )
            merged[key] = dec
        elif ftype == "text":
            if not isinstance(val, str):
                raise AuthError(
                    400,
                    "VALIDATION_ERROR",
                    f"Custom attribute '{key}' must be text.",
                )
            merged[key] = val.strip()
        elif ftype == "boolean":
            if not isinstance(val, bool):
                raise AuthError(
                    400,
                    "VALIDATION_ERROR",
                    f"Custom attribute '{key}' must be a boolean.",
                )
            merged[key] = val
    return merged


def _validate_student_s3_key(
    key: Any,
    student_id: str,
    prefix: str,
    field: str,
) -> str | None:
    if key is None:
        return None
    if not isinstance(key, str) or not key.strip():
        raise AuthError(400, "VALIDATION_ERROR", f"{field} must be a non-empty string.")
    cleaned = key.strip()
    expected_prefix = f"{prefix}/{student_id}/"
    if not cleaned.startswith(expected_prefix) or not cleaned.endswith(".pdf") or ".." in cleaned:
        raise AuthError(
            403,
            "INVALID_S3_KEY",
            f"{field} must belong to your own {prefix}/ prefix as a PDF key.",
        )
    return cleaned


def _values_differ(old_val: Any, new_val: Any) -> bool:
    if isinstance(old_val, Decimal) or isinstance(new_val, Decimal):
        if old_val is None or new_val is None:
            return old_val != new_val
        return Decimal(str(old_val)) != Decimal(str(new_val))
    return old_val != new_val


# ---------------------------------------------------------------------------
# Student Endpoints
# ---------------------------------------------------------------------------


def handle_get_me(event: dict[str, Any]) -> dict[str, Any]:
    student_id = require_student(event)
    students_table = get_table("STUDENTS_TABLE")
    resp = students_table.get_item(Key={"student_id": student_id})
    student = resp.get("Item")
    if not student:
        return error_response(404, "STUDENT_NOT_FOUND", "Student profile not found.")
    return json_response(
        200,
        {
            "profile": student,
            "custom_fields": _load_custom_fields(),
        },
    )


def handle_post_me_upload_url(event: dict[str, Any]) -> dict[str, Any]:
    student_id = require_student(event)
    body = _parse_json_body(event)
    file_type = body.get("file_type")
    content_type = body.get("content_type")
    file_size = body.get("file_size")

    if file_type not in {"resume", "marksheet"}:
        raise AuthError(400, "VALIDATION_ERROR", "file_type must be 'resume' or 'marksheet'.")
    if content_type != "application/pdf":
        raise AuthError(400, "VALIDATION_ERROR", "content_type must be 'application/pdf'.")
    if file_size is not None:
        _validate_int(file_size, "file_size", 1, MAX_PDF_BYTES)

    folder = "resumes" if file_type == "resume" else "marksheets"
    s3_key = f"{folder}/{student_id}/{uuid.uuid4().hex}.pdf"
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


def handle_get_me_file_url(event: dict[str, Any]) -> dict[str, Any]:
    student_id = require_student(event)
    params = event.get("queryStringParameters") or {}
    file_type = params.get("type")
    if file_type not in {"resume", "marksheet"}:
        raise AuthError(
            400,
            "VALIDATION_ERROR",
            "Query parameter 'type' must be 'resume' or 'marksheet'.",
        )

    students_table = get_table("STUDENTS_TABLE")
    student = students_table.get_item(Key={"student_id": student_id}).get("Item")
    if not student:
        return error_response(404, "STUDENT_NOT_FOUND", "Student profile not found.")

    key_field = "resume_s3_key" if file_type == "resume" else "marksheet_s3_key"
    s3_key = student.get(key_field)
    if not s3_key:
        return error_response(404, "FILE_NOT_UPLOADED", f"No {file_type} uploaded yet.")

    download_url = create_presigned_get_url(s3_key, expires_in=PRESIGNED_EXPIRY_SECONDS)
    return json_response(
        200,
        {
            "download_url": download_url,
            "expires_in_seconds": PRESIGNED_EXPIRY_SECONDS,
        },
    )


def handle_put_me(event: dict[str, Any]) -> dict[str, Any]:
    student_id = require_student(event)
    body = _parse_json_body(event)

    for key in body:
        if key in PROTECTED_STUDENT_FIELDS:
            raise AuthError(
                400,
                "DISALLOWED_FIELD",
                f"Field '{key}' cannot be modified by a student.",
            )
        if key not in ALLOWED_STUDENT_EDIT_FIELDS:
            raise AuthError(
                400,
                "VALIDATION_ERROR",
                f"Unknown or unsupported field '{key}'.",
            )

    students_table = get_table("STUDENTS_TABLE")
    existing = students_table.get_item(Key={"student_id": student_id}).get("Item")
    if not existing:
        return error_response(404, "STUDENT_NOT_FOUND", "Student profile not found.")

    custom_fields = _load_custom_fields()
    updates: dict[str, Any] = {}

    if "name" in body:
        name = body["name"]
        if not isinstance(name, str) or not name.strip():
            raise AuthError(400, "VALIDATION_ERROR", "name must be a non-empty string.")
        updates["name"] = name.strip()

    claiming_roll_no: str | None = None
    if "roll_no" in body:
        raw_roll = body["roll_no"]
        if raw_roll is not None:
            if not isinstance(raw_roll, str) or not raw_roll.strip():
                raise AuthError(400, "VALIDATION_ERROR", "roll_no must be a non-empty string.")
            normalized_roll = raw_roll.strip().upper()
            existing_roll = existing.get("roll_no")
            if existing_roll:
                if normalized_roll != existing_roll:
                    raise AuthError(
                        403,
                        "ROLL_NO_LOCKED",
                        "Roll number is already set and can only be updated by an Officer.",
                    )
            else:
                claiming_roll_no = normalized_roll
                updates["roll_no"] = normalized_roll
        elif existing.get("roll_no"):
            raise AuthError(
                403,
                "ROLL_NO_LOCKED",
                "Roll number is already set and can only be updated by an Officer.",
            )

    if "branch" in body:
        branch = body["branch"]
        if branch is None:
            updates["branch"] = None
        elif isinstance(branch, str) and branch.strip():
            updates["branch"] = branch.strip().upper()
        else:
            raise AuthError(400, "VALIDATION_ERROR", "branch must be a non-empty string.")

    if "passing_year" in body:
        updates["passing_year"] = (
            None
            if body["passing_year"] is None
            else _validate_int(body["passing_year"], "passing_year", 2000, 2100)
        )

    if "cgpa" in body:
        updates["cgpa"] = (
            None
            if body["cgpa"] is None
            else _validate_decimal(body["cgpa"], "cgpa", 0.0, 10.0)
        )

    if "tenth_pct" in body:
        updates["tenth_pct"] = (
            None
            if body["tenth_pct"] is None
            else _validate_decimal(body["tenth_pct"], "tenth_pct", 0.0, 100.0)
        )

    if "twelfth_pct" in body:
        updates["twelfth_pct"] = (
            None
            if body["twelfth_pct"] is None
            else _validate_decimal(body["twelfth_pct"], "twelfth_pct", 0.0, 100.0)
        )

    if "active_backlogs" in body:
        updates["active_backlogs"] = (
            None
            if body["active_backlogs"] is None
            else _validate_int(body["active_backlogs"], "active_backlogs", 0, 50)
        )

    if "resume_s3_key" in body:
        updates["resume_s3_key"] = _validate_student_s3_key(
            body["resume_s3_key"], student_id, "resumes", "resume_s3_key"
        )

    if "marksheet_s3_key" in body:
        updates["marksheet_s3_key"] = _validate_student_s3_key(
            body["marksheet_s3_key"], student_id, "marksheets", "marksheet_s3_key"
        )

    if "custom_attributes" in body:
        updates["custom_attributes"] = _validate_custom_attributes(
            body["custom_attributes"],
            existing.get("custom_attributes") or {},
            custom_fields,
        )

    changed_reset_fields = [
        k
        for k, v in updates.items()
        if k in VERIFICATION_RESET_FIELDS and _values_differ(existing.get(k), v)
    ]

    previous_status = existing.get("verification_status", "PENDING")
    verification_reset = bool(
        changed_reset_fields and previous_status in {"VERIFIED", "REJECTED"}
    )

    now = utc_now_iso()
    fields_to_set = dict(updates)
    fields_to_set["updated_at"] = now
    if verification_reset:
        fields_to_set["verification_status"] = "PENDING"
        fields_to_set["verification_remarks"] = None

    set_clauses: list[str] = []
    expr_names: dict[str, str] = {}
    expr_values: dict[str, Any] = {}
    for idx, (col, val) in enumerate(fields_to_set.items()):
        name_ph = f"#f{idx}"
        val_ph = f":v{idx}"
        expr_names[name_ph] = col
        expr_values[val_ph] = val
        set_clauses.append(f"{name_ph} = {val_ph}")

    update_expression = "SET " + ", ".join(set_clauses)

    if claiming_roll_no is not None:
        client = get_dynamodb_client()
        roll_table_name = os.environ["ROLL_NUMBERS_TABLE"]
        students_table_name = os.environ["STUDENTS_TABLE"]
        audit_table_name = os.environ["AUDIT_LOG_TABLE"]

        tx_expr_names = dict(expr_names)
        tx_expr_names["#rno"] = "roll_no"
        tx_expr_values = {k: _serialize_val(v) for k, v in expr_values.items()}
        tx_expr_values[":null_val"] = {"NULL": True}

        transact_items: list[dict[str, Any]] = [
            {
                "Put": {
                    "TableName": roll_table_name,
                    "Item": _serialize_item(
                        {
                            "roll_no": claiming_roll_no,
                            "student_id": student_id,
                            "updated_at": now,
                        }
                    ),
                    "ConditionExpression": "attribute_not_exists(roll_no)",
                }
            },
            {
                "Update": {
                    "TableName": students_table_name,
                    "Key": {"student_id": {"S": student_id}},
                    "UpdateExpression": update_expression,
                    "ConditionExpression": "attribute_not_exists(#rno) OR #rno = :null_val",
                    "ExpressionAttributeNames": tx_expr_names,
                    "ExpressionAttributeValues": tx_expr_values,
                }
            },
            {
                "Put": {
                    "TableName": audit_table_name,
                    "Item": _serialize_item(
                        {
                            "entity_id": student_id,
                            "timestamp": utc_audit_timestamp(),
                            "actor_id": student_id,
                            "actor_role": "Student",
                            "action": "SET_ROLL_NO",
                            "details": {"roll_no": claiming_roll_no},
                        }
                    ),
                }
            },
        ]
        if verification_reset:
            transact_items.append(
                {
                    "Put": {
                        "TableName": audit_table_name,
                        "Item": _serialize_item(
                            {
                                "entity_id": student_id,
                                "timestamp": utc_audit_timestamp(),
                                "actor_id": student_id,
                                "actor_role": "Student",
                                "action": "PROFILE_EDIT_RESET",
                                "details": {
                                    "changed_fields": sorted(changed_reset_fields),
                                    "previous_status": previous_status,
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
                    "ROLL_NO_ALREADY_EXISTS",
                    f"Roll number '{claiming_roll_no}' is already registered to another student.",
                )
            raise
    else:
        students_table.update_item(
            Key={"student_id": student_id},
            UpdateExpression=update_expression,
            ExpressionAttributeNames=expr_names,
            ExpressionAttributeValues=to_dynamo_value(expr_values),
        )
        if verification_reset:
            write_audit(
                entity_id=student_id,
                actor_id=student_id,
                actor_role="Student",
                action="PROFILE_EDIT_RESET",
                details={
                    "changed_fields": sorted(changed_reset_fields),
                    "previous_status": previous_status,
                },
            )

    updated = students_table.get_item(Key={"student_id": student_id}).get("Item")
    return json_response(
        200,
        {
            "profile": updated,
            "verification_reset": verification_reset,
        },
    )


# ---------------------------------------------------------------------------
# Officer Endpoints
# ---------------------------------------------------------------------------


def handle_get_custom_fields(event: dict[str, Any]) -> dict[str, Any]:
    require_officer(event)
    return json_response(200, {"custom_fields": _load_custom_fields()})


def handle_post_custom_field(event: dict[str, Any]) -> dict[str, Any]:
    officer_id = require_officer(event)
    body = _parse_json_body(event)

    field_key = body.get("field_key")
    label = body.get("label")
    field_type = body.get("field_type")
    required = body.get("required", False)

    if not isinstance(field_key, str) or not FIELD_KEY_PATTERN.match(field_key):
        raise AuthError(
            400,
            "VALIDATION_ERROR",
            "field_key must be 2-32 lowercase snake_case chars starting with a letter.",
        )
    if not isinstance(label, str) or not label.strip():
        raise AuthError(400, "VALIDATION_ERROR", "label must be a non-empty string.")
    if field_type not in VALID_CUSTOM_FIELD_TYPES:
        raise AuthError(
            400,
            "VALIDATION_ERROR",
            "field_type must be 'number', 'text', or 'boolean'.",
        )
    if not isinstance(required, bool):
        raise AuthError(400, "VALIDATION_ERROR", "required must be a boolean.")

    item = {
        "field_key": field_key,
        "label": label.strip(),
        "field_type": field_type,
        "required": required,
        "created_by": officer_id,
        "created_at": utc_now_iso(),
    }

    cf_table = get_table("CUSTOM_FIELDS_TABLE")
    try:
        cf_table.put_item(
            Item=item,
            ConditionExpression="attribute_not_exists(field_key)",
        )
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
            return error_response(
                409,
                "FIELD_ALREADY_EXISTS",
                f"Custom field '{field_key}' already exists.",
            )
        raise

    write_audit(
        entity_id=f"custom_field:{field_key}",
        actor_id=officer_id,
        actor_role="Officer",
        action="CREATE_CUSTOM_FIELD",
        details={"field_type": field_type, "required": required},
    )
    return json_response(201, {"custom_field": item})


def handle_delete_custom_field(event: dict[str, Any], field_key: str) -> dict[str, Any]:
    officer_id = require_officer(event)
    if not field_key or not FIELD_KEY_PATTERN.match(field_key):
        raise AuthError(400, "VALIDATION_ERROR", "Invalid custom field key.")

    cf_table = get_table("CUSTOM_FIELDS_TABLE")
    try:
        cf_table.delete_item(
            Key={"field_key": field_key},
            ConditionExpression="attribute_exists(field_key)",
        )
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
            return error_response(404, "FIELD_NOT_FOUND", f"Custom field '{field_key}' not found.")
        raise

    write_audit(
        entity_id=f"custom_field:{field_key}",
        actor_id=officer_id,
        actor_role="Officer",
        action="DELETE_CUSTOM_FIELD",
        details={},
    )
    return json_response(200, {"deleted": True, "field_key": field_key})


def handle_get_officer_students(event: dict[str, Any]) -> dict[str, Any]:
    require_officer(event)
    params = event.get("queryStringParameters") or {}
    status_filter = (params.get("status") or "PENDING").upper()

    if status_filter != "ALL" and status_filter not in VALID_VERIFICATION_STATUSES:
        raise AuthError(
            400,
            "VALIDATION_ERROR",
            "status must be PENDING, VERIFIED, REJECTED, or ALL.",
        )

    students_table = get_table("STUDENTS_TABLE")
    if status_filter == "ALL":
        items = _scan_all(students_table)
    else:
        items = _query_all(
            students_table,
            IndexName="verification_status-index",
            KeyConditionExpression=Key("verification_status").eq(status_filter),
        )

    items.sort(key=lambda x: x.get("updated_at", ""), reverse=True)
    return json_response(200, {"students": items})


def handle_get_officer_student_file_url(
    event: dict[str, Any],
    student_id: str,
) -> dict[str, Any]:
    require_officer(event)
    if not student_id.strip():
        raise AuthError(400, "VALIDATION_ERROR", "student_id is required.")

    params = event.get("queryStringParameters") or {}
    file_type = params.get("type")
    if file_type not in {"resume", "marksheet"}:
        raise AuthError(
            400,
            "VALIDATION_ERROR",
            "Query parameter 'type' must be 'resume' or 'marksheet'.",
        )

    students_table = get_table("STUDENTS_TABLE")
    student = students_table.get_item(Key={"student_id": student_id}).get("Item")
    if not student:
        return error_response(404, "STUDENT_NOT_FOUND", "Student not found.")

    key_field = "resume_s3_key" if file_type == "resume" else "marksheet_s3_key"
    s3_key = student.get(key_field)
    if not s3_key:
        return error_response(404, "FILE_NOT_UPLOADED", f"Student has not uploaded a {file_type}.")

    download_url = create_presigned_get_url(s3_key, expires_in=PRESIGNED_EXPIRY_SECONDS)
    return json_response(
        200,
        {
            "download_url": download_url,
            "expires_in_seconds": PRESIGNED_EXPIRY_SECONDS,
        },
    )


def handle_post_officer_verify(event: dict[str, Any], student_id: str) -> dict[str, Any]:
    officer_id = require_officer(event)
    if not student_id.strip():
        raise AuthError(400, "VALIDATION_ERROR", "student_id is required.")

    body = _parse_json_body(event)
    decision = body.get("decision")
    remarks = body.get("remarks")
    if decision not in {"VERIFIED", "REJECTED"}:
        raise AuthError(400, "VALIDATION_ERROR", "decision must be 'VERIFIED' or 'REJECTED'.")

    cleaned_remarks = remarks.strip() if isinstance(remarks, str) else ""
    if decision == "REJECTED" and not cleaned_remarks:
        raise AuthError(
            400,
            "VALIDATION_ERROR",
            "remarks is required when rejecting a student profile.",
        )

    students_table = get_table("STUDENTS_TABLE")
    now = utc_now_iso()
    try:
        students_table.update_item(
            Key={"student_id": student_id},
            UpdateExpression="SET verification_status = :vs, verification_remarks = :vr, updated_at = :ua",
            ConditionExpression="attribute_exists(student_id)",
            ExpressionAttributeValues={
                ":vs": decision,
                ":vr": cleaned_remarks or None,
                ":ua": now,
            },
        )
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
            return error_response(404, "STUDENT_NOT_FOUND", "Student not found.")
        raise

    action = "VERIFY_STUDENT" if decision == "VERIFIED" else "REJECT_STUDENT"
    write_audit(
        entity_id=student_id,
        actor_id=officer_id,
        actor_role="Officer",
        action=action,
        details={"remarks": cleaned_remarks or None},
    )
    return json_response(
        200,
        {
            "student_id": student_id,
            "verification_status": decision,
            "verification_remarks": cleaned_remarks or None,
        },
    )


def handle_put_officer_roll_no(event: dict[str, Any], student_id: str) -> dict[str, Any]:
    officer_id = require_officer(event)
    if not student_id.strip():
        raise AuthError(400, "VALIDATION_ERROR", "student_id is required.")

    body = _parse_json_body(event)
    raw_roll = body.get("roll_no")
    reason = body.get("reason", "")
    if not isinstance(raw_roll, str) or not raw_roll.strip():
        raise AuthError(400, "VALIDATION_ERROR", "roll_no must be a non-empty string.")
    if not isinstance(reason, str):
        raise AuthError(400, "VALIDATION_ERROR", "reason must be a string.")

    new_roll_no = raw_roll.strip().upper()
    students_table = get_table("STUDENTS_TABLE")
    existing = students_table.get_item(Key={"student_id": student_id}).get("Item")
    if not existing:
        return error_response(404, "STUDENT_NOT_FOUND", "Student not found.")

    old_roll_no = existing.get("roll_no")
    if old_roll_no == new_roll_no:
        return json_response(200, {"student_id": student_id, "roll_no": new_roll_no})

    now = utc_now_iso()
    client = get_dynamodb_client()
    roll_table_name = os.environ["ROLL_NUMBERS_TABLE"]
    students_table_name = os.environ["STUDENTS_TABLE"]
    audit_table_name = os.environ["AUDIT_LOG_TABLE"]

    transact_items: list[dict[str, Any]] = [
        {
            "Put": {
                "TableName": roll_table_name,
                "Item": _serialize_item(
                    {
                        "roll_no": new_roll_no,
                        "student_id": student_id,
                        "updated_at": now,
                    }
                ),
                "ConditionExpression": "attribute_not_exists(roll_no)",
            }
        },
        {
            "Update": {
                "TableName": students_table_name,
                "Key": {"student_id": {"S": student_id}},
                "UpdateExpression": "SET roll_no = :rno, updated_at = :ua",
                "ConditionExpression": "attribute_exists(student_id)",
                "ExpressionAttributeValues": {
                    ":rno": {"S": new_roll_no},
                    ":ua": {"S": now},
                },
            }
        },
        {
            "Put": {
                "TableName": audit_table_name,
                "Item": _serialize_item(
                    {
                        "entity_id": student_id,
                        "timestamp": utc_audit_timestamp(),
                        "actor_id": officer_id,
                        "actor_role": "Officer",
                        "action": "OFFICER_ROLL_NO_CHANGE",
                        "details": {
                            "old_roll_no": old_roll_no,
                            "new_roll_no": new_roll_no,
                            "reason": reason.strip(),
                        },
                    }
                ),
            }
        },
    ]
    if old_roll_no:
        transact_items.insert(
            1,
            {
                "Delete": {
                    "TableName": roll_table_name,
                    "Key": {"roll_no": {"S": old_roll_no}},
                    "ConditionExpression": "student_id = :sid",
                    "ExpressionAttributeValues": {":sid": {"S": student_id}},
                }
            },
        )

    try:
        client.transact_write_items(TransactItems=transact_items)
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == "TransactionCanceledException":
            return error_response(
                409,
                "ROLL_NO_ALREADY_EXISTS",
                f"Roll number '{new_roll_no}' is already assigned to another student.",
            )
        raise

    return json_response(200, {"student_id": student_id, "roll_no": new_roll_no})


# ---------------------------------------------------------------------------
# HTTP API Router
# ---------------------------------------------------------------------------


def lambda_handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    """Dispatch Phase 1 Student and Officer routes."""
    request_context = event.get("requestContext") or {}
    http = request_context.get("http") or {}
    method = (http.get("method") or event.get("httpMethod") or "").upper()
    path = http.get("path") or event.get("rawPath") or event.get("path") or ""
    path_params = event.get("pathParameters") or {}

    try:
        if method == "GET" and path == "/me":
            return handle_get_me(event)
        if method == "PUT" and path == "/me":
            return handle_put_me(event)
        if method == "POST" and path == "/me/upload-url":
            return handle_post_me_upload_url(event)
        if method == "GET" and path == "/me/file-url":
            return handle_get_me_file_url(event)

        if method == "GET" and path == "/officer/custom-fields":
            return handle_get_custom_fields(event)
        if method == "POST" and path == "/officer/custom-fields":
            return handle_post_custom_field(event)
        if method == "DELETE" and path.startswith("/officer/custom-fields/"):
            parts = [p for p in path.split("/") if p]
            if len(parts) == 3:
                field_key = path_params.get("field_key") or parts[2]
                return handle_delete_custom_field(event, field_key)

        if method == "GET" and path == "/officer/students":
            return handle_get_officer_students(event)

        if path.startswith("/officer/students/"):
            parts = [p for p in path.split("/") if p]
            if len(parts) == 4:
                target_id = path_params.get("student_id") or parts[2]
                action = parts[3]
                if method == "GET" and action == "file-url":
                    return handle_get_officer_student_file_url(event, target_id)
                if method == "POST" and action == "verify":
                    return handle_post_officer_verify(event, target_id)
                if method == "PUT" and action == "roll-no":
                    return handle_put_officer_roll_no(event, target_id)

        return error_response(404, "ROUTE_NOT_FOUND", f"No handler for {method} {path}.")
    except AuthError as exc:
        return error_response(exc.status_code, exc.code, exc.message)
    except Exception:
        LOGGER.exception("Unhandled error in students handler for %s %s", method, path)
        return error_response(500, "INTERNAL_ERROR", "An unexpected server error occurred.")
