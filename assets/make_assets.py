"""Rebuilds the Session Mate brand images from the SVG icons and brand.json.

Usage (needs PySide6; any Python 3.9+):
  python assets/make_assets.py

Writes:
  assets/icon/session-mate.png       1024 x 1024 px
  assets/icon/session-mate-64.png    64 x 64 px, for the Firefox Add-ons listing
  assets/icon/session-mate-128.png   128 x 128 px, for the Firefox Add-ons listing
  assets/banner.png                  1280 x 320 px at 2x, for the README
  assets/social-card.png             1280 x 640 px, for the GitHub social preview
  assets/brand-board.png             1600 x 1250 px at 2x, the whole brand on one page
  extension/icons/icon.svg           copy of the master icon
  extension/icons/icon-small.svg     copy of the small icon
  docs/                              icon.svg, apple-touch-icon.png and social-card.png, for the website
"""

import json
import shutil
import sys
from pathlib import Path

from PySide6.QtCore import QPointF, QRectF, Qt
from PySide6.QtGui import QColor, QFont, QFontDatabase, QFontInfo, QFontMetricsF, QGuiApplication, QImage, QPainter, QPen
from PySide6.QtSvg import QSvgRenderer

from make_brand_board import Board

ASSETS = Path(__file__).resolve().parent
EXTENSION_ICONS = ASSETS.parent / "extension" / "icons"
SCALE = 2


def new_image(width, height, scale=1):
    image = QImage(width * scale, height * scale, QImage.Format.Format_ARGB32)
    image.fill(Qt.GlobalColor.transparent)
    painter = QPainter(image)
    painter.setRenderHints(QPainter.RenderHint.Antialiasing | QPainter.RenderHint.TextAntialiasing)
    painter.scale(scale, scale)
    return image, painter


def save(image, painter, path):
    painter.end()
    if not image.save(str(path)):
        sys.exit(f"Cannot write {path}")
    print(f"Wrote {path.relative_to(ASSETS.parent)} ({image.width()} x {image.height()} px)")


def draw_icon(painter, path, rect):
    renderer = QSvgRenderer(str(path))
    if not renderer.isValid():
        sys.exit(f"Cannot read the icon: {path}")
    renderer.render(painter, rect)


def font(families, pixel_size, weight):
    available = set(QFontDatabase.families())
    result = QFont()
    result.setFamilies([name for name in families if name in available or name.startswith(".")])
    result.setPixelSize(pixel_size)
    result.setWeight(weight)
    return result


def make_icons(brand):
    for size, name in ((1024, "session-mate.png"), (128, "session-mate-128.png"), (64, "session-mate-64.png")):
        image, painter = new_image(size, size)
        draw_icon(painter, ASSETS / brand["icon"], QRectF(0, 0, size, size))
        save(image, painter, ASSETS / "icon" / name)
    for source, name in ((brand["icon"], "icon.svg"), (brand["icon_small"], "icon-small.svg")):
        shutil.copyfile(ASSETS / source, EXTENSION_ICONS / name)
        print(f"Wrote extension/icons/{name}")


def make_banner(brand):
    width, height, icon_size, gap, line_gap = 1280, 320, 176, 44, 30
    colors = brand["themes"]["dark"]
    image, painter = new_image(width, height, SCALE)
    painter.setPen(QPen(QColor(colors["border"]), 1))
    painter.setBrush(QColor(colors["bg"]))
    painter.drawRoundedRect(QRectF(0.5, 0.5, width - 1, height - 1), 24, 24)

    name_font = font(brand["fonts"]["ui"], 96, QFont.Weight.DemiBold)
    name_font.setLetterSpacing(QFont.SpacingType.PercentageSpacing, 98)
    tag_font = font(brand["fonts"]["mono"], 24, QFont.Weight.Normal)
    name, tag = QFontMetricsF(name_font), QFontMetricsF(tag_font)
    # Position by the visible ink, so the icon and text centre as one group.
    name_ink, tag_ink = name.tightBoundingRect(brand["name"]), tag.tightBoundingRect(brand["tagline"])
    text_width = max(name_ink.width(), tag_ink.width())
    left = (width - icon_size - gap - text_width) / 2
    if left < 48:
        sys.exit("The name or tagline is too wide for the banner")
    draw_icon(painter, ASSETS / brand["icon"], QRectF(left, (height - icon_size) / 2, icon_size, icon_size))

    text_left = left + icon_size + gap
    block = name.capHeight() + line_gap + tag.capHeight()
    name_y = (height - block) / 2 + name.capHeight()
    painter.setFont(name_font)
    painter.setPen(QColor(colors["text"]))
    painter.drawText(QPointF(text_left - name_ink.left(), name_y), brand["name"])
    painter.setFont(tag_font)
    painter.setPen(QColor(colors["text_secondary"]))
    painter.drawText(QPointF(text_left - tag_ink.left(), name_y + line_gap + tag.capHeight()), brand["tagline"])
    print(f"Banner fonts: {QFontInfo(name_font).family()}, {QFontInfo(tag_font).family()}")
    save(image, painter, ASSETS / "banner.png")


