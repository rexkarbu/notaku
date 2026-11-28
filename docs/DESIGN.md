# NotaKu Design Guide

Panduan tampilan untuk aplikasi kasir NotaKu (Android, satu warkop, 18 meja, tunai).
Dokumen ini ditujukan untuk dibaca pemilik proyek dan AI coding. Tempel bagian "Token" dan "Aturan Wajib" ke prompt atau file aturan proyek.

---

## 1. Prinsip

1. **Dipakai cepat, dengan satu tangan, sambil berdiri.** Semua aksi utama harus terjangkau ibu jari dan sekali tap.
2. **Terbaca dari jarak lengan, di tengah keramaian.** Angka besar, kontras tinggi, tidak ada teks kecil untuk informasi penting.
3. **Status dibaca dari warna dan teks sekaligus.** Jangan mengandalkan warna saja.
4. **Tenang di sekitar satu hal.** Elemen yang paling menonjol adalah denah meja dan total harga. Sisanya sederhana dan datar.
5. **Bahasa sehari-hari warkop.** Singkat, jelas, Bahasa Indonesia.

Karakter visual: papan enamel dan gelas kopi. Biru tinta yang tegas, kuning kopi sebagai penanda "ada pesanan", permukaan datar tanpa bayangan berlebihan.

---

## 2. Token

### 2.1 Warna

| Nama   | Hex       | Pemakaian                                      |
| ------ | --------- | ---------------------------------------------- |
| Tinta  | `#1B3A5C` | Warna utama: header, tombol utama, teks judul  |
| Kopi   | `#E8A91D` | Penanda meja berisi, badge pesanan aktif       |
| Kertas | `#F3F5F6` | Latar layar                                    |
| Putih  | `#FFFFFF` | Kartu, input, kotak meja kosong                |
| Arang  | `#17222D` | Teks utama                                     |
| Abu    | `#5F6B76` | Teks pendukung, label sekunder                 |
| Garis  | `#D5DBE0` | Border dan pemisah                             |
| Lunas  | `#1F7A4D` | Status lunas, tombol konfirmasi bayar          |
| Batal  | `#B3392F` | Status batal, aksi berbahaya (hapus, batalkan) |

Aturan:

- Teks di atas Kopi memakai **Arang**, bukan putih (kontras putih di atas kuning terlalu rendah).
- Teks di atas Tinta, Lunas, dan Batal memakai **Putih**.
- Rasio kontras teks minimal 4.5:1 (teks besar minimal 3:1).
- Jangan menambah warna baru tanpa alasan. Tidak ada gradasi sebagai dekorasi.

### 2.2 Tipografi

Satu keluarga huruf: **Plus Jakarta Sans** (Google Fonts, dibuat untuk Bahasa Indonesia dan sangat terbaca di layar kecil). Gunakan paket `@expo-google-fonts/plus-jakarta-sans`.

| Peran                             | Ukuran / line height | Berat |
| --------------------------------- | -------------------- | ----- |
| Total harga (besar)               | 32 / 40              | 800   |
| Judul layar                       | 22 / 28              | 700   |
| Judul bagian, nama meja           | 18 / 24              | 700   |
| Isi, nama produk                  | 16 / 22              | 500   |
| Pendukung, label                  | 14 / 20              | 500   |
| Caption (minimum, jarang dipakai) | 12 / 16              | 500   |

Aturan:

- Semua angka harga memakai **tabular numerals** (`fontVariant: ['tabular-nums']`) supaya digit sejajar saat berubah.
- Format harga selalu `Rp 15.000` (titik pemisah ribuan, spasi setelah "Rp", tanpa desimal).
- Teks isi tidak boleh lebih kecil dari 14.
- Hindari huruf kapital semua untuk label. Pakai huruf kapital biasa (sentence case).
- Struk di layar memakai font monospace sistem agar kolom item dan harga sejajar.

### 2.3 Jarak dan bentuk

- Grid jarak **4**: pakai 4, 8, 12, 16, 24, 32.
- Padding layar: 16 horizontal.
- Radius: kotak meja dan kartu **12**, tombol **12**, input **10**, chip kategori **999** (bulat penuh).
- Border: 1 px `Garis`. Bayangan hanya pada tombol melayang (FAB) dan sheet yang muncul dari bawah.
- Ikon: gaya outline, garis 2 px, ukuran 24 (ikon di dalam tombol), 20 (inline).

### 2.4 Ukuran sentuh

- Target sentuh minimum **48 x 48 dp**.
- Tombol aksi utama (Bayar, Simpan Pesanan): tinggi **56**, lebar penuh, di **bagian bawah layar** agar terjangkau ibu jari.
- Jarak antar target sentuh minimal 8.
- Aksi berbahaya (hapus, batalkan) tidak boleh bersebelahan langsung dengan aksi utama.

---

## 3. Layar

Semua tata letak di bawah menyasar lebar sekitar 360 dp.

### 3.1 Denah meja (layar utama)

