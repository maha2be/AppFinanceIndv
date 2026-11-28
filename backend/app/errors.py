"""Structured API exceptions that preserve FastAPI's ``detail`` string."""

from __future__ import annotations

from typing import Mapping

from fastapi import HTTPException


class ApiError(HTTPException):
    """HTTPException carrying a machine-readable ``error_code`` alongside ``detail``."""

    def __init__(
        self,
        *,
        status_code: int,
        detail: str,
        error_code: str,
        headers: Mapping[str, str] | None = None,
    ) -> None:
        super().__init__(
            status_code=status_code,
            detail=detail,
            headers=dict(headers) if headers is not None else None,
        )
        self.error_code = error_code
