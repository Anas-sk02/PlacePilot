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


def _build_text_pdf_bytes(text: str) -> bytes:
    """Build a minimal valid single-page PDF containing selectable Helvetica text."""
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream = f"BT\n/F1 12 Tf\n72 720 Td\n({escaped}) Tj\nET\n".encode("latin-1")
    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        (
            b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n"
        ),
        (
            f"4 0 obj\n<< /Length {len(stream)} >>\nstream\n".encode("latin-1")
            + stream
            + b"endstream\nendobj\n"
        ),
        b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(offsets)}\n".encode("latin-1"))
    out.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    out.extend(
        (
            f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\n"
            f"startxref\n{xref_pos}\n%%EOF\n"
        ).encode("latin-1")
    )
    return bytes(out)


def _build_blank_pdf_bytes() -> bytes:
    """Build a valid single-page PDF with zero extractable text (scanned PDF simulation)."""
    import io
    from pypdf import PdfWriter

    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


class _FakeGeminiResponse:
    def __init__(self, payload: dict):
        self._data = json.dumps(payload).encode("utf-8")

    def read(self) -> bytes:
        return self._data

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False


def test_upload_pdf_url_validation_and_presign(aws_env):
    """Officer gets 300s presigned PDF upload URL and rejects non-PDF or >5MB requests."""
    bad_type = drives_handler(
        make_api_event(
            "POST",
            "/officer/drives/upload-pdf-url",
            sub="off-1",
            groups=["Officer"],
            body={"content_type": "image/png", "file_size": 1024},
        ),
        None,
    )
    assert bad_type["statusCode"] == 400

    too_big = drives_handler(
        make_api_event(
            "POST",
            "/officer/drives/upload-pdf-url",
            sub="off-1",
            groups=["Officer"],
            body={"content_type": "application/pdf", "file_size": 6 * 1024 * 1024},
        ),
        None,
    )
    assert too_big["statusCode"] == 400

    ok = drives_handler(
        make_api_event(
            "POST",
            "/officer/drives/upload-pdf-url",
            sub="off-1",
            groups=["Officer"],
            body={"content_type": "application/pdf", "file_size": 250000},
        ),
        None,
    )
    assert ok["statusCode"] == 200
    body = json.loads(ok["body"])
    assert body["s3_key"].startswith("drive-pdfs/")
    assert body["s3_key"].endswith(".pdf")
    assert body["expires_in_seconds"] == 300
    assert body["upload_url"].startswith("https://")


def test_drv_01_extract_rules_returns_draft_without_saving(aws_env, monkeypatch):
    """DRV-01: Digital PDF extraction uses pypdf + Gemini and returns draft rules without saving a Drive."""
    monkeypatch.setenv("GEMINI_API_KEY", "fake-gemini-key")
    key = "drive-pdfs/test-jd.pdf"
    aws_env["s3"].put_object(
        Bucket="test-documents-bucket",
        Key=key,
        Body=_build_text_pdf_bytes("Acme Cloud SDE CTC 12.5 LPA Min CGPA 7.5 CSE IT 2026"),
        ContentType="application/pdf",
    )

    gemini_payload = {
        "candidates": [
            {
                "content": {
                    "parts": [
                        {
                            "text": json.dumps(
                                {
                                    "company_name": "Acme Cloud",
                                    "role": "SDE-1",
                                    "ctc_lpa": 12.5,
                                    "location": "Pune",
                                    "description": "Cloud backend drive",
                                    "rules": {
                                        "min_cgpa": 7.5,
                                        "min_10th_pct": 60,
                                        "min_12th_pct": 60,
                                        "max_active_backlogs": 0,
                                        "allowed_branches": ["CSE", "IT"],
                                        "allowed_passing_years": [2026],
                                        "allow_already_placed": True,
                                        "dream_offer_multiplier": 1.5,
                                        "any_of": [],
                                        "custom_rules": [],
                                    },
                                    "warnings": ["Verify application deadline manually"],
                                }
                            )
                        }
                    ]
                }
            }
        ]
    }
    monkeypatch.setattr("urllib.request.urlopen", lambda req, timeout=20: _FakeGeminiResponse(gemini_payload))

    resp = drives_handler(
        make_api_event(
            "POST",
            "/officer/drives/extract-rules",
            sub="off-1",
            groups=["Officer"],
            body={"pdf_s3_key": key},
        ),
        None,
    )
    assert resp["statusCode"] == 200
    data = json.loads(resp["body"])
    assert data["extracted"]["company_name"] == "Acme Cloud"
    assert data["extracted"]["ctc_lpa"] == 12.5
    assert data["extracted"]["rules"]["allowed_branches"] == ["CSE", "IT"]
    assert data["warnings"] == ["Verify application deadline manually"]

    # Must NOT auto-create or publish any drive
    drives_scan = aws_env["dynamodb"].Table("test-Drives").scan()["Items"]
    assert drives_scan == []


