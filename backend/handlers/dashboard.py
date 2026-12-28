"""Lambda handler for Officer analytics dashboard (live DB aggregation only)."""

from __future__ import annotations

import logging
from collections import defaultdict
from typing import Any

from common.auth import AuthError, error_response, json_response, require_officer
from common.db import get_table, scan_all

LOGGER = logging.getLogger(__name__)

SELECTED_FUNNEL_STATUSES = {"SELECTED", "OFFER_ACCEPTED", "SUPERSEDED", "DECLINED"}


def _was_shortlisted(app: dict[str, Any]) -> bool:
    status = app.get("status")
    if status in {"SHORTLISTED", *SELECTED_FUNNEL_STATUSES}:
        return True
    for entry in app.get("round_history") or []:
        if entry.get("result") in {"PASSED", "SELECTED"}:
            return True
    return False


def handle_get_dashboard(event: dict[str, Any]) -> dict[str, Any]:
    require_officer(event)

    students = scan_all(get_table("STUDENTS_TABLE"))
    drives = scan_all(get_table("DRIVES_TABLE"))
    applications = scan_all(get_table("APPLICATIONS_TABLE"))

    total_students = len(students)
    verified_students = sum(1 for s in students if s.get("verification_status") == "VERIFIED")
    verification_queue_count = sum(1 for s in students if s.get("verification_status") == "PENDING")
    placed_students = sum(1 for s in students if s.get("placed_status") is True)

    active_drives = sum(1 for d in drives if d.get("status") == "PUBLISHED")
    closed_drives = sum(1 for d in drives if d.get("status") == "CLOSED")
    total_applications = len(applications)

    round_rejections: dict[str, int] = defaultdict(int)
    apps_by_drive: dict[str, list[dict[str, Any]]] = defaultdict(list)

    total_selected = 0
    total_accepted = 0
    for app in applications:
        apps_by_drive[app["drive_id"]].append(app)
        status = app.get("status")
        if status == "REJECTED":
            round_name = app.get("current_round") or "Unknown"
            round_rejections[round_name] += 1
        if status in SELECTED_FUNNEL_STATUSES:
            total_selected += 1
        if status == "OFFER_ACCEPTED":
            total_accepted += 1

    applied_to_selected_pct = (
        round((total_selected / total_applications) * 100, 1) if total_applications else 0.0
    )
    selected_to_accepted_pct = (
        round((total_accepted / total_selected) * 100, 1) if total_selected else 0.0
    )

    round_wise_rejections = [
        {"round": r_name, "rejected_count": count}
        for r_name, count in sorted(
            round_rejections.items(), key=lambda item: (-item[1], item[0])
        )
    ]

    drives_sorted = sorted(drives, key=lambda d: d.get("created_at", ""), reverse=True)
    company_wise_trend: list[dict[str, Any]] = []
    for drive in drives_sorted:
        drive_id = drive["drive_id"]
        d_apps = apps_by_drive.get(drive_id, [])
        if drive.get("status") == "DRAFT" and not d_apps:
            continue
        applied_cnt = len(d_apps)
        shortlisted_cnt = sum(1 for a in d_apps if _was_shortlisted(a))
        selected_cnt = sum(1 for a in d_apps if a.get("status") in SELECTED_FUNNEL_STATUSES)
        accepted_cnt = sum(1 for a in d_apps if a.get("status") == "OFFER_ACCEPTED")
        conv_pct = round((selected_cnt / applied_cnt) * 100, 1) if applied_cnt else 0.0

        company_wise_trend.append(
            {
                "drive_id": drive_id,
                "company_name": drive.get("company_name"),
                "applied": applied_cnt,
                "shortlisted": shortlisted_cnt,
                "selected": selected_cnt,
                "offer_accepted": accepted_cnt,
                "conversion_pct": conv_pct,
            }
        )

    return json_response(
        200,
        {
            "summary": {
                "total_students": total_students,
                "verified_students": verified_students,
                "verification_queue_count": verification_queue_count,
                "active_drives": active_drives,
                "closed_drives": closed_drives,
                "total_applications": total_applications,
                "placed_students": placed_students,
            },
            "conversion_rates": {
                "applied_to_selected_pct": applied_to_selected_pct,
                "selected_to_accepted_pct": selected_to_accepted_pct,
            },
            "round_wise_rejections": round_wise_rejections,
            "company_wise_trend": company_wise_trend,
        },
    )


def lambda_handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    """Dispatch Officer dashboard route."""
    request_context = event.get("requestContext") or {}
    http = request_context.get("http") or {}
    method = (http.get("method") or event.get("httpMethod") or "").upper()
    path = http.get("path") or event.get("rawPath") or event.get("path") or ""

    try:
        if method == "GET" and path == "/officer/dashboard":
            return handle_get_dashboard(event)
        return error_response(404, "ROUTE_NOT_FOUND", f"No handler for {method} {path}.")
    except AuthError as exc:
        return error_response(exc.status_code, exc.code, exc.message)
    except Exception:
        LOGGER.exception("Unhandled error in dashboard handler for %s %s", method, path)
        return error_response(500, "INTERNAL_ERROR", "An unexpected server error occurred.")
