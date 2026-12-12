import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { chromePath, log, paths, posts, preview, reports } from "./audit-site.mjs";

assert.ok(posts.length, "Empty blog index");
const failures = [];
const cards = new Set();

await preview(async base => {
  const browser = await chromium.launch({ executablePath: chromePath });
  const context = await browser.newContext({ viewport: {width: 375, height: 812} });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", error => failures.push(page.url() + ": " + error.message));
  page.on("response", response => {
    if (response.url().startsWith(base) && response.status() >= 400) {
      failures.push(response.status() + " " + response.url());
    }
  });
  try {
    for (const path of [...paths, ...posts.map(post => post.link)]) {
      try {
        const response = await page.goto(base + path);
        assert.equal(response.status(), 200);
        if (await page.locator("article.essay").count() && path.startsWith("/blog/")) {
          const card = await page.locator('meta[property="og:image"]').getAttribute("content");
          assert.equal(card, await page.locator('meta[name="twitter:image"]').getAttribute("content"));
          assert.ok(!cards.has(card), "Duplicate sharing image");
          cards.add(card);
          const dimensions = await page.evaluate(async url => {
            const img = new Image();
            img.src = url;
            await img.decode();
            await document.querySelector(".essay-cover img").decode();
            return [img.naturalWidth, img.naturalHeight];
          }, new URL(card).pathname);
          assert.deepEqual(dimensions, [1200, 630]);
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          "Horizontal overflow at 375px");
      } catch (error) {
        failures.push(path + " " + error.message);
      }
    }

    await page.goto(base + "/archives/");
    const filter = page.locator(".catalog-filter input");
    await filter.fill(posts[0].title);
    assert.equal(await page.locator(".entry:visible").first().getAttribute("href"), posts[0].link);
    await filter.fill("");
    assert.equal(await page.locator(".entry:visible").count(), posts.length);

    await page.keyboard.press("Control+k");
    await page.locator("#search-input").fill(posts[0].title);
    await page.locator("#search-items a").first().waitFor();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.waitForURL(base + posts[0].link);
    await page.setViewportSize({width: 1440, height: 900});
    await page.getByRole("link", {name: "Older post", exact: false}).first().click();
    await page.waitForURL(base + posts[1].link);
    assert.equal(cards.size, posts.length);

    const masthead = page.locator(".mast");
    const articleHeader = await masthead.boundingBox();
    await page.goto(base + "/");
    const homeHeader = await masthead.boundingBox();
    assert.equal(articleHeader.x, homeHeader.x, "Header shifts when opening an article");
    assert.equal(articleHeader.width, homeHeader.width, "Article header changes width");
  } catch (error) {
    failures.push(error.message);
  } finally {
    await browser.close();
  }
});
writeFileSync(reports + "/site.json", JSON.stringify({posts: posts.length, cards: cards.size, failures}, null, 2));
log("Checked navigation, mobile layout, " + posts.length + " posts and " + cards.size + " social cards.");
assert.deepEqual(failures, []);
