"""User repository shared by the API and the Telegram bot."""

from __future__ import annotations

import base64
import binascii
import re
import sqlite3
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from .categories import seed_default_categories
from .connection import transaction


@dataclass(frozen=True)
class AppUser:
    """An application user persisted in SQLite.

    Mobile users are identified by ``email``, Telegram users by
    ``telegram_user_id``. Both columns are unique but nullable.
    """

    id: int
    email: str | None = None
    password_hash: str | None = None
    first_name: str | None = None
    username: str | None = None
    telegram_user_id: int | None = None
    timezone: str = "Asia/Jakarta"
    currency: str = "IDR"
    token_version: int = 0
    created_at: str | None = None
    google_sub: str | None = None
    avatar_url: str | None = None

    @property
    def telegram_linked(self) -> bool:
        """True bila akun ini sudah terhubung ke satu akun Telegram."""

        return self.telegram_user_id is not None

    @property
    def google_linked(self) -> bool:
        """True bila akun ini sudah memiliki identitas Google."""

        return self.google_sub is not None

    @property
    def has_password(self) -> bool:
        """False untuk akun yang hanya bisa masuk lewat Google."""

        return self.password_hash is not None


# Alias kept for the Telegram bot's existing imports and tests.
User = AppUser

GOOGLE_SUB_MAX_LENGTH = 255
FIRST_NAME_MAX_LENGTH = 80
AVATAR_MAX_BYTES = 300_000
AVATAR_DATA_URI_MAX_LENGTH = 410_000

_AVATAR_DATA_URI_RE = re.compile(
    r"^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$"
)
_UNSET = object()

_AUTH_USER_COLUMNS = (
    "id, email, password_hash, first_name, username, "
    "telegram_user_id, timezone, currency, token_version, created_at, google_sub"
)

_USER_COLUMNS = f"{_AUTH_USER_COLUMNS}, avatar_url"


def _row_to_user(row: sqlite3.Row) -> AppUser:
    keys = row.keys()
    return AppUser(
        id=row["id"],
        email=row["email"] if "email" in keys else None,
        password_hash=row["password_hash"] if "password_hash" in keys else None,
        first_name=row["first_name"],
        username=row["username"],
        telegram_user_id=row["telegram_user_id"],
        timezone=row["timezone"],
        currency=row["currency"],
        token_version=row["token_version"] if "token_version" in keys else 0,
        created_at=row["created_at"] if "created_at" in keys else None,
        google_sub=row["google_sub"] if "google_sub" in keys else None,
        avatar_url=row["avatar_url"] if "avatar_url" in keys else None,
    )


def get_auth_user_by_id(connection: sqlite3.Connection, user_id: int) -> AppUser | None:
    """Fetch auth-relevant user fields without pulling the large avatar_url blob."""

    row = connection.execute(
        f"SELECT {_AUTH_USER_COLUMNS} FROM users WHERE id = ?",
        (user_id,),
    ).fetchone()
    return None if row is None else _row_to_user(row)


def get_user_by_id(connection: sqlite3.Connection, user_id: int) -> AppUser | None:
    """Fetch a user by primary key."""

    row = connection.execute(
        f"SELECT {_USER_COLUMNS} FROM users WHERE id = ?",
        (user_id,),
    ).fetchone()
    return None if row is None else _row_to_user(row)


def get_user_by_email(connection: sqlite3.Connection, email: str) -> AppUser | None:
    """Fetch a mobile user by email."""

    row = connection.execute(
        f"SELECT {_USER_COLUMNS} FROM users WHERE email = ?",
        (email.strip().lower(),),
    ).fetchone()
    return None if row is None else _row_to_user(row)


def get_user_by_google_sub(
    connection: sqlite3.Connection,
    google_sub: str,
) -> AppUser | None:
    """Fetch a user by their immutable Google subject."""

    row = connection.execute(
        f"SELECT {_USER_COLUMNS} FROM users WHERE google_sub = ?",
        (google_sub,),
    ).fetchone()
    return None if row is None else _row_to_user(row)


def _validate_google_sub(google_sub: str) -> str:
    if not google_sub:
        raise ValueError("Google subject is required.")
    if len(google_sub) > GOOGLE_SUB_MAX_LENGTH:
        raise ValueError("Google subject is too long.")
    return google_sub


