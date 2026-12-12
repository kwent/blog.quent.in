# blog.quent.in

Personal blog powered by [Hugo](https://gohugo.io/) with the [Hugo Narrow](https://github.com/tom2almighty/hugo-narrow) theme.

**Live site:** https://blog.quent.in

## Setup

```bash
mise install
uv sync
```

## Development

```bash
# Start local server on http://localhost:1313
hugo server -D
```

## Writing

```bash
# Create new blog post with AI-generated cover image
uv run scripts/new_post.py "My Post Title" --tags tag1,tag2 --categories dev,web

# Create new post without cover
uv run scripts/new_post.py "My Post Title" --no-cover
```

## Scripts

```bash
# Generate a Nano Banana 3 sample for a published post without replacing the cover.
# Compare -journal.png samples locally with HUGO_PARAMS_PREVIEWCOVERS=true hugo server
uv run --python 3.13 scripts/generate_covers.py --post "two-mornings-a-day" --preview

# Reframe existing PNGs as 4:3 WebP illustrations using GEMINI_API_KEY.
# Each missing output makes a paid Nano Banana 3 call. Completed edits are skipped.
uv run --python 3.13 scripts/enhance_covers.py --dry-run
uv run --python 3.13 scripts/enhance_covers.py --post "two-mornings-a-day"
# Omit --post to process all remaining originals. After review, set each post's
# cover field to /images/covers/enhanced/<original-filename-without-extension>.webp.

# Backfill cover images for posts missing them
uv run scripts/generate_covers.py

# Check for broken links
uv run scripts/check_links.py
```

## Run the CI checks locally

Use Node 24 and Hugo Extended 0.155.3 with the theme submodule checked out.

```sh
npm ci --ignore-scripts
npx playwright install --with-deps --no-shell chromium
npm run lint
npm run build
npm run verify:site
npm run verify:a11y
npm run verify:lighthouse
```

Oxlint checks the site's JavaScript and audit scripts. The browser checks serve
`.audit-site/` locally. Rebuild after making changes. The site check exercises
search, archive filtering, post navigation, mobile layout and sharing images.
The axe scan checks light and dark modes and fails on serious or critical findings.

Lighthouse runs three times on mobile and desktop for each of five pages.
Median performance must reach 95. Every run must reach 100 for accessibility
and SEO and at least 95 for best practices. For a single mobile run per page,
use `npm run verify:lighthouse -- --quick`. CI retains JSON reports for seven days.

## Deploy

Deployed automatically via GitHub Actions on push to `master`.
