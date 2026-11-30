/**
 * Membuat SUPERADMIN pertama untuk project baru.
 *
 *   SEED_ADMIN_EMAIL=owner@example.com SEED_ADMIN_PASSWORD=Secret123 npx prisma db seed
 *
 * Idempoten: kalau email sudah ada, akun dipulihkan menjadi SUPERADMIN aktif
 * (role, status, deletedAt) tanpa menyentuh PIN dan sesi. Jika SEED_ADMIN_PASSWORD
 * diisi, password di-hash dengan argon2 agar bisa langsung login dengan password.
 */
import "dotenv/config";
import argon2 from "argon2";
import { AuthProvider, Role, UserStatus } from "../src/generated/prisma/client";
import prisma from "../src/prisma";

// Sama dengan perilaku identify: email disimpan apa adanya (hanya di-trim).
const email = process.env.SEED_ADMIN_EMAIL?.trim();
const fullName = process.env.SEED_ADMIN_NAME?.trim() || null;
const password = process.env.SEED_ADMIN_PASSWORD?.trim() || null;

async function main() {
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(
      "SEED_ADMIN_EMAIL wajib diisi dengan email yang valid, mis. SEED_ADMIN_EMAIL=owner@example.com npx prisma db seed",
    );
  }

  const passwordHash = password ? await argon2.hash(password) : undefined;

  const user = await prisma.$transaction(async (tx) => {
    const admin = await tx.user.upsert({
      where: { email },
      create: {
        email,
        fullName,
        displayName: fullName?.split(/\s+/)[0] || null,
        role: Role.SUPERADMIN,
        status: UserStatus.ACTIVE,
        ...(passwordHash ? { passwordHash } : {}),
      },
      update: {
        role: Role.SUPERADMIN,
        status: UserStatus.ACTIVE,
        deletedAt: null,
        ...(passwordHash ? { passwordHash } : {}),
      },
      select: { id: true, email: true, role: true },
    });

    // Registrasi lewat OTP membuat baris LOCAL dengan providerUid = email;
    // seed mengikuti bentuk yang sama.
    await tx.userAuthProvider.upsert({
      where: {
        provider_providerUid: {
          provider: AuthProvider.LOCAL,
          providerUid: email,
        },
      },
      create: {
        userId: admin.id,
        provider: AuthProvider.LOCAL,
        providerUid: email,
      },
      update: {},
    });

    return admin;
  });

  console.log(`SUPERADMIN siap: ${user.email} (id ${user.id})`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
