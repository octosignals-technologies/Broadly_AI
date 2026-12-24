import json
import re

import httpx

from app.core.malayalam import normalize_script_text
from app.services.llm.base import (
    LLMGenerationResult,
    ScriptGenerationInput,
    ScriptTransformInput,
)
from app.services.llm.prompts import build_generation_prompts, build_transform_prompts


def _extract_drafts_from_text(raw: str, expected_count: int = 1) -> list[str]:
    """Parse {"drafts": [...]} JSON safely, falling back to plain text if model didn't wrap JSON."""
    cleaned = raw.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict) and isinstance(parsed.get("drafts"), list):
            items = [normalize_script_text(str(item).strip()) for item in parsed["drafts"] if str(item).strip()]
            if items:
                return items[: max(1, expected_count)]
    except json.JSONDecodeError:
        pass
    return [normalize_script_text(cleaned)] if cleaned else []


class MockLLMProvider:
    """Zero-secret fallback provider for offline/dev testing before external API keys are added."""

    provider_name = "mock"
    model_name = "broadly-local-template-v1"

    async def generate_scripts(self, req: ScriptGenerationInput) -> LLMGenerationResult:
        show = req.program_name or req.station_name
        preserve = f" ({req.preserve_phrases.strip()})" if req.preserve_phrases else ""
        points = f" {req.key_points.strip()}" if req.key_points else ""

        drafts: list[str] = []
        is_continuous = req.generation_mode == "continuous" and req.variations > 1
        total = req.variations
        for idx in range(total):
            part_num = idx + 1
            if is_continuous:
                if req.language == "ml":
                    if part_num == 1:
                        text = (
                            f"നമസ്കാരം പ്രിയ ശ്രോതാക്കളെ! {req.station_name}-ലെ {show}-ലേക്ക് സ്വാഗതം. "
                            f"ഇന്ന് നമ്മൾ സംസാരിക്കുന്നത് '{req.topic}'{preserve} എന്നതിനെക്കുറിച്ചാണ്. "
                            f"ആദ്യ ഭാഗത്തിൽ പ്രധാന തുടക്കം പങ്കുവെയ്ക്കാം — കൂടുതൽ വിശദാംശങ്ങൾക്കായി ഭാഗം 2-ൽ തുടരാം!{points}"
                        )
                    elif part_num < total:
                        text = (
                            f"വീണ്ടും സ്വാഗതം, {show} തുടരുന്നു! "
                            f"നമ്മൾ നേരത്തെ നിർത്തിയ '{req.topic}'{preserve} വിശേഷങ്ങളുടെ അടുത്ത ഭാഗത്തിലേക്ക് കടക്കാം.{points} "
                            f"അടുത്ത പ്രധാന വിവരങ്ങൾക്കായി ഭാഗം {part_num + 1}-ലേക്ക് കടക്കാം — കേട്ടുകൊണ്ടിരിക്കൂ!"
                        )
                    else:
                        text = (
                            f"ഇതാ '{req.topic}'{preserve} പരമ്പരയുടെ അവസാന ഭാഗം! "
                            f"ഇതുവരെ പറഞ്ഞ കാര്യങ്ങളുടെ ചുരുക്കവും പ്രധാന സന്ദേശവുമായാണ് നമ്മൾ ഈ സെഗ്മെന്റ് പൂർത്തിയാക്കുന്നത്.{points} "
                            f"തുടർന്നും കേട്ടുകൊണ്ടിരിക്കൂ {req.station_name}!"
                        )
                elif req.language == "ta":
                    if part_num == 1:
                        text = (
                            f"வணக்கம் நேயர்களே! {req.station_name}-இன் {show}-க்கு உங்களை வரவேற்கிறோம். "
                            f"இன்று நாம் '{req.topic}'{preserve} பற்றி தொடர்ச்சியாகப் பேசப்போகிறோம். "
                            f"முதல் பகுதியில் முக்கிய அறிமுகத்தைப் பார்க்கலாம் — அடுத்த பகுதி 2-இல் தொடரும்!{points}"
                        )
                    elif part_num < total:
                        text = (
                            f"மீண்டும் இணைந்ததற்கு நன்றி, {show} தொடர்கிறது! "
                            f"முந்தைய பகுதியின் தொடர்ச்சியாக '{req.topic}'{preserve} குறித்த அடுத்த முக்கிய தகவல்களைப் பார்க்கலாம்.{points} "
                            f"இன்னும் சில நொடிகளில் பகுதி {part_num + 1}-உடன் தொடரலாம்!"
                        )
                    else:
                        text = (
                            f"இதோ '{req.topic}'{preserve} தொடரின் நிறைவுப் பகுதி! "
                            f"இதுவரை பகிர்ந்த தகவல்களின் முழுமையான தொகுப்புடன் இந்தப் பகுதியை நிறைவு செய்கிறோம்.{points} "
                            f"தொடர்ந்து கேட்டுக்கொண்டே இருங்கள் {req.station_name}!"
                        )
                else:
                    if part_num == 1:
                        text = (
                            f"Welcome to {show} on {req.station_name}! "
                            f"Over the next {total} segments we're unpacking {req.topic}{preserve}. "
                            f"Let's kick off Part 1 with the key setup — stick around, because Part 2 picks this right up!{points}"
                        )
                    elif part_num < total:
                        text = (
                            f"Welcome back to {show} — continuing right where we left off on {req.topic}{preserve}.{points} "
                            f"Stay tuned as we head straight into Part {part_num + 1} next!"
                        )
                    else:
                        text = (
                            f"Wrapping up our {total}-part series on {req.topic}{preserve} right here on {req.station_name}.{points} "
                            f"Thanks for staying with us through all {total} parts — keep it locked!"
                        )
                drafts.append(normalize_script_text(text))
                continue

            if req.language == "ml":
                opener = (
                    "നമസ്കാരം പ്രിയ ശ്രോതാക്കളെ!"
                    if idx == 0
                    else ("ഹലോ കൂട്ടുകാരെ, വീണ്ടും സ്വാഗതം!" if idx == 1 else "ഹായ് കൊച്ചി, ഇതാ പുതിയ അപ്ഡേറ്റ്!")
                )
                text = (
                    f"{opener} നിങ്ങൾ കേൾക്കുന്നത് {req.station_name}-ലെ {show} ആണ്. "
                    f"ഇന്ന് നമുക്ക് '{req.topic}'{preserve} എന്ന വിഷയത്തെക്കുറിച്ച് സംസാരിക്കാം.{points} "
                    f"[AI Draft — verify local facts and timings before broadcast · ~{req.target_duration_seconds}s]"
                )
            elif req.language == "ta":
                opener = (
                    "வணக்கம் நேயர்களே!"
                    if idx == 0
                    else ("ஹலோ நண்பர்களே, மீண்டும் வரவேற்கிறோம்!" if idx == 1 else "வணக்கம்! இதோ இன்றைய ஸ்பெஷல் அப்டேட்!")
                )
                text = (
                    f"{opener} நீங்கள் கேட்டுக்கொண்டிருப்பது {req.station_name}-இன் {show}. "
                    f"இன்று நாம் '{req.topic}'{preserve} பற்றி பேசலாம்.{points} "
                    f"[AI Draft — verify local facts and timings before broadcast · ~{req.target_duration_seconds}s]"
                )
            else:
                opener = (
                    "Hey listeners, welcome back!"
                    if idx == 0
                    else ("Good to have you tuned in!" if idx == 1 else "Right here on your favorite frequency!")
                )
                text = (
                    f"{opener} You're tuned into {show} on {req.station_name}. "
                    f"Up next, let's talk about {req.topic}{preserve}.{points} "
                    f"[AI Draft — verify facts before broadcast · ~{req.target_duration_seconds}s]"
                )
            drafts.append(normalize_script_text(text))

        return LLMGenerationResult(
            drafts=drafts,
            provider=self.provider_name,
            model=self.model_name,
            input_tokens=len(req.topic.split()) * 4,
            output_tokens=sum(len(d.split()) for d in drafts),
        )

    async def transform_script(self, req: ScriptTransformInput) -> LLMGenerationResult:
        text = normalize_script_text(req.source_text.strip())
        target_lang = req.target_language or req.language

        if req.action == "shorten":
            words = text.split()
            shortened = " ".join(words[: max(8, len(words) // 2)])
            out = f"{shortened}..." if len(words) > 8 else shortened
        elif req.action == "expand":
            if target_lang == "ml":
                suffix = " കൂടുതൽ വിശേഷങ്ങളുമായി ഞങ്ങൾ ഉടൻ തിരിച്ചെത്തും, തുടർന്നും കേട്ടുകൊണ്ടിരിക്കൂ!"
            elif target_lang == "ta":
                suffix = " மேலும் பல சுவாரசிய தகவல்களுடன் தொடர்ந்து இணைந்திருங்கள்!"
            else:
                suffix = " Stay tuned right here—we have plenty more coming up for you on air!"
            out = f"{text}{suffix}"
        elif req.action == "alt_openings_closings":
            if target_lang == "ml":
                out = (
                    "Alternative Openings:\n"
                    "1. നമസ്കാരം പ്രിയ ശ്രോതാക്കളെ, നല്ലൊരു ദിനം ആശംസിക്കുന്നു!\n"
                    "2. ഹലോ കൂട്ടുകാരെ, നിങ്ങളുടെ പ്രിയപ്പെട്ട ഷോയിലേക്ക് സ്വാഗതം!\n\n"
                    "Alternative Closings:\n"
                    "1. അപ്പോൾ അടുത്ത പാട്ടിന് ശേഷം വീണ്ടും കാണാം!\n"
                    "2. തുടർന്നും കേട്ടുകൊണ്ടിരിക്കൂ, നിങ്ങളോടൊപ്പം Broadly AI Studio!"
                )
            elif target_lang == "ta":
                out = (
                    "Alternative Openings:\n"
                    "1. வணக்கம் நேயர்களே, இனிய நாள் நல்வாழ்த்துக்கள்!\n"
                    "2. ஹலோ நண்பர்களே, உங்கள் விருப்பமான நிகழ்ச்சிக்கு வரவேற்கிறோம்!\n\n"
                    "Alternative Closings:\n"
                    "1. அடுத்த பாடலுக்குப் பிறகு மீண்டும் சந்திக்கலாம்!\n"
                    "2. தொடர்ந்து கேட்டுக்கொண்டே இருங்கள், இது உங்கள் Broadly AI Studio!"
                )
            else:
                out = (
                    "Alternative Openings:\n"
                    "1. Hey everyone, welcome back to the show!\n"
                    "2. Good vibes all around—you're tuned in right where you need to be!\n\n"
                    "Alternative Closings:\n"
                    "1. Keep it locked right here—music up next!\n"
                    "2. Stay tuned, we'll be right back after this track!"
                )
        elif req.action == "translate":
            if target_lang == "ml":
                out = f"[Malayalam Draft Adaptation] നമസ്കാരം ശ്രോതാക്കളെ! ({text})"
            elif target_lang == "ta":
                out = f"[Tamil Draft Adaptation] வணக்கம் நேயர்களே! ({text})"
            else:
                out = f"[English Draft Adaptation] Hello listeners! ({text})"
        else:
            if target_lang == "ml":
                prefix = "ഹലോ കൂട്ടുകാരെ — "
            elif target_lang == "ta":
                prefix = "ஹலோ நண்பர்களே — "
            else:
                prefix = "On air now — "
            out = f"{prefix}{text}"

        return LLMGenerationResult(
            drafts=[normalize_script_text(out)],
            provider=self.provider_name,
            model=self.model_name,
            input_tokens=len(text.split()),
            output_tokens=len(out.split()),
        )


class GeminiLLMProvider:
    """Google Gemini REST adapter using server-side GEMINI_API_KEY."""

    provider_name = "gemini"

    def __init__(self, api_key: str, model: str, timeout: float = 45.0) -> None:
        self.api_key = api_key
        self.model_name = model
        self.timeout = timeout

    async def _call(self, system_prompt: str, user_prompt: str, expected_count: int) -> LLMGenerationResult:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model_name}:generateContent"
        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {"temperature": 0.7, "responseMimeType": "application/json"},
        }
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            res = await client.post(url, params={"key": self.api_key}, json=payload)
            res.raise_for_status()
            data = res.json()

        text = data["candidates"][0]["content"]["parts"][0]["text"]
        usage = data.get("usageMetadata", {})
        return LLMGenerationResult(
            drafts=_extract_drafts_from_text(text, expected_count),
            provider=self.provider_name,
            model=self.model_name,
            input_tokens=int(usage.get("promptTokenCount", 0)),
            output_tokens=int(usage.get("candidatesTokenCount", 0)),
        )

    async def generate_scripts(self, req: ScriptGenerationInput) -> LLMGenerationResult:
        sys_p, user_p = build_generation_prompts(req)
        return await self._call(sys_p, user_p, req.variations)

    async def transform_script(self, req: ScriptTransformInput) -> LLMGenerationResult:
        sys_p, user_p = build_transform_prompts(req)
        return await self._call(sys_p, user_p, 1)


class OpenAICompatibleLLMProvider:
    """OpenAI / Ollama / vLLM compatible Chat Completions adapter."""

    provider_name = "openai"

    def __init__(self, api_key: str, base_url: str, model: str, timeout: float = 45.0) -> None:
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model_name = model
        self.timeout = timeout

    async def _call(self, system_prompt: str, user_prompt: str, expected_count: int) -> LLMGenerationResult:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        payload = {
            "model": self.model_name,
            "temperature": 0.7,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            res = await client.post(f"{self.base_url}/chat/completions", headers=headers, json=payload)
            res.raise_for_status()
            data = res.json()

        text = data["choices"][0]["message"]["content"]
        usage = data.get("usage", {})
        return LLMGenerationResult(
            drafts=_extract_drafts_from_text(text, expected_count),
            provider=self.provider_name,
            model=self.model_name,
            input_tokens=int(usage.get("prompt_tokens", 0)),
            output_tokens=int(usage.get("completion_tokens", 0)),
        )

    async def generate_scripts(self, req: ScriptGenerationInput) -> LLMGenerationResult:
        sys_p, user_p = build_generation_prompts(req)
        return await self._call(sys_p, user_p, req.variations)

    async def transform_script(self, req: ScriptTransformInput) -> LLMGenerationResult:
        sys_p, user_p = build_transform_prompts(req)
        return await self._call(sys_p, user_p, 1)


class AnthropicLLMProvider:
    """Anthropic Claude Messages API adapter."""

    provider_name = "anthropic"

    def __init__(self, api_key: str, model: str, timeout: float = 45.0) -> None:
        self.api_key = api_key
        self.model_name = model
        self.timeout = timeout

    async def _call(self, system_prompt: str, user_prompt: str, expected_count: int) -> LLMGenerationResult:
        headers = {
            "x-api-key": self.api_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }
        payload = {
            "model": self.model_name,
            "max_tokens": 4096 if expected_count > 1 else 2048,
            "system": system_prompt,
            "messages": [{"role": "user", "content": user_prompt}],
        }
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            res = await client.post("https://api.anthropic.com/v1/messages", headers=headers, json=payload)
            res.raise_for_status()
            data = res.json()

        text = data["content"][0]["text"]
        usage = data.get("usage", {})
        return LLMGenerationResult(
            drafts=_extract_drafts_from_text(text, expected_count),
            provider=self.provider_name,
            model=self.model_name,
            input_tokens=int(usage.get("input_tokens", 0)),
            output_tokens=int(usage.get("output_tokens", 0)),
        )

    async def generate_scripts(self, req: ScriptGenerationInput) -> LLMGenerationResult:
        sys_p, user_p = build_generation_prompts(req)
        return await self._call(sys_p, user_p, req.variations)

    async def transform_script(self, req: ScriptTransformInput) -> LLMGenerationResult:
        sys_p, user_p = build_transform_prompts(req)
        return await self._call(sys_p, user_p, 1)
