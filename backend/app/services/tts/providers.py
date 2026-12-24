import base64
from contextlib import suppress
from xml.sax.saxutils import escape

import httpx

from app.core.malayalam import normalize_script_text
from app.services.tts.audio_tools import (
    synthesize_studio_fallback_audio,
    transcode_audio_bytes,
)
from app.services.tts.base import TTSSynthesisInput, TTSSynthesisResult


def _bcp47_lang(language: str) -> str:
    """Map Broadly ISO code to regional BCP-47 speech locale."""
    return {"ml": "ml-IN", "ta": "ta-IN"}.get(language, "en-IN")


def _apply_delivery_style(req: TTSSynthesisInput) -> tuple[float, float]:
    """Adjust effective (speed, pitch) per style so RJ vs Announcement sound distinct."""
    if req.delivery_mode == "rj_expressive":
        return min(1.5, round(req.speed + 0.08, 2)), min(6.0, round(req.pitch + 1.5, 2))
    return max(0.75, round(req.speed - 0.06, 2)), max(-6.0, round(req.pitch - 1.0, 2))


class LocalStudioTTSProvider:
    """Offline FFmpeg audio synthesizer for local testing without external TTS billing."""

    provider_key = "local_studio"

    async def synthesize(self, req: TTSSynthesisInput) -> TTSSynthesisResult:
        text = normalize_script_text(req.text)
        audio_bytes = await synthesize_studio_fallback_audio(
            duration_seconds=min(12, max(3, req.estimated_duration_seconds)),
            target_format=req.output_format,
        )
        return TTSSynthesisResult(
            audio_bytes=audio_bytes,
            file_format=req.output_format,
            provider_key=self.provider_key,
            characters_billed=len(text),
        )


class EdgeTTSProvider:
    """Free zero-key Neural TTS using Microsoft Edge Read-Aloud voices (ml-IN & en-IN)."""

    provider_key = "edge_tts"

    async def synthesize(self, req: TTSSynthesisInput) -> TTSSynthesisResult:
        import edge_tts

        text = normalize_script_text(req.text)
        eff_speed, eff_pitch = _apply_delivery_style(req)
        rate_pct = f"{round((eff_speed - 1.0) * 100):+d}%"
        pitch_hz = f"{round(eff_pitch * 5):+d}Hz"
        communicate = edge_tts.Communicate(
            text=text,
            voice=req.voice_code,
            rate=rate_pct,
            pitch=pitch_hz,
        )
        chunks: list[bytes] = []
        async for chunk in communicate.stream():
            if chunk.get("type") == "audio" and chunk.get("data"):
                chunks.append(chunk["data"])
        mp3_bytes = b"".join(chunks)
        if not mp3_bytes:
            raise RuntimeError("Edge TTS returned empty audio stream")

        out_bytes = await transcode_audio_bytes(mp3_bytes, "mp3", req.output_format)
        return TTSSynthesisResult(
            audio_bytes=out_bytes,
            file_format=req.output_format,
            provider_key=self.provider_key,
            characters_billed=len(text),
        )


class SarvamTTSProvider:
    """Sarvam AI Bulbul TTS adapter (Malayalam ml-IN & English en-IN)."""

    provider_key = "sarvam"

    def __init__(self, api_key: str, model: str = "bulbul:v2", base_url: str | None = None) -> None:
        self.api_key = api_key
        self.model = model
        self.base_url = (base_url or "https://api.sarvam.ai").rstrip("/")

    async def synthesize(self, req: TTSSynthesisInput) -> TTSSynthesisResult:
        text = normalize_script_text(req.text)
        lang_code = _bcp47_lang(req.language)
        eff_speed, eff_pitch = _apply_delivery_style(req)
        payload = {
            "inputs": [text[:1500]],
            "target_language_code": lang_code,
            "speaker": req.voice_code,
            "pitch": eff_pitch,
            "pace": eff_speed,
            "loudness": 1.2 if req.delivery_mode == "rj_expressive" else 1.0,
            "model": self.model,
        }
        async with httpx.AsyncClient(timeout=60.0) as client:
            res = await client.post(
                f"{self.base_url}/text-to-speech",
                headers={"api-subscription-key": self.api_key, "Content-Type": "application/json"},
                json=payload,
            )
            res.raise_for_status()
            data = res.json()

        raw_wav = base64.b64decode(data["audios"][0])
        out_bytes = await transcode_audio_bytes(raw_wav, "wav", req.output_format)
        return TTSSynthesisResult(
            audio_bytes=out_bytes,
            file_format=req.output_format,
            provider_key=self.provider_key,
            characters_billed=len(text),
        )


