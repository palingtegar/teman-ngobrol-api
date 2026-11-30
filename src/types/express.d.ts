import { JwtPayload } from "../middleware/jwt.middleware";
import { Locale } from "../i18n";

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
      // Di-set oleh localeMiddleware dari Accept-Language (id | en).
      locale?: Locale;
      // req.query di Express 5 getter-only (tidak bisa di-assign ulang seperti
      // req.body), jadi hasil validateQuery() ditaruh di sini alih-alih menimpa req.query.
      validatedQuery?: unknown;
    }
  }
}
