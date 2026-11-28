# Audit Arsitektur Repositori

## Ringkasan Arsitektur & Fondasi yang Sudah Baik

Repositori ini berbentuk monorepo 3 klien (`mobile/` Expo, `backend/` FastAPI, `src/bot04/` Telegram bot) yang berbagi satu inti domain di `finance_core/`. Beberapa keputusan fondasinya sudah baik:
- Penyatuan akses DB ke `finance_core/` dibanding duplikasi penuh antar klien.
- Kesadaran keamanan cukup kuat: validasi `SECRET_KEY` di produksi, pembatasan bcrypt 72-byte, RLS default-deny di Supabase, `token_version` untuk revokasi, dan `AppLock` fail-closed di perangkat.
- CI ([ci.yml](../.github/workflows/ci.yml)) menjalankan test suite Python termasuk Postgres 16 dan type-check TypeScript.

Namun, seiring bertambahnya fitur (utang-piutang, recurring, shopping list, budget, audit trail, Google auth, account security), muncul sejumlah **masalah arsitektur struktural** yang berisiko tinggi pada keandalan produksi, konsistensi data, performa, dan maintainability.

---

## Masalah-Masalah Terbesar

### 🔴 Kritis — Berisiko Bug Produksi & Inkonsistensi Data

#### 1. Abstraksi Dual-Database (SQLite ↔ PostgreSQL) Bocor dan Rapuh
Alih-alih memakai query layer standar (mis. SQLAlchemy Core + Alembic), proyek menggunakan penerjemah SQL berbasis parsing karakter di runtime ([connection.py](../finance_core/db/connection.py#L75-L143)) dan memelihara **dua skrip migrasi terpisah secara manual** ([migrations.py](../finance_core/db/migrations.py) dan [postgres_schema.py](../finance_core/db/postgres_schema.py)).

- **Kebocoran exception dialek (`sqlite3.IntegrityError` tidak menangkap error PostgreSQL)**: Di 5 titik penting, kode hanya menangkap `sqlite3.IntegrityError`. Di produksi (PostgreSQL/`psycopg`), error constraint/duplikat akan lolos sebagai **HTTP 500** atau crash:
  - [categories.py](../backend/app/routes/categories.py#L49-L53) — duplikat kategori jadi 500 di Postgres.
  - [auth.py](../backend/app/routes/auth.py#L293-L295) — retry kolisi kode 6-digit Telegram gagal di Postgres.
  - [debts.py](../backend/app/routes/debts.py#L322-L326) — error integritas pembayaran tidak tertangkap di Postgres.
  - [recurring.py](../finance_core/db/recurring.py#L325-L326) — satu error integritas bisa menggagalkan seluruh tick scheduler di Postgres.
  - [app.py](../src/bot04/bot/app.py#L528-L530) — `/link` Telegram crash pada unique violation di Postgres.
  *(Helper `_is_unique_violation` sebenarnya sudah dibuat di [auth.py](../backend/app/routes/auth.py#L110-L113), tetapi tidak pernah dipusatkan di `finance_core/db`.)*
- **Emulasi `lastrowid` memakai `SELECT lastval()` yang rapuh** ([connection.py](../finance_core/db/connection.py#L156-L168)): `lastrowid` dihitung lazy lewat `lastval()` pada koneksi yang sama dan rentan salah ID jika ada statement lain di antara `INSERT` dan pembacaan `lastrowid` (mis. [debts.py](../finance_core/db/debts.py#L409-L429) menjalankan `UPDATE` sebelum membaca `cursor.lastrowid`). Selain itu, tiap `INSERT` membutuhkan 3 round-trip (INSERT → `SELECT lastval()` → `SELECT` ulang) alih-alih `RETURNING`.
- **Risiko *schema drift***: Setiap migrasi baru harus ditulis dua kali (SQLite triggers vs PL/pgSQL functions + `ENABLE ROW LEVEL SECURITY`). Tipe data PostgreSQL juga ikut "diturunkan" ke bentuk SQLite (`TEXT` untuk timestamp, `SMALLINT 0/1` untuk boolean).

#### 2. Batas Transaksi (Transaction Boundary) Inkonsisten & Rawan Partial Commit / Race Condition
Meskipun dokumentasi ([architecture.md](architecture.md#L48-L56)) dan [dependencies.py](../backend/app/auth/dependencies.py#L29-L30) menyatakan *"Repositories do not commit; the request is the transaction boundary"*, praktiknya bertolak belakang:
- **Nested `transaction()` rusak di SQLite**: [connection.py](../finance_core/db/connection.py#L364-L383) hanya memakai savepoint di PostgreSQL; di SQLite langsung memanggil `connection.commit()`. Ketika repository seperti `create_mobile_user` ([users.py](../finance_core/db/users.py#L158)) atau `bump_token_version` ([users.py](../finance_core/db/users.py#L337)) memanggil `with transaction(connection):` di dalam `with db_transaction(db):` milik route ([auth.py](../backend/app/routes/auth.py#L139-L147)), transaksi ter-commit lebih awal dan tidak bisa di-rollback penuh jika langkah setelahnya gagal.
- **Write di luar `transaction()` menyebabkan partial commit**: Di PostgreSQL, memasuki `transaction()` terluar menjalankan `self._connection.commit()` terlebih dahulu ([connection.py](../finance_core/db/connection.py#L242-L243)). Di [recurring.py](../backend/app/routes/recurring.py#L106-L124) dan [L167-L215](../backend/app/routes/recurring.py#L167-L215), `find_or_create_category()` (yang melakukan `INSERT INTO categories`) dipanggil **sebelum** `with transaction(db):`. Jika operasi jadwal di bawahnya gagal, kategori baru sudah terlanjur ter-commit.
- **TOCTOU / Race condition pada mutasi Utang**:
  - [debts.py](../backend/app/routes/debts.py#L210-L237) (`edit_debt`) membaca `existing` **di luar** transaksi dan tanpa `FOR UPDATE`, lalu menghitung `remaining = target_total - existing.paid_amount` dari snapshot yang bisa basi saat ada cicilan/pelunasan konkuren.
  - [debts.py](../backend/app/routes/debts.py#L297-L316) (`add_payment`) juga membaca metadata `debt` di luar transaksi sebelum lock diambil.
- **Konflik tanggung jawab commit**: `get_db()` melakukan `commit()` di akhir request, namun hampir semua route juga memanggil `with transaction(db):`. Ini membuat perilaku rollback sulit diprediksi (contoh: [account_security.py](../backend/app/routes/account_security.py#L178-L188) secara sengaja memanfaatkan commit awal agar `HTTPException` tidak me-rollback counter tebakan).

#### 3. Bottleneck Performa Tersembunyi: Avatar 410 KB Dibaca pada *Setiap* Request Terautentikasi
- Foto profil disimpan sebagai Base64 Data URI hingga **410 KB** langsung di kolom `users.avatar_url` ([users.py](../finance_core/db/users.py#L61-L72)).
- `_USER_COLUMNS` selalu menyertakan `avatar_url`, dan `get_current_user()` memanggil `get_user_by_id()` pada **setiap request API** ([dependencies.py](../backend/app/auth/dependencies.py#L61)).
- Di layar Beranda saja, mobile menembakkan **6 request paralel** ([index.tsx](../mobile/app/(tabs)/index.tsx#L97-L104)) — artinya sekali buka Beranda, backend menarik ~2,4 MB data avatar dari Supabase hanya untuk autentikasi JWT, padahal 5 dari 6 endpoint tidak membutuhkan avatar.

---

### 🟠 Tinggi — Menghambat Skalabilitas, Reuse Domain, & Maintainability

#### 4. Kebocoran Domain Logic ke Transport Layer & Inversi Dependensi di `finance_core`
- **Logika bisnis terpecah antara `backend/app/routes/` dan `finance_core/`**:
  - Sinkronisasi kas saat membuat utang, mencatat cicilan, dan pelunasan (`status="settled"`) hidup di HTTP route [backend/app/routes/debts.py](../backend/app/routes/debts.py#L44-L140), sementara sinkronisasi saat update/delete hidup di [finance_core/db/debts.py](../finance_core/db/debts.py#L217-L341). Bot Telegram atau script tidak bisa memakai domain utang secara utuh tanpa menduplikasi aturan ini.
  - Aturan penjadwalan `_next_run_date` ada di [backend/app/routes/recurring.py](../backend/app/routes/recurring.py#L66-L83); perbandingan arus kas periode sebelumnya ada di [backend/app/routes/reports.py](../backend/app/routes/reports.py#L257-L370); orkestrasi password reset ada di [backend/app/routes/account_security.py](../backend/app/routes/account_security.py).
- **Inversi dependensi internal**: Layer `finance_core/db/` mengimpor layer di atasnya — [shopping_lists.py](../finance_core/db/shopping_lists.py#L10) mengimpor `services.transaction_service`, dan [budgets.py](../finance_core/db/budgets.py#L11) mengimpor `reports.date_ranges`. Batas repository vs service tidak tegas.
- **Relasi antar entitas berbasis string `source_key` yang rapuh**: Keterkaitan transaksi turunan (utang, cicilan, recurring, shopping list) dikodekan sebagai string (`debt:<user_id>:<debt_id>`), yang memaksa operasi `REPLACE()` manual pada string saat merge akun Telegram ([users.py](../finance_core/db/users.py#L520-L552)). Di fungsi merge yang sama ([users.py](../finance_core/db/users.py#L565-L578)), tabel baru **`budgets`, `shopping_lists`, dan `shopping_list_items` terlewat dimigrasikan** sehingga akan hilang oleh `ON DELETE CASCADE` jika baris bot punya data di sana.

#### 5. Arsitektur Runtime Masih Terkunci pada Single-Process (Tidak Aman untuk Multi-Worker)
Meski ada dukungan PostgreSQL, hampir seluruh komponen runtime tidak *stateless*:
- **Rate limiter in-memory** ([rate_limit.py](../backend/app/auth/rate_limit.py#L24-L85)): Reset tiap restart dan melonggar $N\times$ bila berjalan dengan $N$ worker.
- **Recurring scheduler menempel di setiap proses FastAPI** ([main.py](../backend/app/main.py#L49-L57), [scheduler.py](../backend/app/scheduler.py#L30-L52)): Polling tiap 30 detik di tiap worker, memakan slot pool kecil (`max_size=5` di [connection.py](../finance_core/db/connection.py#L298)), dan memuat **seluruh** jadwal aktif semua user ke memori sebelum memfilter tanggal due di Python ([recurring.py](../finance_core/db/recurring.py#L246-L265)).
- **Migrasi DDL berjalan saat startup aplikasi** ([main.py](../backend/app/main.py#L43), [app.py](../src/bot04/bot/app.py#L132)): Berjalan pada `DATABASE_URL` yang di produksi menggunakan **Supabase transaction pooler (port 6543)**, padahal [README.md](../README.md#L83-L85) sendiri memperingatkan DDL seharusnya dijalankan lewat koneksi direct/session (port 5432), bukan pooler.
- **Pengiriman email reset memakai `BackgroundTasks` sinkron in-process** ([account_security.py](../backend/app/routes/account_security.py#L68-L89), [mailer.py](../backend/app/auth/mailer.py#L27-L53)): Tidak durable jika proses restart dan tidak ada retry mechanism.
- **Bot Telegram ter-serialisasi total**: Memakai `concurrent_updates(False)` ([app.py](../src/bot04/bot/app.py#L124)), satu global `_DB_LOCK` ([L693-L707](../src/bot04/bot/app.py#L693-L707)), dan `PendingConfirmationStore` in-memory.

#### 6. Arsitektur Mobile: Tanpa Server-State/Cache Layer, God Screens, & Custom Test Harness yang Membocori Kode Produksi
- **Tanpa data-fetching/caching layer (seperti TanStack Query / SWR)**:
  - Tiap screen mengelola `useState` + `useFocusEffect` + `requestSeqRef` manual ([index.tsx](../mobile/app/(tabs)/index.tsx#L85-L174), [reports.tsx](../mobile/app/(tabs)/reports.tsx#L59-L112), [debts.tsx](../mobile/app/debts.tsx#L37-L71)).
  - Setiap perpindahan tab memicu refetch penuh (6 request paralel di Beranda; 1+3 waterfall request di Laporan), boros bandwidth/baterai, tidak ada cache lintas-layar, dan nol ketahanan offline.
- **God-screen monolitik**: Banyak screen menumpuk 700–1.100+ baris yang mencampur state form, modal, logika bisnis, API call, dan styling:
  - [app-lock.tsx](../mobile/app/app-lock.tsx) (1.110 baris)
  - [transactions.tsx](../mobile/app/transactions.tsx) (1.070 baris)
  - [shopping-list/[id].tsx](../mobile/app/shopping-list/[id].tsx) (964 baris)
  - [settings.tsx](../mobile/app/settings.tsx) (886 baris)
  - [transaction/[id].tsx](../mobile/app/transaction/[id].tsx) (817 baris)
  - [index.tsx](../mobile/app/(tabs)/index.tsx) (783 baris)
- **Custom React renderer di test harness ([screen-harness.cjs](../mobile/tests/support/screen-harness.cjs), 769 baris)**: Mengimplementasikan ulang React hooks dan VM transpiler sendiri alih-alih Jest + RNTL. Ini berdampak buruk hingga **membocori kode produksi**: komponen produksi terpaksa menulis defensive check seperti `typeof debtApi.getDebts === 'function'` dan `typeof budgetApi?.getOverview === 'function'` ([index.tsx](../mobile/app/(tabs)/index.tsx#L89-L96), [reports.tsx](../mobile/app/(tabs)/reports.tsx#L75-L82)) semata-mata agar lolos stub parsial di harness tes.
- **Interceptor Axios bergantung pada pencocokan teks error bahasa Indonesia**: [api.ts](../mobile/services/api.ts#L90-L93) mengecek string persis `'Token tidak valid atau sudah kedaluwarsa.'` dan `'Token sudah tidak berlaku. Silakan login kembali.'` untuk memutuskan refresh token. Perubahan copywriting di backend langsung mematahkan sesi auth mobile.

---

### 🟡 Sedang — Keamanan, Skalabilitas Query, Kontrak API, & Operasional

#### 7. Agregasi Laporan di Python & Rentang Tanggal Tidak Dibatasi
- Seluruh kalkulasi laporan dan budget ([aggregator.py](../finance_core/reports/aggregator.py), [budgets.py](../finance_core/db/budgets.py#L227-L242)) menarik semua baris transaksi mentah ke Python alih-alih `SUM ... GROUP BY` di SQL.
- Endpoint `/api/reports/category-breakdown` dan `/api/reports/investment` ([reports.py](../backend/app/routes/reports.py#L181-L254)) tidak memvalidasi `start_date <= end_date` maupun batas maksimum rentang tanggal, sehingga rentang arbitrer bisa memicu beban query & memori besar.

#### 8. Kelemahan Desain Sesi JWT, Error Contract, & Proxy IP
- **Refresh token tidak dirotasi & tidak ada sesi per perangkat**: [auth.py](../backend/app/routes/auth.py#L229) mengeluarkan token baru tanpa membatalkan refresh token lama (tidak ada token rotation / reuse detection), dan logout mencabut semua perangkat sekaligus.
- **Tidak ada error code terstruktur & bahasa pesan campur aduk**: [auth.py](../backend/app/routes/auth.py) dan [transactions.py](../backend/app/routes/transactions.py) berbahasa Indonesia, sementara [account_security.py](../backend/app/routes/account_security.py) dan sebagian [schemas.py](../backend/app/models/schemas.py#L46) berbahasa Inggris.
- **Parsing `X-Forwarded-For` mengambil IP paling kiri** ([client_ip.py](../backend/app/auth/client_ip.py#L44-L50)): Aman hanya jika Cloudflare selalu mengisi `CF-Connecting-IP`; di balik proxy generik yang men-append IP, nilai paling kiri mudah dipalsukan klien untuk melewati rate limiter.
- **Kontrak tipe Backend ↔ Mobile disinkronkan manual**: [schemas.py](../backend/app/models/schemas.py) (623 baris) dan [mobile/types/index.ts](../mobile/types/index.ts) (379 baris) tidak dihubungkan lewat codegen OpenAPI.

#### 9. Konfigurasi, Packaging, & Operasional Deployment
- **Startup OTA update memblokir boot screen**: [app/_layout.tsx](../mobile/app/_layout.tsx#L70-L77) menahan seluruh app di layar loading sambil menunggu `checkAndApplyStartupUpdate` (hingga 3,5 detik timeout check / 15 detik download).
- **URL produksi & placeholder tersebar di config mobile**: `https://api-finindv.nikahbos.web.id` di-hardcode di [eas.json](../mobile/eas.json#L15-L37) (termasuk profile `development`) dan [.github/workflows/eas-mobile.yml](../.github/workflows/eas-mobile.yml#L66), sementara `iosUrlScheme` di [app.json](../mobile/app.json#L48) masih placeholder `REPLACE_WITH_IOS_CLIENT_ID`.
- **Manifest dependensi Python terpecah tanpa lockfile**: [pyproject.toml](../pyproject.toml#L11-L23) dan [backend/requirements.txt](../backend/requirements.txt) terpisah tanpa lockfile deterministik; `get_settings()` juga dipanggil berulang kali di hampir setiap request ([backend/app/config.py](../backend/app/config.py#L54)), sedangkan `TRUSTED_PROXIES` dibaca terpisah lewat `os.getenv` ([client_ip.py](../backend/app/auth/client_ip.py#L31)).
- **Observability & deployment masih minim**: Health check `GET /` ([main.py](../backend/app/main.py#L106-L117)) tidak mengecek konektivitas DB, belum ada structured logging / request ID / error tracking, dan deployment produksi panel masih mengandalkan upload file manual dengan opt-in `ALLOW_SQLITE_IN_PRODUCTION=1` ([panel-backend-deployment.md](panel-backend-deployment.md)).

---

## Prioritas Perbaikan yang Disarankan (Jika Nanti Akan Dieksekusi)

1. **Segera (stabilitas produksi)**:
   - Buat abstraksi error DB tunggal di `finance_core/db` (tangani `sqlite3.IntegrityError` dan `psycopg.IntegrityError` seragam) dan pastikan semua jalur write memakai satu pola transaksi yang konsisten (termasuk savepoint di SQLite + pindahkan read-before-write & `find_or_create_category` ke dalam transaksi).
   - Pisahkan `avatar_url` dari query autentikasi `get_current_user()` (atau pindahkan avatar ke object storage seperti Supabase Storage).
2. **Jangka pendek (arsitektur domain & mobile)**:
   - Tarik logika bisnis (debt cash-sync, recurring next-run, report delta) dari FastAPI routes ke `finance_core/services/` dan hilangkan impor balik `db -> services/reports`.
   - Standarkan error API dengan `error_code` terstruktur agar interceptor Axios tidak bergantung pada teks terjemahan.
   - Adopsi server-state cache (mis. TanStack Query) di mobile + pecah god-screens menjadi komponen/hook terpisah.
3. **Jangka menengah (skalabilitas & maintainability)**:
   - Evaluasi migrasi layer DB ke SQLAlchemy Core + Alembic untuk menghapus dual-migration manual & string-rewriting SQL.
   - Pisahkan recurring scheduler & migration runner dari proses web API, dan pindahkan rate limiter ke store bersama (Redis/Postgres) jika menjalankan >1 worker.
