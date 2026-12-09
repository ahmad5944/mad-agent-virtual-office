# Mad Virtual Intellegent — status MVP

## Ringkasan

**Cakupan fitur MVP lokal: 100% terimplementasi pada source. Production build dan smoke check runtime lokal lulus.** Ini memverifikasi jalur dasar aplikasi, bukan alur agent end-to-end dengan provider AI atau kesiapan untuk visi produk penuh.

Estimasi progres saat ini: **MVP lokal 100% di source, sekitar 75% terverifikasi end-to-end, dan visi produk lengkap sekitar 46%**. Persentase visi adalah perkiraan berdasarkan backlog di bawah, bukan metrik otomatis; integrasi provider, multi-user, dan hardening operasional masih membatasi cakupannya.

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
| Settings lokal | Tersedia | Health dependency, konfigurasi provider, penyimpanan key hanya di backend `.env`, dan uji koneksi provider. Endpoint simpan menolak koneksi non-loopback. |

## Hasil verifikasi lokal

Verifikasi dijalankan dari folder final `backend/` dan `frontend/` dengan PostgreSQL serta Redis lokal:

- `npm ci` dan `npm run build`: **lulus** untuk frontend dan backend.
- Migrasi asli repository dan seed: **lulus** pada database lokal baru.
- Production web `/`, API health, Settings, Agents, Projects, Tasks, Reports, dan Deliverables: **HTTP 200**; health melaporkan database dan Redis `ok`.
- Filter laporan dengan tanggal valid: **HTTP 200**; tanggal tidak valid: **HTTP 400**.
- Brief smoke-check tersimpan dan masuk antrean; worker memindahkannya ke `BLOCKED` karena `OPENAI_API_KEY` belum dikonfigurasi. Task sementara sudah dibersihkan kembali.

### Pembaruan 8–9 Desember 2026

- Form Settings AI menyimpan endpoint/model dan key lokal ke `backend/.env`; API key tidak dikembalikan pada respons settings. Endpoint perubahan dibatasi ke koneksi loopback.
- `npm run build`: **lulus** setelah cache Next.js lokal yang rusak dibersihkan.
- Docker Desktop, PostgreSQL, dan Redis berhasil dinyalakan; health API kembali `ok` dengan database dan Redis `ok`.
- Dashboard `/`, Settings API, Projects, Agents, Tasks, Reports, dan Deliverables: **HTTP 200**. Simpan/baca ulang endpoint-model Settings diuji tanpa key nyata; status provider tetap `not_configured`.
- Panggilan AI provider belum dilakukan karena tidak ada key valid yang disimpan. Jangan gunakan kembali key yang pernah ditempel di chat; rotasi terlebih dahulu.
- Status dan lokasi agent virtual kini mengikuti agent yang benar-benar ditugaskan ke task aktif. Agent lain tidak lagi ikut terlihat bekerja pada task yang sama; panel agent menampilkan ruang aktifnya. API `/agents` serta dashboard kembali lulus smoke check setelah restart.
- Perpindahan agent ke ruang tujuan mendapat animasi masuk singkat. Settings menambahkan pilihan untuk mengurangi animasi yang disimpan lokal; preferensi reduced-motion sistem operasi tetap berlaku.
- Perpindahan agent antar-ruang kini dianimasikan dari posisi sebelumnya, melewati koridor hallway, lalu menuju posisi ruang tujuan. Agent tujuan disembunyikan sementara agar karakter tidak terlihat ganda; gerak ini berhenti saat preferensi reduced-motion aktif.
- Task yang menunggu persetujuan kini memetakan agent pemilik keputusan ke status WAITING: Momo untuk rencana, Mochi untuk brief desain, dan Kiki untuk review implementasi. Lokasi ruang mengikuti role; feed virtual office ikut menampilkan keputusan yang menunggu.
- Topbar menyediakan pusat notifikasi untuk task yang menunggu persetujuan/review atau terblokir. Daftar mengikuti project aktif, menampilkan alasan BLOCKED bila tersedia, dan membuka task terkait dengan filter yang sesuai.
- Notifikasi kini memakai endpoint actionable tersendiri yang menghitung semua task relevan tanpa terpotong batas 50 item daftar tugas. Isi dan jumlah notifikasi diperbarui berkala serta difilter berdasarkan project aktif.
- Memilih notifikasi kini mencari task berdasarkan ID unik dan statusnya, sehingga judul yang sama tidak membuka task lain secara keliru.
- Dropdown notifikasi memiliki tautan ke daftar lengkap task actionable dengan filter khusus, termasuk task BLOCKED.
- Task BLOCKED menampilkan alasan terakhir yang tersimpan (termasuk pemulihan setelah restart dan antrean Redis) langsung di kartu task, serta tetap menyediakan timeline untuk konteks.
- Untuk penyebab terkait provider/key atau repository/worktree, kartu BLOCKED memberi jalan pintas ke Settings AI atau pengaturan Projects.
- Agent yang dipilih di denah kini mendapat penanda visual konsisten di ruang kantor dan status pilihan ARIA; tombol karakter serta workstation juga memiliki indikator fokus keyboard.
- Jika pengiriman ulang gagal karena Redis tidak tersedia, task kembali BLOCKED dengan alasan kegagalan baru di timeline/kartu, sehingga tidak menyisakan pesan blokir lama yang menyesatkan.
- Transisi retry memakai klaim status atomik; klik berulang hanya dapat mendaftarkan satu retry untuk task yang sama. Pemulihan kegagalan antrean pada task baru, retry, atau approval hanya mengembalikan status jika task belum berubah sejak percobaan antrean dimulai.

