# PRODUCT REQUIREMENTS DOCUMENT (PRD)
# AkarKeluarga — Aplikasi Web Silsilah Keluarga

**Versi:** 1.0  
**Tanggal:** 31 Desember 2026  
**Status:** Draft untuk pengembangan  
**Jenis Produk:** Web Application (Responsive)  
**Bahasa Utama:** Bahasa Indonesia

---

## 1. Ringkasan Produk

### 1.1 Nama Produk
**AkarKeluarga** — platform digital untuk mendokumentasikan, mengelola, menelusuri, dan membagikan silsilah keluarga secara terstruktur.

### 1.2 Latar Belakang
Informasi keluarga sering tersimpan secara terpisah dalam ingatan anggota keluarga, dokumen, foto lama, atau percakapan. Akibatnya, hubungan kekerabatan lintas generasi berisiko terlupakan, data sulit diperbarui, dan anggota keluarga kesulitan memahami hubungan antaranggota.

AkarKeluarga menyediakan satu ruang digital untuk mencatat anggota keluarga, hubungan orang tua-anak, pasangan, saudara, peristiwa penting, foto, dan dokumen pendukung. Data ditampilkan dalam bentuk pohon keluarga interaktif serta daftar anggota yang mudah dicari.

### 1.3 Visi
Menjadi platform yang membantu keluarga menjaga sejarah, identitas, dan hubungan antargenerasi melalui dokumentasi silsilah yang aman, mudah digunakan, dan dapat dikelola bersama.

### 1.4 Tujuan Produk
- Membuat dan mengelola pohon silsilah keluarga dari beberapa generasi.
- Mencatat profil anggota keluarga dan hubungan kekerabatannya.
- Memudahkan pencarian anggota keluarga dan penelusuran hubungan.
- Memungkinkan kolaborasi anggota keluarga dengan hak akses berbeda.
- Menyimpan foto, cerita, dan dokumen sejarah keluarga.
- Menyediakan ekspor dan pencadangan data.
- Menjaga privasi data anggota keluarga, terutama data orang yang masih hidup.

### 1.5 Bukan Tujuan (Out of Scope)
- Menjadi media sosial publik atau platform pertemanan.
- Menyediakan verifikasi identitas kependudukan resmi.
- Menggantikan dokumen hukum seperti akta kelahiran, akta perkawinan, atau dokumen waris.
- Menentukan hubungan biologis atau legal tanpa bukti yang dimasukkan pengguna.
- Menyediakan layanan tes DNA.
- Menampilkan data pribadi anggota keluarga kepada publik secara otomatis.

---

## 2. Sasaran Pengguna

| Persona | Kebutuhan | Hak akses yang disarankan |
|---|---|---|
| Pendiri/Pengelola keluarga | Membuat pohon keluarga dan mengatur akses | Pemilik / Admin |
| Kontributor keluarga | Menambahkan dan memperbarui data | Editor |
| Anggota keluarga | Melihat silsilah dan cerita keluarga | Viewer |
| Tamu dengan tautan | Melihat bagian yang dibagikan | Akses terbatas |

### 2.1 Peran dan Hak Akses
1. **Owner**: pemilik pohon keluarga; mengelola seluruh data, anggota, pengaturan, dan penghapusan pohon.
2. **Admin**: mengelola anggota, profil, hubungan, konten, dan moderasi perubahan sesuai izin.
3. **Editor**: menambah dan mengubah data anggota, hubungan, foto, serta cerita.
4. **Viewer**: melihat data yang diizinkan; tidak dapat mengubah data.
5. **Guest**: melihat halaman atau cabang tertentu melalui tautan berbagi jika diaktifkan.

Hak akses harus dapat dibatasi per pohon keluarga. Sistem tidak boleh menganggap semua anggota keluarga otomatis boleh melihat semua data.

---

## 3. Ruang Lingkup Fitur

### 3.1 Fitur MVP (Wajib pada Rilis Pertama)
- Registrasi, login, logout, dan pemulihan kata sandi.
- Pembuatan satu atau lebih pohon keluarga.
- Dashboard ringkasan keluarga.
- CRUD (Create, Read, Update, Delete) profil anggota keluarga.
- Pencatatan hubungan orang tua-anak dan pasangan.
- Visualisasi pohon keluarga interaktif.
- Pencarian dan filter anggota.
- Detail profil anggota.
- Pengelolaan peran Owner, Admin, Editor, dan Viewer.
- Validasi relasi untuk mencegah hubungan yang tidak konsisten.
- Impor data anggota melalui CSV menggunakan format template.
- Ekspor data ke CSV dan ekspor pohon ke PDF/PNG.
- Desain responsif untuk desktop, tablet, dan ponsel.
- Pengaturan privasi dasar.
- Audit log perubahan penting.

### 3.2 Fitur Arisan Keluarga (Modul Tambahan)
- Membuat kelompok arisan yang terhubung dengan pohon keluarga atau berdiri sendiri.
- Mengelola peserta, pengurus, dan status keanggotaan arisan.
- Menentukan nominal iuran, frekuensi, tanggal jatuh tempo, dan aturan arisan.
- Mencatat pembayaran iuran per peserta dan per periode.
- Mencatat penerima/pemenang arisan pada setiap periode.
- Mendukung metode penentuan penerima: undian, nomor urut, kesepakatan, atau penetapan manual.
- Menampilkan jadwal pertemuan dan jadwal giliran penerima.
- Mengelola kas arisan, pemasukan, pengeluaran, dan saldo.
- Mencatat denda atau tunggakan jika aturan kelompok menggunakannya.
- Mengunggah bukti pembayaran dan lampiran transaksi.
- Menyediakan rekap pembayaran, tunggakan, penerimaan, dan laporan kas.
- Menyediakan pengingat jatuh tempo dan jadwal arisan.
- Mengatur hak akses Bendahara, Ketua/Pengelola, dan Anggota.
- Mengekspor laporan arisan ke PDF dan CSV/Excel.

