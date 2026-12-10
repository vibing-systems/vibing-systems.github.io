#!/usr/bin/env python3
"""Build the use-case pages: use-cases/index.html and use-cases/<slug>/index.html.

    python3 tools/build_usecases.py

Each case is one Markdown file in use-cases/_src/<slug>.md. The front matter holds the
headline, the setting, the tags and the artifacts; the body holds the write-up
(why generic systems fall short, results, what the agents did, insights).

Front matter is a small YAML subset:

    key: value
    key: [a, b, c]
    key:
    - item
    - Label: value        (for `facts`, split at the first ": ")

Tags are grouped by TAG_GROUPS below; every tag value becomes a filter chip on the index.
Shares the header, footer and Markdown pipeline with tools/build_blog.py.
"""
import html
import re
import subprocess
from pathlib import Path

from build_blog import FOOT, HEAD, MARKED, nav, slugify

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "use-cases"
SRC = OUT / "_src"

# (front-matter key, label shown on the page). Order is the order of filter rows.
TAG_GROUPS = [
    ("application", "Application"),
    ("modality", "Modality"),
    ("architecture", "Model architecture"),
    ("hardware", "Hardware backend"),
    ("specialized", "Specialized for"),
]
LIST_KEYS = {"facts", "artifacts", "highlights"} | {k for k, _ in TAG_GROUPS}


def parse(path):
    text = path.read_text(encoding="utf-8")
    m = re.match(r"^---\n(.*?)\n---\n", text, re.S)
    meta, key = {}, None
    for line in m.group(1).splitlines():
        if not line.strip():
            continue
        if line.startswith("- ") and key:
            meta.setdefault(key, []).append(line[2:].strip())
            continue
        k, _, v = line.partition(":")
        key, v = k.strip(), v.strip()
        if v.startswith("[") and v.endswith("]"):
            meta[key] = [t.strip() for t in v[1:-1].split(",") if t.strip()]
        elif v:
            meta[key] = v[1:-1] if len(v) >= 2 and v[0] == v[-1] == '"' else v
        elif key in LIST_KEYS:
            meta[key] = []
    meta["slug"] = path.stem
    return meta, text[m.end():]


def inline(s):
    """Tiny inline Markdown: `code`, **bold**, [text](url). Everything else is escaped."""
    out, pos = [], 0
    for m in re.finditer(r"`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)", s):
        out.append(html.escape(s[pos:m.start()]))
        if m.group(1):
            out.append(f"<code>{html.escape(m.group(1))}</code>")
        elif m.group(2):
            out.append(f"<strong>{html.escape(m.group(2))}</strong>")
        else:
            out.append(f'<a href="{html.escape(m.group(4))}">{html.escape(m.group(3))}</a>')
        pos = m.end()
    out.append(html.escape(s[pos:]))
    return "".join(out)


def markdown(body):
    out = subprocess.run(MARKED, input=body, capture_output=True, text=True, check=True).stdout
    seen = set()

    def anchor(m):
        level, inner = m.group(1), m.group(2)
        hid = slugify(inner) or "section"
        while hid in seen:
            hid += "-"
        seen.add(hid)
        return f'<h{level} id="{hid}">{inner}</h{level}>'

    out = re.sub(r"<h([234])>(.*?)</h\1>", anchor, out)
    out = out.replace("<table>", '<div class="table-wrap"><table>').replace("</table>", "</table></div>")
    return out


def tag_id(group, value):
    return f"{group}:{slugify(value)}"


def tag_chips(meta, linked=True):
    chips = []
    for key, label in TAG_GROUPS:
        for v in meta.get(key, []):
            text = html.escape(v)
            if linked:
                chips.append(f'<a class="uc-tag" data-group="{key}" href="/use-cases/?tag={tag_id(key, v)}" title="{label}: {text}">{text}</a>')
            else:
                chips.append(f'<span class="uc-tag" data-group="{key}">{text}</span>')
    return "".join(chips)


def facts_table(meta):
    rows = []
    for item in meta.get("facts", []):
        k, _, v = item.partition(": ")
        rows.append(f"<tr><th scope=\"row\">{html.escape(k)}</th><td>{inline(v)}</td></tr>")
    return '<div class="table-wrap uc-facts"><table>\n' + "\n".join(rows) + "\n</table></div>"


def artifacts_list(meta):
    items = []
    for a in meta.get("artifacts", []):
        items.append(f"<li>{inline(a)}</li>")
    return '<ul class="uc-artifacts">\n' + "\n".join(items) + "\n</ul>"


