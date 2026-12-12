#!/usr/bin/env python3
"""Generate AI cover images for existing Hugo blog posts that don't have one.

Uses a 2-pass approach:
  Pass 1: Text model reads the full article and produces a focused image brief
  Pass 2: Image model generates the cover from that brief + style directive

Usage:
    uv run scripts/generate_covers.py                    # backfill all posts missing covers
    uv run scripts/generate_covers.py --dry-run          # preview what would be generated
    uv run scripts/generate_covers.py --post "slug"      # generate for a specific post
    uv run scripts/generate_covers.py --post "slug" --preview  # keep originals and front matter
    uv run scripts/generate_covers.py --limit 5          # only process 5 posts

Requires:
    export GEMINI_API_KEY=your_key
"""

import argparse
import os
import re
import sys
import time
from pathlib import Path

import frontmatter

BLOG_ROOT = Path(__file__).resolve().parent.parent
CONTENT_DIR = BLOG_ROOT / "content" / "posts"
STATIC_IMAGES_DIR = BLOG_ROOT / "static" / "images" / "covers"

IMAGE_MODEL = "gemini-nano-banana-3"

STYLE_DIRECTIVE = (
    "Create a bold, vivid digital illustration for a technical blog. "
    "Build the scene around one unmistakable subject with a striking silhouette, "
    "dramatic perspective, tactile detail and a luminous edge. "
    "Choose a vibrant complementary pairing that suits this particular story, such as "
    "electric blue and hot orange, deep violet and cyan, or teal and magenta. "
    "Use a dark atmospheric background with directional light, subtle particles or "
    "motion trails that reinforce the action. Fill the landscape frame and keep the "
    "focal point readable at thumbnail size. No text, letters, logos, watermarks, "
    "photorealism or stock photography."
)

SUMMARIZER_PROMPT = (
    "Read the article and propose one distinctive illustration in two short sentences. "
    "Choose a concrete object or recognizable detail specific to the topic and give it "
    "one surprising physical transformation or interaction that tells the story. "
    "Describe the focal point, action and composition. Avoid generic desk scenes and "
    "abstract diagrams. Omit lettering, colors and rendering style."
)


def slugify(title: str) -> str:
    slug = title.lower().strip()
    slug = re.sub(r"[^\w\s-]", "", slug)
    slug = re.sub(r"[\s_]+", "-", slug)
    slug = re.sub(r"-+", "-", slug)
    return slug.strip("-")


def strip_markdown(content: str) -> str:
    """Strip markdown formatting to get plain text for the summarizer."""
    text = content
    text = re.sub(r"```[\s\S]*?```", "", text)  # code blocks
    text = re.sub(r"`[^`]+`", "", text)  # inline code
    text = re.sub(r"!\[([^\]]*)\]\([^)]+\)", "", text)  # images
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)  # inline links
    text = re.sub(r"\[([^\]]+)\]\[[^\]]*\]", r"\1", text)  # reference links
    text = re.sub(r"^\[\d+\]:.*$", "", text, flags=re.MULTILINE)  # link defs
    text = re.sub(r"^#{1,6}\s+", "", text, flags=re.MULTILINE)  # headings
    text = re.sub(r"[*_]{1,3}", "", text)  # bold/italic
    text = re.sub(r"\n{3,}", "\n\n", text)  # excess newlines
    return text.strip()


def pass1_summarize(client, title: str, tags: list[str], content: str) -> str:
    """Pass 1: Use text model to read the article and produce a focused image brief."""
    plain_content = strip_markdown(content)
    # Truncate to ~2000 chars to stay within reasonable token limits
    if len(plain_content) > 2000:
        plain_content = plain_content[:2000] + "..."

    tag_str = f"Tags: {', '.join(tags)}" if tags else ""

    user_prompt = f"Title: {title}\n{tag_str}\n\nArticle content:\n{plain_content}"

    response = client.models.generate_content(
        model="gemini-2.5-flash",
        contents=[
            {"role": "user", "parts": [{"text": f"{SUMMARIZER_PROMPT}\n\n{user_prompt}"}]},
        ],
    )

    return response.text.strip()


