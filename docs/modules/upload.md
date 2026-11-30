# Modul Upload

Lokasi: `src/modules/upload/`. Prefix route: `/api/v1/upload`. Semua endpoint butuh JWT.

| File                                       | Tanggung jawab                                               |
| ------------------------------------------ | ------------------------------------------------------------ |
| `upload.router.ts`                         | route + rantai middleware upload                             |
| `upload.controller.ts`                     | upload, presign, delete                                      |
| `upload.service.ts`                        | delegasi ke provider, pencatatan `UserFile`, otorisasi hapus |
| `upload.factory.ts`                        | pilih provider dari `STORAGE_PROVIDER`                       |
| `providers/cloudinary.provider.ts`         | upload via `upload_stream`, delete via `uploader.destroy`    |
| `providers/r2.provider.ts`                 | S3 PutObject/DeleteObject, presigned PUT URL                 |
| `interfaces/storage-provider.interface.ts` | kontrak `IStorageProvider`: `upload`, `delete`, `presign?`   |
| `dto/presign.dto.ts`                       | `filename`, `contentType` (daftar tertentu), `folder?`       |
| `src/middleware/upload.middleware.ts`      | multer + validasi tipe dan ukuran                            |

## Alur upload multipart

```
POST /upload?folder=avatars   multipart/form-data, field "file"
  → uploadSingle("file")   multer memory storage, limit UPLOAD_MAX_MB (default 10) → 413 kalau lebih
                           MIME dari header harus salah satu: image/jpeg, png, webp, gif, svg+xml, application/pdf
  → requireFile            400 kalau tidak ada file
  → validateFileType       baca magic bytes (file-type). Harus terdeteksi, ada di daftar, dan cocok dengan MIME yang diklaim.
                           SVG dan PDF dilewati karena tidak punya signature yang dikenali file-type
  → service.upload(file, { folder }, userId)
       → provider.upload → { url, key, provider }
       → catat UserFile { userId, key, url, provider }
  → 201 { url, key, provider }
```

Key: `<folder>/<uuid>` (R2) atau public_id Cloudinary. `folder` berasal dari query string dan diteruskan apa adanya ke provider.

## Presigned URL (R2 saja)

```
POST /upload/presign { filename, contentType, folder? }
  → 501 kalau provider aktif bukan R2
  → { url (PUT, kadaluarsa), key, expiresAt }
```

Client mengunggah langsung ke R2 dengan PUT ke `url`. Server tidak mencatat `UserFile` untuk jalur ini, jadi file presign tidak bisa dihapus lewat `DELETE /upload` oleh pemiliknya, hanya oleh admin kalau key-nya diketahui. Kalau butuh pelacakan, tambahkan endpoint konfirmasi setelah PUT sukses.

## Hapus

```
DELETE /upload { key }
  → 400 kalau key kosong
  → 404 kalau tidak ada di UserFile
  → 403 kalau bukan pemilik dan bukan ADMIN/SUPERADMIN
  → provider.delete(key), hapus record
```

Method internal `deleteOwnedByUrl(url, userId)` menghapus file berdasarkan URL, best-effort: file yang tidak tercatat diabaikan, kegagalan storage hanya di-log. Saat ini tidak dipakai modul lain (fitur ganti avatar di modul user dihapus 8 Nov 2026).

## Konfigurasi

| Env                                                                                            | Keterangan                       |
| ---------------------------------------------------------------------------------------------- | -------------------------------- |
| `STORAGE_PROVIDER`                                                                             | `cloudinary` (default) atau `r2` |
| `UPLOAD_MAX_MB`                                                                                | batas ukuran, default 10         |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`                         | untuk Cloudinary                 |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL` | untuk R2                         |

## Menambah provider

Implementasikan `IStorageProvider`, daftarkan di `upload.factory.ts`, tambah nilai ke tipe `provider` di `UploadResult`. `presign` opsional.
