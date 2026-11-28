"""Password rotation, email recovery, and verified permanent account deletion."""

from __future__ import annotations

import hashlib
import hmac
import logging
import secrets
import sqlite3
import time

from fastapi import APIRouter, BackgroundTasks, Depends, Request

from finance_core.db.account_security import (
    consume_reset_request,
    create_reset_request,
    get_reset_request,
    lock_user,
    replace_password,
    verify_reset_request,
)
from finance_core.db.connection import open_database, transaction
from finance_core.db.users import AppUser, get_user_by_email

from ..auth.client_ip import client_ip
from ..auth.dependencies import get_current_user, get_db
from ..auth.google import GoogleTokenError, GoogleUnavailable, verify_google_id_token
from ..auth.jwt_handler import hash_password, verify_password
from ..auth.mailer import send_password_reset_email, smtp_is_configured
from ..auth.rate_limit import (
    SlidingWindowLimiter,
    account_action_limiter,
    forgot_password_email_limiter,
    forgot_password_limiter,
    reset_password_limiter,
)
from ..config import Settings, get_settings
from ..errors import ApiError
from ..models.schemas import (
    ChangePasswordRequest,
    DeleteAccountRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    MessageResponse,
    ResetPasswordRequest,
    TokenResponse,
    VerifyResetCodeRequest,
)
from .auth import _build_token_response

router = APIRouter(prefix="/api/auth", tags=["Account security"])
logger = logging.getLogger(__name__)
RESET_MESSAGE = "Kode OTP 6 digit telah dikirim ke email Anda."
INVALID_CODE = "Kode OTP salah atau sudah kedaluwarsa. Silakan minta kode baru."
VERIFY_FAILED_MESSAGES = {
    "expired": ("Kode OTP sudah kedaluwarsa. Silakan minta kode baru.", "expired_reset_code"),
    "too_many_attempts": (
        "Terlalu banyak percobaan salah. Silakan minta kode baru.",
        "too_many_attempts",
    ),
    "invalid_code": (
        "Kode OTP salah. Periksa kembali kode di email Anda.",
        "invalid_reset_code",
    ),
    "invalid": (INVALID_CODE, "invalid_reset_code"),
}


def _throttle(limiter: SlidingWindowLimiter, key: str) -> None:
    if limiter.is_blocked(key):
        raise ApiError(
            status_code=429,
            detail="Too many attempts. Try again in 15 minutes.",
            error_code="rate_limited",
            headers={"Retry-After": "900"},
        )
    limiter.register_failure(key)


def _code_digest(request_id: str, code: str, settings: Settings) -> str:
    return hmac.new(
        settings.secret_key.encode(), f"password-reset:{request_id}:{code}".encode(), hashlib.sha256
    ).hexdigest()


def _deliver_reset(email: str, code: str, request_id: str, settings: Settings) -> None:
    """Deliver after commit without exposing account existence or SMTP errors."""

    try:
        send_password_reset_email(email, code, settings)
    except Exception:
        # Never log the SMTP exception: provider diagnostics can contain addresses
        # or credentials. Delete only this request, not a newer concurrent resend.
        logger.warning("Password reset delivery failed; invalidating the challenge.")
        connection = None
        try:
            connection = open_database(settings.database_path, url=settings.database_url)
            with transaction(connection):
                connection.execute(
                    "DELETE FROM password_reset_requests WHERE request_id = ?", (request_id,)
                )
        except Exception:
            logger.error("Could not invalidate the undelivered password reset challenge.")
        finally:
            if connection is not None:
                connection.close()


def _locked_current(db: sqlite3.Connection, snapshot: AppUser) -> AppUser:
    user = lock_user(db, snapshot.id)
    if user is None or user.token_version != snapshot.token_version:
        raise ApiError(
            status_code=401,
            detail="Session is no longer valid. Sign in again.",
            error_code="token_revoked",
        )
    return user


@router.post("/change-password", response_model=TokenResponse)
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> TokenResponse:
    """Require the current password and revoke all previously issued sessions."""

    _throttle(account_action_limiter, f"account:{client_ip(request)}:{current_user.id}")
    if not current_user.password_hash:
        raise ApiError(
            status_code=409,
            detail="This account uses Google. Manage its password with Google.",
            error_code="google_managed_account",
        )
    if not verify_password(payload.current_password, current_user.password_hash):
        raise ApiError(
            status_code=401,
            detail="Current password is incorrect.",
            error_code="invalid_password",
        )
    if verify_password(payload.new_password, current_user.password_hash):
        raise ApiError(
            status_code=400,
            detail="Choose a different new password.",
            error_code="same_password",
        )
    password_hash = hash_password(payload.new_password)
    with transaction(db):
        user = _locked_current(db, current_user)
        if user.password_hash != current_user.password_hash:
            raise ApiError(
                status_code=401,
                detail="Session is no longer valid. Sign in again.",
                error_code="token_revoked",
            )
        updated = replace_password(db, user.id, password_hash)
        if updated is None:
            raise ApiError(
                status_code=401,
                detail="Account no longer exists.",
                error_code="account_not_found",
            )
    return _build_token_response(updated, db=db)


