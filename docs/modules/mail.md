# Modul Mail

Lokasi: `src/modules/mail/`. Tidak punya endpoint. Dipakai modul auth.

## MailService

```ts
sendEmail(to: string, subject: string, templateName: string, context: object): Promise<void>
```

- Transport: nodemailer `service: "gmail"` dengan `MAIL_USER`/`MAIL_PASSWORD` (App Password Gmail). Saat `NODE_ENV=test` transport diarahkan ke `localhost:1025` (Mailhog) supaya tidak mengirim email sungguhan.
- Template: `templates/<templateName>.hbs`, dibaca dari disk dan dikompilasi Handlebars setiap kirim. Handlebars meng-escape nilai secara default, jadi user agent atau nama yang mengandung HTML aman.
- Pengirim: `"Teman Ngobrol" <MAIL_USER>`. Ganti nama pengirim di `mail.service.ts`.
- Gagal kirim → throw string `"Error sending email"`. Pemanggil yang memutuskan: OTP gagal kirim menjadi 500 ke user, alert keamanan hanya di-log.

Folder `templates` disalin ke `dist/` saat `npm run build` (script `copy-files`), karena `tsc` tidak menyalin `.hbs`.

## Template

| File                 | Context yang dipakai                                               | Dipakai oleh                                                |
| -------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------- |
| `otp.hbs`            | `subject`, `code`                                                  | REGISTER, LOGIN, SET_PIN, REMOVE_PIN, RESET_PIN             |
| `security-alert.hbs` | `customerName`, `detectedAt`, `ipAddress`, `userAgent`, `loginUrl` | reuse refresh token                                         |
| `notification.hbs`   | `title`, `body`                                                    | login perangkat baru; PIN diaktifkan/diubah/dihapus/direset |
| `example.hbs`        | contoh                                                             | tidak dipakai                                               |

Template HTML memakai gaya inline di `_layout.hbs` dan tiap template per bahasa (`id`, `en`) agar kompatibel di berbagai klien email. Tanda gambar SVG tidak dipakai di email (tidak didukung Gmail).

## Saat test

Integration test tidak butuh Mailhog: `test/integration/helpers.ts` memasang `jest.spyOn(MailService.prototype, "sendEmail")` yang menyimpan `context.code` ke `mailbox.lastCode`. Unit test memberi mock `{ sendEmail: jest.fn() }` lewat constructor.

## Mengganti provider email

Hanya `mail.service.ts` yang perlu diubah. Pertahankan signature `sendEmail` supaya auth tidak tersentuh. Untuk provider berbasis API (Resend, SES, Postmark), render HTML dengan `renderTemplate` lalu kirim lewat SDK mereka.

## Bahasa

Template disimpan per bahasa di `templates/<locale>/<nama>.hbs` (`id`, `en`). `sendEmail(to, subject, template, context, locale?)` memakai locale request aktif bila `locale` tidak diberikan. Subjek dan isi notifikasi diambil dari katalog `mail.*` di `src/i18n/locales`. Lihat [../i18n.md](../i18n.md).
