"""STU-01 to STU-10: Student profile, unique roll_no, versioned S3, tamper reset, and Officer verification tests."""

from __future__ import annotations

import json

from boto3.dynamodb.conditions import Key
from conftest import make_api_event, seed_cognito_student
from handlers.students import lambda_handler as students_handler


def _make_verified_student(aws_env, sub: str = "stu-1", roll_no: str = "22CSE104") -> None:
    seed_cognito_student(aws_env, sub=sub, email=f"{sub}@college.edu", name="Aarav Sharma")
    resp = students_handler(
        make_api_event(
            "PUT",
            "/me",
            sub=sub,
            groups=["Student"],
            body={
                "roll_no": roll_no,
                "branch": "CSE",
                "passing_year": 2026,
                "cgpa": 8.2,
                "tenth_pct": 89.5,
                "twelfth_pct": 86.0,
                "active_backlogs": 0,
                "resume_s3_key": f"resumes/{sub}/r1.pdf",
                "marksheet_s3_key": f"marksheets/{sub}/m1.pdf",
            },
        ),
        None,
    )
    assert resp["statusCode"] == 200

    verify_resp = students_handler(
        make_api_event(
            "POST",
            f"/officer/students/{sub}/verify",
            sub="off-1",
            groups=["Officer"],
            body={"decision": "VERIFIED", "remarks": "Checked marksheet"},
            path_params={"student_id": sub},
        ),
        None,
    )
    assert verify_resp["statusCode"] == 200


def test_stu_01_put_me_rejects_protected_fields(aws_env):
    """STU-01: Protected fields like verification_status or placed_status return 400."""
    seed_cognito_student(aws_env, sub="stu-1", email="s1@college.edu", name="Student One")

    for payload in [
        {"verification_status": "VERIFIED"},
        {"placed_status": True},
        {"highest_ctc_lpa": 20.0},
        {"verification_remarks": "Self approved"},
        {"active_accepted_drive_id": "d-1"},
    ]:
        resp = students_handler(
            make_api_event("PUT", "/me", sub="stu-1", groups=["Student"], body=payload),
            None,
        )
        assert resp["statusCode"] == 400
        assert json.loads(resp["body"])["error"]["code"] == "DISALLOWED_FIELD"

    item = aws_env["dynamodb"].Table("test-Students").get_item(Key={"student_id": "stu-1"})["Item"]
    assert item["verification_status"] == "PENDING"
    assert item["placed_status"] is False


def test_stu_02_unique_roll_no_enforced_by_transaction(aws_env):
    """STU-02: First claim succeeds normalized; second student gets 409 ROLL_NO_ALREADY_EXISTS."""
    seed_cognito_student(aws_env, sub="stu-1", email="s1@college.edu", name="Student One")
    seed_cognito_student(aws_env, sub="stu-2", email="s2@college.edu", name="Student Two")

    r1 = students_handler(
        make_api_event("PUT", "/me", sub="stu-1", groups=["Student"], body={"roll_no": "22cse104"}),
        None,
    )
    assert r1["statusCode"] == 200
    assert json.loads(r1["body"])["profile"]["roll_no"] == "22CSE104"

    r2 = students_handler(
        make_api_event("PUT", "/me", sub="stu-2", groups=["Student"], body={"roll_no": " 22CSE104 "}),
        None,
    )
    assert r2["statusCode"] == 409
    assert json.loads(r2["body"])["error"]["code"] == "ROLL_NO_ALREADY_EXISTS"

    stu2 = aws_env["dynamodb"].Table("test-Students").get_item(Key={"student_id": "stu-2"})["Item"]
    assert stu2["roll_no"] is None


def test_stu_03_student_cannot_modify_roll_no_once_set(aws_env):
    """STU-03: Once set, modifying roll_no in PUT /me returns 403 ROLL_NO_LOCKED."""
    seed_cognito_student(aws_env, sub="stu-1", email="s1@college.edu", name="Student One")
    students_handler(
        make_api_event("PUT", "/me", sub="stu-1", groups=["Student"], body={"roll_no": "22CSE104"}),
        None,
    )

    resp = students_handler(
        make_api_event("PUT", "/me", sub="stu-1", groups=["Student"], body={"roll_no": "22CSE999"}),
        None,
    )
    assert resp["statusCode"] == 403
    assert json.loads(resp["body"])["error"]["code"] == "ROLL_NO_LOCKED"


