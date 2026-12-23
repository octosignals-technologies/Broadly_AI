from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.crypto import decrypt_secret, encrypt_secret, mask_secret
from app.core.database import get_db
from app.core.deps import require_platform_admin
from app.core.security import hash_password, revoke_all_user_sessions
from app.models import (
    AIProviderConfig,
    AudioAsset,
    AuditEvent,
    Station,
    StationMembership,
    User,
    VoicePreset,
)
from app.schemas.admin import (
    AdminAssignStationRequest,
    AdminMembershipOut,
    AdminUserCreate,
    AdminUserOut,
    AdminUserUpdate,
    AdminVoicePresetCreate,
    AdminVoicePresetOut,
    AdminVoicePresetUpdate,
    ProviderConfigOut,
    ProviderConfigUpdate,
)

router = APIRouter(prefix="/admin", tags=["platform-admin"])


def _provider_to_out(cfg: AIProviderConfig) -> ProviderConfigOut:
    plain = decrypt_secret(cfg.encrypted_api_key)
    return ProviderConfigOut(
        id=cfg.id,
        provider_key=cfg.provider_key,
        display_name=cfg.display_name,
        category=cfg.category,
        model_name=cfg.model_name,
        base_url=cfg.base_url,
        has_api_key=bool(plain),
        masked_api_key=mask_secret(plain),
        is_enabled=cfg.is_enabled,
        is_default=cfg.is_default,
        updated_at=cfg.updated_at,
    )


def _user_to_out(user: User) -> AdminUserOut:
    return AdminUserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        is_active=user.is_active,
        is_platform_admin=user.is_platform_admin,
        preferred_language=user.preferred_language,
        created_at=user.created_at,
        memberships=[
            AdminMembershipOut(
                membership_id=m.id,
                station_id=m.station_id,
                station_name=m.station.name if m.station else "Unknown Station",
                role=m.role,
                is_active=m.is_active,
            )
            for m in user.memberships
        ],
    )


