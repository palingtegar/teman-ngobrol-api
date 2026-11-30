import { MessageKey, MessageParams, t } from "../i18n";

/**
 * Error yang pesannya memang untuk dibaca user.
 *
 * `key` adalah kunci katalog i18n (`src/i18n/locales/*.json`). `message`
 * diterjemahkan saat konstruksi memakai locale request aktif, dan `code`
 * (= key) ikut dikirim ke client supaya frontend bisa mencocokkan error
 * tanpa bergantung pada teks.
 */
export class ApiError extends Error {
  status: number;
  code: MessageKey;
  params?: MessageParams;

  constructor(key: MessageKey, status: number, params?: MessageParams) {
    super(t(key, params));
    this.code = key;
    this.status = status;
    this.params = params;
  }
}