### 3.3 Fitur Tahap Lanjutan
- Undangan anggota melalui email atau tautan.
- Kolaborasi dan usulan perubahan dengan persetujuan admin.
- Album foto keluarga dan galeri dokumen.
- Cerita, kenangan, dan catatan sejarah keluarga.
- Kalender ulang tahun, pernikahan, dan peringatan.
- Peta asal-usul keluarga berdasarkan lokasi yang dimasukkan pengguna.
- Pencarian hubungan antar dua anggota.
- Mode tampilan beberapa garis keturunan.
- Cetak poster pohon keluarga berukuran besar.
- Notifikasi perubahan data dan agenda keluarga.
- Impor/ekspor GEDCOM jika format dan pemetaan datanya sudah ditetapkan.
- Multi-bahasa.
- Aplikasi mobile/PWA.

---

## 4. Alur Pengguna Utama

### 4.1 Pengguna Baru
1. Pengguna membuka landing page.
2. Pengguna memilih **Daftar**.
3. Pengguna mengisi nama, email, dan kata sandi.
4. Sistem memvalidasi data dan membuat akun.
5. Pengguna masuk ke dashboard onboarding.
6. Pengguna membuat pohon keluarga pertama.
7. Pengguna mengisi nama keluarga/pohon, deskripsi, dan pengaturan privasi.
8. Sistem menampilkan pohon kosong beserta panduan menambahkan anggota pertama.

### 4.2 Membuat Silsilah
1. Pengguna memilih **Tambah Anggota**.
2. Pengguna mengisi data dasar anggota.
3. Pengguna memilih hubungan dengan anggota yang sudah ada, atau menambahkan sebagai anggota awal.
4. Sistem memvalidasi kemungkinan duplikasi dan konsistensi relasi.
5. Pengguna menyimpan data.
6. Sistem memperbarui visualisasi pohon dan daftar anggota.

### 4.3 Menghubungkan Orang Tua dan Anak
1. Pengguna membuka profil anggota.
2. Pengguna memilih **Kelola Hubungan**.
3. Pengguna memilih orang tua yang sudah ada atau membuat profil baru.
4. Pengguna menentukan jenis hubungan: biologis, adopsi, tiri, atau wali (sesuai kebutuhan).
5. Sistem memeriksa kemungkinan siklus atau relasi yang tidak valid.
6. Setelah disimpan, hubungan tampil pada pohon keluarga.

### 4.4 Mengundang Kontributor
1. Owner/Admin membuka menu **Kelola Akses**.
2. Pengguna memasukkan email atau membuat tautan undangan.
3. Pengguna menentukan peran dan masa berlaku undangan.
4. Sistem mengirim undangan atau menghasilkan tautan.
5. Penerima menerima undangan dan masuk/registrasi.
6. Sistem memberikan akses sesuai peran.

---

## 5. Persyaratan Fungsional

Prioritas menggunakan **P0** (wajib MVP), **P1** (penting), dan **P2** (lanjutan).

### 5.1 Autentikasi dan Akun

| ID | Persyaratan | Prioritas |
|---|---|---|
| FR-AUTH-01 | Pengguna dapat mendaftar dengan nama, email, dan kata sandi. | P0 |
| FR-AUTH-02 | Pengguna dapat login dan logout. | P0 |
| FR-AUTH-03 | Pengguna dapat meminta tautan reset kata sandi. | P0 |
| FR-AUTH-04 | Sistem memverifikasi email atau menyediakan mekanisme verifikasi akun. | P1 |
| FR-AUTH-05 | Pengguna dapat memperbarui nama dan foto profil akun. | P1 |

### 5.2 Manajemen Pohon Keluarga

| ID | Persyaratan | Prioritas |
|---|---|---|
| FR-TREE-01 | Pengguna berwenang dapat membuat pohon keluarga. | P0 |
| FR-TREE-02 | Pengguna dapat mengubah nama, deskripsi, dan foto pohon. | P0 |
| FR-TREE-03 | Pengguna dapat memiliki atau bergabung dengan beberapa pohon keluarga sesuai izin. | P1 |
| FR-TREE-04 | Owner dapat mengarsipkan atau menghapus pohon dengan konfirmasi. | P0 |
| FR-TREE-05 | Sistem menampilkan statistik jumlah anggota dan generasi yang tercatat. | P1 |

### 5.3 Manajemen Anggota Keluarga

| ID | Persyaratan | Prioritas |
|---|---|---|
| FR-MEM-01 | Pengguna berwenang dapat menambah anggota keluarga. | P0 |
| FR-MEM-02 | Pengguna dapat mengubah dan mengarsipkan profil anggota. | P0 |
| FR-MEM-03 | Profil menyimpan nama lengkap, nama panggilan, jenis kelamin (opsional), tanggal lahir, tanggal wafat, dan foto. | P0 |
| FR-MEM-04 | Profil dapat menyimpan tempat lahir, tempat tinggal, pekerjaan, pendidikan, dan biografi secara opsional. | P1 |
| FR-MEM-05 | Pengguna dapat menandai data sebagai belum diketahui atau perkiraan. | P0 |
| FR-MEM-06 | Sistem dapat menandai anggota masih hidup atau telah wafat berdasarkan data yang dimasukkan; pengguna tetap dapat mengoreksi status. | P0 |
| FR-MEM-07 | Sistem memberi peringatan kemungkinan anggota duplikat berdasarkan nama dan tanggal lahir. | P1 |
| FR-MEM-08 | Pengguna dapat mengarsipkan profil tanpa langsung menghapus riwayat relasinya. | P1 |

