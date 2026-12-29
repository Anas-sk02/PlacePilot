"""Deterministic 4-state eligibility rule engine and Dream-Offer policy."""

from __future__ import annotations

import difflib
import re
from decimal import Decimal, InvalidOperation
from typing import Any

MANDATORY_STUDENT_FIELDS: tuple[str, ...] = (
    "name",
    "email",
    "roll_no",
    "branch",
    "passing_year",
    "cgpa",
    "tenth_pct",
    "twelfth_pct",
    "active_backlogs",
    "resume_s3_key",
    "marksheet_s3_key",
)

ALL_BRANCH_TOKENS: set[str] = {
    "ALL",
    "ALL BRANCH",
    "ALL BRANCHES",
    "ANY",
    "ANY BRANCH",
    "ANY BRANCHES",
    "ALL ENGINEERING",
    "ALL ENGINEERING BRANCHES",
    "ALL STREAMS",
    "OPEN TO ALL",
    "EVERY BRANCH",
    "*",
}

BRANCH_PHRASE_MAP: dict[str, str] = {
    # CSE
    "CS": "CSE",
    "CSE": "CSE",
    "COMPUTER SCIENCE": "CSE",
    "COMPUTER SCIENCE ENGINEERING": "CSE",
    "COMPUTER SCIENCE AND ENGINEERING": "CSE",
    "COMPUTER ENGINEERING": "CSE",
    "COMPUTING": "CSE",
    "COMPS": "CSE",
    "COMPTER SCIENCE": "CSE",
    "COMPUTER SC": "CSE",
    # IT
    "IT": "IT",
    "INFORMATION TECHNOLOGY": "IT",
    "INFO TECH": "IT",
    "INFORMATION TECH": "IT",
    # ECE
    "ECE": "ECE",
    "ELECTRONICS AND COMMUNICATION": "ECE",
    "ELECTRONICS AND COMMUNICATION ENGINEERING": "ECE",
    "ELECTRONICS COMMUNICATION": "ECE",
    "ELECTRONICS AND TELECOMMUNICATION": "ECE",
    "ELECTRONICS AND TELECOMMUNICATIONS": "ECE",
    "ETC": "ECE",
    "ENTC": "ECE",
    # EEE / EE
    "EEE": "EEE",
    "EE": "EEE",
    "ELECTRICAL": "EEE",
    "ELECTRICAL ENGINEERING": "EEE",
    "ELECTRICAL AND ELECTRONICS": "EEE",
    "ELECTRICAL AND ELECTRONICS ENGINEERING": "EEE",
    # ME
    "ME": "ME",
    "MECH": "ME",
    "MECHANICAL": "ME",
    "MECHANICAL ENGINEERING": "ME",
    # CE
    "CE": "CE",
    "CIVIL": "CE",
    "CIVIL ENGINEERING": "CE",
    # AI / DS variants
    "AIML": "AIML",
    "AI ML": "AIML",
    "AI AND ML": "AIML",
    "ARTIFICIAL INTELLIGENCE AND MACHINE LEARNING": "AIML",
    "AIDS": "AIDS",
    "AI DS": "AIDS",
    "AI AND DS": "AIDS",
    "ARTIFICIAL INTELLIGENCE AND DATA SCIENCE": "AIDS",
    "DATA SCIENCE": "AIDS",
    # Other core branches
    "CHE": "CHE",
    "CHEM": "CHE",
    "CHEMICAL": "CHE",
    "CHEMICAL ENGINEERING": "CHE",
    "AE": "AE",
    "AERO": "AE",
    "AEROSPACE": "AE",
    "AEROSPACE ENGINEERING": "AE",
    "AERONAUTICAL": "AE",
    "AERONAUTICAL ENGINEERING": "AE",
    "BT": "BIOTECH",
    "BIOTECH": "BIOTECH",
    "BIOTECHNOLOGY": "BIOTECH",
}

