from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.deps import StationContext, get_station_context
from app.core.malayalam import estimate_reading_duration_seconds, normalize_script_text
from app.core.quotas import enforce_ai_quota
from app.models import (
    AuditEvent,
    Program,
    Script,
    ScriptContentType,
    UsageOperationType,
    UsageRecord,
    UsageStatus,
)
from app.schemas.ai_scripts import (
    AIDraftOption,
    AIProviderInfoOut,
    AIScriptGenerateRequest,
    AIScriptGenerateResponse,
    AIScriptTransformRequest,
    AIScriptTransformResponse,
    UsageRecordOut,
)
from app.services.llm import (
    ScriptGenerationInput,
    ScriptTransformInput,
    resolve_llm_provider_from_db,
)

router = APIRouter(prefix="/stations/{station_id}", tags=["ai-assistant"])

FACT_SENSITIVE_TYPES = {
    ScriptContentType.NEWS_SUMMARY,
    ScriptContentType.TRAFFIC_WEATHER,
    ScriptContentType.PSA,
}


@router.get("/ai/providers", response_model=AIProviderInfoOut)
async def get_active_ai_provider(
    _ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> AIProviderInfoOut:
    """Return safe, non-secret metadata about the active server-side LLM provider."""
    provider = await resolve_llm_provider_from_db(db)
    is_mock = provider.provider_name == "mock"
    return AIProviderInfoOut(
        configured=not is_mock,
        is_mock_fallback=is_mock,
        supported_languages=["ml", "ta", "en"],
    )


@router.post("/ai/scripts/generate", response_model=AIScriptGenerateResponse)
async def generate_ai_script_drafts(
    payload: AIScriptGenerateRequest,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> AIScriptGenerateResponse:
    """Generate labeled AI draft script variations in Malayalam or English."""
    await enforce_ai_quota(db, ctx.station)
    program_name: str | None = None
    if payload.program_id is not None:
        prog_res = await db.execute(
            select(Program).where(
                Program.id == payload.program_id,
                Program.station_id == ctx.station.id,
            )
        )
        program = prog_res.scalar_one_or_none()
        if not program:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Program not found in this station",
            )
        program_name = program.name

    provider = await resolve_llm_provider_from_db(db)
    llm_req = ScriptGenerationInput(
        station_name=ctx.station.name,
        program_name=program_name,
        language=payload.language.value,
        content_type=payload.content_type.value,
        topic=normalize_script_text(payload.topic).strip(),
        target_duration_seconds=payload.target_duration_seconds,
        tone=payload.tone,
        audience=payload.audience,
        key_points=payload.key_points,
        preserve_phrases=payload.preserve_phrases,
        reference_material=payload.reference_material,
        variations=payload.variations,
        generation_mode=payload.generation_mode,
    )

    try:
        result = await provider.generate_scripts(llm_req)
    except Exception as exc:
        db.add(
            UsageRecord(
                station_id=ctx.station.id,
                user_id=ctx.user.id,
                operation_type=UsageOperationType.SCRIPT_GENERATE,
                provider=provider.provider_name,
                model=provider.model_name,
                language=payload.language,
                status=UsageStatus.FAILED,
                error_message=str(exc)[:500],
                metadata_json={"topic": payload.topic},
            )
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="AI script provider request failed. Please retry or check server provider configuration.",
        ) from exc

    draft_options = [
        AIDraftOption(
            index=idx + 1,
            content=text,
            estimated_duration_seconds=estimate_reading_duration_seconds(text, payload.language),
        )
        for idx, text in enumerate(result.drafts)
    ]

    db.add(
        UsageRecord(
            station_id=ctx.station.id,
            user_id=ctx.user.id,
            operation_type=UsageOperationType.SCRIPT_GENERATE,
            provider=result.provider,
            model=result.model,
            language=payload.language,
            input_units=result.input_tokens,
            output_units=result.output_tokens,
            status=UsageStatus.SUCCEEDED,
            metadata_json={"variations": len(draft_options), "content_type": payload.content_type.value},
        )
    )
    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action="ai.script_generated",
            resource_type="ai_generation",
            details={
                "provider": result.provider,
                "model": result.model,
                "language": payload.language.value,
                "variations": len(draft_options),
                "generation_mode": payload.generation_mode,
            },
        )
    )
    await db.commit()

    return AIScriptGenerateResponse(
        is_draft=True,
        is_mock_fallback=(result.provider == "mock"),
        requires_factual_verification=(payload.content_type in FACT_SENSITIVE_TYPES),
        generation_mode=payload.generation_mode,
        drafts=draft_options,
    )


@router.post("/scripts/{script_id}/ai-transform", response_model=AIScriptTransformResponse)
async def transform_existing_script(
    script_id: UUID,
    payload: AIScriptTransformRequest,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> AIScriptTransformResponse:
    """Rewrite, shorten, expand, or translate an existing station script (returned as draft)."""
    await enforce_ai_quota(db, ctx.station)
    res = await db.execute(
        select(Script)
        .options(selectinload(Script.current_revision))
        .where(Script.id == script_id, Script.station_id == ctx.station.id)
    )
    script = res.scalar_one_or_none()
    if not script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Script not found")

    source_text = normalize_script_text(
        payload.source_text or (script.current_revision.content if script.current_revision else "")
    ).strip()
    if not source_text:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No script text to transform")

    target_lang = payload.target_language or script.language
    provider = await resolve_llm_provider_from_db(db)
    llm_req = ScriptTransformInput(
        station_name=ctx.station.name,
        language=script.language.value,
        action=payload.action,
        source_text=source_text,
        target_language=target_lang.value,
        target_duration_seconds=payload.target_duration_seconds,
        instructions=payload.instructions,
    )

    try:
        result = await provider.transform_script(llm_req)
    except Exception as exc:
        db.add(
            UsageRecord(
                station_id=ctx.station.id,
                user_id=ctx.user.id,
                operation_type=UsageOperationType.SCRIPT_TRANSFORM,
                provider=provider.provider_name,
                model=provider.model_name,
                language=target_lang,
                status=UsageStatus.FAILED,
                error_message=str(exc)[:500],
                metadata_json={"script_id": str(script.id), "action": payload.action},
            )
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="AI transform provider failed. Please retry.",
        ) from exc

    transformed = result.drafts[0] if result.drafts else source_text
    db.add(
        UsageRecord(
            station_id=ctx.station.id,
            user_id=ctx.user.id,
            operation_type=UsageOperationType.SCRIPT_TRANSFORM,
            provider=result.provider,
            model=result.model,
            language=target_lang,
            input_units=result.input_tokens,
            output_units=result.output_tokens,
            status=UsageStatus.SUCCEEDED,
            metadata_json={"script_id": str(script.id), "action": payload.action},
        )
    )
    await db.commit()

    return AIScriptTransformResponse(
        action=payload.action,
        is_draft=True,
        is_mock_fallback=(result.provider == "mock"),
        content=transformed,
        estimated_duration_seconds=estimate_reading_duration_seconds(transformed, target_lang),
    )


@router.get("/usage", response_model=list[UsageRecordOut])
async def list_station_usage(
    limit: int = Query(default=25, ge=1, le=100),
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> list[UsageRecordOut]:
    """List recent AI & TTS usage events for the active station."""
    res = await db.execute(
        select(UsageRecord)
        .where(UsageRecord.station_id == ctx.station.id)
        .order_by(UsageRecord.created_at.desc())
        .limit(limit)
    )
    return [UsageRecordOut.model_validate(r) for r in res.scalars().all()]
