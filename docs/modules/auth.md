# Modul Auth (OTP email, password cadangan, PIN opsional)

Lokasi: `src/modules/auth/`. Prefix route: `/api/v1/auth`.

Kredensial utama adalah OTP yang dikirim ke email. Password (argon2, `users.password_hash`) wajib diisi di registrasi dan dipakai sebagai login cadangan bila OTP tidak sampai; kolomnya nullable karena akun Google dan akun lama tidak punya. PIN 6 digit adalah lapisan kedua opsional yang diaktifkan user sendiri, diminta setiap login atau hanya dari device yang belum dipercaya. Google OAuth tetap ada dan tunduk pada PIN yang sama; user Google tidak diwajibkan punya password (alur ganti atau atur password belum digambar di Miro, belum dibuat).

| File                     | Tanggung jawab                                                                               |
| ------------------------ | -------------------------------------------------------------------------------------------- |
| `auth.router.ts`         | route, rate limiter per grup, swagger JSDoc                                                  |
| `auth.controller.ts`     | ambil input, panggil service, kirim token/pinToken (cookie untuk web, body untuk mobile)     |
| `auth.service.ts`        | identify, registrasi, login OTP, tantangan PIN, lupa PIN, login provider, pencatatan attempt |
| `session.service.ts`     | terbit token, refresh + rotasi + reuse detection, logout, daftar/cabut sesi, security alert  |
| `pin.service.ts`         | verifikasi PIN dengan lockout, set/ganti/hapus PIN via OTP, kebijakan, tolak PIN lemah       |
| `device.service.ts`      | device tepercaya: cek, catat, daftar, cabut                                                  |
| `otp.service.ts`         | generate/verify OTP (6 digit, SHA-256, 5 menit, maks 5 percobaan), by userId atau by email   |
| `otp-mail.ts`            | subjek email per purpose, `sendOtpEmail`, `sendSecurityNotice`                               |
| `token.service.ts`       | JWT sign/verify, refresh token acak 40 byte, hash SHA-256                                    |
| `google-auth.service.ts` | OAuth 2.0 Google: auth URL dengan `state` JWT, tukar code, tautkan/buat user                 |
| `dto/`                   | satu DTO per endpoint; `DeviceInfoDTO` di-extend oleh DTO yang bisa membawa identitas device |

Konstanta penting:

| Nama                           | Nilai                                          |
| ------------------------------ | ---------------------------------------------- |
| Access token                   | 1 jam                                          |
| Refresh token                  | 30 hari, hard cap family 90 hari               |
| Jendela toleransi race refresh | 5 menit                                        |
| Registration token             | 15 menit                                       |
| pinToken (tantangan PIN)       | 5 menit                                        |
| OTP                            | 6 digit, 5 menit, 5 percobaan, cooldown 60 dtk |
| PIN                            | 6 digit, 5 salah → kunci 15 menit per user     |
| Maks sesi aktif per user       | 5 (family tertua dicabut)                      |

Rate limiter per IP (dilewati saat `NODE_ENV=test`): verifikasi OTP/PIN 20 per 15 menit, kirim OTP 10 per jam (hanya hitung yang sukses), refresh 30 per 15 menit.

`deviceId` dan `deviceLabel` opsional di `register/complete` dan `login/verify-otp`. Client yang ingin memakai kebijakan PIN `NEW_DEVICE` harus membuat `deviceId` stabil (UUID di secure storage atau localStorage) dan mengirimnya setiap login. Tanpa `deviceId`, device tidak pernah dianggap tepercaya.

---

## 1. Identify: satu pintu untuk daftar dan login

```
POST /auth/identify { email }
  ├─ akun ada & aktif        → kirim OTP LOGIN     → 200 { mode: "LOGIN" }
  ├─ akun SUSPENDED/INACTIVE → 403, tidak ada OTP
  └─ belum ada / soft-deleted→ kirim OTP REGISTER  → 200 { mode: "REGISTER" }

POST /auth/otp/resend { email, purpose: REGISTER | LOGIN }
  → 429 kalau OTP terakhir < 60 detik. Respons selalu sama untuk LOGIN
    walau akun tidak ada, supaya endpoint ini tidak jadi oracle status akun.
```

Karena satu email selalu satu akun, cek silang dengan Google otomatis: akun yang dibuat lewat Google mendapat `mode: "LOGIN"` di sini dan bisa masuk lewat OTP tanpa langkah tambahan.

