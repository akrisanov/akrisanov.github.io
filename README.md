# akrisanov.com

Technical writing on AI infrastructure, ML systems, distributed systems,
production LLM serving, Kubernetes, and platform reliability.

Built with [Zola](https://www.getzola.org/).

## Local Development

Install Zola if you haven't already:

```bash
brew install zola
```

Serve content with live reload:

```bash
zola serve
```

The site is available at [http://127.0.0.1:1111](http://127.0.0.1:1111).

## Appearance and sharing

The theme control follows the system by default. Light and Dark persist in
the browser. Choosing System clears the override. Print and PDF use a white
page in every mode.

Run `bash scripts/generate-social-previews.sh` before local previewing on a
fresh checkout and after changing titles or topics. The full build runs it
automatically. It needs Python 3.11+ and ImageMagick, with Georgia and Arial
on macOS or DejaVu Serif and Sans on Linux.

The generator writes 1200×630 PNGs under `static/images/`. Each light card
has a matching `-dark.png` variant. Set `social_preview_theme` under `[extra]`
in `config.toml` to `"light"` or `"dark"` to choose the public Open Graph and
Twitter images independently of the reader’s browser setting.

## Writing

The homepage opens with the newest article. Set `selected = true` under
`[extra]` to feature a post in Selected writing. The homepage shows up to four
of these, skipping the opening article and avoiding duplicates in Earlier writing.

Use `description` for search and social previews. Without a separate `lead`,
the article opens directly with its Markdown body. The homepage can still
show a Markdown summary before `<!-- more -->`.

### Publication types

Set `kind` under `[extra]` in the Markdown front matter. The homepage uses the
same heading and metadata as the newest post. Archive and topic links keep
the full title.

| Kind | Layout | Contents |
| --- | --- | --- |
| `note` | Compact heading, optional lead | Never shown |
| `article` (default) | Full heading, optional lead and epigraph | Set `toc = true` to show |
| `guide` | Full heading, short introduction and optional software versions | Automatic when the post has headings |

For example, the guide *Monitoring vLLM in Production* uses these settings.

```toml
[extra]
kind = "guide"
versions = "vLLM 0.23.x (V1)"
split_title = true
lead = "A vLLM server can pass Kubernetes health checks while users experience slow or unstable responses."
```

`split_title` sets the text after the first colon and space as a subtitle
on the article and homepage. Keep the full `title` for archives, feeds and
metadata. Write the plain-text `lead` only once. It appears on the article,
on the homepage when featured as the newest post, and in RSS.

Use `versions` for the software covered by a guide. Set `updated` alongside
`date` at the top of the file when the text has actually been revised.
Both dates remain visible.

To open an article with a quotation, put an `epigraph` at the start of
the Markdown body. The source is optional. For an emphasized passage
later in the article, use a `callout` with `kind="key_point"`.

```markdown
{% <epigraph source="Author, work"> %}
Opening quotation.
{% </epigraph> %}
```

The [archive](http://127.0.0.1:1111/archive/) groups all published posts by
publication year. Link directly to a year with a fragment such as `/archive/#year-2026`.

The [topic index](http://127.0.0.1:1111/topics/) and article footers use
`data/topics.toml`. Add the article slug to the relevant `posts` lists.
Each topic lists published articles newest first. Keep topic IDs stable
for links such as `/topics/#llm-inference`.

For each article, add a `[related.<slug>]` table in the same file.
Set `next` to the slug of the primary recommendation and `why` to a short
sentence connecting the two articles. List up to two other slugs in `more`.
Follow the `next` links from `vllm` for an example of a reading sequence.
Keep these choices distinct from the chronological Older and Newer links.
The original Markdown tags still generate the [tag index](http://127.0.0.1:1111/tags/) and feeds.

## Typography

Georgia is the primary reading face. The browser loads PT Serif from
`static/fonts/pt-serif/` for missing glyphs. The Latin and Cyrillic WOFF2
subsets come from `@fontsource/pt-serif` 5.3.1. The accompanying
`LICENSE.txt` contains the SIL Open Font License.

Put `---` between blank lines for a thematic break. Articles display it as
a centered ⁂ and feeds retain the semantic horizontal rule. An epigraph
has room for a source, while a key point emphasizes the author's own words.

Use the `callout` shortcode for editorial asides. The body accepts Markdown.
The default kind is `note`. Use `warning` for a precaution and `danger` for
a risk of serious harm or data loss. Omit `title` to use the kind's label.
Key points use larger text without a heading.

```markdown
{% <callout kind="key_point"> %}
A LiteLLM model health check is inference traffic.
{% </callout> %}

{% <callout title="Audio quality" kind="warning"> %}
Converting a file to ALAC does not improve its source quality.
{% </callout> %}

{% <callout title="Ecosystem snapshot" as_of="2026-08-15"> %}
The incident occurred on LiteLLM 1.82.x.
{% </callout> %}
```

Set `as_of` to an ISO date to show it beside the heading. When a guide's
callout repeats the version from `extra.versions`, add `scope={true}` to
hide the duplicate in the mobile header.

Zola converts straight quotes, apostrophes, ellipses and double or triple
hyphens in Markdown prose at build time. Use backticks for flags, commands
and literal text. Write ranges with an en dash. The reading script keeps
numbers with common units such as `250 ms`, `100–500 GB` and `32 tokens`.
Use an explicit nonbreaking space for other units or to preserve the
spacing in feeds and without JavaScript.

Write paths and metric names normally inside backticks. The browser gets
optional breaks at component boundaries in long identifiers, paths and
URLs. Keep invisible characters out of examples so readers can copy them.

For plain titles, introductions and catalog fields, the `prose` component
formats quotes, numeric ranges and common units before HTML escaping. With
`language="ru"` it also binds short words to the following word and uses
Russian quotation marks. Keep markup, identifiers and URLs out of this filter.

### Technical articles

Use fenced blocks with a language for source code, `bash` for commands and
`text` for plain output. Short samples (up to five lines and 320 characters)
sit directly on the page. Longer samples have a Wrap toggle, initially on
below 640 px. Copy uses the original text, without the decorative prompt.
Keep Mermaid diagrams in `mermaid` fences.

Wrap a Markdown table in the `reading_table` shortcode to give it a narrow
screen layout. Keep numeric matrices as ordinary Markdown tables.

```markdown
{% <reading_table layout="questions" detail="Inputs"> %}
| Question | What it means | Information required |
| --- | --- | --- |
| Replica footprint | How much memory does one replica need? | Model size and precision |
{% </reading_table> %}
```

The default `list` layout uses column one as a title. Use `questions` for
a title, question and detail, `compare` for a title and two parallel columns,
or `signals` for three metrics followed by an explanation. The original table
remains available without JavaScript.

Use a `figure.article-figure` with a direct child image and a
`figcaption.media-caption` for an expandable screenshot. Include descriptive
alt text, image dimensions, lazy loading and async decoding.

Use standard Markdown footnotes (`[^1]` with a matching `[^1]: …` at the
end). On wide screens the note sits beside its first reference. The return
link goes back to the reference you followed. Keep section IDs stable so
links to headings continue to work. Set `toc = true` under `[extra]` for
articles that need a table of contents.

## Talks

The `/talks/` page uses `data/talks.toml`. Each `[[entries]]` block is one
independent catalog entry with `kind` (`playlist`, `lecture`, or `interview`),
`language` (`ru` or `en`), a unique `id`, `title`, `description`, `date`,
`date_label`, and YouTube `url`. Keep entries in the desired display order;
dates describe the recordings, not their upload dates.

Playlists contain `[[entries.videos]]` blocks in viewing order, shown in an
expandable list. Videos have a `title`, `url`, optional `description`, and inherit
the playlist language unless they specify their own `language`. Standalone
lectures and interviews use the same top-level layout without a nested list.
Videos and standalone entries can include `duration`, `duration_iso` (ISO 8601),
and `duration_label` (English accessible label). The interface stays in English;
titles and descriptions keep the recording's language.

---

© Andrey Krisanov, 2024–2026
