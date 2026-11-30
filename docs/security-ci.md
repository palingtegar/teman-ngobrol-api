# CI keamanan

Workflow `.github/workflows/security.yml` berjalan di setiap pull request, setiap push ke `main`, setiap Senin 08.00 WIB (dependency bisa jadi rentan walau kode tidak berubah), dan manual lewat tab Actions.

| Job                   | Alat                                                                       | Gagal kalau                                                                             |
| --------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Dependency rentan     | `npm audit --omit=dev --audit-level=high`                                  | ada dependency production dengan severity high atau critical                            |
| Secret di riwayat git | gitleaks                                                                   | ada token, kunci, atau password di commit mana pun                                      |
| Analisis kode         | Semgrep 1.141.0, ruleset p/javascript, p/typescript, p/nodejs, p/expressjs | ada pola berbahaya di `src prisma` (mis. input request ke `eval`, respons tanpa escape) |

`.github/dependabot.yml` membuka PR update dependency setiap Senin (minor dan patch digabung satu PR) dan update GitHub Actions setiap bulan. Update keamanan dibuka segera oleh GitHub tanpa menunggu jadwal.

Yang **tidak** dicakup CI ini: celah logika (otorisasi salah, data bocor lintas user) dan konfigurasi server yang di-deploy. Untuk yang pertama pakai `cloudflare/security-audit-skill`; untuk yang kedua scan DAST (OWASP ZAP) ke staging.

## Menjalankan lokal

```sh
# dependency
npm audit --omit=dev --audit-level=high

# secret (brew install gitleaks)
gitleaks git . --no-banner

# analisis kode (butuh uv: https://docs.astral.sh/uv/)
uvx --with 'pydantic==2.11.7' semgrep@1.141.0 scan --config p/javascript --config p/typescript --config p/nodejs --config p/expressjs --exclude src/generated --metrics off --error src prisma

# lint workflow (brew install actionlint)
actionlint .github/workflows/*.y*ml
```

## Keadaan saat dipasang (3 November 2026)

- gitleaks: bersih.
- Semgrep: 0 temuan.
- npm audit (production): 0 high/critical setelah upgrade 3 November (`nodemailer` 7 → 10.1.7, `handlebars` 4.7.10, `multer` 2.5.0, dan perbaikan transitif lewat `npm audit fix`). Sisa 4 moderate yang butuh major upgrade: `file-type` (versi 17+ hanya ESM) dan `swagger-jsdoc` lewat `glob`/`minimatch` (hanya membaca file sumber saat start).

## Versi Node

Project ini mewajibkan Node **22.23.4 ke atas** di jalur 22, atau **24.22.1 ke atas** di jalur 24:

- `.nvmrc` berisi `22.23.4`. Dipakai `nvm use` lokal dan `actions/setup-node` di CI (`node-version-file: .nvmrc`).
- `engines.node` di `package.json`: `^22.23.4 || >=24.22.1`.
- `.npmrc` berisi `engine-strict=true`, jadi `npm install` gagal di Node yang lebih lama.

Alasannya: 22.23.4 berisi patch advisory Node 20 Oktober 2026 (Brotli RCE). Node 20 berhenti menerima patch sejak April 2026 dan Node 18 lebih lama lagi, jadi keduanya tidak diizinkan.

Saat Node merilis security release baru (cek https://nodejs.org/en/blog/vulnerability), naikkan ketiga tempat di atas bersamaan, juga image Docker kalau project memakai Dockerfile (pin tag persis, mis. `node:22.23.4-bookworm-slim`, bukan `node:22`).

## Kalau job gagal

- **npm audit**: jalankan `npm audit --omit=dev`, perbarui paket yang disebut (`npm audit fix`, atau upgrade manual untuk major), lalu typecheck dan test. Kalau celah tidak berlaku untuk project ini dan belum ada perbaikan, catat alasannya di PR; jangan menurunkan `--audit-level`.
- **gitleaks**: secret yang sudah ter-commit dianggap bocor. Rotasi secret itu dulu, baru hapus dari kode. Menghapus commit tidak cukup.
- **Semgrep**: perbaiki kodenya. Kalau temuan keliru (false positive), tambahkan komentar `// nosemgrep: <rule-id>` di baris itu beserta alasannya.
