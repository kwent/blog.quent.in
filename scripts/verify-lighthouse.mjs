import { writeFileSync } from "node:fs";
import { launch } from "chrome-launcher";
import lighthouse from "lighthouse";
import desktop from "lighthouse/core/config/desktop-config.js";
import { chromePath, log, posts, preview, reports } from "./audit-site.mjs";

const article = posts[0].link;
const pages = ["/", "/posts/", "/archives/", "/about/", article];
const limits = { performance: 95, accessibility: 100, "best-practices": 95, seo: 100 };
const categories = Object.keys(limits);
const runs = process.argv.includes("--quick") ? 1 : 3;
const devices = process.argv[2] === "--quick" ? ["mobile"] : ["mobile", "desktop"];

await preview(async base => {
  const chromeFlags = ["--headless", "--disable-dev-shm-usage"];
  // The hosted Ubuntu runner restricts user namespaces for Playwright's Chromium.
  if (process.env.GITHUB_ACTIONS === "true" && process.platform === "linux") {
    chromeFlags.push("--no-sandbox");
  }
  const chrome = await launch({ chromePath, chromeFlags });
  try {
    log("| Page | Device | Performance | Accessibility | Best practices | SEO |");
    log("| --- | --- | --- | --- | --- | --- |");
    for (const device of devices) {
      for (const [index, path] of pages.entries()) {
        const samples = [];
        for (let i = 0; i < runs; i++) {
          const { lhr } = await lighthouse(base + path, {
            port: chrome.port, onlyCategories: categories, logLevel: "error"
          }, device === "desktop" ? desktop : undefined);
          if (lhr.runtimeError) throw new Error(lhr.runtimeError.message);
          writeFileSync(reports + "/" + device + "-" + index + "-" + i + ".json", JSON.stringify(lhr));
          samples.push(categories.map(key => Math.round(100 * lhr.categories[key].score)));
        }
        const scores = categories.map((key, column) => {
          const values = samples.map(row => row[column]).sort((a, b) => a - b);
          return values[key === "performance" ? Math.floor(runs / 2) : 0];
        });
        log("| " + [path, device, ...scores].join(" | ") + " |");
        if (categories.some((key, i) => scores[i] < limits[key])) process.exitCode = 1;
      }
    }
  } finally {
    await chrome.kill();
  }
});
