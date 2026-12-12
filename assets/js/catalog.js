for (const catalog of document.querySelectorAll(".catalog")) {
  const filter = catalog.querySelector(".catalog-filter");
  const input = filter.querySelector("input");
  const count = filter.querySelector("output");
  const years = catalog.querySelectorAll(".archive-year");
  const normalize = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const entries = Array.from(catalog.querySelectorAll("[data-keywords]"), link => ({
    link,
    text: normalize(link.querySelector("span").textContent + " " + link.dataset.keywords)
  }));

  function update() {
    const words = normalize(input.value.trim()).split(/\s+/);
    let visible = 0;
    for (const {link, text} of entries) {
      link.hidden = !words.every(word => text.includes(word));
      if (!link.hidden) visible++;
    }
    for (const year of years) {
      year.hidden = !year.querySelector(".entry:not([hidden])");
    }
    count.textContent = visible
      ? visible + " " + count.dataset.unit + (visible === 1 ? "" : "s")
      : "No matches";
  }

  input.addEventListener("input", update);
  window.addEventListener("pageshow", update);
  update();
  filter.hidden = false;
}