def pass2_generate_image(client, title: str, image_brief: str) -> bytes | None:
    """Pass 2: Generate the cover image from the brief + style directive."""
    from google import genai

    prompt = (
        f'I need a cover image for a technical blog post titled "{title}".\n\n'
        f"Image concept: {image_brief}\n\n"
        f"{STYLE_DIRECTIVE}"
    )

    response = client.models.generate_content(
        model=IMAGE_MODEL,
        contents=[prompt],
        config=genai.types.GenerateContentConfig(
            response_modalities=["IMAGE"],
            image_config=genai.types.ImageConfig(aspect_ratio="4:3"),
        ),
    )

    for part in response.parts or []:
        if part.inline_data and part.inline_data.mime_type.startswith("image/"):
            from io import BytesIO

            from PIL import Image

            # The API can return JPEG even though our cover paths end in .png.
            with Image.open(BytesIO(part.inline_data.data)) as image:
                output = BytesIO()
                image.save(output, format="PNG")
                return output.getvalue()

    return None


def get_posts_missing_covers() -> list[Path]:
    posts = []
    for path in sorted(CONTENT_DIR.glob("*.md")):
        post = frontmatter.load(path)
        if not post.get("cover"):
            posts.append(path)
    return posts


def main():
    parser = argparse.ArgumentParser(
        description="Backfill AI cover images for existing blog posts",
    )
    parser.add_argument("--dry-run", action="store_true", help="Preview only")
    parser.add_argument("--post", default=None, help="Specific post slug")
    parser.add_argument("--limit", type=int, default=0, help="Max posts (0=all)")
    parser.add_argument("--delay", type=float, default=2.0, help="Delay in seconds")
    parser.add_argument("--show-prompt", action="store_true", help="Print image brief")
    parser.add_argument("--preview", action="store_true", help="Save a -journal.png copy only")
    parser.add_argument("--cover-prompt", help="Use this scene for one post instead of pass 1")
    args = parser.parse_args()
    if (args.preview or args.cover_prompt) and not args.post:
        parser.error("--preview and --cover-prompt require --post")

    if args.post:
        matches = [p for p in CONTENT_DIR.glob("*.md") if args.post in p.name]
        if not matches:
            print(f"Error: No post found matching '{args.post}'")
            sys.exit(1)
        if len(matches) > 1:
            parser.error("Multiple posts match. Use a more specific slug.")
        posts_to_process = matches
    else:
        posts_to_process = get_posts_missing_covers()

    if args.limit > 0:
        posts_to_process = posts_to_process[: args.limit]

    if args.dry_run and not args.show_prompt:
        for path in posts_to_process:
            print(path.name)
        print(f"Found {len(posts_to_process)} posts.")
        return

    from google import genai

    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        parser.error("Set GEMINI_API_KEY to generate cover art or briefs.")
    client = genai.Client(api_key=api_key)
    STATIC_IMAGES_DIR.mkdir(parents=True, exist_ok=True)
    total = len(posts_to_process)
    print(f"Processing {total} posts...\n")

    success = 0
    failed = 0

    for i, path in enumerate(posts_to_process, 1):
        post = frontmatter.load(path)
        title = post.get("title", "Untitled")
        tags = post.get("tags", []) or []
        slug = post.get("slug") or slugify(title)

        print(f"[{i}/{total}] {title}")

        try:
            suffix = "-journal" if args.preview else ""
            image_filename = f"{slug}{suffix}.png"
            image_path = STATIC_IMAGES_DIR / image_filename
            if args.preview and not args.dry_run and image_path.exists():
                raise FileExistsError(f"Preview already exists: {image_path}")
            brief = args.cover_prompt or pass1_summarize(client, title, tags, post.content)
            print(f"         Brief: {brief}")
            if args.dry_run:
                continue

            # Pass 2: Generate image from brief
            image_data = pass2_generate_image(client, title, brief)

            if image_data:
                with image_path.open("xb" if args.preview else "wb") as output:
                    output.write(image_data)

                cover_path = f"/images/covers/{image_filename}"
                if not args.preview:
                    post["cover"] = cover_path
                    frontmatter.dump(post, path)

                print(f"         -> {cover_path}")
                success += 1
            else:
                print("         -> SKIPPED (no image generated)")
                failed += 1

        except Exception as e:
            print(f"         -> FAILED: {e}")
            failed += 1

        if i < total:
            time.sleep(args.delay)

    print(f"\nDone! {success} covers generated, {failed} failed.")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
