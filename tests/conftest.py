"""Isolated moto AWS fixtures for backend tests. Never touches live AWS."""

from __future__ import annotations

import json
from typing import Any

import boto3
import pytest
from moto import mock_aws


@pytest.fixture
def aws_env(monkeypatch: pytest.MonkeyPatch):
    """Spin up ephemeral in-memory DynamoDB tables, S3 bucket, and Cognito pool."""
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    monkeypatch.setenv("AWS_SECURITY_TOKEN", "testing")
    monkeypatch.setenv("AWS_SESSION_TOKEN", "testing")
    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-south-1")

    monkeypatch.setenv("STUDENTS_TABLE", "test-Students")
    monkeypatch.setenv("ROLL_NUMBERS_TABLE", "test-RollNumbers")
    monkeypatch.setenv("CUSTOM_FIELDS_TABLE", "test-CustomFields")
    monkeypatch.setenv("DRIVES_TABLE", "test-Drives")
    monkeypatch.setenv("APPLICATIONS_TABLE", "test-Applications")
    monkeypatch.setenv("REMINDERS_TABLE", "test-Reminders")
    monkeypatch.setenv("AUDIT_LOG_TABLE", "test-AuditLog")
    monkeypatch.setenv("DOCUMENTS_BUCKET", "test-documents-bucket")

    with mock_aws():
        ddb = boto3.resource("dynamodb", region_name="ap-south-1")

        ddb.create_table(
            TableName="test-Students",
            KeySchema=[{"AttributeName": "student_id", "KeyType": "HASH"}],
            AttributeDefinitions=[
                {"AttributeName": "student_id", "AttributeType": "S"},
                {"AttributeName": "verification_status", "AttributeType": "S"},
                {"AttributeName": "updated_at", "AttributeType": "S"},
            ],
            GlobalSecondaryIndexes=[
                {
                    "IndexName": "verification_status-index",
                    "KeySchema": [
                        {"AttributeName": "verification_status", "KeyType": "HASH"},
                        {"AttributeName": "updated_at", "KeyType": "RANGE"},
                    ],
                    "Projection": {"ProjectionType": "ALL"},
                }
            ],
            BillingMode="PAY_PER_REQUEST",
        )

        ddb.create_table(
            TableName="test-RollNumbers",
            KeySchema=[{"AttributeName": "roll_no", "KeyType": "HASH"}],
            AttributeDefinitions=[{"AttributeName": "roll_no", "AttributeType": "S"}],
            BillingMode="PAY_PER_REQUEST",
        )

        ddb.create_table(
            TableName="test-CustomFields",
            KeySchema=[{"AttributeName": "field_key", "KeyType": "HASH"}],
            AttributeDefinitions=[{"AttributeName": "field_key", "AttributeType": "S"}],
            BillingMode="PAY_PER_REQUEST",
        )

        ddb.create_table(
            TableName="test-Drives",
            KeySchema=[{"AttributeName": "drive_id", "KeyType": "HASH"}],
            AttributeDefinitions=[
                {"AttributeName": "drive_id", "AttributeType": "S"},
                {"AttributeName": "status", "AttributeType": "S"},
                {"AttributeName": "deadline", "AttributeType": "S"},
            ],
            GlobalSecondaryIndexes=[
                {
                    "IndexName": "status-deadline-index",
                    "KeySchema": [
                        {"AttributeName": "status", "KeyType": "HASH"},
                        {"AttributeName": "deadline", "KeyType": "RANGE"},
                    ],
                    "Projection": {"ProjectionType": "ALL"},
                }
            ],
            BillingMode="PAY_PER_REQUEST",
        )

        ddb.create_table(
            TableName="test-Applications",
            KeySchema=[
                {"AttributeName": "drive_id", "KeyType": "HASH"},
                {"AttributeName": "student_id", "KeyType": "RANGE"},
            ],
            AttributeDefinitions=[
                {"AttributeName": "drive_id", "AttributeType": "S"},
                {"AttributeName": "student_id", "AttributeType": "S"},
                {"AttributeName": "applied_at", "AttributeType": "S"},
            ],
            GlobalSecondaryIndexes=[
                {
                    "IndexName": "student_id-index",
                    "KeySchema": [
                        {"AttributeName": "student_id", "KeyType": "HASH"},
                        {"AttributeName": "applied_at", "KeyType": "RANGE"},
                    ],
                    "Projection": {"ProjectionType": "ALL"},
                }
            ],
            BillingMode="PAY_PER_REQUEST",
        )

        ddb.create_table(
            TableName="test-Reminders",
            KeySchema=[
                {"AttributeName": "drive_id", "KeyType": "HASH"},
                {"AttributeName": "student_id", "KeyType": "RANGE"},
            ],
            AttributeDefinitions=[
                {"AttributeName": "drive_id", "AttributeType": "S"},
                {"AttributeName": "student_id", "AttributeType": "S"},
            ],
            BillingMode="PAY_PER_REQUEST",
        )

        ddb.create_table(
            TableName="test-AuditLog",
            KeySchema=[
                {"AttributeName": "entity_id", "KeyType": "HASH"},
                {"AttributeName": "timestamp", "KeyType": "RANGE"},
            ],
            AttributeDefinitions=[
                {"AttributeName": "entity_id", "AttributeType": "S"},
                {"AttributeName": "timestamp", "AttributeType": "S"},
            ],
            BillingMode="PAY_PER_REQUEST",
        )

        s3 = boto3.client("s3", region_name="ap-south-1")
        s3.create_bucket(
            Bucket="test-documents-bucket",
            CreateBucketConfiguration={"LocationConstraint": "ap-south-1"},
        )

        cognito = boto3.client("cognito-idp", region_name="ap-south-1")
        pool = cognito.create_user_pool(PoolName="test-pool")
        pool_id = pool["UserPool"]["Id"]
        cognito.create_group(GroupName="Student", UserPoolId=pool_id)
        cognito.create_group(GroupName="Officer", UserPoolId=pool_id)

        yield {
            "dynamodb": ddb,
            "s3": s3,
            "cognito": cognito,
            "user_pool_id": pool_id,
        }


def make_api_event(
    method: str,
    path: str,
    sub: str,
    groups: list[str] | str,
    body: dict[str, Any] | None = None,
    query: dict[str, str] | None = None,
    path_params: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Build an API Gateway HTTP API v2 event with Cognito JWT claims."""
    return {
        "requestContext": {
            "http": {"method": method, "path": path},
            "authorizer": {
                "jwt": {
                    "claims": {
                        "sub": sub,
                        "cognito:groups": groups,
                    }
                }
            },
        },
        "rawPath": path,
        "queryStringParameters": query or {},
        "pathParameters": path_params or {},
        "body": json.dumps(body) if body is not None else None,
    }


def seed_cognito_student(aws_env: dict[str, Any], sub: str, email: str, name: str) -> None:
    """Invoke PostConfirmation trigger cleanly in test fixture to create a student."""
    from handlers.post_confirmation import lambda_handler as post_confirm

    cognito = aws_env["cognito"]
    pool_id = aws_env["user_pool_id"]
    cognito.admin_create_user(
        UserPoolId=pool_id,
        Username=email,
        UserAttributes=[
            {"Name": "email", "Value": email},
            {"Name": "name", "Value": name},
            {"Name": "sub", "Value": sub},
        ],
    )
    post_confirm(
        {
            "triggerSource": "PostConfirmation_ConfirmSignUp",
            "userPoolId": pool_id,
            "userName": email,
            "request": {
                "userAttributes": {
                    "sub": sub,
                    "email": email,
                    "name": name,
                }
            },
        },
        None,
    )