**Belum diverifikasi:** panggilan provider AI, alur lengkap approval sampai implementasi/worktree/diff/QA, pemulihan setelah restart, pembatalan saat worker aktif, dan klik dialog folder Windows. Isi `backend/.env` dengan key provider untuk melanjutkan uji agent end-to-end; jangan masukkan key ke frontend atau Git.

Settings menyediakan form untuk menyimpan endpoint, model, serta API key langsung ke backend `.env`; key kosong mempertahankan key yang sudah tersimpan. Nilai key tidak dikembalikan ke frontend. Uji provider tetap perlu dilakukan dengan key valid yang tidak pernah dibagikan melalui chat.

## Backlog visi virtual office lengkap

1. **Kolaborasi tim:** login, anggota workspace, role/permission, kepemilikan project, komentar, dan riwayat keputusan per pengguna.
2. **Keamanan operasional:** autentikasi dan otorisasi API, penyimpanan secret yang aman, audit trail, batas akses filesystem/repository, backup/restore, serta konfigurasi aman untuk akses jaringan.
3. **Eksekusi QA terkendali:** kebijakan command/test yang dapat ditinjau per repository dan runner terisolasi dengan batas waktu, resource, dan akses jaringan.
4. **Reliabilitas worker:** recovery lintas proses/instance, koordinasi Redis, pencegahan job ganda, dan pembersihan worktree yang dapat dipulihkan.
5. **Virtual office interaktif:** denah, ruang, animasi status dan jalur hallway, lokasi agent aktif, preferensi mengurangi animasi, dan keterkaitan assignment task tersedia; interaksi karakter, aksesibilitas menyeluruh, serta layout responsif lanjutan masih tersisa.
6. **Integrasi kerja:** GitHub/Git provider, Teams, notifikasi eksternal, webhook, dan status CI/deployment.
7. **Biaya dan operasional:** harga per provider/model, anggaran dan quota, metrik performa agent, deployment, monitoring, serta prosedur rollback.

## Batas penggunaan

- Jangan expose API ke jaringan publik sebelum autentikasi dan otorisasi tersedia.
- Provider token hanya tercatat ketika respons menyediakan field usage; jumlah token tidak dikonversi menjadi biaya.
- Pembatalan cooperative berlaku untuk worker pada proses lokal sama. File yang telah ditulis tetap berada di worktree.
- Agent tidak menjalankan command, test, install, commit, push, merge, atau deployment otomatis.
- Build dan smoke runtime lokal sudah diverifikasi; uji provider AI dan jalur agent end-to-end masih tertunda karena API key belum dikonfigurasi.
