"""Create Chrome Web Store promo tiles from the approved overview slide."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parent
HERO = ROOT / "screenshots" / "01-dates-and-times-shown-your-way.png"
ICON = ROOT.parent / "icons" / "icon128.png"
PROMO = ROOT / "promotional"
FONT_BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"


def save_crop(source: Image.Image, box: tuple[int, int, int, int], size: tuple[int, int], name: str) -> None:
    crop = source.crop(box).resize(size, Image.Resampling.LANCZOS)
    crop.save(PROMO / name, optimize=True)


def main() -> None:
    PROMO.mkdir(parents=True, exist_ok=True)
    source = Image.open(HERO).convert("RGB")

    # Keep the small tile legible at search-result size while retaining the
    # approved slide palette and copy.
    tile = Image.new("RGB", (440, 280))
    pixels = tile.load()
    for y in range(tile.height):
        for x in range(tile.width):
            mix = (x / tile.width + y / tile.height) / 2
            pixels[x, y] = tuple(
                round(start * (1 - mix) + end * mix)
                for start, end in zip((30, 39, 71), (5, 9, 29))
            )
    icon = Image.open(ICON).convert("RGBA").resize((58, 58), Image.Resampling.LANCZOS)
    tile.paste(icon, (28, 24), icon)
    draw = ImageDraw.Draw(tile)
    brand = ImageFont.truetype(FONT_BOLD, 27)
    headline = ImageFont.truetype(FONT_BOLD, 39)
    draw.text((102, 35), "Horafold", font=brand, fill=(242, 244, 249))
    draw.text((28, 117), "Dates & times,", font=headline, fill=(242, 244, 249))
    draw.text((28, 166), "shown your way.", font=headline, fill=(142, 214, 181))
    tile.save(PROMO / "small-promo-tile-440x280.png", optimize=True)

    # The marquee is a direct crop of the approved overview slide, retaining
    # its headline, icon, and product panel at Google's exact ratio.
    save_crop(source, (0, 130, 1280, 642), (1400, 560), "marquee-1400x560.png")


if __name__ == "__main__":
    main()