**Catatan privasi:** tanggal lahir lengkap, alamat, kontak, dan informasi sensitif tidak wajib diisi. Untuk anggota yang masih hidup, tampilkan hanya data yang diizinkan oleh pengaturan privasi.

### 5.4 Manajemen Hubungan Keluarga

| ID | Persyaratan | Prioritas |
|---|---|---|
| FR-REL-01 | Sistem mendukung relasi orang tua-anak. | P0 |
| FR-REL-02 | Sistem mendukung relasi pasangan/pernikahan. | P0 |
| FR-REL-03 | Sistem mendukung relasi saudara melalui kesamaan orang tua tanpa perlu menyimpan relasi saudara ganda. | P0 |
| FR-REL-04 | Relasi orang tua-anak dapat diberi jenis biologis, adopsi, tiri, atau wali. | P1 |
| FR-REL-05 | Relasi pasangan dapat memiliki tanggal mulai, tanggal berakhir, dan status sesuai data yang tersedia. | P1 |
| FR-REL-06 | Sistem mencegah seseorang menjadi leluhur dirinya sendiri melalui siklus relasi. | P0 |
| FR-REL-07 | Sistem mengizinkan data tidak lengkap, misalnya hanya satu orang tua yang diketahui. | P0 |
| FR-REL-08 | Sistem menyimpan sumber/keterangan relasi dan catatan verifikasi. | P1 |
| FR-REL-09 | Pengguna dapat menghapus atau memperbaiki relasi tanpa menghapus profil anggota terkait. | P0 |

**Aturan pemodelan relasi:**
- Relasi orang tua-anak disimpan sebagai hubungan eksplisit.
- Relasi saudara diturunkan dari orang tua yang sama.
- Relasi pasangan disimpan terpisah dari relasi orang tua-anak.
- Sistem tidak boleh mengasumsikan status pernikahan hanya dari adanya anak.
- Sistem harus mendukung keluarga dengan struktur yang beragam dan data historis yang tidak lengkap.
- Relasi biologis, adopsi, tiri, dan wali harus dapat dibedakan agar tidak menyesatkan.

### 5.5 Visualisasi Pohon Keluarga

| ID | Persyaratan | Prioritas |
|---|---|---|
| FR-VIS-01 | Sistem menampilkan pohon keluarga secara visual. | P0 |
| FR-VIS-02 | Pengguna dapat memperbesar, memperkecil, menggeser, dan memusatkan tampilan pohon. | P0 |
| FR-VIS-03 | Pengguna dapat membuka detail anggota dari node pohon. | P0 |
| FR-VIS-04 | Pengguna dapat menampilkan leluhur atau keturunan dari anggota terpilih. | P1 |
| FR-VIS-05 | Pengguna dapat menyaring tampilan berdasarkan generasi atau cabang keluarga. | P1 |
| FR-VIS-06 | Sistem menyediakan tampilan daftar sebagai alternatif pohon. | P0 |
| FR-VIS-07 | Sistem menampilkan legenda jenis relasi. | P1 |
| FR-VIS-08 | Pengguna dapat mengekspor visualisasi ke PDF atau PNG. | P1 |

**Pedoman UI pohon:**
- Node menampilkan foto/avatar, nama, dan tahun lahir–wafat jika tersedia.
- Garis dan label relasi harus mudah dibedakan.
- Node yang datanya belum lengkap tetap dapat ditampilkan.
- Tampilan ponsel harus menyediakan navigasi yang nyaman; jangan memaksakan seluruh pohon tampil sekaligus.
- Sediakan mode fokus pada satu anggota beserta leluhur/keturunannya.

### 5.6 Pencarian dan Penelusuran

| ID | Persyaratan | Prioritas |
|---|---|---|
| FR-SEA-01 | Pengguna dapat mencari anggota berdasarkan nama. | P0 |
| FR-SEA-02 | Pengguna dapat memfilter berdasarkan generasi, status hidup/wafat, dan cabang keluarga jika tersedia. | P1 |
| FR-SEA-03 | Pengguna dapat melihat hubungan kekerabatan antara dua anggota. | P1 |
| FR-SEA-04 | Sistem dapat membuka profil anggota dari hasil pencarian. | P0 |

### 5.7 Foto, Cerita, dan Dokumen

| ID | Persyaratan | Prioritas |
|---|---|---|
| FR-MEDIA-01 | Pengguna berwenang dapat mengunggah foto profil anggota. | P0 |
| FR-MEDIA-02 | Pengguna dapat menambahkan caption dan tanggal pada foto. | P1 |
| FR-MEDIA-03 | Pengguna dapat menambahkan cerita/kenangan pada profil atau pohon keluarga. | P1 |
| FR-MEDIA-04 | Pengguna dapat mengunggah dokumen pendukung dengan tipe dan ukuran yang dibatasi. | P1 |
| FR-MEDIA-05 | Sistem memeriksa hak akses sebelum media ditampilkan atau diunduh. | P0 |

### 5.8 Kolaborasi dan Akses

