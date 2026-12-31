// Single Vercel Serverless Function handling all /api/* endpoints for HoyaVal.
// Stores validation results directly into a dedicated branch (`validation-data`)
// of your GitHub repository via GitHub Contents REST API — zero Supabase/database needed!

const manifestItems = require("./_manifest_meta.json");

const ITEMS_BY_ID = new Map();
const GROUP_META_BY_ID = new Map();

const CAT4_LABELS = {
  bunga_blank: "Bunga Blank",
  bunga_natural: "Bunga Natural",
  daun_blank: "Daun Blank",
  daun_natural: "Daun Natural",
};

(() => {
  const counters = new Map();
  for (const it of manifestItems) {
    ITEMS_BY_ID.set(it.id, it);
    const cat4 = `${it.plant_part}_${it.background_type}`;
    const gkey = `${it.species}::${cat4}`;
    const num = (counters.get(gkey) || 0) + 1;
    counters.set(gkey, num);
    GROUP_META_BY_ID.set(it.id, {
      group_key: gkey,
      group_label: CAT4_LABELS[cat4] || cat4,
      group_num: num,
    });
  }
})();

const JSON_FILE_PATH = "validations.json";
const CSV_FILE_PATH = "hasil_validasi_hoya.csv";

function getGitHubConfig() {
  const repo = (process.env.GITHUB_REPO || "").trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/^\/+|\/+$/g, "");
  const token = (process.env.GITHUB_TOKEN || "").trim();
  const branch = (process.env.GITHUB_BRANCH || "validation-data").trim();
  const configured = Boolean(repo && repo.includes("/") && token);
  return { repo, token, branch, configured };
}

function formatWib(isoOrStr) {
  if (!isoOrStr) return "";
  try {
    const d = new Date(isoOrStr);
    if (Number.isNaN(d.getTime())) return String(isoOrStr);
    const parts = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(d);
    return `${parts} WIB`;
  } catch {
    return String(isoOrStr);
  }
}