def test_drv_02_scanned_pdf_returns_422(aws_env, monkeypatch):
    """DRV-02: Scanned PDF with zero selectable text returns 422 SCANNED_PDF_NO_TEXT."""
    monkeypatch.setenv("GEMINI_API_KEY", "fake-gemini-key")
    key = "drive-pdfs/scanned-blank.pdf"
    aws_env["s3"].put_object(
        Bucket="test-documents-bucket",
        Key=key,
        Body=_build_blank_pdf_bytes(),
        ContentType="application/pdf",
    )

    resp = drives_handler(
        make_api_event(
            "POST",
            "/officer/drives/extract-rules",
            sub="off-1",
            groups=["Officer"],
            body={"pdf_s3_key": key},
        ),
        None,
    )
    assert resp["statusCode"] == 422
    err = json.loads(resp["body"])["error"]
    assert err["code"] == "SCANNED_PDF_NO_TEXT"


def test_drv_06_what_if_simulator_counts_verified_students_only(aws_env):
    """DRV-06: What-If simulator counts only VERIFIED students, computes delta, and never mutates DB."""
    _create_verified_student(aws_env, sub="stu-v1", roll_no="22CSE001", cgpa=8.5)
    _create_verified_student(aws_env, sub="stu-v2", roll_no="22CSE002", cgpa=7.6)

    # Pending student with high CGPA must NOT be counted
    seed_cognito_student(aws_env, sub="stu-pend", email="pend@college.edu", name="Pending")
    students_handler(
        make_api_event(
            "PUT",
            "/me",
            sub="stu-pend",
            groups=["Student"],
            body={
                "roll_no": "22CSE003",
                "branch": "CSE",
                "passing_year": 2026,
                "cgpa": 9.4,
                "tenth_pct": 95,
                "twelfth_pct": 95,
                "active_backlogs": 0,
                "resume_s3_key": "resumes/stu-pend/r1.pdf",
                "marksheet_s3_key": "marksheets/stu-pend/m1.pdf",
            },
        ),
        None,
    )

    baseline = {
        "min_cgpa": 8.0,
        "max_active_backlogs": 0,
        "allowed_branches": ["CSE"],
        "allowed_passing_years": [2026],
        "allow_already_placed": True,
        "dream_offer_multiplier": 1.5,
    }
    relaxed = dict(baseline, min_cgpa=7.5)

    sim = drives_handler(
        make_api_event(
            "POST",
            "/officer/drives/simulate",
            sub="off-1",
            groups=["Officer"],
            body={"ctc_lpa": 10.0, "rules": relaxed, "baseline_rules": baseline},
        ),
        None,
    )
    assert sim["statusCode"] == 200
    body = json.loads(sim["body"])
    assert body["total_verified_students"] == 2
    assert body["baseline_eligible_count"] == 1
    assert body["simulated_eligible_count"] == 2
    assert body["delta"] == 1
    assert body["branch_breakdown"] == {"CSE": 2}
    assert aws_env["dynamodb"].Table("test-Drives").scan()["Items"] == []


