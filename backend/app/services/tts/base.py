from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class TTSSynthesisInput:
    text: str
    language: str  # "ml" | "en"
    voice_code: str
    delivery_mode: str  # "rj_expressive" | "standard_announcement"
    output_format: str  # "mp3" | "wav"
    speed: float = 1.0
    pitch: float = 0.0
    style: str | None = None
    estimated_duration_seconds: int = 10


@dataclass(frozen=True)
class TTSSynthesisResult:
    audio_bytes: bytes
    file_format: str
    provider_key: str
    characters_billed: int


class TTSProvider(Protocol):
    """Provider-independent interface for Malayalam/English text-to-speech synthesis."""

    provider_key: str

    async def synthesize(self, req: TTSSynthesisInput) -> TTSSynthesisResult: ...