def get_user_by_telegram_id(
    connection: sqlite3.Connection,
    telegram_user_id: int,
) -> AppUser | None:
    """Fetch a Telegram user by their Telegram ID."""

    row = connection.execute(
        f"SELECT {_USER_COLUMNS} FROM users WHERE telegram_user_id = ?",
        (telegram_user_id,),
    ).fetchone()
    return None if row is None else _row_to_user(row)


def create_mobile_user(
    connection: sqlite3.Connection,
    *,
    email: str,
    password_hash: str,
    first_name: str | None = None,
    timezone: str = "Asia/Jakarta",
    currency: str = "IDR",
) -> AppUser:
    """Create a mobile user and seed their default categories."""

    with transaction(connection):
        cursor = connection.execute(
            """
            INSERT INTO users (email, password_hash, first_name, timezone, currency)
            VALUES (?, ?, ?, ?, ?)
            """,
            (email.strip().lower(), password_hash, first_name, timezone, currency),
        )

        user_id = cursor.lastrowid
        seed_default_categories(connection, user_id)

    user = get_user_by_id(connection, user_id)
    if user is None:
        raise RuntimeError("Failed to create mobile user")
    return user


def create_google_user(
    connection: sqlite3.Connection,
    *,
    google_sub: str,
    email: str,
    first_name: str | None = None,
    timezone: str = "Asia/Jakarta",
    currency: str = "IDR",
) -> AppUser:
    """Create a passwordless Google user. The caller owns the transaction boundary."""

    validated_sub = _validate_google_sub(google_sub)
    cursor = connection.execute(
        """
        INSERT INTO users (google_sub, email, password_hash, first_name, timezone, currency)
        VALUES (?, ?, NULL, ?, ?, ?)
        """,
        (validated_sub, email.strip().lower(), first_name, timezone, currency),
    )
    # Read immediately: PostgreSQL's lazy lastrowid uses lastval(), which the
    # category inserts below would otherwise replace.
    user_id = cursor.lastrowid
    seed_default_categories(connection, user_id)

    user = get_user_by_id(connection, user_id)
    if user is None:
        raise RuntimeError("Failed to create Google user")
    return user


def link_google_identity(
    connection: sqlite3.Connection,
    *,
    user_id: int,
    google_sub: str,
) -> AppUser | None:
    """Attach a Google subject only while the account has none.

    Returns the current user. A concurrent caller can win the race, so the route
    re-reads and compares the stored subject when this update changes no row.
    """

    validated_sub = _validate_google_sub(google_sub)
    connection.execute(
        """
        UPDATE users
        SET google_sub = ?
        WHERE id = ? AND google_sub IS NULL
        """,
        (validated_sub, user_id),
    )
    return get_user_by_id(connection, user_id)


def get_or_create_user(
    connection: sqlite3.Connection,
    *,
    telegram_user_id: int,
    first_name: str | None = None,
    username: str | None = None,
    timezone: str = "Asia/Jakarta",
    currency: str = "IDR",
) -> AppUser:
    """Return the existing Telegram user or create it once."""

    existing_user = get_user_by_telegram_id(connection, telegram_user_id)
    if existing_user is not None:
        return existing_user

    connection.execute(
        """
        INSERT INTO users (telegram_user_id, first_name, username, timezone, currency)
        VALUES (?, ?, ?, ?, ?)
        """,
        (telegram_user_id, first_name, username, timezone, currency),
    )

    created_user = get_user_by_telegram_id(connection, telegram_user_id)
    if created_user is None:
        raise RuntimeError("Failed to create user")
    return created_user


def validate_first_name(first_name: str) -> str:
    cleaned = first_name.strip()
    if not cleaned:
        raise ValueError("Nama tidak boleh kosong.")
    if len(cleaned) > FIRST_NAME_MAX_LENGTH:
        raise ValueError("Nama maksimal 80 karakter.")
    return cleaned


