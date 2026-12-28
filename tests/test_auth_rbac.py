"""AUTH-01 to AUTH-04: Cognito PostConfirmation and Lambda RBAC tests."""

from __future__ import annotations

import json

from conftest import make_api_event, seed_cognito_student
from handlers.post_confirmation import lambda_handler as post_confirmation_handler
from handlers.students import lambda_handler as students_handler


def test_auth_01_student_blocked_from_officer_routes(aws_env):
    """AUTH-01: Caller in Student group gets 403 on all /officer/* endpoints."""
    officer_routes = [
        ("GET", "/officer/students"),
        ("GET", "/officer/custom-fields"),
        ("POST", "/officer/custom-fields"),
        ("POST", "/officer/students/stu-1/verify"),
        ("PUT", "/officer/students/stu-1/roll-no"),
        ("GET", "/officer/students/stu-1/file-url"),
    ]
    for method, path in officer_routes:
        event = make_api_event(method, path, sub="stu-1", groups=["Student"], body={})
        resp = students_handler(event, None)
        assert resp["statusCode"] == 403
        assert json.loads(resp["body"])["error"]["code"] == "FORBIDDEN"


def test_auth_02_officer_only_blocked_from_student_routes(aws_env):
    """AUTH-02: Caller with Officer group only gets 403 on Student routes."""
    student_routes = [
        ("GET", "/me"),
        ("PUT", "/me"),
        ("POST", "/me/upload-url"),
        ("GET", "/me/file-url"),
    ]
    for method, path in student_routes:
        event = make_api_event(method, path, sub="off-1", groups=["Officer"], body={})
        resp = students_handler(event, None)
        assert resp["statusCode"] == 403
        assert json.loads(resp["body"])["error"]["code"] == "FORBIDDEN"


def test_auth_03_forged_student_id_in_body_rejected(aws_env):
    """AUTH-03: Student cannot supply student_id in PUT /me body; JWT sub is enforced."""
    seed_cognito_student(aws_env, sub="stu-real", email="real@college.edu", name="Real Student")
    seed_cognito_student(aws_env, sub="stu-victim", email="victim@college.edu", name="Victim")

    event = make_api_event(
        "PUT",
        "/me",
        sub="stu-real",
        groups=["Student"],
        body={"student_id": "stu-victim", "name": "Hacked"},
    )
    resp = students_handler(event, None)
    assert resp["statusCode"] == 400
    assert json.loads(resp["body"])["error"]["code"] == "DISALLOWED_FIELD"

    victim = aws_env["dynamodb"].Table("test-Students").get_item(
        Key={"student_id": "stu-victim"}
    )["Item"]
    assert victim["name"] == "Victim"


def test_auth_04_post_confirmation_assigns_student_group_only(aws_env):
    """AUTH-04: PostConfirmation adds user to Student group only and initializes profile."""
    cognito = aws_env["cognito"]
    pool_id = aws_env["user_pool_id"]
    email = "newstudent@college.edu"
    sub = "stu-new-001"

    cognito.admin_create_user(
        UserPoolId=pool_id,
        Username=email,
        UserAttributes=[
            {"Name": "email", "Value": email},
            {"Name": "name", "Value": "New Student"},
            {"Name": "sub", "Value": sub},
        ],
    )

    event = {
        "triggerSource": "PostConfirmation_ConfirmSignUp",
        "userPoolId": pool_id,
        "userName": email,
        "request": {
            "userAttributes": {
                "sub": sub,
                "email": email,
                "name": "New Student",
            }
        },
    }
    returned = post_confirmation_handler(event, None)
    assert returned == event

    groups = [
        g["GroupName"]
        for g in cognito.admin_list_groups_for_user(UserPoolId=pool_id, Username=email)["Groups"]
    ]
    assert groups == ["Student"]

    item = aws_env["dynamodb"].Table("test-Students").get_item(
        Key={"student_id": sub}
    )["Item"]
    assert item["verification_status"] == "PENDING"
    assert item["placed_status"] is False
    assert item["email"] == email
    assert item["name"] == "New Student"


def test_post_confirmation_ignores_forgot_password_trigger(aws_env):
    """Forgot-password confirmation must not overwrite an existing verified student."""
    seed_cognito_student(aws_env, sub="stu-fp", email="fp@college.edu", name="Original Name")
    aws_env["dynamodb"].Table("test-Students").update_item(
        Key={"student_id": "stu-fp"},
        UpdateExpression="SET verification_status = :v",
        ExpressionAttributeValues={":v": "VERIFIED"},
    )

    post_confirmation_handler(
        {
            "triggerSource": "PostConfirmation_ConfirmForgotPassword",
            "userPoolId": aws_env["user_pool_id"],
            "userName": "fp@college.edu",
            "request": {
                "userAttributes": {"sub": "stu-fp", "email": "fp@college.edu", "name": "Reset"}
            },
        },
        None,
    )

    item = aws_env["dynamodb"].Table("test-Students").get_item(
        Key={"student_id": "stu-fp"}
    )["Item"]
    assert item["verification_status"] == "VERIFIED"
    assert item["name"] == "Original Name"


def test_missing_or_null_authorizer_returns_401(aws_env):
    """Missing JWT claims or authorizer=None returns canonical 401 UNAUTHORIZED."""
    for event in [
        {"requestContext": {"http": {"method": "GET", "path": "/me"}, "authorizer": None}},
        {"requestContext": {"http": {"method": "GET", "path": "/me"}}},
        {
            "requestContext": {
                "http": {"method": "GET", "path": "/me"},
                "authorizer": {"jwt": {"claims": {"cognito:groups": ["Student"]}}},
            }
        },
    ]:
        resp = students_handler(event, None)
        assert resp["statusCode"] == 401
        assert json.loads(resp["body"])["error"]["code"] == "UNAUTHORIZED"


def test_stringified_cognito_groups_claim_parsed_correctly(aws_env):
    """API Gateway HTTP API stringified '[Student]' groups claim works cleanly."""
    seed_cognito_student(aws_env, sub="stu-str", email="str@college.edu", name="String Group")
    event = make_api_event("GET", "/me", sub="stu-str", groups="[Student]")
    resp = students_handler(event, None)
    assert resp["statusCode"] == 200
    assert json.loads(resp["body"])["profile"]["student_id"] == "stu-str"
