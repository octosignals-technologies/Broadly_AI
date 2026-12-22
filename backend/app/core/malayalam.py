import math
import re
import unicodedata

from app.models.core import SupportedLanguage


def normalize_script_text(text: str) -> str:
    """Normalize Malayalam/Tamil/English text to Unicode NFC for consistent storage and TTS."""
    return unicodedata.normalize("NFC", text)


def apply_pronunciation_dictionary(
    text: str,
    rules: list[tuple[str, str]],
) -> str:
    """
    Apply station pronunciation overrides right before TTS synthesis without mutating saved revisions.
    Longer terms are replaced first; ASCII/alphanumeric terms match on word boundaries.
    """
    output = normalize_script_text(text)
    sorted_rules = sorted(
        ((normalize_script_text(src).strip(), normalize_script_text(dst).strip()) for src, dst in rules if src and src.strip()),
        key=lambda pair: len(pair[0]),
        reverse=True,
    )
    for src, dst in sorted_rules:
        if src.isascii() and any(ch.isalnum() for ch in src):
            pattern = re.compile(rf"(?<!\w){re.escape(src)}(?!\w)", re.IGNORECASE)
            output = pattern.sub(lambda _m, rep=dst: rep, output)
        else:
            output = output.replace(src, dst)
    return output


def estimate_reading_duration_seconds(text: str, language: SupportedLanguage | str) -> int:
    """
    Estimate radio reading duration in seconds.

    Malayalam and Tamil are agglutinative (fewer spaces, longer compound words),
    so non-whitespace character density (~11.5 chars/sec) is more accurate than
    whitespace word counting. English uses ~145 words/minute.
    """
    cleaned = normalize_script_text(text).strip()
    if not cleaned:
        return 0

    lang_val = language.value if isinstance(language, SupportedLanguage) else str(language)
    if lang_val in {SupportedLanguage.MALAYALAM.value, SupportedLanguage.TAMIL.value}:
        non_space_chars = len("".join(cleaned.split()))
        return max(1, round(non_space_chars / 11.5))

    words = len(cleaned.split())
    return max(1, math.ceil((words / 145) * 60))
