# Dokumentasi SDLC — Sustainable Cities SDG 11

**Nama aplikasi:** Sustainable Cities SDG 11 (CivicPulse)  
**Platform:** Expo / React Native, Android, iOS, dan Web  
**Versi dokumentasi:** 1.0  
**Tanggal:** 24 November 2026

## 1. Ringkasan proyek

Aplikasi ini merupakan prototipe pelaporan kondisi perkotaan yang mendukung tujuan SDG 11 (Sustainable Cities and Communities). Pengguna dapat melihat laporan dan zona risiko pada peta, mencari serta memfilter laporan, meminta akses lokasi saat fitur peta digunakan, menyimpan foto laporan di sandbox aplikasi, dan menyimpan identitas sensitif melalui SecureStore.

Repositori saat ini menggunakan data laporan contoh di sekitar Malang. Feed WebSocket disediakan sebagai integrasi opsional; tidak ada URL server bawaan. Karena itu aplikasi tetap berjalan menggunakan data lokal saat backend tidak dikonfigurasi atau tidak tersedia.

## 2. Tujuan dan ruang lingkup

### Tujuan

- Menampilkan laporan bencana/masalah kota dan zona risiko melalui peta.
- Menyediakan pencarian reaktif dan filter kategori laporan.
- Menyimpan kredensial dan NIK di penyimpanan aman perangkat.
- Menyimpan metadata dan media laporan di direktori dokumen privat aplikasi.
- Menjaga fungsi utama tetap tersedia saat koneksi real-time tidak ada.

### Di luar ruang lingkup implementasi saat ini

- Backend/API produksi, autentikasi server, serta validasi resmi laporan.
- Konfigurasi server WebSocket dan kontrak deployment-nya.
- Pengunggahan/sinkronisasi antrean offline ke server secara otomatis.
- Background task terjadwal atau pemrosesan saat aplikasi ditutup.
- Build dan distribusi EAS/APK produksi.

## 3. Analisis kebutuhan

### Kebutuhan fungsional

1. Menampilkan peta, marker laporan, zona risiko, dan ringkasan laporan terdekat.
2. Menghitung jarak dengan rumus Haversine dan menentukan keanggotaan zona risiko.
3. Meminta izin lokasi hanya ketika pengguna menekan **Aktifkan lokasi**.
4. Meminta izin kamera saat pengguna memulai aksi pengambilan foto.
5. Menyimpan rahasia melalui SecureStore, bukan melalui state UI permanen.
6. Menyalin foto dan metadata draft laporan ke `documentDirectory` aplikasi.
7. Mencari laporan berdasarkan teks dan memfilter menurut kategori.
8. Menerima laporan baru dari WebSocket opsional dan mempertahankan daftar lokal saat offline.

### Kebutuhan nonfungsional

- Antarmuka mobile-first, mendukung safe area, scroll, dan penggunaan lintas platform.
- Meminimalkan render peta dan marker yang tidak perlu.
- Tidak mencetak token/NIK/kredensial ke log.
- Menggunakan tipe domain terpusat untuk koordinat, laporan, identitas, dan status sinkronisasi.

## 4. Desain arsitektur

```mermaid
flowchart TD
  UI[App dan layar React Native] --> Store[Zustand Civic Store]
  UI --> Search[RxJS reportSearch]
  Search --> UI
  Realtime[WebSocket opsional] --> Store
  Store --> UI
  UI --> Location[expo-location JIT]
  UI --> Camera[expo-camera permission + expo-image-picker]
  Camera --> Files[expo-file-system sandbox]
  Store --> Vault[SecureStore service]
  Files --> UI
```

### Lapisan dan file utama

