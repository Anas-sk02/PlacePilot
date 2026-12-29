"""RE-01 to RE-14: Unit tests for the deterministic 4-state eligibility rule engine."""

from __future__ import annotations

from decimal import Decimal

from common.rule_engine import check_dream_offer_threshold, evaluate_eligibility


def _verified_student(**overrides):
    base = {
        "student_id": "stu-1",
        "name": "Aarav Sharma",
        "email": "aarav@college.edu",
        "roll_no": "22CSE104",
        "branch": "CSE",
        "passing_year": 2026,
        "cgpa": Decimal("8.2"),
        "tenth_pct": Decimal("89.5"),
        "twelfth_pct": Decimal("86.0"),
        "active_backlogs": 0,
        "resume_s3_key": "resumes/stu-1/r1.pdf",
        "marksheet_s3_key": "marksheets/stu-1/m1.pdf",
        "custom_attributes": {},
        "verification_status": "VERIFIED",
        "verification_remarks": None,
        "placed_status": False,
        "highest_ctc_lpa": Decimal("0"),
    }
    base.update(overrides)
    return base


def _base_rules(**overrides):
    rules = {
        "min_cgpa": Decimal("7.0"),
        "min_10th_pct": Decimal("60.0"),
        "min_12th_pct": Decimal("60.0"),
        "max_active_backlogs": 0,
        "allowed_branches": ["CSE", "IT"],
        "allowed_passing_years": [2026],
        "allow_already_placed": True,
        "dream_offer_multiplier": Decimal("1.5"),
        "any_of": [],
        "custom_rules": [],
    }
    rules.update(overrides)
    return rules


def test_re_01_missing_mandatory_fields_returns_information_required():
    """RE-01: Missing twelfth_pct and marksheet_s3_key returns INFORMATION_REQUIRED."""
    student = _verified_student(twelfth_pct=None, marksheet_s3_key=None)
    res = evaluate_eligibility(student, _base_rules(), 10.0)
    assert res["status"] == "INFORMATION_REQUIRED"
    assert "twelfth_pct" in res["reasons"][0]
    assert "marksheet_s3_key" in res["reasons"][0]


def test_re_01b_zero_backlogs_is_not_treated_as_missing():
    """Zero numeric values like active_backlogs=0 must never trigger INFORMATION_REQUIRED."""
    student = _verified_student(active_backlogs=0, cgpa=Decimal("0"))
    res = evaluate_eligibility(student, _base_rules(min_cgpa=0), 10.0)
    assert res["status"] == "ELIGIBLE"


def test_re_02_missing_custom_rule_or_required_custom_field():
    """RE-02: Missing drive custom_rules field or required CustomField returns INFORMATION_REQUIRED."""
    student = _verified_student(custom_attributes={})
    rules = _base_rules(
        custom_rules=[{"field": "gap_years", "op": "<=", "value": 1, "label": "Max 1 gap year"}]
    )
    res = evaluate_eligibility(student, rules, 10.0)
    assert res["status"] == "INFORMATION_REQUIRED"
    assert "gap_years" in res["reasons"][0]

    res2 = evaluate_eligibility(student, _base_rules(), 10.0, required_custom_fields=["home_city"])
    assert res2["status"] == "INFORMATION_REQUIRED"
    assert "home_city" in res2["reasons"][0]


def test_re_03_pending_verification():
    """RE-03: Complete profile with PENDING status returns VERIFICATION_PENDING."""
    student = _verified_student(verification_status="PENDING")
    res = evaluate_eligibility(student, _base_rules(), 10.0)
    assert res["status"] == "VERIFICATION_PENDING"


def test_re_04_rejected_verification_includes_remarks():
    """RE-04: Complete profile with REJECTED status returns VERIFICATION_PENDING with remarks."""
    student = _verified_student(
        verification_status="REJECTED",
        verification_remarks="12th marksheet unreadable",
    )
    res = evaluate_eligibility(student, _base_rules(), 10.0)
    assert res["status"] == "VERIFICATION_PENDING"
    assert "12th marksheet unreadable" in res["reasons"][0]


