# Laporan QA End-to-End & Uji Build `.exe` — Issue #12

- **Tanggal Uji**: 13 Desember 2026
- **Branch**: `chore/issue-12-qa-e2e-demo-scenarios-exe`
- **Lingkungan Uji**: Windows 10/11 x64 (`10.0.26300`), Electron `45.7.0` (Node `24.23.0`), `electron-builder` `26.18.0`, `better-sqlite3` `13.2.0`
- **Sampel CSV Demo**: `docs/samples/mutasi-qris-des2026.csv`

---

## 1. Ringkasan Hasil Pengujian

| Area Pengujian | Status | Ringkasan |
| :--- | :---: | :--- |
| **Skenario Demo 1 — Rekonsiliasi QRIS Desember** | **LULUS** | CSV rekonsiliasi akurat, aksi **Tolak** tidak mengubah SQLite, aksi **Setujui** memperbarui status menjadi `Cocok`, mencatat `audit_logs`, dan menerbitkan `Laporan_Laba_Rugi_Des2026.pdf` (38.120 B, valid `%PDF-`). |
| **Skenario Demo 2 — Draf PO Kopi & Susu Barista** | **LULUS** | Deteksi 2 SKU kritis (`SKU-01`, `SKU-02`), edit stepper qty (`15` & `30`) tersimpan di PO (`Rp3.420.000`), stok otomatis naik (`18` & `38`, `lowStock = 0`), dan menerbitkan `PO-2026-1213.pdf` (42.663 B, valid `%PDF-`). |
| **Audit UI & Branding** | **LULUS** | `0` kemunculan kata `OpenCode`, `Free`, `Gratis`, `API key`, atau halaman `Provider` di `src/renderer/**` dan `src/shared/**`. Panel kanan (`FloatingArtifactPanel`) berjalan sebagai flex split sibling, bukan overlay. |
| **Build & Uji `.exe` Windows (Profil Bersih)** | **LULUS** | `Astrolabe-Setup-0.1.0.exe` (189,75 MB) berhasil dibangun; `dist/win-unpacked/Astrolabe.exe` lulus `--verify-db` pada `--user-data-dir` bersih (`db-init-ok` dalam 34 ms) dan lulus `--verify-qa` penuh. |

---

## 2. Detail Uji Skenario Demo 1 — Rekonsiliasi QRIS Desember

| Langkah Uji | Ekspektasi | Hasil Aktual | Status |
| :--- | :--- | :--- | :---: |
| 1. Parse & rekonsiliasi `mutasi-qris-des2026.csv` (3 baris cocok) | `matched: 3`, `discrepancies: 0` | `matched: 3, discrepancies: 0` | LULUS |
| 2. Parse CSV dengan mutasi tertunda (2 baris, tanpa `TRX-103`) | Deteksi minimal 1 selisih | `matched: 2, discrepancies: 1` | LULUS |
| 3. Aksi **Tolak** pada `APR-01` | `transactions` tetap 2 selisih, `documents` tetap 1 (tanpa PDF baru), tercatat di `audit_logs` | `discrepancies: 2`, `documents: 1`, audit `rejected` tercatat | LULUS |
| 4. Reset demo & aksi **Setujui** pada `APR-01` | `TRX-103` & `TRX-104` berubah menjadi `matched` (`Cocok`), `APR-01` keluar dari antrean `pending_approval`, `audit_logs` bertambah, `Laporan_Laba_Rugi_Des2026.pdf` terbentuk di disk & `documents` | `discrepancies: 0`, `APR-01` selesai, PDF valid `%PDF-` (`38.120 B`) tersimpan & terdaftar di `documents` | LULUS |

---

## 3. Detail Uji Skenario Demo 2 — Draf PO Kopi & Susu Barista

| Langkah Uji | Ekspektasi | Hasil Aktual | Status |
| :--- | :--- | :--- | :---: |
| 1. Cek stok menipis (`listLowStock`) | 2 SKU di bawah `min_stock` (`SKU-01`: `3/10 kg`, `SKU-02`: `8/24 karton`) | 2 SKU terdeteksi sesuai ekspektasi | LULUS |
| 2. Edit jumlah pesanan stepper (`SKU-01: 15`, `SKU-02: 30`) & tekan **Setujui** pada `APR-02` | `PO-2026-1213` berstatus `approved` dengan `totalAmount = Rp3.420.000` | `status: approved`, `totalAmount: 3420000` | LULUS |
| 3. Pembaruan stok di SQLite | `SKU-01` menjadi `18 kg`, `SKU-02` menjadi `38 karton`, `lowStock = 0` | `sku01Stock: 18`, `sku02Stock: 38`, `lowStockAfter: 0` | LULUS |
| 4. Penerbitan PDF PO lokal | `PO-2026-1213.pdf` tersimpan di disk (valid `%PDF-`) dan muncul di halaman `Dokumen` | PDF valid `%PDF-` (`42.663 B`) tersimpan & terdaftar di `documents` | LULUS |

