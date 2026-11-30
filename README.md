# ait-auth-v2-boilerplate-api

Passwordless REST API boilerplate: email OTP as the primary credential, optional 6-digit PIN as a second layer (always, or only on untrusted devices), Google OAuth, session management with refresh-token rotation, user management with role hierarchy, and file upload. Built with Express 5, Prisma 7, TypeScript and tsyringe DI.

Kontrol proyek (desain di Miro, tiket dan sprint di Jira `STMP`): [`docs/project-map.md`](docs/project-map.md).

Dokumentasi arsitektur, alur per modul, dan laporan test ada di [`docs/`](docs/README.md).

## Table of Contents

- [Installation](#installation)
- [Environment Variables](#environment-variables)
- [Scripts](#scripts)
- [Testing](#testing)
- [Conventional Commits](#conventional-commits)

## Installation

1. Clone the repository:

   ```sh
   git clone https://github.com/palingtegar/ait-auth-v2-boilerplate-api.git
   cd ait-auth-v2-boilerplate-api
   ```

2. Install dependencies:

   ```sh
   npm install
   ```

3. Set up the database:
   ```sh
   npx prisma db push
   ```
   or
   ```sh
   npx prisma migrate dev
   ```

## Environment Variables

Create a `.env` file in the root directory and add the following environment variables:

```env
DATABASE_URL="postgresql://postgres:admin@localhost:6543/postgres"
PORT=8004
JWT_SECRET=your_jwt_secret
MAIL_USER=your_email@example.com
MAIL_PASSWORD=your_email_password
CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret
```

## Scripts

- `build`: Compile TypeScript to JavaScript.
- `start`: Start the application.
- `dev`: Start the application in development mode with hot reloading.
- `test:integration`: Run integration tests.
- `test:unit`: Run unit tests.

## Testing

### Integration tests

Integration tests hit the real HTTP app with a real PostgreSQL database. The schema is pushed with `prisma db push` before the run and every table is truncated before each test.

Point `DATABASE_URL` in `.env.test` to a dedicated **empty** database. Two options:

```sh
# Option A — Docker (postgres_testing on port 7654)
docker compose up -d postgres_testing

# Option B — local PostgreSQL
createdb ait_auth_v2_test
# then put DATABASE_URL="postgresql://<user>@localhost:5432/ait_auth_v2_test" in .env.test.local (gitignored)
```

Then:

```sh
npm run test:integration
```

No SMTP server is needed: `test/integration/helpers.ts` spies on `MailService.sendEmail` and captures the OTP code, so the full identify → verify-otp → complete flow runs end to end. Rate limiters are skipped when `NODE_ENV=test`.

Coverage: registration without password (new email, wrong OTP, suspended, re-register after soft delete), OTP login (mobile/web token modes, wrong/expired OTP, suspended, deleted, new-device notice), PIN second layer (set/remove/policy, lockout, cookie flow, forgot PIN reset, trusted devices), refresh token (rotation, race window 409, reuse detection nuking the family, logout, session management), and user management (profile, mass-assignment rejection, role hierarchy, suspend revoking sessions, soft delete).

### Unit tests

Unit tests mock Prisma and services through DI, no database needed:

```sh
npm run test:unit
```

## Conventional Commits

This project follows the [Conventional Commits](https://www.conventionalcommits.org/) specification for commit messages. This ensures consistent and meaningful commit history.

### Example Commit Messages

- **feat**: Add user authentication module
- **fix**: Resolve issue with database connection
- **docs**: Update README with installation instructions
- **refactor**: Simplify middleware structure
- **test**: Add integration tests for login endpoint
- **chore**: Update dependencies

Refer to the [Conventional Commits documentation](https://www.conventionalcommits.org/) for more details.
