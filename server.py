# -*- coding: utf-8 -*-
"""
server.py
=========
Web server lokal untuk pengembangan & penggunaan offline HoyaVal.
Menyajikan folder `public/` (termasuk aset WebP di `public/images/` dan manifest statis
`public/data/manifest.json`) dengan penyimpanan lokal `data/validations.json` & auto-CSV.

Untuk hosting produksi online, gunakan Vercel (`vercel.json` + `api/index.js`) + Supabase (`supabase/schema.sql`).
"""

import os
import io
import csv
import json
import argparse
import threading
import urllib.parse
from datetime import datetime
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PUBLIC_DIR = os.path.join(BASE_DIR, "public")
DATA_DIR = os.path.join(BASE_DIR, "data")
PUBLIC_MANIFEST = os.path.join(PUBLIC_DIR, "data", "manifest.json")
VALIDATIONS_PATH = os.path.join(DATA_DIR, "validations.json")
AUTO_CSV_PATH = os.path.join(DATA_DIR, "hasil_validasi_hoya.csv")

os.makedirs(DATA_DIR, exist_ok=True)

_lock = threading.Lock()
_manifest_cache = None
_items_by_id = {}

CAT4_LABELS = {
    ("bunga", "blank"): "Bunga Blank",
    ("bunga", "natural"): "Bunga Natural",
    ("daun", "blank"): "Daun Blank",
    ("daun", "natural"): "Daun Natural",
}


def load_manifest():
    global _manifest_cache, _items_by_id
    if not os.path.exists(PUBLIC_MANIFEST):
        raise FileNotFoundError(
            f"Manifest publik tidak ditemukan: {PUBLIC_MANIFEST}. Jalankan scripts/export_web_assets.py."
        )
    with open(PUBLIC_MANIFEST, "r", encoding="utf-8") as f:
        _manifest_cache = json.load(f)
    _items_by_id = {it["id"]: it for it in _manifest_cache.get("items", [])}
    return _manifest_cache


