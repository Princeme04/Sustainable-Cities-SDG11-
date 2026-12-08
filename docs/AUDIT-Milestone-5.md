# Laporan Architect's Audit Protocol & 16ms Profiling (Milestone 5)

**Pertemuan 13 - Milestone 5:** AI Vibe Coding Refactoring, 16ms Profiling & Memory Leak Audit  
**Sub-CPMK 11:** Audit arsitektural, optimasi performa 60 FPS, dan evaluasi etika engineering (AIK)  
**Status Verifikasi:** `npx tsc --noEmit` (0 error), `npx expo lint` (0 error), `0` tipe `any`, `0` pemanggilan `console.*`.

---

## 1. Ringkasan Refaktorisasi Arsitektural (Clean Architecture & DRY)

1. **Penghapusan Kode Mati & Duplikasi Berisiko:**
   - Menghapus `src/services/secureVault.ts` (duplikasi tidak terpakai tanpa `try/catch`, digantikan sepenuhnya oleh `src/services/security/secureVaultService.ts`).
   - Menghapus `src/hooks/useReactiveReportsPipeline.ts` (hook tidak terpakai yang berpotensi memicu duplikasi `startBackgroundSyncWorker` dan koneksi WebSocket).
2. **Pemisahan Tanggung Jawab (Separation of Concerns):**
   - Memindahkan komputasi spasial `findNearestReport` dari `src/screens/MapDashboardScreen.tsx` ke `src/utils/spatial.ts`.
   - Menghapus duplikasi koordinat fallback Malang dan delta peta di `MapDashboardScreen.tsx` serta `PrivacyToolsScreen.tsx` dengan memakai sumber tunggal `MALANG_CENTER` dan `MAP_DEFAULT_DELTA` dari `src/constants/map.ts`.

---

## 2. Hasil Architect's Audit Protocol (3 Pemeriksaan Wajib)

### Check 1: Explicit Error Handling & Permissions (LULUS)

| File | Temuan Sebelum Audit | Perbaikan Diterapkan |
|---|---|---|
| `src/services/justInTimePermissions.ts` | `requestCamera` dan `requestLocation` tanpa `try/catch`; izin galeri belum tersedia. | Membungkus semua request izin dalam `try/catch` (fallback `'restricted'`) dan menambahkan `requestMediaLibrary()` untuk akses galeri Just-In-Time. |
| `src/components/map/CreateReportModal.tsx` | `launchImageLibraryAsync` tanpa izin Just-In-Time; `launchCameraAsync` dan galeri tanpa `try/catch`. | Memanggil `justInTimePermissions.requestMediaLibrary()` sebelum membuka galeri dan membungkus keduanya dalam `try/catch` dengan `Alert` informatif. |
| `src/screens/PrivacyToolsScreen.tsx` | `launchCameraAsync`, `refreshSavedDocs`, `useEffect` readReports, dan `logout()` belum menangani rejection secara penuh. | Membungkus seluruh aksi asinkron dengan `try/catch` / `.catch()` agar error perangkat/storage tidak menyebabkan unhandled promise rejection. |
| `src/services/offlineFiles.ts` | `ensureDirectory()` di `readReports()` berada di luar `try/catch`. | Memasukkan `ensureDirectory()` ke dalam `try/catch` sehingga gagal I/O tetap mengembalikan `[]` tanpa crash. |
| `src/services/security/secureVaultService.ts` | Sudah memakai `WHEN_UNLOCKED_THIS_DEVICE_ONLY` dan `SecurityVaultError`. | Diverifikasi bersih tanpa logging PII; duplikasi raw `secureVault.ts` dihapus. |

### Check 2: Graceful Fallbacks & Skeleton UI (LULUS)

| Area | Bukti Implementasi |
|---|---|
| **Initial Map & GPS Lock** | `MapDashboardScreen.tsx` merender `MapLoadingSkeleton` berbasis Reanimated dengan batas timeout fallback (`1200 ms`) serta fallback koordinat `MALANG_CENTER` (`-7.9666, 112.6326`). |
| **Permission Denied / Restricted** | Menampilkan `PermissionDeniedBanner` non-blocking dan menonaktifkan `showsUserLocation` tanpa crash; peta tetap interaktif. |
| **Offline & Empty State** | Status koneksi jelas (`connectionLabel`), state pencarian kosong dengan tombol `Reset Filter`, dan fallback stream simulasi/cache lokal. |
| **Skeleton Animation Compliance** | `SkeletonBox.tsx` diperbaiki dari mutasi langsung `opacity.value = ...` menjadi `opacity.set(...)` agar kompatibel dengan React Compiler & Reanimated 4. |

### Check 3: Unsubscribe & Cleanup - Zero Memory Leak (LULUS)

