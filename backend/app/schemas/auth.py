from uuid import UUID

from pydantic import BaseModel, EmailStr

from app.models import StationRole, SupportedLanguage


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class StationMembershipSummary(BaseModel):
    station_id: UUID
    station_name: str
    station_slug: str
    default_language: SupportedLanguage
    role: StationRole


class UserProfile(BaseModel):
    id: UUID
    email: EmailStr
    full_name: str
    is_platform_admin: bool
    preferred_language: SupportedLanguage
    stations: list[StationMembershipSummary]

    model_config = {"from_attributes": True}