async function ghFetch(path, options = {}) {
  const { token, configured } = getGitHubConfig();
  if (!configured) {
    const err = new Error("GITHUB_REPO atau GITHUB_TOKEN belum diatur di Environment Variables Vercel.");
    err.statusCode = 503;
    throw err;
  }

  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "HoyaVal-Vercel-App",
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`https://api.github.com${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });

  const text = await res.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!res.ok) {
    if (options.allow404 && res.status === 404) {
      return { notFound: true, status: 404, data: parsed };
    }
    const msg =
      (parsed && typeof parsed === "object" && parsed.message) ||
      `GitHub API HTTP ${res.status}`;
    const err = new Error(msg);
    err.statusCode = res.status;
    throw err;
  }

  return { notFound: false, status: res.status, data: parsed };
}

async function ensureDataBranchExists() {
  const { repo, branch } = getGitHubConfig();
  const check = await ghFetch(`/repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`, {
    allow404: true,
  });
  if (!check.notFound) return;

  // Fetch default branch (usually main) HEAD sha and create `validation-data` branch from it
  const repoInfo = await ghFetch(`/repos/${repo}`);
  const defaultBranch = repoInfo.data.default_branch || "main";
  const baseRef = await ghFetch(`/repos/${repo}/git/ref/heads/${encodeURIComponent(defaultBranch)}`);
  const baseSha = baseRef.data.object.sha;

  try {
    await ghFetch(`/repos/${repo}/git/refs`, {
      method: "POST",
      body: { ref: `refs/heads/${branch}`, sha: baseSha },
    });
  } catch (e) {
    // Ignore 422 if another concurrent request just created the branch
    if (e.statusCode !== 422) throw e;
  }
}

async function readGitHubFile(filePath) {
  const { repo, branch } = getGitHubConfig();
  const res = await ghFetch(
    `/repos/${repo}/contents/${filePath}?ref=${encodeURIComponent(branch)}`,
    { allow404: true }
  );
  if (res.notFound || !res.data || !res.data.content) {
    return { exists: false, sha: null, text: "" };
  }
  const text = Buffer.from(res.data.content, "base64").toString("utf-8");
  return { exists: true, sha: res.data.sha, text };
}

async function putGitHubFile(filePath, contentUtf8, message, sha) {
  const { repo, branch } = getGitHubConfig();
  const body = {
    message,
    content: Buffer.from(contentUtf8, "utf-8").toString("base64"),
    branch,
    ...(sha ? { sha } : {}),
  };
  return ghFetch(`/repos/${repo}/contents/${filePath}`, {
    method: "PUT",
    body,
  });
}

async function loadValidationsFromGitHub() {
  const file = await readGitHubFile(JSON_FILE_PATH);
  if (!file.exists) {
    return {
      sha: null,
      data: { validator_name: "", records: {}, group_notes: {}, storage: "github" },
    };
  }
  try {
    const parsed = JSON.parse(file.text);
    const data = {
      validator_name: parsed.validator_name || "",
      records: parsed.records && typeof parsed.records === "object" ? parsed.records : {},
      group_notes: parsed.group_notes && typeof parsed.group_notes === "object" ? parsed.group_notes : {},
      storage: "github",
    };
    return { sha: file.sha, data };
  } catch {
    return {
      sha: file.sha,
      data: { validator_name: "", records: {}, group_notes: {}, storage: "github" },
    };
  }
}

function csvEscape(v) {
  const s = String(v ?? "");
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function buildCsvString(valData) {
  const headers = [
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
  ];

  const lines = [headers.join(",")];
  const records = valData.records || {};
  const groupNotes = valData.group_notes || {};

  for (const it of manifestItems) {
    const gm = GROUP_META_BY_ID.get(it.id) || { group_key: "", group_label: "", group_num: 0 };
    const rec = records[it.id];
    let statusId = "Belum Divalidasi";
    let spBenar = "";
    if (rec && rec.status === "benar") {
      statusId = "Benar";
      spBenar = it.species_display;
    } else if (rec && rec.status === "spesies_lain") {
      statusId = "Spesies Lain";
      spBenar = rec.correct_species || "";
    }
    const gnoteObj = groupNotes[gm.group_key] || {};

    const row = [
      it.id,
      it.species,
      it.species_display,
      gm.group_label,
      gm.group_num,
      it.filename,
      it.plant_part,
      it.background_type,
      it.category_code,
      it.category_label,
      `${it.width}x${it.height}`,
      it.format,
      statusId,
      spBenar,
      rec ? rec.note || "" : "",
      gnoteObj.note || "",
      rec ? rec.validator || "" : "",
      rec ? rec.updated_at || "" : "",
    ];
    lines.push(row.map(csvEscape).join(","));
  }

  return "\uFEFF" + lines.join("\r\n");
}

/**
 * Atomic read-modify-write to GitHub `validation-data` branch with retry on 409 conflict.
 * Also mirrors the latest Excel-ready CSV (`hasil_validasi_hoya.csv`) onto the same branch
 * so the admin can view or download it directly from GitHub anytime!
 */
async function mutateValidationsInGitHub(mutatorFn, commitMessage) {
  await ensureDataBranchExists();

  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const { sha, data } = await loadValidationsFromGitHub();
    const result = mutatorFn(data);
    const jsonText = JSON.stringify(
      {
        validator_name: data.validator_name || "",
        records: data.records || {},
        group_notes: data.group_notes || {},
      },
      null,
      2
    );

    try {
      await putGitHubFile(JSON_FILE_PATH, jsonText, commitMessage, sha);
      // Best-effort sync CSV copy to the same data branch so admin sees live CSV on GitHub
      try {
        const csvExisting = await readGitHubFile(CSV_FILE_PATH);
        const csvText = buildCsvString(data);
        await putGitHubFile(CSV_FILE_PATH, csvText, `Sync CSV: ${commitMessage}`, csvExisting.sha);
      } catch (csvErr) {
        console.warn("[HoyaVal CSV mirror warning]", csvErr.message);
      }
      return { data, result };
    } catch (e) {
      lastErr = e;
      if (e.statusCode === 409 && attempt < 2) {
        continue; // Retry with freshly fetched SHA
      }
      throw e;
    }
  }
  throw lastErr;
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

async function readJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "object") return req.body;
    if (typeof req.body === "string") return req.body ? JSON.parse(req.body) : {};
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf-8").trim();
  return raw ? JSON.parse(raw) : {};
}

function getRoutePath(req) {
  const u = new URL(req.url, "http://localhost");
  const qp = u.searchParams.get("__path");
  if (qp !== null) {
    return qp.replace(/^\/+|\/+$/g, "");
  }
  return u.pathname.replace(/^\/api\/?/, "").replace(/\/+$/, "");
}

module.exports = async function handler(req, res) {
  const route = getRoutePath(req);
  const method = (req.method || "GET").toUpperCase();

  try {
    // GET /api/health
    if (method === "GET" && route === "health") {
      const cfg = getGitHubConfig();
      if (!cfg.configured) {
        return sendJson(res, 200, {
          ok: false,
          storage: "unconfigured",
          total_items: manifestItems.length,
          message: "GITHUB_REPO dan GITHUB_TOKEN belum diatur di Environment Variables Vercel.",
        });
      }
      try {
        const info = await ghFetch(`/repos/${cfg.repo}`);
        const canPush = Boolean(info.data && info.data.permissions && info.data.permissions.push);
        if (!canPush) {
          return sendJson(res, 200, {
            ok: false,
            storage: "github_error",
            total_items: manifestItems.length,
            message: "GITHUB_TOKEN belum punya izin tulis (Contents: Read and write) ke repository.",
          });
        }
        return sendJson(res, 200, {
          ok: true,
          storage: "github",
          repo: cfg.repo,
          branch: cfg.branch,
          total_items: manifestItems.length,
        });
      } catch (e) {
        return sendJson(res, 200, {
          ok: false,
          storage: "github_error",
          total_items: manifestItems.length,
          message: `Gagal terhubung ke GitHub (${cfg.repo}): ${e.message}`,
        });
      }
    }

    // GET /api/validations
    if (method === "GET" && route === "validations") {
      const { data } = await loadValidationsFromGitHub();
      return sendJson(res, 200, data);
    }

    // GET /api/export.csv
    if (method === "GET" && route === "export.csv") {
      const { data } = await loadValidationsFromGitHub();
      const csv = buildCsvString(data);
      const ts = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Disposition", `attachment; filename="hasil_validasi_hoya_${ts}.csv"`);
      return res.end(Buffer.from(csv, "utf-8"));
    }

    // GET /api/export.json
    if (method === "GET" && route === "export.json") {
      const { data } = await loadValidationsFromGitHub();
      const allRecs = Object.values(data.records || {});
      const payload = {
        exported_at: formatWib(new Date().toISOString()),
        storage: "github",
        validator_name: data.validator_name || "",
        summary: {
          total_to_validate: manifestItems.length,
          validated: allRecs.length,
          benar: allRecs.filter((r) => r.status === "benar").length,
          spesies_lain: allRecs.filter((r) => r.status === "spesies_lain").length,
        },
        group_notes: data.group_notes || {},
        records: data.records || {},
      };
      const ts = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Disposition", `attachment; filename="hasil_validasi_hoya_${ts}.json"`);
      return res.end(JSON.stringify(payload, null, 2));
    }

    // POST /api/validate
    if (method === "POST" && route === "validate") {
      const body = await readJsonBody(req);
      const itemId = String(body.id || "").trim();
      const status = String(body.status || "").trim();
      const correctSpecies = String(body.correct_species || "").trim();
      const note = String(body.note || "").trim();
      const validator = String(body.validator || "").trim() || "Validator";

      const meta = ITEMS_BY_ID.get(itemId);
      if (!meta) return sendJson(res, 400, { error: "Item ID tidak dikenal" });
      if (status !== "benar" && status !== "spesies_lain") {
        return sendJson(res, 400, { error: "Status harus 'benar' atau 'spesies_lain'" });
      }
      if (status === "spesies_lain" && !correctSpecies) {
        return sendJson(res, 400, { error: "Mohon ketik nama spesies yang benar" });
      }

      const gm = GROUP_META_BY_ID.get(itemId) || { group_key: "" };
      const nowWib = formatWib(new Date().toISOString());
      const rec = {
        status,
        correct_species: status === "benar" ? meta.species_display : correctSpecies,
        note,
        validator,
        updated_at: nowWib,
        group_key: gm.group_key,
      };

      await mutateValidationsInGitHub((data) => {
        if (body.validator && String(body.validator).trim()) {
          data.validator_name = validator;
        }
        data.records[itemId] = rec;
      }, `Validasi ${itemId} (${status}) oleh ${validator}`);

      return sendJson(res, 200, { ok: true, id: itemId, record: rec });
    }

    // POST /api/validate/batch
    if (method === "POST" && route === "validate/batch") {
      const body = await readJsonBody(req);
      const items = Array.isArray(body.items) ? body.items : [];
      const groupKey = String(body.group_key || "").trim();
      const groupNote = String(body.group_note || "").trim();
      const quickText = String(body.quick_text || "").trim();
      const validator = String(body.validator || "").trim() || "Validator";

      if (items.length === 0) {
        return sendJson(res, 400, { error: "Daftar citra grup kosong" });
      }

      const nowWib = formatWib(new Date().toISOString());
      const savedRecords = {};

      for (const entry of items) {
        const itemId = String(entry.id || "").trim();
        const status = String(entry.status || "").trim();
        const correctSpecies = String(entry.correct_species || "").trim();
        const note = String(entry.note || "").trim();

        const meta = ITEMS_BY_ID.get(itemId);
        if (!meta) return sendJson(res, 400, { error: `Item ID tidak dikenal: ${itemId}` });
        if (status !== "benar" && status !== "spesies_lain") {
          return sendJson(res, 400, { error: `Status tidak valid untuk ${itemId}` });
        }
        if (status === "spesies_lain" && !correctSpecies) {
          return sendJson(res, 400, { error: `Spesies benar belum diisi untuk ${itemId}` });
        }

        const gm = GROUP_META_BY_ID.get(itemId) || { group_key: groupKey };
        savedRecords[itemId] = {
          status,
          correct_species: status === "benar" ? meta.species_display : correctSpecies,
          note,
          validator,
          updated_at: nowWib,
          group_key: groupKey || gm.group_key,
        };
      }

      const groupNoteObj = groupKey
        ? { note: groupNote, quick_text: quickText, validator, updated_at: nowWib }
        : null;

      await mutateValidationsInGitHub((data) => {
        if (body.validator && String(body.validator).trim()) {
          data.validator_name = validator;
        }
        Object.assign(data.records, savedRecords);
        if (groupKey && groupNoteObj) {
          data.group_notes[groupKey] = groupNoteObj;
        }
      }, `Validasi grup ${groupKey || "batch"} (${items.length} foto) oleh ${validator}`);

      return sendJson(res, 200, {
        ok: true,
        saved_count: items.length,
        records: savedRecords,
        group_note_obj: groupNoteObj,
      });
    }

    // POST /api/validate/delete
    if (method === "POST" && route === "validate/delete") {
      const body = await readJsonBody(req);
      const itemId = String(body.id || "").trim();
      if (!itemId) return sendJson(res, 400, { error: "id diperlukan" });

      await mutateValidationsInGitHub((data) => {
        delete data.records[itemId];
      }, `Reset validasi ${itemId}`);

      return sendJson(res, 200, { ok: true, deleted: true });
    }

    // POST /api/validate/batch_delete
    if (method === "POST" && route === "validate/batch_delete") {
      const body = await readJsonBody(req);
      const ids = Array.isArray(body.ids) ? body.ids.map((x) => String(x || "").trim()).filter(Boolean) : [];
      const groupKey = String(body.group_key || "").trim();

      await mutateValidationsInGitHub((data) => {
        for (const id of ids) delete data.records[id];
        if (groupKey) delete data.group_notes[groupKey];
      }, `Reset grup ${groupKey || "batch"} (${ids.length} foto)`);

      return sendJson(res, 200, { ok: true, removed: ids.length });
    }

    // POST /api/settings
    if (method === "POST" && route === "settings") {
      const body = await readJsonBody(req);
      const validator = String(body.validator_name || "").trim();
      await mutateValidationsInGitHub((data) => {
        data.validator_name = validator;
      }, `Update nama validator: ${validator || "(kosong)"}`);
      return sendJson(res, 200, { ok: true, validator_name: validator });
    }

    return sendJson(res, 404, { error: `Endpoint tidak ditemukan: /api/${route}` });
  } catch (err) {
    console.error("[HoyaVal API Error]", route, err);
    return sendJson(res, err.statusCode && err.statusCode >= 400 ? err.statusCode : 500, {
      error: err.message || "Terjadi kesalahan server",
    });
  }
};