| Sumber Resource | Temuan Sebelum Audit | Perbaikan & Jaminan Cleanup |
|---|---|---|
| **GPS Watcher (`src/hooks/useLocationTracking.ts`)** | Watcher adaptif hilang pasca Milestone 2.5 (hanya one-shot `getCurrentPositionAsync`). | Mengembalikan hook `useLocationTracking()` yang aktif otomatis setelah izin `'granted'`, menggunakan `distanceInterval` adaptif (`10 m` normal, `5 m` di dalam `HazardZone`), guarding async unmount race (`isActive`), dan memanggil `subscriptionRef.current?.remove()` pada `useEffect` cleanup. |
| **RxJS Search Pipeline (`src/services/reportSearch.ts`)** | Terdapat `activeSearchPipeline$.subscribe(...)` permanen di level modul yang membuat `shareReplay({ refCount: true })` tidak pernah berhenti. | Menghapus subscription modul permanen dan mengarahkan `reportSearch.subscribe()` langsung ke `activeSearchPipeline$` sehingga stream otomatis teardown ketika subscriber UI unmount (`q$.observed === false` terverifikasi lewat assert). |
| **Reanimated Loop (`src/components/ui/SkeletonBox.tsx`)** | Animasi `withRepeat(..., -1)` tidak pernah dibatalkan saat komponen unmount. | Menambahkan `cancelAnimation(opacity)` pada return cleanup `useEffect`. |
| **WebSocket (`src/services/realtimeReports.ts`)** | Event handler `onopen/onmessage/onerror/onclose` belum dilepas sebelum `socket.close()`. | Melepas seluruh handler (`null`), membatalkan `retryTimer`, guarding `isConnectionActive`, dan mengosongkan referensi `socket` saat unmount. |
| **AppState & Background Sync (`App.tsx`, `offlineSyncEngine.ts`)** | Sudah memiliki cleanup `workerSubscription.unsubscribe()` dan `appStateListener.remove()`. | Diverifikasi aktif dan tunggal (duplikasi dari `useReactiveReportsPipeline.ts` dihapus). |

---

## 3. Profiling Performa: Kepatuhan 16-Millisecond Mandate (60 FPS)

| Teknik Optimasi | Lokasi Penerapan | Dampak Performa |
|---|---|---|
| `React.memo` + Custom Comparator | `ReportMarker.tsx` (`arePropsEqual`), `NearestReportHUD.tsx` (`areNearestHudPropsEqual`) | Mencegah re-render marker peta dan HUD saat state unrelated (pencarian, modal, koneksi) berubah atau perubahan jarak sub-meter. |
| `React.memo` Komponen UI | `AnimatedPressable.tsx`, `SkeletonBox.tsx`, `CategoryDropdown.tsx`, `CreateReportModal.tsx`, `MapLoadingSkeleton.tsx`, `PermissionDeniedBanner.tsx` | Memutus rantai re-render dari layar induk ke komponen presentasional. |
| `useMemo` | `MapDashboardScreen.tsx` (`initialRegion`, `categoryGroups`, `nearestResult`, `renderedHazardZones`, `renderedMarkers`, `connectionLabel`, `createFabStyle`), `PrivacyToolsScreen.tsx` (`maskedTokenPreview`), `useResponsiveLayout.ts` | Menghindari alokasi ulang array/objek/kalkulasi Haversine pada setiap render frame. |
| `useCallback` | `App.tsx`, `MapDashboardScreen.tsx`, `PrivacyToolsScreen.tsx`, `CreateReportModal.tsx`, `CategoryDropdown.tsx`, `AnimatedPressable.tsx` | Menjaga kestabilan referensi prop fungsi agar `React.memo` pada anak tetap efektif. |
| Zustand Precision Selectors | `useCivicStore.ts` (`useUserLocation`, `useLocationPermissionStatus`, `useCivicReports`, `useReportsConnection`, `useIsOfflineMode`, `useHazardZones`) dipakai langsung di `MapDashboardScreen.tsx` | Isolasi subscription ke irisan state terkecil. |
| UI-Thread Worklets | `AnimatedPressable.tsx`, `SkeletonBox.tsx`, `PermissionDeniedBanner.tsx` via `react-native-reanimated` | Animasi berjalan di UI thread tanpa memblokir JS thread 16 ms. |

---

## 4. Evaluasi Etika Rekayasa (AIK)

- **Amanah (Privasi & Keamanan Data):** Kredensial dan NIK hanya melalui `secureVaultService.ts` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`), izin kamera/galeri/lokasi diminta secara Just-In-Time, nol logging PII (`console.*` = 0), dan duplikasi vault tak aman dihapus.
- **Itqan (Kualitas & Ketelitian Rekayasa):** Seluruh celah memory leak (RxJS, GPS watcher, WebSocket, Reanimated), error handling izin, dan kepatuhan lint/typecheck diselesaikan tuntas dengan verifikasi objektif.
- **Ikhlas (Kemanfaatan Publik SDG 11):** Menjaga aplikasi tetap ringan (60 FPS), bebas crash di perangkat spesifikasi terbatas, dan tetap berfungsi pada kondisi sinyal buruk/offline saat bencana.