def load_validations():
    if not os.path.exists(VALIDATIONS_PATH):
        return {"validator_name": "", "records": {}, "group_notes": {}, "storage": "local"}
    try:
        with open(VALIDATIONS_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
            if not isinstance(data, dict):
                return {"validator_name": "", "records": {}, "group_notes": {}, "storage": "local"}
            data.setdefault("validator_name", "")
            data.setdefault("records", {})
            data.setdefault("group_notes", {})
            data["storage"] = "local"
            return data
    except Exception:
        return {"validator_name": "", "records": {}, "group_notes": {}, "storage": "local"}


def save_validations_locked(data):
    tmp = VALIDATIONS_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    os.replace(tmp, VALIDATIONS_PATH)
    csv_bytes = build_export_csv_bytes(data)
    tmp_csv = AUTO_CSV_PATH + ".tmp"
    with open(tmp_csv, "wb") as f:
        f.write(csv_bytes)
    os.replace(tmp_csv, AUTO_CSV_PATH)


def build_export_csv_bytes(val_data):
    buf = io.StringIO()
    fieldnames = [
        "id",
        "spesies_awal",
        "nama_ilmiah_awal",
        "grup_kategori",
        "nomor_di_grup",
        "nama_file",
        "bagian_tanaman",
        "latar_belakang",
        "kategori_sumber",
        "label_sumber",
        "resolusi",
        "format_asli",
        "status_validasi",
        "spesies_benar",
        "catatan_validator",
        "catatan_grup",
        "nama_validator",
        "waktu_validasi",
    ]
    writer = csv.DictWriter(buf, fieldnames=fieldnames)
    writer.writeheader()
    records = val_data.get("records", {})
    group_notes = val_data.get("group_notes", {})

    group_counters = {}
    for it in _manifest_cache.get("items", []):
        gkey = f"{it['species']}::{it['plant_part']}_{it['background_type']}"
        group_counters[gkey] = group_counters.get(gkey, 0) + 1
        gnum = group_counters[gkey]
        glabel = CAT4_LABELS.get((it["plant_part"], it["background_type"]), f"{it['plant_part']}_{it['background_type']}")

        rec = records.get(it["id"])
        status_raw = rec.get("status", "") if rec else ""
        if status_raw == "benar":
            status_id = "Benar"
            sp_benar = it["species_display"]
        elif status_raw == "spesies_lain":
            status_id = "Spesies Lain"
            sp_benar = rec.get("correct_species", "")
        else:
            status_id = "Belum Divalidasi"
            sp_benar = ""

        gnote_obj = group_notes.get(gkey) or {}
        writer.writerow({
            "id": it["id"],
            "spesies_awal": it["species"],
            "nama_ilmiah_awal": it["species_display"],
            "grup_kategori": glabel,
            "nomor_di_grup": gnum,
            "nama_file": it["filename"],
            "bagian_tanaman": it["plant_part"],
            "latar_belakang": it["background_type"],
            "kategori_sumber": it["category_code"],
            "label_sumber": it["category_label"],
            "resolusi": f"{it['width']}x{it['height']}",
            "format_asli": it["format"],
            "status_validasi": status_id,
            "spesies_benar": sp_benar,
            "catatan_validator": rec.get("note", "") if rec else "",
            "catatan_grup": gnote_obj.get("note", ""),
            "nama_validator": rec.get("validator", "") if rec else "",
            "waktu_validasi": rec.get("updated_at", "") if rec else "",
        })
    return buf.getvalue().encode("utf-8-sig")


def safe_public_path(url_path: str):
    rel = urllib.parse.unquote(url_path).lstrip("/")
    if not rel:
        rel = "index.html"
    pub_real = os.path.realpath(PUBLIC_DIR)
    target = os.path.realpath(os.path.join(pub_real, *rel.split("/")))
    if not target.startswith(pub_real + os.sep) and target != pub_real:
        return None
    if not os.path.isfile(target):
        return None
    return target


def mime_for_path(fp: str):
    ext = os.path.splitext(fp)[1].lower()
    return {
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".webp": "image/webp",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".svg": "image/svg+xml",
    }.get(ext, "application/octet-stream")


class HoyaValidatorHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):
        if args and len(args) >= 2 and str(args[1]).startswith(("4", "5")):
            super().log_message(format, *args)

    def send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def send_bytes(self, data, content_type, status=200, cache_max_age=0, extra_headers=None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", f"public, max-age={cache_max_age}" if cache_max_age > 0 else "no-store")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def read_json_body(self):
        length = int(self.headers.get("Content-Length", "0") or "0")
        raw = self.rfile.read(length) if length > 0 else b"{}"
        return json.loads(raw.decode("utf-8"))

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            return self.send_json({"ok": True, "storage": "local", "total_items": _manifest_cache["total_to_validate"]})

        if path == "/api/manifest":
            return self.send_json(_manifest_cache)

        if path == "/api/validations":
            with _lock:
                data = load_validations()
            return self.send_json(data)

        if path == "/api/export.csv":
            with _lock:
                data = load_validations()
            csv_bytes = build_export_csv_bytes(data)
            ts = datetime.now().strftime("%Y%m%d_%H%M%S")
            return self.send_bytes(
                csv_bytes,
                "text/csv; charset=utf-8",
                extra_headers={"Content-Disposition": f'attachment; filename="hasil_validasi_hoya_{ts}.csv"'},
            )

        if path == "/api/export.json":
            with _lock:
                data = load_validations()
            payload = {
                "exported_at": datetime.now().isoformat(timespec="seconds"),
                "storage": "local",
                "validator_name": data.get("validator_name", ""),
                "summary": {
                    "total_to_validate": _manifest_cache["total_to_validate"],
                    "validated": len(data.get("records", {})),
                    "benar": sum(1 for r in data.get("records", {}).values() if r.get("status") == "benar"),
                    "spesies_lain": sum(1 for r in data.get("records", {}).values() if r.get("status") == "spesies_lain"),
                },
                "group_notes": data.get("group_notes", {}),
                "records": data.get("records", {}),
            }
            ts = datetime.now().strftime("%Y%m%d_%H%M%S")
            raw = json.dumps(payload, indent=2, ensure_ascii=False).encode("utf-8")
            return self.send_bytes(
                raw,
                "application/json; charset=utf-8",
                extra_headers={"Content-Disposition": f'attachment; filename="hasil_validasi_hoya_{ts}.json"'},
            )

        # Serve static files from public/
        fp = safe_public_path(path)
        if fp:
            with open(fp, "rb") as f:
                raw = f.read()
            age = 86400 if path.startswith("/images/") else 0
            return self.send_bytes(raw, mime_for_path(fp), cache_max_age=age)

        return self.send_json({"error": "Not found"}, 404)

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        try:
            body = self.read_json_body()
        except Exception as e:
            return self.send_json({"error": f"Invalid JSON: {e}"}, 400)

        if path == "/api/validate":
            item_id = (body.get("id") or "").strip()
            status = (body.get("status") or "").strip()
            correct_species = (body.get("correct_species") or "").strip()
            note = (body.get("note") or "").strip()
            validator = (body.get("validator") or "").strip() or "Validator"

            if item_id not in _items_by_id:
                return self.send_json({"error": "Item ID tidak dikenal"}, 400)
            if status not in ("benar", "spesies_lain"):
                return self.send_json({"error": "Status harus 'benar' atau 'spesies_lain'"}, 400)
            if status == "spesies_lain" and not correct_species:
                return self.send_json({"error": "Mohon ketik nama spesies yang benar"}, 400)

            rec = {
                "status": status,
                "correct_species": _items_by_id[item_id]["species_display"] if status == "benar" else correct_species,
                "note": note,
                "validator": validator,
                "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S WIB"),
            }
            with _lock:
                data = load_validations()
                if body.get("validator"):
                    data["validator_name"] = (body.get("validator") or "").strip()
                data["records"][item_id] = rec
                save_validations_locked(data)
            return self.send_json({"ok": True, "id": item_id, "record": rec})

        if path == "/api/validate/batch":
            items = body.get("items") or []
            group_key = (body.get("group_key") or "").strip()
            group_note = (body.get("group_note") or "").strip()
            quick_text = (body.get("quick_text") or "").strip()
            validator = (body.get("validator") or "").strip() or "Validator"

            if not isinstance(items, list) or len(items) == 0:
                return self.send_json({"error": "Daftar citra grup kosong"}, 400)

            now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S WIB")
            saved_records = {}
            for entry in items:
                item_id = (entry.get("id") or "").strip()
                status = (entry.get("status") or "").strip()
                correct_species = (entry.get("correct_species") or "").strip()
                note = (entry.get("note") or "").strip()
                if item_id not in _items_by_id:
                    return self.send_json({"error": f"Item ID tidak dikenal: {item_id}"}, 400)
                if status not in ("benar", "spesies_lain"):
                    return self.send_json({"error": f"Status tidak valid untuk {item_id}"}, 400)
                if status == "spesies_lain" and not correct_species:
                    return self.send_json({"error": f"Spesies benar belum diisi untuk {item_id}"}, 400)

                saved_records[item_id] = {
                    "status": status,
                    "correct_species": _items_by_id[item_id]["species_display"] if status == "benar" else correct_species,
                    "note": note,
                    "validator": validator,
                    "updated_at": now_str,
                    "group_key": group_key,
                }

            with _lock:
                data = load_validations()
                if body.get("validator"):
                    data["validator_name"] = (body.get("validator") or "").strip()
                data["records"].update(saved_records)
                if group_key:
                    data["group_notes"][group_key] = {
                        "note": group_note,
                        "quick_text": quick_text,
                        "validator": validator,
                        "updated_at": now_str,
                    }
                save_validations_locked(data)

            return self.send_json({
                "ok": True,
                "saved_count": len(saved_records),
                "records": saved_records,
                "group_note_obj": data["group_notes"].get(group_key) if group_key else None,
            })

        if path == "/api/validate/batch_delete":
            ids = body.get("ids") or []
            group_key = (body.get("group_key") or "").strip()
            with _lock:
                data = load_validations()
                removed = 0
                for item_id in ids:
                    if item_id in data["records"]:
                        del data["records"][item_id]
                        removed += 1
                if group_key and group_key in data["group_notes"]:
                    del data["group_notes"][group_key]
                save_validations_locked(data)
            return self.send_json({"ok": True, "removed": removed})

        if path == "/api/validate/delete":
            item_id = (body.get("id") or "").strip()
            with _lock:
                data = load_validations()
                existed = item_id in data["records"]
                data["records"].pop(item_id, None)
                save_validations_locked(data)
            return self.send_json({"ok": True, "deleted": existed})

        if path == "/api/settings":
            validator = (body.get("validator_name") or "").strip()
            with _lock:
                data = load_validations()
                data["validator_name"] = validator
                save_validations_locked(data)
            return self.send_json({"ok": True, "validator_name": validator})

        return self.send_json({"error": "Not found"}, 404)


def main():
    parser = argparse.ArgumentParser(description="HoyaVal - Server Lokal Preview")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()

    load_manifest()
    server = ThreadingHTTPServer((args.host, args.port), HoyaValidatorHandler)
    print(f"HoyaVal Local Preview aktif di http://{args.host}:{args.port}")
    print(f"Target: {_manifest_cache['total_to_validate']} citra ({_manifest_cache['species_count']} spesies)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()


if __name__ == "__main__":
    main()
