"""APP-01 to APP-11: Applications, Snapshots, Bulk CSV, and Offer Transaction tests."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from boto3.dynamodb.conditions import Key
from conftest import make_api_event, seed_cognito_student
from handlers.applications import lambda_handler as apps_handler
from handlers.drives import lambda_handler as drives_handler
from handlers.students import lambda_handler as students_handler


def _future_iso(hours: int = 48) -> str:
    return (datetime.now(timezone.utc) + timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")


def _past_iso(hours: int = 1) -> str:
    return (datetime.now(timezone.utc) - timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")


def _setup_verified_student(aws_env, sub: str, roll_no: str, cgpa: float = 8.4):
    seed_cognito_student(aws_env, sub=sub, email=f"{sub}@college.edu", name=f"Student {roll_no}")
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
                    "tenth_pct": 88.0,
                    "twelfth_pct": 86.0,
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


def _create_published_drive(
    company_name: str,
    ctc_lpa: float,
    min_cgpa: float = 7.0,
    deadline: str | None = None,
    multiplier: float = 1.5,
) -> str:
    create_resp = drives_handler(
        make_api_event(
            "POST",
            "/officer/drives",
            sub="off-1",
            groups=["Officer"],
            body={
                "company_name": company_name,
                "role": "Software Engineer",
                "ctc_lpa": ctc_lpa,
                "location": "Bengaluru",
                "description": "Role",
                "deadline": deadline or _future_iso(),
                "rules": {
                    "min_cgpa": min_cgpa,
                    "min_10th_pct": 60,
                    "min_12th_pct": 60,
                    "max_active_backlogs": 0,
                    "allowed_branches": ["CSE", "IT"],
                    "allowed_passing_years": [2026],
                    "allow_already_placed": True,
                    "dream_offer_multiplier": multiplier,
                    "any_of": [],
                    "custom_rules": [],
                },
            },
        ),
        None,
    )
    drive_id = json.loads(create_resp["body"])["drive"]["drive_id"]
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
    return drive_id


def test_app_01_02_04_apply_snapshot_and_duplicate_block(aws_env):
    """APP-01, APP-02, APP-04: Apply saves full snapshot, blocks duplicate 409, and resists rule edits."""
    _setup_verified_student(aws_env, sub="stu-1", roll_no="22CSE104", cgpa=7.5)
    drive_id = _create_published_drive("Acme Corp", ctc_lpa=10.0, min_cgpa=7.0)

    r1 = apps_handler(
        make_api_event(
            "POST",
            f"/student/drives/{drive_id}/apply",
            sub="stu-1",
            groups=["Student"],
            body={},
            path_params={"drive_id": drive_id},
        ),
        None,
    )
    assert r1["statusCode"] == 201
    assert json.loads(r1["body"])["application"]["status"] == "APPLIED"

    # Duplicate apply -> 409
    r2 = apps_handler(
        make_api_event(
            "POST",
            f"/student/drives/{drive_id}/apply",
            sub="stu-1",
            groups=["Student"],
            body={},
            path_params={"drive_id": drive_id},
        ),
        None,
    )
    assert r2["statusCode"] == 409
    assert json.loads(r2["body"])["error"]["code"] == "ALREADY_APPLIED"

    # Officer raises min_cgpa to 9.0 later -> existing snapshot preserves 7.0 & 7.5
    drives_handler(
        make_api_event(
            "PUT",
            f"/officer/drives/{drive_id}",
            sub="off-1",
            groups=["Officer"],
            body={
                "company_name": "Acme Corp",
                "role": "Software Engineer",
                "ctc_lpa": 10.0,
                "deadline": _future_iso(),
                "rules": {"min_cgpa": 9.0, "allowed_branches": ["CSE"]},
            },
            path_params={"drive_id": drive_id},
        ),
        None,
    )

    stored = aws_env["dynamodb"].Table("test-Applications").get_item(
        Key={"drive_id": drive_id, "student_id": "stu-1"}
    )["Item"]
    assert stored["snapshot"]["student"]["cgpa"] == Decimal("7.5")
    assert stored["snapshot"]["rules"]["min_cgpa"] == Decimal("7.0")
    assert stored["snapshot"]["ctc_lpa"] == Decimal("10.0")
    assert stored["snapshot"]["eligibility"]["status"] == "ELIGIBLE"


def test_app_03_closed_and_past_deadline_and_ineligible_blocked(aws_env):
    """APP-03: Apply rejects CLOSED drives, past deadlines, and ineligible students."""
    _setup_verified_student(aws_env, sub="stu-1", roll_no="22CSE104", cgpa=6.5)
    drive_id = _create_published_drive("Beta Inc", ctc_lpa=8.0, min_cgpa=7.0)

    # Ineligible -> 403
    inelig = apps_handler(
        make_api_event(
            "POST",
            f"/student/drives/{drive_id}/apply",
            sub="stu-1",
            groups=["Student"],
            body={},
            path_params={"drive_id": drive_id},
        ),
        None,
    )
    assert inelig["statusCode"] == 403

    # Closed -> 409 DRIVE_CLOSED
    drives_handler(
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
    closed_resp = apps_handler(
        make_api_event(
            "POST",
            f"/student/drives/{drive_id}/apply",
            sub="stu-1",
            groups=["Student"],
            body={},
            path_params={"drive_id": drive_id},
        ),
        None,
    )
    assert closed_resp["statusCode"] == 409
    assert json.loads(closed_resp["body"])["error"]["code"] == "DRIVE_CLOSED"

    # Past deadline -> 409 DEADLINE_PASSED
    drive_exp = _create_published_drive("Gamma LLC", ctc_lpa=8.0, min_cgpa=6.0)
    aws_env["dynamodb"].Table("test-Drives").update_item(
        Key={"drive_id": drive_exp},
        UpdateExpression="SET deadline = :dl",
        ExpressionAttributeValues={":dl": _past_iso()},
    )
    exp_resp = apps_handler(
        make_api_event(
            "POST",
            f"/student/drives/{drive_exp}/apply",
            sub="stu-1",
            groups=["Student"],
            body={},
            path_params={"drive_id": drive_exp},
        ),
        None,
    )
    assert exp_resp["statusCode"] == 409
    assert json.loads(exp_resp["body"])["error"]["code"] == "DEADLINE_PASSED"


def test_app_05_06_07_bulk_csv_rounds_and_closed_continuity(aws_env):
    """APP-05, APP-06, APP-07: Bulk CSV matches by roll_no, reports missing/non-applied, keeps placed_status=false on SELECTED, works on CLOSED."""
    _setup_verified_student(aws_env, sub="stu-1", roll_no="22CSE101")
    _setup_verified_student(aws_env, sub="stu-2", roll_no="22CSE102")
    drive_id = _create_published_drive("Delta Tech", ctc_lpa=12.0)

    # Only stu-1 applies; stu-2 does not
    assert (
        apps_handler(
            make_api_event(
                "POST",
                f"/student/drives/{drive_id}/apply",
                sub="stu-1",
                groups=["Student"],
                body={},
                path_params={"drive_id": drive_id},
            ),
            None,
        )["statusCode"]
        == 201
    )

    # Close drive first — bulk CSV must still work after closing
    drives_handler(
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

    csv_text = (
        "roll_no,round,result,remarks\n"
        "22CSE101,HR Interview,SELECTED,=cmd('calc') Offered SDE\n"
        "22CSE102,HR Interview,PASSED,Did not apply\n"
        "22CSE999,HR Interview,REJECTED,Unknown student\n"
    )
    csv_resp = apps_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{drive_id}/rounds/bulk-csv",
            sub="off-1",
            groups=["Officer"],
            body={"csv_content": csv_text},
            path_params={"drive_id": drive_id},
        ),
        None,
    )
    assert csv_resp["statusCode"] == 200
    body = json.loads(csv_resp["body"])
    assert body["updated_count"] == 1
    assert body["unknown_roll_numbers"] == ["22CSE999"]
    assert body["not_applied_roll_numbers"] == ["22CSE102"]

    # SELECTED must NOT set placed_status = True; formula char '=' stripped from remarks
    stu1 = aws_env["dynamodb"].Table("test-Students").get_item(Key={"student_id": "stu-1"})["Item"]
    assert stu1["placed_status"] is False
    app1 = aws_env["dynamodb"].Table("test-Applications").get_item(
        Key={"drive_id": drive_id, "student_id": "stu-1"}
    )["Item"]
    assert app1["status"] == "SELECTED"
    assert not app1["round_history"][0]["remarks"].startswith("=")


def test_app_08_09_10_11_offer_accept_supersede_and_decline_transactions(aws_env):
    """APP-08 to APP-11: Multiple SELECTED, atomic accept, Dream-Offer SUPERSEDED (even when CLOSED), and final DECLINED."""
    _setup_verified_student(aws_env, sub="stu-1", roll_no="22CSE101", cgpa=9.0)

    drive_a = _create_published_drive("Company A", ctc_lpa=6.0)
    drive_b = _create_published_drive("Company B", ctc_lpa=9.0, multiplier=1.5)
    drive_c = _create_published_drive("Company C", ctc_lpa=8.0, multiplier=1.5)

    for did in [drive_a, drive_b, drive_c]:
        assert (
            apps_handler(
                make_api_event(
                    "POST",
                    f"/student/drives/{did}/apply",
                    sub="stu-1",
                    groups=["Student"],
                    body={},
                    path_params={"drive_id": did},
                ),
                None,
            )["statusCode"]
            == 201
        )
        assert (
            apps_handler(
                make_api_event(
                    "POST",
                    f"/officer/drives/{did}/rounds/bulk-csv",
                    sub="off-1",
                    groups=["Officer"],
                    body={"csv_content": "roll_no,round,result,remarks\n22CSE101,Final,SELECTED,Congrats"},
                    path_params={"drive_id": did},
                ),
                None,
            )["statusCode"]
            == 200
        )

    # Close Drive B — student must still be able to accept Drive B later
    drives_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{drive_b}/close",
            sub="off-1",
            groups=["Officer"],
            body={},
            path_params={"drive_id": drive_b},
        ),
        None,
    )

    # Accept Drive A (6.0 LPA)
    acc_a = apps_handler(
        make_api_event(
            "POST",
            f"/student/applications/{drive_a}/accept-offer",
            sub="stu-1",
            groups=["Student"],
            body={},
            path_params={"drive_id": drive_a},
        ),
        None,
    )
    assert acc_a["statusCode"] == 200
    assert json.loads(acc_a["body"])["placed_status"] is True

    # Try accepting Drive C (8.0 LPA < 6.0 * 1.5 = 9.0 LPA) -> 403
    acc_c = apps_handler(
        make_api_event(
            "POST",
            f"/student/applications/{drive_c}/accept-offer",
            sub="stu-1",
            groups=["Student"],
            body={},
            path_params={"drive_id": drive_c},
        ),
        None,
    )
    assert acc_c["statusCode"] == 403
    assert json.loads(acc_c["body"])["error"]["code"] == "DREAM_OFFER_THRESHOLD_NOT_MET"

    # Decline Drive C requires confirm=true, sets DECLINED permanently
    bad_dec = apps_handler(
        make_api_event(
            "POST",
            f"/student/applications/{drive_c}/decline-offer",
            sub="stu-1",
            groups=["Student"],
            body={},
            path_params={"drive_id": drive_c},
        ),
        None,
    )
    assert bad_dec["statusCode"] == 400

    dec_c = apps_handler(
        make_api_event(
            "POST",
            f"/student/applications/{drive_c}/decline-offer",
            sub="stu-1",
            groups=["Student"],
            body={"confirm": True},
            path_params={"drive_id": drive_c},
        ),
        None,
    )
    assert dec_c["statusCode"] == 200
    assert json.loads(dec_c["body"])["status"] == "DECLINED"

    # Re-accepting DECLINED Drive C -> 409
    re_acc_c = apps_handler(
        make_api_event(
            "POST",
            f"/student/applications/{drive_c}/accept-offer",
            sub="stu-1",
            groups=["Student"],
            body={},
            path_params={"drive_id": drive_c},
        ),
        None,
    )
    assert re_acc_c["statusCode"] == 409

    # Accept Drive B (9.0 LPA >= 6.0 * 1.5) even though Drive B is CLOSED -> Drive A becomes SUPERSEDED
    acc_b = apps_handler(
        make_api_event(
            "POST",
            f"/student/applications/{drive_b}/accept-offer",
            sub="stu-1",
            groups=["Student"],
            body={},
            path_params={"drive_id": drive_b},
        ),
        None,
    )
    assert acc_b["statusCode"] == 200
    b_body = json.loads(acc_b["body"])
    assert b_body["superseded_drive_id"] == drive_a
    assert b_body["highest_ctc_lpa"] == 9

    apps_tbl = aws_env["dynamodb"].Table("test-Applications")
    assert apps_tbl.get_item(Key={"drive_id": drive_a, "student_id": "stu-1"})["Item"]["status"] == "SUPERSEDED"
    assert apps_tbl.get_item(Key={"drive_id": drive_b, "student_id": "stu-1"})["Item"]["status"] == "OFFER_ACCEPTED"

    stu = aws_env["dynamodb"].Table("test-Students").get_item(Key={"student_id": "stu-1"})["Item"]
    assert stu["active_accepted_drive_id"] == drive_b
    assert stu["highest_ctc_lpa"] == Decimal("9.0")

    logs = aws_env["dynamodb"].Table("test-AuditLog").query(
        KeyConditionExpression=Key("entity_id").eq("stu-1")
    )["Items"]
    assert sum(1 for l in logs if l["action"] == "OFFER_ACCEPTED") == 2
    assert any(l["action"] == "OFFER_DECLINED" for l in logs)

    # New application to a 10 LPA drive (< 9 * 1.5 = 13.5 LPA) is now ineligible
    drive_d = _create_published_drive("Company D", ctc_lpa=10.0, multiplier=1.5)
    apply_d = apps_handler(
        make_api_event(
            "POST",
            f"/student/drives/{drive_d}/apply",
            sub="stu-1",
            groups=["Student"],
            body={},
            path_params={"drive_id": drive_d},
        ),
        None,
    )
    assert apply_d["statusCode"] == 403


def test_accept_offer_blocked_when_allow_already_placed_false_and_csv_skips_terminal(aws_env):
    """Accepting a second SELECTED offer fails 403 if drive has allow_already_placed=false, and bulk CSV skips terminal offers."""
    _setup_verified_student(aws_env, sub="stu-1", roll_no="22CSE101", cgpa=9.0)
    drive_1 = _create_published_drive("First Co", ctc_lpa=5.0)

    # Second drive has allow_already_placed = False
    d2_resp = drives_handler(
        make_api_event(
            "POST",
            "/officer/drives",
            sub="off-1",
            groups=["Officer"],
            body={
                "company_name": "Unplaced Only Co",
                "role": "SDE",
                "ctc_lpa": 15.0,
                "deadline": _future_iso(),
                "rules": {
                    "min_cgpa": 7.0,
                    "allowed_branches": ["CSE"],
                    "allow_already_placed": False,
                    "dream_offer_multiplier": 1.5,
                },
            },
        ),
        None,
    )
    drive_2 = json.loads(d2_resp["body"])["drive"]["drive_id"]
    drives_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{drive_2}/publish",
            sub="off-1",
            groups=["Officer"],
            body={},
            path_params={"drive_id": drive_2},
        ),
        None,
    )

    # Student applies to both while unplaced, gets SELECTED in both
    for did in [drive_1, drive_2]:
        assert (
            apps_handler(
                make_api_event(
                    "POST",
                    f"/student/drives/{did}/apply",
                    sub="stu-1",
                    groups=["Student"],
                    body={},
                    path_params={"drive_id": did},
                ),
                None,
            )["statusCode"]
            == 201
        )
        apps_handler(
            make_api_event(
                "POST",
                f"/officer/drives/{did}/rounds/bulk-csv",
                sub="off-1",
                groups=["Officer"],
                body={"csv_content": "roll_no,round,result,remarks\n22CSE101,Final,SELECTED,OK"},
                path_params={"drive_id": did},
            ),
            None,
        )

    # Accept drive_1
    assert (
        apps_handler(
            make_api_event(
                "POST",
                f"/student/applications/{drive_1}/accept-offer",
                sub="stu-1",
                groups=["Student"],
                body={},
                path_params={"drive_id": drive_1},
            ),
            None,
        )["statusCode"]
        == 200
    )

    # GET /student/applications flags drive_2 as un-acceptable
    my_apps = json.loads(
        apps_handler(
            make_api_event("GET", "/student/applications", sub="stu-1", groups=["Student"]),
            None,
        )["body"]
    )["applications"]
    d2_app = next(a for a in my_apps if a["drive_id"] == drive_2)
    assert d2_app["can_accept_offer"] is False
    assert "unplaced" in d2_app["accept_block_reason"].lower()

    # POST accept-offer on drive_2 returns 403 ALREADY_PLACED_BLOCKED
    blocked = apps_handler(
        make_api_event(
            "POST",
            f"/student/applications/{drive_2}/accept-offer",
            sub="stu-1",
            groups=["Student"],
            body={},
            path_params={"drive_id": drive_2},
        ),
        None,
    )
    assert blocked["statusCode"] == 403
    assert json.loads(blocked["body"])["error"]["code"] == "ALREADY_PLACED_BLOCKED"

    # Bulk CSV on drive_1 skips OFFER_ACCEPTED without overwriting
    csv_skip = apps_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{drive_1}/rounds/bulk-csv",
            sub="off-1",
            groups=["Officer"],
            body={"csv_content": "roll_no,round,result,remarks\n22CSE101,Final,REJECTED,Oops"},
            path_params={"drive_id": drive_1},
        ),
        None,
    )
    assert csv_skip["statusCode"] == 200
    assert json.loads(csv_skip["body"])["skipped_count"] == 1
    assert (
        aws_env["dynamodb"].Table("test-Applications").get_item(
            Key={"drive_id": drive_1, "student_id": "stu-1"}
        )["Item"]["status"]
        == "OFFER_ACCEPTED"
    )

    # Invalid CSV header returns 400
    bad_csv = apps_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{drive_1}/rounds/bulk-csv",
            sub="off-1",
            groups=["Officer"],
            body={"csv_content": "email,round\na@b.com,HR"},
            path_params={"drive_id": drive_1},
        ),
        None,
    )
    assert bad_csv["statusCode"] == 400


def test_rejected_student_locked_in_same_drive_but_eligible_for_other_drives(aws_env):
    """Once REJECTED in a drive, subsequent CSV rows in that same drive skip the student, while other drives remain open."""
    _setup_verified_student(aws_env, sub="stu-rej", roll_no="22CSE777")
    drive_a = _create_published_drive("Company Alpha", ctc_lpa=10.0)
    drive_b = _create_published_drive("Company Beta", ctc_lpa=12.0)

    for did in [drive_a, drive_b]:
        assert (
            apps_handler(
                make_api_event(
                    "POST",
                    f"/student/drives/{did}/apply",
                    sub="stu-rej",
                    groups=["Student"],
                    body={},
                    path_params={"drive_id": did},
                ),
                None,
            )["statusCode"]
            == 201
        )

    # Reject in Round 1 of Company Alpha
    r1 = apps_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{drive_a}/rounds/bulk-csv",
            sub="off-1",
            groups=["Officer"],
            body={"csv_content": "roll_no,round,result,remarks\n22CSE777,Online Test,REJECTED,Low score"},
            path_params={"drive_id": drive_a},
        ),
        None,
    )
    assert r1["statusCode"] == 200
    assert json.loads(r1["body"])["updated_count"] == 1

    # Attempt to select in Round 2 of Company Alpha -> skipped & reported
    r2 = apps_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{drive_a}/rounds/bulk-csv",
            sub="off-1",
            groups=["Officer"],
            body={"csv_content": "roll_no,round,result,remarks\n22CSE777,HR,SELECTED,Mistake"},
            path_params={"drive_id": drive_a},
        ),
        None,
    )
    assert r2["statusCode"] == 200
    r2_body = json.loads(r2["body"])
    assert r2_body["updated_count"] == 0
    assert r2_body["skipped_count"] == 1
    assert r2_body["already_rejected_roll_numbers"] == ["22CSE777"]
    assert (
        aws_env["dynamodb"].Table("test-Applications").get_item(
            Key={"drive_id": drive_a, "student_id": "stu-rej"}
        )["Item"]["status"]
        == "REJECTED"
    )

    # Same student can still be SELECTED in Company Beta (other drive)
    rb = apps_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{drive_b}/rounds/bulk-csv",
            sub="off-1",
            groups=["Officer"],
            body={"csv_content": "roll_no,round,result,remarks\n22CSE777,HR,SELECTED,Great fit"},
            path_params={"drive_id": drive_b},
        ),
        None,
    )
    assert rb["statusCode"] == 200
    assert json.loads(rb["body"])["updated_count"] == 1
    assert (
        aws_env["dynamodb"].Table("test-Applications").get_item(
            Key={"drive_id": drive_b, "student_id": "stu-rej"}
        )["Item"]["status"]
        == "SELECTED"
    )

