# NotaKu

Aplikasi kasir Android offline-first untuk satu warkop (18 meja, Tunai dan QRIS). Dibangun dengan React Native, Expo (SDK 58), TypeScript, Expo Router, dan `expo-sqlite`.

## Fitur Utama

- **Denah 18 Meja, Pesanan Baru, dan Tanpa Meja / Bawa Pulang:** Grid 3x6 untuk Meja 1 sampai 18 ditambah tombol **Pesanan Baru** untuk mencatat pesanan sebelum pelanggan menentukan meja, serta daftar **Tanpa Meja / Bawa Pulang**. Meja atau pesanan kosong yang batal dipesan tidak meninggalkan transaksi `Rp 0`.
- **Pemesanan Cepat, Menu Sering Dipesan, Pindah Meja, Gabung Meja, & Item Gratis:** Tambah item dari katalog dengan sekali tap disertai umpan balik haptic ringan, bagian otomatis **Sering dipesan** (hingga 6 menu paling laku di posisi teratas untuk 1-tap saat warkop ramai tanpa geser kategori), ubah jumlah dengan stepper, pilih atau pindahkan meja kapan saja selama pesanan masih aktif, gabung dua pesanan aktif saat rombongan menggabungkan meja, tandai satu atau beberapa porsi item sebagai **Gratis (`Rp 0`)** agar tetap tercatat tanpa menambah tagihan, tambah catatan pelanggan, dan batalkan pesanan dengan dialog konfirmasi. Perubahan disimpan langsung ke SQLite agar aman jika aplikasi tertutup paksa.
- **Pembayaran Tunai / QRIS, Bayar Terpisah (Split Bill), Kasbon, dan Struk:** Pilihan **Tunai** (nominal cepat `Uang Pas`, `10rb`, `20rb`, `50rb`, `100rb` dan hitung kembalian otomatis), **QRIS** (nominal pas sekali tap), atau **Kasbon** (bebaskan meja atas nama pelanggan + catatan tanpa masuk laci hari ini), serta tab **Bayar Terpisah** untuk membayar sebagian item sementara sisa tagihan meja tetap aktif. Struk menampilkan metode pembayaran, nama warkop yang dapat diatur, mendukung **Edit Pesanan** maupun **Hapus** pesanan selesai dengan penanda **Diedit**, dan bisa dibagikan sebagai gambar PNG atau teks melalui share sheet Android.
- **Kasbon / Utang Pelanggan:** Meja pelanggan langganan yang bayar nanti bisa langsung dibebaskan lewat opsi **Kasbon** di layar bayar, tercatat terpisah dari omzet & laci hari ini (stok produk tetap berkurang karena sudah dikonsumsi). Di layar **Kasbon Pelanggan**, pemilik bisa melihat total piutang belum lunas, tambah kasbon manual, mencari nama/catatan, dan mencatat cicilan atau pelunasan lewat **Tunai** (masuk laci hari bayar) maupun **QRIS** (masuk saldo QRIS hari bayar) beserta riwayat cicilannya.
- **Katalog Produk & Stok Inventaris:** Tambah, ubah, dan hapus produk (harga disimpan sebagai integer rupiah), pelacakan stok wajib per barang (otomatis berkurang saat masuk pesanan, kembali saat dikurangi/dibatalkan/dihapus, dan tersesuaikan saat edit transaksi lunas), modal atur stok cepat (`+5`, `+10`, `+20`, `-1`/`+1`), filter **Stok Menipis** (`<= 5`), pencarian produk, filter kategori (`Kopi`, `Minuman Lain`, `Makanan`, `Rokok`, `Lainnya`), serta seed 12 produk contoh saat inisialisasi awal.
- **Inventaris Alat & Barang Pakai (Terpisah dari Kasir):** Catat barang atau peralatan operasional warkop yang tidak dijual ke pelanggan (seperti gelas kopi, sendok, panci, kompor, tabung gas, perlengkapan kebersihan) pada layar khusus **Inventaris Alat**. Stok tidak berubah otomatis oleh transaksi kasir, mendukung tambah (`+`) dan kurang (`-`) cepat maupun via modal beserta alasan dan riwayat perubahan (`equipment_logs`), serta kategori, satuan fleksibel (`pcs`, `buah`, `tabung`, `galon`, `pack`, atau kustom), dan layar **Riwayat Alat** yang menampilkan semua perubahan lintas barang (filter Hari ini, 7 hari, Semua dan Tambah/Kurang) untuk melacak alat pecah atau hilang. Tiap alat punya **batas hampir habis** (isi 0 untuk menonaktifkan) yang memunculkan tanda **Hampir habis** dan filter khusus di daftar.
- **Laporan Per Shift, 7 Hari, dan Bulanan (+ Ekspor PDF/CSV & 1. Kas dan Transaksi):** Tab laporan **Per Shift** terbagi menjadi **Shift Pagi (`07:00 - 19:00`)** dan **Shift Malam (`19:00 - 07:00` lintas tengah malam)** beserta pintasan `Shift Sekarang`, `Shift Lalu`, atau pilih tanggal, ditambah tab **7 Hari** dan **Bulanan**. Menampilkan tabel **1. KAS DAN TRANSAKSI** (*Kas awal* otomatis meneruskan sisa kas shift lalu, *Kas akhir* bisa diisi langsung atau lewat pecahan `100rb` sampai koin, *Transaksi non-tunai*, *Penjualan shift*, *Selisih kas = Kas akhir - Kas awal* beserta cek hitungan sistem, dan *Jumlah Setoran* beserta sisa laci) siap kirim ke WhatsApp pemilik maupun tercetak di ekspor **PDF** dan **CSV**, serta rincian omzet Tunai vs QRIS, produk terlaris, pesanan aktif belum dibayar, dan pratinjau ulang struk.
- **Saldo Kasir (`+` / `-`) & Catatan Belanja Warkop:** Tambah (`+`) maupun kurangi (`-`) saldo **Laci Tunai** maupun **QRIS / Rekening** (misalnya modal awal laci, tambah uang kembalian, setor ke pemilik, tarik saldo QRIS, koreksi saldo) serta catat pengeluaran harian (beli kopi, es batu, galon, gas 3kg, token listrik) pada layar **Saldo & Kas Kasir** (tab **Saldo** di bar bawah layar utama) maupun langsung dari layar **Laporan**, sehingga perhitungan **Saldo laci tunai** dan **Saldo QRIS** tetap akurat tanpa terhitung sebagai omzet penjualan.
- **Cadangan & Pemulihan Data:** Layar **Cadangan Data** (ikon awan di header layar utama) membuat satu file `.json` berisi produk, pesanan, laporan, kas keluar, modal laci, inventaris alat, dan nama warkop, lalu dibagikan lewat share sheet ke Google Drive atau WhatsApp. Pulihkan dengan memilih file tersebut; semua data diganti dalam satu transaksi (gagal berarti data lama tidak berubah) dan menolak file dari versi aplikasi yang lebih baru. Menampilkan waktu cadangan terakhir dan penanda ringan jika sudah 7 hari atau lebih belum mencadangkan data.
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
│   │   ├── backup.tsx        # Cadangan dan pemulihan data (file JSON)
│   │   ├── equipment/
│   │   │   ├── index.tsx     # Daftar inventaris alat & barang pakai (terpisah dari kasir)
│   │   │   ├── form.tsx      # Form tambah/ubah/hapus alat & riwayat penyesuaian stok
│   │   │   └── history.tsx   # Riwayat semua perubahan alat (hari ini, 7 hari, semua)
│   │   ├── expenses/
│   │   │   ├── index.tsx     # Saldo kasir (+ / - Laci Tunai & QRIS) & catatan belanja harian
│   │   │   └── form.tsx      # Form tambah/ubah/hapus catatan pengeluaran harian
│   │   ├── kasbon/
│   │   │   └── index.tsx     # Daftar kasbon/utang pelanggan, cicilan & pelunasan Tunai/QRIS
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
│   │       ├── index.tsx     # Layar laporan per shift, 7 hari, bulanan & ekspor PDF/CSV
│   │       └── close-shift.tsx # Layar tutup shift, hitung pecahan uang fisik & kirim WA
│   ├── components/           # CashDepositModal, ConfirmDialog, DatePickerModal, EquipmentAdjustModal, FreeQuantityModal, KasbonPayModal, KasTransaksiTable, MergeOrderModal, StockAdjustModal & TablePickerModal
│   ├── constants/            # Palet terang/gelap, tipografi, jarak, radius, dan ukuran
│   ├── context/ThemeContext.tsx # State & persistensi Mode Terang / Mode Malam
│   ├── db/                   # Koneksi SQLite, skema migrasi, dan seed produk
│   ├── repositories/         # Lapisan CRUD & query SQLite terpisah dari UI
│   ├── types/database.ts     # Tipe domain TypeScript
│   └── utils/                # Format rupiah/tanggal, ekspor laporan PDF/CSV, pengaturan, haptic, error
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
npm test          # Menjalankan 30 unit test (schema, migrasi, stok produk, menu sering dipesan, inventaris alat terpisah, kas keluar & tambah/kurangi saldo laci/QRIS, ekspor laporan PDF/CSV, tabel kas dan transaksi + tutup shift & setoran, kasbon/utang pelanggan, cadangan data & pengingat, Tunai/QRIS, split bill, gabung meja, item gratis, edit/hapus transaksi lunas, laporan shift & periode, tema gelap)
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