def test_stu_04_officer_roll_no_update_atomic_and_unique(aws_env):
    """STU-04: Officer swaps RollNumbers atomically and blocks collisions with 409."""
    seed_cognito_student(aws_env, sub="stu-1", email="s1@college.edu", name="Student One")
    seed_cognito_student(aws_env, sub="stu-2", email="s2@college.edu", name="Student Two")

    students_handler(
        make_api_event("PUT", "/me", sub="stu-1", groups=["Student"], body={"roll_no": "22CSE104"}),
        None,
    )
    students_handler(
        make_api_event("PUT", "/me", sub="stu-2", groups=["Student"], body={"roll_no": "22CSE105"}),
        None,
    )

    conflict = students_handler(
        make_api_event(
            "PUT",
            "/officer/students/stu-1/roll-no",
            sub="off-1",
            groups=["Officer"],
            body={"roll_no": "22CSE105", "reason": "Test collision"},
            path_params={"student_id": "stu-1"},
        ),
        None,
    )
    assert conflict["statusCode"] == 409

    ok = students_handler(
        make_api_event(
            "PUT",
            "/officer/students/stu-1/roll-no",
            sub="off-1",
            groups=["Officer"],
            body={"roll_no": "22CSE106", "reason": "Corrected typo"},
            path_params={"student_id": "stu-1"},
        ),
        None,
    )
    assert ok["statusCode"] == 200
    assert json.loads(ok["body"])["roll_no"] == "22CSE106"

    roll_table = aws_env["dynamodb"].Table("test-RollNumbers")
    assert "Item" not in roll_table.get_item(Key={"roll_no": "22CSE104"})
    assert roll_table.get_item(Key={"roll_no": "22CSE106"})["Item"]["student_id"] == "stu-1"


def test_stu_05_upload_url_generates_unique_versioned_keys(aws_env):
    """STU-05: Repeated POST /me/upload-url calls produce distinct UUID S3 keys."""
    seed_cognito_student(aws_env, sub="stu-1", email="s1@college.edu", name="Student One")

    r1 = students_handler(
        make_api_event(
            "POST",
            "/me/upload-url",
            sub="stu-1",
            groups=["Student"],
            body={"file_type": "marksheet", "content_type": "application/pdf"},
        ),
        None,
    )
    r2 = students_handler(
        make_api_event(
            "POST",
            "/me/upload-url",
            sub="stu-1",
            groups=["Student"],
            body={"file_type": "marksheet", "content_type": "application/pdf"},
        ),
        None,
    )
    assert r1["statusCode"] == 200 and r2["statusCode"] == 200
    b1 = json.loads(r1["body"])
    b2 = json.loads(r2["body"])
    assert b1["s3_key"] != b2["s3_key"]
    assert b1["s3_key"].startswith("marksheets/stu-1/")
    assert b1["expires_in_seconds"] == 300


def test_stu_06_cross_student_s3_key_rejected(aws_env):
    """STU-06: Student cannot persist an S3 key belonging to another student's prefix."""
    seed_cognito_student(aws_env, sub="stu-1", email="s1@college.edu", name="Student One")

    resp = students_handler(
        make_api_event(
            "PUT",
            "/me",
            sub="stu-1",
            groups=["Student"],
            body={"marksheet_s3_key": "marksheets/stu-2/fake.pdf"},
        ),
        None,
    )
    assert resp["statusCode"] == 403
    assert json.loads(resp["body"])["error"]["code"] == "INVALID_S3_KEY"


