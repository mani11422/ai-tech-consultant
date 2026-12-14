from knowledge.ingest.robots import RobotsPolicy

UA = "ai-tech-consultant-ingest/0.1 (internal)"
SITE_ROBOTS = """
User-agent: *
Disallow: /support/search
Disallow: /support/tickets/
Allow: /helpdesk/attachments
Disallow: /helpdesk/
Disallow: /*/hit$
Sitemap: https://support.example.com/support/sitemap.xml
"""


def test_site_rules_allow_articles_and_block_private_areas() -> None:
    policy = RobotsPolicy.parse(SITE_ROBOTS, UA)
    base = "https://support.example.com"

    assert policy.allows(f"{base}/support/solutions/articles/1-how-to")
    assert policy.allows(f"{base}/helpdesk/attachments/123")
    assert not policy.allows(f"{base}/helpdesk/tickets/9")
    assert not policy.allows(f"{base}/support/search?term=x")
    assert not policy.allows(f"{base}/support/solutions/articles/1/hit")
    assert policy.allows(f"{base}/support/solutions/articles/1/hits")


def test_specific_group_overrides_wildcard_group() -> None:
    text = "User-agent: *\nDisallow: /\n\nUser-agent: ai-tech-consultant-ingest\nAllow: /\n"
    assert RobotsPolicy.parse(text, UA).allows("https://x.example/anything")


def test_crawl_delay_is_read() -> None:
    policy = RobotsPolicy.parse("User-agent: *\nCrawl-delay: 5\n", UA)
    assert policy.crawl_delay_seconds == 5.0
