<div align="center">
  <img src="build/icon.png" alt="Astrolabe Logo" width="84" height="84" />
  <h1>Astrolabe</h1>
  <p><strong>Asisten Desktop Local-First Berbasis Agen AI &amp; Human-in-the-Loop untuk UMKM Indonesia</strong></p>
  <p>
    <a href="https://github.com/demmagence/astrolabe/releases">GitHub Releases (.exe)</a> ·
    <a href="#2-key-features">Fitur Utama</a> ·
    <a href="#6-getting-started">Instalasi &amp; Pengembangan</a> ·
    <a href="#7-usage-example">Contoh Penggunaan</a>
  </p>
</div>

---

## 1. Project Header & Overview

**Astrolabe** adalah aplikasi desktop **local-first** untuk membantu pelaku UMKM Indonesia mengelola pencatatan kas, rekonsiliasi mutasi QRIS, pemantauan stok bahan baku, penyusunan Purchase Order (PO), hingga penerbitan dokumen PDF resmi.

Seluruh data operasional disimpan secara lokal di perangkat pengguna menggunakan SQLite (`astrolabe.sqlite`). Agen AI membantu menganalisis data dan menyiapkan draf tindakan, sementara seluruh mutasi keuangan (pencatatan transaksi kas, penyesuaian rekonsiliasi QRIS, pengesahan Purchase Order) dan penerbitan dokumen PDF resmi wajib melewati gerbang persetujuan pemilik (**Human-in-the-Loop**). Impor katalog stok CSV dari berkas yang diunggah langsung oleh pemilik (`import_stock_csv`) berfungsi sebagai *input ingestion* persiapan pengecekan stok & draf PO, dan tetap dinonaktifkan penulisannya saat `Mode baca saja` aktif.

### Arsitektur Singkat

```mermaid
flowchart LR
  UI["Renderer UI (React + Tailwind)"] -->|Typed IPC| Preload["Preload Bridge (contextIsolation)"]
  Preload -->|IPC Channels| Main["Electron Main Process"]
  Main --> DB["SQLite Lokal (better-sqlite3)"]
  Main --> Tools["Alat Operasional Lokal"]
  Main --> Proxy["AI Proxy (Vercel Serverless)"]
  Tools -->|Analisis Baca| DB
  Tools -->|Mutasi / Ekspor PDF| Gate["Antrean Persetujuan (HITL)"]
  Gate -->|Setujui / Minta Revisi / Tolak| Audit["Jejak Audit Lokal & PDF"]
```

---

## 2. Key Features

- **Onboarding Usaha Lokal:** Setup awal profil usaha (nama usaha, bidang usaha, metode pembayaran, serta catatan bahan baku/pemasok rutin) tanpa memerlukan akun cloud.
- **Astrolabe Auto & Multi-Model:** Pilihan model **Astrolabe Auto** (otomatis beralih berurutan dari `Gemini 3.5 Flash Lite` -> `GPT OSS 120B` -> `Qwen 3.8 27B` jika terjadi gangguan), serta pilihan manual per model dengan memori aksi & model per ruang chat.
- **Dua Mode Operasi Agen & Batas HITL yang Jelas:**
  - `Tanya dulu` (Human-in-the-Loop): seluruh mutasi pembukuan (`record_transactions`, penyesuaian rekonsiliasi QRIS), draf Purchase Order (`draft_purchase_order`), dan ekspor PDF resmi (`export_document_pdf`) masuk ke antrean persetujuan pemilik terlebih dahulu; sedangkan unggahan CSV stok milik pemilik (`import_stock_csv`) bekerja sebagai *input ingestion* katalog awal sebelum penyusunan draf PO.
  - `Mode baca saja`: agen hanya membaca dan menganalisis data lokal (termasuk memeriksa CSV stok tanpa menulis ke SQLite) tanpa izin menulis atau mengajukan mutasi.
- **Rekonsiliasi Mutasi QRIS (CSV):** Mengunggah CSV mutasi QRIS untuk dicocokkan dengan buku kas lokal, menampilkan selisih di panel kanan, dan mencatat transaksi yang disetujui ke pembukuan.
- **Impor Stok CSV & Draf Purchase Order:** Menyinkronkan stok bahan baku dari file CSV, mendeteksi item di bawah batas minimum, menyusun draf PO per pemasok, serta mendukung revisi jumlah pesanan secara langsung atau lewat catatan revisi ke agen.
- **Pencatatan Kas & Ekspor PDF Resmi:** Mencatat pemasukan/pengeluaran harian, menghitung ringkasan laba rugi berbasis kas, dan menerbitkan PDF berformat A4 (`Laporan Laba Rugi` & `Purchase Order`) ke folder `Documents\Astrolabe`.
- **Manajemen Ruang Chat, Profil Bisnis & Pengaturan:** Pencarian riwayat chat, hapus ruang chat satuan dengan dialog konfirmasi, ubah profil & foto usaha, buka folder PDF/database, hingga reset total data lokal.