def test_re_05_collects_all_failing_reasons():
    """RE-05: Fails CGPA and active_backlogs simultaneously and reports both."""
    student = _verified_student(cgpa=Decimal("6.8"), active_backlogs=1)
    res = evaluate_eligibility(student, _base_rules(), 10.0)
    assert res["status"] == "NOT_ELIGIBLE"
    assert len(res["reasons"]) == 2
    assert any("CGPA" in r for r in res["reasons"])
    assert any("Active backlogs" in r for r in res["reasons"])


def test_re_06_allowed_passing_years_enforced():
    """RE-06: Passing year mismatch returns NOT_ELIGIBLE."""
    student = _verified_student(passing_year=2027)
    res = evaluate_eligibility(student, _base_rules(allowed_passing_years=[2026]), 10.0)
    assert res["status"] == "NOT_ELIGIBLE"
    assert any("Passing year 2027" in r for r in res["reasons"])


def test_re_07_branch_case_insensitive_match():
    """RE-07: Lowercase 'cse' matches ['CSE']."""
    student = _verified_student(branch="cse")
    res = evaluate_eligibility(student, _base_rules(allowed_branches=["CSE"]), 10.0)
    assert res["status"] == "ELIGIBLE"


def test_re_08_empty_branch_and_year_lists_are_unrestricted():
    """RE-08: Empty allowed_branches and allowed_passing_years allow any branch/year."""
    student = _verified_student(branch="ME", passing_year=2028)
    res = evaluate_eligibility(
        student,
        _base_rules(allowed_branches=[], allowed_passing_years=[]),
        10.0,
    )
    assert res["status"] == "ELIGIBLE"


def test_re_09_any_of_passes_when_one_group_matches():
    """RE-09: Group 1 fails (cgpa 7.2 < 8.0) while Group 2 passes (10th/12th >= 85)."""
    student = _verified_student(
        cgpa=Decimal("7.2"),
        tenth_pct=Decimal("86.0"),
        twelfth_pct=Decimal("88.0"),
    )
    rules = _base_rules(
        min_cgpa=Decimal("7.0"),
        any_of=[
            {"min_cgpa": Decimal("8.0")},
            {"min_10th_pct": Decimal("85.0"), "min_12th_pct": Decimal("85.0")},
        ],
    )
    res = evaluate_eligibility(student, rules, 10.0)
    assert res["status"] == "ELIGIBLE"


def test_re_10_any_of_fails_when_all_groups_fail():
    """RE-10: All alternative groups fail and returns combined group failure summary."""
    student = _verified_student(
        cgpa=Decimal("7.2"),
        tenth_pct=Decimal("82.0"),
        twelfth_pct=Decimal("88.0"),
    )
    rules = _base_rules(
        min_cgpa=Decimal("7.0"),
        any_of=[
            {"min_cgpa": Decimal("8.0")},
            {"min_10th_pct": Decimal("85.0"), "min_12th_pct": Decimal("85.0")},
        ],
    )
    res = evaluate_eligibility(student, rules, 10.0)
    assert res["status"] == "NOT_ELIGIBLE"
    assert "Group 1" in res["reasons"][0]
    assert "Group 2" in res["reasons"][0]


def test_re_11_custom_rules_operators():
    """RE-11: Supports >=, <=, ==, !=, in across number, text, and boolean custom attributes."""
    student = _verified_student(
        custom_attributes={
            "gap_years": 1,
            "relocate": True,
            "preferred_city": "Bengaluru",
        }
    )
    passing_rules = _base_rules(
        custom_rules=[
            {"field": "gap_years", "op": "<=", "value": 1, "label": "Max 1 gap year"},
            {"field": "relocate", "op": "==", "value": True, "label": "Must relocate"},
            {"field": "preferred_city", "op": "in", "value": ["bengaluru", "pune"], "label": "City match"},
        ]
    )
    assert evaluate_eligibility(student, passing_rules, 10.0)["status"] == "ELIGIBLE"

    failing_rules = _base_rules(
        custom_rules=[
            {"field": "gap_years", "op": "<=", "value": 0, "label": "Zero gap years"},
            {"field": "relocate", "op": "!=", "value": True, "label": "Remote only"},
        ]
    )
    res = evaluate_eligibility(student, failing_rules, 10.0)
    assert res["status"] == "NOT_ELIGIBLE"
    assert len(res["reasons"]) == 2
    assert any("Zero gap years" in r for r in res["reasons"])


