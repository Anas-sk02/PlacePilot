"""DASH-01 & DASH-02: Officer Analytics Dashboard tests (empty state + funnel math)."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from conftest import make_api_event, seed_cognito_student
from handlers.applications import lambda_handler as apps_handler
from handlers.dashboard import lambda_handler as dashboard_handler
from handlers.drives import lambda_handler as drives_handler
from handlers.students import lambda_handler as students_handler


def _future_iso(hours: int = 48) -> str:
    return (datetime.now(timezone.utc) + timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")


def _make_student(aws_env, sub: str, roll_no: str, verify: bool = True):
    seed_cognito_student(aws_env, sub=sub, email=f"{sub}@college.edu", name=f"Stu {roll_no}")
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
                "cgpa": 8.5,
                "tenth_pct": 90,
                "twelfth_pct": 88,
                "active_backlogs": 0,
                "resume_s3_key": f"resumes/{sub}/r1.pdf",
                "marksheet_s3_key": f"marksheets/{sub}/m1.pdf",
            },
        ),
        None,
    )
    if verify:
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
        )


def test_dash_01_empty_tables_return_zeroes_and_empty_lists(aws_env):
    """DASH-01: Empty DB returns zeroes and empty trend/rejection arrays (no fake data)."""
    # Student role blocked
    assert (
        dashboard_handler(
            make_api_event("GET", "/officer/dashboard", sub="stu-1", groups=["Student"]),
            None,
        )["statusCode"]
        == 403
    )

    resp = dashboard_handler(
        make_api_event("GET", "/officer/dashboard", sub="off-1", groups=["Officer"]),
        None,
    )
    assert resp["statusCode"] == 200
    body = json.loads(resp["body"])
    assert body["summary"] == {
        "total_students": 0,
        "verified_students": 0,
        "verification_queue_count": 0,
        "active_drives": 0,
        "closed_drives": 0,
        "total_applications": 0,
        "placed_students": 0,
    }
    assert body["conversion_rates"] == {
        "applied_to_selected_pct": 0.0,
        "selected_to_accepted_pct": 0.0,
    }
    assert body["round_wise_rejections"] == []
    assert body["company_wise_trend"] == []


def test_dash_02_computes_queue_rejections_trend_and_conversion_rates(aws_env):
    """DASH-02: Computes exact verification queue, round-wise rejections, company trend, and conversion rates."""
    _make_student(aws_env, "stu-1", "22CSE101", verify=True)
    _make_student(aws_env, "stu-2", "22CSE102", verify=True)
    _make_student(aws_env, "stu-3", "22CSE103", verify=False)  # stays PENDING in queue

    d1 = json.loads(
        drives_handler(
            make_api_event(
                "POST",
                "/officer/drives",
                sub="off-1",
                groups=["Officer"],
                body={
                    "company_name": "Acme Corp",
                    "role": "SDE",
                    "ctc_lpa": 10.0,
                    "deadline": _future_iso(),
                    "rules": {"min_cgpa": 7.0, "allowed_branches": ["CSE"]},
                },
            ),
            None,
        )["body"]
    )["drive"]["drive_id"]
    drives_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{d1}/publish",
            sub="off-1",
            groups=["Officer"],
            body={},
            path_params={"drive_id": d1},
        ),
        None,
    )

    for stu in ["stu-1", "stu-2"]:
        assert (
            apps_handler(
                make_api_event(
                    "POST",
                    f"/student/drives/{d1}/apply",
                    sub=stu,
                    groups=["Student"],
                    body={},
                    path_params={"drive_id": d1},
                ),
                None,
            )["statusCode"]
            == 201
        )

    csv_text = (
        "roll_no,round,result,remarks\n"
        "22CSE101,Online Test,PASSED,OK\n"
        "22CSE102,Online Test,REJECTED,Cutoff\n"
        "22CSE101,HR,SELECTED,Offer\n"
    )
    apps_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{d1}/rounds/bulk-csv",
            sub="off-1",
            groups=["Officer"],
            body={"csv_content": csv_text},
            path_params={"drive_id": d1},
        ),
        None,
    )

    # stu-1 accepts offer
    apps_handler(
        make_api_event(
            "POST",
            f"/student/applications/{d1}/accept-offer",
            sub="stu-1",
            groups=["Student"],
            body={},
            path_params={"drive_id": d1},
        ),
        None,
    )

    resp = dashboard_handler(
        make_api_event("GET", "/officer/dashboard", sub="off-1", groups=["Officer"]),
        None,
    )
    assert resp["statusCode"] == 200
    data = json.loads(resp["body"])

    assert data["summary"] == {
        "total_students": 3,
        "verified_students": 2,
        "verification_queue_count": 1,
        "active_drives": 1,
        "closed_drives": 0,
        "total_applications": 2,
        "placed_students": 1,
    }
    assert data["conversion_rates"] == {
        "applied_to_selected_pct": 50.0,
        "selected_to_accepted_pct": 100.0,
    }
    assert data["round_wise_rejections"] == [
        {"round": "Online Test", "rejected_count": 1},
    ]
    assert data["company_wise_trend"] == [
        {
            "drive_id": d1,
            "company_name": "Acme Corp",
            "applied": 2,
            "shortlisted": 1,
            "selected": 1,
            "offer_accepted": 1,
            "conversion_pct": 50.0,
        }
    ]


def test_dash_counts_passed_then_rejected_in_shortlisted_funnel(aws_env):
    """A student who passed Round 1 and was rejected in Round 2 still counts toward shortlisted funnel."""
    _make_student(aws_env, "stu-1", "22CSE101", verify=True)
    d1 = json.loads(
        drives_handler(
            make_api_event(
                "POST",
                "/officer/drives",
                sub="off-1",
                groups=["Officer"],
                body={
                    "company_name": "Funnel Co",
                    "role": "SDE",
                    "ctc_lpa": 11.0,
                    "deadline": _future_iso(),
                    "rules": {"min_cgpa": 7.0},
                },
            ),
            None,
        )["body"]
    )["drive"]["drive_id"]
    drives_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{d1}/publish",
            sub="off-1",
            groups=["Officer"],
            body={},
            path_params={"drive_id": d1},
        ),
        None,
    )
    apps_handler(
        make_api_event(
            "POST",
            f"/student/drives/{d1}/apply",
            sub="stu-1",
            groups=["Student"],
            body={},
            path_params={"drive_id": d1},
        ),
        None,
    )
    apps_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{d1}/rounds/bulk-csv",
            sub="off-1",
            groups=["Officer"],
            body={"csv_content": "roll_no,round,result,remarks\n22CSE101,Online Test,PASSED,OK"},
            path_params={"drive_id": d1},
        ),
        None,
    )
    apps_handler(
        make_api_event(
            "POST",
            f"/officer/drives/{d1}/rounds/bulk-csv",
            sub="off-1",
            groups=["Officer"],
            body={"csv_content": "roll_no,round,result,remarks\n22CSE101,Tech Round,REJECTED,No"},
            path_params={"drive_id": d1},
        ),
        None,
    )

    data = json.loads(
        dashboard_handler(
            make_api_event("GET", "/officer/dashboard", sub="off-1", groups=["Officer"]),
            None,
        )["body"]
    )
    assert data["round_wise_rejections"] == [{"round": "Tech Round", "rejected_count": 1}]
    assert data["company_wise_trend"][0]["shortlisted"] == 1
    assert data["company_wise_trend"][0]["selected"] == 0