@router.get("/providers", response_model=list[ProviderConfigOut])
async def list_provider_configs(
    _admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> list[ProviderConfigOut]:
    """Superadmin: list all LLM & TTS provider configs with masked API keys."""
    res = await db.execute(
        select(AIProviderConfig).order_by(AIProviderConfig.category.asc(), AIProviderConfig.display_name.asc())
    )
    return [_provider_to_out(c) for c in res.scalars().all()]


@router.put("/providers/{provider_key}", response_model=ProviderConfigOut)
async def update_provider_config(
    provider_key: str,
    payload: ProviderConfigUpdate,
    admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> ProviderConfigOut:
    """Superadmin: configure provider API key, model, base URL, and default state."""
    res = await db.execute(
        select(AIProviderConfig).where(AIProviderConfig.provider_key == provider_key)
    )
    cfg = res.scalar_one_or_none()
    if not cfg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Provider not found")

    if payload.model_name is not None:
        cfg.model_name = payload.model_name.strip()
    if payload.base_url is not None:
        cfg.base_url = payload.base_url.strip() or None
    if payload.clear_api_key:
        cfg.encrypted_api_key = None
        cfg.is_enabled = False
        cfg.is_default = False
    elif payload.api_key is not None and payload.api_key.strip():
        cfg.encrypted_api_key = encrypt_secret(payload.api_key.strip())

    if payload.is_enabled is not None:
        cfg.is_enabled = payload.is_enabled
        if not payload.is_enabled:
            cfg.is_default = False

    if payload.is_default:
        await db.execute(
            update(AIProviderConfig)
            .where(
                AIProviderConfig.category == cfg.category,
                AIProviderConfig.id != cfg.id,
            )
            .values(is_default=False)
        )
        cfg.is_default = True
        cfg.is_enabled = True
    elif payload.is_default is False:
        cfg.is_default = False

    db.add(
        AuditEvent(
            actor_user_id=admin.id,
            action="admin.provider_updated",
            resource_type="ai_provider_config",
            resource_id=str(cfg.id),
            details={
                "provider_key": cfg.provider_key,
                "is_enabled": cfg.is_enabled,
                "is_default": cfg.is_default,
                "key_changed": bool(payload.api_key and payload.api_key.strip()) or payload.clear_api_key,
            },
        )
    )
    await db.commit()
    await db.refresh(cfg)
    return _provider_to_out(cfg)


@router.get("/users", response_model=list[AdminUserOut])
async def list_all_users(
    _admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> list[AdminUserOut]:
    """Superadmin: list all platform users and their station assignments."""
    res = await db.execute(
        select(User)
        .options(selectinload(User.memberships).selectinload(StationMembership.station))
        .order_by(User.created_at.desc())
    )
    return [_user_to_out(u) for u in res.scalars().all()]


@router.post("/users", response_model=AdminUserOut, status_code=status.HTTP_201_CREATED)
async def create_user_as_superadmin(
    payload: AdminUserCreate,
    admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminUserOut:
    """Superadmin: create a user (including Station Admins or RJs) and optionally assign to a station."""
    email = payload.email.lower().strip()
    existing = await db.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A user with this email already exists")

    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        preferred_language=payload.preferred_language,
        is_platform_admin=payload.is_platform_admin,
    )
    db.add(user)
    await db.flush()

    if payload.station_id is not None:
        st_res = await db.execute(select(Station).where(Station.id == payload.station_id))
        if not st_res.scalar_one_or_none():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Station not found")
        db.add(
            StationMembership(
                user_id=user.id,
                station_id=payload.station_id,
                role=payload.role,
            )
        )

    db.add(
        AuditEvent(
            station_id=payload.station_id,
            actor_user_id=admin.id,
            action="admin.user_created",
            resource_type="user",
            resource_id=str(user.id),
            details={
                "email": email,
                "is_platform_admin": payload.is_platform_admin,
                "role": payload.role.value if payload.station_id else None,
            },
        )
    )
    await db.commit()

    refreshed = await db.execute(
        select(User)
        .options(selectinload(User.memberships).selectinload(StationMembership.station))
        .where(User.id == user.id)
    )
    return _user_to_out(refreshed.scalar_one())


@router.patch("/users/{user_id}", response_model=AdminUserOut)
async def update_user_as_superadmin(
    user_id: UUID,
    payload: AdminUserUpdate,
    admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminUserOut:
    """Superadmin: update user details, active status (revoking sessions), or platform admin flag."""
    res = await db.execute(
        select(User)
        .options(selectinload(User.memberships).selectinload(StationMembership.station))
        .where(User.id == user_id)
    )
    user = res.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if user.id == admin.id and payload.is_active is False:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot deactivate your own account")

    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.preferred_language is not None:
        user.preferred_language = payload.preferred_language
    if payload.is_platform_admin is not None:
        user.is_platform_admin = payload.is_platform_admin
    if payload.password:
        user.password_hash = hash_password(payload.password)
    if payload.is_active is not None:
        user.is_active = payload.is_active
        if not payload.is_active:
            await revoke_all_user_sessions(db, user.id)

    db.add(
        AuditEvent(
            actor_user_id=admin.id,
            action="admin.user_updated",
            resource_type="user",
            resource_id=str(user.id),
            details={"is_active": user.is_active, "is_platform_admin": user.is_platform_admin},
        )
    )
    await db.commit()
    await db.refresh(user)
    return _user_to_out(user)


@router.post("/users/{user_id}/stations", response_model=AdminUserOut)
async def assign_user_to_station(
    user_id: UUID,
    payload: AdminAssignStationRequest,
    admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminUserOut:
    """Superadmin: assign or update a user's station membership & role (including Station Admin)."""
    u_res = await db.execute(select(User).where(User.id == user_id))
    user = u_res.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    s_res = await db.execute(select(Station).where(Station.id == payload.station_id))
    if not s_res.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Station not found")

    m_res = await db.execute(
        select(StationMembership).where(
            StationMembership.user_id == user_id,
            StationMembership.station_id == payload.station_id,
        )
    )
    membership = m_res.scalar_one_or_none()
    if membership:
        membership.role = payload.role
        membership.is_active = True
    else:
        db.add(
            StationMembership(
                user_id=user_id,
                station_id=payload.station_id,
                role=payload.role,
            )
        )

    db.add(
        AuditEvent(
            station_id=payload.station_id,
            actor_user_id=admin.id,
            action="admin.station_membership_assigned",
            resource_type="user",
            resource_id=str(user_id),
            details={"role": payload.role.value},
        )
    )
    await db.commit()

    refreshed = await db.execute(
        select(User)
        .options(selectinload(User.memberships).selectinload(StationMembership.station))
        .where(User.id == user_id)
    )
    return _user_to_out(refreshed.scalar_one())


@router.delete("/memberships/{membership_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_membership_as_superadmin(
    membership_id: UUID,
    admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Superadmin: deactivate a station membership and revoke active sessions."""
    m_res = await db.execute(select(StationMembership).where(StationMembership.id == membership_id))
    membership = m_res.scalar_one_or_none()
    if not membership:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Membership not found")

    membership.is_active = False
    await revoke_all_user_sessions(db, membership.user_id)
    db.add(
        AuditEvent(
            station_id=membership.station_id,
            actor_user_id=admin.id,
            action="admin.membership_revoked",
            resource_type="station_membership",
            resource_id=str(membership.id),
            details={"user_id": str(membership.user_id)},
        )
    )
    await db.commit()


@router.get("/voices", response_model=list[AdminVoicePresetOut])
async def list_voice_presets_as_superadmin(
    _admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> list[AdminVoicePresetOut]:
    """Superadmin: list all platform TTS voice presets."""
    res = await db.execute(
        select(VoicePreset).order_by(VoicePreset.provider_key.asc(), VoicePreset.display_name.asc())
    )
    return [AdminVoicePresetOut.model_validate(v) for v in res.scalars().all()]


@router.post("/voices", response_model=AdminVoicePresetOut, status_code=status.HTTP_201_CREATED)
async def create_voice_preset_as_superadmin(
    payload: AdminVoicePresetCreate,
    admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminVoicePresetOut:
    """Superadmin: register a custom TTS voice preset without code changes."""
    provider_key = payload.provider_key.strip().lower()
    voice_code = payload.voice_code.strip()
    existing = await db.execute(
        select(VoicePreset).where(
            VoicePreset.provider_key == provider_key,
            VoicePreset.voice_code == voice_code,
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A voice preset with this provider and voice code already exists",
        )

    caps = {
        "supports_speed": payload.supports_speed,
        "min_speed": 0.75,
        "max_speed": 1.4,
        "supports_pitch": payload.supports_pitch,
        "min_pitch": -6.0,
        "max_pitch": 6.0,
        "supports_style": False,
        "supported_formats": ["mp3", "wav"],
    }
    preset = VoicePreset(
        provider_key=provider_key,
        voice_code=voice_code,
        display_name=payload.display_name.strip(),
        language=payload.language,
        gender=payload.gender.strip() if payload.gender else None,
        description=payload.description.strip() if payload.description else None,
        delivery_modes=["rj_expressive", "standard_announcement"],
        capabilities=caps,
    )
    db.add(preset)
    await db.flush()
    db.add(
        AuditEvent(
            actor_user_id=admin.id,
            action="admin.voice_preset_created",
            resource_type="voice_preset",
            resource_id=str(preset.id),
            details={"provider_key": provider_key, "voice_code": voice_code},
        )
    )
    await db.commit()
    await db.refresh(preset)
    return AdminVoicePresetOut.model_validate(preset)


@router.patch("/voices/{voice_id}", response_model=AdminVoicePresetOut)
async def update_voice_preset_as_superadmin(
    voice_id: UUID,
    payload: AdminVoicePresetUpdate,
    admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminVoicePresetOut:
    """Superadmin: update metadata, capabilities, or active status of a TTS voice preset."""
    res = await db.execute(select(VoicePreset).where(VoicePreset.id == voice_id))
    preset = res.scalar_one_or_none()
    if not preset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Voice preset not found")

    next_provider = (
        payload.provider_key.strip().lower()
        if payload.provider_key is not None
        else preset.provider_key
    )
    next_code = payload.voice_code.strip() if payload.voice_code is not None else preset.voice_code
    if next_provider != preset.provider_key or next_code != preset.voice_code:
        dup = await db.execute(
            select(VoicePreset.id).where(
                VoicePreset.provider_key == next_provider,
                VoicePreset.voice_code == next_code,
                VoicePreset.id != voice_id,
            )
        )
        if dup.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another voice preset already uses this provider and voice code",
            )
        preset.provider_key = next_provider
        preset.voice_code = next_code

    if payload.display_name is not None:
        preset.display_name = payload.display_name.strip()
        await db.execute(
            update(AudioAsset)
            .where(AudioAsset.voice_preset_id == preset.id)
            .values(voice_name=preset.display_name)
        )
    if payload.language is not None:
        preset.language = payload.language
    if payload.gender is not None:
        preset.gender = payload.gender.strip() or None
    if payload.description is not None:
        preset.description = payload.description.strip() or None
    if payload.supports_speed is not None or payload.supports_pitch is not None:
        caps = dict(preset.capabilities or {})
        if payload.supports_speed is not None:
            caps["supports_speed"] = payload.supports_speed
        if payload.supports_pitch is not None:
            caps["supports_pitch"] = payload.supports_pitch
        preset.capabilities = caps
    if payload.is_active is not None:
        preset.is_active = payload.is_active

    db.add(
        AuditEvent(
            actor_user_id=admin.id,
            action="admin.voice_preset_updated",
            resource_type="voice_preset",
            resource_id=str(preset.id),
            details={"is_active": preset.is_active, "display_name": preset.display_name},
        )
    )
    await db.commit()
    await db.refresh(preset)
    return AdminVoicePresetOut.model_validate(preset)