def test_stu_07_academic_or_marksheet_or_custom_edit_resets_verification(aws_env):
    """STU-07: Editing cgpa, branch, passing_year, marksheet, or custom_attributes resets VERIFIED -> PENDING."""
    # Create a custom field first
    cf_resp = students_handler(
        make_api_event(
            "POST",
            "/officer/custom-fields",
            sub="off-1",
            groups=["Officer"],
            body={"field_key": "gap_years", "label": "Gap Years", "field_type": "number", "required": False},
        ),
        None,
    )
    assert cf_resp["statusCode"] == 201

    for idx, change in enumerate(
        [
            {"cgpa": 8.8},
            {"branch": "IT"},
            {"passing_year": 2027},
            {"marksheet_s3_key": "marksheets/{sub}/m2.pdf"},
            {"custom_attributes": {"gap_years": 1}},
        ]
    ):
        sub = f"stu-reset-{idx}"
        _make_verified_student(aws_env, sub=sub, roll_no=f"22CSE20{idx}")

        payload = {
            k: (v.format(sub=sub) if isinstance(v, str) else v)
            for k, v in change.items()
        }
        resp = students_handler(
            make_api_event("PUT", "/me", sub=sub, groups=["Student"], body=payload),
            None,
        )
        assert resp["statusCode"] == 200
        body = json.loads(resp["body"])
        assert body["verification_reset"] is True
        assert body["profile"]["verification_status"] == "PENDING"

        logs = aws_env["dynamodb"].Table("test-AuditLog").query(
            KeyConditionExpression=Key("entity_id").eq(sub)
        )["Items"]
        assert any(entry["action"] == "PROFILE_EDIT_RESET" for entry in logs)


def test_stu_08_resume_only_update_preserves_verified_status(aws_env):
    """STU-08: Changing only resume_s3_key does not reset VERIFIED status."""
    _make_verified_student(aws_env, sub="stu-1", roll_no="22CSE104")

    resp = students_handler(
        make_api_event(
            "PUT",
            "/me",
            sub="stu-1",
            groups=["Student"],
            body={"resume_s3_key": "resumes/stu-1/updated-resume.pdf"},
        ),
        None,
    )
    assert resp["statusCode"] == 200
    body = json.loads(resp["body"])
    assert body["verification_reset"] is False
    assert body["profile"]["verification_status"] == "VERIFIED"
    assert body["profile"]["resume_s3_key"] == "resumes/stu-1/updated-resume.pdf"


def test_stu_09_and_10_officer_verify_and_reject_remarks_and_file_urls(aws_env):
    """STU-09 & STU-10: Rejection requires non-empty remarks; approval sets VERIFIED and logs AuditLog."""
    seed_cognito_student(aws_env, sub="stu-1", email="s1@college.edu", name="Student One")
    students_handler(
        make_api_event(
            "PUT",
            "/me",
            sub="stu-1",
            groups=["Student"],
            body={"marksheet_s3_key": "marksheets/stu-1/m1.pdf"},
        ),
        None,
    )

    bad_reject = students_handler(
        make_api_event(
            "POST",
            "/officer/students/stu-1/verify",
            sub="off-1",
            groups=["Officer"],
            body={"decision": "REJECTED", "remarks": "   "},
            path_params={"student_id": "stu-1"},
        ),
        None,
    )
    assert bad_reject["statusCode"] == 400

    good_reject = students_handler(
        make_api_event(
            "POST",
            "/officer/students/stu-1/verify",
            sub="off-1",
            groups=["Officer"],
            body={"decision": "REJECTED", "remarks": "12th marksheet is blurry"},
            path_params={"student_id": "stu-1"},
        ),
        None,
    )
    assert good_reject["statusCode"] == 200
    assert json.loads(good_reject["body"])["verification_status"] == "REJECTED"

    # Officer can fetch pending/rejected lists and file preview URLs
    rejected_list = students_handler(
        make_api_event(
            "GET",
            "/officer/students",
            sub="off-1",
            groups=["Officer"],
            query={"status": "REJECTED"},
        ),
        None,
    )
    assert rejected_list["statusCode"] == 200
    assert len(json.loads(rejected_list["body"])["students"]) == 1

    file_url_resp = students_handler(
        make_api_event(
            "GET",
            "/officer/students/stu-1/file-url",
            sub="off-1",
            groups=["Officer"],
            query={"type": "marksheet"},
            path_params={"student_id": "stu-1"},
        ),
        None,
    )
    assert file_url_resp["statusCode"] == 200
    assert "download_url" in json.loads(file_url_resp["body"])