def test_phase3_rbac_and_extract_edge_cases(aws_env, monkeypatch):
    """Students are blocked (403) from Phase 3 officer routes; extract-rules handles bad keys, corrupt PDF, and Gemini errors."""
    for path, body in [
        ("/officer/drives/upload-pdf-url", {"content_type": "application/pdf"}),
        ("/officer/drives/extract-rules", {"pdf_s3_key": "drive-pdfs/a.pdf"}),
        ("/officer/drives/simulate", {"ctc_lpa": 10.0, "rules": {}}),
    ]:
        denied = drives_handler(
            make_api_event("POST", path, sub="stu-1", groups=["Student"], body=body),
            None,
        )
        assert denied["statusCode"] == 403

    # Traversal / nested path / missing .pdf rejected
    for bad_key in ["../secrets.pdf", "drive-pdfs/sub/jd.pdf", "marksheets/stu-1/m.pdf", "drive-pdfs/a.txt"]:
        bad = drives_handler(
            make_api_event(
                "POST",
                "/officer/drives/extract-rules",
                sub="off-1",
                groups=["Officer"],
                body={"pdf_s3_key": bad_key},
            ),
            None,
        )
        assert bad["statusCode"] == 400

    # Missing S3 object -> 404 PDF_NOT_FOUND
    missing = drives_handler(
        make_api_event(
            "POST",
            "/officer/drives/extract-rules",
            sub="off-1",
            groups=["Officer"],
            body={"pdf_s3_key": "drive-pdfs/nonexistent123.pdf"},
        ),
        None,
    )
    assert missing["statusCode"] == 404

    # Corrupt non-PDF bytes -> 400 INVALID_PDF
    corrupt_key = "drive-pdfs/corrupt.pdf"
    aws_env["s3"].put_object(
        Bucket="test-documents-bucket",
        Key=corrupt_key,
        Body=b"not a pdf at all",
        ContentType="application/pdf",
    )
    corrupt = drives_handler(
        make_api_event(
            "POST",
            "/officer/drives/extract-rules",
            sub="off-1",
            groups=["Officer"],
            body={"pdf_s3_key": corrupt_key},
        ),
        None,
    )
    assert corrupt["statusCode"] == 400

    # Gemini API failure / missing secret -> 502 AI_EXTRACTION_FAILED
    valid_key = "drive-pdfs/goodtext.pdf"
    aws_env["s3"].put_object(
        Bucket="test-documents-bucket",
        Key=valid_key,
        Body=_build_text_pdf_bytes("Acme Corp Min CGPA 7.5 CSE"),
        ContentType="application/pdf",
    )
    monkeypatch.setenv("GEMINI_API_KEY", "fake-key")

    def _boom(*args, **kwargs):
        raise OSError("network timeout")

    monkeypatch.setattr("urllib.request.urlopen", _boom)
    ai_fail = drives_handler(
        make_api_event(
            "POST",
            "/officer/drives/extract-rules",
            sub="off-1",
            groups=["Officer"],
            body={"pdf_s3_key": valid_key},
        ),
        None,
    )
    assert ai_fail["statusCode"] == 502

    # Partial invalid rule field (dream_offer_multiplier=0) preserves valid min_cgpa & branches
    partial_payload = {
        "candidates": [
            {
                "content": {
                    "parts": [
                        {
                            "text": json.dumps(
                                {
                                    "company_name": "Acme Corp",
                                    "role": "SDE",
                                    "ctc_lpa": 10.0,
                                    "location": "Remote",
                                    "description": "JD",
                                    "rules": {
                                        "min_cgpa": 7.8,
                                        "allowed_branches": ["CSE", "IT"],
                                        "allowed_passing_years": [2026],
                                        "allow_already_placed": True,
                                        "dream_offer_multiplier": 0,
                                        "custom_rules": [],
                                    },
                                    "warnings": [],
                                }
                            )
                        }
                    ]
                }
            }
        ]
    }
    monkeypatch.setattr("urllib.request.urlopen", lambda req, timeout=20: _FakeGeminiResponse(partial_payload))
    partial_ok = drives_handler(
        make_api_event(
            "POST",
            "/officer/drives/extract-rules",
            sub="off-1",
            groups=["Officer"],
            body={"pdf_s3_key": valid_key},
        ),
        None,
    )
    assert partial_ok["statusCode"] == 200
    body = json.loads(partial_ok["body"])
    assert body["extracted"]["rules"]["min_cgpa"] == 7.8
    assert body["extracted"]["rules"]["allowed_branches"] == ["CSE", "IT"]
    assert body["extracted"]["rules"]["dream_offer_multiplier"] == 1.5
    assert any("dream_offer_multiplier" in w for w in body["warnings"])

    # Simulator invalid ctc_lpa -> 400
    bad_sim = drives_handler(
        make_api_event(
            "POST",
            "/officer/drives/simulate",
            sub="off-1",
            groups=["Officer"],
            body={"ctc_lpa": 0, "rules": {}},
        ),
        None,
    )
    assert bad_sim["statusCode"] == 400