| ID | Persyaratan | Prioritas |
|---|---|---|
| FR-ACL-01 | Owner dapat mengundang pengguna ke pohon keluarga. | P1 |
| FR-ACL-02 | Owner/Admin dapat menetapkan peran pengguna. | P1 |
| FR-ACL-03 | Sistem memeriksa izin pada setiap operasi baca/tulis. | P0 |
| FR-ACL-04 | Owner dapat mencabut akses anggota. | P1 |
| FR-ACL-05 | Tautan berbagi dapat diatur menjadi privat, hanya anggota, atau publik terbatas. | P1 |
| FR-ACL-06 | Tautan publik tidak boleh menampilkan data privat anggota yang masih hidup. | P0 |

### 5.9 Modul Arisan Keluarga

| ID | Persyaratan | Prioritas |
|---|---|---|
| FR-ARI-01 | Owner/Admin dapat membuat kelompok arisan dengan nama, deskripsi, dan aturan. | P1 |
| FR-ARI-02 | Kelompok arisan dapat dihubungkan dengan pohon keluarga dan profil anggota yang sudah ada. | P1 |
| FR-ARI-03 | Pengguna dapat menambahkan peserta dari anggota keluarga atau mengundang peserta lain sesuai izin. | P1 |
| FR-ARI-04 | Sistem mendukung peran Ketua/Pengelola, Bendahara, dan Anggota arisan. | P1 |
| FR-ARI-05 | Pengelola dapat menetapkan nominal iuran, frekuensi, tanggal jatuh tempo, dan tanggal pertemuan. | P1 |
| FR-ARI-06 | Sistem dapat membuat periode/tagihan iuran berdasarkan konfigurasi kelompok. | P1 |
| FR-ARI-07 | Bendahara dapat mencatat pembayaran penuh, sebagian, atau belum dibayar. | P1 |
| FR-ARI-08 | Catatan pembayaran dapat memuat tanggal, nominal, metode, keterangan, dan bukti pembayaran. | P1 |
| FR-ARI-09 | Sistem menampilkan status lunas, belum lunas, dan terlambat per peserta dan periode. | P1 |
| FR-ARI-10 | Pengelola dapat mencatat penerima arisan dan nominal yang diterima pada setiap periode. | P1 |
| FR-ARI-11 | Sistem mendukung metode undian, nomor urut, kesepakatan, dan penetapan manual. | P1 |
| FR-ARI-12 | Sistem menyimpan riwayat penerima agar tidak terjadi penetapan ganda yang tidak disengaja. | P1 |
| FR-ARI-13 | Sistem menyediakan buku kas untuk pemasukan, pengeluaran, dan saldo kelompok. | P1 |
| FR-ARI-14 | Sistem dapat mencatat denda atau tunggakan apabila diaktifkan dalam aturan kelompok. | P1 |
| FR-ARI-15 | Anggota dapat melihat riwayat pembayaran dan informasi arisan yang menjadi hak aksesnya. | P1 |
| FR-ARI-16 | Sistem menyediakan laporan kas, pembayaran peserta, tunggakan, dan penerima arisan. | P1 |
| FR-ARI-17 | Pengguna berwenang dapat mengekspor laporan arisan ke PDF dan CSV. | P1 |
| FR-ARI-18 | Sistem mencatat audit log untuk perubahan nominal, pembayaran, transaksi kas, dan penerima arisan. | P1 |
| FR-ARI-19 | Sistem dapat mengirim pengingat jadwal dan jatuh tempo melalui notifikasi aplikasi; kanal eksternal dapat ditambahkan kemudian. | P2 |
| FR-ARI-20 | Pengelola dapat menutup atau mengarsipkan kelompok arisan dengan konfirmasi. | P1 |

**Aturan bisnis arisan:**
- Setiap kelompok arisan memiliki aturan dan konfigurasi sendiri.
- Setiap periode memiliki identitas, tanggal jatuh tempo, nominal iuran, dan status.
- Pembayaran harus ditautkan ke peserta dan periode yang benar.
- Pembayaran yang sudah dikonfirmasi tidak boleh diubah atau dihapus tanpa izin dan jejak audit.
- Koreksi transaksi dilakukan melalui pembatalan/koreksi tercatat, bukan menghilangkan histori.
- Penerima arisan harus dicatat untuk periode tertentu; sistem memberi peringatan jika peserta yang sama dipilih kembali, kecuali pengelola mengonfirmasi sesuai aturan kelompok.
- Saldo kas dihitung dari transaksi tercatat; pengguna tidak boleh mengubah saldo secara langsung tanpa transaksi penyesuaian yang diaudit.
- Undian digital, jika digunakan, harus menampilkan metode dan hasil secara transparan serta menyimpan waktu dan pelaksana proses.
- Aplikasi hanya berfungsi sebagai alat pencatatan dan administrasi arisan, bukan lembaga keuangan atau penjamin pembayaran.

### 5.10 Impor, Ekspor, dan Audit

| ID | Persyaratan | Prioritas |
|---|---|---|
| FR-DATA-01 | Pengguna dapat mengunduh template CSV. | P1 |
| FR-DATA-02 | Sistem dapat mengimpor CSV dengan validasi dan pratinjau sebelum penyimpanan. | P1 |
| FR-DATA-03 | Pengguna dapat mengekspor daftar anggota ke CSV. | P0 |
| FR-DATA-04 | Pengguna berwenang dapat mengekspor pohon ke PDF/PNG. | P1 |
| FR-DATA-05 | Sistem mencatat siapa mengubah data, kapan, dan jenis perubahan. | P0 |
| FR-DATA-06 | Sistem menyediakan mekanisme backup dan pemulihan data. | P0 |

---

## 6. Struktur Data dan Model Database

Rekomendasi database relasional: **PostgreSQL** atau **MySQL**. Struktur berikut adalah rancangan konseptual; tipe data dan indeks disesuaikan saat implementasi.

