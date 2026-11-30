# stamp-api untuk Coolify (build strategy: Dockerfile). Migrasi dijalankan saat start.
FROM node:22-alpine AS build
WORKDIR /app
RUN apk add --no-cache python3 make g++
COPY package.json package-lock.json .npmrc ./
# Coolify mengirim NODE_ENV=production saat build; devDependencies (typescript, @types) tetap perlu.
RUN npm ci --include=dev --ignore-scripts && npm rebuild argon2
COPY . .
RUN DATABASE_URL="postgres://x:x@localhost:5432/x" npx prisma generate && npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=4000
# Prisma CLI (devDependency) dipakai untuk `migrate deploy`, jadi node_modules dibawa utuh.
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma.config.ts /app/package.json ./
COPY --from=build /app/src/generated ./src/generated
EXPOSE 4000
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]
