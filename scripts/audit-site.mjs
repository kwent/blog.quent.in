import { readFileSync, mkdirSync, appendFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import sirv from "sirv";
import { chromium } from "playwright";

export const root = ".audit-site";
export const reports = ".audit-reports";
mkdirSync(reports, { recursive: true });
export const { posts, tags, categories } = JSON.parse(readFileSync(root + "/index.json", "utf8"));
export const paths = ["/", "/posts/", "/archives/", "/about/", "/tags/", "/categories/",
  tags[0].link, categories[0].link, "/404.html"];
export const chromePath = process.env.CHROME_PATH || chromium.executablePath();

export function log(line) {
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + "\n");
  }
}

export async function preview(run) {
  const server = createServer(sirv(root, { dev: true }));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    await run("http://127.0.0.1:" + server.address().port);
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