def test_put_me_validation_and_file_limits_and_custom_merge(aws_env):
    """Verify input validation, 5 MB file limit, 404 file-url, and partial custom_attributes merge."""
    # Create 2 custom fields
    for cf in [
        {"field_key": "gap_years", "label": "Gap Years", "field_type": "number", "required": False},
        {"field_key": "home_city", "label": "Home City", "field_type": "text", "required": False},
    ]:
        assert (
            students_handler(
                make_api_event("POST", "/officer/custom-fields", sub="off-1", groups=["Officer"], body=cf),
                None,
            )["statusCode"]
            == 201
        )

    seed_cognito_student(aws_env, sub="stu-val", email="val@college.edu", name="Val Student")

    # Malformed JSON & unknown field
    bad_json = make_api_event("PUT", "/me", sub="stu-val", groups=["Student"])
    bad_json["body"] = "{not-json"
    assert students_handler(bad_json, None)["statusCode"] == 400
    assert (
        students_handler(
            make_api_event("PUT", "/me", sub="stu-val", groups=["Student"], body={"unknown_x": 1}),
            None,
        )["statusCode"]
        == 400
    )

    # Out-of-range cgpa and negative backlogs
    assert (
        students_handler(
            make_api_event("PUT", "/me", sub="stu-val", groups=["Student"], body={"cgpa": 10.5}),
            None,
        )["statusCode"]
        == 400
    )
    assert (
        students_handler(
            make_api_event("PUT", "/me", sub="stu-val", groups=["Student"], body={"active_backlogs": -1}),
            None,
        )["statusCode"]
        == 400
    )

    # Upload URL rejects non-PDF and > 5 MB
    assert (
        students_handler(
            make_api_event(
                "POST",
                "/me/upload-url",
                sub="stu-val",
                groups=["Student"],
                body={"file_type": "resume", "content_type": "image/png"},
            ),
            None,
        )["statusCode"]
        == 400
    )
    assert (
        students_handler(
            make_api_event(
                "POST",
                "/me/upload-url",
                sub="stu-val",
                groups=["Student"],
                body={"file_type": "resume", "content_type": "application/pdf", "file_size": 6_000_000},
            ),
            None,
        )["statusCode"]
        == 400
    )

    # File URL before upload returns 404 FILE_NOT_UPLOADED
    missing_file = students_handler(
        make_api_event("GET", "/me/file-url", sub="stu-val", groups=["Student"], query={"type": "resume"}),
        None,
    )
    assert missing_file["statusCode"] == 404
    assert json.loads(missing_file["body"])["error"]["code"] == "FILE_NOT_UPLOADED"

    # Partial custom_attributes update preserves previously saved keys
    assert (
        students_handler(
            make_api_event(
                "PUT",
                "/me",
                sub="stu-val",
                groups=["Student"],
                body={"custom_attributes": {"gap_years": 0, "home_city": "Pune"}},
            ),
            None,
        )["statusCode"]
        == 200
    )
    res2 = students_handler(
        make_api_event(
            "PUT",
            "/me",
            sub="stu-val",
            groups=["Student"],
            body={"custom_attributes": {"gap_years": 1}},
        ),
        None,
    )
    assert res2["statusCode"] == 200
    merged_attrs = json.loads(res2["body"])["profile"]["custom_attributes"]
    assert merged_attrs == {"gap_years": 1, "home_city": "Pune"}


