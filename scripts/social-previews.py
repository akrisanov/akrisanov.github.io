"""Generate Chancery cards for both palettes without changing source articles."""
from itertools import combinations
from pathlib import Path
import re
import shutil
import subprocess
import tomllib

im = shutil.which("magick") or shutil.which("convert")
if not im:
    raise SystemExit("Install ImageMagick to build social previews.")
fonts = Path("/System/Library/Fonts/Supplemental")
if (fonts / "Georgia Bold.ttf").exists():
    bold, regular, sans = (fonts / f for f in ("Georgia Bold.ttf", "Georgia.ttf", "Arial.ttf"))
else:
    fonts = Path("/usr/share/fonts/truetype/dejavu")
    bold, regular, sans = (fonts / f for f in ("DejaVuSerif-Bold.ttf", "DejaVuSerif.ttf", "DejaVuSans.ttf"))

config = tomllib.loads(Path("config.toml").read_text())
topics = tomllib.loads(Path("data/topics.toml").read_text())["topics"]
page_subjects = {
    "pages-about": "AI infrastructure  ·  ML systems",
    "pages-archive": "Articles by year",
    "pages-topics": "Articles by subject",
    "pages-shelf": "Books  ·  Movies  ·  TV shows  ·  Games  ·  Albums",
    "pages-talks": "Applied AI  ·  Software engineering",
}
output = Path("static/images")
output.mkdir(exist_ok=True)


def literal(text):
    # ImageMagick expands percent escapes in labels and annotations.
    return text.replace("\\", "\\\\").replace("%", "%%")


def title_layout(title):
    """Measure words once and balance up to four lines within the safe area."""
    words = title.split()
    args = [im, "-font", bold, "-pointsize", "72"]
    labels = ["label:" + literal(word) for word in words]
    measured = subprocess.check_output(args + labels + ["-format", "%w\\n", "info:"])
    widths = list(map(int, measured.split()))
    for size in range(72, 31, -2):
        for count in range(1, 5):
            if count * size * 1.18 > 330:
                continue
            best, lines = float("inf"), None
            for splits in combinations(range(1, len(words)), count - 1):
                edges = (0, *splits, len(words))
                spans = list(zip(edges, edges[1:]))
                lengths = [(sum(widths[i:j]) + 22 * (j-i-1)) * size/72 for i,j in spans]
                if max(lengths) > 1020:
                    continue
                cost = sum(n*n for n in lengths)
                cost += sum(30000 for i in splits if words[i-1].lower() in
                            {"a", "the", "of", "in", "on", "and", "for", "to", "with"})
                if cost < best:
                    best, lines = cost, [" ".join(words[i:j]) for i,j in spans]
            if lines:
                return size, lines
    raise ValueError(f"Title does not fit the preview: {title}")


def render(slug, title, subject, date=""):
    title = re.sub(r'"([^"]+)"', r'“\1”', title.replace("'", "’"))
    size, lines = title_layout(title)
    for suffix, paper, ink, blue, rule in [
        ("", "#fcf7ed", "#211e1a", "#3d6077", "#d9d2c7"),
        ("-dark", "#211f1c", "#f3eadc", "#9ec7e2", "#504a44"),
    ]:
        args = [im, "-size", "1200x630", "xc:" + paper, "-encoding", "UTF-8"]

        def text(value, font, points, color, x, y, right=False):
            args.extend(["-font", font, "-pointsize", str(points), "-fill", color,
                         "-gravity", "NorthEast" if right else "NorthWest",
                         "-annotate", f"+{x}+{y}", literal(value)])

        text(config["author"], regular, 36, ink, 76, 52)
        if date:
            text(date, sans, 28, blue, 76, 60, right=True)
        for i, line in enumerate(lines):
            y = round(302 - size * 0.6 + (i - (len(lines)-1)/2) * size * 1.18)
            text(line, bold, size, ink, 74, y)
        args.extend(["-gravity", "NorthWest", "-fill", rule, "-draw", "rectangle 76,496 1124,497"])
        text(subject, sans, 28, blue, 76, 531)
        text("akrisanov.com", regular, 28, ink, 76, 529, right=True)
        subprocess.run(args + ["-depth", "8", "-strip", output / f"social-{slug}{suffix}.png"], check=True)


render("home", config["extra"]["blog_subtitle"], "Software engineering")
for path in sorted(Path("content").rglob("*.md")):
    if path.name.startswith("_"):
        continue
    meta = tomllib.loads(path.read_text(encoding="utf-8").split("+++", 2)[1])
    if meta.get("draft"):
        continue
    slug = "-".join(path.relative_to("content").with_suffix("").parts)
    sections = [topic["title"] for topic in topics if slug in topic["posts"]]
    date = meta.get("date") if path.parent == Path("content") else None
    subject = "  ·  ".join(sections[:2]) or page_subjects.get(slug, "Writing")
    render(slug, meta["title"], subject, date.strftime("%B %-d, %Y") if date else "")
print(f"Generated light and dark social previews in {output}")
