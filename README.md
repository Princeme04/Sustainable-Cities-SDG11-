# CivicPulse — Sustainable Cities (SDG 11)

Aplikasi mobile pelaporan hambatan dan bahaya perkotaan untuk mendukung **SDG 11 (Sustainable Cities and Communities)**, dibangun dengan **Expo / React Native** dan **Supabase**. Pengguna dapat memantau kondisi kota melalui peta vektor gratis, mengirim laporan disertai foto bukti, memberi reaksi pada laporan, dan memantau statistik kontribusi harian.

## Fitur Utama

- **Peta Vektor Gratis (OpenFreeMap + MapLibre GL JS):**
  - Menggunakan style vektor `liberty` di dalam `react-native-webview` dengan fallback otomatis ke **Carto Voyager** bila style gagal dimuat atau timeout.
  - Tanpa Google Maps API key atau kartu billing.
  - **12 ikon kategori bencana/hambatan SVG** berwarna sesuai tingkat keparahan (`Rendah`, `Sedang`, `Tinggi`, `Kritis`), titik penanda foto bukti, zona bahaya GeoJSON, tombol recenter lokasi (`◎`), dan deteksi laporan terdekat (rumus Haversine).
- **Pelaporan Warga & Offline-First:**
  - Tombol **`+ Lapor`** terproteksi login serta kelengkapan identitas (nama lengkap & nomor telepon).
  - Form laporan ringkas dengan pilihan kategori standar, tingkat keparahan, slider **Anonim / Tampilkan Nama**, pilih koordinat dari GPS atau langsung di peta, dan foto bukti (kamera/galeri).
  - Foto diunggah ke **Supabase Storage** (`report-photos`) dan draft laporan disimpan lokal dengan antrean sinkronisasi otomatis berbasis **RxJS**.
- **Detail Laporan & Reaksi Sosial:**
  - Kartu detail menampilkan judul (H1), kategori & badge keparahan (H2), waktu/koordinat, serta thumbnail foto yang dapat diketuk untuk pratinjau fullscreen.
  - Reaksi **`👍`** dan **`👎`** dengan upsert atomik dan fallback aman.
- **Akun, Privasi & Statistik Profil:**
  - Registrasi dan login email/password melalui **Supabase Auth** dengan penyimpanan sesi aman di `expo-secure-store`.
  - Menu dropdown pada avatar header (**My Profil** & **Keluar**), tombol **← Kembali** ke peta, dan sensor email dengan toggle ikon mata (`👁`).
  - Izin lokasi dan notifikasi push/proximity alert (**`expo-notifications` + FCM**) diminta otomatis.
  - Kartu **Statistik Profil** bergaya GitHub Stats (Total Laporan, Total Like, **Streak Harian** 🔥, dan **Rank Ring** `C`–`S`).

## Tech Stack

| Layer | Teknologi |
| --- | --- |
| Framework Mobile | Expo SDK 58, React Native 0.88, TypeScript |
| Peta | `react-native-webview`, MapLibre GL JS 5.3, OpenFreeMap (`liberty`) + Carto Voyager fallback |
| State & Reaktif | Zustand, RxJS |
| Animasi & UI | React Native Reanimated 4, Safe Area Context, Haptics |
| Backend | Supabase (Auth, PostgREST, Storage, Edge Functions) |
| Notifikasi | `expo-notifications`, Firebase Cloud Messaging (`google-services.json`) |
| Build | EAS Build |

## Struktur Proyek

```text
.
├── App.tsx                  # Shell aplikasi, header avatar dropdown, transisi Peta/Profil, auto-notif
├── app.config.js            # Konfigurasi dinamis Expo (resolusi GOOGLE_SERVICES_JSON untuk EAS)
├── app.json                 # Metadata aplikasi, izin, dan plugin Expo
├── eas.json                 # Profil build EAS (development, preview APK, production)
├── src/
│   ├── screens/             # MapDashboardScreen, ProfileScreen
│   ├── components/
│   │   ├── map/             # OpenFreeMapView, CreateReportModal, ReportDetailsModal, ReportPhotoModal, NearestReportHUD
│   │   └── ui/              # AnimatedPressable, CategoryDropdown, SkeletonBox
│   ├── services/            # supabaseAuth, supabaseReports, reportReactions, pushNotifications, offlineSyncEngine
│   ├── store/               # Zustand store (useCivicStore)
│   ├── hooks/               # useLocationTracking, useResponsiveLayout, useReactiveReportsPipeline
│   └── utils/               # categoryGrouping, profileStats, spatial (+ unit test)
└── supabase/
    ├── functions/           # Edge function notify-new-report
    └── migrations/          # Skema SQL, RLS, storage bucket, dan RPC statistik
```

## Menjalankan Secara Lokal

### Prasyarat

- Node.js LTS & npm
- Proyek **Supabase** (untuk Auth, database, Storage, dan Edge Function)
- Proyek **Firebase** (opsional untuk push notification Android via `google-services.json`)

### Langkah Setup

1. Install dependensi:
   ```powershell
   npm install
   ```

2. Salin `.env.example` menjadi `.env`, lalu isi nilainya:
   ```env
   EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   EXPO_PUBLIC_EAS_PROJECT_ID=replace-with-your-eas-project-id
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=replace-with-your-sb_publishable-key
   ```

3. Letakkan file `google-services.json` di root proyek (otomatis di-ignore oleh `.gitignore`). Jangan pernah meng-commit file `.env`, `google-services.json`, atau `*-firebase-adminsdk-*.json`.

4. Jalankan seluruh migrasi SQL di `supabase/migrations/` secara berurutan melalui **Supabase Dashboard → SQL Editor** atau CLI:
   ```powershell
   npx supabase db push
   ```
   Urutan file migrasi:
   1. `20261228000000_create_reports.sql`
   2. `20261228010000_report_reactions.sql`
   3. `20261228020000_likes_dislikes_push_tokens.sql`
   4. `20261228030000_fix_grants_photos_stats.sql`

5. Jalankan dev server Expo:
   ```powershell
   npx expo start
   ```

## Build APK Android (EAS Build)

1. Di **Expo Dashboard → Environment variables** (centang environment **`preview`**), tambahkan:
   - `EXPO_PUBLIC_SUPABASE_URL` (**Plain text**)
   - `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (**Plain text**)
   - `EXPO_PUBLIC_EAS_PROJECT_ID` (**Plain text**)
   - `GOOGLE_SERVICES_JSON` (**File**, upload `google-services.json`)

2. Jalankan build APK internal:
   ```powershell
   npx eas-cli@latest build -p android --profile preview
   ```

## Pengujian & Kualitas Kode

```powershell
npx tsc --noEmit     # Type checking TypeScript
npx expo lint        # ESLint
npm test             # 17 unit test (node:test)
npx expo-doctor      # Audit konfigurasi & kompatibilitas SDK Expo
```

## Lisensi

Proyek ini dirilis di bawah lisensi yang tercantum pada file [LICENSE](LICENSE).