def make_social_card(brand):
    """The fixed GitHub card layout: everything stays at least 80 px inside each edge."""
    width, height, safe, icon_size, icon_top, gap = 1280, 640, 80, 168, 150, 40
    colors, fonts = brand["themes"]["dark"], brand["fonts"]
    image, painter = new_image(width, height)
    image.fill(QColor(colors["bg"]))

    name_font = font(fonts["ui"], 112, QFont.Weight.DemiBold)
    name_font.setLetterSpacing(QFont.SpacingType.PercentageSpacing, 98)
    name = QFontMetricsF(name_font)
    group = icon_size + gap + name.horizontalAdvance(brand["name"])
    if group > width - 2 * safe:
        sys.exit("The name is too wide for the social card")
    left = (width - group) / 2
    draw_icon(painter, ASSETS / brand["icon"], QRectF(left, icon_top, icon_size, icon_size))
    painter.setFont(name_font)
    painter.setPen(QColor(colors["text"]))
    # Pull the name left by its side bearing, so the gap to the icon looks even.
    x = left + icon_size + gap - name_font.pixelSize() * 0.035
    painter.drawText(QPointF(x, icon_top + icon_size / 2 + name.capHeight() / 2), brand["name"])

    for text, size, color, y in (
        (brand["tagline"], 34, colors["text_secondary"], 420),
        (brand["subline"], 24, colors["text_muted"], 476),
    ):
        line_font = font(fonts["mono"], size, QFont.Weight.Normal)
        line_width = QFontMetricsF(line_font).horizontalAdvance(text)
        if line_width > width - 2 * safe:
            sys.exit(f"Too wide for the social card: {text}")
        painter.setFont(line_font)
        painter.setPen(QColor(color))
        painter.drawText(QPointF((width - line_width) / 2, y), text)
    save(image, painter, ASSETS / "social-card.png")


def make_brand_board(brand):
    image = Board(brand, ASSETS).render()
    if not image.save(str(ASSETS / "brand-board.png")):
        sys.exit("Cannot write the brand board")
    print(f"Wrote assets/brand-board.png ({image.width()} x {image.height()} px)")


def make_site_copies(brand):
    """The website can only use files in docs/, so it has its own copies."""
    docs = ASSETS.parent / "docs"
    shutil.copyfile(ASSETS / brand["icon"], docs / "icon.svg")
    shutil.copyfile(ASSETS / "social-card.png", docs / "social-card.png")
    # iOS rounds the corners itself and shows transparency as black, so this one is a full square.
    image, painter = new_image(180, 180)
    draw_icon(painter, ASSETS / brand["icon"], QRectF(0, 0, 180, 180))
    painter.setCompositionMode(QPainter.CompositionMode.CompositionMode_DestinationOver)
    painter.fillRect(0, 0, 180, 180, QColor("#13857e"))
    save(image, painter, docs / "apple-touch-icon.png")
    print("Wrote docs/icon.svg and docs/social-card.png")


def main():
    app = QGuiApplication(sys.argv[:1])  # noqa: F841 - Qt needs an application object for fonts.
    brand = json.loads((ASSETS / "brand.json").read_text(encoding="utf-8"))
    make_icons(brand)
    make_banner(brand)
    make_social_card(brand)
    make_brand_board(brand)
    make_site_copies(brand)


if __name__ == "__main__":
    main()
