import unicodedata

from app.core.malayalam import estimate_reading_duration_seconds, normalize_script_text
from app.models import SupportedLanguage


def test_normalize_script_text_to_nfc() -> None:
    decomposed = unicodedata.normalize("NFD", "നമസ്കാരം കൊച്ചി")
    normalized = normalize_script_text(decomposed)
    assert unicodedata.is_normalized("NFC", normalized)


def test_duration_estimation_malayalam_tamil_and_english() -> None:
    assert estimate_reading_duration_seconds("   ", SupportedLanguage.MALAYALAM) == 0
    ml_sample = "നമസ്കാരം കൊച്ചി! ഇന്നത്തെ മോർണിംഗ് ഡ്രൈവിലേക്ക് സ്വാഗതം."
    ta_sample = "வணக்கம் சென்னை! இன்றைய காலை நேர நிகழ்ச்சிக்கு உங்களை வரவேற்கிறோம்."
    en_sample = "Good morning Kochi, welcome to the morning drive show on ninety eight point three."
    assert estimate_reading_duration_seconds(ml_sample, SupportedLanguage.MALAYALAM) >= 3
    assert estimate_reading_duration_seconds(ta_sample, SupportedLanguage.TAMIL) >= 3
    assert estimate_reading_duration_seconds(en_sample, SupportedLanguage.ENGLISH) >= 5