_LONG_BRANCH_PHRASES: list[str] = [k for k in BRANCH_PHRASE_MAP if len(k) >= 6]
_DEGREE_PREFIX_RE = re.compile(r"^(B\.?\s*TECH|B\.?\s*E|M\.?\s*TECH|B\.?\s*SC)\s+")


def _clean_branch_text(raw: str) -> str:
    text = raw.upper().replace("&", " AND ")
    text = re.sub(r"[^A-Z0-9* ]+", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    text = _DEGREE_PREFIX_RE.sub("", text).strip()
    return text


def is_all_branches_token(raw: Any) -> bool:
    if not isinstance(raw, str):
        return False
    return _clean_branch_text(raw) in ALL_BRANCH_TOKENS


def normalize_branch(raw: Any) -> str:
    """Normalize branch abbreviations, full names, degree prefixes, and minor typos."""
    if raw is None:
        return ""
    cleaned = _clean_branch_text(str(raw))
    if not cleaned:
        return ""
    if cleaned in BRANCH_PHRASE_MAP:
        return BRANCH_PHRASE_MAP[cleaned]
    if len(cleaned) >= 6:
        close = difflib.get_close_matches(cleaned, _LONG_BRANCH_PHRASES, n=1, cutoff=0.84)
        if close:
            return BRANCH_PHRASE_MAP[close[0]]
    return cleaned


def normalize_allowed_branches(raw_list: list[Any]) -> list[str]:
    """Normalize allowed_branches list; return [] (unrestricted) if any wildcard like ALL is present."""
    normalized: list[str] = []
    seen: set[str] = set()
    for item in raw_list:
        raw_str = str(item).strip()
        if not raw_str:
            continue
        if is_all_branches_token(raw_str):
            return []
        norm = normalize_branch(raw_str)
        if norm and norm not in seen:
            seen.add(norm)
            normalized.append(norm)
    return normalized


def _is_missing(value: Any) -> bool:
    if value is None:
        return True
    if isinstance(value, str) and not value.strip():
        return True
    return False


def _to_decimal(value: Any) -> Decimal | None:
    if isinstance(value, bool) or value is None:
        return None
    try:
        dec = Decimal(str(value))
    except InvalidOperation:
        return None
    return dec if dec.is_finite() else None


def _fmt_num(value: Any) -> str:
    dec = _to_decimal(value)
    if dec is None:
        return str(value)
    normalized = dec.normalize()
    text = format(normalized, "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text


def check_dream_offer_threshold(
    highest_ctc_lpa: Any,
    new_ctc_lpa: Any,
    dream_offer_multiplier: Any = 1.5,
) -> tuple[bool, Decimal, Decimal]:
    """Return (passes, required_ctc, new_ctc) using exact Decimal arithmetic."""
    highest = _to_decimal(highest_ctc_lpa) or Decimal("0")
    new_ctc = _to_decimal(new_ctc_lpa) or Decimal("0")
    mult = _to_decimal(dream_offer_multiplier)
    if mult is None or mult < Decimal("1"):
        mult = Decimal("1.5")
    required = highest * mult
    return (new_ctc >= required, required, new_ctc)


def _evaluate_custom_rule(actual: Any, rule: dict[str, Any]) -> str | None:
    field = rule["field"]
    op = rule["op"]
    target = rule["value"]
    label = rule.get("label") or f"{field} {op} {target}"

    if op in {">=", "<=", ">", "<"}:
        actual_dec = _to_decimal(actual)
        target_dec = _to_decimal(target)
        if actual_dec is None or target_dec is None:
            return f"{label} (current value: {actual})"
        ok = (
            (op == ">=" and actual_dec >= target_dec)
            or (op == "<=" and actual_dec <= target_dec)
            or (op == ">" and actual_dec > target_dec)
            or (op == "<" and actual_dec < target_dec)
        )
        return None if ok else f"{label} (current value: {_fmt_num(actual_dec)})"

    if op in {"==", "!="}:
        if isinstance(target, bool):
            if not isinstance(actual, bool):
                equal = False
            else:
                equal = actual is target
        elif isinstance(target, str):
            equal = isinstance(actual, str) and actual.strip().lower() == target.strip().lower()
        else:
            actual_dec = _to_decimal(actual)
            target_dec = _to_decimal(target)
            equal = (
                actual_dec is not None
                and target_dec is not None
                and actual_dec == target_dec
            )
        ok = equal if op == "==" else not equal
        return None if ok else f"{label} (current value: {actual})"

    if op == "in":
        if not isinstance(target, list):
            return f"{label} (current value: {actual})"
        if isinstance(actual, bool):
            ok = any(isinstance(item, bool) and item is actual for item in target)
        elif isinstance(actual, str):
            norm_actual = actual.strip().lower()
            ok = any(isinstance(item, str) and item.strip().lower() == norm_actual for item in target)
        else:
            actual_dec = _to_decimal(actual)
            if actual_dec is not None:
                ok = any(_to_decimal(item) == actual_dec for item in target)
            else:
                ok = any(not isinstance(item, bool) and item == actual for item in target)
        return None if ok else f"{label} (current value: {actual})"

    return f"{label} (unsupported operator: {op})"


def _evaluate_rule_group(student: dict[str, Any], rules: dict[str, Any]) -> list[str]:
    reasons: list[str] = []

    min_cgpa = rules.get("min_cgpa")
    if min_cgpa is not None:
        s_cgpa = _to_decimal(student.get("cgpa"))
        req_cgpa = _to_decimal(min_cgpa)
        if s_cgpa is None or (req_cgpa is not None and s_cgpa < req_cgpa):
            reasons.append(
                f"CGPA {_fmt_num(student.get('cgpa'))} is below minimum required {_fmt_num(req_cgpa)}"
            )

    min_10th = rules.get("min_10th_pct")
    if min_10th is not None:
        s_10th = _to_decimal(student.get("tenth_pct"))
        req_10th = _to_decimal(min_10th)
        if s_10th is None or (req_10th is not None and s_10th < req_10th):
            reasons.append(
                f"10th percentage {_fmt_num(student.get('tenth_pct'))} is below minimum required {_fmt_num(req_10th)}"
            )

    min_12th = rules.get("min_12th_pct")
    if min_12th is not None:
        s_12th = _to_decimal(student.get("twelfth_pct"))
        req_12th = _to_decimal(min_12th)
        if s_12th is None or (req_12th is not None and s_12th < req_12th):
            reasons.append(
                f"12th percentage {_fmt_num(student.get('twelfth_pct'))} is below minimum required {_fmt_num(req_12th)}"
            )

    max_backlogs = rules.get("max_active_backlogs")
    if max_backlogs is not None:
        s_backlogs = int(student["active_backlogs"])
        req_backlogs = int(max_backlogs)
        if s_backlogs > req_backlogs:
            reasons.append(
                f"Active backlogs ({s_backlogs}) exceed maximum allowed ({req_backlogs})"
            )

    allowed_branches = rules.get("allowed_branches") or []
    if allowed_branches:
        norm_allowed = normalize_allowed_branches(allowed_branches)
        s_branch = normalize_branch(student.get("branch") or "")
        if norm_allowed and s_branch not in norm_allowed:
            reasons.append(
                f"Branch {s_branch} is not in allowed branches [{', '.join(norm_allowed)}]"
            )

    allowed_years = rules.get("allowed_passing_years") or []
    if allowed_years:
        norm_years = [int(y) for y in allowed_years]
        s_year = int(student["passing_year"])
        if s_year not in norm_years:
            reasons.append(
                f"Passing year {s_year} is not in allowed passing years {norm_years}"
            )

    custom_attrs = student.get("custom_attributes") or {}
    for cr in rules.get("custom_rules") or []:
        failure = _evaluate_custom_rule(custom_attrs.get(cr["field"]), cr)
        if failure:
            reasons.append(failure)

    return reasons


def _collect_required_custom_keys(
    rules: dict[str, Any],
    required_custom_fields: list[str] | None,
) -> list[str]:
    ordered: list[str] = []
    seen: set[str] = set()

    def _add(key: str) -> None:
        if key not in seen:
            seen.add(key)
            ordered.append(key)

    for key in required_custom_fields or []:
        _add(key)
    for cr in rules.get("custom_rules") or []:
        if cr.get("field"):
            _add(cr["field"])
    for group in rules.get("any_of") or []:
        for cr in group.get("custom_rules") or []:
            if cr.get("field"):
                _add(cr["field"])
    return ordered


def evaluate_eligibility(
    student: dict[str, Any],
    rules: dict[str, Any],
    drive_ctc_lpa: float | int | Decimal,
    required_custom_fields: list[str] | None = None,
) -> dict[str, Any]:
    """Evaluate student eligibility in strict priority order:
    INFORMATION_REQUIRED -> VERIFICATION_PENDING -> NOT_ELIGIBLE -> ELIGIBLE.
    """
    missing: list[str] = []
    for field in MANDATORY_STUDENT_FIELDS:
        if _is_missing(student.get(field)):
            missing.append(field)

    custom_attrs = student.get("custom_attributes") or {}
    for cf_key in _collect_required_custom_keys(rules, required_custom_fields):
        if _is_missing(custom_attrs.get(cf_key)):
            missing.append(cf_key)

    if missing:
        return {
            "status": "INFORMATION_REQUIRED",
            "reasons": [f"Missing required profile information: {', '.join(missing)}"],
        }

    v_status = student.get("verification_status", "PENDING")
    if v_status == "REJECTED":
        remarks = str(student.get("verification_remarks") or "").strip()
        msg = (
            f"Profile verification rejected: {remarks}. Update profile to re-submit for verification."
            if remarks
            else "Profile verification rejected. Update profile to re-submit for verification."
        )
        return {
            "status": "VERIFICATION_PENDING",
            "reasons": [msg],
        }
    if v_status != "VERIFIED":
        return {
            "status": "VERIFICATION_PENDING",
            "reasons": ["Profile verification by Placement Officer is pending"],
        }

    reasons = _evaluate_rule_group(student, rules)

    if student.get("placed_status") is True:
        highest = _to_decimal(student.get("highest_ctc_lpa")) or Decimal("0")
        allow_placed = rules.get("allow_already_placed", True)
        if not allow_placed:
            reasons.append(
                f"Already placed at {_fmt_num(highest)} LPA; drive is open only to unplaced students"
            )
        else:
            mult = _to_decimal(rules.get("dream_offer_multiplier"))
            if mult is None or mult < Decimal("1"):
                mult = Decimal("1.5")
            passes, req_ctc, _ = check_dream_offer_threshold(highest, drive_ctc_lpa, mult)
            if not passes:
                reasons.append(
                    f"Already placed at {_fmt_num(highest)} LPA; Dream-Offer policy requires CTC >= {_fmt_num(req_ctc)} LPA ({_fmt_num(mult)}x)"
                )

    any_of_groups = rules.get("any_of") or []
    if any_of_groups:
        group_failures: list[str] = []
        passed_any = False
        for idx, grp in enumerate(any_of_groups, start=1):
            grp_reasons = _evaluate_rule_group(student, grp)
            if not grp_reasons:
                passed_any = True
                break
            group_failures.append(f"Group {idx} ({'; '.join(grp_reasons)})")
        if not passed_any:
            reasons.append(
                f"Did not meet any alternative criteria group: {' | '.join(group_failures)}"
            )

    if reasons:
        return {
            "status": "NOT_ELIGIBLE",
            "reasons": reasons,
        }

    return {
        "status": "ELIGIBLE",
        "reasons": ["Meets all eligibility criteria"],
    }
