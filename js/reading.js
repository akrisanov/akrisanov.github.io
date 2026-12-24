(() => {
  const body = document.querySelector(".note-body");
  if (!body) return;

  // Prefer component boundaries to arbitrary breaks. A wbr contributes no
  // characters to copied code, even inside syntax highlighting spans.
  function addBreaks(node) {
    const parts = node.data.split(/(?<=[_/:.-])(?=[a-zA-Z])|(?<=[a-z])(?=[A-Z])/);
    if (parts.length === 1) return;
    const fragment = document.createDocumentFragment();
    fragment.append(parts[0]);
    for (const part of parts.slice(1)) fragment.append(document.createElement("wbr"), part);
    node.replaceWith(fragment);
  }

  // Bind measurements in prose only. Defer node replacement until the walk
  // finishes so that it cannot skip text or revisit newly inserted nodes.
  const units = /(\d)[ \t\n]+([KMGT]i?B|kB|bytes?|[kMG]?Hz|[µμm]?s|seconds?|minutes?|hours?|days?|months?|years?|GPUs?|tokens?|requests?|replicas?|users?|USDT|мс|ГБ|МБ|секунд)(?![\p{L}\d_])/gu;
  const text = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const technical = [];
  while (text.nextNode()) {
    const node = text.currentNode;
    const parent = node.parentElement;
    if (parent.closest("kbd, samp, script, style, svg, math, .mermaid, code[data-lang=mermaid]")) continue;
    if (parent.closest("code, pre") || /^https?:\/\/\S+$/.test(node.data)) {
      if (/\S{16}/.test(node.data)) technical.push(node);
    } else if (/\d[ \t\n]/.test(node.data)) {
      const bound = node.data.replace(units, "$1\u00a0$2");
      if (bound !== node.data) node.data = bound;
    }
  }
  technical.forEach(addBreaks);

  // Browsers without hanging-punctuation still need the width of the actual
  // opening glyph (often bold or italic). Leave the text and selection intact.
  if (!CSS.supports("hanging-punctuation", "first allow-end last")) {
    const blocks = document.querySelectorAll(".note-header :is(h1, p), .note-body > :is(p, h2, h3, h4)");
    const indents = [];
    for (const block of blocks) {
      const first = document.createTreeWalker(block, NodeFilter.SHOW_TEXT).nextNode();
      if (!first || first.parentElement.closest("code, svg, math")) continue;
      const start = first.data.search(/\S/);
      if (start < 0 || !/["'“‘«„‹(\[—–]/.test(first.data[start])) continue;
      const range = new Range();
      range.setStart(first, start);
      range.setEnd(first, start + 1);
      const width = range.getBoundingClientRect().width;
      const em = parseFloat(getComputedStyle(block).fontSize);
      indents.push([block, Math.min(0.65, width / em)]);
    }
    for (const [block, indent] of indents) block.style.textIndent = -indent + "em";
  }

  for (const link of body.querySelectorAll(".heading-link")) {
    link.setAttribute("aria-label", "Link to " + link.parentElement.textContent.trim());
  }

  const menu = document.querySelector(".note-toc-mobile");
  const notes = new Map();
  for (const ref of body.querySelectorAll(".footnote-reference a")) {
    const note = document.getElementById(decodeURIComponent(ref.hash.slice(1)));
    if (!note?.matches(".footnote-definition")) continue;
    const number = ref.textContent;
    ref.setAttribute("aria-label", "Footnote " + number);
    if (!notes.has(note)) {
      note.tabIndex = -1;
      const back = document.createElement("a");
      back.className = "note-back";
      back.setAttribute("aria-label", "Back to reference " + number);
      back.title = "Return to text";
      back.textContent = number + "↩";
      note.querySelector(".footnote-definition-label").replaceChildren(back);
      notes.set(note, { first: ref, back, count: 0 });
    }

    // Keep a repeated note beside its first mention, but return to the last click.
    const entry = notes.get(note);
    entry.count++;
    const suffix = entry.count > 1 ? "-" + entry.count : "";
    ref.id ||= "fnref-" + note.id + suffix;
    const returnToRef = () => { entry.back.href = "#" + encodeURIComponent(ref.id); };
    if (entry.count === 1) returnToRef();
    ref.addEventListener("click", returnToRef);
  }

  if (!menu && !notes.size) return;

  function positionNotes() {
    if (!notes.size) return;
    // Use the opposite margin only when it can fit the note and a gutter.
    body.classList.toggle("has-sidenotes", !menu || body.getBoundingClientRect().left >= 300);
    if (getComputedStyle(body.querySelector(".footnote-definition")).position !== "absolute") return;
    const origin = body.getBoundingClientRect().top;
    let bottom = 0;
    for (const [note, { first }] of notes) {
      const top = Math.max(bottom, first.getBoundingClientRect().top - origin - 9);
      note.style.setProperty("--note-top", top + "px");
      bottom = top + note.offsetHeight + 20;
    }
    body.style.setProperty("--notes-height", bottom + "px");
  }

  const desktop = document.querySelector(".note-toc-desktop");
  const panel = menu?.querySelector(".note-toc-mobile-panel");
  const current = menu?.querySelector(".note-toc-current");
  const links = Array.from(desktop?.querySelectorAll("[data-toc-link]") || []);
  const mobileLinks = panel?.querySelectorAll("[data-toc-link]");
  const entries = links.map((link, index) => ({
    heading: document.getElementById(decodeURIComponent(link.hash.slice(1))),
    links: [link, mobileLinks[index]],
  })).filter(entry => entry.heading);

  function reveal(scroller) {
    const selected = scroller.querySelector("[aria-current]");
    if (!selected || !scroller.clientHeight) return;
    const rect = selected.getBoundingClientRect();
    const box = scroller.getBoundingClientRect();
    if (rect.top < box.top) scroller.scrollTop += rect.top - box.top - 10;
    else if (rect.bottom > box.bottom) scroller.scrollTop += rect.bottom - box.bottom + 10;
  }

  let active;
  function trackSection() {
    const position = scrollY + Math.max(100, innerHeight * 0.2);
    const last = scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
    const next = entries.findLast(entry => last || entry.top <= position);
    if (next === active) return;
    active?.links.forEach(link => link.removeAttribute("aria-current"));
    active = next;
    active?.links.forEach(link => link.setAttribute("aria-current", "location"));
    current.textContent = active?.links[0].textContent.trim() || "";
    reveal(desktop);
    if (menu.open) reveal(panel);
  }

  if (menu) {
    const summary = menu.querySelector("summary");
    desktop.classList.add("enhanced");
    menu.classList.add("enhanced");
    menu.addEventListener("toggle", () => {
      if (!menu.open) return;
      if (panel.getBoundingClientRect().bottom > innerHeight) menu.scrollIntoView();
      reveal(panel);
    });
    menu.addEventListener("click", event => {
      if (event.target.closest("a")) menu.open = false;
    });
    document.addEventListener("keydown", event => {
      if (menu.open && event.key === "Escape") {
        menu.open = false;
        summary.focus({ preventScroll: true });
      }
    });
    function closeOutside(event) {
      if (menu.open && !menu.contains(event.target)) menu.open = false;
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    window.addEventListener("scroll", schedule, { passive: true });
  }

  let frame;
  let dirty = true;
  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      if (dirty) {
        dirty = false;
        positionNotes();
        if (menu && !menu.offsetWidth) menu.open = false;
        for (const entry of entries) {
          entry.top = entry.heading.getBoundingClientRect().top + scrollY;
        }
      }
      if (menu) trackSection();
    });
  }

  function measure() {
    dirty = true;
    schedule();
  }
  window.addEventListener("resize", measure);
  window.addEventListener("pageshow", measure);
  document.addEventListener("article:layoutchange", measure);
  document.fonts.ready.then(measure);
  const observer = new ResizeObserver(measure);
  observer.observe(body.parentElement);
  for (const note of notes.keys()) observer.observe(note);
  measure();
})();
