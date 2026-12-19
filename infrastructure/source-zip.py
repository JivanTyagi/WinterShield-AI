"""Build the small CloudShell upload from source files only."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

paths = {Path(name) for name in [
    "package.json", "package-lock.json", "backend/package.json", "frontend/package.json",
    "frontend/index.html", "frontend/vite.config.js", "vitest.config.mjs",
    "infrastructure/Makefile", "infrastructure/template.yaml", "amplify.yml",
]}
for folder in ["backend/src", "backend/scripts", "frontend/src", "frontend/public", "infrastructure", "tests"]:
    for path in Path(folder).rglob("*"):
        if path.suffix in {".js", ".jsx", ".mjs", ".css", ".svg"} and not path.is_symlink():
            paths.add(path)

with ZipFile("wintershield-source.zip", "w", ZIP_DEFLATED) as archive:
    for path in sorted(paths):
        if path.is_symlink() or any(part.startswith(".") for part in path.parts):
            raise ValueError("Unexpected source file")
        archive.write(path)
print("Prepared wintershield-source.zip with", len(paths), "files")
