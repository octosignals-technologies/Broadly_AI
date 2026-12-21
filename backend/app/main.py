from contextlib import asynccontextmanager

import structlog
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.database import AsyncSessionLocal
from app.seed import seed_initial_data

structlog.configure(
    processors=[
        structlog.processors.TimeStamper(fmt="iso"),
        structlog.processors.add_log_level,
        structlog.processors.JSONRenderer(),
    ]
)

settings = get_settings()
logger = structlog.get_logger(__name__)

_DEFAULT_INSECURE_SECRETS = {
    "change-me-in-production-use-long-random-string",
    "change-this-to-a-long-random-secret",
}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if settings.ENVIRONMENT.lower() == "production" and (
        settings.SECRET_KEY in _DEFAULT_INSECURE_SECRETS or len(settings.SECRET_KEY) < 24
    ):
        logger.warning(
            "security.weak_secret_key",
            message="SECRET_KEY should be replaced with a strong random 32+ char value in production.",
        )
    async with AsyncSessionLocal() as db:
        await seed_initial_data(db)
    logger.info("app.started", environment=settings.ENVIRONMENT)
    yield
    logger.info("app.stopped")


app = FastAPI(
    title=settings.APP_NAME,
    version="0.1.0",
    lifespan=lifespan,
    docs_url="/api/docs" if settings.DEBUG else None,
    openapi_url="/api/openapi.json" if settings.DEBUG else None,
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.API_V1_PREFIX)
