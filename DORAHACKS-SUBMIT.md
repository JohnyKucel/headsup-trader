# DoraHacks submit — HeadsUp Trader (Even Realities Heads Up)

Siap submit. Parent yang eksekusi form DoraHacks di browser (subagent tidak bisa browser).
Deadline: Senin 30 Nov 2026 02:59 WIB.

## Proyek

- **Judul:** HeadsUp Trader
- **Repo publik:** https://github.com/JohnyKucel/headsup-trader
- **Commit:** 4066ccbe0831a8101cf324bb26bc5e7c33e5c9bc (branch main, 62 file, 3,1 MB)
- **Video demo:** `video/out/headsup-trader-demo.mp4` di repo (90 detik, 1280x720, 30fps, H.264, 1,5 MB)
- **Track:** 02 Crypto & DeFi (utama) + 01 Messaging & News (kedua)
- **Tim:** solo

## Deskripsi singkat (untuk form)

**Masalah:** Trader kripto harus menatap HP terus untuk harga, berita, dan eksekusi — tidak hands-free dan tidak glanceable.

**Buat siapa:** Trader kripto yang pakai kacamata Even Realities G2 dan mau pantau pasar + bertindak tanpa pegang HP.

**Cara kerja:** HeadsUp Trader menampilkan harga live Hyperliquid testnet (BTC/ETH/SOL) + digest 1-baris channel Telegram kripto publik di kacamata G2. Tap berita → layar TRADE aset terkait (linkage). Dua tap konfirmasi → order terisi, dilabeli PAPER. Executor testnet (EIP-712 signing, terverifikasi end-to-end) sudah dibangun; mode saat ini PAPER karena faucet testnet menolak wallet throwaway (butuh deposit mainnet dulu) — executor aktif otomatis begitu wallet terdanai. Semua data asli (harga live + berita asli), tanpa mock.

## Feature requests (maks 5 — untuk tim API)

1. **Even Hub SDK — screenshot kacamata di simulator Linux headless mengembalikan frame hijau penuh.** Endpoint `/api/screenshot/glasses` tidak mengomposit layer teks LVGL ke framebuffer tangkapan (template resmi pun sama). Minta jalur screenshot yang benar-benar menangkap render kacamata, atau dokumentasi capture headless.
2. **Even Hub SDK — font G2 tidak punya glyph emoji** ("glyph dsc. not found" untuk bendera/emoji di teks berita). Minta fallback glyph emoji atau daftar glyph yang didukung, supaya teks berita tidak rusak di kacamata.
3. **Even Hub SDK — HMR/dev reload merusak bridge.** Setelah reload, `createStartUpPageContainer` mengembalikan 1 (startup page singleton) dan app jatuh ke mock. Minta re-init bridge yang aman untuk hot reload.
4. **Hyperliquid testnet faucet — `claimDrip` menolak alamat yang belum pernah deposit di mainnet.** Ini memblokir developer testnet-only tanpa riwayat mainnet. Minta jalur pendanaan testnet-only untuk builder hackathon.
5. **Hyperliquid testnet CCTP — deposit ke recipient tanpa mainnet HyperCore state gagal diam-diam.** Burn + atestasi + mint semua jalan, tapi kredit tidak pernah mendarat (terverifikasi live). Minta error eksplisit / pre-check, bukan kegagalan diam-diam.

## Yang BELUM diputuskan — parent/Grey harus putuskan SEBELUM submit

- **Akun DoraHacks:** submit butuh akun DoraHacks (login + identitas). Belum dibuat.
- **Alamat payout USDT:** kandidat = wallet agent Solana 84kze6gbRmfzNDtAjKh3tGkyVrBosZgho4f95ermsDEZ (sudah dipakai payout make.fun) — TAPI butuh konfirmasi Grey dulu, jangan asumsi (NOTES.md §8).
- **Lisensi DoraHacks ToS (L4 Commercial):** platform dapat lisensi perpetual/irrevocable/worldwide/transferable/sublicensable/royalty-free untuk memakai, memodifikasi, menjual, dan mengeksploitasi submission secara komersial. Grey harus tahu ini sebelum submit (NOTES.md §2, §10).
- **Video di form:** DoraHacks biasanya minta URL video. MP4 ada di repo; parent putuskan: link file repo mentah, atau upload ke YouTube (unlisted) dulu.

## Verifikasi (29 Nov 2026 ~09:3x WIB)

- Stack hidup: backend :3101 `/health` ok paper-testnet executor paper withdrawable 0; Vite :5173 200; simulator :18765 200.
- Video: 90,0 detik, 1.519.913 byte, terverifikasi visual v2 (frame 300/2025/2325 lolos).
- Repo: PUBLIK, main = 4066ccb, remote `git ls-remote` cocok. File wallet (`server/hl-testnet-wallet.json`) TIDAK ada di remote (API 404). Secret sweep staged tree: 0 temuan.
- Mode PAPER, tanpa dana nyata. Tidak ada deposit mainnet, tidak ada CCTP, tidak ada live trade.