```
+--------------------------------+
| NotaKu                  [Laporan] [Menu]
+--------------------------------+
| Aktif: 5 meja   Rp 187.000     |
+--------------------------------+
| [ 1 ] [ 2 ] [ 3 ]              |
| [ 4 ] [ 5 ] [ 6 ]              |
| [ 7 ] [ 8 ] [ 9 ]              |
| [10 ] [11 ] [12 ]              |
| [13 ] [14 ] [15 ]              |
| [16 ] [17 ] [18 ]              |
+--------------------------------+
| [ Bawa Pulang (2 pesanan)    ] |
+--------------------------------+
```

- Grid **3 kolom x 6 baris**. Kotak meja berbentuk hampir persegi dan mengisi lebar layar secara merata.
- **Meja kosong**: latar Putih, border Garis, nomor meja Arang.
- **Meja berisi**: latar Kopi, nomor meja Arang tebal, di bawahnya total sementara (`Rp 32.000`) dan jumlah item. Tidak perlu ikon tambahan.
- Kotak **Bawa Pulang** ada di bawah grid, lebar penuh, tinggi 56, dengan jumlah pesanan aktif.
- Ringkasan di atas grid menampilkan jumlah meja aktif dan total belum dibayar.
- Tap meja kosong membuka katalog untuk pesanan baru. Tap meja berisi membuka pesanannya.

### 3.2 Layar pesanan

```
+--------------------------------+
| < Meja 5               [Batalkan]
+--------------------------------+
| [Semua][Kopi][Minuman][Makanan]|
| [Cari produk...              ] |
+--------------------------------+
| Kopi Hitam            Rp 4.000 |
| Es Teh                Rp 3.000 |
| ...                            |
+--------------------------------+
| 3 item              Rp 11.000  |
| [ Lihat Pesanan ]              |
+--------------------------------+
```

- Daftar produk: satu baris per produk, tinggi minimal 56. Tap baris menambah 1. Jika sudah ada di pesanan, tampil stepper `- 2 +` di sisi kanan.
- Produk habis: teks Abu, label "Habis", tidak bisa ditap.
- Bar bawah menetap (selalu terlihat) berisi jumlah item dan total, dengan tombol **Lihat Pesanan**.
- Layar rincian pesanan: daftar item dengan stepper, kolom catatan, total besar (32), tombol **Bayar** (utama) dan **Simpan Pesanan** (sekunder).
- **Batalkan** berada di pojok atas, berwarna Batal, dan selalu meminta konfirmasi.

### 3.3 Pembayaran

```
+--------------------------------+
| < Bayar - Meja 5               |
+--------------------------------+
| Total                          |
| Rp 11.000                      |
|                                |
| Uang diterima                  |
| [ Rp 20.000                  ] |
| [Uang Pas][10rb][20rb][50rb][100rb]
|                                |
| Kembalian                      |
| Rp 9.000                       |
+--------------------------------+
| [ Konfirmasi Bayar ]           |
+--------------------------------+
```

- Total dan kembalian memakai ukuran 32, berat 800. Kembalian berwarna Lunas jika cukup, Batal jika kurang (dengan teks "Uang kurang Rp x").
- Input uang memakai keypad angka. Tombol nominal cepat berbentuk chip berukuran minimal 48.
- Tombol **Konfirmasi Bayar** berwarna Lunas, nonaktif (abu) selama uang kurang.

### 3.4 Struk

- Latar Putih, font monospace, lebar maksimal 320, rata kiri untuk nama item dan rata kanan untuk harga.
- Urutan: nama warkop, tanggal dan jam, meja, garis pemisah putus-putus, daftar item, total, uang diterima, kembalian, ucapan terima kasih.
- Tombol di bawah: **Bagikan** (utama) dan **Selesai** (sekunder).

### 3.5 Katalog produk

- Daftar produk sama dengan layar pesanan, tetapi tap membuka form ubah. Tombol tambah melayang di kanan bawah (FAB, 56, warna Tinta).
- Form: nama, harga (keypad angka), kategori (chip), switch Tersedia. Tombol **Simpan** di bawah. **Hapus produk** di bagian paling bawah dengan warna Batal.

### 3.6 Laporan

- Pemilih tanggal sebagai chip: Hari ini, Kemarin, Pilih tanggal.
- Tiga angka utama dalam kartu: Total penjualan (besar), Jumlah transaksi, dan Belum dibayar.
- Di bawahnya: produk terlaris (daftar dengan jumlah terjual), lalu daftar transaksi lunas.

---

## 4. Komponen

- **Tombol utama**: latar Tinta, teks Putih, tinggi 56, radius 12. Dalam keadaan tekan, latar menggelap sedikit.
- **Tombol sekunder**: latar Putih, border Tinta 1.5 px, teks Tinta.
- **Tombol berbahaya**: teks dan border Batal, latar Putih. Hanya berlatar penuh Batal di dalam dialog konfirmasi.
- **Tombol konfirmasi bayar**: latar Lunas, teks Putih.
- **Chip kategori**: tinggi 40, radius bulat. Aktif: latar Tinta, teks Putih. Tidak aktif: latar Putih, border Garis.
- **Stepper jumlah**: tombol `-` dan `+` masing-masing 48 x 48, angka di tengah berat 700.
- **Badge status**: teks dan ikon kecil, bukan hanya warna. Aktif (Kopi), Lunas (Lunas), Batal (Batal).
- **Dialog konfirmasi**: judul singkat, satu kalimat penjelasan, dua tombol. Tombol aksi di kanan, tombol batal di kiri.
- **Toast**: muncul di atas bar bawah selama 2 detik, untuk konfirmasi seperti "Pesanan disimpan".

