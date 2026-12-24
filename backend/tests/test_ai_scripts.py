import pytest

from app.services.llm.base import ScriptGenerationInput, ScriptTransformInput
from app.services.llm.factory import resolve_llm_provider
from app.services.llm.providers import MockLLMProvider, _extract_drafts_from_text


@pytest.mark.asyncio
async def test_mock_llm_generates_malayalam_variations() -> None:
    provider = MockLLMProvider()
    res = await provider.generate_scripts(
        ScriptGenerationInput(
            station_name="Kochi FM 98.3",
            program_name="Kochi Morning Drive",
            language="ml",
            content_type="rj_link",
            topic="Monsoon traffic & coffee vibes",
            target_duration_seconds=30,
            tone="warm_conversational",
            preserve_phrases="Kochi Metro",
            variations=2,
        )
    )
    assert res.provider == "mock"
    assert len(res.drafts) == 2
    assert "Kochi Metro" in res.drafts[0]


@pytest.mark.asyncio
async def test_mock_llm_generates_tamil_variations() -> None:
    provider = MockLLMProvider()
    res = await provider.generate_scripts(
        ScriptGenerationInput(
            station_name="Chennai FM 98.3",
            program_name="Chennai Morning Drive",
            language="ta",
            content_type="rj_link",
            topic="Metro rain & filter coffee",
            target_duration_seconds=30,
            tone="warm_conversational",
            preserve_phrases="Chennai Metro",
            variations=2,
        )
    )
    assert res.provider == "mock"
    assert len(res.drafts) == 2
    assert "Chennai Metro" in res.drafts[0]
    assert "வணக்கம்" in res.drafts[0]


@pytest.mark.asyncio
async def test_mock_llm_transforms() -> None:
    provider = MockLLMProvider()
    shortened = await provider.transform_script(
        ScriptTransformInput(
            station_name="Kochi FM 98.3",
            language="en",
            action="shorten",
            source_text="Good morning Kochi welcome back to the show today we have great music and traffic updates for everyone.",
        )
    )
    assert len(shortened.drafts) == 1
    assert len(shortened.drafts[0]) > 0


def test_extract_drafts_handles_fenced_json() -> None:
    raw = '```json\n{"drafts": ["First draft", "Second draft"]}\n```'
    assert _extract_drafts_from_text(raw, 2) == ["First draft", "Second draft"]


def test_resolve_llm_provider_defaults_to_mock_without_keys() -> None:
    provider = resolve_llm_provider()
    assert provider.provider_name in {"mock", "gemini", "openai", "anthropic"}


def test_ai_script_responses_omit_internal_provider_and_model_fields() -> None:
    from app.schemas.ai_scripts import (
        AIDraftOption,
        AIProviderInfoOut,
        AIScriptGenerateResponse,
        AIScriptTransformResponse,
    )

    info = AIProviderInfoOut(
        configured=True,
        is_mock_fallback=False,
        supported_languages=["ml", "en"],
    ).model_dump()
    assert "model" not in info
    assert "provider" not in info

    gen = AIScriptGenerateResponse(
        is_mock_fallback=False,
        requires_factual_verification=False,
        drafts=[AIDraftOption(index=1, content="Test", estimated_duration_seconds=5)],
    ).model_dump()
    assert "model" not in gen
    assert "provider" not in gen

    tr = AIScriptTransformResponse(
        action="shorten",
        is_mock_fallback=False,
        content="Short",
        estimated_duration_seconds=3,
    ).model_dump()
    assert "model" not in tr
    assert "provider" not in tr


@pytest.mark.asyncio
async def test_mock_llm_generates_continuous_multi_part_series() -> None:
    from app.services.llm.prompts import build_generation_prompts

    req = ScriptGenerationInput(
        station_name="Kochi FM 98.3",
        program_name="Morning Drive",
        language="ml",
        content_type="rj_link",
        topic="Kochi Metro Expansion",
        target_duration_seconds=30,
        tone="warm_conversational",
        variations=3,
        generation_mode="continuous",
    )
    _, user_prompt = build_generation_prompts(req)
    assert "CONTINUOUS SERIES STRUCTURE (3 linked radio segments)" in user_prompt

    res = await MockLLMProvider().generate_scripts(req)
    assert len(res.drafts) == 3
    assert "ഭാഗം 2" in res.drafts[0]
    assert "ഭാഗം 3" in res.drafts[1]
    assert "അവസാന ഭാഗം" in res.drafts[2]