```
POST /auth/password-option { email }   → 200 { available: boolean }
```

`available` true hanya bila akun ada, ACTIVE, tidak dihapus, dan punya `password_hash`. Tidak membedakan "belum terdaftar" dari "terdaftar tanpa password" (akun Google/lama) dan tidak mengirim email. Web memakainya untuk menampilkan tombol "Masuk dengan password" hanya bila bisa dipakai. Tetap memberi petunjuk status akun, jadi dibatasi 30 per 15 menit per IP (`lookupLimiter`).

## 2. Registrasi

```
POST /auth/register/verify-otp { email, code }
  → verifikasi OTP REGISTER → 200 { registrationToken (15 menit), fullName | null }
  → 403 kalau email milik akun SUSPENDED

POST /auth/register/complete { registrationToken, fullName, password, passwordConfirmation, deviceId?, deviceLabel? }
  → 400 kalau password ≠ konfirmasi (password 8–128 karakter)
  → upsert User by email dengan passwordHash. Record soft-deleted diaktifkan kembali:
    deletedAt=null, status=ACTIVE, PIN lama dihapus, device lama dicabut
  → upsert UserAuthProvider LOCAL (providerUid = email)
  → completeLogin → 201 { pinRequired: false, ...user, accessToken?, refreshToken? }
```

## 3. Login: OTP, lalu PIN bila diminta

```
POST /auth/login/verify-otp { email, code, deviceId?, deviceLabel? }
  → user tidak ada → catat FAILED USER_NOT_FOUND, 400
  → status ≠ ACTIVE → catat FAILED ACCOUNT_INACTIVE, 403
  → OTP salah → catat FAILED OTP_INVALID, 400 (OTP hangus setelah 5 salah)
  → deviceTrusted = TrustedDevice(userId, deviceId) ada & belum dicabut
  ├─ PIN diminta (pinHash ada, dan policy ALWAYS atau device tidak tepercaya)
  │    → 200 { pinRequired: true, pinToken }     (web: pinToken di cookie httpOnly, body tanpa token)
  └─ tidak → completeLogin → 200 { pinRequired: false, ...user, token }

POST /auth/login/pin/verify { pinToken?, pin }        pinToken dari body (mobile) atau cookie (web)
  → pinToken invalid/kadaluarsa → 401
  → PIN terkunci → catat PIN_LOCKED, 423
  → PIN salah → catat PIN_INVALID, 401 "sisa N percobaan"; salah ke-5 → kunci 15 menit, 423
  → benar → counter direset, completeLogin → 200 { pinRequired: false, ...user, token }, cookie pinToken dihapus
```

### Login cadangan: password

```
POST /auth/login/password { email, password, deviceId?, deviceLabel? }
  → email tak dikenal / akun tanpa password / password salah → 401 pesan sama (catat USER_NOT_FOUND atau PASSWORD_INVALID)
  → status ≠ ACTIVE (password benar) → catat ACCOUNT_INACTIVE, 403
  → lalu jalur yang sama dengan login OTP: tantangan PIN bila diminta, kalau tidak token
```

Batas gagal masuk satu untuk dua jalur: 5 kegagalan (OTP_INVALID atau PASSWORD_INVALID) per email + IP dalam 15 menit sejak login sukses terakhir → 429 `auth.login.lockedOut` di `login/verify-otp` maupun `login/password`, sebelum kredensial dicek. Dihitung dari `LoginAttempt`, tanpa kolom baru.

`completeLogin` adalah titik akhir semua jalur sukses: catat `LoginAttempt` SUCCESS, upsert `TrustedDevice` (kalau ada deviceId), kirim email "login dari perangkat baru" bila device ini belum tepercaya dan user sudah punya device lain, lalu terbitkan token.

### Lupa PIN di tengah login

```
POST /auth/login/pin/forgot { pinToken? }       → OTP RESET_PIN ke email (cooldown 60 detik)
POST /auth/login/pin/reset  { pinToken?, code, newPin }
  → verifikasi OTP RESET_PIN, tolak PIN lemah
  → simpan PIN baru, cabut SEMUA sesi (PIN_RESET) dan semua device tepercaya
  → email pemberitahuan, completeLogin → 200 dengan token
```

## 4. Mengelola PIN (butuh JWT)