---

## 5. Interaksi dan gerak

- Respons tap harus terasa instan. Beri **getaran ringan** (haptic) saat menambah item dan saat pembayaran berhasil.
- Gerak hanya untuk menjawab aksi pengguna: angka total berubah dengan transisi singkat (maksimal 150 ms), sheet muncul dari bawah, dialog muncul.
- **Tidak ada animasi masuk** otomatis pada daftar atau kartu.
- Hormati pengaturan "kurangi gerakan" di Android.
- Setelah aksi penting (simpan, bayar, batal), tampilkan umpan balik jelas (toast atau layar struk). Jangan membiarkan layar diam tanpa respons.

---

## 6. Teks dan bahasa

Gunakan Bahasa Indonesia sehari-hari, huruf kapital kalimat biasa, kata kerja aktif. Nama aksi **sama di seluruh alur**: tombol "Simpan Pesanan" menghasilkan toast "Pesanan disimpan".

| Konteks               | Teks                                                                     |
| --------------------- | ------------------------------------------------------------------------ |
| Tombol bayar          | Bayar                                                                    |
| Konfirmasi pembayaran | Konfirmasi Bayar                                                         |
| Menyimpan pesanan     | Simpan Pesanan                                                           |
| Membatalkan pesanan   | Batalkan Pesanan                                                         |
| Dialog batal          | "Batalkan pesanan Meja 5? Pesanan tidak masuk laporan."                  |
| Dialog hapus produk   | "Hapus Kopi Hitam dari katalog? Riwayat penjualan lama tidak berubah."   |
| Status                | Aktif, Lunas, Dibatalkan                                                 |
| Meja kosong (daftar)  | "Belum ada pesanan. Tap meja untuk mulai."                               |
| Katalog kosong        | "Belum ada produk. Tambah produk pertama."                               |
| Laporan kosong        | "Belum ada penjualan di tanggal ini."                                    |
| Uang kurang           | "Uang kurang Rp 3.000"                                                   |
| Meja sudah terisi     | "Meja 5 masih punya pesanan aktif. Buka pesanannya untuk menambah item." |
| Gagal menyimpan       | "Pesanan belum tersimpan. Coba lagi."                                    |

Pesan error menjelaskan apa yang terjadi dan apa yang bisa dilakukan, tanpa meminta maaf berlebihan dan tanpa istilah teknis.

---

## 7. Aksesibilitas

- Kontras sesuai bagian 2.1.
- Setiap tombol ikon punya label aksesibilitas (`accessibilityLabel`).
- Status tidak hanya dibedakan dengan warna: selalu ada teks atau ikon.
- Dukung pembesaran font sistem sampai 130% tanpa layout rusak. Gunakan tinggi minimum, bukan tinggi tetap, pada baris dan tombol.
- Urutan fokus dan baca mengikuti urutan visual dari atas ke bawah.

---

## 8. Tema gelap (opsional, versi berikutnya)

Warkop sering buka malam. Jika dibuat, gunakan latar `#10171E`, kartu `#1A242E`, teks `#E8EDF1`. Kopi, Lunas, dan Batal dipertahankan, dengan Lunas dan Batal sedikit lebih terang agar kontras terjaga. Struk tetap berlatar putih.

---

## 9. Aturan wajib untuk AI coding

Tempel bagian ini ke prompt atau file aturan proyek:

```
Ikuti NotaKu Design Guide:
- Pusatkan semua warna, ukuran font, jarak, dan radius dalam satu file tema (theme.ts). Jangan menulis nilai warna atau ukuran langsung di komponen.
- Warna: Tinta #1B3A5C, Kopi #E8A91D, Kertas #F3F5F6, Putih #FFFFFF, Arang #17222D, Abu #5F6B76, Garis #D5DBE0, Lunas #1F7A4D, Batal #B3392F.
- Font: Plus Jakarta Sans. Angka harga memakai tabular-nums. Format harga: "Rp 15.000".
- Grid jarak 4. Radius 12 untuk kartu dan tombol. Target sentuh minimal 48dp, tombol utama tinggi 56 dan berada di bawah layar.
- Layar utama: grid 3 kolom x 6 baris untuk 18 meja, ditambah satu kotak lebar penuh "Bawa Pulang". Meja kosong putih, meja berisi warna Kopi dengan total sementara.
- Status selalu memakai teks atau ikon selain warna.
- Tidak ada animasi masuk otomatis. Gerak hanya untuk merespons aksi pengguna. Beri haptic ringan saat menambah item dan saat pembayaran berhasil.
- Semua teks Bahasa Indonesia, huruf kapital kalimat biasa, nama aksi konsisten di seluruh alur.
```