### 6.1 Tabel `users`
| Kolom | Keterangan |
|---|---|
| id | Primary key |
| name | Nama pengguna |
| email | Email unik |
| password_hash | Hash kata sandi |
| avatar_url | Foto profil akun |
| email_verified_at | Waktu verifikasi |
| created_at, updated_at | Timestamp |

### 6.2 Tabel `family_trees`
| Kolom | Keterangan |
|---|---|
| id | Primary key |
| owner_id | Referensi users |
| name | Nama pohon keluarga |
| description | Deskripsi |
| cover_image_url | Gambar sampul |
| visibility | private / members / public_limited |
| created_at, updated_at, deleted_at | Timestamp/soft delete |

### 6.3 Tabel `family_members`
| Kolom | Keterangan |
|---|---|
| id | Primary key |
| family_tree_id | Referensi pohon keluarga |
| full_name | Nama lengkap |
| nickname | Nama panggilan |
| gender | Nilai opsional sesuai kebijakan produk |
| birth_date | Tanggal lahir, nullable |
| birth_date_is_estimated | Penanda perkiraan |
| death_date | Tanggal wafat, nullable |
| death_date_is_estimated | Penanda perkiraan |
| birth_place | Tempat lahir |
| biography | Biografi |
| profile_photo_url | Foto profil |
| privacy_level | Pengaturan privasi profil |
| notes | Catatan internal |
| created_by | Pengguna pembuat |
| created_at, updated_at, deleted_at | Timestamp/soft delete |

### 6.4 Tabel `family_relationships`
| Kolom | Keterangan |
|---|---|
| id | Primary key |
| family_tree_id | Referensi pohon keluarga |
| from_member_id | Anggota asal |
| to_member_id | Anggota tujuan |
| relationship_type | parent_child / partner |
| subtype | biological / adoptive / step / guardian / other |
| start_date | Tanggal mulai, jika relevan |
| end_date | Tanggal akhir, jika relevan |
| notes | Catatan/sumber |
| created_by | Pengguna pembuat |
| created_at, updated_at | Timestamp |

**Aturan:** arah relasi harus didefinisikan konsisten. Untuk `parent_child`, `from_member_id` adalah orang tua dan `to_member_id` adalah anak. Relasi tidak boleh menghubungkan anggota dari pohon berbeda. Validasi siklus wajib dilakukan pada relasi orang tua-anak.

### 6.5 Tabel `family_tree_members`
| Kolom | Keterangan |
|---|---|
| id | Primary key |
| family_tree_id | Pohon keluarga |
| user_id | Akun pengguna |
| role | owner / admin / editor / viewer |
| status | invited / active / revoked |
| invited_at | Waktu undangan |
| joined_at | Waktu bergabung |

Tabel ini memetakan akun pengguna ke pohon keluarga. Tidak semua profil anggota keluarga harus memiliki akun pengguna.

### 6.6 Tabel Pendukung
- `media_assets`: metadata file, pemilik, tipe, ukuran, lokasi penyimpanan, dan tingkat privasi.
- `member_media`: relasi media dengan anggota.
- `family_stories`: cerita/kenangan keluarga.
- `invitations`: token undangan, email tujuan, peran, masa berlaku, status.
- `audit_logs`: aktor, aksi, objek, waktu, dan ringkasan perubahan.
- `notifications`: notifikasi dalam aplikasi.
- `export_jobs`: status dan lokasi hasil ekspor.
- `arisan_groups`: identitas kelompok arisan, pohon keluarga terkait, aturan, status, dan pengelola.
- `arisan_members`: peserta kelompok, referensi profil keluarga (opsional), peran, status, dan tanggal bergabung.
- `arisan_periods`: periode arisan, tanggal jatuh tempo/pertemuan, nominal iuran, status, dan penerima.
- `arisan_payments`: pembayaran peserta per periode, nominal, tanggal, metode, status verifikasi, dan bukti.
- `arisan_cash_transactions`: pemasukan, pengeluaran, penyesuaian, kategori, nominal, tanggal, dan pencatat.
- `arisan_penalties`: denda atau biaya keterlambatan jika diaktifkan.
- `arisan_draw_results`: metode penentuan penerima, hasil, waktu, pelaksana, dan catatan proses.
- `import_jobs`: file impor, hasil validasi, dan ringkasan kesalahan.

### 6.7 Indeks dan Integritas
- Index pada `family_members.family_tree_id`, `full_name`, dan tanggal lahir.
- Index pada `family_relationships.from_member_id`, `to_member_id`, dan `relationship_type`.
- Unique constraint email pada `users`.
- Foreign key dan validasi lintas pohon.
- Soft delete untuk data yang perlu dipulihkan.
- Audit perubahan relasi, bukan hanya perubahan profil.

---

## 7. Persyaratan Non-Fungsional

### 7.1 Keamanan
- Kata sandi harus di-hash menggunakan algoritma yang sesuai, bukan disimpan sebagai teks biasa.
- Semua koneksi produksi menggunakan HTTPS.
- Otorisasi diterapkan di sisi server untuk setiap permintaan.
- Validasi input dan perlindungan terhadap SQL injection, XSS, CSRF, serta unggahan file berbahaya.
- Batasi jenis, ukuran, dan jumlah file yang dapat diunggah.
- Gunakan URL media privat atau signed URL untuk file terbatas.
- Rahasiakan data pribadi anggota yang masih hidup secara default.
- Sediakan pencatatan aktivitas administratif tanpa menyimpan kata sandi atau token rahasia.

