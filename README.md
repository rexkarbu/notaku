<div align="center">

<img src="assets/icon.png" alt="Logo NotaKu" width="96" height="96" />

# NotaKu

**Aplikasi kasir Android offline-first untuk operasional warkop harian (18 meja, Tunai, QRIS, Kasbon, dan Tutup Shift).**

[![Release](https://img.shields.io/github/v/release/rexkarbu/notaku?label=Rilis&color=1B3A5C)](https://github.com/rexkarbu/notaku/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Android-1F7A4D?logo=android&logoColor=white)](https://github.com/rexkarbu/notaku/releases/latest)
[![Expo SDK](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white)](https://expo.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Offline SQLite](https://img.shields.io/badge/Database-SQLite%20Offline-003B57?logo=sqlite&logoColor=white)](https://docs.expo.dev/versions/latest/sdk/sqlite/)
[![Unit Tests](https://img.shields.io/badge/Unit%20Test-30%20Lulus-1F7A4D)](#pemeriksaan-dan-unit-test)

[Unduh APK Terbaru](https://github.com/rexkarbu/notaku/releases/latest) · [Fitur Utama](#fitur-utama) · [Alur Kerja](#alur-operasional-harian) · [Menjalankan Proyek](#menjalankan-proyek) · [Struktur Folder](#struktur-folder)

</div>

---

## Kenapa NotaKu?

| Keunggulan | Manfaat di Lapangan |
| :--- | :--- |
| **100% Offline-First** | Semua data tersimpan di SQLite lokal HP. Tidak butuh internet, tidak tergantung server, dan aman jika aplikasi tertutup paksa. |
| **Cepat Saat Warkop Ramai** | Denah 18 meja 1-layar, bagian **Sering dipesan** (6 menu terlaris 1-tap), nominal uang cepat, dan tombol minimal `48dp`. |
| **Cocok dengan Buku Shift Warkop** | Laporan **Shift Pagi (`07:00 - 19:00`)** & **Shift Malam (`19:00 - 07:00`)** lengkap dengan tabel **1. KAS DAN TRANSAKSI** siap kirim ke WhatsApp pemilik. |
| **Inventaris & Keuangan Terpisah Rapi** | Stok produk jualan, inventaris alat pakai (gelas/kompor/gas), kas keluar/belanja, dan kasbon pelanggan tercatat terpisah tanpa mengacaukan omzet. |

---

## Fitur Utama

### 1. Kasir, Denah 18 Meja, & Pemesanan Cepat
- **Denah 18 Meja (3x6) + Bawa Pulang:** Pantau meja kosong vs terisi secara langsung, tambah **Pesanan Baru** sebelum pelanggan memilih meja, atau kelola daftar **Tanpa Meja / Bawa Pulang**. Pesanan kosong yang batal tidak meninggalkan nota `Rp 0`.
- **Menu "Sering Dipesan" (1-Tap):** Otomatis menampilkan hingga 6 menu paling laku di posisi teratas layar pesanan agar kasir cukup 1 tap saat ramai tanpa geser kategori.
- **Fleksibel di Meja:** Pindah meja kapan saja, **Gabung Meja** saat rombongan bergabung, tandai sebagian/semua porsi sebagai **Gratis (`Rp 0`)**, dan simpan catatan pelanggan secara otomatis ke SQLite.

### 2. Pembayaran Tunai, QRIS, Split Bill, Kasbon, & Struk
- **Tunai & QRIS:** Pilihan nominal cepat (`Uang Pas`, `10rb`, `20rb`, `50rb`, `100rb`) dengan hitung kembalian otomatis, atau **QRIS** sekali tap.
- **Bayar Terpisah (Split Bill):** Bayar sebagian item terlebih dahulu sementara sisa pesanan meja tetap aktif.
- **Kasbon / Utang Pelanggan:** Bebaskan meja pelanggan langganan dengan status **Kasbon** (nama + catatan) tanpa masuk omzet/laci hari ini, sementara stok barang tetap berkurang. Cicilan atau pelunasan via **Tunai** maupun **QRIS** di hari lain otomatis masuk ke saldo laci/QRIS pada shift saat dibayar.
- **Struk Digital:** Menampilkan metode pembayaran dan nama warkop kustom, bisa **Edit** atau **Hapus** transaksi selesai (dengan penanda **Diedit**), serta dibagikan sebagai **gambar PNG** atau **teks** ke WhatsApp.

### 3. Laporan Shift, Tabel 1. Kas dan Transaksi, & Ekspor PDF/CSV
- **Laporan Per Shift, 7 Hari, & Bulanan:** Otomatis membagi **Shift Pagi (`07:00 - 19:00`)** dan **Shift Malam (`19:00 - 07:00` lintas tengah malam)**, lengkap dengan pintasan `Shift Sekarang`, `Shift Lalu`, dan kalender tanggal.
- **1. KAS DAN TRANSAKSI & Tutup Shift:** Ringkasan 6 kolom siap cek saat pergantian shift:
  - **Kas awal** (otomatis meneruskan sisa laci shift sebelumnya, bisa diedit)
  - **Kas akhir** (ketik angka langsung atau hitung lewat pecahan `100rb` sampai koin)
  - **Transaksi non-tunai / QRIS** (terisi dari QRIS kasir, bisa disesuaikan nominal aktual dan otomatis masuk ke **Penjualan shift**)
  - **Penjualan shift** (`Tunai + Non-tunai/QRIS`)
  - **Selisih kas** (`Kas akhir - Kas awal`) disertai cek silang terhadap hitungan sistem
  - **Jumlah Setoran** (dengan pintasan 1-tap `Setor selisih` dan info sisa kas untuk shift berikutnya)
- **Kirim WhatsApp & Ekspor:** Kirim ringkasan tutup shift langsung ke WhatsApp pemilik, atau ekspor laporan lengkap ke **PDF** (termasuk tabel cetak `1. KAS DAN TRANSAKSI`) dan **CSV (Excel)**.

### 4. Katalog Stok, Inventaris Alat Pakai, & Saldo Kasir
- **Katalog Produk & Stok Otomatis:** Harga integer rupiah, stok otomatis berkurang saat masuk pesanan dan kembali saat dibatalkan/dikurangi, modal atur stok cepat (`+5`, `+10`, `+20`), filter kategori, dan filter **Stok Menipis (`<= 5`)**.
- **Inventaris Alat & Barang Pakai (Terpisah dari Kasir):** Catat peralatan operasional yang tidak dijual (gelas, sendok, panci, kompor, tabung gas) beserta satuan fleksibel, tombol cepat `+`/`-` dengan opsi urungkan, **batas hampir habis**, dan layar **Riwayat Alat** lintas barang untuk melacak alat pecah atau hilang.
- **Saldo Kasir (`+`/`-`) & Catatan Belanja Warkop:** Tambah atau kurangi saldo **Laci Tunai** dan **QRIS** (modal awal, ambil uang, setor, koreksi) serta catat pengeluaran harian (es batu, kopi, gas, galon, listrik) terpisah dari omzet penjualan.

### 5. Cadangan Data & Mode Malam
- **Cadangan & Pemulihan 1 File (`.json`):** Ekspor seluruh database ke Google Drive atau WhatsApp lewat share sheet, pulihkan secara atomik dalam satu transaksi, dilengkapi pengingat ringan jika sudah 7 hari belum mencadangkan data.
- **Mode Terang & Mode Malam:** Mengikuti tema sistem atau diubah manual 1-tap di header beranda sesuai [NotaKu Design Guide](docs/DESIGN.md), dengan tampilan struk tetap putih bersih.

---

## Alur Operasional Harian

```mermaid
flowchart LR
  A["Buka Shift - Kas awal otomatis"] --> B["Pilih Meja / Bawa Pulang - 1-tap Sering Dipesan"]
  B --> C{"Metode Bayar"}
  C -->|Tunai / QRIS / Split| D["Lunas & Bagikan Struk"]
  C -->|Langganan| E["Catat Kasbon - Cicil Nanti"]
  D --> F["Tutup Shift - 1. Kas dan Transaksi"]
  E --> F
  F --> G["Kirim WA Pemilik / Ekspor PDF & CSV"]
```

---

## Teknologi

| Lapisan | Paket / Teknologi |
| :--- | :--- |
| Framework & Navigasi | React Native `0.88`, Expo `SDK 58`, Expo Router |
| Bahasa & Tipe | TypeScript (`strict`, `tsc --noEmit`) |
| Database Lokal | `expo-sqlite` (migrasi skema otomatis `v1` sampai `v13`, integer rupiah) |
| Ekspor & Berbagi | `expo-print` (PDF), `expo-file-system` (CSV/JSON), `expo-sharing`, `react-native-view-shot` (PNG) |
| Pengujian | `node:test` + `node:sqlite` (30 unit test end-to-end lapisan data & laporan) |
| CI/CD Release | GitHub Actions (`release-apk.yml`) & EAS Build |

---

## Menjalankan Proyek

Pastikan **Node.js `v24`** (atau sesuai versi proyek) sudah terpasang:

```bash
npm install
npx expo start
```

Scan QR Code dari aplikasi **Expo Go** di HP Android. Jika HP dan komputer berbeda jaringan Wi-Fi, gunakan mode tunnel:

```bash
npx expo start --tunnel
```

---

## Pemeriksaan dan Unit Test

```bash
npm test          # 30 unit test (migrasi v1-v13, stok, menu sering dipesan, inventaris alat, belanja & saldo kasir, tabel kas & tutup shift + QRIS + setoran, kasbon, PDF/CSV, backup/restore, split bill, gabung meja, item gratis, tema gelap)
npm run typecheck # Pemeriksaan tipe TypeScript (tsc --noEmit)
npm run doctor    # Validasi kesehatan konfigurasi Expo SDK 58 (20/20 checks)
```

---

## Build & Unduh APK Android

### 1. Unduh Langsung (Pengguna)
Buka halaman [GitHub Releases](https://github.com/rexkarbu/notaku/releases/latest), unduh file `notaku-v*-release.apk`, lalu pasang langsung di HP Android.

### 2. Build Otomatis via GitHub Actions
Workflow [Build Android Release APK](.github/workflows/release-apk.yml) otomatis membangun APK release dan melampirkannya ke GitHub Releases:
- **Otomatis:** push tag versi baru (contoh: `git tag -a v1.0.15 -m "Release v1.0.15" && git push origin v1.0.15`)
- **Manual:** buka tab **Actions -> Build Android Release APK -> Run workflow**

### 3. Build via EAS Build
```bash
npx eas-cli login
npm run build:apk
```

---

## Struktur Folder

<details>
<summary>Lihat struktur lengkap proyek <code>Notaku/</code></summary>

```text
Notaku/
├── app.json
├── eas.json
├── package.json
├── tsconfig.json
├── assets/
├── docs/
│   ├── PRD.md
│   └── DESIGN.md
├── src/
│   ├── app/                      # Rute layar Expo Router
│   │   ├── _layout.tsx           # Font Plus Jakarta Sans & inisialisasi SQLite
│   │   ├── index.tsx             # Beranda: denah 18 meja, Bawa Pulang & Kasbon
│   │   ├── backup.tsx            # Cadangan & pemulihan data (JSON)
│   │   ├── equipment/
│   │   │   ├── index.tsx         # Daftar inventaris alat & barang pakai
│   │   │   ├── form.tsx          # Form tambah/ubah/hapus alat & riwayat stok
│   │   │   └── history.tsx       # Riwayat semua perubahan alat lintas barang
│   │   ├── expenses/
│   │   │   ├── index.tsx         # Saldo kasir (+ / - Tunai & QRIS) & belanja harian
│   │   │   └── form.tsx          # Form tambah/ubah/hapus pengeluaran harian
│   │   ├── kasbon/
│   │   │   └── index.tsx         # Daftar kasbon pelanggan, cicilan & pelunasan
│   │   ├── orders/
│   │   │   ├── [id].tsx          # Layar pesanan, Sering Dipesan (1-tap) & rincian
│   │   │   ├── edit-paid.tsx     # Edit transaksi lunas (item, meja, catatan, bayar)
│   │   │   ├── pay.tsx           # Pembayaran Tunai, QRIS, Split Bill, & Kasbon
│   │   │   ├── receipt.tsx       # Struk digital, edit/hapus, & bagikan PNG/teks
│   │   │   └── takeaway.tsx      # Daftar pesanan Bawa Pulang aktif
│   │   ├── products/
│   │   │   ├── index.tsx         # Katalog produk, filter kategori & Stok Menipis
│   │   │   └── form.tsx          # Form tambah/ubah/hapus produk & stok
│   │   └── reports/
│   │       ├── index.tsx         # Laporan Per Shift, 7 Hari, Bulanan & PDF/CSV
│   │       └── close-shift.tsx   # 1. Kas dan Transaksi, pecahan uang, setoran & WA
│   ├── components/               # Modal & komponen UI (KasTransaksiTable, KasbonPayModal, dll.)
│   ├── constants/                # Palet terang/gelap, tipografi, spacing, radius & ukuran
│   ├── context/ThemeContext.tsx  # State & persistensi Mode Terang / Mode Malam
│   ├── db/                       # Koneksi SQLite, migrasi v1-v13, seed & backup/restore
│   ├── repositories/             # Lapisan CRUD & query SQLite terpisah dari UI
│   ├── types/database.ts         # Tipe domain TypeScript
│   └── utils/                    # Format rupiah/shift, ekspor PDF/CSV, tutup shift, haptic
└── tests/
    └── database.test.mjs         # 30 unit test SQLite (node:test + node:sqlite)
```

</details>

---

## Dokumentasi Terkait

- [PRD NotaKu](docs/PRD.md)
- [NotaKu Design Guide](docs/DESIGN.md)
