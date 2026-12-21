from pathlib import Path
from typing import Protocol
from uuid import UUID


class StorageService(Protocol):
    """Storage abstraction so local disk can later be swapped for S3-compatible storage."""

    def save_bytes(self, relative_path: str, data: bytes) -> str: ...
    def read_bytes(self, relative_path: str) -> bytes: ...
    def resolve_path(self, relative_path: str) -> Path: ...
    def exists(self, relative_path: str) -> bool: ...
    def delete(self, relative_path: str) -> None: ...


class LocalDiskStorage:
    """Stores station-scoped audio and uploaded documents on a mounted Docker volume."""

    def __init__(self, root_dir: str) -> None:
        self.root = Path(root_dir).resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def resolve_path(self, relative_path: str) -> Path:
        """Resolve a relative storage key safely within the media root."""
        cleaned = relative_path.lstrip("/\\")
        target = (self.root / cleaned).resolve()
        if not target.is_relative_to(self.root):
            raise ValueError("Invalid storage path outside media root")
        return target

    def save_bytes(self, relative_path: str, data: bytes) -> str:
        target = self.resolve_path(relative_path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        return relative_path

    def read_bytes(self, relative_path: str) -> bytes:
        target = self.resolve_path(relative_path)
        return target.read_bytes()

    def exists(self, relative_path: str) -> bool:
        return self.resolve_path(relative_path).is_file()

    def delete(self, relative_path: str) -> None:
        target = self.resolve_path(relative_path)
        if target.is_file():
            target.unlink()

    @staticmethod
    def station_audio_key(station_id: UUID, asset_id: UUID, ext: str = "mp3") -> str:
        """Build a tenant-scoped relative path for generated audio assets."""
        clean_ext = ext.lstrip(".").lower() or "mp3"
        return f"stations/{station_id}/audio/{asset_id}.{clean_ext}"
