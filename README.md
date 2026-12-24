# SMMS Backend (Phase 1)
1. `npm install`
2. `cp .env.example .env`, then fill JWT_ACCESS_SECRET and SEED_ADMIN_PASSWORD
3. `docker compose up -d`
4. `npm run db:migrate -- --name init`
5. `npm run db:seed`
6. `npm run dev`

Test: `POST /api/auth/login` with `{ "email", "password" }`, then `GET /api/auth/me` with `Authorization: Bearer <token>`.
Production: set NODE_ENV=production and TRUST_PROXY=1 (behind one reverse proxy). Commit package-lock.json and prisma/migrations.
