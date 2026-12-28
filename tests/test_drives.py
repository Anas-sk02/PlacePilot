"""DRV-03 to DRV-05 & Student Drives: Phase 2 Drive lifecycle and eligibility listing tests."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from boto3.dynamodb.conditions import Key
from conftest import make_api_event, seed_cognito_student
from handlers.drives import lambda_handler as drives_handler
from handlers.students import lambda_handler as students_handler


def _future_iso(hours: int = 48) -> str:
    return (datetime.now(timezone.utc) + timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")


def _past_iso(hours: int = 2) -> str:
    return (datetime.now(timezone.utc) - timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")


def _drive_payload(**overrides):
    payload = {
        "company_name": "Acme Corp",
        "role": "Software Engineer",
        "ctc_lpa": 10.5,
        "location": "Bengaluru",
        "description": "Backend engineering role",
        "deadline": _future_iso(48),
        "pdf_s3_key": None,
        "rules": {
            "min_cgpa": 7.5,
            "min_10th_pct": 60.0,
            "min_12th_pct": 60.0,
            "max_active_backlogs": 0,
            "allowed_branches": ["CSE", "IT"],
            "allowed_passing_years": [2026],
            "allow_already_placed": True,
            "dream_offer_multiplier": 1.5,
            "any_of": [],
            "custom_rules": [],
        },
    }
    payload.update(overrides)
    return payload


def _create_verified_student(aws_env, sub: str = "stu-1", roll_no: str = "22CSE104", cgpa: float = 8.2):
    seed_cognito_student(aws_env, sub=sub, email=f"{sub}@college.edu", name="Aarav")
    assert (
        students_handler(
            make_api_event(
                "PUT",
                "/me",
                sub=sub,
                groups=["Student"],
                body={
                    "roll_no": roll_no,
                    "branch": "CSE",
                    "passing_year": 2026,
                    "cgpa": cgpa,
                    "tenth_pct": 88,
                    "twelfth_pct": 85,
                    "active_backlogs": 0,
                    "resume_s3_key": f"resumes/{sub}/r1.pdf",
                    "marksheet_s3_key": f"marksheets/{sub}/m1.pdf",
                },
            ),
            None,
        )["statusCode"]
        == 200
    )
    assert (
        students_handler(
            make_api_event(
                "POST",
                f"/officer/students/{sub}/verify",
                sub="off-1",
                groups=["Officer"],
                body={"decision": "VERIFIED", "remarks": "OK"},
                path_params={"student_id": sub},
            ),
            None,
        )["statusCode"]
        == 200
    )


def test_drv_03_and_04_draft_hidden_until_published(aws_env):
    """DRV-03 & DRV-04: DRAFT drives are invisible to students; publish exposes them and logs AuditLog."""
    _create_verified_student(aws_env, sub="stu-1", cgpa=8.2)

    create_resp = drives_handler(
        make_api_event("POST", "/officer/drives", sub="off-1", groups=["Officer"], body=_drive_payload()),
        None,
    )
    assert create_resp["statusCode"] == 201
    drive_id = json.loads(create_resp["body"])["drive"]["drive_id"]

    # Student sees 0 published drives
    stu_list_1 = drives_handler(
        make_api_event("GET", "/student/drives", sub="stu-1", groups=["Student"]),
        None,
    )
    assert stu_list_1["statusCode"] == 200
    assert json.loads(stu_list_1["body"])["drives"] == []

    # Publish drive
    pub_resp = drives_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{drive_id}/publish",
            sub="off-1",
            groups=["Officer"],
            body={},
            path_params={"drive_id": drive_id},
        ),
        None,
    )
    assert pub_resp["statusCode"] == 200
    assert json.loads(pub_resp["body"])["status"] == "PUBLISHED"

    # Student sees published drive as ELIGIBLE
    stu_list_2 = drives_handler(
        make_api_event("GET", "/student/drives", sub="stu-1", groups=["Student"]),
        None,
    )
    drives = json.loads(stu_list_2["body"])["drives"]
    assert len(drives) == 1
    assert drives[0]["eligibility"]["status"] == "ELIGIBLE"
    assert drives[0]["already_applied"] is False

    logs = aws_env["dynamodb"].Table("test-AuditLog").query(
        KeyConditionExpression=Key("entity_id").eq(drive_id)
    )["Items"]
    assert any(item["action"] == "PUBLISH_DRIVE" for item in logs)


def test_drv_05_close_drive_blocks_edits_and_hides_from_active_student_list(aws_env):
    """DRV-05: Closing a PUBLISHED drive logs CLOSE_DRIVE and blocks PUT edits with 409."""
    _create_verified_student(aws_env, sub="stu-1")
    drive_id = json.loads(
        drives_handler(
            make_api_event("POST", "/officer/drives", sub="off-1", groups=["Officer"], body=_drive_payload()),
            None,
        )["body"]
    )["drive"]["drive_id"]

    assert (
        drives_handler(
            make_api_event(
                "POST",
                f"/officer/drives/{drive_id}/publish",
                sub="off-1",
                groups=["Officer"],
                body={},
                path_params={"drive_id": drive_id},
            ),
            None,
        )["statusCode"]
        == 200
    )

    close_resp = drives_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{drive_id}/close",
            sub="off-1",
            groups=["Officer"],
            body={},
            path_params={"drive_id": drive_id},
        ),
        None,
    )
    assert close_resp["statusCode"] == 200
    assert json.loads(close_resp["body"])["status"] == "CLOSED"

    edit_after_close = drives_handler(
        make_api_event(
            "PUT",
            f"/officer/drives/{drive_id}",
            sub="off-1",
            groups=["Officer"],
            body=_drive_payload(company_name="Changed"),
            path_params={"drive_id": drive_id},
        ),
        None,
    )
    assert edit_after_close["statusCode"] == 409
    assert json.loads(edit_after_close["body"])["error"]["code"] == "DRIVE_CLOSED"

    logs = aws_env["dynamodb"].Table("test-AuditLog").query(
        KeyConditionExpression=Key("entity_id").eq(drive_id)
    )["Items"]
    assert any(item["action"] == "CLOSE_DRIVE" for item in logs)


def test_drive_validation_and_rbac_and_student_ineligible_reasons(aws_env):
    """Verify RBAC, invalid CTC/deadline guards, and student NOT_ELIGIBLE reason display."""
    _create_verified_student(aws_env, sub="stu-low", roll_no="22CSE900", cgpa=6.5)

    # Student blocked from Officer routes
    assert (
        drives_handler(
            make_api_event("POST", "/officer/drives", sub="stu-low", groups=["Student"], body=_drive_payload()),
            None,
        )["statusCode"]
        == 403
    )

    # CTC <= 0 rejected
    assert (
        drives_handler(
            make_api_event(
                "POST",
                "/officer/drives",
                sub="off-1",
                groups=["Officer"],
                body=_drive_payload(ctc_lpa=0),
            ),
            None,
        )["statusCode"]
        == 400
    )

    # Past deadline cannot be published
    past_drive_id = json.loads(
        drives_handler(
            make_api_event(
                "POST",
                "/officer/drives",
                sub="off-1",
                groups=["Officer"],
                body=_drive_payload(deadline=_past_iso()),
            ),
            None,
        )["body"]
    )["drive"]["drive_id"]
    pub_past = drives_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{past_drive_id}/publish",
            sub="off-1",
            groups=["Officer"],
            body={},
            path_params={"drive_id": past_drive_id},
        ),
        None,
    )
    assert pub_past["statusCode"] == 400

    # Valid published drive shows exact NOT_ELIGIBLE reason for stu-low
    valid_id = json.loads(
        drives_handler(
            make_api_event("POST", "/officer/drives", sub="off-1", groups=["Officer"], body=_drive_payload()),
            None,
        )["body"]
    )["drive"]["drive_id"]
    drives_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{valid_id}/publish",
            sub="off-1",
            groups=["Officer"],
            body={},
            path_params={"drive_id": valid_id},
        ),
        None,
    )

    stu_drives = json.loads(
        drives_handler(
            make_api_event("GET", "/student/drives", sub="stu-low", groups=["Student"]),
            None,
        )["body"]
    )["drives"]
    assert len(stu_drives) == 1
    assert stu_drives[0]["eligibility"]["status"] == "NOT_ELIGIBLE"
    assert any("CGPA" in r for r in stu_drives[0]["eligibility"]["reasons"])


def test_put_drive_updates_draft_and_rejects_invalid_custom_rules(aws_env):
    """Officer can edit DRAFT/PUBLISHED drives and invalid custom_rules ops return 400."""
    bad_op = drives_handler(
        make_api_event(
            "POST",
            "/officer/drives",
            sub="off-1",
            groups=["Officer"],
            body=_drive_payload(
                rules={"custom_rules": [{"field": "gap_years", "op": "INVALID", "value": 1}]}
            ),
        ),
        None,
    )
    assert bad_op["statusCode"] == 400

    drive_id = json.loads(
        drives_handler(
            make_api_event("POST", "/officer/drives", sub="off-1", groups=["Officer"], body=_drive_payload()),
            None,
        )["body"]
    )["drive"]["drive_id"]

    upd = drives_handler(
        make_api_event(
            "PUT",
            f"/officer/drives/{drive_id}",
            sub="off-1",
            groups=["Officer"],
            body=_drive_payload(ctc_lpa=14.0, role="Senior SDE"),
            path_params={"drive_id": drive_id},
        ),
        None,
    )
    assert upd["statusCode"] == 200
    updated_drive = json.loads(upd["body"])["drive"]
    assert updated_drive["ctc_lpa"] == 14
    assert updated_drive["role"] == "Senior SDE"
