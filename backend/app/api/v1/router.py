from fastapi import APIRouter

from app.api.v1 import (
    admin,
    ai_scripts,
    auth,
    health,
    reporting,
    reviews,
    scripts,
    stations,
    studio_tools,
    voice_audio,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(admin.router)
api_router.include_router(stations.router)
api_router.include_router(scripts.router)
api_router.include_router(ai_scripts.router)
api_router.include_router(reviews.router)
api_router.include_router(studio_tools.router)
api_router.include_router(voice_audio.router)
api_router.include_router(reporting.router)
