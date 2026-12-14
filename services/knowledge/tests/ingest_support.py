from collections.abc import Callable
from pathlib import Path

import httpx

from knowledge.settings import Settings

FIXTURES = Path(__file__).parent / "fixtures"
SITE = "https://help.example.com"


def article_url(article_id: str, slug: str = "an-article") -> str:
    return f"{SITE}/support/solutions/articles/{article_id}-{slug}"


def fixture(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def article_html(title: str, body: str) -> str:
    return (
        '<html><body><img class="main-banner" src="/banner.png">'
        f'<article id="article-body"><h1 class="post-title">{title}</h1>'
        f'<p class="the-article-link"><a href="{SITE}/x">{SITE}/x</a></p>{body}</article>'
        "</body></html>"
    )


def urlset(*entries: tuple[str, str | None]) -> str:
    items = "".join(
        f"<url><loc>{loc}</loc>{f'<lastmod>{mod}</lastmod>' if mod else ''}</url>"
        for loc, mod in entries
    )
    return f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{items}</urlset>'


def ingest_settings(tmp_path: Path, **overrides: object) -> Settings:
    values: dict[str, object] = {
        "sitemap_url": f"{SITE}/support/sitemap.xml",
        "ingest_db_path": tmp_path / "ingest.sqlite",
        "crawl_delay_seconds": 0.0,
        "crawl_backoff_base_seconds": 1.0,
        "crawl_concurrency": 1,
        **overrides,
    }
    return Settings(**values)  # type: ignore[arg-type]


Handler = Callable[[httpx.Request], httpx.Response]


class RecordingSleep:
    def __init__(self) -> None:
        self.delays: list[float] = []

    async def __call__(self, seconds: float) -> None:
        self.delays.append(seconds)
