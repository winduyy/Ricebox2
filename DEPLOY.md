# Panduan Deploy Nyam Box ke Vercel + Turso (Windows)

Panduan ini menjelaskan langkah demi langkah menjalankan **toko pelanggan, panel admin, dan API backend** Nyam Box di **Vercel** dengan database permanen **Turso (libSQL)**.

> **Peringatan Penting:**
> File database lokal (`data/ricebox.db`) **tidak ikut ter-deploy** ke Vercel (diabaikan oleh `.gitignore` dan sistem file Vercel bersifat sementara/read-only). Semua data produksi disimpan di database online **Turso**.

---

## 1. Membuat Database Turso & Mengambil URL + Token

1. Buat akun gratis di [https://turso.tech](https://turso.tech) (bisa login dengan GitHub).
2. Di dashboard Turso, klik **Create Database**, beri nama misalnya `nyambox`, pilih region terdekat (mis. **Singapore / `sin`**).
3. Setelah database dibuat:
   - Salin **Database URL** (format: `libsql://nyambox-<nama>.turso.io`).
   - Klik **Generate Token** (atau **Create Token**) untuk membuat **Auth Token** dengan akses **Read & Write**, lalu salin tokennya.

*(Opsional via Turso CLI di Windows)*:
- `turso db create nyambox --location sin`
- `turso db show nyambox --url`
- `turso db tokens create nyambox`

---

## 2. Mengisi Environment Variables di Vercel

Buka project Anda di dashboard Vercel → **Settings** → **Environment Variables**, lalu tambahkan variabel berikut untuk **Production** dan **Preview**:

| Nama Variabel | Nilai | Keterangan |
|---|---|---|
| `TURSO_DATABASE_URL` | `libsql://...turso.io` | URL database dari Turso |
| `TURSO_AUTH_TOKEN` | `eyJ...` | Token Read & Write dari Turso |
| `ADMIN_USER` | `admin` | Username admin pertama (otomatis dibuat saat cold start jika tabel `admins` kosong) |
| `ADMIN_PASSWORD` | `PasswordKuatMin10Karakter!` | Minimal 10 karakter, **tidak boleh** `admin123` |
| `NODE_ENV` | `production` | Mode produksi |
| `COOKIE_SECURE` | `true` | Wajib `true` di HTTPS Vercel agar cookie sesi aman |
| `CRON_SECRET` | *(string acak panjang)* | Rahasia untuk melindungi endpoint `/api/cron/backup` |

> Jangan pernah menaruh token/password di source code atau meng-commit file `.env` ke Git.

---

## 3. Migrasi Data Lama (Jika Sudah Ada Data di `data/ricebox.db`)

Jika sebelumnya Anda sudah memiliki pesanan di file lokal `data/ricebox.db`, salin datanya ke Turso sebelum atau sesudah deploy:

1. Buka file `.env` di folder `Ricebox` (hanya di komputer lokal) dan isi sementara:
   ```env
   TURSO_DATABASE_URL=libsql://...turso.io
   TURSO_AUTH_TOKEN=eyJ...
   ```
2. Jalankan perintah migrasi di terminal PowerShell/CMD dari folder `Ricebox`:
   ```powershell
   npm run migrate:turso
   ```
   Skrip ini aman dijalankan berulang kali (`ON CONFLICT DO NOTHING`) sehingga tidak membuat data duplikat.
3. Jika ada pesanan lama di `localStorage` browser, Anda juga tetap bisa memakai tombol **"Unggah data lokal ke server"** di Dashboard Admin.

---

## 4. Deploy / Redeploy ke Vercel

1. Push perubahan terbaru ke repository Git yang terhubung ke Vercel (atau jalankan `vercel --prod` jika memakai Vercel CLI).
2. Jika baru menambahkan Environment Variables, lakukan **Redeploy** dari tab **Deployments** di Vercel agar variabel baru aktif.

Konfigurasi di `vercel.json` sudah mengatur:
- Build Vite multi-page (`index.html` dan `admin.html`) ke folder `dist/`.
- Rewrite `/api/(.*)` ke serverless function `api/index.js`.
- Rewrite `/admin` ke `/admin.html`.

---

## 5. Verifikasi Setelah Deploy

1. **Cek kesehatan API**: buka `https://<domain-anda>/api/health` di browser.
   Harus muncul JSON:
   ```json
   { "ok": true, "time": "..." }
   ```
2. **Cek 404 JSON**: buka `https://<domain-anda>/api/tidak-ada` — harus mengembalikan JSON `{"error":"Endpoint API tidak ditemukan."}` dengan status `404`.
3. **Login Admin Pertama**:
   - Buka `https://<domain-anda>/admin` (atau `/admin.html`).
   - Login dengan `ADMIN_USER` dan `ADMIN_PASSWORD` yang disetel di Vercel.
   - Refresh halaman: Anda harus tetap dalam keadaan login (sesi tersimpan di tabel `admin_sessions` Turso).
4. **Cek Real-time**: buat pesanan dari halaman toko di HP/tab lain — pesanan akan muncul di Dashboard Admin dalam ≤ 5 detik tanpa refresh.

---

## 6. Cadangan (Backup) & Ekspor Data

Karena Vercel Functions tidak memiliki disk permanen, cadangan file SQLite otomatis tiap 6 jam telah digantikan dengan dua mekanisme:

1. **Point-in-Time Recovery (PITR) & Backup Turso**: Turso secara otomatis menyediakan snapshot/riwayat database yang bisa dipulihkan dari dashboard Turso.
2. **Ekspor Manual & Cron Audit**:
   - Di Dashboard Admin, gunakan tombol **⬇️ Ekspor JSON** atau **⬇️ Ekspor CSV** kapan saja untuk mengunduh seluruh riwayat pesanan + chat.
   - `vercel.json` menjadwalkan `GET /api/cron/backup` setiap hari pukul 19:00 UTC (02:00 WIB) yang dilindungi `CRON_SECRET` untuk mencatat pemeriksaan ringkasan ke tabel `audit_log`.
