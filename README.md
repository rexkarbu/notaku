# NotaKu

Aplikasi kasir Android offline-first untuk satu warkop (18 meja, Tunai dan QRIS). Dibangun dengan React Native, Expo (SDK 58), TypeScript, Expo Router, dan `expo-sqlite`.

## Fitur Utama

- **Denah 18 Meja, Pesanan Baru, dan Tanpa Meja / Bawa Pulang:** Grid 3x6 untuk Meja 1 sampai 18 ditambah tombol **Pesanan Baru** untuk mencatat pesanan sebelum pelanggan menentukan meja, serta daftar **Tanpa Meja / Bawa Pulang**. Meja atau pesanan kosong yang batal dipesan tidak meninggalkan transaksi `Rp 0`.
- **Pemesanan Cepat, Pindah Meja, Gabung Meja, & Item Gratis:** Tambah item dari katalog dengan sekali tap disertai umpan balik haptic ringan, ubah jumlah dengan stepper, pilih atau pindahkan meja kapan saja selama pesanan masih aktif, gabung dua pesanan aktif saat rombongan menggabungkan meja, tandai satu atau beberapa porsi item sebagai **Gratis (`Rp 0`)** agar tetap tercatat tanpa menambah tagihan, tambah catatan pelanggan, dan batalkan pesanan dengan dialog konfirmasi. Perubahan disimpan langsung ke SQLite agar aman jika aplikasi tertutup paksa.
- **Pembayaran Tunai / QRIS, Bayar Terpisah (Split Bill), dan Struk:** Pilihan **Tunai** (nominal cepat `Uang Pas`, `10rb`, `20rb`, `50rb`, `100rb` dan hitung kembalian otomatis) atau **QRIS** (nominal pas sekali tap), serta tab **Bayar Terpisah** untuk membayar sebagian item sementara sisa tagihan meja tetap aktif. Struk menampilkan metode pembayaran, nama warkop yang dapat diatur, mendukung **Edit Pesanan** maupun **Hapus** pesanan selesai dengan penanda **Diedit**, dan bisa dibagikan sebagai gambar PNG atau teks melalui share sheet Android.
- **Katalog Produk & Stok Inventaris:** Tambah, ubah, dan hapus produk (harga disimpan sebagai integer rupiah), pelacakan stok wajib per barang (otomatis berkurang saat masuk pesanan, kembali saat dikurangi/dibatalkan/dihapus, dan tersesuaikan saat edit transaksi lunas), modal atur stok cepat (`+5`, `+10`, `+20`, `-1`/`+1`), filter **Stok Menipis** (`<= 5`), pencarian produk, filter kategori (`Kopi`, `Minuman Lain`, `Makanan`, `Rokok`, `Lainnya`), serta seed 12 produk contoh saat inisialisasi awal.
- **Inventaris Alat & Barang Pakai (Terpisah dari Kasir):** Catat barang atau peralatan operasional warkop yang tidak dijual ke pelanggan (seperti gelas kopi, sendok, panci, kompor, tabung gas, perlengkapan kebersihan) pada layar khusus **Inventaris Alat**. Stok tidak berubah otomatis oleh transaksi kasir, mendukung tambah (`+`) dan kurang (`-`) cepat maupun via modal beserta alasan dan riwayat perubahan (`equipment_logs`), kategori, serta satuan fleksibel (`pcs`, `buah`, `tabung`, `galon`, `pack`, atau kustom).
- **Laporan Per Shift, 7 Hari, dan Bulanan:** Tab laporan **Per Shift** terbagi menjadi **Shift Pagi (`07:00 - 19:00`)** dan **Shift Malam (`19:00 - 07:00` lintas tengah malam)** beserta pintasan `Shift Sekarang`, `Shift Lalu`, atau pilih tanggal, ditambah tab **7 Hari** dan **Bulanan**. Menampilkan total omzet (hanya pesanan `paid`), rincian terpisah **Tunai (laci)** vs **QRIS (rekening)**, rincian per hari operasional yang bisa ditap ke detail shift, produk terlaris, pesanan `active` yang belum dibayar, dan pratinjau ulang struk.
- **Mode Malam (Tema Gelap):** Mengikuti tema sistem perangkat atau diubah manual sekali tap lewat tombol di header layar utama (tersimpan persisten) menggunakan palet gelap sesuai `docs/DESIGN.md` dengan kartu struk tetap putih.