---

## 4. Audit UI, Branding & Keamanan

- **Pencarian teks terlarang** (`opencode|free|gratis|api.?key|provider`, case-insensitive) di seluruh `src/renderer/**` dan `src/shared/**`: **0 kecocokan**.
- **Sanitasi runtime agen** (`src/main/agent/runtime.ts`): judul tool dari runtime disanitasi dengan regex `/opencode|free|gratis/i` sebelum dikirim ke renderer.
- **Panel Split Kanan (`FloatingArtifactPanel.tsx`)**: dirender sebagai sibling `<aside className="w-[42%] min-w-[310px] max-w-[470px] shrink-0 ... relative z-20">` di dalam kontainer flex utama — tidak menggunakan `fixed`/`absolute` overlay.
- **Mode Baca Saja (`read_only`)**: diverifikasi dapat diaktifkan dan dipulihkan ke `ask` melalui `approvalMode()`.

---

## 5. Uji Build & Eksekusi Installer Windows `.exe`

- **Build command**: `npm run build:win` (`typecheck` → `electron-vite build` → `electron-builder --win`) — **exit code 0**.
- **Artefak Installer**:
  - File: `dist/Astrolabe-Setup-0.1.0.exe`
  - Ukuran: `189,75 MB` (`198.964.895 bytes`)
  - SHA256: `AA5C58126BD88BBBB2493C76AB8550F7FBC222F4A07FA2DEE2AFE5FE4BAE1E1C`
- **Uji Binary Standalone (`dist/win-unpacked/Astrolabe.exe`) pada profil kosong (`--user-data-dir=<temp>`)**:
  - `--verify-db`: `exit code 0`, `kedai-kopi-pagi.sqlite` terbentuk otomatis dengan seluruh data demo, `startup.log` mencatat `app-starting electron=45.7.0 node=24.23.0` → `db-init-start` → `db-init-ok` (34 ms).
  - `--verify-qa`: `exit code 0`, seluruh asersi Skenario 1 & Skenario 2 lulus langsung dari paket `.exe` terkompilasi (termasuk native binding `better-sqlite3` dari `app.asar.unpacked` dan `BrowserWindow.printToPDF`).

---

## 6. Log Temuan Bug & Verifikasi Perbaikan

| ID | Keparahan | Deskripsi & Langkah Reproduksi | Perbaikan | Verifikasi Ulang |
| :--- | :---: | :--- | :--- | :---: |
| **BUG-01** | **Blocker** | Menyetujui draf rekonsiliasi (`APR-01`, `actionType: 'reconciliation'`) memperbarui transaksi & audit log, tetapi **tidak menerbitkan file PDF Laba Rugi** ke disk maupun tabel `documents`. | Menambahkan perhitungan Laba Rugi pasca-rekonsiliasi & ekspor PDF otomatis (`printPdf` + `writePdfFile` + `repo.addDocument`) di `src/main/db/approval.ts`. | **LULUS** (`--verify-qa` dev & `.exe`, PDF `38.120 B`) |
| **BUG-02** | **Blocker** | Menyetujui draf PO (`APR-02`, `actionType: 'purchase_order'`) mengesahkan PO & menambah stok, tetapi **tidak menerbitkan file PDF PO** ke disk maupun tabel `documents`. | Menambahkan ekspor PDF PO otomatis sesuai kuantitas stepper pemilik di `src/main/db/approval.ts` beserta cleanup atomik bila transaksi gagal. | **LULUS** (`--verify-qa` dev & `.exe`, PDF `42.663 B`) |
| **BUG-03** | **Medium** | Pada mode verifikasi headless (`--verify-qa`), penutupan jendela tersembunyi `printPdf` pertama memicu event `window-all-closed` → `app.quit()` sebelum cetak PDF kedua selesai. | Menambahkan guard `if (isVerifyQaMode) return` pada listener `window-all-closed` di `src/main/index.ts`. | **LULUS** (kedua PDF tercetak berturut-turut) |
| **BUG-04** | **Minor** | Tanda backtick literal tampil di judul kartu modal info lokal: ``SQLite Local-First (`kedai-kopi-pagi.sqlite`)``. | Menghapus backtick literal di `src/renderer/src/components/LocalInfoModal.tsx`. | **LULUS** (`typecheck` & `build` bersih) |
