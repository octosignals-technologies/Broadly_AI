from pathlib import Path

import pytest

from app.core.security import hash_password, hash_session_token, verify_password
from app.core.storage import LocalDiskStorage


def test_password_hashing_roundtrip() -> None:
    hashed = hash_password("BroadlyTest!2026")
    assert hashed != "BroadlyTest!2026"
    assert verify_password("BroadlyTest!2026", hashed)
    assert not verify_password("wrong-password", hashed)


def test_session_token_hashing_is_deterministic() -> None:
    token = "sample-opaque-session-token"
    digest = hash_session_token(token)
    assert len(digest) == 64
    assert digest != token
    assert digest == hash_session_token(token)


def test_local_storage_blocks_path_traversal(tmp_path: Path) -> None:
    storage = LocalDiskStorage(str(tmp_path))
    saved_key = storage.save_bytes("stations/demo/audio/test.mp3", b"audio-bytes")
    assert storage.exists(saved_key)
    assert storage.read_bytes(saved_key) == b"audio-bytes"

    with pytest.raises(ValueError):
        storage.resolve_path("../../etc/passwd")
