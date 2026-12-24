// The stylesheet media query follows system changes even without JavaScript.
(() => {
  const palette = document.getElementById("dark-palette");
  const system = palette.media;
  const key = "color-theme";
  let choice;

  function apply(value) {
    choice = value === "dark" || value === "light" ? value : "system";
    palette.media = choice === "system" ? system : choice === "dark" ? "screen" : "not all";
    document.documentElement.dataset.theme = choice;
  }

  let stored;
  try { stored = localStorage.getItem(key); } catch { /* Storage is optional. */ }
  apply(stored);
  document.addEventListener("DOMContentLoaded", () => {
    const select = document.getElementById("theme");
    select.value = choice;
    select.addEventListener("change", () => {
      apply(select.value);
      try {
        if (choice === "system") localStorage.removeItem(key);
        else localStorage.setItem(key, choice);
      } catch { /* The selection still applies to this page. */ }
    });
    window.addEventListener("storage", event => {
      if (event.key !== key && event.key !== null) return;
      apply(event.newValue);
      select.value = choice;
    });
  });
})();
