<div align="center">

# 🏙️ CivicPulse — Sustainable Cities (SDG 11)

**Aplikasi mobile pelaporan hambatan & bahaya perkotaan real-time dengan peta vektor gratis, offline-first sync, statistik warga, dan Panel Admin lengkap.**

[![Expo SDK 58](https://img.shields.io/badge/Expo-SDK_58-000020?style=flat-square&logo=expo&logoColor=white)](https://expo.dev)
[![React Native 0.88](https://img.shields.io/badge/React_Native-0.88-61DAFB?style=flat-square&logo=react&logoColor=black)](https://reactnative.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Supabase](https://img.shields.io/badge/Supabase-Auth_%2B_Storage_%2B_RPC-3FCF8E?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com)
[![OpenFreeMap](https://img.shields.io/badge/Map-OpenFreeMap_%2B_MapLibre-0F766E?style=flat-square)](https://openfreemap.org)
[![Tests](https://img.shields.io/badge/Tests-21%2F21_Passing-22C55E?style=flat-square)](#pengujian--kualitas-kode)
[![License](https://img.shields.io/badge/License-MIT-slate?style=flat-square)](LICENSE)

[Fitur Utama](#-fitur-utama) · [Arsitektur](#-arsitektur-sistem) · [Setup Lokal](#-panduan-setup-lokal) · [Build APK](#-build-apk-android-eas-build) · [Pengujian](#-pengujian--kualitas-kode)

</div>

---

**CivicPulse** mendukung tujuan **SDG 11 (Sustainable Cities and Communities)** dengan membantu warga melaporkan kondisi kota (banjir, kebakaran, jalan rusak, pohon tumbang, dll.) langsung dari peta, memvalidasi laporan bersama, dan memberi admin kendali penuh untuk moderasi serta pemantauan.

| Modul | Kemampuan Utama |
| :--- | :--- |
| **Peta Vektor Gratis** | OpenFreeMap `liberty` + MapLibre GL JS (tanpa Google API key), fallback otomatis Carto Voyager, 12 ikon kategori SVG, zona bahaya GeoJSON. |
| **Pelaporan & Offline-First** | Gate login & identitas, slider Anonim/Tampilkan Nama, pilih koordinat GPS/peta, upload foto bukti ke Supabase Storage, antrean sync RxJS. |
| **Profil & Statistik** | Supabase Auth + `expo-secure-store`, dropdown avatar, eye-toggle email, statistik ala GitHub Stats, **Streak Harian** 🔥, dan **Rank Ring** `C`–`S`. |
| **Panel Admin (Full CRUD)** | Otorisasi server-side (`SECURITY DEFINER` RPC), lihat penulis asli laporan anonim, kelola laporan & pengguna, ban/promote/hapus user, serta audit log. |

---

## ✨ Fitur Utama

### 🗺️ Peta Vektor Gratis (OpenFreeMap + MapLibre GL)
- Menggunakan style vektor **`liberty`** di dalam `react-native-webview` — mulus, modern, dan **100% gratis** tanpa kartu kredit atau API key Google Maps.
- **Fallback berlapis:** CDN MapLibre otomatis berpindah (`unpkg` → `cdn.jsdelivr.net`), style otomatis beralih ke **Carto Voyager** bila gagal atau timeout, dan layar retry muncul saat offline.
- **12 ikon kategori bencana/hambatan SVG** berwarna sesuai tingkat keparahan (`Rendah`, `Sedang`, `Tinggi`, `Kritis`), titik penanda foto bukti, zona bahaya GeoJSON, tombol recenter lokasi (`◎`), dan deteksi laporan terdekat (rumus Haversine).

### 📸 Pelaporan Warga & Offline-First
- Tombol **`+ Lapor`** terproteksi login serta kelengkapan identitas (nama lengkap & nomor telepon).
- Form laporan ringkas dengan pilihan kategori standar, tingkat hambatan, slider **Anonim / Tampilkan Nama**, pilih titik langsung dari peta atau GPS, dan foto bukti (kamera/galeri).
- Foto diunggah ke bucket publik **Supabase Storage** (`report-photos`) dan dapat diperbesar fullscreen via lightbox.
- Draft laporan disimpan lokal dan otomatis disinkronkan saat koneksi kembali menggunakan antrean **RxJS**.

### 👤 Profil, Privasi & Statistik
- Registrasi dan login **email + password** melalui **Supabase Auth**, dengan penyimpanan sesi aman di `expo-secure-store`.
- Menu dropdown pada avatar header (**Panel Admin** khusus admin, **My Profil**, dan **Keluar**).
- Sensor email otomatis (`zi•••@gmail.com`) dengan tombol toggle ikon mata (`👁`).
- Izin lokasi dan notifikasi push/proximity alert (**`expo-notifications` + FCM**) diminta otomatis tanpa mengganggu tampilan profil.
- Kartu **Statistik Profil** bergaya GitHub Stats: **Total Laporan**, **Total Like**, **Streak Harian** 🔥, dan **Rank Ring** (`C` / `B` / `A` / `A+` / `S`).

### 🛡️ Panel Admin (Full CRUD & Audit)
- **Keamanan server-side:** seluruh aksi admin melewati tabel `public.admin_users` dan 11 RPC **`SECURITY DEFINER`** yang memvalidasi `assert_current_user_admin()`.
- **4 Tab Terintegrasi:**
  1. **Ringkasan** — 4 KPI utama, grafik distribusi keparahan, CTA `+ Buat Laporan Baru`, dan aktivitas admin terbaru.
  2. **Laporan** — cari & filter keparahan, lihat **penulis asli** (termasuk pada laporan anonim), pratinjau foto, serta **Buat / Edit / Hapus** laporan.
  3. **Pengguna** — cari user, lihat detail lengkap & riwayat (**Laporan**, **Reaksi**, **Audit**), edit nama/telepon, **Jadikan/Cabut Admin**, **Ban/Unban**, dan **Hapus User**.
  4. **Audit** — riwayat kronologis seluruh aksi admin.

---

## 🏗️ Arsitektur Sistem

```mermaid
flowchart LR
  subgraph Mobile["Expo / React Native App"]
    Shell["AppShell & Navigation"]
    Map["OpenFreeMapView (WebView)"]
    State["Zustand Store + RxJS Sync"]
    AdminUI["Panel Admin (4 Tab)"]
    Shell --> Map
    Shell --> AdminUI
    Map --> State
    AdminUI --> State
  end

  subgraph Backend["Supabase Backend"]
    Auth["Supabase Auth"]
    DB["PostgREST + Admin RPC"]
    Storage["Storage (report-photos)"]
    Edge["Edge Function (notify-new-report)"]
  end

  subgraph External["Layanan Eksternal"]
    Tiles["OpenFreeMap / Carto Voyager"]
    Push["Expo Push / FCM"]
  end

  Map --> Tiles
  State --> Auth
  State --> DB
  State --> Storage
  DB --> Edge
  Edge --> Push
```

---

## 🧰 Tech Stack

| Layer | Teknologi |
| :--- | :--- |
| **Mobile Framework** | Expo SDK 58 · React Native 0.88 · TypeScript |
| **Peta** | `react-native-webview` · MapLibre GL JS 5.3 · OpenFreeMap (`liberty`) + Carto Voyager |
| **State & Reaktif** | Zustand · RxJS |
| **UI & Animasi** | React Native Reanimated 4 · Safe Area Context · Expo Haptics |
| **Backend & DB** | Supabase (Auth · PostgreSQL · Storage · Edge Functions) |
| **Notifikasi** | `expo-notifications` · Firebase Cloud Messaging (`google-services.json`) |
| **Build & Release** | EAS Build (Android Preview APK) |

---

## 📁 Struktur Proyek

```text
.
├── App.tsx                       # Shell utama, dropdown avatar, overlay Peta/Profil/Admin, auto-notif
├── app.config.js                 # Konfigurasi dinamis Expo (resolusi GOOGLE_SERVICES_JSON)
├── app.json                      # Metadata aplikasi, izin berbahasa Indonesia, & plugin Expo
├── eas.json                      # Profil EAS Build (development, preview APK, production)
├── src/
│   ├── screens/
│   │   ├── MapDashboardScreen.tsx
│   │   ├── ProfileScreen.tsx
│   │   └── AdminDashboardScreen.tsx
│   ├── components/
│   │   ├── admin/                # AdminReportFormModal, AdminUserDetailModal
│   │   ├── map/                  # OpenFreeMapView, CreateReportModal, ReportDetailsModal, ReportPhotoModal, NearestReportHUD
│   │   └── ui/                   # AnimatedPressable, CategoryDropdown, SkeletonBox
│   ├── services/                 # adminApi, supabaseAuth, supabaseReports, reportReactions, pushNotifications, offlineSyncEngine
│   ├── store/                    # Zustand store (useCivicStore)
│   ├── hooks/                    # useLocationTracking, useResponsiveLayout, useReactiveReportsPipeline
│   └── utils/                    # categoryGrouping, profileStats, adminHelpers, spatial (+ unit test)
└── supabase/
    ├── functions/                # Edge function notify-new-report
    └── migrations/               # 5 migrasi SQL (skema, reaksi, push tokens, storage, admin panel)
```

---

## 🚀 Panduan Setup Lokal

### Prasyarat
- **Node.js LTS** & **npm**
- Proyek **Supabase** (Auth, PostgreSQL, Storage, Edge Functions)
- Proyek **Firebase** (opsional untuk push notification Android via `google-services.json`)

### Langkah-langkah

1. **Install dependensi:**
   ```powershell
   npm install
   ```

2. **Konfigurasi environment variable:**
   Salin `.env.example` menjadi `.env`, lalu isi nilainya:
   ```env
   EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   EXPO_PUBLIC_EAS_PROJECT_ID=replace-with-your-eas-project-id
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=replace-with-your-sb_publishable-key
   ```

3. **Tambahkan `google-services.json`:**
   Letakkan di root proyek untuk FCM Android (file ini otomatis di-ignore oleh `.gitignore`).
   > **Catatan keamanan:** jangan pernah meng-commit `.env`, `google-services.json`, atau `*-firebase-adminsdk-*.json`.

4. **Jalankan migrasi Supabase (berurutan):**
   Lewat **Supabase Dashboard → SQL Editor** atau `npx supabase db push`:
   1. `supabase/migrations/20261228000000_create_reports.sql`
   2. `supabase/migrations/20261228010000_report_reactions.sql`
   3. `supabase/migrations/20261228020000_likes_dislikes_push_tokens.sql`
   4. `supabase/migrations/20261228030000_fix_grants_photos_stats.sql`
   5. `supabase/migrations/20261229000000_admin_panel.sql` *(otomatis menjadikan `zia@gmail.com` sebagai admin pertama)*

5. **Jalankan dev server Expo:**
   ```powershell
   npx expo start
   ```

---

## 📦 Build APK Android (EAS Build)

1. Buka **Expo Dashboard → Environment variables** dan tambahkan variabel berikut untuk environment **`preview`**:
   - `EXPO_PUBLIC_SUPABASE_URL` (`Plain text`)
   - `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`Plain text`)
   - `EXPO_PUBLIC_EAS_PROJECT_ID` (`Plain text`)
   - `GOOGLE_SERVICES_JSON` (`File` — upload `google-services.json`)

2. Jalankan build APK internal:
   ```powershell
   npx eas-cli@latest build -p android --profile preview
   ```

---

## 🧪 Pengujian & Kualitas Kode

```powershell
npx tsc --noEmit     # Pemeriksaan tipe TypeScript
npx expo lint        # ESLint
npm test             # 21 unit test (node:test)
npx expo-doctor      # Audit konfigurasi & kompatibilitas Expo SDK 58
```

---

## 📄 Lisensi

Proyek ini dirilis di bawah lisensi yang tercantum pada file [LICENSE](LICENSE).