---

## 3. Tech Stack

- **Desktop Runtime & Packaging:** Electron `45.7.0`, `electron-vite` `2.3.0`, `electron-builder` `26.18.0` (Windows NSIS `.exe` x64)
- **Frontend:** React `18`, TypeScript `5.7`, Tailwind CSS `3.4`, `lucide-react`, `react-markdown`, `remark-gfm`
- **Database & Validasi Lokal:** SQLite (`better-sqlite3` `13.2.0` mode WAL + *foreign keys*), `zod` `4.6.7`, `csv-parse` `7.0.3`
- **AI Inference Proxy (`proxy/`):** Vercel Serverless Functions yang menghubungkan aplikasi ke model:
  - `Gemini 3.5 Flash Lite` (Google Gemini API)
  - `GPT OSS 120B` (Groq API)
  - `Qwen 3.8 27B` (Groq API)

---

## 4. System Prerequisites

- **Sistem Operasi:** Windows 10 / Windows 11 (64-bit / x64)
- **Pengembangan dari Source Code:**
  - Node.js `20.x` atau lebih baru
  - npm `10.x` atau lebih baru
  - Python & Visual Studio Build Tools (opsional, hanya jika perlu mengompilasi ulang native module `better-sqlite3` dari source)
- **Koneksi Internet:** Diperlukan saat memanggil inferensi model AI melalui endpoint proxy. Data usaha dan database SQLite tetap berada sepenuhnya di perangkat lokal.

---

## 5. Environment Variables

### Aplikasi Desktop (`astrolabe`)
Aplikasi desktop **dapat langsung dijalankan tanpa file `.env`** karena sudah mengarah ke endpoint proxy default. Variabel berikut bersifat opsional:

| Variabel | Default | Keterangan |
| :--- | :--- | :--- |
| `ASTROLABE_PROXY_URL` | `https://api-astrolabe.demmagence.biz.id` | URL endpoint proxy AI jika ingin diarahkan ke instance proxy sendiri. |

### Server Proxy (`proxy/`) - Opsional (Hanya untuk Self-Host Proxy)
Jika Anda men-deploy ulang folder `proxy/` ke Vercel:

| Variabel | Wajib | Keterangan |
| :--- | :---: | :--- |
| `GEMINI_API_KEY` | Ya | API Key Google Gemini untuk model `Gemini 3.5 Flash Lite`. |
| `GROQ_API_KEY` | Ya | API Key Groq untuk model `GPT OSS 120B` dan `Qwen 3.8 27B`. |

---

## 6. Getting Started

