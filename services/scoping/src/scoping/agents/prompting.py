import json
import re

TAG_BREAKOUT = re.compile(r"</?\s*(transcript|data|answer)\b[^>]*>", re.IGNORECASE)


def tagged(tag: str, content: str) -> str:
    """Wrap untrusted text so it cannot close its own tags."""
    return f"<{tag}>\n{TAG_BREAKOUT.sub('', content)}\n</{tag}>"


def tagged_json(value: object) -> str:
    return tagged("data", json.dumps(value, ensure_ascii=False))
