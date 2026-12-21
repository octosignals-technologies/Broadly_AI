from app.core.crypto import decrypt_secret, encrypt_secret, mask_secret


def test_secret_encryption_roundtrip_and_masking() -> None:
    secret = "AIzaSyDemoSecretKey123456"
    encrypted = encrypt_secret(secret)
    assert encrypted != secret
    assert decrypt_secret(encrypted) == secret
    assert decrypt_secret("not-valid-fernet-token") == ""
    assert mask_secret(secret) == "AIz••••3456"
    assert mask_secret("short") == "••••"
    assert mask_secret("") is None