### A. Instalasi Pengguna Akhir (Desktop Release)
Tautan rilis resmi tersedia di halaman **GitHub Releases**:
- **[Unduh Installer di GitHub Releases](https://github.com/demmagence/astrolabe/releases)**

#### Instruksi Instalasi Windows (`.exe`)
1. Buka halaman [GitHub Releases](https://github.com/demmagence/astrolabe/releases) dan unduh file installer **`Astrolabe-Setup-0.1.0.exe`**.
2. Jalankan **`Astrolabe-Setup-0.1.0.exe`**, lalu ikuti panduan instalasi (*NSIS Installer*) hingga selesai. *(Jika muncul peringatan Windows SmartScreen untuk aplikasi baru, pilih **More info** -> **Run anyway**).*
3. Buka **Astrolabe** dari Start Menu atau pintasan Desktop, lalu lengkapi **Onboarding** singkat untuk mulai menggunakan aplikasi.

*(Catatan: Saat ini paket rilis resmi difokuskan untuk **Windows x64 (`.exe`)**. Untuk macOS/Linux belum tersedia installer `.dmg` / `.AppImage` terpaket.)*

### B. Menjalankan Secara Lokal (Mode Pengembangan)

```powershell
# 1. Clone repositori
git clone https://github.com/demmagence/astrolabe.git
cd astrolabe

# 2. Pasang dependensi
npm install

# 3. Pastikan native binding Electron & better-sqlite3 siap
node node_modules/electron/install.js
npm run rebuild

# 4. Jalankan aplikasi dalam mode development (hot reload)
npm run dev
```

### Perintah Build & Verifikasi
```powershell
# TypeScript typecheck (main & renderer)
npm run typecheck

# Build bundle produksi (output ke out/)
npm run build

# Uji paket unpacked (output ke dist/win-unpacked/Astrolabe.exe)
npm run build:unpack

# Bangun installer Windows NSIS (.exe) ke folder dist/
npm run build:win
```

---

## 7. Usage Example

Setelah menyelesaikan **Onboarding** (misalnya untuk usaha *Kedai Kopi*), Anda dapat langsung menguji alur *end-to-end* menggunakan file contoh di folder `samples/`:

1. **Rekonsiliasi Mutasi QRIS & Pembukuan:**
   - Pastikan mode **Tanya dulu** aktif, klik tombol `+` pada komposer, lalu lampirkan `samples/mutasi-qris-tes.csv`.
   - Kirim prompt:
     > Tolong rekonsiliasi file mutasi QRIS kedai kopi ini dengan catatan kasir lokal, lalu ajukan penyesuaiannya ke antrean persetujuan.
   - Tinjau rincian selisih di panel kanan lalu klik **Setujui**. Seluruh transaksi otomatis tercatat ke halaman **Pembukuan**.

2. **Impor Stok CSV, Draf PO & Revisi (HITL):**
   - Buka **Tugas baru**, lampirkan `samples/stok-bahan-baku-tes.csv`, lalu kirim:
     > Cek stok bahan baku dari file ini, identifikasi item yang menipis, lalu buatkan draf Purchase Order.
   - Pada panel kanan, Anda dapat mengubah jumlah pesanan langsung dengan tombol `- / +` atau menulis catatan revisi (mis. *"Ubah pesanan Biji Kopi menjadi 10 kg"*) lalu klik **Minta Revisi**.
   - Klik **Setujui** untuk memperbarui stok di halaman **Stok & PO** sekaligus menerbitkan file PDF PO ke halaman **Dokumen**.

3. **Pencatatan Kas (HITL) & Ekspor PDF Laba Rugi:**
   - Kirim prompt tanpa file:
     > Catat pemasukan penjualan hari ini Rp1.450.000 via QRIS dan pengeluaran beli es batu Rp55.000 tunai.
   - Tinjau rincian pemasukan & pengeluaran pada panel persetujuan kanan lalu klik **Setujui** agar transaksi masuk ke halaman **Pembukuan** dan tercatat di jejak audit lokal.
   - Setelah disetujui, kirim prompt lanjut:
     > Siapkan ekspor PDF laporan laba rugi.
   - Setujui draf ekspor di panel kanan, lalu buka PDF hasilnya di halaman **Dokumen Lokal** atau melalui tombol **Buka Folder** di halaman **Pengaturan**.

---

## 8. Demo Credentials

**Tidak diperlukan akun atau kredensial login.**

Astrolabe dirancang **100% local-first** tanpa autentikasi server maupun kewajiban memasukkan API Key oleh pengguna:
- Saat aplikasi dibuka pertama kali dalam kondisi bersih, pengguna langsung diarahkan ke halaman **Onboarding** untuk mengisi profil usaha secara lokal.
- Untuk pengujian cepat tanpa menyiapkan data dari nol, repositori menyediakan data contoh siap pakai di folder `samples/` (`samples/mutasi-qris-tes.csv` dan `samples/stok-bahan-baku-tes.csv`).
- Untuk mengulang kondisi bersih dari awal kapan saja, buka halaman **Pengaturan** -> **Reset Data**.

---

## 9. License & Acknowledgments

- **Lisensi:** Proyek ini dirilis di bawah lisensi [MIT License](package.json).
- **Acknowledgments:**
  - [Electron](https://www.electronjs.org/) & [electron-vite](https://electron-vite.org/) untuk runtime aplikasi desktop lintas proses yang aman.
  - [React](https://react.dev/), [Tailwind CSS](https://tailwindcss.com/), dan [Lucide Icons](https://lucide.dev/) untuk antarmuka pengguna.
  - [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) untuk penyimpanan data transaksional local-first yang cepat.
  - Model AI pendukung inferensi melalui proxy Astrolabe: **Google Gemini**, **OpenAI GPT OSS**, dan **Qwen**.
