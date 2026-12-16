#!/usr/bin/env python3
"""Launch Chromium with the Instagram Account Creator extension loaded."""

from __future__ import annotations

import argparse
from pathlib import Path

from playwright.sync_api import sync_playwright


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--extension",
        type=Path,
        default=Path(__file__).resolve().parent / "extracted",
        help="Path to the unpacked extension directory (default: ./extracted).",
    )
    parser.add_argument(
        "--profile",
        type=Path,
        default=Path(__file__).resolve().parent / ".playwright-profile",
        help="Persistent Chromium profile directory.",
    )
    parser.add_argument(
        "--url",
        default="https://www.instagram.com/",
        help="Page to open after launch.",
    )
    parser.add_argument(
        "--seconds",
        type=int,
        default=0,
        help="Close after N seconds instead of waiting for Enter.",
    )
    parser.add_argument(
        "--headless",
        action="store_true",
        help="Run headless. Chromium extensions may not load in headless mode.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    extension = args.extension.resolve()
    if not (extension / "manifest.json").is_file():
        raise SystemExit(f"Extension manifest not found: {extension / 'manifest.json'}")

    args.profile.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        context = p.chromium.launch_persistent_context(
            str(args.profile),
            headless=args.headless,
            args=[
                f"--disable-extensions-except={extension}",
                f"--load-extension={extension}",
                "--no-first-run",
                "--no-default-browser-check",
            ],
            viewport={"width": 1280, "height": 950},
        )
        page = context.pages[0] if context.pages else context.new_page()
        page.goto(args.url, wait_until="domcontentloaded")
        page.wait_for_timeout(2500)

        workers = context.service_workers
        print(f"Extension: {extension}")
        print(f"Service worker: {'loaded' if workers else 'not detected'}")
        print(f"Browser open at: {args.url}")
        print("Use the floating menu on the Instagram page.")

        if args.seconds:
            page.wait_for_timeout(args.seconds * 1000)
        elif args.headless:
            page.wait_for_timeout(60_000)
        else:
            input("Press Enter to close the browser...")

        context.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
