#!/usr/bin/env python3
"""Cross-post VibeSys posts from the SyFI Lab blog into this site.

    python3 tools/build_blog.py --fetch   # pull sources + images from uw-syfi/uw-syfi.github.io, then build
    python3 tools/build_blog.py           # rebuild from blog/_src/ only

Sources are kept in blog/_src/<slug>.md, images in blog/<slug>/img/. Each page gets a
rel=canonical link to the original post. Hill-climbing figures listed in CHARTS are
replaced by the animated charts in assets/charts.js (the PNG stays as a fallback).
Needs Python 3.9+ and Node (the Markdown is converted with `npx marked`).
To add a post, append its slug to POSTS and run with --fetch.
"""
import html
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "blog" / "_src"
RAW = "https://raw.githubusercontent.com/uw-syfi/uw-syfi.github.io/HEAD"
ORIGIN = "https://syfi.cs.washington.edu"
MARKED = ["npx", "--yes", "marked@12.0.2", "--gfm"]

# Newest first.
POSTS = [
    "2026-11-30-megakernels",
    "2026-11-04-vibesys-trainium",
    "2026-10-08-qwen35-mi300a",
    "2026-05-12-introducing-vibeserve",
]
# Figure filename -> chart id in assets/trajectories.js
CHARTS = {
    "trajectory.png": "mi300a",
    "qwen27b-trajectory.png": "trn2-27b",
    "flashnext-trajectory.png": "trn2-flashnext",
}
# Conceptual figure filename -> (figure id in assets/figures.js, system name shown in it)
FIGS = {
    "idea.png": ("idea", "VibeServe"),
    "architecture.png": ("architecture", "VibeServe"),
    "loop.png": ("loop", "VibeSys"),
}
# Static previews of the original figures.
COVERS = {
    "2026-11-30-megakernels": "results",
    "2026-11-04-vibesys-trainium": "trn2-27b",
    "2026-10-08-qwen35-mi300a": "mi300a",
    "2026-05-12-introducing-vibeserve": "idea",
}
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()


def fetch(url):
    with urllib.request.urlopen(url, timeout=60) as r:
        return r.read()


def fetch_post(slug):
    md = fetch(f"{RAW}/_posts/{slug}.md").decode("utf-8")
    SRC.mkdir(parents=True, exist_ok=True)
    (SRC / f"{slug}.md").write_text(md, encoding="utf-8")
    for path in sorted(set(re.findall(rf"/assets/img/blog/{re.escape(slug)}/[^\s)\"']+", md))):
        dest = ROOT / "blog" / slug / "img" / path.split(f"/blog/{slug}/", 1)[1]
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(fetch(RAW + path))
        print("  ", dest.relative_to(ROOT))
    # Per-post scripts and styles (e.g. interactive figures) go to blog/<slug>/js/ and css/.
    for kind, path in sorted(set(re.findall(rf"/assets/(css|js)/blog/{re.escape(slug)}/([^\s)\"']+)", md))):
        # Our timeline renderer and stylesheet use the local theme and controls.
        if slug == "2026-11-30-megakernels" and path in {"figures.js", "figures.css"}:
            continue
        dest = ROOT / "blog" / slug / kind / path
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(fetch(f"{RAW}/assets/{kind}/blog/{slug}/{path}"))
        print("  ", dest.relative_to(ROOT))


def parse(slug):
    text = (SRC / f"{slug}.md").read_text(encoding="utf-8")
    m = re.match(r"^---\n(.*?)\n---\n", text, re.S)
    meta = {}
    for line in m.group(1).splitlines():
        k, _, v = line.partition(":")
        v = v.strip()
        if v.startswith("[") and v.endswith("]"):
            v = [t.strip() for t in v[1:-1].split(",") if t.strip()]
        elif len(v) >= 2 and v[0] == v[-1] == '"':
            v = v[1:-1]
        meta[k.strip()] = v
    return meta, text[m.end():]


def slugify(s):
    s = re.sub(r"<[^>]+>", "", html.unescape(s)).lower()
    s = re.sub(r"[^a-z0-9\s-]", "", s)
    return re.sub(r"[\s-]+", "-", s).strip("-")


