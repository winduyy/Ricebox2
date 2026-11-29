# Nyam Box — Website Pre-Order Ricebox

Aplikasi e-commerce pre-order ricebox (React 19 + Vite 8 + Node.js/Express + SQLite) dengan data pesanan permanen lintas perangkat dan pembaruan real-time melalui Server-Sent Events (SSE).

## Fitur Utama
- **Katalog & Paket Menu**: Pilihan ricebox ala carte, paket dengan minuman yang bisa dipilih per slot, kustomisasi level es & gula untuk minuman, serta pelengkap.
- **Keranjang & Checkout**: Perhitungan diskon grosir 10% (mulai 5 box) dan gratis ongkir (di atas Rp300.000) yang divalidasi ulang di server, serta konfirmasi WhatsApp.
- **Pesanan Saya (`#/pesanan`)**: Pelacakan status (`Pesanan Dibuat` → `Diantar` → `Selesai`), chat real-time, dan fitur **Cari Pesanan Saya** (kode + nomor WA) untuk membuka pesanan dari perangkat lain.
- **Panel Admin (`/admin`)**: Autentikasi cookie HTTP-only, kelola status pesanan, arsipkan/pulihkan pesanan (tanpa hapus permanen), chat pelanggan, ekspor JSON/CSV, dan migrasi data `localStorage` lama.
- **Testimoni & Nyambot**: Halaman testimoni dinamis dan asisten virtual berbasis aturan.

---

## Menjalankan Secara Lokal

1. **Install dependensi:**
   ```bash
   npm install
   ```
2. **Buat file `.env` dari `.env.example`:**
   ```bash
   cp .env.example .env
   ```
   Isi `ADMIN_USER` dan `ADMIN_PASSWORD` (minimal 10 karakter, tidak boleh `admin123`).
3. **Jalankan mode development (Vite + Server API bersamaan):**
   ```bash
   npm run dev
   ```
   - Toko: `http://localhost:5173`
   - Panel Admin: `http://localhost:5173/admin`
   - API Server berjalan di `http://localhost:3001` (diproksi otomatis oleh Vite via `/api`).
4. **Build & jalankan mode produksi:**
   ```bash
   npm run build
   npm start
   ```

## Perintah Pengelolaan Admin & Tes
- Tambah admin baru:
  ```bash
  npm run admin:add -- <username> <password_min_10_karakter>
  ```
- Ubah password admin:
  ```bash
  npm run admin:passwd -- <username> <password_baru>
  ```
- Jalankan tes API & lint:
  ```bash
  npm test
  npm run lint
  ```

---

## Cadangan (Backup) & Pemulihan Database
- **Otomatis**: Setiap 6 jam, server mencadangkan `data/ricebox.db` ke `data/backups/ricebox-YYYYMMDD-HHmm.db` dan menyimpan 14 file terbaru.
- **Manual via UI Admin**: Gunakan tombol **⬇️ Ekspor JSON** atau **⬇️ Ekspor CSV** di dashboard admin.
- **Restore**: Hentikan server, salin file backup `.db` ke lokasi `DB_PATH` (mis. `data/ricebox.db`), lalu jalankan ulang server.

---

## Catatan Penting Deploy & HTTPS
> **⚠️ WAJIB DISK PERSISTEN:** Hosting gratis yang filesystem-nya sementara (*ephemeral*) akan **menghapus seluruh database SQLite** setiap kali aplikasi di-redeploy atau restart. Gunakan VPS (Ubuntu/Debian) atau layanan yang menyediakan **persistent disk / volume** (contoh: Render dengan disk terpasang di `/app/data` lewat `render.yaml`, Railway Volume, atau Fly.io Volume).

- **Docker**: Tersedia `Dockerfile` multi-stage (`node:22-alpine`) dengan volume `/app/data`.
- **HTTPS (Wajib untuk produksi)**: Cookie sesi admin menggunakan flag `Secure` saat `COOKIE_SECURE=true`, dan fitur pelacakan GPS pada pembaruan berikutnya membutuhkan HTTPS. Gunakan **Caddy** (HTTPS otomatis dengan Let's Encrypt) atau **Nginx + Certbot** sebagai reverse proxy, dan set `TRUST_PROXY=1` serta `COOKIE_SECURE=true` di `.env`.
