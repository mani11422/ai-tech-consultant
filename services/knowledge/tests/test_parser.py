import pytest

from knowledge.errors import ArticleParseError
from knowledge.ingest.parser import ParsedArticle, parse_article
from tests.ingest_support import article_html, fixture

STEPS_URL = (
    "https://support.brilliantdirectories.com/support/solutions/articles/"
    "12000078614-how-to-add-members-manually-via-the-admin"
)
PLAIN_URL = "https://support.brilliantdirectories.com/support/solutions/articles/5000558357"


@pytest.fixture(scope="module")
def steps_article() -> ParsedArticle:
    return parse_article(fixture("article_steps_table_images.html"), STEPS_URL, "12000078614", 200)


def test_title_and_self_link_are_taken_out_of_the_body(steps_article: ParsedArticle) -> None:
    assert steps_article.title == "How To Add Members Manually Via The Admin"
    assert "Link:" not in steps_article.body_md
    assert not steps_article.body_md.startswith("#")


def test_headings_and_numbered_steps_are_preserved(steps_article: ParsedArticle) -> None:
    body = steps_article.body_md
    assert "## Step 1 — Access the Add New Member Form" in body
    assert "### Required Fields" in body
    assert "1. Navigate to **My Members » Search Members** in the admin dashboard." in body
    assert '2. Click the **"Add New Member"** button' in body


def test_tables_become_markdown_tables(steps_article: ParsedArticle) -> None:
    body = steps_article.body_md
    assert "| # | Field | Notes |\n| --- | --- | --- |" in body
    assert "| 3 | **Email Address** | Also serves as the member's login username." in body


def test_links_are_absolute(steps_article: ParsedArticle) -> None:
    assert (
        "[Quick Edit Module reference]"
        "(https://support.brilliantdirectories.com/support/solutions/articles/12000046940)"
    ) in steps_article.body_md


def test_only_article_images_are_kept_with_their_context(steps_article: ParsedArticle) -> None:
    images = steps_article.images
    assert len(images) == 7
    assert all(i.url.startswith("https://s3.amazonaws.com/cdn.freshdesk.com/") for i in images)
    assert "banner" not in steps_article.body_md.lower()

    first = images[0]
    assert first.position == 0
    assert first.heading == "Step 1 — Access the Add New Member Form"
    assert first.text_before.endswith("The Add New Member form will open.")
    assert first.text_after.startswith("Step 2 — Complete the Add New Member Form")
    assert f"![]({first.url})" in steps_article.body_md


def test_image_context_is_bounded_and_cut_on_word_boundaries() -> None:
    html = article_html(
        "T",
        '<p>alpha beta gamma delta</p><p><img src="/a.png" alt="Screen"></p>'
        "<p>epsilon zeta eta theta</p>",
    )

    image = parse_article(html, PLAIN_URL, "1", context_chars=13).images[0]

    assert image.text_before == "gamma delta"
    assert image.text_after == "epsilon zeta"
    assert image.alt == "Screen"
    assert image.url == "https://support.brilliantdirectories.com/a.png"


def test_emphasis_around_an_image_is_dropped() -> None:
    html = article_html("T", '<p><strong><img src="/a.png"></strong> and <b>bold</b></p>')

    body = parse_article(html, PLAIN_URL, "1", 200).body_md

    assert body == "![](https://support.brilliantdirectories.com/a.png) and **bold**"


def test_plain_article_has_paragraphs_and_no_images() -> None:
    article = parse_article(fixture("article_plain.html"), PLAIN_URL, "5000558357", 200)

    assert article.title == "Can I Send A Mass Email Campaign Using Brilliant Directories?"
    assert article.images == ()
    paragraphs = article.body_md.split("\n\n")
    assert len(paragraphs) == 4
    assert paragraphs[0].startswith("The built-in email system is designed for emailing")


def test_same_content_gives_the_same_hash() -> None:
    html = fixture("article_plain.html")
    first = parse_article(html, PLAIN_URL, "5000558357", 200)
    second = parse_article(html.replace("Footer text", "New footer"), PLAIN_URL, "5000558357", 200)
    assert first.content_hash == second.content_hash


def test_page_without_an_article_is_rejected() -> None:
    with pytest.raises(ArticleParseError, match="no article body"):
        parse_article("<html><body><p>Not found</p></body></html>", PLAIN_URL, "1", 200)
