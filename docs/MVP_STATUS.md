# Mad Virtual Intellegent — status MVP

## Ringkasan

**Cakupan fitur MVP lokal: 100% terimplementasi pada source. Production build dan smoke check runtime lokal lulus.** Ini memverifikasi jalur dasar aplikasi, bukan alur agent end-to-end dengan provider AI atau kesiapan untuk visi produk penuh.

MVP berarti aplikasi lokal untuk satu pemilik dengan banyak project: pemilik memasukkan path repository, menulis brief terstruktur, meninjau rencana agent, menyetujui perubahan, meninjau worktree/diff, melihat hasil dan laporan, serta memantau status agent melalui dashboard dan virtual office 2D.

## Cakupan MVP lokal

| Area | Status source | Catatan |
| --- | --- | --- |
| Project dan repository lokal | Tersedia | Memeriksa root Git, commit dasar, working tree, dan worktree di luar repository. |
| Brief terstruktur | Tersedia | Jenis task, scope, tujuan, acceptance criteria, batasan, serta template Backend/API dan Frontend/UI. |
| Alur agent | Tersedia | Mimi, Momo, Piko, Mochi opsional, Kiki, Chiko, dan Neko opsional. |
| Persetujuan manusia | Tersedia | Approval dan revisi rencana, brief desain, serta hasil implementasi. |
| Isolasi kode | Tersedia | Branch/worktree terpisah; branch utama tidak disentuh langsung. |
| Pemantauan task | Tersedia | Pencarian, filter, pagination, timeline, retry, pembatalan kooperatif, dan indikator task stale. |
| Recovery startup | Tersedia | Task aktif terputus dipindahkan ke BLOCKED; task QUEUED tanpa job diantrikan ulang. |
| Deliverables dan laporan | Tersedia | Hasil dapat dicari dan membuka task terkait; laporan dan CSV mengikuti project aktif/seluruh workspace serta rentang tanggal pembuatan task; token dirinci per agent dan project bila provider mengirim usage. |
| Virtual Office 2D | Tersedia | Denah dan agent kucing mencerminkan status yang tersimpan. |
| Settings lokal | Tersedia | Health dependency, konfigurasi provider tersanitasi, dan uji koneksi provider. |

## Hasil verifikasi lokal

Verifikasi dijalankan dari folder final `backend/` dan `frontend/` dengan PostgreSQL serta Redis lokal:

- `npm ci` dan `npm run build`: **lulus** untuk frontend dan backend.
- Migrasi asli repository dan seed: **lulus** pada database lokal baru.
- Production web `/`, API health, Settings, Agents, Projects, Tasks, Reports, dan Deliverables: **HTTP 200**; health melaporkan database dan Redis `ok`.
- Filter laporan dengan tanggal valid: **HTTP 200**; tanggal tidak valid: **HTTP 400**.
- Brief smoke-check tersimpan dan masuk antrean; worker memindahkannya ke `BLOCKED` karena `OPENAI_API_KEY` belum dikonfigurasi. Task sementara sudah dibersihkan kembali.

**Belum diverifikasi:** panggilan provider AI, alur lengkap approval sampai implementasi/worktree/diff/QA, pemulihan setelah restart, pembatalan saat worker aktif, dan klik dialog folder Windows. Isi `backend/.env` dengan key provider untuk melanjutkan uji agent end-to-end; jangan masukkan key ke frontend atau Git.

## Backlog visi virtual office lengkap

1. **Kolaborasi tim:** login, anggota workspace, role/permission, kepemilikan project, komentar, dan riwayat keputusan per pengguna.
2. **Keamanan operasional:** autentikasi dan otorisasi API, penyimpanan secret yang aman, audit trail, batas akses filesystem/repository, backup/restore, serta konfigurasi aman untuk akses jaringan.
3. **Eksekusi QA terkendali:** kebijakan command/test yang dapat ditinjau per repository dan runner terisolasi dengan batas waktu, resource, dan akses jaringan.
4. **Reliabilitas worker:** recovery lintas proses/instance, koordinasi Redis, pencegahan job ganda, dan pembersihan worktree yang dapat dipulihkan.
5. **Virtual office interaktif:** animasi berjalan dan aktivitas yang mengikuti event task nyata, interaksi karakter, ruang meeting, preferensi gerak, aksesibilitas, dan layout responsif.
6. **Integrasi kerja:** GitHub/Git provider, Teams, notifikasi eksternal, webhook, dan status CI/deployment.
7. **Biaya dan operasional:** harga per provider/model, anggaran dan quota, metrik performa agent, deployment, monitoring, serta prosedur rollback.

## Batas penggunaan

- Jangan expose API ke jaringan publik sebelum autentikasi dan otorisasi tersedia.
- Provider token hanya tercatat ketika respons menyediakan field usage; jumlah token tidak dikonversi menjadi biaya.
- Pembatalan cooperative berlaku untuk worker pada proses lokal sama. File yang telah ditulis tetap berada di worktree.
- Agent tidak menjalankan command, test, install, commit, push, merge, atau deployment otomatis.
- Build dan smoke runtime lokal sudah diverifikasi; uji provider AI dan jalur agent end-to-end masih tertunda karena API key belum dikonfigurasi.
