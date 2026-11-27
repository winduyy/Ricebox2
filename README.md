# Nyam Box — Website Pre-Order Ricebox

Aplikasi web e-commerce pre-order ricebox untuk kebutuhan kantor, kampus, dan acara, dibangun dengan React 19 + Vite 8.

## Fitur Utama
- **Katalog & Paket Menu**: Pilihan ricebox ala carte, paket lengkap dengan minuman yang bisa dipilih per slot, kustomisasi level es & gula untuk minuman, serta pelengkap.
- **Keranjang & Checkout**: Perhitungan otomatis diskon grosir 10% (mulai 5 box) dan gratis ongkir (di atas Rp300.000), serta konfirmasi pesanan via WhatsApp.
- **Pesanan Saya (`#/pesanan`)**: Pelacakan status pesanan (`Pesanan Dibuat` → `Diantar` → `Selesai`) dan chat real-time antar tab dengan admin.
- **Testimoni Dinamis**: Pengunjung dapat mengirim ulasan beserta rating bintang.
- **Panel Admin (`/admin.html`)**: Pengelolaan status pesanan, chat pelanggan, dan ringkasan menu terlaris.
- **Nyambot**: Asisten virtual berbasis aturan untuk rekomendasi menu dan cek kode pesanan.

## Menjalankan Proyek
```bash
npm install
npm run dev
```

Perintah lainnya:
- `npm run lint` — memeriksa kode dengan ESLint
- `npm run build` — build produksi ke folder `dist/`
- `npm run preview` — pratinjau hasil build

## Status Penyimpanan Data
Status: data masih localStorage, backend menyusul.
Saat ini data pesanan, keranjang, dan testimoni disimpan di `localStorage` browser dan disinkronkan antar tab melalui event `storage`.
