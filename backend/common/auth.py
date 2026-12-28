"""Authentication, Cognito group RBAC, and API Gateway response helpers."""

from __future__ import annotations

import json
import re
from decimal import Decimal
from typing import Any


class AuthError(Exception):
    """Raised when JWT identity or Cognito group authorization fails."""

    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


class _DecimalEncoder(json.JSONEncoder):
    def default(self, obj: Any) -> Any:
        if isinstance(obj, Decimal):
            if obj == obj.to_integral_value() and obj.as_tuple().exponent == 0:
                return int(obj)
            return float(obj)
        return super().default(obj)


def json_response(status_code: int, body: dict[str, Any]) -> dict[str, Any]:
    """Return an API Gateway HTTP API v2 JSON response."""
    return {
        "statusCode": status_code,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body, cls=_DecimalEncoder),
    }


def error_response(
    status_code: int,
    code: str,
    message: str,
    details: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Return the canonical error payload documented in docs/API.md."""
    return json_response(
        status_code,
        {
            "error": {
                "code": code,
                "message": message,
                "details": details if details is not None else {},
            }
        },
    )


def _extract_claims(event: dict[str, Any]) -> dict[str, Any]:
    request_context = event.get("requestContext") or {}
    authorizer = request_context.get("authorizer") or {}
    if not isinstance(authorizer, dict):
        raise AuthError(401, "UNAUTHORIZED", "Missing or invalid authentication token.")

    jwt_block = authorizer.get("jwt")
    if isinstance(jwt_block, dict) and isinstance(jwt_block.get("claims"), dict):
        return jwt_block["claims"]
    if isinstance(authorizer.get("claims"), dict):
        return authorizer["claims"]
    raise AuthError(401, "UNAUTHORIZED", "Missing or invalid authentication token.")


def _parse_groups(raw_groups: Any) -> set[str]:
    if raw_groups is None:
        return set()
    if isinstance(raw_groups, (list, tuple, set)):
        return {str(g).strip() for g in raw_groups if str(g).strip()}
    if isinstance(raw_groups, str):
        cleaned = raw_groups.strip()
        if cleaned.startswith("[") and cleaned.endswith("]"):
            cleaned = cleaned[1:-1]
        parts = re.split(r"[\s,]+", cleaned)
        return {p.strip(" '\"") for p in parts if p.strip(" '\"")}
    return set()


def _require_group(event: dict[str, Any], required_group: str) -> str:
    claims = _extract_claims(event)
    sub = claims.get("sub")
    if not sub or not isinstance(sub, str) or not sub.strip():
        raise AuthError(401, "UNAUTHORIZED", "Token is missing subject claim.")

    groups = _parse_groups(claims.get("cognito:groups"))
    if required_group not in groups:
        raise AuthError(
            403,
            "FORBIDDEN",
            f"Access denied: {required_group} role is required.",
        )
    return sub.strip()


def require_student(event: dict[str, Any]) -> str:
    """Verify caller belongs to Cognito group 'Student' and return JWT sub."""
    return _require_group(event, "Student")


def require_officer(event: dict[str, Any]) -> str:
    """Verify caller belongs to Cognito group 'Officer' and return JWT sub."""
    return _require_group(event, "Officer")


def parse_json_body(event: dict[str, Any]) -> dict[str, Any]:
    """Parse API Gateway JSON body into a dict, raising AuthError(400) on invalid input."""
    raw = event.get("body")
    if raw is None or raw == "":
        return {}
    if not isinstance(raw, str):
        raise AuthError(400, "INVALID_JSON", "Request body must be a JSON string.")
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise AuthError(400, "INVALID_JSON", f"Malformed JSON body: {exc.msg}") from exc
    if not isinstance(parsed, dict):
        raise AuthError(400, "INVALID_JSON", "Request body must be a JSON object.")
    return parsed