def test_re_12_placed_student_blocked_when_allow_already_placed_false():
    """RE-12: Placed student is NOT_ELIGIBLE when allow_already_placed=false even for 3x CTC."""
    student = _verified_student(placed_status=True, highest_ctc_lpa=Decimal("6.0"))
    res = evaluate_eligibility(
        student,
        _base_rules(allow_already_placed=False),
        Decimal("18.0"),
    )
    assert res["status"] == "NOT_ELIGIBLE"
    assert any("unplaced" in r.lower() for r in res["reasons"])


def test_re_13_dream_offer_threshold_failed():
    """RE-13: Placed at 6.0 LPA with 1.5x multiplier requires >= 9.0 LPA; 8.99 fails."""
    student = _verified_student(placed_status=True, highest_ctc_lpa=Decimal("6.0"))
    res = evaluate_eligibility(
        student,
        _base_rules(allow_already_placed=True, dream_offer_multiplier=Decimal("1.5")),
        Decimal("8.99"),
    )
    assert res["status"] == "NOT_ELIGIBLE"
    assert any("9 LPA" in r for r in res["reasons"])


def test_re_14_dream_offer_decimal_boundary_passes():
    """RE-14: Exact Decimal boundary 6.0 * 1.5 = 9.0 passes cleanly without float drift."""
    student = _verified_student(placed_status=True, highest_ctc_lpa=Decimal("6.0"))
    res = evaluate_eligibility(
        student,
        _base_rules(allow_already_placed=True, dream_offer_multiplier=Decimal("1.5")),
        9.0,
    )
    assert res["status"] == "ELIGIBLE"

    ok, req, _ = check_dream_offer_threshold(Decimal("7.0"), 10.5, 1.5)
    assert ok is True
    assert req == Decimal("10.50")


def test_custom_rule_bool_not_confused_with_int_in_operator():
    """Python bool True must never match integer 1 inside custom_rules 'in' list."""
    student = _verified_student(custom_attributes={"flag": True})
    rules = _base_rules(
        custom_rules=[{"field": "flag", "op": "in", "value": [1, 2], "label": "Numeric flag"}]
    )
    res = evaluate_eligibility(student, rules, 10.0)
    assert res["status"] == "NOT_ELIGIBLE"


def test_any_of_custom_rule_missing_triggers_information_required():
    """Missing custom_attributes field referenced only inside any_of triggers INFORMATION_REQUIRED."""
    student = _verified_student(custom_attributes={})
    rules = _base_rules(
        any_of=[
            {"min_cgpa": Decimal("9.0")},
            {"custom_rules": [{"field": "gate_score", "op": ">=", "value": 600, "label": "GATE >= 600"}]},
        ]
    )
    res = evaluate_eligibility(student, rules, 10.0)
    assert res["status"] == "INFORMATION_REQUIRED"
    assert "gate_score" in res["reasons"][0]


def test_all_branches_wildcard_and_fullform_branch_normalization():
    """ALL/All Branches/* allow every branch; full forms and typos (e.g. Compter Science) normalize cleanly."""
    for wildcard in [["ALL"], ["All Branches"], ["any"], ["*"]]:
        res = evaluate_eligibility(
            _verified_student(branch="CSE"),
            _base_rules(allowed_branches=wildcard),
            10.0,
        )
        assert res["status"] == "ELIGIBLE"

    for student_branch, allowed in [
        ("Compter Science", ["CSE"]),
        ("Computer Science and Engineering", ["CSE"]),
        ("B.Tech CSE", ["Computer Science"]),
        ("Information Technology", ["IT"]),
        ("Electronics and Communication Engineering", ["ECE"]),
        ("Electrical Engineering", ["EEE"]),
        ("Mechanical Engineering", ["ME"]),
    ]:
        res = evaluate_eligibility(
            _verified_student(branch=student_branch),
            _base_rules(allowed_branches=allowed),
            10.0,
        )
        assert res["status"] == "ELIGIBLE", f"Failed matching {student_branch} against {allowed}"

    # Distinct branches still fail accurately
    mismatch = evaluate_eligibility(
        _verified_student(branch="Civil Engineering"),
        _base_rules(allowed_branches=["Computer Science", "Information Technology"]),
        10.0,
    )
    assert mismatch["status"] == "NOT_ELIGIBLE"
    assert "CE" in mismatch["reasons"][0]
    assert "CSE, IT" in mismatch["reasons"][0]

