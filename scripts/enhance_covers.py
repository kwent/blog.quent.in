"""Reframe existing covers in 4:3 with Nano Banana 3, preserving the source files.

Run with --dry-run to list outstanding covers. Existing WebP outputs are skipped.
"""

import argparse
import os
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path

from generate_covers import IMAGE_MODEL, STATIC_IMAGES_DIR
from google import genai
from PIL import Image

DESTINATION = STATIC_IMAGES_DIR / "enhanced"
PROMPT = (
    "Edit this exact illustration for a premium engineering blog. Keep the existing idea, "
    "distinctive subject, recognizable shapes, perspective, placement and bold original palette. "
    "Recompose for an edge-to-edge 4:3 landscape frame by extending the scene horizontally. "
    "Remove any white letterbox bars. Keep the main subject prominent and fully in frame. "
    "Polish the existing digital artwork with dimensional surfaces, precise luminous edges, "
    "deep indigo shadows and controlled reflections. Make the focal point crisp, tactile and "
    "legible at 112x84. Preserve the playful energy, vibrant light trails and sense of motion. "
    "Reduce noisy confetti, flat haze and distracting secondary details. No new lettering, "
    "watermarks, borders, collage, photography or additional symbols."
)


def output_path(source: Path) -> Path:
    return DESTINATION / source.with_suffix(".webp").name


def enhance(client: genai.Client, source: Path) -> None:
    response = client.models.generate_content(
        model=IMAGE_MODEL,
        contents=[
            PROMPT,
            genai.types.Part.from_bytes(data=source.read_bytes(), mime_type="image/png"),
        ],
        config=genai.types.GenerateContentConfig(
            response_modalities=["IMAGE"],
            image_config=genai.types.ImageConfig(aspect_ratio="4:3"),
        ),
    )
    for part in response.parts or []:
        if not part.inline_data or not part.inline_data.mime_type.startswith("image/"):
            continue
        with Image.open(BytesIO(part.inline_data.data)) as image:
            if abs(image.width / image.height - 4 / 3) > 0.02 or image.width < 960:
                raise ValueError(f"Unexpected size {image.size}")
            encoded = BytesIO()
            image.convert("RGB").save(encoded, "WEBP", quality=94, method=6)
            with output_path(source).open("xb") as out:
                out.write(encoded.getvalue())
            return
    raise ValueError("No image returned")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--jobs", type=int, default=2)
    parser.add_argument("--post", help="Exact cover filename without the extension")
    args = parser.parse_args()
    sources = [
        path
        for path in sorted(STATIC_IMAGES_DIR.glob("*.png"))
        if not path.stem.endswith("-journal")
        and (not args.post or path.stem == args.post)
        and not output_path(path).exists()
    ]
    print(f"{len(sources)} covers remaining")
    if args.dry_run or not sources:
        for path in sources:
            print(path.name)
        return
    if not os.getenv("GEMINI_API_KEY"):
        parser.error("Set GEMINI_API_KEY")
    DESTINATION.mkdir(parents=True, exist_ok=True)
    failed = 0
    with (
        genai.Client(api_key=os.environ["GEMINI_API_KEY"]) as client,
        ThreadPoolExecutor(max_workers=args.jobs) as pool,
    ):
        futures = {pool.submit(enhance, client, p): p for p in sources}
        for future, path in futures.items():
            try:
                future.result()
                print("Saved", path.name, flush=True)
            except Exception as error:
                print("Failed", path.name, type(error).__name__, getattr(error, "code", ""))
                failed += 1
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