| Lapisan | File | Tanggung jawab |
|---|---|---|
| Entry/UI | `App.tsx` | Tab Peta dan Offline & Privasi; provider safe-area. |
| Peta | `src/screens/MapDashboardScreen.tsx` | Peta, kontrol cari/filter, status koneksi, marker dan zona risiko. |
| Privasi | `src/screens/PrivacyToolsScreen.tsx` | Form simpan rahasia, alur foto, dan status operasi. |
| Domain | `src/types/civic.ts` | Tipe koordinat, laporan, status sinkronisasi, zona, identitas. |
| State | `src/store/useCivicStore.ts` | Zustand UDF: data, status izin/koneksi/offline, antrean lokal dan aksi. |
| Spasial | `src/utils/spatial.ts` | Haversine dan pemeriksaan titik dalam zona. |
| Keamanan | `src/services/security/secureVaultService.ts` | Menyimpan, membaca, dan menghapus profil/token/NIK via SecureStore. |
| Keamanan UI | `src/services/secureVault.ts` | Helper key-value SecureStore yang juga tersedia untuk token/NIK/kredensial. |
| Berkas | `src/services/offlineFiles.ts` | File metadata dan media di `Paths.document/civic-reports`. |
| Izin | `src/services/justInTimePermissions.ts`, `src/hooks/useLocationTracking.ts` | Permintaan izin kamera/lokasi yang dipicu penggunaan fitur. |
| RxJS | `src/services/reportSearch.ts` | Debounce, distinct, switchMap, dan penerbitan hasil filter. |
| Real-time | `src/services/realtimeReports.ts` | Koneksi WebSocket, parsing event, retry bertahap, status offline. |

## 5. Desain data dan alur utama

### Entitas laporan

`CivicReport` mencakup ID, judul, kategori, severity, koordinat, timestamp, URI foto, status sinkronisasi, metadata watermark, dan optional URI lokal. Data contoh dan zona risiko awal didefinisikan pada store.

### Alur pencarian/filter

1. Perubahan teks/kategori dikirim dari layar peta ke `reportSearch`.
2. `debounceTime(250)` menunggu input berhenti sejenak.
3. `distinctUntilChanged` mengabaikan query identik.
4. `switchMap` mengikat query terkini ke stream data laporan; hasil lama tidak dipakai setelah query baru.
5. Hasil diterapkan ke marker peta.

### Alur real-time dan offline

- Endpoint diambil dari `EXPO_PUBLIC_CIVIC_WS_URL`.
- Pesan yang didukung: `{ "type": "report", "report": CivicReport }`.
- Pesan tervalidasi dasar diteruskan ke Zustand dan laporan dengan ID sama diganti, bukan digandakan.
- Koneksi terputus menampilkan status offline dan dicoba ulang dengan jeda bertambah hingga 30 detik.
- Tanpa URL, konektor langsung berstatus offline dan data contoh/lokal tetap tampil.

### Alur SecureStore

- `secureVaultService` memisahkan metadata profil, auth token, dan NIK mentah menjadi key berbeda.
- Aksesibilitas menggunakan `WHEN_UNLOCKED_THIS_DEVICE_ONLY`.
- Store menyediakan hydrate identitas, register sesi, logout/purge vault.
- SecureStore bukan database untuk data besar dan perilaku uninstall berbeda antar platform; jangan menjadikannya satu-satunya sumber data kritis.

### Alur dokumen/media

- Foto diambil melalui ImagePicker setelah permintaan izin kamera.
- File disalin ke direktori privat aplikasi `documentDirectory/civic-reports`.
- Metadata draft ditulis ke `reports.json` dalam direktori tersebut.
- Ini bukan izin akses luas ke storage perangkat; pemilihan file eksternal bila ditambahkan harus memakai system picker/akses terpilih.

## 6. Implementasi berdasarkan fase SDLC

### Fase 1 — Perencanaan

Masalah yang dituju adalah penyampaian informasi laporan kota yang mudah dilihat, memiliki konteks lokasi, dan tetap dapat digunakan dengan data lokal. Lingkup milestone repository mencakup peta spasial, keamanan data sensitif, storage lokal, dan pipeline pencarian/real-time.

### Fase 2 — Analisis kebutuhan

Kebutuhan dirumuskan menjadi fitur peta, penyimpanan identitas aman, akses kamera/lokasi Just-In-Time, filter reaktif, dan fallback offline. Risiko utama ialah belum adanya backend produksi, izin yang ditolak, data lokal yang tidak tersinkron, serta validitas payload dari WebSocket.

### Fase 3 — Perancangan

