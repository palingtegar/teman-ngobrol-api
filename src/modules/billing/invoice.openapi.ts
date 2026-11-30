/**
 * Dokumentasi OpenAPI Invoice (hanya komentar). Semua rute butuh login.
 *
 * @openapi
 * /api/v1/invoices/{invoiceNo}/pdf:
 *   parameters:
 *     - { name: invoiceNo, in: path, required: true, description: "Nomor Invoice, mis. INV-2026-000001", schema: { type: string, pattern: "^INV-\\d{4}-\\d{6}$" } }
 *   get:
 *     tags: [Invoices]
 *     summary: getInvoicePdf
 *     description: PDF Invoice (A4; label status LUNAS, BELUM LUNAS, atau DIBATALKAN; bahasa mengikuti Accept-Language). Dapat diunduh pembeli, OWNER merchant pemilik pesanan, dan staf platform; selain itu 404. Tidak di-cache.
 *     responses:
 *       200: { description: Berkas PDF, content: { application/pdf: { schema: { type: string, format: binary } } } }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/NotFound' }
 */
