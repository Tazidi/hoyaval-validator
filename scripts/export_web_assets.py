# -*- coding: utf-8 -*-
"""
scripts/export_web_assets.py
============================
Mengonversi 951 citra target + 179 citra referensi Kamera Asli dari dataset lokal
menjadi aset statis WebP (max 920px, quality 78, auto EXIF-transpose, preservasi alpha PNG)
di dalam `public/images/`, sekaligus menghasilkan:
  - `public/data/manifest.json` (bersih tanpa path drive lokal E:\)
  - `api/_manifest_meta.json` (metadata ringkas untuk ekspor CSV di Vercel Serverless Function)
"""

import os
import json
import shutil
from PIL import Image, ImageOps

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_MANIFEST = os.path.join(ROOT_DIR, "data", "manifest.json")
PUBLIC_DIR = os.path.join(ROOT_DIR, "public")
PUBLIC_IMAGES_DIR = os.path.join(PUBLIC_DIR, "images")
PUBLIC_DATA_DIR = os.path.join(PUBLIC_DIR, "data")
API_DIR = os.path.join(ROOT_DIR, "api")

MAX_DIM = 920
WEBP_QUALITY = 78

os.makedirs(PUBLIC_IMAGES_DIR, exist_ok=True)
os.makedirs(PUBLIC_DATA_DIR, exist_ok=True)
os.makedirs(API_DIR, exist_ok=True)


def convert_to_webp(src_path: str, dst_path: str):
    os.makedirs(os.path.dirname(dst_path), exist_ok=True)
    with Image.open(src_path) as im:
        im = ImageOps.exif_transpose(im)
        has_alpha = im.mode in ("RGBA", "LA") or ("transparency" in im.info)
        if has_alpha:
            im = im.convert("RGBA")
        else:
            im = im.convert("RGB")
        im.thumbnail((MAX_DIM, MAX_DIM), Image.Resampling.LANCZOS)
        im.save(dst_path, format="WEBP", quality=WEBP_QUALITY, method=4)


def rel_to_webp_url(rel_path: str):
    sp, fn = rel_path.split("/", 1)
    stem, ext = os.path.splitext(fn)
    # Include short ext tag if collision could ever happen between foo.jpg and foo.png
    ext_tag = ext.lstrip(".").lower()
    webp_name = f"{stem}__{ext_tag}.webp"
    return f"/images/{sp}/{webp_name}", os.path.join(PUBLIC_IMAGES_DIR, sp, webp_name)


def main():
    with open(SRC_MANIFEST, "r", encoding="utf-8") as f:
        manifest = json.load(f)

    dataset_dir = manifest["dataset_dir"]
    needed = set()

    # Collect all target items
    for it in manifest["items"]:
        needed.add(it["rel_path"])

    # Collect all reference items
    for sp, refs in manifest["references"].items():
        for r in refs:
            needed.add(r["rel_path"])

    # Collect sample paths on species list
    for sp in manifest["species"]:
        if sp.get("sample_rel_path"):
            needed.add(sp["sample_rel_path"])

    print(f"Total unique images to export to WebP: {len(needed)}")

    url_map = {}
    total_bytes = 0
    converted = 0
    skipped = 0
    errors = []

    for rel in sorted(needed):
        sp, fn = rel.split("/", 1)
        src_path = os.path.join(dataset_dir, sp, fn)
        web_url, dst_path = rel_to_webp_url(rel)
        url_map[rel] = web_url
        if not os.path.isfile(src_path):
            errors.append(f"Missing: {src_path}")
            continue
        try:
            if not os.path.isfile(dst_path):
                convert_to_webp(src_path, dst_path)
                converted += 1
            else:
                skipped += 1
            total_bytes += os.path.getsize(dst_path)
        except Exception as e:
            errors.append(f"Error {rel}: {e}")

    # Build sanitized public manifest (NO local E:\ dataset_dir!)
    pub_manifest = {
        "total_dataset_images": manifest["total_dataset_images"],
        "excluded_camera_asli": manifest["excluded_camera_asli"],
        "excluded_dataset_640": manifest["excluded_dataset_640"],
        "total_to_validate": manifest["total_to_validate"],
        "species_count": manifest["species_count"],
        "category_counts": manifest["category_counts"],
        "species": [],
        "references": {},
        "items": [],
    }

    for sp in manifest["species"]:
        sp_copy = dict(sp)
        if sp_copy.get("sample_rel_path"):
            sp_copy["sample_web_url"] = url_map.get(sp_copy["sample_rel_path"], "")
        pub_manifest["species"].append(sp_copy)

    for sp, refs in manifest["references"].items():
        pub_manifest["references"][sp] = [
            {**r, "web_url": url_map.get(r["rel_path"], "")} for r in refs
        ]

    slim_meta = []
    for it in manifest["items"]:
        it_copy = dict(it)
        it_copy["web_url"] = url_map.get(it["rel_path"], "")
        pub_manifest["items"].append(it_copy)
        slim_meta.append({
            "id": it["id"],
            "species": it["species"],
            "species_display": it["species_display"],
            "filename": it["filename"],
            "plant_part": it["plant_part"],
            "background_type": it["background_type"],
            "category_code": it["category_code"],
            "category_label": it["category_label"],
            "width": it["width"],
            "height": it["height"],
            "format": it["format"],
        })

    pub_manifest_path = os.path.join(PUBLIC_DATA_DIR, "manifest.json")
    with open(pub_manifest_path, "w", encoding="utf-8") as f:
        json.dump(pub_manifest, f, separators=(",", ":"), ensure_ascii=False)

    slim_meta_path = os.path.join(API_DIR, "_manifest_meta.json")
    with open(slim_meta_path, "w", encoding="utf-8") as f:
        json.dump(slim_meta, f, separators=(",", ":"), ensure_ascii=False)

    print(f"Done! Converted={converted}, Cached={skipped}, Errors={len(errors)}")
    print(f"Total WebP size    : {total_bytes / (1024*1024):.2f} MB ({len(needed)} files)")
    print(f"Public manifest    : {os.path.getsize(pub_manifest_path)/1024:.1f} KB -> {pub_manifest_path}")
    print(f"API slim metadata  : {os.path.getsize(slim_meta_path)/1024:.1f} KB -> {slim_meta_path}")
    if errors:
        print("Errors:", errors[:10])


if __name__ == "__main__":
    main()
