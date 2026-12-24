#!/usr/bin/env bash
set -euo pipefail

output_dir="${1:-public}"
readonly output_dir="${output_dir%/}"
readonly expected_subtitle="Notes on software and AI infrastructure"
readonly expected_navigation='href="?/archive/"?.*href="?/topics/"?.*href="?/about/"?.*href="?/talks/"?.*href="?/shelf/"?.*href="?/rss.xml"?.*href="?/files/andrey-krisanov-resume.pdf"?.*href="?https://github.com/akrisanov"?.*href="?https://www.linkedin.com/in/akrisanov/"?'

if [[ ! -d "$output_dir" ]]; then
  echo "Build output directory does not exist: $output_dir" >&2
  exit 1
fi

for index in . archive topics tags; do
  if [[ ! -s "$output_dir/$index/index.html" ]]; then
    echo "Missing writing index: /$index/" >&2
    exit 1
  fi
done

status=0
while IFS= read -r -d '' page; do
  compact_html="$(tr '\n' ' ' < "$page")"

  # Zola redirect stubs intentionally contain no shared site chrome.
  if [[ "$compact_html" == *"<title>Redirect</title>"* ]]; then
    continue
  fi

  if [[ ! "$compact_html" =~ \<header\ class=\"?flag ]]; then
    echo "Missing shared site header: $page" >&2
    status=1
    continue
  fi

  # Social metadata can also contain the subtitle on internal pages.
  header="${compact_html#*<header }"
  header="${header%%</header>*}"
  if [[ "$header" != *site-name*blog-description*"$expected_subtitle"*header-nav*theme-switch* ]]; then
    echo "Expected the shared subtitle above the navigation: $page" >&2
    status=1
  fi

  if ! grep -Eq "$expected_navigation" <<< "$compact_html"; then
    echo "Missing or inconsistent shared navigation: $page" >&2
    status=1
  fi
done < <(find "$output_dir" -type f -name '*.html' -print0)

if (( status != 0 )); then
  exit "$status"
fi

echo "Verified the shared header and navigation in every generated HTML page."
