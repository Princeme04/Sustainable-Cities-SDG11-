# Laporan Audit Etika Rekayasa AIK

**Aplikasi:** Sustainable Cities SDG 11 (CivicPulse)  
**Status:** Draf untuk ditinjau dan dipertahankan oleh tim mahasiswa  
**Cakupan:** Milestone 1–7 (Pertemuan 9–15)

## Ikhlas — tujuan dan dampak

Aplikasi diarahkan untuk membantu warga menyampaikan kondisi kota dan melihat konteks lokasi laporan demi mendukung komunitas perkotaan yang aman dan inklusif. Lokasi dan identitas hanya dikumpulkan saat fitur terkait digunakan. Pengguna tetap dapat membuka peta tanpa memberikan izin lokasi, dan laporan dapat dikirim secara anonim.

**Bukti implementasi:** prompt lokasi eksplisit, pilihan anonim, pemrosesan laporan lokal.  
**Batasan:** data peta awal adalah data contoh Malang; manfaat sosial nyata perlu diuji bersama warga dan pemangku kepentingan.

## Itqan — mutu dan ketelitian

Kode memisahkan UI, store, service dan utilitas spasial; memakai tipe domain, Haversine, cleanup subscription, skeleton loading, memoization marker, serta tes otomatis fungsi spasial dan filter. Kegagalan izin, file dan vault ditangani dengan pesan/fallback.

**Bukti implementasi:** test spasial/filter; socket memvalidasi payload dasar; sinkronisasi tidak boleh menandai laporan berhasil tanpa konfirmasi backend.  
**Batasan:** belum ada server upload sehingga antrean tetap pending; pengujian perangkat Expo Go tetap perlu dilakukan untuk izin, peta, file dan SecureStore.

## Amanah — privasi dan kejujuran data

Token dan NIK mentah disimpan terpisah melalui SecureStore; file media disalin ke sandbox aplikasi. UI tidak menampilkan NIK mentah. Izin kamera/lokasi diminta saat tindakan pengguna membutuhkannya. Status real-time simulasi dibedakan dari koneksi server.

**Risiko yang harus dikelola:** identitas demo dan token yang dibuat lokal bukan verifikasi identitas resmi; payload WebSocket belum memiliki autentikasi/validasi produksi; file lokal dapat berisi informasi pribadi. Jangan gunakan data warga nyata sebelum ada kebijakan retensi, penghapusan, akses, persetujuan, dan backend yang diaudit.

## Pernyataan penggunaan AI

AI dipakai sebagai alat bantu penyusunan/refaktor kode dan dokumentasi. Mahasiswa tetap bertanggung jawab memahami, menjalankan, menguji, mengoreksi, dan mempertahankan setiap perubahan. Catat prompt/hasil penting, lakukan pemeriksaan manual, jangan memasukkan rahasia atau NIK nyata ke prompt, dan nyatakan bagian yang dibantu AI sesuai kebijakan dosen.

## Checklist sebelum presentasi

- [ ] Tim meninjau seluruh perubahan dan dapat menjelaskan alur izin, penyimpanan, Haversine, RxJS, dan cleanup.
- [ ] Tes unit, lint, dan typecheck dijalankan pada lingkungan tim.
- [ ] Demo menggunakan data sintetis, bukan NIK atau laporan warga nyata.
- [ ] Status simulasi/offline dan ketiadaan backend produksi dijelaskan apa adanya.
- [ ] Bukti uji perangkat, versi aplikasi, serta kontribusi tiap anggota dilampirkan.

Dokumen ini merupakan draf rekayasa dan bukan pengganti pernyataan etika resmi kampus atau persetujuan partisipan.
