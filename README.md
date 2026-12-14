<div align="center">

<img src="assets/icon.png" alt="Logo NotaKu" width="84" height="84" />

# NotaKu

**Kasir Android 100% offline untuk warkop: cepat di meja, rapi saat tutup shift.**

[![Unduh APK](https://img.shields.io/github/v/release/rexkarbu/notaku?style=for-the-badge&label=Unduh%20APK&color=1F7A4D)](https://github.com/rexkarbu/notaku/releases/latest)
[![Android](https://img.shields.io/badge/Android-Offline%20SQLite-1B3A5C?style=for-the-badge&logo=android&logoColor=white)](https://github.com/rexkarbu/notaku/releases/latest)
[![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000020?style=for-the-badge&logo=expo&logoColor=white)](https://expo.dev)
[![Tests](https://img.shields.io/badge/Test-30%20Lulus-E8A91D?style=for-the-badge)](#pengembangan)

<br />

<img src="assets/readme-preview.svg" alt="Pratinjau NotaKu: Denah 18 Meja, Kas dan Transaksi, dan Menu Sering Dipesan" width="100%" />

</div>

---

## Fitur Inti

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>18 Meja + Menu 1-Tap</strong><br />
      Denah 3x6, Bawa Pulang, 6 menu <em>Sering dipesan</em> otomatis di atas, pindah/gabung meja, dan item gratis.
    </td>
    <td width="50%" valign="top">
      <strong>Tunai, QRIS, Split Bill, &amp; Kasbon</strong><br />
      Hitung kembalian cepat, bayar terpisah, bebas meja via Kasbon pelanggan (cicil Tunai/QRIS), plus struk PNG/WA.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>1. Kas dan Transaksi &amp; Tutup Shift</strong><br />
      Shift Pagi (07:00-19:00) &amp; Malam (19:00-07:00): <em>Kas awal</em> otomatis, <em>Kas akhir</em> + pecahan uang, <em>QRIS</em>, <em>Selisih kas</em>, <em>Setoran</em>, kirim WA, ekspor PDF &amp; CSV.
    </td>
    <td width="50%" valign="top">
      <strong>Stok, Inventaris Alat, &amp; Belanja</strong><br />
      Stok jualan otomatis, inventaris alat pakai terpisah (gelas/kompor/gas) + riwayat, saldo kasir (+/-), dan catatan belanja harian.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>100% Offline + Backup 1 File</strong><br />
      Semua transaksi tersimpan lokal di SQLite. Cadangkan &amp; pulihkan 1 file <code>.json</code> ke Google Drive atau WhatsApp.
    </td>
    <td width="50%" valign="top">
      <strong>Mode Terang &amp; Mode Malam</strong><br />
      Nyaman dipakai shift pagi sampai malam dengan tombol <code>&gt;= 48dp</code> dan kartu struk tetap putih bersih.
    </td>
  </tr>
</table>

---

## Mulai Cepat

**Pakai langsung di HP Android:** unduh file `notaku-v*-release.apk` di halaman [GitHub Releases](https://github.com/rexkarbu/notaku/releases/latest).

**Jalankan untuk pengembangan:**

```bash
npm install
npx expo start
```

---

## Pengembangan

```bash
npm test          # 30 unit test SQLite (node:test + node:sqlite)
npm run typecheck # Cek tipe TypeScript (tsc --noEmit)
npm run doctor    # Validasi Expo SDK 58 (20/20 checks)
```

<details>
<summary><strong>Detail Teknis, Struktur Folder, &amp; Build APK</strong></summary>

<br />

- **Stack:** React Native `0.88`, Expo `SDK 58`, Expo Router, TypeScript, `expo-sqlite` (migrasi `v1` sampai `v13`), `expo-print` (PDF), `expo-sharing`.
- **Dokumentasi:** [PRD NotaKu](docs/PRD.md) · [NotaKu Design Guide](docs/DESIGN.md)
- **Build APK Otomatis:** Push tag `v*` untuk memicu workflow [release-apk.yml](.github/workflows/release-apk.yml) ke GitHub Releases, atau jalankan `npm run build:apk` lewat EAS Build.

```text
src/
├── app/            # index (18 meja), orders/, products/, equipment/, expenses/, kasbon/, reports/, backup
├── components/     # KasTransaksiTable, KasbonPayModal, CashDepositModal, TablePickerModal, dll.
├── constants/      # Palet terang/gelap, tipografi, spacing, radius, sizes
├── db/             # Koneksi SQLite, migrasi v1-v13, seed, backup/restore JSON
├── repositories/   # Lapisan query & transaksi SQLite
└── utils/          # Format rupiah/shift, ekspor PDF/CSV, tutup shift WA, haptic
tests/
└── database.test.mjs
```

</details>
