# Checklist Milestone 1–7

Audit repository untuk Pertemuan 9–15. Status “Sebagian” menandai bagian yang belum didukung backend nyata atau perlu uji perangkat.

| Milestone | Deliverable | Status | Bukti / catatan |
|---|---|---|---|
| 1 | react-native-maps dan expo-location | Selesai | Dependensi, plugin, peta dan izin foreground ada. |
| 1 | `useLocationTracking` dengan distanceInterval adaptif | Selesai | Hook foreground tracking adaptif dan cleanup subscription. |
| 1 | custom marker dan Haversine | Selesai | `ReportMarker`, utilitas jarak dan HUD terdekat. |
| 2 | SecureStore untuk rahasia | Selesai | Token dan NIK terpisah di Keychain/Keystore; tidak untuk payload besar. |
| 2 | FileSystem document sandbox | Selesai | Metadata/media tersimpan dalam `Paths.document/civic-reports`. |
| 2 | Runtime permission JIT | Selesai | Kamera saat ambil foto, lokasi saat diminta; media library via system picker tanpa storage permission luas. |
| 3 | RxJS debounce/distinct/switchMap | Selesai | Pipeline pencarian/filter RxJS. |
| 3 | Real-time WebSocket/Firebase/Supabase | Sebagian | WebSocket opsional dan simulasi tersedia; tidak ada URL/backend produksi. |
| 3 | graceful offline | Sebagian | Data lokal tetap tersedia; antrean persist. Upload tidak dapat dikonfirmasi tanpa backend dan tetap pending. |
| 4 | Flexbox responsif dan rotasi | Selesai | `useWindowDimensions`, safe area dan layout portrait/landscape. |
| 4 | Reanimated/micro-interaction | Selesai | Pressable animation dan transisi layar/layout. |
| 4 | keyboard, safe area, skeleton | Selesai | Provider, keyboard avoidance, map/status skeleton. |
| 5 | Refaktor dan audit eksplisit | Selesai | Error/permission/fallback/cleanup diperbaiki; lihat `LAPORAN_AUDIT_AIK.md`. |
| 5 | 16ms profiling | Sebagian | memo/useMemo/useCallback telah digunakan; profiling frame/memori di perangkat belum dilakukan. |
| 6 | Unit test spatial dan store | Sebagian | Tes spatial dan report filter ditambahkan; tes store memerlukan isolasi native services. |
| 6 | Integration test UI | Belum | Belum ada harness komponen React Native. |
| 6 | APK/EAS preview | Ditunda | Tidak dibuat sesuai permintaan; uji lewat Expo Go dahulu. |
| 7 | repository bersih/no hardcoded credentials | Sebagian | Tidak ditemukan credential server; data/token demo lokal tetap ada dan harus dinyatakan sebagai mock. |
| 7 | laporan audit AIK | Selesai | Draf disediakan untuk ditinjau tim. |
| 7 | live demo/defense | Belum | Perlu dijalankan dan dipertahankan langsung oleh mahasiswa. |

## Batas penting sebelum klaim selesai

- Backend upload/sinkronisasi laporan belum dikonfigurasi; data real-time tanpa URL menggunakan simulasi.
- Tes integrasi UI, profiling nyata, Expo Go permission/device checks, dan live demo masih perlu dikerjakan tim.
- Tidak ada build APK/EAS yang dibuat.