## Struktur Folder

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
│   ├── app/                  # Rute layar Expo Router
│   │   ├── _layout.tsx       # Font Plus Jakarta Sans & inisialisasi SQLite
│   │   ├── index.tsx         # Layar utama: denah 18 meja & Bawa Pulang
│   │   ├── equipment/
│   │   │   ├── index.tsx     # Daftar inventaris alat & barang pakai (terpisah dari kasir)
│   │   │   └── form.tsx      # Form tambah/ubah/hapus alat & riwayat penyesuaian stok
│   │   ├── orders/
│   │   │   ├── [id].tsx      # Layar pesanan & rincian item
│   │   │   ├── edit-paid.tsx # Edit item, meja, catatan, dan pembayaran pesanan selesai
│   │   │   ├── pay.tsx       # Layar pembayaran Tunai & QRIS
│   │   │   ├── receipt.tsx   # Layar struk, hapus/edit transaksi selesai, & bagikan
│   │   │   └── takeaway.tsx  # Daftar pesanan Bawa Pulang aktif
│   │   ├── products/
│   │   │   ├── index.tsx     # Daftar katalog produk
│   │   │   └── form.tsx      # Form tambah/ubah/hapus produk
│   │   └── reports/
│   │       └── index.tsx     # Layar laporan per shift, 7 hari, dan bulanan
│   ├── components/           # ConfirmDialog, DatePickerModal, EquipmentAdjustModal, FreeQuantityModal, MergeOrderModal, StockAdjustModal & TablePickerModal
│   ├── constants/            # Palet terang/gelap, tipografi, jarak, radius, dan ukuran
│   ├── context/ThemeContext.tsx # State & persistensi Mode Terang / Mode Malam
│   ├── db/                   # Koneksi SQLite, skema migrasi, dan seed produk
│   ├── repositories/         # Lapisan CRUD & query SQLite terpisah dari UI
│   ├── types/database.ts     # Tipe domain TypeScript
│   └── utils/                # Format rupiah/tanggal, pengaturan, haptic, error
└── tests/
    └── database.test.mjs     # Unit test SQLite (node:test + node:sqlite)
```

## Menjalankan Proyek

Pastikan Node.js terpasang (`v24` atau sesuai versi proyek), lalu instal dependensi:

```bash
npm install
```

Jalankan server pengembangan Expo untuk uji coba di HP Android via aplikasi **Expo Go**:

```bash
npx expo start
```

Jika HP dan komputer berada di jaringan yang berbeda, gunakan mode tunnel:

```bash
npx expo start --tunnel
```

## Pemeriksaan dan Unit Test

```bash
npm test          # Menjalankan 20 unit test (schema, migrasi, stok produk, inventaris alat terpisah, Tunai/QRIS, split bill, gabung meja, item gratis, edit/hapus transaksi lunas, laporan shift & periode, tema gelap)
npm run typecheck # Pemeriksaan tipe TypeScript (tsc --noEmit)
npm run doctor    # Validasi konfigurasi Expo SDK 58 (expo-doctor)
```

## Build APK Android

### 1. Lewat GitHub Actions (Otomatis ke GitHub Releases)

Workflow [Build Android Release APK](.github/workflows/release-apk.yml) membangun `app-release.apk` di runner Linux dan melampirkannya ke **GitHub Releases**:

- Otomatis saat push tag `v*` (contoh: `git tag v1.0.0 && git push origin v1.0.0`)
- Atau manual lewat tab **Actions -> Build Android Release APK -> Run workflow**

### 2. Lewat EAS Build

Profil `preview` di `eas.json` juga sudah dikonfigurasi untuk menghasilkan file `.apk`:

```bash
npx eas-cli login
npm run build:apk
```

## Dokumentasi

- [PRD NotaKu](docs/PRD.md)
- [NotaKu Design Guide](docs/DESIGN.md)
