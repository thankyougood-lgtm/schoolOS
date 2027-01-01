from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.admin.router import router as admin_router
from app.attempts.router import router as attempts_router
from app.auth.router import router as auth_router
from app.config import Settings, get_settings
from app.courses.router import router as courses_router
from app.db import create_database_engine, utcnow
from app.disputes.router import router as disputes_router
from app.errors import error_response, register_error_handlers
from app.exams.router import router as exams_router
from app.models import PlatformState
from app.practice.router import router as practice_router
from app.results.router import router as results_router
from app.verification.router import router as verification_router

UNLOCK_EXEMPT_PREFIXES = ("/health", "/admin/platform", "/docs", "/redoc", "/openapi.json")
MAX_BODY_BYTES = 1_000_000


def create_app(
    *,
    settings: Settings | None = None,
    session_factory: async_sessionmaker[AsyncSession] | None = None,
) -> FastAPI:
    settings = settings or get_settings()

    is_production = settings.environment.lower() == "production"
    app = FastAPI(
        title=settings.app_name,
        # Hide interactive API docs in production.
        docs_url=None if is_production else "/docs",
        redoc_url=None if is_production else "/redoc",
        openapi_url=None if is_production else "/openapi.json",
    )
    if session_factory is None:
        engine = create_database_engine(settings.database_url)
        session_factory = async_sessionmaker(engine, expire_on_commit=False)

    app.state.settings = settings
    app.state.session_factory = session_factory

    register_error_handlers(app)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.middleware("http")
    async def security_headers_middleware(request, call_next):  # type: ignore[no-untyped-def]
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault(
            "Permissions-Policy", "camera=(), microphone=(), geolocation=()"
        )
        response.headers.setdefault(
            "Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'"
        )
        if request.url.path.startswith(("/auth/", "/admin/")):
            response.headers.setdefault("Cache-Control", "no-store")
        if is_production:
            response.headers.setdefault(
                "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
            )
        return response

    @app.middleware("http")
    async def platform_lock_middleware(request, call_next):  # type: ignore[no-untyped-def]
        path = request.url.path
        # CORS preflight must not be blocked, or browsers report a network
        # error instead of the 423 JSON body while the platform is locked.
        if request.method == "OPTIONS" or any(
            path == prefix or path.startswith(prefix + "/") for prefix in UNLOCK_EXEMPT_PREFIXES
        ):
            return await call_next(request)
        async with session_factory() as session:
            state = await session.get(PlatformState, "platform")
            locked = bool(state.locked) if state else False
        if locked:
            return error_response(423, "platform_locked", "The platform is locked")
        return await call_next(request)

    @app.middleware("http")
    async def body_size_middleware(request, call_next):  # type: ignore[no-untyped-def]
        declared = request.headers.get("content-length")
        if declared is not None:
            try:
                too_large = int(declared) > MAX_BODY_BYTES
            except ValueError:
                too_large = True
            if too_large:
                return error_response(413, "payload_too_large", "Request body is too large")
        return await call_next(request)

    app.include_router(auth_router)
    app.include_router(courses_router)
    app.include_router(exams_router)
    app.include_router(attempts_router)
    app.include_router(results_router)
    app.include_router(practice_router)
    app.include_router(disputes_router)
    app.include_router(verification_router)
    app.include_router(admin_router)

    @app.get("/health", tags=["health"])
    async def health() -> dict[str, str]:
        return {"status": "ok", "server_time": utcnow().isoformat()}

    return app


app = create_app()