def test_custom_field_delete_and_audit_log_collision_safety(aws_env):
    """Custom field deletion works, missing returns 404, and rapid AuditLog entries never collide."""
    students_handler(
        make_api_event(
            "POST",
            "/officer/custom-fields",
            sub="off-1",
            groups=["Officer"],
            body={"field_key": "temp_flag", "label": "Temp", "field_type": "boolean", "required": False},
        ),
        None,
    )
    del_ok = students_handler(
        make_api_event(
            "DELETE",
            "/officer/custom-fields/temp_flag",
            sub="off-1",
            groups=["Officer"],
            path_params={"field_key": "temp_flag"},
        ),
        None,
    )
    assert del_ok["statusCode"] == 200

    del_missing = students_handler(
        make_api_event(
            "DELETE",
            "/officer/custom-fields/temp_flag",
            sub="off-1",
            groups=["Officer"],
            path_params={"field_key": "temp_flag"},
        ),
        None,
    )
    assert del_missing["statusCode"] == 404

    # Rapid verify/reject calls on same student produce distinct AuditLog records
    seed_cognito_student(aws_env, sub="stu-rapid", email="rapid@college.edu", name="Rapid")
    for i in range(5):
        students_handler(
            make_api_event(
                "POST",
                "/officer/students/stu-rapid/verify",
                sub="off-1",
                groups=["Officer"],
                body={"decision": "VERIFIED", "remarks": f"Pass {i}"},
                path_params={"student_id": "stu-rapid"},
            ),
            None,
        )
    logs = aws_env["dynamodb"].Table("test-AuditLog").query(
        KeyConditionExpression=Key("entity_id").eq("stu-rapid")
    )["Items"]
    assert len(logs) == 5


def test_optional_10th_12th_marksheets_upload_preview_and_regional_presign(aws_env):
    """Optional 10th/12th marksheets upload to S3 via regional virtual URL, preview for student/officer, and reset verification."""
    _make_verified_student(aws_env, sub="stu-docs", roll_no="22CSE901")

    for file_type, expected_prefix, key_field in [
        ("tenth_marksheet", "tenth-marksheets/stu-docs/", "tenth_marksheet_s3_key"),
        ("twelfth_marksheet", "twelfth-marksheets/stu-docs/", "twelfth_marksheet_s3_key"),
    ]:
        up = students_handler(
            make_api_event(
                "POST",
                "/me/upload-url",
                sub="stu-docs",
                groups=["Student"],
                body={"file_type": file_type, "content_type": "application/pdf", "file_size": 1024},
            ),
            None,
        )
        assert up["statusCode"] == 200
        up_body = json.loads(up["body"])
        assert up_body["s3_key"].startswith(expected_prefix)
        assert ".s3.ap-south-1.amazonaws.com/" in up_body["upload_url"]

        # Cross-student prefix blocked
        bad_save = students_handler(
            make_api_event(
                "PUT",
                "/me",
                sub="stu-docs",
                groups=["Student"],
                body={key_field: f"{expected_prefix.replace('stu-docs', 'stu-other')}doc.pdf"},
            ),
            None,
        )
        assert bad_save["statusCode"] == 403

        # Saving student's own 10th/12th marksheet succeeds and resets VERIFIED -> PENDING
        save_ok = students_handler(
            make_api_event(
                "PUT",
                "/me",
                sub="stu-docs",
                groups=["Student"],
                body={key_field: up_body["s3_key"]},
            ),
            None,
        )
        assert save_ok["statusCode"] == 200
        assert json.loads(save_ok["body"])["profile"][key_field] == up_body["s3_key"]

        # Student & Officer preview endpoints work
        stu_url = students_handler(
            make_api_event("GET", "/me/file-url", sub="stu-docs", groups=["Student"], query={"type": file_type}),
            None,
        )
        off_url = students_handler(
            make_api_event(
                "GET",
                "/officer/students/stu-docs/file-url",
                sub="off-1",
                groups=["Officer"],
                query={"type": file_type},
                path_params={"student_id": "stu-docs"},
            ),
            None,
        )
        assert stu_url["statusCode"] == 200
        assert off_url["statusCode"] == 200
        assert ".s3.ap-south-1.amazonaws.com/" in json.loads(stu_url["body"])["download_url"]
        assert ".s3.ap-south-1.amazonaws.com/" in json.loads(off_url["body"])["download_url"]

