"""Text adapters used by the workbench. They never select a fallback route."""
from typing import Protocol


class TextBackend(Protocol):
    def resolve(self) -> dict: ...
    def complete(self, route: dict, prompt: str, *, timeout: float) -> str: ...
