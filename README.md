# Bashar Teacher — SQL server (scaffold)

This folder contains a scaffolded Node/Express server using Prisma + PostgreSQL.

Quick start

1. Copy `.env.example` to `.env` and set `DATABASE_URL` and `JWT_SECRET`.

2. Start a local Postgres (Docker Compose):

```bash
docker-compose up -d
```

3. Install dependencies and generate Prisma client:

```bash
npm install
npx prisma generate
```

4. Run the first migration (dev):

```bash
npx prisma migrate dev --name init
```

5. Start the server:

```bash
npm run dev
```

```bash
npm run dev
```

6. (optional) Seed the database with an admin user:

```bash
npm run seed
```

Notes

- API endpoints live under `/api/auth`, `/api/tuitions`, `/api/users`, `/api/payments`, `/api/applications`, `/api/admin`.
- Extend `prisma/schema.prisma` to match frontend fields.
- Use Stripe webhooks to update the `Payment` model on confirmed payments.

Common endpoints (examples):

- `POST /api/auth/register` — body: `{ email, password, name, role }` -> returns token
- `POST /api/auth/login` — body: `{ email, password }` -> returns token
- `GET /api/users/me` — header: `Authorization: Bearer <token>` -> current user
- `POST /api/tuitions` — create tuition (auth required)
- `GET /api/tuitions` — list tuitions
- `POST /api/tuitions/:id/apply` — apply as tutor (auth required)
- `GET /api/applications?forTutor=true` — list tutor applications (auth required)
- `PATCH /api/applications/:id` — update application status (student/tutor/admin)
- `POST /api/payments/create-session` — create Stripe checkout session (auth required)
- `POST /api/payments/webhook` — Stripe webhook (raw body expected)
- `GET /api/admin/users` — admin-only list users

File upload & Stripe notes:

- To enable S3 uploads, set `AWS_S3_BUCKET`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, and `AWS_SECRET_ACCESS_KEY` in `.env`.
- Upload endpoint: `POST /api/uploads/upload` with multipart form field `file` — returns `{ url, key }`.
- When creating a Stripe session include authenticated user: the server will set `client_reference_id` to the logged-in user id so the webhook can map the payment to a DB user.
- Set `STRIPE_WEBHOOK_SECRET` in `.env` and configure Stripe to call `/api/payments/webhook`.
"# bashar-teacher-sql-server" 
