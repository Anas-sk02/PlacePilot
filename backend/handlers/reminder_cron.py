"""EventBridge daily 9:00 AM IST cron Lambda for 24-hour drive deadline reminders."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any

from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

from common.db import get_table, parse_iso_utc, query_all, scan_all
from common.email_client import send_email
from common.rule_engine import evaluate_eligibility

LOGGER = logging.getLogger(__name__)


def lambda_handler(_event: dict[str, Any], _context: Any) -> dict[str, Any]:
    """Send deduplicated SMTP reminders to verified, eligible, non-applied students."""
    now_dt = datetime.now(timezone.utc)
    next_24h_dt = now_dt + timedelta(hours=24)
    now_iso = now_dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    next_24h_iso = next_24h_dt.strftime("%Y-%m-%dT%H:%M:%SZ")

    drives = query_all(
        get_table("DRIVES_TABLE"),
        IndexName="status-deadline-index",
        KeyConditionExpression=(
            Key("status").eq("PUBLISHED") & Key("deadline").between(now_iso, next_24h_iso)
        ),
    )

    qualifying_drives = []
    for d in drives:
        try:
            dl = parse_iso_utc(d["deadline"])
        except (KeyError, ValueError):
            continue
        if now_dt < dl <= next_24h_dt:
            qualifying_drives.append(d)

    if not qualifying_drives:
        return {
            "drives_checked": 0,
            "sent_count": 0,
            "skipped_already_reminded": 0,
            "failed_count": 0,
        }

    custom_fields = scan_all(get_table("CUSTOM_FIELDS_TABLE"))
    required_custom_fields = [cf["field_key"] for cf in custom_fields if cf.get("required")]

    verified_students = query_all(
        get_table("STUDENTS_TABLE"),
        IndexName="verification_status-index",
        KeyConditionExpression=Key("verification_status").eq("VERIFIED"),
    )

    apps_table = get_table("APPLICATIONS_TABLE")
    reminders_table = get_table("REMINDERS_TABLE")

    sent_count = 0
    skipped_already_reminded = 0
    failed_count = 0

    for drive in qualifying_drives:
        drive_id = drive["drive_id"]
        existing_apps = query_all(
            apps_table,
            KeyConditionExpression=Key("drive_id").eq(drive_id),
        )
        applied_student_ids = {app["student_id"] for app in existing_apps}

        for student in verified_students:
            student_id = student["student_id"]
            email = (student.get("email") or "").strip()
            if not email or student_id in applied_student_ids:
                continue

            elig = evaluate_eligibility(
                student=student,
                rules=drive.get("rules") or {},
                drive_ctc_lpa=drive.get("ctc_lpa") or 0,
                required_custom_fields=required_custom_fields,
            )
            if elig["status"] != "ELIGIBLE":
                continue

            try:
                reminders_table.put_item(
                    Item={
                        "drive_id": drive_id,
                        "student_id": student_id,
                        "email": email,
                        "sent_at": now_iso,
                    },
                    ConditionExpression="attribute_not_exists(student_id)",
                )
            except ClientError as exc:
                if exc.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
                    skipped_already_reminded += 1
                    continue
                raise

            subject = f"Reminder: {drive['company_name']} ({drive['role']}) closes within 24 hours"
            body = (
                f"Hello {student.get('name') or 'Student'},\n\n"
                f"You are eligible for {drive['company_name']} — {drive['role']} ({drive.get('ctc_lpa')} LPA).\n"
                f"Application deadline (UTC): {drive['deadline']}\n\n"
                "Please sign in to Placement Drive Tracker if you wish to apply before the deadline.\n"
            )
            try:
                send_email(email, subject, body)
                sent_count += 1
            except Exception:
                failed_count += 1
                LOGGER.exception("Failed sending reminder for drive %s to student %s", drive_id, student_id)
                try:
                    reminders_table.delete_item(Key={"drive_id": drive_id, "student_id": student_id})
                except Exception:
                    LOGGER.warning("Failed rolling back reminder lock for drive %s student %s", drive_id, student_id)

    return {
        "drives_checked": len(qualifying_drives),
        "sent_count": sent_count,
        "skipped_already_reminded": skipped_already_reminded,
        "failed_count": failed_count,
    }
