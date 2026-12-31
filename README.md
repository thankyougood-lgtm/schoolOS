# schoolOS

Online examination platform for teachers, students, SuperAdmins, and SystemAdmins.

- **Backend:** FastAPI, SQLAlchemy 2 async, Alembic, JWT auth, SQLite (aiosqlite).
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

## Production deployment

The app has two parts: the API server and the static frontend build.

### 1. Production environment

Set these values in the root `.env` before building or starting:

```dotenv
ENVIRONMENT=production
APP_NAME=schoolOS API
DATABASE_URL=sqlite+aiosqlite:///./schoolos.db
JWT_SECRET=<at least 32 random characters>
APP_SECRET=<at least 32 random characters>
CORS_ORIGINS=["https://school.example.com"]
VERIFICATION_BASE_URL=https://api.school.example.com
VITE_API_URL=https://api.school.example.com
```

Generate secrets with `openssl rand -base64 48`. Never commit `.env`.

Production mode rejects the development secrets, localhost CORS origins, non-HTTPS
verification URLs, and hides the interactive API docs. The backend refuses to start
with an unsafe production configuration.

Use a real HTTPS domain in `CORS_ORIGINS` and `VERIFICATION_BASE_URL`. `VITE_API_URL`
is baked into the frontend at build time, so set it before running `npm run build`.

### 2. Build and run

Backend:

```bash
cd backend
uv sync --frozen
uv run alembic upgrade head
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Put a reverse proxy in front of the API for HTTPS. The backend also enables HSTS,
security response headers, and CORS for the origins you set.

Frontend:

```bash
cd frontend
npm ci
npm run build
```

Serve `frontend/dist` as static files with HTTPS. Route browser refreshes to
`index.html` (single-page app fallback).

### 3. First accounts

The production database starts empty. The first SystemAdmin can register through the
normal registration form; that account becomes active immediately. Later SystemAdmins
need approval from an active SystemAdmin. SuperAdmins are approved by a SystemAdmin,
and teachers are approved by a SuperAdmin.

Demo accounts and demo exam data are only in the local development database. They are
not part of the repository or production migrations.

### Database notes

- Run `uv run alembic upgrade head` on every deploy before starting the API.
- SQLite runs in WAL mode with a busy timeout and serialized writes. Keep a backup of
  the database file (`schoolos.db`, plus `-wal` if present) and run a single backend
  process against it.
- The `DATABASE_URL` setting is the single place to point at another async database
  supported by the installed drivers.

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