def page_case(meta, content, prev, nxt):
    esc = html.escape
    title = meta["title"]
    extra = (
        f'<meta property="og:title" content="{esc(title)} · VibeSys use case">\n'
        f'  <meta property="og:description" content="{esc(meta["summary"])}">\n'
        f'  <meta property="og:type" content="article">'
    )
    scripts = ""
    if 'class="hc"' in content:
        scripts = '<script src="/assets/trajectories.js" defer></script>\n<script src="/assets/charts.js" defer></script>\n'
    highlights = "".join(
        f'<div class="uc-hl"><b>{esc(h.partition(" | ")[0])}</b><span>{inline(h.partition(" | ")[2])}</span></div>'
        for h in meta.get("highlights", [])
    )
    pager = []
    if prev:
        pager.append(f'<a class="uc-prev" href="/use-cases/{prev["slug"]}/"><span>← Previous</span>{esc(prev["title"])}</a>')
    if nxt:
        pager.append(f'<a class="uc-next" href="/use-cases/{nxt["slug"]}/"><span>Next →</span>{esc(nxt["title"])}</a>')
    return (
        HEAD.format(title=esc(f"{title} · VibeSys use case"), desc=esc(meta["summary"]), extra=extra)
        + nav("use-cases")
        + f"""
<main id="main" class="post-page">
  <article class="wrap post-wrap uc-page">
    <header class="post-head">
      <a class="back" href="/use-cases/">← All use cases</a>
      <span class="eyebrow">{esc(meta.get("source_label", ""))}</span>
      <h1>{esc(title)}</h1>
      <p class="uc-summary">{inline(meta["summary"])}</p>
      <div class="uc-highlights">{highlights}</div>
      <div class="uc-tags">{tag_chips(meta)}</div>
    </header>
    <div class="prose">
<h2 id="setting">Setting</h2>
{facts_table(meta)}
{content}
<h2 id="artifacts">Artifacts</h2>
{artifacts_list(meta)}
    </div>
    <nav class="uc-pager" aria-label="More use cases">{''.join(pager)}</nav>
  </article>
</main>

{FOOT}
{scripts}</body>
</html>
"""
    )


def page_index(cases):
    esc = html.escape
    # Filter rows: every value used by at least one case, in first-seen order.
    rows = []
    for key, label in TAG_GROUPS:
        values = []
        for meta, _ in cases:
            for v in meta.get(key, []):
                if v not in values:
                    values.append(v)
        chips = "".join(
            f'<button type="button" class="uc-chip" data-tag="{tag_id(key, v)}" data-group="{key}" aria-pressed="false">{esc(v)}'
            f'<span class="n">{sum(v in m.get(key, []) for m, _ in cases)}</span></button>'
            for v in values
        )
        rows.append(f'<div class="uc-frow" role="group" aria-label="{label}"><span class="k">{label}</span><div class="chips">{chips}</div></div>')

    cards = []
    for meta, _ in cases:
        tags = " ".join(tag_id(k, v) for k, _ in TAG_GROUPS for v in meta.get(k, []))
        cards.append(
            f"""      <a class="uc-card" href="{meta['slug']}/" data-tags="{tags}">
        <span class="uc-src">{esc(meta.get('source_label', ''))}</span>
        <div class="uc-metric"><b>{esc(meta['metric'])}</b><span>{esc(meta['metric_label'])}</span></div>
        <h3>{esc(meta['title'])}</h3>
        <p>{esc(meta['card'])}</p>
        <div class="uc-tags">{tag_chips(meta, linked=False)}</div>
      </a>"""
        )

    summary_rows = "\n".join(
        f"<tr><td><a href=\"{m['slug']}/\">{esc(m['short'])}</a></td><td>{inline(m['model'])}</td><td>{esc(m['device'])}</td>"
        f"<td>{esc(m['baseline'])}</td><td class=\"num\">{esc(m['metric'])}</td></tr>"
        for m, _ in cases
    )
    return (
        HEAD.format(
            title="Use cases · VibeSys",
            desc="What VibeSys builds: the setting, the measured result, the artifacts and the lessons for each case study.",
            extra='<meta property="og:title" content="VibeSys use cases">',
        )
        + nav("use-cases")
        + f"""
<main id="main">
<section class="hero uc-hero">
  <div class="wrap">
    <div class="section-head">
      <span class="eyebrow">Use cases</span>
      <h1 style="font-size:clamp(32px,5vw,48px)">What agents built, and what they learned</h1>
      <p>Each page gives the setting (model, hardware, workload, baseline and correctness check), the measured result, links to the code where it is public, and what the run taught us. The first seven come from the <a href="https://arxiv.org/abs/2605.06068">VibeServe paper</a>.</p>
    </div>

    <div class="uc-filters" id="uc-filters">
{chr(10).join(rows)}
      <div class="uc-fstatus"><span id="uc-count" aria-live="polite">{len(cases)} use cases</span><button type="button" class="uc-clear" id="uc-clear" hidden>Clear filters</button></div>
    </div>

    <div class="uc-grid" id="uc-grid">
{chr(10).join(cards)}
    </div>
    <p class="uc-empty" id="uc-empty" hidden>No use case matches every selected tag. Try removing one.</p>

    <h2 class="uc-sumtitle">At a glance</h2>
    <div class="table-wrap uc-summary-table"><table>
      <thead><tr><th>Use case</th><th>Model</th><th>Hardware</th><th>Baseline</th><th>Result</th></tr></thead>
      <tbody>
{summary_rows}
      </tbody>
    </table></div>
  </div>
</section>
</main>

{FOOT}
<script src="/assets/usecases.js" defer></script>
</body>
</html>
"""
    )


def main():
    cases = [parse(p) for p in sorted(SRC.glob("*.md"))]
    cases.sort(key=lambda c: int(c[0].get("order", 99)))
    for i, (meta, body) in enumerate(cases):
        prev = cases[i - 1][0] if i > 0 else None
        nxt = cases[i + 1][0] if i + 1 < len(cases) else None
        out = OUT / meta["slug"] / "index.html"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(page_case(meta, markdown(body), prev, nxt), encoding="utf-8")
        print("wrote", out.relative_to(ROOT))
    (OUT / "index.html").write_text(page_index(cases), encoding="utf-8")
    print("wrote use-cases/index.html")


if __name__ == "__main__":
    main()
