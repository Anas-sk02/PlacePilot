"""DynamoDB, S3 presigned URL, and AuditLog helpers."""

from __future__ import annotations

import os
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

import boto3
from boto3.dynamodb.types import TypeSerializer
from botocore.config import Config

PRESIGNED_EXPIRY_SECONDS = 300
MAX_PDF_BYTES = 5 * 1024 * 1024
_SERIALIZER = TypeSerializer()
_SSM_CACHE: dict[str, str] = {}


def utc_now_iso() -> str:
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def utc_audit_timestamp() -> str:
    """Return collision-safe UTC timestamp for AuditLog sort keys."""
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")
    return f"{ts}#{uuid.uuid4().hex[:6]}"


def get_dynamodb_resource():
    return boto3.resource("dynamodb")


def get_dynamodb_client():
    return boto3.client("dynamodb")


def get_s3_client():
    region = os.environ.get("AWS_REGION") or os.environ.get("AWS_DEFAULT_REGION")
    cfg = Config(signature_version="s3v4", s3={"addressing_style": "virtual"})
    if region:
        return boto3.client(
            "s3",
            region_name=region,
            endpoint_url=f"https://s3.{region}.amazonaws.com",
            config=cfg,
        )
    return boto3.client("s3", config=cfg)


def get_secret_param(env_name: str, ssm_suffix: str, decrypt: bool = True) -> str:
    """Read config from env first (tests/local), falling back to SSM Parameter Store."""
    env_val = os.environ.get(env_name)
    if env_val:
        return env_val

    prefix = os.environ.get("SSM_PREFIX", "/placement-tracker").rstrip("/")
    param_name = f"{prefix}/{ssm_suffix}"
    if param_name in _SSM_CACHE:
        return _SSM_CACHE[param_name]

    ssm = boto3.client("ssm")
    resp = ssm.get_parameter(Name=param_name, WithDecryption=decrypt)
    value = resp["Parameter"]["Value"]
    _SSM_CACHE[param_name] = value
    return value


def get_table(env_var: str):
    table_name = os.environ[env_var]
    return get_dynamodb_resource().Table(table_name)


def scan_all(table: Any) -> list[dict[str, Any]]:
    """Return all items from a DynamoDB table handling LastEvaluatedKey pagination."""
    items: list[dict[str, Any]] = []
    resp = table.scan()
    items.extend(resp.get("Items", []))
    while "LastEvaluatedKey" in resp:
        resp = table.scan(ExclusiveStartKey=resp["LastEvaluatedKey"])
        items.extend(resp.get("Items", []))
    return items


def query_all(table: Any, **kwargs: Any) -> list[dict[str, Any]]:
    """Return all items from a DynamoDB query handling LastEvaluatedKey pagination."""
    items: list[dict[str, Any]] = []
    resp = table.query(**kwargs)
    items.extend(resp.get("Items", []))
    while "LastEvaluatedKey" in resp:
        resp = table.query(ExclusiveStartKey=resp["LastEvaluatedKey"], **kwargs)
        items.extend(resp.get("Items", []))
    return items


def parse_iso_utc(value: str) -> datetime:
    """Parse an ISO-8601 UTC timestamp string (accepting trailing 'Z' or '+00:00')."""
    normalized = value.strip()
    if normalized.endswith("Z"):
        normalized = normalized[:-1] + "+00:00"
    dt = datetime.fromisoformat(normalized)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def to_dynamo_value(value: Any) -> Any:
    """Recursively convert Python floats into Decimal for DynamoDB storage."""
    if isinstance(value, bool):
        return value
    if isinstance(value, float):
        return Decimal(str(value))
    if isinstance(value, dict):
        return {k: to_dynamo_value(v) for k, v in value.items()}
    if isinstance(value, list):
        return [to_dynamo_value(v) for v in value]
    return value


def serialize_dynamo_item(item: dict[str, Any]) -> dict[str, Any]:
    """Serialize a Python dict into DynamoDB AttributeValue map for TransactWriteItems."""
    return {k: _SERIALIZER.serialize(v) for k, v in to_dynamo_value(item).items()}


def serialize_dynamo_val(val: Any) -> dict[str, Any]:
    """Serialize a single Python value into a DynamoDB AttributeValue dict."""
    return _SERIALIZER.serialize(to_dynamo_value(val))


def write_audit(
    entity_id: str,
    actor_id: str,
    actor_role: str,
    action: str,
    details: dict[str, Any] | None = None,
) -> None:
    """Append an immutable entry to the AuditLog DynamoDB table."""
    audit_table = get_table("AUDIT_LOG_TABLE")
    audit_table.put_item(
        Item={
            "entity_id": entity_id,
            "timestamp": utc_audit_timestamp(),
            "actor_id": actor_id,
            "actor_role": actor_role,
            "action": action,
            "details": to_dynamo_value(details or {}),
        }
    )


def create_presigned_put_url(
    s3_key: str,
    content_type: str = "application/pdf",
    content_length: int | None = None,
    expires_in: int = PRESIGNED_EXPIRY_SECONDS,
) -> str:
    """Generate a short-lived presigned PUT URL for private S3 uploads."""
    bucket = os.environ["DOCUMENTS_BUCKET"]
    params: dict[str, Any] = {
        "Bucket": bucket,
        "Key": s3_key,
        "ContentType": content_type,
    }
    if content_length is not None:
        params["ContentLength"] = content_length
    return get_s3_client().generate_presigned_url(
        ClientMethod="put_object",
        Params=params,
        ExpiresIn=expires_in,
    )


def create_presigned_get_url(
    s3_key: str,
    expires_in: int = PRESIGNED_EXPIRY_SECONDS,
) -> str:
    """Generate a short-lived presigned GET URL for private S3 document viewing."""
    bucket = os.environ["DOCUMENTS_BUCKET"]
    return get_s3_client().generate_presigned_url(
        ClientMethod="get_object",
        Params={
            "Bucket": bucket,
            "Key": s3_key,
        },
        ExpiresIn=expires_in,
    )