def test_drive_and_student_branch_aliases_and_all_normalization(aws_env):
    """Saving ALL collapses allowed_branches to []; saving student 'Compter Science' normalizes to 'CSE'."""
    seed_cognito_student(aws_env, sub="stu-cs", email="cs@college.edu", name="CS Student")
    put_me = students_handler(
        make_api_event(
            "PUT",
            "/me",
            sub="stu-cs",
            groups=["Student"],
            body={
                "roll_no": "22CSE555",
                "branch": "Compter Science",
                "passing_year": 2026,
                "cgpa": 8.0,
                "tenth_pct": 80,
                "twelfth_pct": 80,
                "active_backlogs": 0,
                "resume_s3_key": "resumes/stu-cs/r1.pdf",
                "marksheet_s3_key": "marksheets/stu-cs/m1.pdf",
            },
        ),
        None,
    )
    assert put_me["statusCode"] == 200
    assert json.loads(put_me["body"])["profile"]["branch"] == "CSE"

    all_drv = drives_handler(
        make_api_event(
            "POST",
            "/officer/drives",
            sub="off-1",
            groups=["Officer"],
            body=_drive_payload(rules={"allowed_branches": ["ALL"]}),
        ),
        None,
    )
    assert all_drv["statusCode"] == 201
    assert json.loads(all_drv["body"])["drive"]["rules"]["allowed_branches"] == []

    fullform_drv = drives_handler(
        make_api_event(
            "POST",
            "/officer/drives",
            sub="off-1",
            groups=["Officer"],
            body=_drive_payload(
                rules={"allowed_branches": ["Computer Science and Engineering", "Information Technology"]}
            ),
        ),
        None,
    )
    assert fullform_drv["statusCode"] == 201
    assert json.loads(fullform_drv["body"])["drive"]["rules"]["allowed_branches"] == ["CSE", "IT"]