class ElevenLabsTTSProvider:
    """ElevenLabs Multilingual TTS adapter."""

    provider_key = "elevenlabs"

    def __init__(self, api_key: str, model: str = "eleven_multilingual_v2") -> None:
        self.api_key = api_key
        self.model = model

    async def synthesize(self, req: TTSSynthesisInput) -> TTSSynthesisResult:
        text = normalize_script_text(req.text)
        eff_speed, _ = _apply_delivery_style(req)
        stability = 0.35 if req.delivery_mode == "rj_expressive" else 0.72
        payload = {
            "text": text,
            "model_id": self.model,
            "voice_settings": {
                "stability": stability,
                "similarity_boost": 0.78,
                "speed": eff_speed,
            },
        }
        async with httpx.AsyncClient(timeout=60.0) as client:
            res = await client.post(
                f"https://api.elevenlabs.io/v1/text-to-speech/{req.voice_code}",
                headers={"xi-api-key": self.api_key, "Content-Type": "application/json"},
                json=payload,
            )
            if res.status_code >= 400:
                detail = res.text[:300]
                with suppress(Exception):
                    err_json = res.json()
                    raw_detail = err_json.get("detail")
                    if isinstance(raw_detail, dict) and raw_detail.get("message"):
                        detail = str(raw_detail["message"])
                    elif isinstance(raw_detail, str):
                        detail = raw_detail
                if res.status_code == 402:
                    raise RuntimeError(
                        f"ElevenLabs (402): {detail} — Premade voices or an upgraded ElevenLabs plan may be required."
                    )
                raise RuntimeError(f"ElevenLabs ({res.status_code}): {detail}")
            mp3_bytes = res.content

        out_bytes = await transcode_audio_bytes(mp3_bytes, "mp3", req.output_format)
        return TTSSynthesisResult(
            audio_bytes=out_bytes,
            file_format=req.output_format,
            provider_key=self.provider_key,
            characters_billed=len(text),
        )


class GoogleCloudTTSProvider:
    """Google Cloud Text-to-Speech REST adapter (ml-IN & en-IN)."""

    provider_key = "google_tts"

    def __init__(self, api_key: str) -> None:
        self.api_key = api_key

    async def synthesize(self, req: TTSSynthesisInput) -> TTSSynthesisResult:
        text = normalize_script_text(req.text)
        lang_code = _bcp47_lang(req.language)
        eff_speed, eff_pitch = _apply_delivery_style(req)
        encoding = "LINEAR16" if req.output_format == "wav" else "MP3"
        payload = {
            "input": {"text": text},
            "voice": {"languageCode": lang_code, "name": req.voice_code},
            "audioConfig": {
                "audioEncoding": encoding,
                "speakingRate": eff_speed,
                "pitch": eff_pitch,
            },
        }
        async with httpx.AsyncClient(timeout=60.0) as client:
            res = await client.post(
                "https://texttospeech.googleapis.com/v1/text:synthesize",
                params={"key": self.api_key},
                json=payload,
            )
            res.raise_for_status()
            data = res.json()

        audio_bytes = base64.b64decode(data["audioContent"])
        return TTSSynthesisResult(
            audio_bytes=audio_bytes,
            file_format=req.output_format,
            provider_key=self.provider_key,
            characters_billed=len(text),
        )


