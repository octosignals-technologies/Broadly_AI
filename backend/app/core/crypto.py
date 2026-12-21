import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import get_settings


def _get_fernet() -> Fernet:
    """Derive a stable Fernet key from server SECRET_KEY."""
    secret = get_settings().SECRET_KEY.encode("utf-8")
    digest = hashlib.sha256(secret).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_secret(plain: str) -> str:
    """Encrypt an API key before storing it in PostgreSQL."""
    return _get_fernet().encrypt(plain.encode("utf-8")).decode("utf-8")


def decrypt_secret(ciphertext: str | None) -> str:
    """Decrypt a stored API key on the server only."""
    if not ciphertext:
        return ""
    try:
        return _get_fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except InvalidToken:
        return ""


def mask_secret(plain: str) -> str | None:
    """Return a safe masked preview (never expose full provider keys to clients)."""
    cleaned = plain.strip()
    if not cleaned:
        return None
    if len(cleaned) <= 6:
        return "••••"
    return f"{cleaned[:3]}••••{cleaned[-4:]}"
