from dataclasses import dataclass, field
from typing import Protocol


@dataclass(frozen=True)
class ScriptGenerationInput:
    station_name: str
    program_name: str | None
    language: str  # "ml" | "en"
    content_type: str
    topic: str
    target_duration_seconds: int
    tone: str
    audience: str | None = None
    key_points: str | None = None
    preserve_phrases: str | None = None
    reference_material: str | None = None
    variations: int = 1
    generation_mode: str = "variations"  # "variations" | "continuous"


@dataclass(frozen=True)
class ScriptTransformInput:
    station_name: str
    language: str
    action: str  # rewrite | conversational | simplify | shorten | expand | translate | alt_openings_closings
    source_text: str
    target_language: str | None = None
    target_duration_seconds: int | None = None
    instructions: str | None = None


@dataclass(frozen=True)
class LLMGenerationResult:
    drafts: list[str] = field(default_factory=list)
    provider: str = "mock"
    model: str = "broadly-local-template-v1"
    input_tokens: int = 0
    output_tokens: int = 0


class LLMProvider(Protocol):
    """Provider-independent interface for radio script generation and transformation."""

    provider_name: str
    model_name: str

    async def generate_scripts(self, req: ScriptGenerationInput) -> LLMGenerationResult: ...
    async def transform_script(self, req: ScriptTransformInput) -> LLMGenerationResult: ...
