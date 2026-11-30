import { SUPPORTED_LOCALES } from "../../i18n";
import { MailService } from "./mail.service";

jest.mock("../../config", () => ({
  env: () => ({ MAIL_USER: "test@example.com", MAIL_PASSWORD: "x" }),
}));

// Render template asli dari disk untuk setiap bahasa. Integration test
// me-mock sendEmail, jadi tanpa test ini kesalahan path/template tidak tertangkap.
describe("MailService templates", () => {
  const service = new MailService() as unknown as {
    renderTemplate: (
      name: string,
      ctx: object,
      locale: string,
    ) => Promise<string>;
  };

  const cases: [string, object, string][] = [
    ["otp", { subject: "S", code: "123456" }, "123456"],
    ["notification", { title: "T", body: "B-body" }, "B-body"],
    [
      "security-alert",
      { customerName: "Nama", detectedAt: "now", loginUrl: "http://x" },
      "Nama",
    ],
  ];

  for (const locale of SUPPORTED_LOCALES) {
    it.each(cases)(`${locale}: render %s`, async (name, ctx, expected) => {
      const html = await service.renderTemplate(name, ctx, locale);
      expect(html).toContain(expected);
      expect(html).toContain(`lang="${locale}"`);
    });
  }
});
