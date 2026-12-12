const dialog = document.getElementById("search-modal");
const input = dialog.querySelector("input");
const results = document.getElementById("search-items");
const stats = document.getElementById("search-stats");
let posts;
let loading = false;

async function show() {
  if (window.TOC?.isVisible?.()) window.TOC.hide();
  if (!dialog.open) dialog.showModal();
  input.focus();
  if (posts || loading) return;
  loading = true;
  stats.textContent = "Loading posts…";
  try {
    const response = await fetch(dialog.dataset.index);
    if (!response.ok) throw new Error(response.status);
    posts = (await response.json()).posts;
    render();
  } catch {
    stats.textContent = "Couldn’t load posts. Reopen search to retry.";
  } finally {
    loading = false;
  }
}

function highlight(element, text, words) {
  element.textContent = text;
  if (!words[0]) return;
  const lower = text.toLowerCase();
  const word = words.find(word => lower.includes(word));
  if (!word) return;
  const index = lower.indexOf(word);
  const mark = document.createElement("mark");
  mark.textContent = text.slice(index, index + word.length);
  element.replaceChildren(text.slice(0, index), mark, text.slice(index + word.length));
}

function render() {
  if (!posts) return;
  results.replaceChildren();
  const query = input.value.trim();
  const words = query.toLowerCase().split(/\s+/);
  const matches = [];
  for (const post of posts) {
    const title = post.title.toLowerCase();
    const text = post.text.toLowerCase();
    if (!words.every(word => title.includes(word) || text.includes(word))) continue;
    const score = words.filter(word => title.includes(word)).length;
    const index = words.map(word => text.indexOf(word)).find(i => i >= 0) ?? 0;
    matches.push({post, score, index});
  }
  matches.sort((a, b) => b.score - a.score);
  stats.textContent = query
    ? matches.length + (matches.length === 1 ? " result" : " results")
    : "Recent posts";
  for (const {post, index} of query ? matches : matches.slice(0, 4)) {
    const link = document.createElement("a");
    link.href = post.link;
    const title = document.createElement("strong");
    highlight(title, post.title, words);
    const excerpt = document.createElement("span");
    const start = Math.max(0, post.text.lastIndexOf(" ", Math.max(0, index - 40)));
    const snippet = (start ? "…" : "") + post.text.slice(start, start + 155).trim()
      + (post.text.length > start + 155 ? "…" : "");
    highlight(excerpt, snippet, words);
    link.append(title, excerpt);
    results.append(link);
  }
  results.scrollTop = 0;
}

input.addEventListener("input", render);
dialog.addEventListener("close", () => {
  input.value = "";
  render();
});
dialog.addEventListener("click", event => {
  if (event.target === dialog) dialog.close();
});
dialog.addEventListener("keydown", event => {
  if (event.isComposing) return;
  if (event.key === "Enter" && event.target === input) {
    event.preventDefault();
    results.firstElementChild?.click();
  }
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const target = event.key === "ArrowDown"
      ? (event.target === input ? results.firstElementChild : event.target.nextElementSibling)
      : (event.target === input ? results.lastElementChild : event.target.previousElementSibling);
    (target || input).focus();
  }
});
document.addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    show();
  }
});
window.Search = {show, hide: () => dialog.close(), isVisible: () => dialog.open};
