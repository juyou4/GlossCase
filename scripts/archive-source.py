"""Create a portable source ZIP. Include only tracked project files. Local documents stay out of the archive."""
import json
from pathlib import Path
import subprocess
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo

root = Path(__file__).resolve().parent.parent
version = json.loads((root / "package.json").read_text(encoding="utf8"))["version"]
dest = root / "out" / f"GlossCase-{version}-source.zip"
dest.parent.mkdir(exist_ok=True)
paths = subprocess.check_output(
    ["git", "ls-files", "--cached", "-z"], cwd=root
).decode().split("\0")
roots = {
    "extension", "src", "src-tauri", "public", "crates", "scripts", "tests", "artwork", "docs", ".gitignore", ".gitattributes",
    ".prettierignore", ".prettierrc.json", "Cargo.toml", "Cargo.lock", "package.json", "package-lock.json",
    "vite.config.ts", "tsconfig.json", "playwright.config.ts", "index.html", "README.md", "DESIGN.md",
}
with ZipFile(dest, "w", compression=ZIP_DEFLATED, compresslevel=8) as z:
    for path in sorted(set(paths)):
        if not path or path.split("/")[0] not in roots:
            continue
        source = root / path
        if (source.is_symlink() or not source.is_file() or not source.resolve().is_relative_to(root)
                or source.suffix.lower() in {".exe", ".dll", ".sqlite3", ".db", ".log", ".env"}):
            raise ValueError(path)
        data = source.read_bytes()
        if path.endswith(".command"):
            data = data.replace(b"\r\n", b"\n")
        entry = ZipInfo("GlossCase/" + path)
        entry.create_system = 3
        entry.external_attr = (0o100755 if path.endswith(".command") else 0o100644) << 16
        z.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=8)
with ZipFile(dest) as z:
    assert z.testzip() is None
    assert z.getinfo("GlossCase/scripts/build-macos.command").external_attr >> 16 == 0o100755
    for required in ["package-lock.json", "Cargo.lock", "src-tauri/icons/icon.icns",
                     "src/data/sources.opml", "src/motion/spring.js", "README.md",
                     "src/Topbar.tsx", "src/ThemePicker.tsx", "src/palettes.css", "src/motion/Surfaces.tsx", "src/motion/FolderDrop.ts",
                     "src/FolderShelf.tsx", "src/folders.css", "src/motion/folderMotion.ts",
                     "src/motion/drop.css", "tests/folders.spec.ts", "tests/fixture.ts",
                     "docs/x-extension.md", "docs/screens/library.png", "docs/screens/folders.png",
                     "extension/manifest.json", "extension/content.js", "extension/worker.js", "extension/shared.js",
                     "extension/popup.js", "extension/popup.html", "extension/popup.css", "extension/mark.png",
                     "crates/library/src/browser.rs", "crates/library/src/browser/setup.rs", "crates/library/src/x_host.rs",
                     "tests/x-browser.mjs", "tests/x.test.ts", "tests/x-settings.spec.ts", "src/XExtension.tsx", "src/x-extension.css",
                     "tests/queue.spec.ts",
                     "src/ListDivider.tsx", "src/readingPosition.ts", "tests/layout.spec.ts",
                     "src-tauri/tauri.windows.conf.json", "src-tauri/tauri.macos.conf.json",
                     "artwork/GlossCase.png", "public/mark.png", "src-tauri/icons/icon.ico", "scripts/brand.mjs",
                     "src/icons/gc-sidebar.svg", "src/icons/gc-folders.svg", "src/icons/gc-read.svg",
                     "src/icons/gc-notes.svg", "src/icons/gc-palette.svg", "tests/appearance.spec.ts",
                     "DESIGN.md", "docs/design-review.md",
                     "public/covers/score-0.webp", "public/covers/lake-0.webp"]:
        z.getinfo("GlossCase/" + required)
    print(dest, len(z.infolist()), "files verified")