### 7.2 Privasi dan Tata Kelola Data
- Pengguna dapat mengatur tingkat visibilitas pohon dan profil.
- Data anak di bawah umur harus memiliki perlindungan lebih ketat.
- Sediakan prosedur koreksi, ekspor, dan penghapusan data.
- Persetujuan anggota atau dasar kewenangan pengelolaan data harus diperhatikan sebelum membagikan informasi pribadi.
- Jelaskan bahwa data silsilah merupakan catatan keluarga yang dimasukkan pengguna, bukan verifikasi resmi hubungan hukum.
- Terapkan kebijakan retensi dan penghapusan file.
- Patuhi ketentuan perlindungan data pribadi yang berlaku di Indonesia.

### 7.3 Kinerja
- Halaman utama dan dashboard ditargetkan tampil dalam waktu kurang dari 3 detik pada koneksi normal untuk beban MVP.
- Pencarian nama ditargetkan merespons kurang dari 2 detik pada dataset wajar.
- Pohon besar harus menggunakan pemuatan bertahap atau mode fokus agar tetap responsif.
- Proses ekspor besar dijalankan sebagai background job.

### 7.4 Ketersediaan dan Pemulihan
- Target ketersediaan awal: 99,5% per bulan, di luar pemeliharaan terjadwal.
- Backup database otomatis minimal harian.
- Uji pemulihan backup secara berkala.
- Catat kegagalan job impor/ekspor dan sediakan mekanisme retry.

### 7.5 Aksesibilitas dan Kompatibilitas
- Mendukung browser modern: Chrome, Edge, Firefox, dan Safari versi yang masih didukung.
- Navigasi dasar dapat digunakan dengan keyboard.
- Kontras warna dan ukuran teks mudah dibaca.
- Tampilan responsif untuk layar ponsel, tablet, dan desktop.
- Informasi hubungan tidak hanya dibedakan dengan warna; gunakan label atau bentuk garis.

---

## 8. Rancangan Halaman dan Navigasi

### 8.1 Landing Page
Bagian yang disarankan:
1. Hero section dengan pesan utama: **“Jaga Cerita Keluarga, Hubungkan Setiap Generasi.”**
2. Ilustrasi pohon keluarga.
3. Penjelasan manfaat.
4. Fitur utama.
5. Contoh visualisasi silsilah.
6. Penjelasan privasi dan keamanan.
7. FAQ.
8. CTA **Mulai Buat Silsilah**.
9. Footer berisi tentang, bantuan, kebijakan privasi, dan syarat penggunaan.

### 8.2 Halaman Aplikasi
- **Dashboard**: ringkasan pohon, jumlah anggota, generasi, aktivitas terbaru.
- **Pohon Keluarga**: visualisasi interaktif.
- **Daftar Anggota**: tabel/kartu, pencarian, filter.
- **Profil Anggota**: biodata, relasi, foto, cerita, catatan.
- **Tambah/Edit Anggota**: formulir profil.
- **Kelola Hubungan**: antarmuka untuk menambah dan memperbaiki relasi.
- **Galeri**: foto dan dokumen.
- **Cerita Keluarga**: cerita dan kenangan.
- **Kelola Akses**: anggota, undangan, peran.
- **Arisan Keluarga**: daftar kelompok, ringkasan iuran, jadwal, dan status kelompok.
- **Detail Kelompok Arisan**: peserta, aturan, periode, dan pengurus.
- **Pembayaran Iuran**: tagihan, input pembayaran, verifikasi, bukti, dan riwayat.
- **Buku Kas Arisan**: pemasukan, pengeluaran, saldo, dan transaksi penyesuaian.
- **Hasil Arisan**: jadwal giliran, undian, penerima, dan riwayat penerimaan.
- **Laporan Arisan**: rekap iuran, tunggakan, penerima, serta laporan kas.
- **Pengaturan Pohon**: identitas, privasi, ekspor, arsip.
- **Pengaturan Akun**: profil akun, kata sandi, sesi.

### 8.3 Prinsip Desain
- Modern, hangat, bersih, dan mudah dipahami berbagai kelompok usia.
- Gunakan warna natural seperti hijau tua, krem, putih, dan aksen emas secukupnya.
- Hindari tampilan terlalu padat.
- Formulir dibagi menjadi bagian data dasar, informasi kehidupan, dan hubungan.
- Tampilkan status data seperti “Belum diketahui”, “Perkiraan”, dan “Sudah dikonfirmasi”.
- Sediakan empty state yang memberi arahan langkah berikutnya.

---

## 9. Validasi dan Aturan Bisnis

1. Setiap anggota harus terikat pada satu pohon keluarga dalam satu konteks data.
2. Relasi hanya dapat dibuat antaranggota dalam pohon yang sama.
3. Anggota tidak dapat menjadi orang tua bagi dirinya sendiri.
4. Sistem harus menolak siklus leluhur pada relasi orang tua-anak.
5. Tanggal wafat tidak boleh lebih awal daripada tanggal lahir jika keduanya diketahui, kecuali data historis memerlukan koreksi manual dengan alasan.
6. Tanggal perkiraan harus memiliki penanda khusus.
7. Data tidak diketahui boleh kosong dan tidak boleh dipaksa menjadi data fiktif.
8. Duplikasi anggota harus diberi peringatan, bukan otomatis digabung.
9. Menghapus relasi tidak boleh menghapus profil anggota.
10. Penghapusan pohon memerlukan konfirmasi eksplisit dan, jika memungkinkan, masa pemulihan.
11. Hanya peran yang berwenang yang dapat mengubah pengaturan privasi dan akses.
12. Tautan berbagi harus dapat dicabut dan memiliki opsi kedaluwarsa.
13. Data profil privat tidak boleh bocor melalui hasil pencarian, ekspor, metadata gambar, atau endpoint API.
14. Nominal iuran harus lebih besar dari nol dan menggunakan mata uang yang ditetapkan kelompok.
15. Satu pembayaran harus memiliki referensi peserta dan periode yang valid.
16. Total pembayaran terverifikasi tidak boleh melebihi tagihan tanpa penandaan sebagai kelebihan bayar atau saldo titipan.
17. Transaksi kas harus memiliki jenis transaksi, nominal positif, tanggal, dan pencatat.
18. Saldo kas harus dihitung dari transaksi; perubahan saldo manual wajib melalui transaksi penyesuaian dengan alasan.
19. Penetapan penerima arisan harus terkait dengan periode yang aktif atau periode yang dapat dikoreksi oleh pengelola.
20. Perubahan transaksi yang telah diverifikasi wajib tercatat dalam audit log.