```
GET   /auth/pin/status                  → { enabled, policy, lockedUntil | null }
POST  /auth/pin/set/request             → OTP SET_PIN (cooldown 60 detik)
POST  /auth/pin/set { code, pin, policy? }   → aktifkan atau ganti. Email pemberitahuan
POST  /auth/pin/remove/request          → OTP REMOVE_PIN (400 kalau PIN belum aktif)
POST  /auth/pin/remove { code }         → nonaktifkan, policy kembali ALWAYS. Email pemberitahuan
PATCH /auth/pin/policy { pin, policy }  → ubah ALWAYS ↔ NEW_DEVICE, butuh PIN saat ini
```

PIN yang ditolak: bukan tepat 6 digit (validasi DTO), atau ada di daftar lemah di `pin.service.ts` (000000, 123456, 654321, 121212, dan sejenisnya).

Set atau ganti PIN tidak mencabut sesi. Reset PIN lewat jalur lupa PIN mencabut semua sesi, karena itu kejadian keamanan.

## 5. Device tepercaya (butuh JWT)

```
GET    /auth/devices?deviceId=<milik-client>  → daftar device aktif, isCurrent menandai yang dikirim di query
DELETE /auth/devices/:id                      → cabut. Login berikutnya dari device itu diminta PIN lagi (policy NEW_DEVICE)
```

## 6. Sesi dan refresh token

Tidak berubah dari v1, hanya pindah ke `session.service.ts`:

```
POST   /auth/refresh-token { refreshToken? }  rotasi; 409 saat race antar tab; reuse token ROTATED di luar
                                              jendela 5 menit → seluruh family dicabut (REUSE_DETECTED) + email
                                              security-alert sekali; revoke lain (logout, dsb) → 401 biasa
POST   /auth/logout { refreshToken? }
GET    /auth/sessions                         satu per family, isCurrent
DELETE /auth/sessions/:sessionId              400 kalau sesi saat ini
DELETE /auth/sessions/others
```

JWT access token berisi `{ id, role, familyId }`.

## 7. Google OAuth

```
GET /auth/google              → redirect ke Google (state = JWT anti-CSRF)
GET /auth/google/callback     → tautkan ke akun email yang sama, atau buat user baru tanpa password
  ├─ PIN diminta (pinHash ada; device dianggap tidak tepercaya karena redirect tidak bawa deviceId)
  │    → cookie httpOnly pinToken, redirect FRONTEND_URL/auth/google/callback?step=pin
  │      frontend lalu POST /auth/login/pin/verify { pin } (pinToken dari cookie)
  └─ tidak → cookie access+refresh, redirect FRONTEND_URL/auth/google/callback
  gagal → redirect FRONTEND_URL/login?error=google_auth_failed
```

Google callback selalu memakai cookie karena berupa redirect browser, tidak ada mode mobile.

## 8. Email yang dikirim

| Template             | Kapan                                                                          |
| -------------------- | ------------------------------------------------------------------------------ |
| `otp.hbs`            | REGISTER, LOGIN, SET_PIN, REMOVE_PIN, RESET_PIN. Gagal kirim → request 500     |
| `security-alert.hbs` | reuse refresh token terdeteksi                                                 |
| `notification.hbs`   | login dari perangkat baru; PIN diaktifkan/diubah/dihapus/direset (best-effort) |

## 9. LoginAttempt

`status` SUCCESS atau FAILED, `failureReason`: USER_NOT_FOUND, ACCOUNT_INACTIVE, OTP_INVALID, PASSWORD_INVALID, PIN_INVALID, PIN_LOCKED. Dipakai riwayat login di modul user dan batas gagal masuk OTP + password (lihat bagian password). OTP juga dibatasi per kode (5 percobaan), PIN per user (`pinFailedAttempts`, `pinLockedUntil`).

## 10. Cara memperluas

- Tambah purpose OTP: enum `OtpPurpose` di schema dan `OTP_EMAIL_SUBJECT` di `otp-mail.ts`. Kalau boleh di-resend publik, tambah ke `EMAIL_RESENDABLE`.
- Provider OAuth lain: buat service seperti `google-auth.service.ts` lalu panggil `authService.loginWithProvider(user, meta)`, yang sudah menangani cek status dan tantangan PIN.
- Faktor kedua lain (TOTP, passkey): implementasikan di service sendiri, lalu di `verifyLoginOtp` ganti `pinService.isRequired` dengan pemilihan faktor. `pinToken` dan `login/pin/verify` bisa dijadikan pola umum "challenge token".
