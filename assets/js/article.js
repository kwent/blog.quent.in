function enableCopy(button, label, getText) {
  button.hidden = false;
  let timer;
  button.addEventListener("click", async () => {
    const text = getText();
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = "Copied";
    } catch {
      window.prompt(label, text);
    }
    clearTimeout(timer);
    timer = setTimeout(() => { button.textContent = label; }, 2000);
  });
}

enableCopy(document.getElementById("copy-link"), "Copy link",
  () => document.querySelector('link[rel="canonical"]').href);
for (const button of document.querySelectorAll(".copy-code-btn")) {
  enableCopy(button, "Copy code", () => button.parentElement.querySelector("code").textContent);
}

// Keep only horizontally scrollable tables in the keyboard tab order.
const observer = new ResizeObserver(entries => {
  for (const {target} of entries) {
    if (target.scrollWidth > target.clientWidth) target.tabIndex = 0;
    else target.removeAttribute("tabindex");
  }
});
document.querySelectorAll("article table").forEach(table => observer.observe(table));
