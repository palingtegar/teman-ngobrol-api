# Peta Proyek Teman Ngobrol

**Teman Ngobrol** (`@temanngobrol_idn`) adalah platform edukasi dan studi lanjut (event/webinar, info beasiswa, produk digital, mentoring, dan merchandise).

## Sumber Kebenaran Desain

| Hal | Tempat | Tautan |
| --- | --- | --- |
| ERD Utama, ERD per Modul, Flowchart & Roadmap | Miro — "Teman Ngobrol ERD and flowchart" | https://miro.com/app/board/uXjVEI3od9A=/ |
| Schema Database (Source of Truth) | Prisma multi-file schema | `prisma/schema/*.prisma` |
| API Contract | Swagger / OpenAPI | `http://localhost:8005/api/docs` |

## Pembagian Modul (Rumpun Domain)

Struktur board Miro disusun ke samping (kolom per modul) agar setiap modul bebas berkembang ke bawah:

| Kolom | Rumpun Modul | Schema Prisma | Status |
| --- | --- | --- | --- |
| 0 | Overview, Roadmap & Main ERD | — | Desain & roadmap aktif |
| 1 | Auth, User & Upload | `user.prisma`, `auth.prisma`, `upload.prisma` | Aktif (OTP-first + Password + optional 2FA PIN + role `MENTOR`) |
| 2 | Geo & User Address | `address.prisma` | Aktif (wilayah Indonesia + `UserAddress` `DOMICILE` / `SHIPPING`, opsional di profil) |
| 3 | Product, Event & Entitlement | `product.prisma` | Schema siap (`TICKET`, `DIGITAL_PRODUCT`, `MERCH`); modul API menyusul |
| 4 | Promotion (Discount & Voucher) | `promotion.prisma` | Aktif (target `TICKET`, `DIGITAL_PRODUCT`, `MERCH`; event gratis = diskon 100%) |
| 5 | Billing (Order, Payment & Invoice) | `billing.prisma` | Aktif (`Order`, `OrderItem`, `Payment`, `Invoice`, `OrderEvent`, `NumberSequence`) |
| Phase 2 | Portal Konten & Artikel | `article.prisma`, `campus.prisma` | Aktif: modul `article` (ARTICLE = blog `/articles`, CAMPUS = isi halaman `/campus/:slug`, editor Tiptap) & `campus` (showcase logo per benua) |

## Port & Database Lokal

- **API**: `http://localhost:8005` (`teman-ngobrol-api`)
- **Web**: `http://localhost:3005` (`teman-ngobrol-web`)
- **Database Dev**: `teman_ngobrol_dev`
- **Database Test**: `teman_ngobrol_test`
