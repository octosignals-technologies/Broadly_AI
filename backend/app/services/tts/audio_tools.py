import asyncio
import json
import tempfile
from pathlib import Path


async def probe_audio_duration(file_path: Path) -> float:
    """Inspect real audio duration in seconds using ffprobe."""
    proc = await asyncio.create_subprocess_exec(
        "ffprobe",
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        str(file_path),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    stdout, _ = await proc.communicate()
    if proc.returncode != 0 or not stdout:
        return 0.0
    try:
        info = json.loads(stdout.decode("utf-8"))
        return round(float(info.get("format", {}).get("duration", 0.0)), 2)
    except (ValueError, TypeError, json.JSONDecodeError):
        return 0.0


async def transcode_audio_bytes(raw_bytes: bytes, source_ext: str, target_format: str) -> bytes:
    """Convert audio bytes (e.g. WAV -> MP3) cleanly using ffmpeg."""
    src_ext = source_ext.lstrip(".").lower()
    dst_ext = target_format.lstrip(".").lower()
    if src_ext == dst_ext:
        return raw_bytes

    with tempfile.TemporaryDirectory() as tmpdir:
        src_path = Path(tmpdir) / f"input.{src_ext}"
        dst_path = Path(tmpdir) / f"output.{dst_ext}"
        src_path.write_bytes(raw_bytes)

        codec_args = ["-codec:a", "libmp3lame", "-qscale:a", "2"] if dst_ext == "mp3" else ["-ar", "44100", "-ac", "1"]
        proc = await asyncio.create_subprocess_exec(
            "ffmpeg",
            "-y",
            "-i",
            str(src_path),
            *codec_args,
            str(dst_path),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        _, stderr = await proc.communicate()
        if proc.returncode != 0 or not dst_path.is_file():
            raise RuntimeError(f"Audio transcode failed: {stderr.decode('utf-8', errors='ignore')[:300]}")
        return dst_path.read_bytes()


async def synthesize_studio_fallback_audio(duration_seconds: int, target_format: str = "mp3") -> bytes:
    """Generate a valid playable studio tone preview via ffmpeg when running in offline local mode."""
    clamped = max(2, min(30, int(duration_seconds or 4)))
    dst_ext = "wav" if target_format.lower() == "wav" else "mp3"

    with tempfile.TemporaryDirectory() as tmpdir:
        dst_path = Path(tmpdir) / f"studio_preview.{dst_ext}"
        # Warm 440Hz/554Hz soft broadcast chime fading cleanly
        filter_expr = f"sine=frequency=440:duration={clamped},volume=0.12,afade=t=in:st=0:d=0.15,afade=t=out:st={max(0.5, clamped - 0.4)}:d=0.35"
        codec_args = ["-codec:a", "libmp3lame", "-b:a", "128k"] if dst_ext == "mp3" else ["-ar", "44100", "-ac", "1"]
        proc = await asyncio.create_subprocess_exec(
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            filter_expr,
            *codec_args,
            str(dst_path),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        _, stderr = await proc.communicate()
        if proc.returncode != 0 or not dst_path.is_file():
            raise RuntimeError(f"Local FFmpeg audio synthesis failed: {stderr.decode('utf-8', errors='ignore')[:300]}")
        return dst_path.read_bytes()


async def postprocess_broadcast_audio(
    raw_bytes: bytes,
    file_format: str,
    *,
    loudness_normalize: bool = True,
    fade_ms: int = 150,
    delivery_mode: str = "rj_expressive",
) -> tuple[bytes, float]:
    """
    Apply broadcast-grade style EQ, loudness normalization, and smooth fades via FFmpeg,
    then return (processed_bytes, duration_seconds).
    """
    ext = "wav" if file_format.lower() == "wav" else "mp3"
    with tempfile.TemporaryDirectory() as tmpdir:
        src_path = Path(tmpdir) / f"raw.{ext}"
        dst_path = Path(tmpdir) / f"polished.{ext}"
        src_path.write_bytes(raw_bytes)

        duration = await probe_audio_duration(src_path)
        if not loudness_normalize and fade_ms <= 0:
            return raw_bytes, duration

        filters: list[str] = []
        if loudness_normalize:
            if delivery_mode == "rj_expressive":
                filters.extend(
                    [
                        "equalizer=f=220:t=q:w=1.2:g=1.5",
                        "equalizer=f=3200:t=q:w=1.4:g=2.0",
                        "acompressor=threshold=-18dB:ratio=2.2:attack=10:release=120",
                        "loudnorm=I=-15.5:TP=-1.5:LRA=9",
                    ]
                )
            else:
                filters.extend(
                    [
                        "highpass=f=85",
                        "loudnorm=I=-16.5:TP=-1.5:LRA=11",
                    ]
                )
        if fade_ms > 0 and duration > 0.5:
            fade_sec = min(1.0, fade_ms / 1000.0)
            fade_out_start = max(0.05, round(duration - fade_sec, 3))
            filters.append(f"afade=t=in:st=0:d={fade_sec}")
            filters.append(f"afade=t=out:st={fade_out_start}:d={fade_sec}")

        if not filters:
            return raw_bytes, duration

        codec_args = ["-codec:a", "libmp3lame", "-b:a", "192k"] if ext == "mp3" else ["-ar", "44100", "-ac", "1"]
        proc = await asyncio.create_subprocess_exec(
            "ffmpeg",
            "-y",
            "-i",
            str(src_path),
            "-af",
            ",".join(filters),
            *codec_args,
            str(dst_path),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        await proc.communicate()
        if proc.returncode != 0 or not dst_path.is_file():
            # Keep raw output intact if filtergraph fails on an unusually short clip
            return raw_bytes, duration

        final_duration = await probe_audio_duration(dst_path) or duration
        return dst_path.read_bytes(), final_duration
