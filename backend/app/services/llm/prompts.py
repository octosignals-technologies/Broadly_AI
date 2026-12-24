from app.services.llm.base import ScriptGenerationInput, ScriptTransformInput


def _language_label(lang: str) -> str:
    if lang == "ml":
        return "Malayalam (മലയാളം)"
    if lang == "ta":
        return "Tamil (தமிழ்)"
    return "English"


def build_generation_prompts(req: ScriptGenerationInput) -> tuple[str, str]:
    """Construct system and user prompts tailored for Malayalam/Tamil/English radio broadcasting."""
    if req.language == "ml":
        lang_guidance = (
            "Write in natural, conversational Kerala FM radio Malayalam (colloquial spoken style, not stiff newspaper prose). "
            "Keep brand names, English loanwords, or Manglish phrases natural where appropriate for an RJ."
        )
    elif req.language == "ta":
        lang_guidance = (
            "Write in natural, conversational Tamil FM radio style (warm spoken Chennai/Tamil Nadu RJ flow, not stiff formal prose). "
            "Keep brand names, English loanwords, or Tanglish phrases natural where appropriate for an RJ."
        )
    else:
        lang_guidance = "Write in crisp, natural Indian FM radio English suitable for on-air spoken delivery."

    system_prompt = (
        "You are an experienced radio scriptwriter assisting an RJ at a radio station. "
        f"{lang_guidance} "
        "CRITICAL SAFEGUARDS: "
        "1. Do NOT invent current news facts, statistics, traffic incidents, or emergency details not provided in the reference material. "
        "2. Preserve all user-specified brand names, names, and exact phrases verbatim. "
        "3. Return ONLY valid JSON matching: {\"drafts\": [\"<script 1>\", ...]} with no markdown fences."
    )

    is_continuous = req.generation_mode == "continuous" and req.variations > 1
    count_label = (
        f"Number of Sequential Continuation Parts to Return: {req.variations}"
        if is_continuous
        else f"Number of Distinct Variations to Return: {req.variations}"
    )

    parts = [
        f"Station: {req.station_name}",
        f"Program/Show: {req.program_name or 'General Broadcast'}",
        f"Language: {_language_label(req.language)}",
        f"Content Type: {req.content_type}",
        f"Topic: {req.topic}",
        f"Target On-Air Duration (per part): ~{req.target_duration_seconds} seconds",
        f"Presentation Tone/Style: {req.tone}",
        count_label,
    ]
    if is_continuous:
        parts.append(
            f"CONTINUOUS SERIES STRUCTURE ({req.variations} linked radio segments):\n"
            f"- Output exactly {req.variations} sequential parts (Part 1 through Part {req.variations}) in chronological order, each meant to become its own audio clip.\n"
            "- Part 1: Open the topic/show warmly and end with a natural forward bridge/tease leading into Part 2 (do NOT wrap up the whole topic).\n"
            "- Middle parts (if any): Pick up smoothly right where the previous part paused without repeating the initial greeting, develop the next points, and bridge into the next part.\n"
            f"- Part {req.variations}: Continue naturally from Part {req.variations - 1} and deliver a cohesive final wrap-up."
        )
    if req.audience:
        parts.append(f"Target Audience: {req.audience}")
    if req.key_points:
        parts.append(f"Must-Include Key Points:\n{req.key_points}")
    if req.preserve_phrases:
        parts.append(f"Words/Brands/Phrases to Preserve Exactly:\n{req.preserve_phrases}")
    if req.reference_material:
        parts.append(f"Verified Reference Material (rely only on this for facts):\n{req.reference_material}")

    return system_prompt, "\n\n".join(parts)


def build_transform_prompts(req: ScriptTransformInput) -> tuple[str, str]:
    """Construct prompts for rewriting, shortening, expanding, or translating scripts."""
    target_lang = req.target_language or req.language
    action_map = {
        "rewrite": "Rewrite this radio script for smoother on-air flow while preserving its core message and facts.",
        "conversational": "Make this script warmer, more conversational, and natural for an RJ speaking directly to listeners.",
        "simplify": "Simplify the wording and sentence structure so it is effortless to read aloud on air.",
        "shorten": f"Tighten and shorten this script{f' to fit ~{req.target_duration_seconds} seconds' if req.target_duration_seconds else ''} without losing key facts.",
        "expand": f"Expand this script naturally with engaging RJ transitions{f' to fit ~{req.target_duration_seconds} seconds' if req.target_duration_seconds else ''} without inventing factual claims.",
        "translate": f"Adapt and translate this radio script naturally into {_language_label(target_lang)} for spoken radio delivery.",
        "alt_openings_closings": "Provide 3 alternative radio openings and 3 alternative closings tailored to this script.",
    }

    instruction = action_map.get(req.action, action_map["rewrite"])
    system_prompt = (
        "You are an expert multilingual (Malayalam, Tamil, and English) radio script editor. "
        "Do not invent unverified facts or alter names/brands. "
        "Return ONLY valid JSON: {\"drafts\": [\"<transformed text>\"]} with no markdown fences."
    )

    user_prompt = (
        f"Station: {req.station_name}\n"
        f"Source Language: {_language_label(req.language)}\n"
        f"Target Language: {_language_label(target_lang)}\n"
        f"Task: {instruction}\n"
    )
    if req.instructions:
        user_prompt += f"Additional RJ Instructions: {req.instructions}\n"
    user_prompt += f"\nOriginal Script:\n{req.source_text}"
    return system_prompt, user_prompt
