import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import { writeFileSync } from "node:fs";
import { chromePath, paths, posts, preview, reports, log } from "./audit-site.mjs";

const failures = [];
const pages = [...paths, ...posts.map(post => post.link)];
await preview(async base => {
  const browser = await chromium.launch({ executablePath: chromePath });
  try {
    for (const colorScheme of ["light", "dark"]) {
      const viewport = colorScheme === "light" ? {width: 375, height: 812} : {width: 1440, height: 900};
      const context = await browser.newContext({ colorScheme, viewport, reducedMotion: "reduce" });
      const page = await context.newPage();
      async function check(path) {
        const { violations } = await new AxeBuilder({page})
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        for (const {id, impact, help, helpUrl, nodes} of violations) {
          failures.push({ path, colorScheme, id, impact, help, helpUrl,
            nodes: nodes.map(({target, failureSummary}) => ({target, failureSummary})) });
        }
      }
      for (const path of pages) {
        const response = await page.goto(base + path);
        if (!response.ok()) throw new Error("Cannot load " + path);
        await check(path);
        if (path === "/") {
          await page.getByRole("button", {name:"Search posts", exact:true}).first().click();
          await page.locator("#search-items a").first().waitFor();
          await check("Search");
        }
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
});
writeFileSync(reports + "/axe.json", JSON.stringify(failures, null, 2));
const blocking = failures.filter(f => ["serious","critical"].includes(f.impact));
log("Scanned " + pages.length + " pages and search in light and dark modes. " +
    failures.length + " findings, " + blocking.length + " serious or critical.");
for (const {path,colorScheme,id,helpUrl} of failures) console.log(path, colorScheme, id, helpUrl);
if (blocking.length) process.exitCode = 1;
