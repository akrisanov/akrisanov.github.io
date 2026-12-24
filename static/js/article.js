(() => {
  const article = document.querySelector("[itemprop=articleBody]");
  if (!article) return;

  function button(label, className) {
    const control = document.createElement("button");
    control.type = "button";
    control.className = className;
    control.textContent = label;
    return control;
  }

  const languages = {
    shellscript: "Terminal", plain: "Text", docker: "Dockerfile",
    cpp: "C++", javascript: "JavaScript", python: "Python", ruby: "Ruby",
    cmake: "CMake", make: "Makefile", nginx: "Nginx",
  };
  const narrow = matchMedia("(max-width: 639px)");

  article.querySelectorAll("pre > code:not([data-lang=mermaid])").forEach(code => {
    const pre = code.parentElement;
    const source = code.textContent;
    const lang = code.dataset.lang || "plain";
    const compact = source.trimEnd().split("\n").length <= 5 && source.length <= 320;
    const block = document.createElement("div");
    block.className = compact ? "snippet compact" : "snippet";
    const tools = document.createElement("div");
    tools.className = "snippet-tools";
    pre.before(block);
    block.append(tools, pre);

    if (lang === "shellscript" && !source.startsWith("$")) block.classList.add("command");
    if (lang === "plain") block.classList.add("plaintext");

    if (!compact) {
      const language = document.createElement("span");
      language.textContent = languages[lang] || lang.toUpperCase();
      const wrap = button("Wrap", "wrap-code");
      wrap.setAttribute("aria-label", "Wrap lines");
      function setWrap(enabled) {
        pre.classList.toggle("wrapped", enabled);
        wrap.setAttribute("aria-pressed", String(enabled));
      }
      setWrap(narrow.matches);
      const autoWrap = () => setWrap(narrow.matches);
      narrow.addEventListener("change", autoWrap);
      wrap.addEventListener("click", () => {
        narrow.removeEventListener("change", autoWrap);
        setWrap(!pre.classList.contains("wrapped"));
        document.dispatchEvent(new Event("article:layoutchange"));
      });
      tools.append(language, wrap);
    }

    const copy = button("Copy", "copy-code");
    copy.setAttribute("aria-label", "Copy code");
    copy.title = "Copy code";
    if (compact) {
      copy.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none" stroke-width="1.25" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="1.5"/><path d="M10 3V2.5a1 1 0 0 0-1-1H2.5a1 1 0 0 0-1 1V9a1 1 0 0 0 1 1H3"/></svg>';
    }
    const status = document.createElement("span");
    status.className = "copy-status";
    status.setAttribute("role", "status");
    tools.append(copy, status);
    let timer;
    copy.addEventListener("click", async () => {
      clearTimeout(timer);
      try {
        await navigator.clipboard.writeText(source);
        status.textContent = "Copied";
      } catch {
        const range = document.createRange();
        range.selectNodeContents(code);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        status.textContent = "Selected — copy manually";
      }
      timer = setTimeout(() => { status.textContent = ""; }, 2400);
    });
  });

  // Preserve the actual header row and cell contents in every layout.
  article.querySelectorAll(".reading-table table").forEach(table => {
    const wrapper = table.parentElement;
    const headers = Array.from(table.tHead.rows[0].cells, cell => cell.textContent.trim());
    const {layout, detail} = wrapper.dataset;
    table.setAttribute("role", "table");
    for (const group of table.children) group.setAttribute("role", "rowgroup");
    for (const row of table.rows) {
      row.setAttribute("role", "row");
      for (const cell of row.cells) {
        const index = cell.cellIndex;
        if (cell.tagName === "TH") {
          cell.scope = "col";
          cell.setAttribute("role", "columnheader");
          continue;
        }
        const title = index === 0 && layout !== "signals";
        cell.setAttribute("role", title ? "rowheader" : "cell");
        if (title || (layout === "questions" && index === 1)) continue;
        const label = document.createElement("span");
        label.className = "cell-label";
        label.setAttribute("aria-hidden", "true");
        label.textContent = index === headers.length - 1 && detail ? detail : headers[index];
        cell.prepend(label);
      }
    }
    wrapper.classList.add("adapted");
  });

  const dialog = document.querySelector(".figure-dialog");
  if (!dialog?.showModal) return;
  const viewport = dialog.querySelector(".figure-dialog-viewport");
  const title = dialog.querySelector("#figure-title");
  const zoom = dialog.querySelector(".figure-zoom");
  function setZoom(enabled) {
    viewport.classList.toggle("zoomed", enabled);
    zoom.textContent = enabled ? "Fit" : "Zoom in";
    viewport.scrollTo((viewport.scrollWidth - viewport.clientWidth) / 2, 0);
  }
  zoom.addEventListener("click", () => setZoom(!viewport.classList.contains("zoomed")));

  article.querySelectorAll(".article-figure > img").forEach(image => {
    const open = button("", "image-expand");
    open.setAttribute("aria-haspopup", "dialog");
    open.setAttribute("aria-label", "Enlarge image: " + image.alt);
    image.before(open);
    open.append(image);
  });

  // Mermaid builds its figures asynchronously. Share one viewer with screenshots.
  article.addEventListener("click", event => {
    const open = event.target.closest(".image-expand, .mermaid-expand");
    if (!open) return;
    const figure = open.closest("figure");
    const image = open.querySelector("img");
    const media = image ? image.cloneNode() : figure.querySelector(".mermaid");
    const placeholder = document.createComment("diagram");
    if (image) {
      media.loading = "eager";
      viewport.style.setProperty("--full-width", image.naturalWidth + "px");
    } else {
      viewport.style.setProperty("--full-width", media.querySelector("svg").viewBox.baseVal.width + "px");
      media.before(placeholder);
    }
    title.textContent = image ? "Image" : "Diagram";
    viewport.replaceChildren(media);
    dialog.showModal();
    setZoom(false);
    dialog.addEventListener("close", () => {
      if (!image) placeholder.replaceWith(media);
      else media.remove();
      open.focus({preventScroll: true});
    }, {once: true});
  });
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
})();
