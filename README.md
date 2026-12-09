# Mad Virtual Intellegent

Fondasi aplikasi AI Virtual Office lokal untuk mengelola project dan tim agent AI: Momo (PM), Mimi (BA/SA), Piko (Senior Developer), Kiki (Developer), Mochi (Designer), Chiko (QA), dan Neko (DevOps).

## Struktur workspace

```text
backend/   NestJS, Prisma, PostgreSQL, Redis/BullMQ, dan worker agent
frontend/  Next.js App Router, TypeScript, dashboard dan virtual office
```

Jalankan script dari root repository. `npm run dev:web` menjalankan frontend, `npm run dev:api` menjalankan backend, dan `npm run dev:all` menjalankan keduanya. Web tersedia di `http://localhost:3000` dan API di `http://localhost:4000`. Frontend memakai `http://localhost:4000` sebagai URL API default. Untuk alamat lain, salin `frontend/.env.example` ke `frontend/.env.local`, ubah `NEXT_PUBLIC_API_URL`, lalu restart frontend.

## Kemampuan MVP lokal

- Dashboard, Projects, Tasks, Deliverables, Reports, Settings, dan virtual office 2D Cozy Creative Hub dengan karakter kucing berdasarkan status agent.
- Project menyimpan absolute path repository lokal. Pemeriksaan kesiapan memvalidasi root Git, commit dasar, working tree bersih, dan lokasi worktree di luar repository.
- Form brief terstruktur untuk jenis pekerjaan, cakupan frontend/backend/full-stack, tujuan, kriteria penerimaan, dan batasan.
- Template brief Backend/API serta Frontend/UI dapat diedit sebelum dikirim dan meminta konfirmasi sebelum mengganti isian form yang sudah ada.
- Alur agent: Mimi menganalisis brief, Momo menyusun rencana, Piko memberi review teknis, Mochi menyusun brief desain bila diperlukan, Kiki membuat perubahan, Chiko melakukan review statis, dan Neko menilai kesiapan operasional bila diperlukan.
- Approval manusia tersedia untuk rencana, brief desain, dan hasil implementasi. Timeline task menyimpan tiap tahap, pertanyaan klarifikasi, review, dan keputusan.
- Kiki bekerja pada branch dan Git worktree terisolasi. Branch utama tidak diubah langsung. Deliverables menyimpan lokasi worktree dan Reports dapat merangkum seluruh workspace.
- Tasks mendukung pencarian, filter status, pagination, retry task terblokir, pembatalan, serta indikator perhatian ketika task aktif tidak berubah lebih dari 15 menit. Alur retry memakai klaim atomik agar klik berulang tidak mengirim task yang sama dua kali.
- Task aktif dapat dibatalkan. Worker meneruskan sinyal pembatalan ke panggilan provider AI dan memeriksa status sebelum menyimpan hasil tahap berikutnya. Perubahan yang sudah sempat tertulis pada worktree harus tetap ditinjau manual.
- Saat API mulai, task `PLANNING` atau `IN_PROGRESS` yang tertinggal setelah restart ditandai `BLOCKED` untuk ditinjau, sedangkan task `QUEUED` tanpa job Redis dimasukkan kembali ke antrean planning.
- Header menampilkan notifikasi task yang menunggu persetujuan/review atau terblokir sesuai project aktif atau seluruh workspace. Dropdown menampilkan task terbaru, alasan blokir, akses ke daftar lengkap, dan membuka task yang dipilih berdasarkan ID unik.
- Reports mengikuti project yang dipilih atau seluruh workspace, dan dapat dibatasi berdasarkan tanggal pembuatan task. Ringkasan status, pemakaian token pada task di periode tersebut, dan CSV memakai filter yang sama.
- Membuka deliverable membawa Anda ke task dan project yang tepat untuk meninjau diff, timeline, serta approval hasil implementasi.

## AI dan eksekusi task

Perencanaan dan implementasi memakai endpoint serta model yang sama melalui `AI_BASE_URL`, `AI_MODEL`, dan `OPENAI_API_KEY` di `backend/.env`. Contoh untuk 9Router lokal:

```env
AI_BASE_URL=http://localhost:20128/v1
AI_MODEL=deepseek
OPENAI_API_KEY=isi_key_anda
```

API key hanya dibaca backend. Jangan taruh key di frontend atau Git. Settings menampilkan endpoint/model tersanitasi dan menyediakan uji koneksi provider; pemeriksaan itu memakai satu permintaan kecil dan dapat memakai token.

Mimi, Momo, Piko, Mochi, Kiki, Chiko, dan Neko dapat menghasilkan sampai tujuh panggilan model untuk alur penuh. Setiap respons yang menyediakan `usage` dicatat sebagai event token; provider yang tidak mengirim usage tetap dapat dipakai, tetapi laporan tokennya menjadi nol. Laporan token bukan laporan biaya karena tarif berbeda untuk tiap provider/model.

Kiki tidak menjalankan command, test, install, deploy, commit, push, atau merge otomatis. Chiko dan Neko juga melakukan review statis, bukan menjalankan test atau deployment.

## Menjalankan lokal

Di PowerShell, dari root project:

```powershell
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
npm ci
npm run db:up
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev:all
```

Buka `http://localhost:3000`; API berjalan pada `http://localhost:4000`. Gunakan Docker Compose v2 yang mendukung `up --wait`. Untuk build, gunakan `npm run build` setelah `.env` tersedia. Jangan gunakan kredensial development atau host API `0.0.0.0` untuk akses jaringan publik.

## Batasan saat ini

- MVP berjalan lokal untuk satu pemilik/workspace. Login, anggota/role, isolasi akses tim, dan autentikasi belum tersedia.
- Pembatalan kooperatif memakai registry pada proses API lokal yang sama. Multi-process worker memerlukan sinyal lintas proses.
- Recovery restart lokal belum diuji end-to-end dan belum dirancang untuk beberapa instance API/worker.
- Tidak ada kebijakan command/test per project, pengukuran tarif/biaya provider, kontrol kuota, notifikasi eksternal, sinkronisasi GitHub/Teams, backup, atau deployment aman.
- Virtual office memvisualisasikan status task/agent; ini bukan simulasi kehadiran atau gerak bebas yang otonom.

**Status:** production build dan smoke check lokal lulus pada struktur final `backend/` dan `frontend/`. Provider AI belum dikonfigurasi, jadi alur agent end-to-end belum diverifikasi. Lihat hasil verifikasi dan backlog visi virtual office di [docs/MVP_STATUS.md](docs/MVP_STATUS.md).