---

## 10. Kriteria Penerimaan MVP

| ID | Skenario | Kriteria berhasil |
|---|---|---|
| AC-01 | Registrasi akun | Pengguna dapat membuat akun dengan email valid dan kata sandi yang memenuhi kebijakan. |
| AC-02 | Membuat pohon | Pengguna dapat membuat pohon keluarga dan melihatnya di dashboard. |
| AC-03 | Tambah anggota | Anggota tersimpan dan tampil di daftar anggota. |
| AC-04 | Tambah relasi | Relasi orang tua-anak dan pasangan tampil dengan benar. |
| AC-05 | Validasi siklus | Sistem menolak relasi yang membuat anggota menjadi leluhur dirinya sendiri. |
| AC-06 | Pohon interaktif | Pengguna dapat zoom, pan, memilih node, dan membuka profil. |
| AC-07 | Pencarian | Hasil pencarian menampilkan anggota yang sesuai dengan izin akses. |
| AC-08 | Hak akses | Viewer tidak dapat mengubah atau menghapus data. |
| AC-09 | Ekspor CSV | Data anggota dapat diekspor sesuai hak akses. |
| AC-10 | Audit log | Perubahan penting tercatat dengan aktor dan waktu. |
| AC-11 | Privasi | Profil privat tidak tampil pada tautan publik. |
| AC-12 | Responsif | Fitur inti dapat digunakan pada desktop dan ponsel. |
| AC-13 | Buat kelompok arisan | Pengelola dapat membuat kelompok, menetapkan aturan, dan menambahkan peserta. |
| AC-14 | Catat iuran | Bendahara dapat mencatat pembayaran peserta pada periode yang benar. |
| AC-15 | Status pembayaran | Sistem menampilkan status lunas/belum lunas/terlambat secara konsisten. |
| AC-16 | Catat penerima | Pengelola dapat mencatat penerima arisan per periode dan melihat riwayatnya. |
| AC-17 | Buku kas | Saldo dihitung dari transaksi pemasukan dan pengeluaran yang tercatat. |
| AC-18 | Hak akses arisan | Anggota tidak dapat mengubah transaksi atau pengaturan kelompok tanpa izin. |
| AC-19 | Audit transaksi | Perubahan pembayaran dan kas tercatat dengan aktor, waktu, dan alasan. |
| AC-20 | Laporan | Pengurus dapat mengekspor laporan pembayaran dan kas sesuai hak akses. |

---

## 11. Analitik Produk

Metrik yang dapat dipantau:
- Jumlah pohon keluarga dibuat.
- Jumlah anggota tercatat per pohon.
- Jumlah relasi yang dibuat.
- Persentase pohon yang memiliki minimal tiga generasi.
- Pengguna aktif mingguan/bulanan.
- Jumlah undangan yang diterima.
- Tingkat keberhasilan impor dan ekspor.
- Waktu muat halaman pohon.
- Jumlah laporan duplikasi atau koreksi data.
- Jumlah kelompok arisan aktif.
- Tingkat pembayaran iuran tepat waktu.
- Total iuran tercatat per periode.
- Jumlah peserta aktif per kelompok.
- Jumlah koreksi transaksi dan status penyelesaiannya.

Analitik tidak boleh mengumpulkan atau menampilkan informasi sensitif keluarga yang tidak diperlukan. Dashboard analitik sebaiknya menggunakan data agregat.

---

## 12. Rekomendasi Teknologi

Pilihan stack yang direkomendasikan untuk aplikasi web modern:

| Lapisan | Rekomendasi | Catatan |
|---|---|---|
| Frontend | Next.js + TypeScript | SSR/CSR dan routing |
| UI | Tailwind CSS + shadcn/ui | Komponen responsif |
| Visualisasi pohon | React Flow atau library tree/DAG yang sesuai | Uji layout keluarga dengan banyak pasangan dan cabang |
| Backend | Next.js API / NestJS | Pilih satu pendekatan utama agar arsitektur konsisten |
| Database | PostgreSQL | Relasi dan integritas data |
| ORM | Prisma atau Drizzle | Migrasi dan akses database |
| Autentikasi | Auth.js atau layanan autentikasi tepercaya | Sesi aman dan kontrol akses |
| Penyimpanan media | S3-compatible object storage | File privat dan signed URL |
| Background jobs | Redis + worker | Impor/ekspor skala besar |
| Deployment | Vercel untuk frontend atau container platform | Sesuaikan kebutuhan backend dan biaya |
| Monitoring | Error tracking dan structured logging | Jangan merekam data sensitif |

