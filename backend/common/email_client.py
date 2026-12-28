"""Outbound SMTP email helper using Python built-in smtplib."""

from __future__ import annotations

import smtplib
from email.message import EmailMessage

from common.db import get_secret_param


def send_email(to_email: str, subject: str, body_text: str) -> None:
    """Send a plain-text notification email via configured SMTP server."""
    host = get_secret_param("SMTP_HOST", "smtp-host", decrypt=False).strip()
    if not host:
        raise ValueError("SMTP_HOST is not configured.")

    port_raw = get_secret_param("SMTP_PORT", "smtp-port", decrypt=False).strip()
    user = get_secret_param("SMTP_USER", "smtp-user", decrypt=True).strip()
    password = get_secret_param("SMTP_PASSWORD", "smtp-password", decrypt=True)
    from_email = (
        get_secret_param("SMTP_FROM_EMAIL", "smtp-from-email", decrypt=False).strip()
        or user
    )
    if not from_email:
        raise ValueError("SMTP_FROM_EMAIL is not configured.")

    try:
        port = int(port_raw) if port_raw else 587
    except ValueError as exc:
        raise ValueError("SMTP_PORT must be a valid integer port.") from exc
    if port < 1 or port > 65535:
        raise ValueError("SMTP_PORT must be between 1 and 65535.")

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = from_email
    msg["To"] = to_email
    msg.set_content(body_text)

    if port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=15) as server:
            if user and password:
                server.login(user, password)
            server.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=15) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            if user and password:
                server.login(user, password)
            server.send_message(msg)