def to_html(slug, body):
    def chart(m):
        alt, src = m.group(1), m.group(2)
        name = src.rsplit("/", 1)[-1]
        if slug == "2026-11-30-megakernels" and name in {"results.png", "trajectories.png", "failures.png", "murmur.png"}:
            return f'<div class="mk-chart" data-figure="{Path(name).stem}"><img src="{src}" alt="{html.escape(alt)}"></div>'
        if name in CHARTS:
            return f'<div class="hc" data-chart="{CHARTS[name]}"><img src="{src}" alt="{html.escape(alt)}"></div>'
        if name in FIGS:
            fig, label = FIGS[name]
            return f'<div class="cfig" data-fig="{fig}" data-name="{label}"><img src="{src}" alt="{html.escape(alt)}"></div>'
        return m.group(0)

    body = re.sub(r"^!\[([^\]]*)\]\(([^)]+)\)[ \t]*$", chart, body, flags=re.M)
    body = body.replace(f"/assets/img/blog/{slug}/", "img/")
    body = body.replace(f"/assets/css/blog/{slug}/", "css/").replace(f"/assets/js/blog/{slug}/", "js/")
    out = subprocess.run(MARKED, input=body, capture_output=True, text=True, check=True).stdout
    # Figure captions are written as ***Figure N.** text*
    out = re.sub(r"<p><em><strong>(Figure \d+\.)", r'<p class="caption"><em><strong>\1', out)
    out = re.sub(r"(<p><img[^>]*>)\s*<em><strong>(Figure \d+\.)", r'\1</p>\n<p class="caption"><em><strong>\2', out)
    out = re.sub(r'<figcaption style="[^"]*">', "<figcaption>", out)
    # Heading anchors
    seen = set()

    def anchor(m):
        level, inner = m.group(1), m.group(2)
        hid = slugify(inner) or "section"
        while hid in seen:
            hid += "-"
        seen.add(hid)
        return f'<h{level} id="{hid}">{inner}</h{level}>'

    out = re.sub(r"<h([234])>(.*?)</h\1>", anchor, out)
    # Links to other cross-posted posts stay on this site.
    for other in POSTS:
        out = re.sub(rf'href="(?:{re.escape(ORIGIN)})?/blog/{re.escape(other)}/?(#[^"]*)?"', rf'href="/blog/{other}/\1"', out)
    # Remaining root-relative links point at the SyFI site.
    out = re.sub(r'(href|src)="/(?!/|blog/(?:' + "|".join(map(re.escape, POSTS)) + r')/)', rf'\1="{ORIGIN}/', out)
    # Wide tables scroll inside their own box.
    out = out.replace("<table>", '<div class="table-wrap"><table>').replace("</table>", "</table></div>")
    return out


def nice_date(d):
    y, mo, da = d.split("-")
    return f"{MONTHS[int(mo) - 1]} {int(da)}, {y}"


NAV = """<header class="nav">
  <div class="wrap">
    <a class="brand" href="/" aria-label="VibeSys home"><span class="signature">V<span class="letter-i">i</span>beSys</span></a>
    <button class="menu" type="button" aria-controls="sections" aria-expanded="false">Menu</button>
    <nav class="nav-links" id="sections" aria-label="Main">
      <a href="/">Home</a>
      <a href="/use-cases/" aria-current="{uc_current}">Use cases</a>
      <a href="/blog/" aria-current="{blog_current}">Blog</a>
      <a href="https://docs.vibing.systems/">Docs ↗</a>
    </nav>
    <a class="nav-gh" aria-label="VibeSys on GitHub" href="https://github.com/uw-syfi/vibesys">
      <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>
      GitHub ↗
    </a>
    <label class="appearance" title="Color scheme">
      <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M10 2.5a7.5 7.5 0 0 1 0 15Z" fill="currentColor"/></svg>
      <select id="appearance" aria-label="Color scheme"><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select>
    </label>
  </div>
</header>"""

def nav(current):
    """Site header with aria-current set on the 'blog' or 'use-cases' link."""
    return NAV.replace("{blog_current}", "page" if current == "blog" else "false").replace(
        "{uc_current}", "page" if current == "use-cases" else "false"
    )


FOOT = """<footer>
  <div class="wrap">
    <span>VibeSys · SyFI Lab, University of Washington</span>
    <nav aria-label="Footer">
      <a href="https://github.com/uw-syfi/vibesys">GitHub</a>
      <a href="/use-cases/">Use cases</a>
      <a href="https://docs.vibing.systems/">Docs</a>
      <a href="https://arxiv.org/abs/2605.06068">Paper</a>
      <a href="https://syfi.cs.washington.edu/blog/">SyFI Lab blog</a>
    </nav>
  </div>
</footer>"""

