from dataclasses import dataclass
from pathlib import Path

from knowledge.errors import PromptNotFound


@dataclass(frozen=True)
class Prompt:
    name: str
    version: int
    text: str

    @property
    def ref(self) -> str:
        return f"{self.name}.v{self.version}"


def load_prompt(prompts_dir: Path, name: str, version: int) -> Prompt:
    path = prompts_dir / f"{name}.v{version}.md"
    if not path.is_file():
        raise PromptNotFound(f"prompt {name}.v{version} not found in {prompts_dir}")
    return Prompt(name=name, version=version, text=path.read_text(encoding="utf-8").strip())
