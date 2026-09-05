import json
import os
import pathlib
import sys
import zipfile
import pymupdf

MAX_ZIP_FILES = 1000
MAX_ZIP_SIZE = 500 * 1024 * 1024
SUPPORTED_EXTRACT = {".txt", ".md", ".csv", ".json", ".pdf", ".png", ".jpg", ".jpeg", ".webp"}


def inspect_pdf(file_path: pathlib.Path, work_dir: pathlib.Path):
    document = pymupdf.open(file_path)
    pages = []
    full_text = []
    for index, page in enumerate(document):
        text = page.get_text("text").strip()
        full_text.append(text)
        pages.append({"page": index + 1, "characters": len(text)})
    joined = "\n\n".join(item for item in full_text if item).strip()
    scan_images = []
    if len(joined) < max(80, len(document) * 30):
        for index, page in enumerate(document[: min(5, len(document))]):
            pixmap = page.get_pixmap(matrix=pymupdf.Matrix(1.35, 1.35), alpha=False)
            output = work_dir / f"pdf-page-{index + 1}.jpg"
            pixmap.save(output)
            scan_images.append(str(output))
    return {"kind": "pdf", "pageCount": len(document), "pages": pages, "text": joined[:250000], "scanned": bool(scan_images), "scanImages": scan_images}


def inspect_zip(file_path: pathlib.Path, work_dir: pathlib.Path):
    extract_dir = work_dir / "extracted"
    extract_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(file_path) as archive:
        entries = archive.infolist()
        if len(entries) > MAX_ZIP_FILES:
            raise ValueError(f"ZIP rejected: more than {MAX_ZIP_FILES} entries")
        total_size = sum(entry.file_size for entry in entries)
        if total_size > MAX_ZIP_SIZE:
            raise ValueError("ZIP rejected: uncompressed size exceeds 500MB")
        listed = []
        extracted = []
        root = extract_dir.resolve()
        for entry in entries:
            entry_path = pathlib.PurePosixPath(entry.filename)
            if entry.is_dir():
                continue
            if entry_path.is_absolute() or ".." in entry_path.parts:
                raise ValueError("ZIP rejected: unsafe traversal path")
            listed.append({"name": entry.filename, "size": entry.file_size, "extension": pathlib.Path(entry.filename).suffix.lower()})
            suffix = pathlib.Path(entry.filename).suffix.lower()
            if suffix in SUPPORTED_EXTRACT:
                target = (extract_dir / pathlib.Path(*entry_path.parts)).resolve()
                if root not in target.parents:
                    raise ValueError("ZIP rejected: unsafe extraction target")
                target.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(entry) as source, open(target, "wb") as destination:
                    destination.write(source.read())
                extracted.append(str(target))
        return {"kind": "zip", "fileCount": len(entries), "uncompressedBytes": total_size, "contents": listed, "supportedExtracted": extracted}


def main():
    payload = json.load(sys.stdin)
    file_path = pathlib.Path(payload["filePath"])
    work_dir = pathlib.Path(payload["workDir"])
    try:
        mode = payload.get("mode")
        result = inspect_pdf(file_path, work_dir) if mode == "pdf" else inspect_zip(file_path, work_dir)
        print(json.dumps({"ok": True, **result}, ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
