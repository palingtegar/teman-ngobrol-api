import fs from "fs/promises";
import handlebars from "handlebars";
import nodemailer, { Transporter } from "nodemailer";
import path from "path";
import { env } from "../../config";
import { getLocale, Locale } from "../../i18n";

export class MailService {
  private transporter: Transporter;
  private templatesDir: string;

  constructor() {
    const isTestEnv = process.env.NODE_ENV === "test";

    this.transporter = nodemailer.createTransport(
      isTestEnv
        ? {
            host: "localhost",
            port: 1025,
            secure: false,
          }
        : {
            service: "gmail",
            auth: {
              user: env().MAIL_USER,
              pass: env().MAIL_PASSWORD,
            },
          },
    );

    this.templatesDir = path.resolve(__dirname, "./templates");
  }

  // Template disimpan per bahasa: templates/<locale>/<nama>.hbs. Bahasa mengikuti
  // locale request aktif (Accept-Language) kecuali dipaksa lewat parameter.
  private async renderTemplate(
    templateName: string,
    context: object,
    locale: Locale,
  ): Promise<string> {
    const templatePath = path.join(
      this.templatesDir,
      locale,
      `${templateName}.hbs`,
    );

    // Read the template file
    const templateSource = await fs.readFile(templatePath, "utf-8");

    // Kerangka bersama (kepala merek, kartu, kaki) per bahasa: _layout.hbs,
    // dipakai tiap template lewat {{#> layout}}...{{/layout}}. Environment
    // Handlebars sendiri supaya partial tiap bahasa tidak saling menimpa.
    const hb = handlebars.create();
    hb.registerPartial(
      "layout",
      await fs.readFile(
        path.join(this.templatesDir, locale, "_layout.hbs"),
        "utf-8",
      ),
    );

    // Compile the template
    const compiledTemplate = hb.compile(templateSource);

    // Return the rendered template
    return compiledTemplate(context);
  }

  public async sendEmail(
    to: string,
    subject: string,
    templateName: string,
    context: object,
    locale: Locale = getLocale(),
  ): Promise<void> {
    try {
      const html = await this.renderTemplate(templateName, context, locale);

      const mailOptions = {
        from: `"Teman Ngobrol" <${env().MAIL_USER}>`,
        to,
        subject,
        html,
      };

      await this.transporter.sendMail(mailOptions);
    } catch (error) {
      throw "Error sending email";
    }
  }
}