**Catatan arsitektur:** relasi keluarga membentuk graf, bukan sekadar struktur pohon sederhana. Karena seseorang dapat memiliki pasangan, anak, dan beberapa jenis hubungan, visualisasi perlu menangani graf dengan aturan tampilan yang jelas. Database relasional tetap dapat digunakan dengan tabel relasi eksplisit.

---

## 13. Rencana Tahapan Pengembangan

| Tahap | Cakupan | Hasil |
|---|---|---|
| Tahap 1 — Fondasi | Setup proyek, autentikasi, database, desain sistem | Kerangka aplikasi siap |
| Tahap 2 — Data Keluarga | Pohon, profil anggota, relasi dasar, validasi | CRUD silsilah berjalan |
| Tahap 3 — Visualisasi | Pohon interaktif, daftar, pencarian, detail profil | Silsilah dapat ditelusuri |
| Tahap 4 — Keamanan | Role, privasi, audit log, backup | Akses dan data lebih aman |
| Tahap 5 — Ekspor/Impor | CSV, PDF/PNG, validasi impor | Portabilitas data |
| Tahap 6 — Penyempurnaan | UX, pengujian, performa, dokumentasi | MVP siap dirilis |
| Tahap 7 — Arisan Keluarga | Kelompok, peserta, periode, iuran, penerima, buku kas, laporan | Modul arisan siap digunakan |
| Tahap 8 — Lanjutan | Kolaborasi lanjutan, galeri, cerita, kalender, notifikasi eksternal | Pengembangan pasca-MVP |

---

## 14. Risiko dan Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Data keluarga tidak akurat | Silsilah menyesatkan | Status perkiraan, catatan sumber, riwayat perubahan |
| Data pribadi tersebar | Pelanggaran privasi | Default privat, kontrol akses, signed URL |
| Relasi kompleks | Pohon sulit dibaca | Mode fokus, filter cabang, layout graf |
| Data duplikat | Informasi tidak konsisten | Peringatan duplikasi dan fitur penggabungan terkontrol |
| Kesalahan penghapusan | Kehilangan data | Soft delete, konfirmasi, backup |
| Kontributor mengubah data keliru | Konflik data | Audit log dan alur persetujuan opsional |
| Pohon sangat besar | Performa menurun | Lazy loading, virtualisasi, background export |
| Kesalahan pencatatan arisan | Laporan kas tidak akurat | Validasi transaksi, verifikasi bendahara, audit log |
| Perselisihan hasil undian | Kepercayaan anggota menurun | Metode transparan, hasil tercatat, saksi/persetujuan pengurus |
| Kebocoran data pembayaran | Privasi dan kepercayaan terganggu | Hak akses khusus, pembatasan ekspor, audit aktivitas |

---

## 15. Pertanyaan Terbuka untuk Keputusan Pemilik Produk

Hal-hal berikut perlu diputuskan sebelum implementasi final:
1. Apakah satu akun boleh membuat banyak pohon keluarga?
2. Apakah aplikasi hanya untuk keluarga privat atau juga mendukung pohon keluarga publik?
3. Apakah setiap anggota keluarga boleh mengusulkan koreksi data?
4. Apakah perlu alur persetujuan sebelum perubahan diterbitkan?
5. Apakah data akan mendukung format GEDCOM sejak MVP atau pada tahap berikutnya?
6. Apakah aplikasi akan menyediakan paket gratis dan berbayar?
7. Apakah perlu fitur cetak poster silsilah ukuran besar?
8. Apakah pengguna dapat menghubungkan profil anggota yang sama pada dua pohon keluarga berbeda?

**Rekomendasi awal:** mulai dengan pohon keluarga privat, satu akun dapat mengelola beberapa pohon, peran Owner/Admin/Editor/Viewer, dan dukungan impor-ekspor CSV. Modul arisan dapat menggunakan kelompok, peserta, periode, pembayaran, penerima, dan buku kas sebagai fondasi. Gunakan pencatatan transaksi yang dapat diaudit; hindari fitur pembayaran otomatis pada tahap awal. Fitur GEDCOM serta publikasi terbuka dapat ditambahkan setelah model relasi dan kebijakan privasi stabil.

---

## 16. Definisi Selesai (Definition of Done)

Fitur dianggap selesai apabila:
- Persyaratan fungsional terkait telah diimplementasikan.
- Validasi input dan hak akses telah diuji.
- Tampilan responsif dan dapat diakses.
- Terdapat penanganan error dan empty state.
- Perubahan database memiliki migration.
- Unit test dan integration test utama lulus.
- Tidak ada bug kritis atau tinggi yang belum ditangani.
- Dokumentasi penggunaan dan konfigurasi diperbarui.
- Tidak ada data pribadi yang bocor pada log, URL, atau ekspor yang tidak berizin.

---

## 17. Kesimpulan

AkarKeluarga dirancang sebagai aplikasi web untuk membangun arsip silsilah keluarga digital yang kolaboratif, mudah ditelusuri, dan mengutamakan privasi. Fondasi produk berfokus pada pengelolaan pohon keluarga, profil anggota, relasi orang tua-anak dan pasangan, visualisasi interaktif, pencarian, hak akses, serta ekspor data. Modul Arisan Keluarga memperluas aplikasi dengan administrasi kelompok, pencatatan iuran, jadwal giliran, penerima arisan, buku kas, dan laporan yang transparan.

Keberhasilan produk tidak hanya diukur dari banyaknya data yang tersimpan, tetapi juga dari ketepatan pencatatan hubungan, kemudahan penggunaan lintas generasi, dan kemampuan keluarga mengendalikan privasi serta kepemilikan datanya.
