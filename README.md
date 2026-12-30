# Growth Desk (Cloudflare Workers + D1)

Versi tanpa server sendiri. Semua langkah bisa dari browser HP.
(Perintah `wrangler` tidak bisa jalan di Termux/Android, jadi pakai dashboard.)

## 1. Buat database
1. Buka dash.cloudflare.com, menu **Storage & Databases > D1**, lalu **Create database**.
2. Nama: `growth-desk`.
3. Buka tab **Console**, tempel seluruh isi `setup.sql`, lalu **Execute**. Cukup sekali.
4. Salin **Database ID**.

## 2. Upload ke GitHub
1. Buat repository **Private**.
2. Upload semua isi folder ini. Struktur folder `src`, `public`, `scripts`, `test` harus tetap.
3. Edit `wrangler.toml` di GitHub:
   - `database_id` = ID dari langkah 1
   - `WA_NUMBER` = nomor WhatsApp kamu (contoh 6281234567890)

## 3. Deploy
1. Cloudflare > **Workers & Pages** > buka project yang sudah terhubung ke GitHub
   (atau **Create > Import a repository**).
2. Nama Worker: `growth-desk` (harus sama dengan `name` di `wrangler.toml`).
3. Build command: kosong. Deploy command: `npx wrangler deploy`.
4. Setiap ada perubahan di GitHub, Cloudflare deploy ulang otomatis.

## Catatan
- Data lama di `data.sqlite` (Termux) tidak ikut pindah.
- Paket gratis membatasi CPU 10 ms per request. Kalau muncul **Error 1102**, itu batasnya.
- Jangan pernah upload `.env` atau `data.sqlite`.

## Untuk developer
`npm test` menjalankan tes (Node 22+). `node scripts/make-seed.mjs` membuat ulang `setup.sql`
dengan password acak baru.