class AzureSpeechTTSProvider:
    """Azure AI Speech SSML adapter (ml-IN & en-IN Neural voices)."""

    provider_key = "azure_speech"

    def __init__(self, api_key: str, base_url: str | None = None) -> None:
        self.api_key = api_key
        # base_url can hold region endpoint e.g. https://centralindia.tts.speech.microsoft.com
        self.endpoint = (base_url or "https://centralindia.tts.speech.microsoft.com").rstrip("/")

    async def synthesize(self, req: TTSSynthesisInput) -> TTSSynthesisResult:
        text = normalize_script_text(req.text)
        lang_code = _bcp47_lang(req.language)
        eff_speed, eff_pitch = _apply_delivery_style(req)
        rate_pct = f"{round((eff_speed - 1.0) * 100):+d}%"
        pitch_st = f"{eff_pitch:+.1f}st"
        body_xml = escape(text)
        ssml = (
            f"<speak version='1.0' xml:lang='{lang_code}'>"
            f"<voice name='{escape(req.voice_code)}'>"
            f"<prosody rate='{rate_pct}' pitch='{pitch_st}'>{body_xml}</prosody>"
            f"</voice></speak>"
        )
        fmt_header = (
            "riff-24khz-16bit-mono-pcm"
            if req.output_format == "wav"
            else "audio-24khz-96kbitrate-mono-mp3"
        )
        async with httpx.AsyncClient(timeout=60.0) as client:
            res = await client.post(
                f"{self.endpoint}/cognitiveservices/v1",
                headers={
                    "Ocp-Apim-Subscription-Key": self.api_key,
                    "Content-Type": "application/ssml+xml",
                    "X-Microsoft-OutputFormat": fmt_header,
                },
                content=ssml.encode("utf-8"),
            )
            res.raise_for_status()
            audio_bytes = res.content

        return TTSSynthesisResult(
            audio_bytes=audio_bytes,
            file_format=req.output_format,
            provider_key=self.provider_key,
            characters_billed=len(text),
        )


class LaresTTSProvider:
    """Lares Voice Platform TTS adapter (lares-voice-v1 WAV & MP3)."""

    provider_key = "lares"

    def __init__(self, api_key: str, base_url: str | None = None) -> None:
        cleaned = api_key.strip().strip('"').strip("'")
        for prefix in ("x-api-key:", "authorization:", "bearer "):
            if cleaned.lower().startswith(prefix):
                cleaned = cleaned[len(prefix) :].strip()
        self.api_key = cleaned
        self.base_url = (base_url or "https://34-93-197-121.sslip.io").rstrip("/")

    async def synthesize(self, req: TTSSynthesisInput) -> TTSSynthesisResult:
        text = normalize_script_text(req.text)
        eff_speed, _ = _apply_delivery_style(req)
        fmt = "wav" if req.output_format.lower() == "wav" else "mp3"
        payload: dict = {
            "text": text,
            "format": fmt,
            "language": req.language,
            "speed": eff_speed,
        }
        voice_id = (req.voice_code or "").strip()
        if voice_id and voice_id not in {"default", "ml-default", "ta-default"}:
            payload["voice_id"] = voice_id

        async with httpx.AsyncClient(timeout=45.0, follow_redirects=True) as client:
            res = await client.post(
                f"{self.base_url}/tts",
                headers={
                    "X-API-Key": self.api_key,
                    "Authorization": f"Bearer {self.api_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            if res.status_code >= 400:
                detail = res.text[:300]
                raise RuntimeError(f"Lares TTS failed ({res.status_code}): {detail}")
            audio_bytes = res.content

        if not audio_bytes:
            raise RuntimeError("Lares TTS returned an empty audio stream")

        return TTSSynthesisResult(
            audio_bytes=audio_bytes,
            file_format=fmt,
            provider_key=self.provider_key,
            characters_billed=len(text),
        )
