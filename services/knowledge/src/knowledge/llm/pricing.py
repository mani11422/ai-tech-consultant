import json
from dataclasses import dataclass
from pathlib import Path

from knowledge.errors import UnpricedModel

PER_MILLION = 1_000_000


@dataclass(frozen=True)
class Usage:
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0
    cache_write_tokens: int = 0


@dataclass(frozen=True)
class ModelPrice:
    input: float
    output: float
    cache_read: float
    cache_write: float


class Pricing:
    def __init__(self, prices: dict[str, ModelPrice]) -> None:
        self._prices = prices

    @classmethod
    def load(cls, path: Path) -> "Pricing":
        raw = json.loads(path.read_text(encoding="utf-8"))
        prices = {
            model: ModelPrice(**entry)
            for model, entry in raw["models"].items()
            if all(value is not None for value in entry.values())
        }
        return cls(prices)

    def cost_usd(self, model: str, usage: Usage) -> float:
        price = self._prices.get(model)
        # An unpriced model would make the spend cap meaningless, so refuse instead of counting $0.
        if price is None:
            raise UnpricedModel(f"no complete price for {model} in config/pricing.json")
        return (
            usage.input_tokens * price.input
            + usage.output_tokens * price.output
            + usage.cache_read_tokens * price.cache_read
            + usage.cache_write_tokens * price.cache_write
        ) / PER_MILLION
