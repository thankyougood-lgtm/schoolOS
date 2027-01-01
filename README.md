# schoolOS

Online examination platform for teachers, students, SuperAdmins, and SystemAdmins.

- **Backend:** FastAPI, SQLAlchemy 2 async, Alembic, JWT auth, SQLite (aiosqlite) for local dev, Neon PostgreSQL (psycopg 3) in production.
- **Frontend:** React, TypeScript, Vite.

## Local development

Prerequisites: Python 3.12 with `uv`, Node.js 24 with npm.

1. Copy `.env.example` to `.env` and adjust the values. All configuration lives in the root `.env`.
2. Install and migrate the backend:

```bash
cd backend
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

3. Install and run the frontend in a second terminal:

```bash
cd frontend
npm ci
npm run dev
```

Open `http://localhost:3001`.

## Production deployment (Render + Neon)

The app has two Render services in `render.yaml`: a FastAPI web service and a static
frontend site. The only database is Neon PostgreSQL. Do not add Render Postgres.

### 1. Neon database

Create a Neon project in the region that matches Render (`aws-us-east-2` -> Render
`ohio`). Run `neon init` / `neon deploy` or copy both connection strings from the
Neon console:

- `DATABASE_URL`: pooled URL (hostname contains `-pooler`). App runtime queries use it.
- `DATABASE_URL_UNPOOLED`: direct URL (no `-pooler`). Alembic migrations use it.

Keep `sslmode=require` in both URLs. Never commit real connection strings.

### 2. Production environment

Render Blueprint (`render.yaml`) sets `ENVIRONMENT=production` and `PYTHON_VERSION`.
It generates `JWT_SECRET` and `APP_SECRET` on Render. During Blueprint approval, fill
the manual values: the two Neon URLs, plus `CORS_ORIGINS` (JSON list with the frontend
origin), `VERIFICATION_BASE_URL` (API origin), and the frontend `VITE_API_URL` (API
origin, no trailing slash). Use the actual `.onrender.com` URLs shown in the plan:

```text
DATABASE_URL=postgresql://USER:PASS@ep-xxx-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require
DATABASE_URL_UNPOOLED=postgresql://USER:PASS@ep-xxx.us-east-2.aws.neon.tech/neondb?sslmode=require
CORS_ORIGINS=["https://<frontend-service>.onrender.com"]
VERIFICATION_BASE_URL=https://<api-service>.onrender.com
VITE_API_URL=https://<api-service>.onrender.com
```

Production mode rejects SQLite, a non-pooled `DATABASE_URL`, a pooled
`DATABASE_URL_UNPOOLED`, development secrets, localhost CORS origins, non-HTTPS
verification URLs, and hides the interactive API docs. The backend refuses to start
with unsafe or missing production configuration.

For manual production builds set all values in the root `.env`:

```dotenv
ENVIRONMENT=production
APP_NAME=schoolOS API
DATABASE_URL=postgresql://USER:PASS@ep-xxx-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require
DATABASE_URL_UNPOOLED=postgresql://USER:PASS@ep-xxx.us-east-2.aws.neon.tech/neondb?sslmode=require
JWT_SECRET=<at least 32 random characters>
APP_SECRET=<at least 32 random characters>
CORS_ORIGINS=["https://school.example.com"]
VERIFICATION_BASE_URL=https://api.school.example.com
VITE_API_URL=https://api.school.example.com
```

Generate secrets with `openssl rand -base64 48`. `VITE_API_URL` is baked into the
frontend at build time.

### 3. Render Blueprint

Commit and push to `main`, then create the Blueprint in the Render workspace:

```bash
render blueprints validate render.yaml
render blueprints create --repo https://github.com/thankyougood-lgtm/schoolOS --branch main --output json
# Fill the manual env vars in ~/.render/state/manual-env-vars/<blueprintID>.json:
# DATABASE_URL, DATABASE_URL_UNPOOLED, CORS_ORIGINS, VERIFICATION_BASE_URL, VITE_API_URL
render blueprints approve <blueprintID> --output json
```

Both services use the free instance plan and region `ohio` (matches Neon
`aws-us-east-2`). The API binds `0.0.0.0:$PORT`, health check `/health`, and disables
interactive docs in production. Its SQLAlchemy pool uses `pool_size=5`,
`max_overflow=10`, `pool_pre_ping=True`, and `pool_recycle=300`.

### 4. CI/CD and migrations

GitHub Actions runs lint, typecheck, Alembic checks, backend tests, and the frontend
build on every push and pull request. On `main`, after those jobs pass, a `migrate`
job runs `alembic upgrade head` against `DATABASE_URL_UNPOOLED` (direct Neon URL).
Add the GitHub Actions secret `DATABASE_URL_UNPOOLED` before pushing.

Both Render services use `autoDeployTrigger: checksPass`, but the Render GitHub App
is not connected to the repository, so Render does not receive push events. The
`deploy` job in CI starts both deploys with the Render API after tests and
migrations pass, wait for them to go live, and fail if a deploy fails. Add the
GitHub Actions secret `RENDER_API_KEY` (a Render API key with write access)
before pushing to `main`. If the Render GitHub App is connected to the repo later,
remove the `deploy` job to avoid two deploys for each push. Migrations are not run
on app boot.

### 5. Cold starts

Render free web services sleep after 15 minutes idle. The frontend shows a
"Waking up server…" notice when a request takes more than 3 seconds. For exam windows,
ping the API URL (for example `https://<api-service>.onrender.com/health`) every 10
minutes with a free cron.

### 6. First accounts

The production database starts empty. The first SystemAdmin can register through the
normal registration form; that account becomes active immediately. Later SystemAdmins
need approval from an active SystemAdmin. SuperAdmins are approved by a SystemAdmin,
and teachers are approved by a SuperAdmin.

Demo accounts and demo exam data are only in the local development database. They are
not part of the repository or production migrations.

### Database notes

- `DATABASE_URL` (pooled) is used by the app engine. `DATABASE_URL_UNPOOLED` (direct)
  is used only by Alembic migrations.
- SQLite remains the local development default. It runs in WAL mode with a busy
  timeout and serialized writes.
- Run migrations once per deploy with the direct URL, not on every boot.

## Checks

```bash
cd backend
uv run ruff check app tests migrations
uv run mypy app
uv run alembic upgrade head
uv run alembic check
uv run pytest

cd ../frontend
npm run build
```

GitHub Actions runs the same checks on pushes to `main` and on pull requests.
