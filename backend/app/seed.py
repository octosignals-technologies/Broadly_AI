import structlog
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.malayalam import estimate_reading_duration_seconds, normalize_script_text
from app.core.security import hash_password
from app.models import (
    AIProviderConfig,
    DeliveryMode,
    PronunciationEntry,
    ProviderCategory,
    RevisionReviewStatus,
    RevisionSourceType,
    Script,
    ScriptContentType,
    ScriptRevision,
    ScriptStatus,
    ScriptTemplate,
    Station,
    StationMembership,
    StationRole,
    SupportedLanguage,
    User,
    VoicePreset,
)

logger = structlog.get_logger(__name__)


async def seed_initial_data(db: AsyncSession) -> None:
    """Idempotently bootstrap initial Platform Admin, demo station, and sample scripts."""
    settings = get_settings()
    if not settings.SEED_DEMO_DATA:
        return

    admin_email = settings.ADMIN_EMAIL.lower().strip()
    admin_res = await db.execute(select(User).where(User.email == admin_email))
    admin = admin_res.scalar_one_or_none()
    if not admin:
        admin = User(
            email=admin_email,
            full_name="Platform Admin",
            password_hash=hash_password(settings.ADMIN_PASSWORD),
            is_platform_admin=True,
            preferred_language=SupportedLanguage.ENGLISH,
        )
        db.add(admin)
        await db.flush()
        logger.info("seed.created_platform_admin", email=admin_email)

    station_res = await db.execute(select(Station).where(Station.slug == "kochi-fm-demo"))
    station = station_res.scalar_one_or_none()
    if not station:
        station = Station(
            name="Kochi FM 98.3 (Demo)",
            slug="kochi-fm-demo",
            default_language=SupportedLanguage.MALAYALAM,
            require_approval_before_audio=True,
            allow_self_approval=False,
        )
        db.add(station)
        await db.flush()
        db.add(
            StationMembership(
                user_id=admin.id,
                station_id=station.id,
                role=StationRole.STATION_ADMIN,
            )
        )
        logger.info("seed.created_demo_station", slug=station.slug)

    rj_email = "rj.malayalam@broadly.ai"
    rj_res = await db.execute(select(User).where(User.email == rj_email))
    rj_user = rj_res.scalar_one_or_none()
    if not rj_user:
        rj_user = User(
            email=rj_email,
            full_name="Arjun Menon (RJ)",
            password_hash=hash_password("BroadlyRJ!2026"),
            is_platform_admin=False,
            preferred_language=SupportedLanguage.MALAYALAM,
        )
        db.add(rj_user)
        await db.flush()
        db.add(
            StationMembership(
                user_id=rj_user.id,
                station_id=station.id,
                role=StationRole.RJ,
            )
        )
        logger.info("seed.created_demo_rj", email=rj_email)

    # Seed sample scripts if station currently has none
    existing_scripts = await db.execute(select(Script.id).where(Script.station_id == station.id).limit(1))
    if existing_scripts.scalar_one_or_none() is None:
        ml_text = normalize_script_text(
            "നമസ്കാരം കൊച്ചി! ഇന്നത്തെ മോർണിംഗ് ഡ്രൈവിലേക്ക് എല്ലാവർക്കും സ്വാഗതം. "
            "വൈറ്റില ജംഗ്ഷനിൽ രാവിലെ ചെറിയ ഗതാഗതക്കുരുക്കുണ്ട്, അതിനാൽ യാത്രക്കാർ അല്പം നേരത്തെ ഇറങ്ങാൻ ശ്രദ്ധിക്കുക."
        )
        ml_script = Script(
            station_id=station.id,
            title="മോർണിംഗ് ഡ്രൈവ് — ട്രാഫിക് & വെതർ അപ്ഡേറ്റ്",
            language=SupportedLanguage.MALAYALAM,
            content_type=ScriptContentType.TRAFFIC_WEATHER,
            topic="Morning traffic advisory for Vyttila & Edappally",
            target_duration_seconds=30,
            status=ScriptStatus.DRAFT,
            created_by_id=rj_user.id,
        )
        db.add(ml_script)
        await db.flush()
        ml_rev = ScriptRevision(
            station_id=station.id,
            script_id=ml_script.id,
            revision_number=1,
            content=ml_text,
            estimated_duration_seconds=estimate_reading_duration_seconds(ml_text, SupportedLanguage.MALAYALAM),
            source_type=RevisionSourceType.MANUAL,
            review_status=RevisionReviewStatus.DRAFT,
            change_note="Initial draft",
            created_by_id=rj_user.id,
        )
        db.add(ml_rev)
        await db.flush()
        ml_script.current_revision_id = ml_rev.id

        en_text = (
            "Good evening Kochi! You're listening to 98.3 FM. "
            "Coming up this weekend, Marine Drive hosts the Malabar Food & Music Festival—stay tuned for pass giveaways!"
        )
        en_script = Script(
            station_id=station.id,
            title="Weekend Food & Music Festival Promo",
            language=SupportedLanguage.ENGLISH,
            content_type=ScriptContentType.EVENT_ANNOUNCEMENT,
            topic="Marine Drive weekend festival link",
            target_duration_seconds=25,
            status=ScriptStatus.DRAFT,
            created_by_id=rj_user.id,
        )
        db.add(en_script)
        await db.flush()
        en_rev = ScriptRevision(
            station_id=station.id,
            script_id=en_script.id,
            revision_number=1,
            content=en_text,
            estimated_duration_seconds=estimate_reading_duration_seconds(en_text, SupportedLanguage.ENGLISH),
            source_type=RevisionSourceType.MANUAL,
            review_status=RevisionReviewStatus.DRAFT,
            change_note="Initial draft",
            created_by_id=rj_user.id,
        )
        db.add(en_rev)
        await db.flush()
        en_script.current_revision_id = en_rev.id

    # Seed default AI & TTS provider catalog rows for Superadmin Configurations
    default_providers = [
        ("gemini", "Google Gemini", ProviderCategory.LLM, "gemini-2.5-flash", None),
        ("openai", "OpenAI / Compatible (Ollama/vLLM)", ProviderCategory.LLM, "gpt-4o-mini", "https://api.openai.com/v1"),
        ("anthropic", "Anthropic Claude", ProviderCategory.LLM, "claude-3-5-sonnet-latest", None),
        ("lares", "Lares Voice Platform", ProviderCategory.TTS, "lares-voice-v1", "https://34-93-197-121.sslip.io"),
        ("sarvam", "Sarvam AI (Bulbul Malayalam/Indic)", ProviderCategory.TTS, "bulbul:v2", None),
        ("google_tts", "Google Cloud TTS (Chirp / ml-IN)", ProviderCategory.TTS, "ml-IN-Chirp3-HD", None),
        ("azure_speech", "Azure AI Speech (ml-IN Neural)", ProviderCategory.TTS, "ml-IN-SobhanaNeural", None),
        ("elevenlabs", "ElevenLabs Multilingual", ProviderCategory.TTS, "eleven_multilingual_v2", None),
    ]
    for p_key, p_name, p_cat, p_model, p_url in default_providers:
        exists_p = await db.execute(select(AIProviderConfig.id).where(AIProviderConfig.provider_key == p_key))
        if exists_p.scalar_one_or_none() is None:
            db.add(
                AIProviderConfig(
                    provider_key=p_key,
                    display_name=p_name,
                    category=p_cat,
                    model_name=p_model,
                    base_url=p_url,
                )
            )

    # Seed default Voice Catalog presets (edge_tts + local_studio work free without keys; external providers unlock via Configurations)
    voice_presets = [
        (
            "lares",
            "c49ff855-c112-4eef-b524-9547bc3fcc9f",
            "Lares Studio — English Voice",
            SupportedLanguage.ENGLISH,
            "Neutral",
            "High-fidelity Lares Voice Platform neural English synthesis (WAV & MP3).",
            [DeliveryMode.RJ_EXPRESSIVE.value, DeliveryMode.STANDARD_ANNOUNCEMENT.value],
            {"supports_speed": True, "min_speed": 0.75, "max_speed": 1.5, "supports_pitch": False, "supports_style": False, "supported_formats": ["wav", "mp3"]},
        ),
        (
            "lares",
            "default",
            "Lares Studio — Malayalam / Bilingual",
            SupportedLanguage.MALAYALAM,
            "Neutral",
            "Lares Voice Platform synthesis with Malayalam language routing (WAV & MP3).",
            [DeliveryMode.RJ_EXPRESSIVE.value, DeliveryMode.STANDARD_ANNOUNCEMENT.value],
            {"supports_speed": True, "min_speed": 0.75, "max_speed": 1.5, "supports_pitch": False, "supports_style": False, "supported_formats": ["wav", "mp3"]},
        ),
        (
            "lares",
            "ta-default",
            "Lares Studio — Tamil / Bilingual",
            SupportedLanguage.TAMIL,
            "Neutral",
            "Lares Voice Platform synthesis with Tamil language routing (WAV & MP3).",
            [DeliveryMode.RJ_EXPRESSIVE.value, DeliveryMode.STANDARD_ANNOUNCEMENT.value],
            {"supports_speed": True, "min_speed": 0.75, "max_speed": 1.5, "supports_pitch": False, "supports_style": False, "supported_formats": ["wav", "mp3"]},
        ),
        (
            "edge_tts",
            "ml-IN-SobhanaNeural",
            "Sobhana — Free Malayalam Neural",
            SupportedLanguage.MALAYALAM,
            "Female",
            "Free zero-key Neural Malayalam voice (Microsoft Edge Read-Aloud) for RJ links & demos.",
            [DeliveryMode.RJ_EXPRESSIVE.value, DeliveryMode.STANDARD_ANNOUNCEMENT.value],
            {"supports_speed": True, "min_speed": 0.75, "max_speed": 1.4, "supports_pitch": True, "min_pitch": -6.0, "max_pitch": 6.0, "supports_style": False, "supported_formats": ["mp3", "wav"]},
        ),
        (
            "edge_tts",
            "ta-IN-PallaviNeural",
            "Pallavi — Free Tamil Neural",
            SupportedLanguage.TAMIL,
            "Female",
            "Free zero-key Neural Tamil female voice (Microsoft Edge Read-Aloud) for RJ links & shows.",
            [DeliveryMode.RJ_EXPRESSIVE.value, DeliveryMode.STANDARD_ANNOUNCEMENT.value],
            {"supports_speed": True, "min_speed": 0.75, "max_speed": 1.4, "supports_pitch": True, "min_pitch": -6.0, "max_pitch": 6.0, "supports_style": False, "supported_formats": ["mp3", "wav"]},
        ),
        (
            "edge_tts",
            "ta-IN-ValluvarNeural",
            "Valluvar — Free Tamil Neural",
            SupportedLanguage.TAMIL,
            "Male",
            "Free zero-key Neural Tamil male voice (Microsoft Edge Read-Aloud) for news & announcements.",
            [DeliveryMode.STANDARD_ANNOUNCEMENT.value, DeliveryMode.RJ_EXPRESSIVE.value],
            {"supports_speed": True, "min_speed": 0.75, "max_speed": 1.4, "supports_pitch": True, "min_pitch": -6.0, "max_pitch": 6.0, "supports_style": False, "supported_formats": ["mp3", "wav"]},
        ),
        (
            "edge_tts",
            "ml-IN-MidhunNeural",
            "Midhun — Free Malayalam Neural",
            SupportedLanguage.MALAYALAM,
            "Male",
            "Free zero-key Neural Malayalam male voice (Microsoft Edge Read-Aloud) for news & shows.",
            [DeliveryMode.STANDARD_ANNOUNCEMENT.value, DeliveryMode.RJ_EXPRESSIVE.value],
            {"supports_speed": True, "min_speed": 0.75, "max_speed": 1.4, "supports_pitch": True, "min_pitch": -6.0, "max_pitch": 6.0, "supports_style": False, "supported_formats": ["mp3", "wav"]},
        ),
        (
            "edge_tts",
            "en-IN-NeerjaNeural",
            "Neerja — Free English (IN) Neural",
            SupportedLanguage.ENGLISH,
            "Female",
            "Free zero-key Indian-English female neural voice for promos & bilingual segments.",
            [DeliveryMode.RJ_EXPRESSIVE.value, DeliveryMode.STANDARD_ANNOUNCEMENT.value],
            {"supports_speed": True, "min_speed": 0.75, "max_speed": 1.4, "supports_pitch": True, "min_pitch": -6.0, "max_pitch": 6.0, "supports_style": False, "supported_formats": ["mp3", "wav"]},
        ),
        (
            "edge_tts",
            "en-IN-PrabhatNeural",
            "Prabhat — Free English (IN) Neural",
            SupportedLanguage.ENGLISH,
            "Male",
            "Free zero-key Indian-English male neural voice for announcements & evening shows.",
            [DeliveryMode.STANDARD_ANNOUNCEMENT.value, DeliveryMode.RJ_EXPRESSIVE.value],
            {"supports_speed": True, "min_speed": 0.75, "max_speed": 1.4, "supports_pitch": True, "min_pitch": -6.0, "max_pitch": 6.0, "supports_style": False, "supported_formats": ["mp3", "wav"]},
        ),
        (
            "local_studio",
            "ml-studio-preview",
            "Studio Preview — Malayalam (Offline FFmpeg)",
            SupportedLanguage.MALAYALAM,
            "Neutral",
            "Built-in offline preview synthesizer for testing end-to-end audio jobs without external TTS keys.",
            [DeliveryMode.RJ_EXPRESSIVE.value, DeliveryMode.STANDARD_ANNOUNCEMENT.value],
            {"supports_speed": True, "min_speed": 0.8, "max_speed": 1.3, "supports_pitch": False, "supports_style": False, "supported_formats": ["mp3", "wav"]},
        ),
        (
            "local_studio",
            "en-studio-preview",
            "Studio Preview — English (Offline FFmpeg)",
            SupportedLanguage.ENGLISH,
            "Neutral",
            "Built-in offline preview synthesizer for testing end-to-end English audio jobs without external TTS keys.",
            [DeliveryMode.RJ_EXPRESSIVE.value, DeliveryMode.STANDARD_ANNOUNCEMENT.value],
            {"supports_speed": True, "min_speed": 0.8, "max_speed": 1.3, "supports_pitch": False, "supports_style": False, "supported_formats": ["mp3", "wav"]},
        ),
        (
            "local_studio",
            "ta-studio-preview",
            "Studio Preview — Tamil (Offline FFmpeg)",
            SupportedLanguage.TAMIL,
            "Neutral",
            "Built-in offline preview synthesizer for testing end-to-end Tamil audio jobs without external TTS keys.",
            [DeliveryMode.RJ_EXPRESSIVE.value, DeliveryMode.STANDARD_ANNOUNCEMENT.value],
            {"supports_speed": True, "min_speed": 0.8, "max_speed": 1.3, "supports_pitch": False, "supports_style": False, "supported_formats": ["mp3", "wav"]},
        ),
        (
            "sarvam",
            "meera",
            "Meera — Sarvam Malayalam RJ",
            SupportedLanguage.MALAYALAM,
            "Female",
            "Natural Kerala Malayalam & Manglish conversational voice powered by Sarvam Bulbul.",
            [DeliveryMode.RJ_EXPRESSIVE.value, DeliveryMode.STANDARD_ANNOUNCEMENT.value],
            {"supports_speed": True, "min_speed": 0.75, "max_speed": 1.5, "supports_pitch": True, "min_pitch": -0.5, "max_pitch": 0.5, "supports_style": False, "supported_formats": ["mp3", "wav"]},
        ),
        (
            "sarvam",
            "pavithra",
            "Pavithra — Sarvam Tamil RJ",
            SupportedLanguage.TAMIL,
            "Female",
            "Natural Tamil & Tanglish conversational voice powered by Sarvam Bulbul.",
            [DeliveryMode.RJ_EXPRESSIVE.value, DeliveryMode.STANDARD_ANNOUNCEMENT.value],
            {"supports_speed": True, "min_speed": 0.75, "max_speed": 1.5, "supports_pitch": True, "min_pitch": -0.5, "max_pitch": 0.5, "supports_style": False, "supported_formats": ["mp3", "wav"]},
        ),
        (
            "sarvam",
            "arvind",
            "Arvind — Sarvam English (IN)",
            SupportedLanguage.ENGLISH,
            "Male",
            "Clear Indian-English broadcast voice powered by Sarvam Bulbul.",
            [DeliveryMode.RJ_EXPRESSIVE.value, DeliveryMode.STANDARD_ANNOUNCEMENT.value],
            {"supports_speed": True, "min_speed": 0.75, "max_speed": 1.5, "supports_pitch": True, "min_pitch": -0.5, "max_pitch": 0.5, "supports_style": False, "supported_formats": ["mp3", "wav"]},
        ),
        (
            "google_tts",
            "ml-IN-Wavenet-A",
            "Ananya — Google Cloud Malayalam",
            SupportedLanguage.MALAYALAM,
            "Female",
            "Reliable Malayalam pronunciation for announcements and traffic/weather updates.",
            [DeliveryMode.STANDARD_ANNOUNCEMENT.value, DeliveryMode.RJ_EXPRESSIVE.value],
            {"supports_speed": True, "min_speed": 0.7, "max_speed": 1.5, "supports_pitch": True, "min_pitch": -6.0, "max_pitch": 6.0, "supports_style": False, "supported_formats": ["mp3", "wav"]},
        ),
        (
            "google_tts",
            "ta-IN-Wavenet-A",
            "Kavitha — Google Cloud Tamil",
            SupportedLanguage.TAMIL,
            "Female",
            "Reliable Tamil pronunciation for announcements and traffic/weather updates.",
            [DeliveryMode.STANDARD_ANNOUNCEMENT.value, DeliveryMode.RJ_EXPRESSIVE.value],
            {"supports_speed": True, "min_speed": 0.7, "max_speed": 1.5, "supports_pitch": True, "min_pitch": -6.0, "max_pitch": 6.0, "supports_style": False, "supported_formats": ["mp3", "wav"]},
        ),
        (
            "azure_speech",
            "ml-IN-SobhanaNeural",
            "Sobhana — Azure Malayalam Neural",
            SupportedLanguage.MALAYALAM,
            "Female",
            "Expressive Neural Malayalam voice with SSML rate & pitch control.",
            [DeliveryMode.RJ_EXPRESSIVE.value, DeliveryMode.STANDARD_ANNOUNCEMENT.value],
            {"supports_speed": True, "min_speed": 0.75, "max_speed": 1.4, "supports_pitch": True, "min_pitch": -6.0, "max_pitch": 6.0, "supports_style": False, "supported_formats": ["mp3", "wav"]},
        ),
        (
            "azure_speech",
            "ta-IN-PallaviNeural",
            "Pallavi — Azure Tamil Neural",
            SupportedLanguage.TAMIL,
            "Female",
            "Expressive Neural Tamil voice with SSML rate & pitch control.",
            [DeliveryMode.RJ_EXPRESSIVE.value, DeliveryMode.STANDARD_ANNOUNCEMENT.value],
            {"supports_speed": True, "min_speed": 0.75, "max_speed": 1.4, "supports_pitch": True, "min_pitch": -6.0, "max_pitch": 6.0, "supports_style": False, "supported_formats": ["mp3", "wav"]},
        ),
        (
            "elevenlabs",
            "21m00Tcm4TlvDq8ikWAM",
            "Rachel — ElevenLabs Expressive",
            SupportedLanguage.ENGLISH,
            "Female",
            "Expressive conversational English RJ & promo voice.",
            [DeliveryMode.RJ_EXPRESSIVE.value, DeliveryMode.STANDARD_ANNOUNCEMENT.value],
            {"supports_speed": True, "min_speed": 0.75, "max_speed": 1.25, "supports_pitch": False, "supports_style": False, "supported_formats": ["mp3", "wav"]},
        ),
    ]
    for v_prov, v_code, v_name, v_lang, v_gender, v_desc, v_modes, v_caps in voice_presets:
        exists_v = await db.execute(
            select(VoicePreset.id).where(
                VoicePreset.provider_key == v_prov,
                VoicePreset.voice_code == v_code,
            )
        )
        if exists_v.scalar_one_or_none() is None:
            db.add(
                VoicePreset(
                    provider_key=v_prov,
                    voice_code=v_code,
                    display_name=v_name,
                    language=v_lang,
                    gender=v_gender,
                    description=v_desc,
                    delivery_modes=v_modes,
                    capabilities=v_caps,
                )
            )

    # Seed starter Pronunciation Dictionary & Script Templates for demo station
    existing_pron = await db.execute(
        select(PronunciationEntry.id).where(PronunciationEntry.station_id == station.id).limit(1)
    )
    if existing_pron.scalar_one_or_none() is None:
        db.add_all(
            [
                PronunciationEntry(
                    station_id=station.id,
                    source_term="Vyttila",
                    spoken_replacement="വൈറ്റില",
                    language=SupportedLanguage.MALAYALAM,
                    notes="Ensures crisp Malayalam town pronunciation in Manglish scripts.",
                    created_by_id=admin.id,
                ),
                PronunciationEntry(
                    station_id=station.id,
                    source_term="Edappally",
                    spoken_replacement="ഇടപ്പള്ളി",
                    language=SupportedLanguage.MALAYALAM,
                    notes="Phonetic Malayalam rendering for Kochi traffic updates.",
                    created_by_id=admin.id,
                ),
            ]
        )

    existing_tpl = await db.execute(
        select(ScriptTemplate.id).where(ScriptTemplate.station_id == station.id).limit(1)
    )
    if existing_tpl.scalar_one_or_none() is None:
        db.add_all(
            [
                ScriptTemplate(
                    station_id=station.id,
                    name="Malayalam Morning Traffic Link",
                    language=SupportedLanguage.MALAYALAM,
                    content_type=ScriptContentType.TRAFFIC_WEATHER,
                    default_duration_seconds=25,
                    topic_hint="Morning traffic & weather alert",
                    template_text=(
                        "നമസ്കാരം കൊച്ചി! നിങ്ങൾ കേൾക്കുന്നത് 98.3 FM. "
                        "ഇന്നത്തെ രാവിലെ ട്രാഫിക് അപ്ഡേറ്റിലേക്ക് സ്വാഗതം — [സ്ഥലം] ഭാഗത്ത് ചെറിയ തിരക്കുണ്ട്. "
                        "യാത്രക്കാർ സുരക്ഷിതമായി ഡ്രൈവ് ചെയ്യുക!"
                    ),
                    created_by_id=admin.id,
                ),
                ScriptTemplate(
                    station_id=station.id,
                    name="English Weekend Event Promo",
                    language=SupportedLanguage.ENGLISH,
                    content_type=ScriptContentType.PROMO_AD,
                    default_duration_seconds=25,
                    topic_hint="Weekend music & community event",
                    template_text=(
                        "Hey Kochi, make your weekend unforgettable! Catch [Event Name] happening this [Day & Time] at [Venue]. "
                        "Keep it locked to Kochi FM 98.3 for exclusive updates and pass giveaways!"
                    ),
                    created_by_id=admin.id,
                ),
            ]
        )

    await db.commit()
