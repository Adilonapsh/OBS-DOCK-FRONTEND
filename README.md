This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Buka [http://localhost:3001](http://localhost:3001) di browser. Dev server juga listen
di `0.0.0.0`, jadi bisa dibuka dari perangkat lain di jaringan yang sama lewat
`http://<IP-LAN>:3001`.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Build

```bash
npm run build         # build normal ke .next (hentikan `npm run dev` dulu)
npm run build:check   # build verifikasi ke .next-check, aman saat dev masih jalan
```

`next build` biasa menulis ke `.next`, folder yang sama dengan cache `next dev`.
Kalau build dijalankan saat dev aktif, dev bisa 404/500 sampai di-restart. Untuk
verifikasi sambil dev tetap jalan, pakai `npm run build:check` (distDir
`.next-check` lewat `NEXT_DIST_DIR`).

## KelunoCam Android update

Manifest auto update untuk aplikasi Android KelunoCam dilayani oleh route handler
`app/kelunocam-update.json/route.ts` di `https://keluno.chrono.web.id/kelunocam-update.json`.
Halaman admin: `/admin/kelunocam` (menu **KelunoCam Update** di sidebar admin).

Setup sekali:

1. Jalankan migration `supabase/migrations/031_kelunocam_update.sql` di Supabase SQL Editor.
   Migration ini membuat tabel `public.kelunocam_update`, bucket Storage publik `kelunocam`
   (maks 200 MB), dan policy RLS (baca publik, tulis hanya admin aktif).
2. Buka `/admin/kelunocam` sebagai admin, isi `versionCode`, `versionName`, catatan rilis, dan
   upload APK release (harus di-sign dengan upload key yang sama dengan app terpasang).
3. Tekan **Publikasikan Update**. Browser upload APK langsung ke Supabase Storage; server
   action memverifikasi file ZIP/APK, menghitung SHA-256, lalu menyimpan metadata. APK lama
   dihapus otomatis setelah sukses.

Endpoint mengembalikan `404` jika belum ada update, `503` jika migration belum dijalankan,
`{"enabled": false, ...}` jika update dinonaktifkan, atau JSON manifest
(`versionCode`, `versionName`, `apkUrl`, `releaseNotes`, `sha256`, `apkSizeBytes`, `releaseUrl`)
dengan `Cache-Control: no-store`.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