def validate_avatar_data_uri(avatar_url: str) -> str:
    if len(avatar_url) > AVATAR_DATA_URI_MAX_LENGTH:
        raise ValueError("Ukuran foto profil terlalu besar.")
    match = _AVATAR_DATA_URI_RE.fullmatch(avatar_url)
    if match is None:
        raise ValueError("Format foto profil harus JPEG, PNG, atau WEBP.")
    kind, encoded = match.groups()
    try:
        raw = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        raise ValueError("Data foto profil tidak valid.") from None
    if not raw or len(raw) > AVATAR_MAX_BYTES:
        raise ValueError("Ukuran foto profil terlalu besar.")
    if kind == "jpeg" and not raw.startswith(b"\xff\xd8\xff"):
        raise ValueError("File gambar JPEG tidak valid.")
    if kind == "png" and not raw.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError("File gambar PNG tidak valid.")
    if kind == "webp" and not (len(raw) >= 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP"):
        raise ValueError("File gambar WEBP tidak valid.")
    return avatar_url


def update_user_profile(
    connection: sqlite3.Connection,
    *,
    user_id: int,
    first_name: str | None = None,
    timezone: str | None = None,
    currency: str | None = None,
    avatar_url: str | None | object = _UNSET,
) -> AppUser | None:
    """Update the editable profile fields of one user."""

    current = get_user_by_id(connection, user_id)
    if current is None:
        return None

    next_first_name = (
        validate_first_name(first_name) if first_name is not None else current.first_name
    )
    if avatar_url is _UNSET:
        next_avatar = current.avatar_url
    elif avatar_url is None:
        next_avatar = None
    else:
        if not isinstance(avatar_url, str):
            raise ValueError("Format foto profil tidak valid.")
        next_avatar = validate_avatar_data_uri(avatar_url)

    connection.execute(
        """
        UPDATE users
        SET first_name = ?, timezone = ?, currency = ?, avatar_url = ?
        WHERE id = ?
        """,
        (
            next_first_name,
            timezone if timezone is not None else current.timezone,
            currency if currency is not None else current.currency,
            next_avatar,
            user_id,
        ),
    )
    return get_user_by_id(connection, user_id)


def bump_token_version(connection: sqlite3.Connection, *, user_id: int) -> AppUser | None:
    """Invalidate every token previously issued to one user."""

    with transaction(connection):
        cursor = connection.execute(
            "UPDATE users SET token_version = token_version + 1 WHERE id = ?",
            (user_id,),
        )
        if cursor.rowcount == 0:
            return None
    return get_user_by_id(connection, user_id)


def create_telegram_link_code(
    connection: sqlite3.Connection,
    *,
    user_id: int,
    code: str,
    ttl_minutes: int = 10,
) -> str:
    """Buat kode tautan satu pakai untuk menghubungkan akun Mobile dengan Telegram.

    Kode lama milik pengguna yang sama langsung dihapus, sehingga hanya kode
    terbaru yang berlaku. Pemanggil wajib menangani ``IntegrityError`` bila kode
    bertabrakan dengan kode pengguna lain.
    """

    expires_at = (
        datetime.now(timezone.utc) + timedelta(minutes=ttl_minutes)
    ).strftime("%Y-%m-%d %H:%M:%S")
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    # Buang kode kedaluwarsa milik siapa pun, supaya tabel tidak menumpuk
    # baris dari pengguna yang minta kode tapi tidak pernah mengirimkannya
    # ke bot. Kode kedaluwarsa sudah tidak bisa dipakai, jadi aman dihapus.
    connection.execute(
        "DELETE FROM telegram_link_codes WHERE expires_at < ?",
        (now,),
    )
    connection.execute(
        "DELETE FROM telegram_link_codes WHERE user_id = ?",
        (user_id,),
    )
    connection.execute(
        """
        INSERT INTO telegram_link_codes (user_id, code, expires_at, used)
        VALUES (?, ?, ?, 0)
        """,
        (user_id, code, expires_at),
    )
    return code


def peek_telegram_link_code(
    connection: sqlite3.Connection,
    *,
    code: str,
) -> int | None:
    """Baca kode tautan tanpa menghanguskannya. None jika tidak valid/kedaluwarsa.

    Dipakai bot supaya kode tidak hangus ketika penggabungan akun ditolak
    (misalnya Telegram sudah terhubung ke akun Mobile lain).
    """

    row = connection.execute(
        """
        SELECT id, user_id, expires_at, used
        FROM telegram_link_codes
        WHERE code = ? AND used = 0
        """,
        (code,),
    ).fetchone()
    if row is None:
        return None
    if row["expires_at"] < datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"):
        return None
    return int(row["user_id"])


def consume_telegram_link_code(
    connection: sqlite3.Connection,
    *,
    code: str,
) -> int | None:
    """Verifikasi dan konsumsi kode tautan. Mengembalikan user_id atau None jika tidak valid/kedaluwarsa."""

    row = connection.execute(
        """
        SELECT id, user_id, expires_at, used
        FROM telegram_link_codes
        WHERE code = ? AND used = 0
        """,
        (code,),
    ).fetchone()
    if row is None:
        return None
    if row["expires_at"] < datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"):
        return None
    connection.execute(
        "UPDATE telegram_link_codes SET used = 1 WHERE id = ?",
        (row["id"],),
    )
    return int(row["user_id"])


def link_telegram_account(
    connection: sqlite3.Connection,
    *,
    user_id: int,
    telegram_user_id: int,
) -> AppUser:
    """Gabungkan identitas Telegram ke baris akun Mobile utama.

    Hanya baris bot "murni" (tanpa ``email`` dan ``password_hash``) yang boleh
    digabung dan dihapus. Baris dengan kredensial Mobile tidak pernah disentuh,
    sehingga kode tautan tidak bisa dipakai untuk mengambil alih akun lain.
    Semua ``source_key`` yang memuat id bot ikut ditulis ulang ke id pemilik,
    supaya hapus utang/jadwal nanti tetap menemukan baris kasnya.

    Raises:
        ValueError: bila Telegram sudah terhubung ke akun Mobile lain.
    """

    connection.row_factory = sqlite3.Row

    # Cek apakah telegram_user_id sudah digunakan oleh baris lain (biasanya bot).
    bot_user = get_user_by_telegram_id(connection, telegram_user_id)
    if bot_user is not None and bot_user.id != user_id:
        if (
            bot_user.email is not None
            or bot_user.password_hash is not None
            or bot_user.google_sub is not None
        ):
            raise ValueError("Telegram ini sudah terhubung ke akun lain.")

        bot_id = bot_user.id

        # Petakan kategori bot ke kategori owner yang setara (type + name),
        # agar UNIQUE (user_id, type, name) tidak bentrok saat digabung.
        bot_categories = connection.execute(
            "SELECT id, type, name, aliases, is_default FROM categories WHERE user_id = ?",
            (bot_id,),
        ).fetchall()
        for category in bot_categories:
            owner_category = connection.execute(
                "SELECT id FROM categories WHERE user_id = ? AND type = ? AND name = ?",
                (user_id, category["type"], category["name"]),
            ).fetchone()
            if owner_category is None:
                cursor = connection.execute(
                    """
                    INSERT INTO categories (user_id, type, name, aliases, is_default)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        user_id,
                        category["type"],
                        category["name"],
                        category["aliases"],
                        category["is_default"],
                    ),
                )
                new_category_id = cursor.lastrowid
            else:
                new_category_id = owner_category["id"]
            connection.execute(
                "UPDATE transactions SET category_id = ? WHERE category_id = ?",
                (new_category_id, category["id"]),
            )
            connection.execute(
                "UPDATE recurring_transactions SET category_id = ? WHERE category_id = ?",
                (new_category_id, category["id"]),
            )
            owner_budget = connection.execute(
                "SELECT id FROM budgets WHERE user_id = ? AND category_id = ?",
                (user_id, new_category_id),
            ).fetchone()
            if owner_budget is None:
                connection.execute(
                    "UPDATE budgets SET user_id = ?, category_id = ? WHERE user_id = ? AND category_id = ?",
                    (user_id, new_category_id, bot_id, category["id"]),
                )
            else:
                connection.execute(
                    "DELETE FROM budgets WHERE user_id = ? AND category_id = ?",
                    (bot_id, category["id"]),
                )

        # Pindahkan semua data milik bot ke akun utama, lalu hapus kategori bot.
        # ``source_key`` memuat user id, jadi harus ditulis ulang: kalau tidak,
        # hapus utang/jadwal nanti tidak menemukan baris kasnya lagi.
        #
        # Penggantian dikunci per prefix (``debt:``, ``debt_payment:``,
        # ``recurring:``, ``shopping_list:``). Pola lama ``":<bot_id>:"`` bisa
        # ikut mengganti id jadwal atau id pembayaran yang kebetulan angkanya sama
        # dengan id bot, misalnya ``recurring:2:2:2026-11-02`` menjadi ``recurring:1:1:...``.
        #
        # ``source_key`` punya indeks unik, jadi baris kas bot yang kuncinya
        # sudah dipakai pemilik (data hasil restore manual, misalnya) dibuang
        # dulu. Baris kas bersifat turunan: yang dipertahankan adalah milik
        # pemilik, bukan duplikat dari baris bot.
        for prefix in ("debt", "debt_payment", "recurring", "shopping_list"):
            connection.execute(
                """
                DELETE FROM transactions
                WHERE user_id = ?
                  AND source_key LIKE ?
                  AND REPLACE(source_key, ?, ?) IN (
                      SELECT source_key FROM transactions
                      WHERE user_id = ? AND source_key IS NOT NULL
                  )
                """,
                (
                    bot_id,
                    f"{prefix}:{bot_id}:%",
                    f"{prefix}:{bot_id}:",
                    f"{prefix}:{user_id}:",
                    user_id,
                ),
            )
            connection.execute(
                """
                UPDATE transactions
                SET user_id = ?, source_key = REPLACE(source_key, ?, ?)
                WHERE user_id = ? AND source_key LIKE ?
                """,
                (
                    user_id,
                    f"{prefix}:{bot_id}:",
                    f"{prefix}:{user_id}:",
                    bot_id,
                    f"{prefix}:{bot_id}:%",
                ),
            )
        # Sisa transaksi bot tanpa ``source_key`` (input manual, misalnya) tetap
        # ikut pindah. Tanpa baris ini, transaksi biasa akan tertinggal.
        connection.execute(
            """
            UPDATE transactions
            SET user_id = ?
            WHERE user_id = ? AND (source_key IS NULL OR source_key NOT LIKE 'debt:%'
                                   AND source_key NOT LIKE 'debt_payment:%'
                                   AND source_key NOT LIKE 'recurring:%'
                                   AND source_key NOT LIKE 'shopping_list:%')
            """,
            (user_id, bot_id),
        )
        connection.execute(
            "UPDATE debts SET user_id = ? WHERE user_id = ?", (user_id, bot_id)
        )
        connection.execute(
            "UPDATE recurring_transactions SET user_id = ? WHERE user_id = ?",
            (user_id, bot_id),
        )
        connection.execute(
            "UPDATE shopping_lists SET user_id = ? WHERE user_id = ?",
            (user_id, bot_id),
        )
        connection.execute(
            "UPDATE shopping_list_items SET user_id = ? WHERE user_id = ?",
            (user_id, bot_id),
        )
        owner_overall_budget = connection.execute(
            "SELECT id FROM budgets WHERE user_id = ? AND category_id IS NULL",
            (user_id,),
        ).fetchone()
        if owner_overall_budget is None:
            connection.execute(
                "UPDATE budgets SET user_id = ? WHERE user_id = ? AND category_id IS NULL",
                (user_id, bot_id),
            )
        else:
            connection.execute(
                "DELETE FROM budgets WHERE user_id = ? AND category_id IS NULL",
                (bot_id,),
            )
        connection.execute("DELETE FROM categories WHERE user_id = ?", (bot_id,))
        connection.execute(
            "UPDATE transaction_audit SET user_id = ? WHERE user_id = ?",
            (user_id, bot_id),
        )
        # Hapus baris bot duplikat.
        connection.execute("DELETE FROM users WHERE id = ?", (bot_id,))

    connection.execute(
        """
        UPDATE users
        SET telegram_user_id = ?
        WHERE id = ?
        """,
        (telegram_user_id, user_id),
    )
    return get_user_by_id(connection, user_id)


def unlink_telegram_account(
    connection: sqlite3.Connection,
    *,
    user_id: int,
) -> AppUser | None:
    """Lepas tautan Telegram dari akun Mobile tanpa menyentuh datanya.

    Semua transaksi, utang, dan jadwal tetap milik akun ini. Hanya
    ``telegram_user_id`` yang dikosongkan, sehingga pengguna bisa menautkan
    akun Telegram baru lewat kode tautan. Kode yang belum terpakai ikut dihapus
    agar tidak bisa dipakai setelah tautan dilepas.

    Mengembalikan None bila akun tidak ditemukan.
    """

    connection.row_factory = sqlite3.Row
    current = get_user_by_id(connection, user_id)
    if current is None:
        return None

    connection.execute(
        "DELETE FROM telegram_link_codes WHERE user_id = ?",
        (user_id,),
    )
    connection.execute(
        "UPDATE users SET telegram_user_id = NULL WHERE id = ?",
        (user_id,),
    )
    return get_user_by_id(connection, user_id)


def get_telegram_link_code(
    connection: sqlite3.Connection,
    *,
    code: str,
) -> int | None:
    """Cek kode tautan tanpa mengonsumsi (digunakan untuk debug/tes)."""

    row = connection.execute(
        """
        SELECT user_id, expires_at, used
        FROM telegram_link_codes
        WHERE code = ?
        """,
        (code,),
    ).fetchone()
    if row is None:
        return None
    if row["used"] == 1:
        return None
    if row["expires_at"] < datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"):
        return None
    return int(row["user_id"])