HEAD = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{title}</title>
  <meta name="description" content="{desc}">
  {extra}
  <link rel="icon" href="/assets/img/vibesys.svg">
  <script src="/assets/appearance.js"></script>
  <link rel="preload" href="/assets/fonts/inter-tight.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/assets/style.css">
  <link rel="stylesheet" href="/assets/site.css">
  <script src="/assets/navigation.js" defer></script>
  <link rel="stylesheet" href="/assets/covers.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
"""


def page_post(slug, meta, content):
    title = meta["title"]
    original = f"{ORIGIN}/blog/{slug}/"
    esc = html.escape
    extra = (
        f'<link rel="canonical" href="{original}">\n'
        f'  <meta property="og:title" content="{esc(title)}">\n'
        f'  <meta property="og:description" content="{esc(meta.get("excerpt", ""))}">\n'
        f'  <meta property="og:type" content="article">'
    )
    tags = "".join(f'<span class="tag">{esc(t)}</span>' for t in meta.get("tags", []))
    charts = '<script src="/assets/trajectories.js" defer></script>\n<script src="/assets/charts.js" defer></script>\n' if 'class="hc"' in content else ""
    if 'class="mk-chart"' in content:
        content = content.replace("Each red arrow and number", "Each label above a pair of bars")
        charts += '<script src="/assets/covers.js" defer></script>\n'
    if 'class="cfig"' in content:
        charts += '<script src="/assets/figures.js" defer></script>\n'
    return (
        HEAD.format(title=esc(f"{title} · VibeSys"), desc=esc(meta.get("excerpt", "")), extra=extra)
        + nav("blog")
        + f"""
<main id="main" class="post-page">
  <article class="wrap post-wrap">
    <header class="post-head">
      <a class="back" href="/blog/">← All posts</a>
      <div class="post-tags">{tags}</div>
      <h1>{esc(title)}</h1>
      <p class="post-byline"><time datetime="{meta['date']}">{nice_date(meta['date'])}</time> · {esc(meta.get('author', ''))}</p>
      <p class="crosspost">Cross-posted from the <a href="{original}">SyFI Lab blog</a>. Charts on this page are interactive: hover to scrub, or press Replay.</p>
    </header>
    <div class="prose">
{content}
    </div>
    <p class="crosspost end">Originally published on the <a href="{original}">SyFI Lab blog</a>.</p>
  </article>
</main>

{FOOT}
{charts}</body>
</html>
"""
    )


CARD_SUMMARIES = {
    "results": "Agents split a single kernel into phases, optimized them in parallel, and tested the combined result across six workloads.",
    "trn2-27b": "From an empty repository to a working engine on one chip, then a simulator-guided deployment on 16 chips.",
    "mi300a": "How the engine handles four-way sharding, recurrent state and speculative decoding under a latency budget.",
    "idea": "For code edits, the original file doubles as a draft. The model verifies entire blocks of unchanged code in one pass.",
}


def page_index(entries):
    cards = []
    for slug, meta in entries:
        thumb = COVERS.get(slug)
        img = f'<div class="thumb" data-cover="{thumb}" aria-hidden="true"></div>' if thumb else ""
        cards.append(
            f"""      <a class="post" href="{slug}/">
        {img}
        <time datetime="{meta['date']}">{nice_date(meta['date'])}</time>
        <h2>{html.escape(meta['title'])}</h2>
        <p>{html.escape(CARD_SUMMARIES.get(thumb, meta.get('excerpt', '')))}</p>
      </a>"""
        )
    return (
        HEAD.format(title="Blog · VibeSys", desc="Posts about VibeSys, cross-posted from the SyFI Lab blog.", extra="")
        + nav("blog")
        + f"""
<main id="main">
<section class="hero blog-index">
  <div class="wrap">
    <div class="section-head">
      <span class="eyebrow">Blog</span>
      <h1>Engineering notes</h1>
    </div>
    <div class="posts">
{chr(10).join(cards)}
    </div>
  </div>
</section>
</main>

{FOOT}
<script src="/assets/trajectories.js" defer></script>
<script src="/assets/charts.js" defer></script>
<script src="/assets/covers.js" defer></script>
</body>
</html>
"""
    )


def main():
    if "--fetch" in sys.argv:
        for slug in POSTS:
            print("fetch", slug)
            fetch_post(slug)
    entries = []
    for slug in POSTS:
        meta, body = parse(slug)
        out = ROOT / "blog" / slug / "index.html"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(page_post(slug, meta, to_html(slug, body)), encoding="utf-8")
        entries.append((slug, meta))
        print("wrote", out.relative_to(ROOT))
    (ROOT / "blog" / "index.html").write_text(page_index(entries), encoding="utf-8")
    print("wrote blog/index.html")


if __name__ == "__main__":
    main()