@router.post("/forgot-password", response_model=ForgotPasswordResponse)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    db: sqlite3.Connection = Depends(get_db),
) -> ForgotPasswordResponse:
    """Validate account eligibility and dispatch a 6-digit recovery OTP."""

    _throttle(forgot_password_limiter, f"forgot:{client_ip(request)}")
    settings = get_settings()
    if not smtp_is_configured(settings):
        raise ApiError(
            status_code=503,
            detail="Layanan email pemulihan sedang tidak tersedia. Coba lagi nanti.",
            error_code="recovery_unavailable",
        )
    email = str(payload.email).strip().lower()
    email_key = hmac.new(settings.secret_key.encode(), email.encode(), hashlib.sha256).hexdigest()
    _throttle(forgot_password_email_limiter, f"forgot-email:{email_key}")
    user = get_user_by_email(db, email)
    if user is None:
        raise ApiError(
            status_code=404,
            detail="Email tidak terdaftar.",
            error_code="email_not_found",
        )
    if not user.has_password:
        raise ApiError(
            status_code=409,
            detail="Akun ini masuk menggunakan Google. Silakan masuk dengan Google.",
            error_code="google_managed_account",
        )
    request_id = secrets.token_urlsafe(32)
    code = f"{secrets.randbelow(1_000_000):06d}"
    with transaction(db):
        locked = lock_user(db, user.id)
        if locked is None:
            raise ApiError(
                status_code=404,
                detail="Email tidak terdaftar.",
                error_code="email_not_found",
            )
        if not locked.has_password:
            raise ApiError(
                status_code=409,
                detail="Akun ini masuk menggunakan Google. Silakan masuk dengan Google.",
                error_code="google_managed_account",
            )
        now = int(time.time())
        create_reset_request(
            db, locked, request_id, _code_digest(request_id, code, settings), now + 600
        )
        background_tasks.add_task(_deliver_reset, email, code, request_id, settings)
    return ForgotPasswordResponse(message=RESET_MESSAGE, request_id=request_id)


@router.post("/verify-reset-code", response_model=MessageResponse)
def verify_reset_code(
    payload: VerifyResetCodeRequest,
    request: Request,
    db: sqlite3.Connection = Depends(get_db),
) -> MessageResponse:
    """Validate a 6-digit recovery OTP before showing the new-password form."""

    _throttle(reset_password_limiter, f"reset:{client_ip(request)}")
    settings = get_settings()
    row = get_reset_request(db, payload.request_id)
    if row is None:
        raise ApiError(
            status_code=400,
            detail=INVALID_CODE,
            error_code="invalid_reset_code",
        )
    digest = _code_digest(payload.request_id, payload.code, settings)
    with transaction(db):
        accepted, reason = verify_reset_request(
            db, payload.request_id, digest, int(time.time())
        )
    if not accepted:
        detail, error_code = VERIFY_FAILED_MESSAGES.get(
            reason, (INVALID_CODE, "invalid_reset_code")
        )
        raise ApiError(
            status_code=400,
            detail=detail,
            error_code=error_code,
        )
    return MessageResponse(message="Kode OTP terverifikasi. Silakan buat kata sandi baru.")


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: sqlite3.Connection = Depends(get_db),
) -> MessageResponse:
    """Persist failed guesses; consume and rotate the password in one transaction."""

    _throttle(reset_password_limiter, f"reset:{client_ip(request)}")
    settings = get_settings()
    now = int(time.time())
    row = get_reset_request(db, payload.request_id)
    if row is None or row["expires_at"] <= now or row["attempts"] >= 5:
        raise ApiError(
            status_code=400,
            detail=INVALID_CODE,
            error_code="invalid_reset_code",
        )
    digest = _code_digest(payload.request_id, payload.code, settings)
    # Reject random IDs and incorrect codes without expensive bcrypt work.
    # The locked consumption below rechecks state and persists wrong guesses.
    password_hash = (
        hash_password(payload.new_password)
        if hmac.compare_digest(row["code_hash"], digest)
        else None
    )
    with transaction(db):
        accepted = consume_reset_request(
            db,
            payload.request_id,
            digest,
            password_hash,
            int(time.time()),
        )
    # Reject after commit, otherwise get_db would roll back the guess budget.
    if not accepted:
        raise ApiError(
            status_code=400,
            detail=INVALID_CODE,
            error_code="invalid_reset_code",
        )
    return MessageResponse(
        message="Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru."
    )


@router.delete("/account", status_code=204)
def delete_account(
    payload: DeleteAccountRequest,
    request: Request,
    current_user: AppUser = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> None:
    """Delete live account data only after explicit confirmation and reauthentication."""

    _throttle(account_action_limiter, f"account:{client_ip(request)}:{current_user.id}")
    if current_user.password_hash and (
        not payload.password or not verify_password(payload.password, current_user.password_hash)
    ):
        raise ApiError(
            status_code=401,
            detail="Password is incorrect.",
            error_code="invalid_password",
        )
    identity = None
    if not current_user.has_password:
        if not payload.id_token:
            raise ApiError(
                status_code=401,
                detail="Verify your Google account again before deleting.",
                error_code="google_reauth_required",
            )
        try:
            identity = verify_google_id_token(payload.id_token)
        except GoogleTokenError:
            raise ApiError(
                status_code=401,
                detail="Google verification failed.",
                error_code="google_token_invalid",
            ) from None
        except GoogleUnavailable:
            raise ApiError(
                status_code=503,
                detail="Google verification is unavailable. Try again later.",
                error_code="google_unavailable",
            ) from None
        now = int(time.time())
        if identity.issued_at is None or not now - 300 <= identity.issued_at <= now + 60:
            raise ApiError(
                status_code=401,
                detail="Google verification is too old. Verify again.",
                error_code="google_verification_expired",
            )
    with transaction(db):
        user = _locked_current(db, current_user)
        if user.password_hash:
            if user.password_hash != current_user.password_hash:
                raise ApiError(
                    status_code=401,
                    detail="Session is no longer valid. Sign in again.",
                    error_code="token_revoked",
                )
        elif identity is None or not user.google_sub or identity.subject != user.google_sub:
            raise ApiError(
                status_code=401,
                detail="Google account does not match this account.",
                error_code="google_account_mismatch",
            )
        db.execute("DELETE FROM users WHERE id = ?", (user.id,))
