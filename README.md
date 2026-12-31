# HoyaVal — Sistem Validator Grup 30 Spesies Hoya (100% GitHub + Vercel)

Website validasi khusus untuk memeriksa **951 citra lintas 30 spesies Hoya** (di luar **932 foto Kamera Asli** dan **506 foto Dataset Seragam `640×640`**), dikelompokkan menjadi **89 grup bernomor (`#1, #2, ...`)** berdasarkan **Spesies × 4 Kategori** (*Bunga Blank*, *Bunga Natural*, *Daun Blank*, *Daun Natural*).

**Tanpa Supabase / database tambahan:** setiap hasil validasi otomatis tersimpan ke **branch `validation-data`** di repository GitHub Anda sendiri dalam bentuk `validations.json` dan `hasil_validasi_hoya.csv`, sehingga Anda sebagai admin bisa memantau dan mengunduhnya kapan saja dari website maupun langsung dari GitHub!

---

## Tutorial Lengkap Hosting (GitHub + Vercel Saja)

### Tahap 1 — Buat Repository di GitHub
1. Buka [github.com/new](https://github.com/new).
2. Isi **Repository name**, mis. `hoyaval-validator`.
3. Pilih **Private** (disarankan agar data TA & hasil validasi tidak terbuka untuk umum) atau **Public**.
4. **Jangan** centang *Add a README / .gitignore* (sudah ada di folder lokal). Klik **Create repository**.

### Tahap 2 — Push Project ke GitHub
Buka PowerShell di laptop Anda, jalankan perintah berikut (ganti `USERNAME_ANDA`):
```powershell
cd "c:\!Maganghub\hoya_validator_web"
git add .
git commit -m "HoyaVal validator web (GitHub + Vercel)"
git branch -M main
git remote add origin https://github.com/USERNAME_ANDA/hoyaval-validator.git
git push -u origin main
```

### Tahap 3 — Buat GitHub Token (Agar Hasil Validator Otomatis Tersimpan ke Repo Anda)
1. Buka [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new) (*Fine-grained personal access tokens*).
2. Isi **Token name**: `hoyaval-vercel-sync`.
3. **Expiration**: pilih mis. `90 days` atau `1 year` (sesuaikan durasi TA).
4. Di bagian **Repository access**, pilih **Only select repositories** → pilih `hoyaval-validator`.
5. Di bagian **Permissions → Repository permissions**:
   - Cari **Contents** → ubah menjadi **Read and write**.
   - *(Metadata otomatis Read-only.)*
6. Klik **Generate token** lalu **salin tokennya** (`github_pat_...`).

### Tahap 4 — Deploy di Vercel (Gratis)
1. Buka [vercel.com](https://vercel.com) → login dengan akun GitHub Anda.
2. Klik **Add New → Project** → klik **Import** pada repository `hoyaval-validator`.
3. Biarkan **Framework Preset: Other** (jangan ubah build command/output directory karena sudah diatur di `vercel.json`).
4. Buka bagian **Environment Variables**, tambahkan **2 variabel** ini:
   - `GITHUB_REPO` = `USERNAME_ANDA/hoyaval-validator` *(contoh: `rizkitazidi/hoyaval-validator`)*
   - `GITHUB_TOKEN` = *(tempel token `github_pat_...` dari Tahap 3)*
5. Klik **Deploy** dan tunggu ±30 detik hingga selesai!

### Tahap 5 — Cek Hasil di Website & Halaman Admin GitHub
1. Buka link Vercel Anda (mis. `https://hoyaval-validator.vercel.app`).
2. Pastikan di pojok kanan atas tampil lencana hijau **`☁ GitHub Sync`**.
3. Coba validasi 1 grup → otomatis muncul branch baru **`validation-data`** di repository GitHub Anda berisi:
   - `hasil_validasi_hoya.csv` *(bisa langsung dilihat sebagai tabel atau diunduh dari GitHub!)*
   - `validations.json` *(lengkap dengan riwayat commit Git tiap perubahan)*
4. Dari sisi website, Anda juga bisa membuka tab **Rekap & Ekspor** → klik **Unduh CSV (Excel)** kapan saja!
5. Karena `vercel.json` sudah mengatur `"deploymentEnabled": { "validation-data": false }`, setiap klik validator **tidak akan memicu rebuild Vercel** (hemat kuota build & super cepat).
