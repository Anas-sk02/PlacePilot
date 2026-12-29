"""Cognito PostConfirmation Lambda trigger for Student onboarding."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

import boto3
from botocore.exceptions import ClientError

from common.db import get_table, utc_now_iso


def lambda_handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    """Assign confirmed signup users to 'Student' group only and create initial profile."""
    if event.get("triggerSource") != "PostConfirmation_ConfirmSignUp":
        return event

    user_pool_id = event["userPoolId"]
    username = event["userName"]
    attrs = event.get("request", {}).get("userAttributes", {})
    sub = attrs.get("sub") or username
    email = (attrs.get("email") or "").strip().lower()
    name = (attrs.get("name") or "").strip()

    cognito = boto3.client("cognito-idp")
    cognito.admin_add_user_to_group(
        UserPoolId=user_pool_id,
        Username=username,
        GroupName="Student",
    )

    now = utc_now_iso()
    students_table = get_table("STUDENTS_TABLE")
    try:
        students_table.put_item(
            Item={
                "student_id": sub,
                "email": email,
                "name": name,
                "roll_no": None,
                "branch": None,
                "passing_year": None,
                "cgpa": None,
                "tenth_pct": None,
                "twelfth_pct": None,
                "active_backlogs": None,
                "resume_s3_key": None,
                "marksheet_s3_key": None,
                "tenth_marksheet_s3_key": None,
                "twelfth_marksheet_s3_key": None,
                "custom_attributes": {},
                "verification_status": "PENDING",
                "verification_remarks": None,
                "placed_status": False,
                "highest_ctc_lpa": Decimal("0"),
                "active_accepted_drive_id": None,
                "created_at": now,
                "updated_at": now,
            },
            ConditionExpression="attribute_not_exists(student_id)",
        )
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") != "ConditionalCheckFailedException":
            raise

    return event
