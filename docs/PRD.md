PRD
Aplikasi kasir Android offline untuk satu warkop.

1. Ringkasan
   NotaKu adalah aplikasi kasir sederhana untuk satu warkop dengan 18 meja. Aplikasi menggantikan buku catatan: pesanan dicatat per meja, bisa ditambah selama pelanggan masih duduk, dibayar di awal atau di akhir, lalu direkap otomatis menjadi laporan penjualan.
2. Masalah
   Saat warkop ramai, mencatat pesanan di buku membingungkan: pesanan tertukar antar meja, total sulit dihitung, dan rekap harian harus dijumlah manual.
3. Tujuan
   • Mencatat pesanan per meja dengan cepat (sekali tap per produk).
   • Menghitung total dan kembalian otomatis.
   • Merekap penjualan harian tanpa hitung manual.
   • Tetap berjalan tanpa internet.
4. Pengguna dan Lingkup
   • Pengguna: satu orang (kasir/pemilik), satu perangkat Android.
   • Satu toko, tanpa akun dan tanpa login pada versi pertama.
   • Pembayaran hanya tunai.
5. Fitur MVP
   5.1 Katalog Produk
   • Tambah, ubah, dan hapus produk: nama, harga, kategori (misalnya Kopi, Minuman Lain, Makanan, Rokok).
   • Tandai produk habis (opsional) agar tidak muncul atau tidak bisa dipilih saat transaksi.
   • Pencarian dan filter per kategori.
   5.2 Layar Utama: Denah Meja
   • Grid 18 kotak meja (Meja 1 sampai Meja 18).
   • Meja kosong tampil polos. Meja yang punya pesanan aktif tampil berwarna dan menampilkan total sementara.
   • Satu kotak tambahan Bawa Pulang untuk pesanan tanpa meja; boleh ada lebih dari satu pesanan aktif sekaligus, dibedakan dengan nama pelanggan.
   • Tap meja kosong untuk membuat pesanan baru. Tap meja terisi untuk membuka pesanannya.
   5.3 Pesanan
   • Pilih produk dari katalog, atur jumlah, lihat total berjalan.
   • Pesanan aktif bisa dibuka lagi dan ditambah atau dikurangi itemnya.
   • Catatan opsional per pesanan (misalnya nama pelanggan, "kopi tanpa gula").
   • Aturan: satu meja hanya boleh punya satu pesanan aktif pada satu waktu.
   • Status pesanan: Aktif (belum dibayar), Lunas, Dibatalkan.
   • Pesanan bisa dibayar di awal atau di akhir; sistem tidak membedakannya, hanya kapan tombol Bayar ditekan.
   5.4 Pembayaran Tunai
   • Tampilkan total, input uang diterima, hitung kembalian otomatis.
   • Tombol nominal cepat (pas, 10.000, 20.000, 50.000, 100.000).
   • Setelah dibayar, status berubah menjadi Lunas dan waktu bayar dicatat.
   5.5 Struk
   • Tampilan struk di layar setelah pembayaran: nama warkop, tanggal dan jam, nomor meja, daftar item, total, uang diterima, kembalian.
   • Bisa dibagikan sebagai gambar atau teks. Cetak Bluetooth thermal ditunda.
   5.6 Laporan
   • Total penjualan per hari, jumlah transaksi, produk terlaris.
   • Hanya pesanan Lunas yang dihitung sebagai omzet.
   • Ringkasan pesanan aktif yang belum dibayar pada akhir hari (untuk mengecek pelanggan yang belum bayar).
   • Filter tanggal (hari ini, kemarin, pilih tanggal).
6. Di Luar Lingkup Versi Pertama
   • Pembayaran non-tunai (QRIS, kartu)
   • Bayar terpisah dalam satu meja (split bill)
   • Stok otomatis
   • Banyak akun kasir dan hak akses
   • Multi-cabang dan sinkronisasi cloud
   • Cetak struk ke printer thermal
   • Diskon dan pajak
7. Kebutuhan Non-Fungsional
   • Offline-first: semua data tersimpan lokal di perangkat, tanpa server.
   • Cepat: menambah produk ke pesanan maksimal sekali tap.
   • Aman dari kesalahan: konfirmasi sebelum hapus produk dan sebelum membatalkan pesanan.
   • Data tidak hilang: pesanan tersimpan otomatis saat diubah; ada fitur ekspor/cadangan data pada versi berikutnya.
8. Model Data
   Produk: id, nama, harga, kategori, tersedia (ya/tidak)
   Pesanan: id, nomor meja (1 sampai 18, kosong untuk bawa pulang), catatan, status (aktif/lunas/batal), waktu dibuat, waktu dibayar, total, uang diterima, kembalian
   Item Pesanan: id, id pesanan, id produk, nama produk (salinan), harga satuan (salinan), jumlah
   Catatan: nama dan harga disalin ke item pesanan supaya struk dan laporan lama tidak berubah saat harga produk diubah.
9. Alur Utama
10. Buka aplikasi dan lihat denah 18 meja.
11. Tap meja, pilih produk dari katalog, simpan.
12. Pelanggan menambah pesanan: tap meja yang sama, tambah item.
13. Pelanggan membayar: tap Bayar, input uang diterima, lihat kembalian, lihat struk.
14. Meja kembali kosong. Pesanan masuk laporan.
15. Teknologi yang Disarankan
    React Native (Expo) dengan TypeScript, penyimpanan lokal SQLite (expo-sqlite), navigasi dengan Expo Router. Alasan: sesuai dengan keahlian JS/TS dan React, berjalan sebagai aplikasi Android, dan mendukung penyimpanan offline.
16. Kriteria Selesai Versi Pertama
    • Bisa menambah dan mengubah produk.
    • Bisa membuat pesanan di meja mana pun dan menambah item sebelum dibayar.
    • Bisa membayar tunai dan melihat kembalian serta struk.
    • Laporan harian akurat dan hanya menghitung pesanan lunas.
    • Semua fitur berjalan tanpa internet dan data bertahan setelah aplikasi ditutup.
