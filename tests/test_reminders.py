"""REM-01 to REM-03: Phase 3 daily deadline reminder cron and SMTP client tests."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from conftest import make_api_event, seed_cognito_student
from handlers.applications import lambda_handler as apps_handler
from handlers.drives import lambda_handler as drives_handler
from handlers.reminder_cron import lambda_handler as reminder_cron_handler
from handlers.students import lambda_handler as students_handler


def _iso_offset(hours: float) -> str:
    return (datetime.now(timezone.utc) + timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")


def _setup_student(
    aws_env,
    sub: str,
    roll_no: str,
    *,
    cgpa: float = 8.4,
    verify: bool = True,
) -> None:
    seed_cognito_student(aws_env, sub=sub, email=f"{sub}@college.edu", name=f"Student {sub}")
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
                    "tenth_pct": 85,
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
    if verify:
        assert (
            students_handler(
                make_api_event(
                    "POST",
                    f"/officer/students/{sub}/verify",
                    sub="off-1",
                    groups=["Officer"],
                    body={"decision": "VERIFIED", "remarks": "Verified"},
                    path_params={"student_id": sub},
                ),
                None,
            )["statusCode"]
            == 200
        )


def _create_drive(
    company: str,
    deadline_iso: str,
    *,
    publish: bool = True,
    min_cgpa: float = 7.5,
) -> str:
    resp = drives_handler(
        make_api_event(
            "POST",
            "/officer/drives",
            sub="off-1",
            groups=["Officer"],
            body={
                "company_name": company,
                "role": "SDE",
                "ctc_lpa": 12.0,
                "location": "Bengaluru",
                "description": "Engineering role",
                "deadline": deadline_iso,
                "rules": {
                    "min_cgpa": min_cgpa,
                    "min_10th_pct": 60,
                    "min_12th_pct": 60,
                    "max_active_backlogs": 0,
                    "allowed_branches": ["CSE"],
                    "allowed_passing_years": [2026],
                    "allow_already_placed": True,
                    "dream_offer_multiplier": 1.5,
                    "any_of": [],
                    "custom_rules": [],
                },
            },
        ),
        None,
    )
    assert resp["statusCode"] == 201
    drive_id = json.loads(resp["body"])["drive"]["drive_id"]
    if publish:
        pub = drives_handler(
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
        assert pub["statusCode"] == 200
    return drive_id


def _configure_smtp_env(monkeypatch, port: str = "587") -> None:
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_PORT", port)
    monkeypatch.setenv("SMTP_USER", "noreply@example.com")
    monkeypatch.setenv("SMTP_PASSWORD", "app-password")
    monkeypatch.setenv("SMTP_FROM_EMAIL", "Placement Cell <noreply@example.com>")


def test_rem_01_and_02_targets_verified_eligible_non_applied_within_24h(aws_env, monkeypatch):
    """REM-01 & REM-02: Sends SMTP only for PUBLISHED drives closing <=24h to VERIFIED, ELIGIBLE, non-applied students."""
    _configure_smtp_env(monkeypatch)
    sent_messages: list[dict] = []

    class _FakeSMTP:
        def __init__(self, host, port, timeout=15):
            self.host = host
            self.port = port

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def ehlo(self):
            return None

        def starttls(self):
            return None

        def login(self, user, password):
            return None

        def send_message(self, msg):
            sent_messages.append(
                {
                    "to": msg["To"],
                    "from": msg["From"],
                    "subject": msg["Subject"],
                    "body": msg.get_content(),
                }
            )

    monkeypatch.setattr("smtplib.SMTP", _FakeSMTP)

    # Students
    _setup_student(aws_env, "stu-target", "22CSE101", cgpa=8.5, verify=True)
    _setup_student(aws_env, "stu-applied", "22CSE102", cgpa=8.8, verify=True)
    _setup_student(aws_env, "stu-inelig", "22CSE103", cgpa=6.2, verify=True)
    _setup_student(aws_env, "stu-pend", "22CSE104", cgpa=9.1, verify=False)

    # Drives: 1 qualifying (12h), 1 >24h (40h), 1 draft (10h), 1 closed (10h)
    qualifying_id = _create_drive("Qualifying Corp", _iso_offset(12), publish=True)
    _create_drive("Far Corp", _iso_offset(40), publish=True)
    _create_drive("Draft Corp", _iso_offset(10), publish=False)
    closed_id = _create_drive("Closed Corp", _iso_offset(10), publish=True)
    assert (
        drives_handler(
            make_api_event(
                "POST",
                f"/officer/drives/{closed_id}/close",
                sub="off-1",
                groups=["Officer"],
                body={},
                path_params={"drive_id": closed_id},
            ),
            None,
        )["statusCode"]
        == 200
    )

    # Already-placed student ineligible under Dream-Offer (holding 10 LPA, new drive 12 LPA < 10 * 1.5)
    _setup_student(aws_env, "stu-placed", "22CSE105", cgpa=9.0, verify=True)
    aws_env["dynamodb"].Table("test-Students").update_item(
        Key={"student_id": "stu-placed"},
        UpdateExpression="SET placed_status = :p, highest_ctc_lpa = :c",
        ExpressionAttributeValues={":p": True, ":c": 10},
    )

    # stu-applied has already applied -> must not be emailed
    app_resp = apps_handler(
        make_api_event(
            "POST",
            f"/student/drives/{qualifying_id}/apply",
            sub="stu-applied",
            groups=["Student"],
            body={},
            path_params={"drive_id": qualifying_id},
        ),
        None,
    )
    assert app_resp["statusCode"] == 201

    res = reminder_cron_handler({}, None)
    assert res["drives_checked"] == 1
    assert res["sent_count"] == 1
    assert res["skipped_already_reminded"] == 0
    assert res["failed_count"] == 0

    assert len(sent_messages) == 1
    assert sent_messages[0]["to"] == "stu-target@college.edu"
    assert "Qualifying Corp" in sent_messages[0]["subject"]
    assert "Qualifying Corp" in sent_messages[0]["body"]


def test_rem_03_deduplication_and_failure_rollback(aws_env, monkeypatch):
    """REM-03: Second run skips already-reminded students; SMTP error rolls back Reminders lock for retry."""
    _configure_smtp_env(monkeypatch, port="465")
    _setup_student(aws_env, "stu-1", "22CSE201", cgpa=8.5, verify=True)
    _create_drive("Beta Systems", _iso_offset(8), publish=True)

    attempts = {"count": 0, "should_fail": True}

    class _FlakySMTPSSL:
        def __init__(self, host, port, timeout=15):
            pass

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def login(self, user, password):
            return None

        def send_message(self, msg):
            attempts["count"] += 1
            if attempts["should_fail"]:
                raise RuntimeError("SMTP connection dropped")

    monkeypatch.setattr("smtplib.SMTP_SSL", _FlakySMTPSSL)

    # First run fails -> lock rolled back, failed_count == 1
    first = reminder_cron_handler({}, None)
    assert first["failed_count"] == 1
    assert first["sent_count"] == 0
    assert aws_env["dynamodb"].Table("test-Reminders").scan()["Items"] == []

    # Second run succeeds -> sends 1 email and stores reminder lock
    attempts["should_fail"] = False
    second = reminder_cron_handler({}, None)
    assert second["sent_count"] == 1
    assert second["failed_count"] == 0
    assert len(aws_env["dynamodb"].Table("test-Reminders").scan()["Items"]) == 1

    # Third run deduplicates -> skips without sending
    third = reminder_cron_handler({}, None)
    assert third["sent_count"] == 0
    assert third["skipped_already_reminded"] == 1
    assert attempts["count"] == 2


def test_rem_missing_smtp_host_rolls_back_cleanly(aws_env, monkeypatch):
    """Missing or whitespace SMTP_HOST fails without crashing and leaves Reminders unlocked for retry."""
    _setup_student(aws_env, "stu-smtp", "22CSE301", cgpa=8.5, verify=True)
    _create_drive("Gamma Inc", _iso_offset(6), publish=True)

    monkeypatch.setenv("SMTP_HOST", "   ")
    monkeypatch.setenv("SMTP_PORT", "587")
    monkeypatch.setenv("SMTP_USER", "noreply@example.com")
    monkeypatch.setenv("SMTP_PASSWORD", "pass")
    monkeypatch.setenv("SMTP_FROM_EMAIL", "noreply@example.com")

    res = reminder_cron_handler({}, None)
    assert res["failed_count"] == 1
    assert res["sent_count"] == 0
    assert aws_env["dynamodb"].Table("test-Reminders").scan()["Items"] == []