Dipilih React Native + Expo SDK 58, Zustand untuk state terpusat, RxJS untuk alur pencarian, Expo SecureStore untuk rahasia, Expo FileSystem untuk dokumen privat, Expo Location/Camera untuk perangkat, dan `react-native-maps` untuk peta. Tipe domain dipusatkan di `src/types` dan komponen UI dipisahkan dari services.

### Fase 4 — Implementasi

- Peta Malang, marker, zona bahaya, lokasi pengguna, dan HUD jarak terdekat.
- Store Zustand dengan data contoh, identitas, offline queue, dan status koneksi.
- Vault terenkripsi dan helper SecureStore.
- Media/draft laporan dalam sandbox dokumen.
- Pencarian RxJS dan WebSocket opsional.
- Konfigurasi plugin izin di `app.json`.

### Fase 5 — Verifikasi

Pemeriksaan yang telah dijalankan selama pengembangan:

```bash
npx tsc --noEmit
npx expo lint
npx expo-doctor
```

Pada pemeriksaan dokumentasi saat ini, `npx tsc --noEmit` berhasil dan `npx expo-doctor` lulus 20/20 pemeriksaan. `npx expo lint` masih gagal pada dua error yang sudah ada di hook identitas (`useSecureIdentity.ts`) dan pembaruan ref saat render di `MapDashboardScreen.tsx`; ada juga empat warning unused variable pada service vault. Lint perlu dibereskan sebelum menyatakan seluruh quality gate lulus. Pemeriksaan statis tidak menggantikan uji perangkat nyata untuk kamera, lokasi, SecureStore, peta, atau WebSocket.

### Fase 6 — Deployment dan pemeliharaan

Proyek belum memiliki pipeline CI/CD atau profil EAS build yang dikonfigurasi. Sebelum rilis, siapkan endpoint WebSocket dan rahasia environment, verifikasi konfigurasi app/native permission di development build, lakukan pengujian perangkat Android/iOS, dan rancang strategi sinkronisasi antrean serta penanganan versi skema.

## 7. Instalasi dan menjalankan aplikasi

Persyaratan: Node.js/npm dan toolchain Expo yang kompatibel.

```bash
npm install
npx expo start
```

Perintah platform yang tersedia:

```bash
npm run android
npm run ios
npm run web
npm run lint
npx tsc --noEmit
npx expo-doctor
```

Untuk mengaktifkan WebSocket, sediakan `EXPO_PUBLIC_CIVIC_WS_URL` pada environment saat bundle dibuat. Endpoint harus mengirim event dengan format yang dijelaskan pada bagian alur real-time. Jangan memasukkan secret server ke variabel `EXPO_PUBLIC_*`, karena nilainya dapat disertakan dalam bundle aplikasi.

## 8. Batasan dan pekerjaan lanjutan

1. Data utama masih berupa mock; belum ada API laporan atau database server.
2. WebSocket adalah konektor opsional, belum disertai server, autentikasi socket, atau validasi skema lengkap.
3. Antrean `pendingSyncQueue` baru direpresentasikan di state; retry/upload otomatis belum diimplementasikan.
4. Background task belum dikonfigurasi. Proses hanya berjalan saat aplikasi aktif.
5. Draft yang dibuat layar privasi menyimpan metadata lokal terpisah; integrasi penuh dengan model `CivicReport` perlu diselesaikan.
6. Uji unit/integrasi dan uji perangkat fisik belum tercakup dalam verifikasi yang tercatat.
7. Konfigurasi EAS/CI-CD, signing, dan distribusi APK belum tersedia.
8. Sebelum produksi, lakukan audit keamanan untuk masa berlaku token, otorisasi akses NIK, validasi data, log, backup, dan penghapusan akun.

## 9. Glosarium

- **SDLC:** Software Development Life Cycle, tahapan perencanaan sampai pemeliharaan perangkat lunak.
- **UDF:** Unidirectional Data Flow; aksi memperbarui store, UI membaca state.
- **JIT permission:** izin diminta saat fitur yang memerlukannya digunakan.
- **Scoped storage:** akses file yang dibatasi ke ruang aplikasi atau file yang dipilih pengguna.
- **Haversine:** rumus jarak lingkaran besar antara dua koordinat bumi.
- **Graceful offline fallback:** aplikasi mempertahankan fungsi lokal ketika koneksi remote gagal.