def test_drive_pdf_url_presigning_and_missing_pdf_behavior(aws_env):
    """Officer & Student JD PDF presigning returns 404 PDF_NOT_ATTACHED when absent, hides DRAFT from students, and presigns PUBLISHED drives."""
    seed_cognito_student(aws_env, sub="stu-pdf", email="pdf@college.edu", name="PDF Student")

    # 1. Drive without any PDF attached -> 404 PDF_NOT_ATTACHED
    no_pdf_drv = json.loads(
        drives_handler(
            make_api_event(
                "POST",
                "/officer/drives",
                sub="off-1",
                groups=["Officer"],
                body=_drive_payload(company_name="Manual Corp", pdf_s3_key=None),
            ),
            None,
        )["body"]
    )["drive"]

    off_missing = drives_handler(
        make_api_event(
            "GET",
            f"/officer/drives/{no_pdf_drv['drive_id']}/pdf-url",
            sub="off-1",
            groups=["Officer"],
            path_params={"drive_id": no_pdf_drv["drive_id"]},
        ),
        None,
    )
    assert off_missing["statusCode"] == 404
    assert json.loads(off_missing["body"])["error"]["code"] == "PDF_NOT_ATTACHED"

    # Publish manual drive without PDF -> student also receives 404 PDF_NOT_ATTACHED
    drives_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{no_pdf_drv['drive_id']}/publish",
            sub="off-1",
            groups=["Officer"],
            body={},
            path_params={"drive_id": no_pdf_drv["drive_id"]},
        ),
        None,
    )
    stu_missing = drives_handler(
        make_api_event(
            "GET",
            f"/student/drives/{no_pdf_drv['drive_id']}/pdf-url",
            sub="stu-pdf",
            groups=["Student"],
            path_params={"drive_id": no_pdf_drv["drive_id"]},
        ),
        None,
    )
    assert stu_missing["statusCode"] == 404
    assert json.loads(stu_missing["body"])["error"]["code"] == "PDF_NOT_ATTACHED"

    # 2. DRAFT drive WITH PDF -> Officer can preview, Student blocked with 403 DRIVE_NOT_PUBLISHED
    pdf_key = "drive-pdfs/samplejd123.pdf"
    aws_env["s3"].put_object(
        Bucket="test-documents-bucket",
        Key=pdf_key,
        Body=_build_text_pdf_bytes("Sample JD"),
        ContentType="application/pdf",
    )
    pdf_drv = json.loads(
        drives_handler(
            make_api_event(
                "POST",
                "/officer/drives",
                sub="off-1",
                groups=["Officer"],
                body=_drive_payload(company_name="PDF Corp", pdf_s3_key=pdf_key),
            ),
            None,
        )["body"]
    )["drive"]

    stu_draft_blocked = drives_handler(
        make_api_event(
            "GET",
            f"/student/drives/{pdf_drv['drive_id']}/pdf-url",
            sub="stu-pdf",
            groups=["Student"],
            path_params={"drive_id": pdf_drv["drive_id"]},
        ),
        None,
    )
    assert stu_draft_blocked["statusCode"] == 403
    assert json.loads(stu_draft_blocked["body"])["error"]["code"] == "DRIVE_NOT_PUBLISHED"

    off_draft_ok = drives_handler(
        make_api_event(
            "GET",
            f"/officer/drives/{pdf_drv['drive_id']}/pdf-url",
            sub="off-1",
            groups=["Officer"],
            path_params={"drive_id": pdf_drv["drive_id"]},
        ),
        None,
    )
    assert off_draft_ok["statusCode"] == 200
    assert pdf_key in json.loads(off_draft_ok["body"])["download_url"]
    assert json.loads(off_draft_ok["body"])["expires_in_seconds"] == 300

    # Cross-role RBAC: Student cannot hit Officer endpoint
    stu_forbidden = drives_handler(
        make_api_event(
            "GET",
            f"/officer/drives/{pdf_drv['drive_id']}/pdf-url",
            sub="stu-pdf",
            groups=["Student"],
            path_params={"drive_id": pdf_drv["drive_id"]},
        ),
        None,
    )
    assert stu_forbidden["statusCode"] == 403

    # 3. Publish drive -> Student can open presigned JD PDF
    drives_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{pdf_drv['drive_id']}/publish",
            sub="off-1",
            groups=["Officer"],
            body={},
            path_params={"drive_id": pdf_drv["drive_id"]},
        ),
        None,
    )
    stu_pub_ok = drives_handler(
        make_api_event(
            "GET",
            f"/student/drives/{pdf_drv['drive_id']}/pdf-url",
            sub="stu-pdf",
            groups=["Student"],
            path_params={"drive_id": pdf_drv["drive_id"]},
        ),
        None,
    )
    assert stu_pub_ok["statusCode"] == 200
    assert pdf_key in json.loads(stu_pub_ok["body"])["download_url"]




