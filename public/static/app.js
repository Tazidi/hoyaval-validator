(() => {
  "use strict";

  const CAT4_ORDER = ["bunga_blank", "bunga_natural", "daun_blank", "daun_natural"];
  const CAT4_META = {
    bunga_blank: { label: "Bunga — Latar Blank", short: "Bunga Blank", part: "bunga", bg: "blank" },
    bunga_natural: { label: "Bunga — Latar Natural", short: "Bunga Natural", part: "bunga", bg: "natural" },
    daun_blank: { label: "Daun — Latar Blank", short: "Daun Blank", part: "daun", bg: "blank" },
    daun_natural: { label: "Daun — Latar Natural", short: "Daun Natural", part: "daun", bg: "natural" },
  };

  const CATEGORY_META = {
    PASTI_GOOGLE_WEB: { short: "Pasti Web/Medsos", tiny: "FB/Web", tone: "tone-danger" },
    TERINDIKASI_GOOGLE_WEB: { short: "Indikasi Google/Web", tiny: "Web", tone: "tone-warn" },
    AI_GENERATED: { short: "AI-Generated (C2PA)", tiny: "AI C2PA", tone: "tone-purple" },
    PNG_REMOVE_BG: { short: "PNG Remove-BG", tiny: "Remove-BG", tone: "tone-blue" },
    EDIT_CANVA: { short: "Olahan Canva", tiny: "Canva", tone: "tone-teal" },
    AUGMENTASI_ROTASI: { short: "Augmentasi Rotasi", tiny: "Rotasi", tone: "tone-blue" },
    TANPA_EXIF_RES_KAMERA: { short: "Tanpa EXIF Res. S24", tiny: "No-EXIF S24", tone: "tone-emerald" },
  };

  const CANVAS_BGS = ["bg-neutral", "bg-checker", "bg-dark"];
  const CANVAS_BG_LABELS = ["Latar: Netral", "Latar: Kotak Transparan", "Latar: Gelap"];

  const state = {
    manifest: null,
    records: {},
    groupNotes: {},
    validatorName: "",
    activeView: "group",

    allGroups: [],
    groupByKey: {},
    itemGroupMeta: {},
    filteredGroups: [],
    currentGroupIdx: 0,
    groupSearch: "",
    groupStatusFilter: "all",
    groupCat4Filter: "all",
    refBarCollapsed: false,
    draftFlags: {},
    draftQuickText: "",
    draftGeneralNote: "",

    selectedSpecies: null,
    statusFilter: "all",
    categoryFilter: "all",
    partFilter: "all",
    speciesSearch: "",
    filteredItems: [],
    currentIndex: 0,
    canvasBgIdx: 0,
    suggestionIndex: -1,

    gallerySearch: "",
    summaryStatusFilter: "all_validated",
    summarySearch: "",
    isSaving: false,
  };

  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function encodeWebUrl(url) {
    if (!url) return "";
    return url
      .split("/")
      .map((seg, i) => (i === 0 ? seg : encodeURIComponent(seg)))
      .join("/");
  }

  function mediaUrl(obj) {
    if (!obj) return "";
    if (typeof obj === "string") return encodeWebUrl(obj);
    if (obj.web_url) return encodeWebUrl(obj.web_url);
    if (obj.sample_web_url) return encodeWebUrl(obj.sample_web_url);
    return "";
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 2600);
  }

  function updateStorageIndicator(health) {
    const pill = $("storageBadge");
    const banner = $("configBanner");
    const msgEl = $("configBannerMsg");
    if (!pill) return;

    if (health && health.ok && health.storage === "github") {
      pill.className = "storage-pill st-cloud";
      pill.textContent = "☁ GitHub Sync";
      pill.title = `Tersimpan otomatis ke ${health.repo} (branch ${health.branch})`;
      banner.classList.add("hidden");
    } else if (health && health.ok && health.storage === "local") {
      pill.className = "storage-pill st-local";
      pill.textContent = "💻 Mode Lokal";
      banner.classList.add("hidden");
    } else {
      pill.className = "storage-pill st-err";
      pill.textContent = "⚠ Sync Belum Siap";
      msgEl.textContent =
        (health && health.message) ||
        "Pastikan GITHUB_REPO dan GITHUB_TOKEN (Contents: Read & write) sudah diatur di Environment Variables Vercel.";
      banner.classList.remove("hidden");
    }
  }

  // ==================== BUILD 89 GROUPS ====================
  function buildGroupsFromManifest() {
    const buckets = {};
    for (const it of state.manifest.items) {
      const cat4 = `${it.plant_part}_${it.background_type}`;
      const key = `${it.species}::${cat4}`;
      if (!buckets[key]) buckets[key] = [];
      buckets[key].push(it);
    }

    const groups = [];
    const groupByKey = {};
    const itemGroupMeta = {};

    for (const sp of state.manifest.species) {
      for (const cat4 of CAT4_ORDER) {
        const key = `${sp.species}::${cat4}`;
        const items = buckets[key];
        if (!items || items.length === 0) continue;
        const cm = CAT4_META[cat4] || { label: cat4, short: cat4, part: "lainnya", bg: "lainnya" };
        const grp = {
          key,
          species: sp.species,
          displayName: sp.display_name,
          cat4,
          catLabel: cm.label,
          catShort: cm.short,
          part: cm.part,
          bg: cm.bg,
          items,
        };
        groups.push(grp);
        groupByKey[key] = grp;
        items.forEach((it, idx) => {
          itemGroupMeta[it.id] = { groupKey: key, groupShort: cm.short, num: idx + 1 };
        });
      }
    }

    state.allGroups = groups;
    state.groupByKey = groupByKey;
    state.itemGroupMeta = itemGroupMeta;

    const dl = $("hoyaSpeciesDatalist");
    dl.innerHTML = [
      ...state.manifest.species.map((sp) => `<option value="${escapeHtml(sp.display_name)}">${escapeHtml(sp.species)}</option>`),
      `<option value="Bukan Hoya"></option>`,
      `<option value="Tidak Dapat Diidentifikasi (Buram/Tidak Jelas)"></option>`,
      `<option value="Gambar AI / Tidak Valid"></option>`,
    ].join("");
  }

  function getGroupStats(grp) {
    let done = 0;
    let benar = 0;
    let lain = 0;
    for (const it of grp.items) {
      const rec = state.records[it.id];
      if (!rec) continue;
      done += 1;
      if (rec.status === "benar") benar += 1;
      else if (rec.status === "spesies_lain") lain += 1;
    }
    return {
      total: grp.items.length,
      done,
      benar,
      lain,
      isComplete: grp.items.length > 0 && done === grp.items.length,
    };
  }

  // ==================== NATURAL INDONESIAN NOTE PARSER ====================
  function parseQuickNoteText(rawText, maxNum) {
    const corrections = {};
    const explicitBenar = new Set();
    const ignored = [];
    const text = (rawText || "").trim();
    if (!text) return { corrections, explicitBenar, ignored };

    const chunks = text
      .split(/\r?\n|;|,(?=\s*(?:gambar|gbr|foto|nomor|no\.?|#)\s*\d)/i)
      .map((s) => s.trim())
      .filter(Boolean);

    function expandNumbers(numStr) {
      const nums = [];
      const tokenRe = /(\d+)\s*(?:-|–|s\.?d\.?|sampai)\s*(\d+)|(\d+)/gi;
      let m;
      while ((m = tokenRe.exec(numStr)) !== null) {
        if (m[1] && m[2]) {
          const a = parseInt(m[1], 10);
          const b = parseInt(m[2], 10);
          const lo = Math.min(a, b);
          const hi = Math.max(a, b);
          for (let k = lo; k <= hi && k <= maxNum; k++) {
            if (k >= 1) nums.push(k);
          }
        } else if (m[3]) {
          const v = parseInt(m[3], 10);
          if (v >= 1 && v <= maxNum) nums.push(v);
        }
      }
      return Array.from(new Set(nums));
    }

    const clauseRe = /^(?:(?:gambar|gbr\.?|foto|nomor|no\.?|#)\s*)?((?:\d+(?:\s*(?:-|–|s\.?d\.?|sampai)\s*\d+)?)(?:\s*(?:,|&|\bdan\b|\s)\s*(?:#\s*)?\d+(?:\s*(?:-|–|s\.?d\.?|sampai)\s*\d+)?)*)\s*(?:=|:|->|→|\badalah\b|\bitu\b|\bseharusnya\b|\bmerupakan\b|\bsalah\b|\bberbeda\b|\bbeda\b|\bspesies\b|-)?\s*(.+)$/i;

    for (const chunk of chunks) {
      const m = chunk.match(clauseRe);
      if (!m) {
        ignored.push(chunk);
        continue;
      }
      const nums = expandNumbers(m[1]);
      if (nums.length === 0) {
        ignored.push(chunk);
        continue;
      }
      let desc = (m[2] || "").trim();
      desc = desc.replace(/^(?:=|:|->|→|-|\bitu\b|\badalah\b|\bseharusnya\b|\bmerupakan\b|\btermasuk\b|\bspesies\b|\bsalah\b)+\s*/i, "").trim();
      if (!desc) {
        ignored.push(chunk);
        continue;
      }

      if (/^(?:benar|valid|sesuai|betul|ok|oke)(?:\s+semua)?\.?$/i.test(desc)) {
        nums.forEach((n) => explicitBenar.add(n));
        continue;
      }

      let spName = desc;
      let noteStr = "";
      const parenM = desc.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
      if (parenM && parenM[1].trim().length >= 2) {
        spName = parenM[1].trim();
        noteStr = parenM[2].trim();
      }

      for (const n of nums) {
        corrections[n] = { species: spName, note: noteStr };
      }
    }

    return { corrections, explicitBenar, ignored };
  }

  function getEffectiveExceptions(grp) {
    const parsed = parseQuickNoteText(state.draftQuickText, grp.items.length);
    const merged = {};

    for (const [k, v] of Object.entries(parsed.corrections)) {
      merged[Number(k)] = { species: v.species, note: v.note, source: "text" };
    }
    for (const [k, v] of Object.entries(state.draftFlags)) {
      const n = Number(k);
      if (n < 1 || n > grp.items.length) continue;
      const existing = merged[n];
      merged[n] = {
        species: (v.species || "").trim() || (existing ? existing.species : ""),
        note: (v.note || "").trim() || (existing ? existing.note : ""),
        source: "flag",
      };
    }
    return { merged, parsed };
  }

  // ==================== API CALLS ====================
  async function loadInitialData() {
    const [mRes, hRes, vRes] = await Promise.all([
      fetch("/data/manifest.json"),
      fetch("/api/health").catch(() => null),
      fetch("/api/validations").catch(() => null),
    ]);
    if (!mRes.ok) throw new Error("Gagal memuat manifest statis (/data/manifest.json)");
    state.manifest = await mRes.json();

    if (hRes && hRes.ok) {
      const hData = await hRes.json();
      updateStorageIndicator(hData);
    } else {
      updateStorageIndicator({ ok: false, message: "Endpoint /api/health tidak dapat dijangkau." });
    }

    if (vRes && vRes.ok) {
      const vData = await vRes.json();
      state.records = vData.records || {};
      state.groupNotes = vData.group_notes || {};
      state.validatorName = vData.validator_name || localStorage.getItem("hoyaval_validator_name") || "";
    } else {
      state.validatorName = localStorage.getItem("hoyaval_validator_name") || "";
    }

    $("validatorNameInput").value = state.validatorName;
    $("scopeBadge").textContent = `${state.manifest.total_to_validate} foto`;
    $("excludedNote").textContent = `Di luar ${state.manifest.excluded_camera_asli} kamera asli & ${state.manifest.excluded_dataset_640} dataset 640×640`;

    buildGroupsFromManifest();

    if (state.manifest.species.length > 0) {
      state.selectedSpecies = state.manifest.species[0].species;
    }

    recomputeFilteredGroups(true);
    recomputeFilteredItems(true);
    renderAll();
  }

  async function saveGroupBatch(grp, itemsPayload, groupNote, quickText) {
    if (state.isSaving) return false;
    state.isSaving = true;
    try {
      const validator = $("validatorNameInput").value.trim() || "Validator";
      const res = await fetch("/api/validate/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          group_key: grp.key,
          group_note: groupNote,
          quick_text: quickText,
          validator,
          items: itemsPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal menyimpan grup ke database");
        return false;
      }
      Object.assign(state.records, data.records || {});
      if (data.group_note_obj) {
        state.groupNotes[grp.key] = data.group_note_obj;
      }
      state.validatorName = validator;
      localStorage.setItem("hoyaval_validator_name", validator);
      return true;
    } catch (_) {
      showToast("Koneksi ke server / GitHub gagal saat menyimpan grup");
      return false;
    } finally {
      state.isSaving = false;
    }
  }

  async function deleteGroupBatch(grp) {
    try {
      const res = await fetch("/api/validate/batch_delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          group_key: grp.key,
          ids: grp.items.map((it) => it.id),
        }),
      });
      if (!res.ok) throw new Error();
      for (const it of grp.items) delete state.records[it.id];
      delete state.groupNotes[grp.key];
      loadGroupDraftFromSaved(grp);
      showToast(`Grup ${grp.displayName} (${grp.catShort}) direset`);
      recomputeFilteredGroups(false, grp.key);
      renderAll();
    } catch (_) {
      showToast("Gagal mereset grup");
    }
  }

  async function saveDecisionSingle(itemId, status, correctSpecies, note) {
    if (state.isSaving) return false;
    state.isSaving = true;
    try {
      const validator = $("validatorNameInput").value.trim() || "Validator";
      const res = await fetch("/api/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: itemId, status, correct_species: correctSpecies, note, validator }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal menyimpan validasi");
        return false;
      }
      state.records[itemId] = data.record;
      state.validatorName = validator;
      localStorage.setItem("hoyaval_validator_name", validator);
      return true;
    } catch (_) {
      showToast("Koneksi database terputus");
      return false;
    } finally {
      state.isSaving = false;
    }
  }

  async function deleteDecisionSingle(itemId) {
    try {
      const res = await fetch("/api/validate/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: itemId }),
      });
      if (!res.ok) throw new Error();
      delete state.records[itemId];
      showToast("Keputusan validasi dihapus");
      recomputeFilteredItems(false);
      renderAll();
    } catch (_) {
      showToast("Gagal menghapus keputusan");
    }
  }

  async function saveValidatorName(name) {
    state.validatorName = name;
    localStorage.setItem("hoyaval_validator_name", name);
    try {
      await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ validator_name: name }),
      });
    } catch (_) {}
  }

  // ==================== GROUP FILTERING & DRAFT LOADING ====================
  function recomputeFilteredGroups(resetIdx = false, preserveKey = null) {
    const prevKey = preserveKey || (state.filteredGroups[state.currentGroupIdx] ? state.filteredGroups[state.currentGroupIdx].key : null);
    const q = state.groupSearch.trim().toLowerCase();

    state.filteredGroups = state.allGroups.filter((grp) => {
      if (state.groupCat4Filter !== "all" && grp.cat4 !== state.groupCat4Filter) return false;
      if (q && !grp.species.toLowerCase().includes(q) && !grp.displayName.toLowerCase().includes(q)) return false;
      const st = getGroupStats(grp);
      if (state.groupStatusFilter === "pending" && st.isComplete) return false;
      if (state.groupStatusFilter === "done" && !st.isComplete) return false;
      return true;
    });

    if (resetIdx) {
      const firstPending = state.filteredGroups.findIndex((g) => !getGroupStats(g).isComplete);
      state.currentGroupIdx = firstPending >= 0 ? firstPending : 0;
    } else if (prevKey) {
      const idx = state.filteredGroups.findIndex((g) => g.key === prevKey);
      state.currentGroupIdx = idx >= 0 ? idx : Math.min(state.currentGroupIdx, Math.max(0, state.filteredGroups.length - 1));
    } else {
      state.currentGroupIdx = 0;
    }

    const cur = state.filteredGroups[state.currentGroupIdx];
    if (cur) loadGroupDraftFromSaved(cur);
  }

  function loadGroupDraftFromSaved(grp) {
    const flags = {};
    grp.items.forEach((it, idx) => {
      const rec = state.records[it.id];
      if (rec && rec.status === "spesies_lain") {
        flags[idx + 1] = {
          species: rec.correct_species || "",
          note: rec.note || "",
        };
      }
    });
    const gnote = state.groupNotes[grp.key] || {};
    state.draftFlags = flags;
    state.draftQuickText = "";
    state.draftGeneralNote = gnote.note || "";
  }

  function selectGroupByKey(key) {
    let idx = state.filteredGroups.findIndex((g) => g.key === key);
    if (idx < 0) {
      state.groupStatusFilter = "all";
      state.groupCat4Filter = "all";
      state.groupSearch = "";
      $("groupSearchInput").value = "";
      $("groupCat4Filter").value = "all";
      document.querySelectorAll("#groupStatusFilter .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.gstatus === "all"));
      recomputeFilteredGroups(false, key);
      idx = state.filteredGroups.findIndex((g) => g.key === key);
    }
    if (idx >= 0) {
      state.currentGroupIdx = idx;
      loadGroupDraftFromSaved(state.filteredGroups[idx]);
    }
    renderAll();
  }

  // ==================== RENDERERS ====================
  function renderAll() {
    renderGlobalProgress();
    if (state.activeView === "group") {
      renderGroupSidebar();
      renderCurrentGroup();
    } else if (state.activeView === "focus") {
      renderSpeciesSidebar();
      renderCurrentSpecimen();
    } else if (state.activeView === "species") {
      renderSpeciesGallery();
    } else if (state.activeView === "summary") {
      renderSummaryView();
    }
  }

  function renderGlobalProgress() {
    const totalGroups = state.allGroups.length;
    const doneGroups = state.allGroups.filter((g) => getGroupStats(g).isComplete).length;
    const totalImgs = state.manifest.total_to_validate;
    const doneImgs = Object.keys(state.records).length;
    const pct = totalImgs > 0 ? Math.round((doneImgs / totalImgs) * 100) : 0;

    $("globalProgressGroup").textContent = `${doneGroups} / ${totalGroups} grup`;
    $("globalProgressCount").textContent = `${doneImgs}/${totalImgs} foto`;
    $("globalProgressBar").style.width = `${pct}%`;
  }

  function renderGroupSidebar() {
    const listEl = $("groupSidebarList");
    const activeGrp = state.filteredGroups[state.currentGroupIdx];
    const activeKey = activeGrp ? activeGrp.key : null;

    const bySp = new Map();
    for (const grp of state.filteredGroups) {
      if (!bySp.has(grp.species)) {
        bySp.set(grp.species, { species: grp.species, displayName: grp.displayName, groups: [] });
      }
      bySp.get(grp.species).groups.push(grp);
    }

    const html = Array.from(bySp.values())
      .map((entry) => {
        const hasActive = entry.groups.some((g) => g.key === activeKey);
        const totalInSp = entry.groups.reduce((acc, g) => acc + g.items.length, 0);
        const doneInSp = entry.groups.reduce((acc, g) => acc + getGroupStats(g).done, 0);

        const pills = entry.groups
          .map((g) => {
            const st = getGroupStats(g);
            let cls = "gcat-pill";
            if (g.key === activeKey) cls += " active";
            else if (st.isComplete) cls += st.lain > 0 ? " done-mixed" : " done";
            const icon = st.isComplete ? (st.lain > 0 ? "✎" : "✓") : "";
            return `<button type="button" class="${cls}" data-gkey="${escapeHtml(g.key)}">${icon ? `<span>${icon}</span>` : ""}${escapeHtml(g.catShort)} (${g.items.length})</button>`;
          })
          .join("");

        return `
          <div class="group-sp-block ${hasActive ? "has-active" : ""}">
            <div class="group-sp-head">
              <span class="group-sp-name">${escapeHtml(entry.displayName)}</span>
              <span class="group-sp-stat">${doneInSp}/${totalInSp}</span>
            </div>
            <div class="group-cat-pills">${pills}</div>
          </div>
        `;
      })
      .join("");

    listEl.innerHTML = html || `<div class="muted" style="padding:16px;text-align:center;font-size:12px;">Tidak ada grup cocok</div>`;

    const activePill = listEl.querySelector(".gcat-pill.active");
    if (activePill) {
      activePill.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }

  function renderCurrentGroup() {
    const emptyEl = $("groupEmptyState");
    const wsEl = $("groupWorkspace");

    if (state.filteredGroups.length === 0) {
      emptyEl.classList.remove("hidden");
      wsEl.classList.add("hidden");
      return;
    }

    emptyEl.classList.add("hidden");
    wsEl.classList.remove("hidden");

    const grp = state.filteredGroups[state.currentGroupIdx];
    const st = getGroupStats(grp);
    const n = grp.items.length;

    $("grpPositionBadge").textContent = `Grup ${state.currentGroupIdx + 1} / ${state.filteredGroups.length}`;
    $("grpCatBadge").textContent = grp.catLabel;
    $("grpCountBadge").textContent = `${n} Foto`;
    $("grpSpeciesHeading").textContent = grp.displayName;
    $("grpMaxNum").textContent = String(n);

    const stBadge = $("grpStatusBadge");
    stBadge.className = "tag";
    if (st.isComplete && st.lain === 0) {
      stBadge.classList.add("tag-benar");
      stBadge.textContent = `✓ Semua Benar (${st.benar}/${n})`;
    } else if (st.isComplete) {
      stBadge.classList.add("tag-lain");
      stBadge.textContent = `✓ Selesai (${st.benar} Benar · ${st.lain} Koreksi)`;
    } else if (st.done > 0) {
      stBadge.classList.add("tag-pending");
      stBadge.textContent = `Sebagian (${st.done}/${n})`;
    } else {
      stBadge.classList.add("tag-pending");
      stBadge.textContent = "Belum Divalidasi";
    }

    $("btnGrpPrev").disabled = state.currentGroupIdx <= 0;
    $("btnGrpNext").disabled = state.currentGroupIdx >= state.filteredGroups.length - 1;

    renderGroupReferences(grp);

    const srcCounts = {};
    let lowResCnt = 0;
    let blurCnt = 0;
    for (const it of grp.items) {
      srcCounts[it.category_code] = (srcCounts[it.category_code] || 0) + 1;
      if (it.visual?.resolution_tier === "Rendah") lowResCnt += 1;
      if ((it.visual?.sharpness_label || "").includes("Buram")) blurCnt += 1;
    }
    const chips = Object.entries(srcCounts).map(([code, cnt]) => {
      const m = CATEGORY_META[code] || { short: code, tone: "tone-warn" };
      return `<span class="grp-meta-chip ${m.tone}">${escapeHtml(m.short)}: <strong>${cnt}</strong></span>`;
    });
    if (lowResCnt > 0) chips.push(`<span class="grp-meta-chip tone-warn">⚠ Resolusi Rendah: <strong>${lowResCnt}</strong></span>`);
    if (blurCnt > 0) chips.push(`<span class="grp-meta-chip tone-warn">⚠ Agak Buram: <strong>${blurCnt}</strong></span>`);
    $("grpSummaryChips").innerHTML = chips.join("");

    $("grpRangeChip").textContent = n === 1 ? "#1" : `#1 – #${n}`;
    $("grpDecisionSpecies").textContent = grp.displayName;
    $("grpDecisionCat").textContent = grp.catShort;
    $("btnAllBenarCount").textContent = String(n);
    $("btnAllBenarMax").textContent = String(n);

    $("quickNoteInput").value = state.draftQuickText;
    $("groupGeneralNote").value = state.draftGeneralNote;

    const fb = $("grpSavedFeedback");
    const resetBtn = $("btnResetGroupDecision");
    const gnote = state.groupNotes[grp.key];
    if (st.done > 0) {
      resetBtn.classList.remove("hidden");
      fb.className = `saved-feedback ${st.lain > 0 ? "fb-lain" : "fb-benar"}`;
      const when = gnote?.updated_at ? ` (${gnote.updated_at})` : "";
      fb.textContent = st.lain > 0
        ? `Tersimpan: ${st.benar} Benar, ${st.lain} Spesies Lain/Catatan${when}. Anda masih bisa mengubah lalu simpan ulang.`
        : `✓ Tersimpan: ${st.benar} dari ${n} foto dinyatakan Benar${when}.`;
      fb.classList.remove("hidden");
    } else {
      resetBtn.classList.add("hidden");
      fb.classList.add("hidden");
    }

    renderNumberedGridAndDecisionSync(grp);
  }

  function renderGroupReferences(grp) {
    const refs = (state.manifest.references[grp.species] || []).slice();
    refs.sort((a, b) => (a.part === grp.part ? 0 : 1) - (b.part === grp.part ? 0 : 1));
    $("grpRefSpecies").textContent = grp.displayName;
    const isCam = refs.some((r) => r.source_type === "BUKAN_GOOGLE");
    const badge = $("grpRefBadge");
    if (isCam) {
      badge.textContent = "Kamera Asli";
      badge.className = "tag tag-ref";
      $("grpRefSub").textContent = `Patokan asli ${grp.displayName} (diprioritaskan foto ${grp.part === "bunga" ? "bunga" : "daun"}). Klik untuk perbesar.`;
    } else {
      badge.textContent = "Dataset 640×640";
      badge.className = "tag tag-bg";
      $("grpRefSub").textContent = "Spesies ini tidak punya kamera EXIF asli; patokan diambil dari dataset 640×640.";
    }

    const strip = $("grpRefStrip");
    strip.classList.toggle("hidden", state.refBarCollapsed);
    $("btnToggleRefBar").textContent = state.refBarCollapsed ? "Tampilkan" : "Sembunyikan";

    strip.innerHTML = refs
      .slice(0, 5)
      .map(
        (r) => `
          <button type="button" class="ref-thumb" data-gref-url="${escapeHtml(mediaUrl(r))}" data-gref-cam="${escapeHtml(r.camera)}" data-gref-part="${escapeHtml(r.part)}">
            <img src="${mediaUrl(r)}" alt="Patokan ${escapeHtml(grp.displayName)}" loading="lazy" />
            <div class="ref-thumb-meta">
              <span>${r.part === "bunga" ? "Bunga" : "Daun"}</span>
              <span>${escapeHtml(r.camera.split(" ").slice(-2).join(" "))}</span>
            </div>
          </button>
        `
      )
      .join("");
  }

  function renderNumberedGridAndDecisionSync(grp) {
    const { merged, parsed } = getEffectiveExceptions(grp);
    const flaggedNums = Object.keys(merged).map(Number).sort((a, b) => a - b);
    const n = grp.items.length;

    const grid = $("numberedPhotoGrid");
    grid.innerHTML = grp.items
      .map((it, idx) => {
        const num = idx + 1;
        const exc = merged[num];
        const savedRec = state.records[it.id];
        const cMeta = CATEGORY_META[it.category_code] || { tiny: "Web", tone: "tone-warn" };
        const vis = it.visual || {};
        const isWarnQuality = vis.resolution_tier === "Rendah" || (vis.sharpness_label || "").includes("Buram");

        let cardStateClass = "";
        let badgePrefix = "";
        if (exc) {
          cardStateClass = "state-flagged";
          badgePrefix = "✗ ";
        } else if (savedRec && savedRec.status === "benar") {
          cardStateClass = "state-benar";
          badgePrefix = "✓ ";
        }

        const qualityText = isWarnQuality
          ? `<span class="num-traits-warn">⚠ ${vis.resolution_tier === "Rendah" ? "Res. Rendah" : "Buram"}</span>`
          : `<span>${escapeHtml((vis.sharpness_label || "Jelas").split(" ")[0])}</span>`;

        const corrTag = exc
          ? `<div class="num-correction-tag">→ ${escapeHtml(exc.species || "(ketik spesies benarnya di kanan)")}${exc.note ? ` · ${escapeHtml(exc.note)}` : ""}</div>`
          : "";

        return `
          <div class="num-card ${cardStateClass}" data-num="${num}" data-item-id="${escapeHtml(it.id)}">
            <div class="num-card-media ${vis.has_alpha ? "has-alpha" : ""}" data-card-toggle="${num}" title="Klik untuk tandai / batal tandai foto #${num}">
              <img src="${mediaUrl(it)}" alt="#${num} ${escapeHtml(it.filename)}" loading="lazy" />
              <span class="num-badge">${badgePrefix}#${num}</span>
              <span class="num-src-badge ${cMeta.tone}">${escapeHtml(cMeta.tiny)}</span>
            </div>
            <div class="num-card-body">
              <div class="num-traits-line">
                <span>${it.width}×${it.height} · ${escapeHtml(it.format)}</span>
                ${qualityText}
              </div>
              ${corrTag}
              <div class="num-card-actions">
                <button type="button" class="card-mini-btn" data-card-detail="${num}">ⓘ Detail</button>
                <button type="button" class="card-mini-btn btn-flag ${exc ? "active" : ""}" data-card-toggle="${num}">
                  ${exc ? `✗ Ditandai (#${num})` : "Tandai Salah"}
                </button>
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    const previewEl = $("quickParsePreview");
    const parsedNums = Object.keys(parsed.corrections).map(Number).sort((a, b) => a - b);
    if (state.draftQuickText.trim()) {
      const lines = [];
      for (const num of parsedNums) {
        const c = parsed.corrections[num];
        lines.push(`<div class="parse-row"><span class="parse-num">#${num}</span><span>→ <strong>${escapeHtml(c.species)}</strong>${c.note ? ` (${escapeHtml(c.note)})` : ""}</span></div>`);
      }
      if (parsed.explicitBenar.size > 0) {
        const bList = Array.from(parsed.explicitBenar).sort((a, b) => a - b).map((x) => `#${x}`).join(", ");
        lines.push(`<div class="parse-rest">✓ Eksplisit Benar: ${escapeHtml(bList)}</div>`);
      }
      if (parsed.ignored.length > 0) {
        lines.push(`<div class="muted">Catatan belum terbaca nomornya (ikut disimpan di catatan grup): "${escapeHtml(parsed.ignored.join("; "))}"</div>`);
      }
      const restCount = n - flaggedNums.length;
      lines.push(`<div class="parse-rest">Ringkasan simpan: ${restCount} foto Benar · ${flaggedNums.length} foto Koreksi/Spesies Lain</div>`);
      previewEl.innerHTML = lines.join("");
      previewEl.classList.remove("hidden");
    } else {
      previewEl.classList.add("hidden");
    }

    const rowsEl = $("flaggedRowsList");
    const draftFlagKeys = Object.keys(state.draftFlags).map(Number).sort((a, b) => a - b);
    if (draftFlagKeys.length === 0) {
      rowsEl.innerHTML = `<div class="muted" style="font-size:11.5px;padding:4px 2px;">Belum ada foto yang diklik. Klik foto yang salah di grid kiri, atau cukup ketik nomornya di kotak atas.</div>`;
    } else {
      rowsEl.innerHTML = draftFlagKeys
        .map((num) => {
          const fl = state.draftFlags[num];
          return `
            <div class="flagged-row" data-frow-num="${num}">
              <div class="flagged-row-top">
                <span class="flagged-num-pill">#${num}</span>
                <input
                  type="text"
                  class="flagged-input"
                  list="hoyaSpeciesDatalist"
                  data-flag-species="${num}"
                  value="${escapeHtml(fl.species)}"
                  placeholder="Ketik spesies benar / Bukan Hoya..."
                />
                <button type="button" class="flagged-rm-btn" data-flag-rm="${num}" title="Batal tandai #${num}">&times;</button>
              </div>
              <input
                type="text"
                class="flagged-input"
                data-flag-note="${num}"
                value="${escapeHtml(fl.note)}"
                placeholder="Catatan singkat untuk #${num} (opsional)..."
              />
            </div>
          `;
        })
        .join("");
    }

    $("flaggedCounterPill").textContent = `${flaggedNums.length} ditandai`;
    const benarCnt = n - flaggedNums.length;
    const saveBtn = $("btnSaveGroupMixed");
    if (flaggedNums.length === 0) {
      saveBtn.textContent = `Simpan Semua Benar (${n} foto) & Catatan →`;
    } else {
      saveBtn.textContent = `Simpan Grup (${benarCnt} Benar, ${flaggedNums.length} Koreksi) →`;
    }
  }

  function advanceToNextGroupIfEnabled() {
    if (!$("grpAutoAdvance").checked) return;
    for (let i = state.currentGroupIdx + 1; i < state.filteredGroups.length; i++) {
      if (!getGroupStats(state.filteredGroups[i]).isComplete) {
        state.currentGroupIdx = i;
        loadGroupDraftFromSaved(state.filteredGroups[i]);
        return;
      }
    }
    if (state.currentGroupIdx < state.filteredGroups.length - 1) {
      state.currentGroupIdx += 1;
      loadGroupDraftFromSaved(state.filteredGroups[state.currentGroupIdx]);
    } else {
      showToast("🎉 Semua grup pada filter ini sudah selesai divalidasi!");
    }
  }

  async function handleGroupAllBenar() {
    const grp = state.filteredGroups[state.currentGroupIdx];
    if (!grp) return;
    const payload = grp.items.map((it) => ({
      id: it.id,
      status: "benar",
      correct_species: it.species_display,
      note: "",
    }));
    const genNote = $("groupGeneralNote").value.trim();
    const ok = await saveGroupBatch(grp, payload, genNote, "");
    if (!ok) return;
    showToast(`✓ ${grp.displayName} (${grp.catShort}): Semua ${grp.items.length} foto disimpan Benar`);
    if (state.groupStatusFilter === "pending") {
      recomputeFilteredGroups(false);
    } else {
      advanceToNextGroupIfEnabled();
    }
    renderAll();
  }

  async function handleSaveGroupMixed() {
    const grp = state.filteredGroups[state.currentGroupIdx];
    if (!grp) return;
    const { merged, parsed } = getEffectiveExceptions(grp);

    for (const [numStr, exc] of Object.entries(merged)) {
      if (!exc.species || !exc.species.trim()) {
        showToast(`Mohon isi nama spesies benar / keterangan untuk foto #${numStr}`);
        const inp = document.querySelector(`[data-flag-species="${numStr}"]`);
        if (inp) inp.focus();
        return;
      }
    }

    const payload = grp.items.map((it, idx) => {
      const num = idx + 1;
      const exc = merged[num];
      if (exc) {
        return {
          id: it.id,
          status: "spesies_lain",
          correct_species: exc.species.trim(),
          note: (exc.note || "").trim(),
        };
      }
      return {
        id: it.id,
        status: "benar",
        correct_species: it.species_display,
        note: "",
      };
    });

    let genNote = $("groupGeneralNote").value.trim();
    if (parsed.ignored.length > 0) {
      const extra = parsed.ignored.join("; ");
      genNote = genNote ? `${genNote} | ${extra}` : extra;
    }

    const ok = await saveGroupBatch(grp, payload, genNote, state.draftQuickText.trim());
    if (!ok) return;

    const corrCnt = Object.keys(merged).length;
    const benarCnt = grp.items.length - corrCnt;
    showToast(`✓ Grup tersimpan: ${benarCnt} Benar, ${corrCnt} Koreksi`);

    if (state.groupStatusFilter === "pending") {
      recomputeFilteredGroups(false);
    } else {
      advanceToNextGroupIfEnabled();
    }
    renderAll();
  }

  // ==================== MODAL ====================
  function openGroupPhotoDetailModal(grp, num) {
    const item = grp.items[num - 1];
    if (!item) return;
    const cMeta = CATEGORY_META[item.category_code] || { short: item.category_label, tone: "tone-warn" };
    const vis = item.visual || {};
    const swatches = (vis.dominant_colors || [])
      .map((hx) => `<span class="swatch" style="background:${escapeHtml(hx)}" title="${escapeHtml(hx)}"></span>`)
      .join("");
    const bullets = (item.characteristics || [])
      .map(
        (ch) => `
          <li class="forensic-item ${ch.tone ? `f-${ch.tone}` : ""}">
            <strong>${escapeHtml(ch.label)}</strong>
            <span>${escapeHtml(ch.value)}</span>
          </li>
        `
      )
      .join("");

    const refs = (state.manifest.references[grp.species] || []).filter((r) => r.part === grp.part);
    const firstRef = refs[0] || (state.manifest.references[grp.species] || [])[0];
    const compareBtn = firstRef
      ? `<button type="button" class="btn btn-soft btn-sm" id="modalCompareRefBtn">Bandingkan dengan Kamera Asli</button>`
      : "";

    $("modalTitle").textContent = `Foto #${num} · ${item.species_display} (${grp.catShort}) — ${item.filename}`;
    $("modalBody").innerHTML = `
      <div class="detail-modal-grid">
        <div class="detail-modal-left">
          <img src="${mediaUrl(item)}" alt="${escapeHtml(item.filename)}" />
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${compareBtn}
            <button type="button" class="btn btn-terracotta btn-sm" id="modalToggleFlagBtn">
              ${state.draftFlags[num] ? `Batal Tandai #${num}` : `✗ Tandai Foto #${num} Sebagai Salah`}
            </button>
          </div>
        </div>
        <div class="detail-modal-right">
          <div class="source-banner ${cMeta.tone}" style="margin:0;">
            <div class="source-banner-title">${escapeHtml(item.category_label)}</div>
            <p class="source-banner-desc">${escapeHtml(item.category_summary)}</p>
          </div>
          <div class="metrics-grid" style="margin:0;">
            <div class="metric-box"><span class="metric-label">Dimensi</span><strong class="metric-val">${item.width}×${item.height} (${escapeHtml(vis.resolution_tier || "-")})</strong></div>
            <div class="metric-box"><span class="metric-label">Ketajaman</span><strong class="metric-val">${escapeHtml(vis.sharpness_label || "-")}</strong></div>
            <div class="metric-box"><span class="metric-label">Latar &amp; Cahaya</span><strong class="metric-val">${escapeHtml(vis.brightness_label || "-")} · ${escapeHtml((vis.bg_style || "-").split("/")[0])}</strong></div>
            <div class="metric-box"><span class="metric-label">Format &amp; Tanggal</span><strong class="metric-val">${escapeHtml(item.format)} (${item.size_kb} KB) · ${escapeHtml((item.mtime || "").slice(0, 10))}</strong></div>
          </div>
          <div class="palette-row" style="margin:0;">
            <span class="palette-label">Warna Dominan</span>
            <div class="swatches">${swatches}</div>
          </div>
          <ul class="forensic-list" style="max-height:none;">${bullets}</ul>
        </div>
      </div>
    `;
    $("compareModal").classList.remove("hidden");

    const cmpBtn = $("modalCompareRefBtn");
    if (cmpBtn && firstRef) {
      cmpBtn.addEventListener("click", () => {
        openCompareModal(item, mediaUrl(firstRef), firstRef.camera, firstRef.part);
      });
    }
    const flgBtn = $("modalToggleFlagBtn");
    if (flgBtn) {
      flgBtn.addEventListener("click", () => {
        toggleFlagNumber(grp, num);
        closeModal();
      });
    }
  }

  function toggleFlagNumber(grp, num) {
    if (state.draftFlags[num]) {
      delete state.draftFlags[num];
    } else {
      const { parsed } = getEffectiveExceptions(grp);
      const fromTxt = parsed.corrections[num];
      state.draftFlags[num] = {
        species: fromTxt ? fromTxt.species : "",
        note: fromTxt ? fromTxt.note : "",
      };
    }
    renderNumberedGridAndDecisionSync(grp);
    if (state.draftFlags[num]) {
      const inp = document.querySelector(`[data-flag-species="${num}"]`);
      if (inp) inp.focus();
    }
  }

  function openZoomModal(title, url) {
    $("modalTitle").textContent = title;
    $("modalBody").innerHTML = `<img class="zoom-full" src="${url}" alt="${escapeHtml(title)}" />`;
    $("compareModal").classList.remove("hidden");
  }

  function openCompareModal(item, refUrl, refCam, refPart) {
    $("modalTitle").textContent = `Perbandingan Visual — ${item.species_display}`;
    $("modalBody").innerHTML = `
      <div class="compare-split">
        <div class="compare-pane">
          <div class="compare-pane-label">Citra Divalidasi (${escapeHtml(item.category_label)})</div>
          <img src="${mediaUrl(item)}" alt="Kandidat" />
        </div>
        <div class="compare-pane">
          <div class="compare-pane-label">Referensi Asli (${escapeHtml(refPart === "bunga" ? "Bunga" : "Daun")} · ${escapeHtml(refCam)})</div>
          <img src="${refUrl}" alt="Referensi" />
        </div>
      </div>
    `;
    $("compareModal").classList.remove("hidden");
  }

  function closeModal() {
    $("compareModal").classList.add("hidden");
    $("modalBody").innerHTML = "";
  }

  // ==================== FOCUS 1-BY-1 MODE ====================
  function matchesFocusFilters(item) {
    if (state.selectedSpecies && item.species !== state.selectedSpecies) return false;
    if (state.categoryFilter !== "all" && item.category_code !== state.categoryFilter) return false;
    if (state.partFilter !== "all" && item.plant_part !== state.partFilter) return false;
    const rec = state.records[item.id];
    if (state.statusFilter === "pending" && rec) return false;
    if (state.statusFilter === "benar" && (!rec || rec.status !== "benar")) return false;
    if (state.statusFilter === "spesies_lain" && (!rec || rec.status !== "spesies_lain")) return false;
    return true;
  }

  function recomputeFilteredItems(resetIdx = false, preserveId = null) {
    const prevId = preserveId || (state.filteredItems[state.currentIndex] ? state.filteredItems[state.currentIndex].id : null);
    state.filteredItems = state.manifest.items.filter(matchesFocusFilters);
    if (resetIdx) {
      const firstPending = state.filteredItems.findIndex((it) => !state.records[it.id]);
      state.currentIndex = firstPending >= 0 ? firstPending : 0;
    } else if (prevId) {
      const found = state.filteredItems.findIndex((it) => it.id === prevId);
      state.currentIndex = found >= 0 ? found : Math.min(state.currentIndex, Math.max(0, state.filteredItems.length - 1));
    } else {
      state.currentIndex = 0;
    }
  }

  function renderSpeciesSidebar() {
    const q = state.speciesSearch.trim().toLowerCase();
    const listEl = $("speciesSidebarList");
    const itemsBySp = {};
    for (const it of state.manifest.items) {
      if (state.categoryFilter !== "all" && it.category_code !== state.categoryFilter) continue;
      if (state.partFilter !== "all" && it.plant_part !== state.partFilter) continue;
      (itemsBySp[it.species] ||= []).push(it);
    }

    listEl.innerHTML = state.manifest.species
      .filter((sp) => !q || sp.species.toLowerCase().includes(q) || sp.display_name.toLowerCase().includes(q))
      .map((sp) => {
        const spItems = itemsBySp[sp.species] || [];
        const total = spItems.length;
        const done = spItems.filter((it) => !!state.records[it.id]).length;
        const pct = total > 0 ? Math.round((done / total) * 100) : 0;
        return `
          <button type="button" class="species-item ${state.selectedSpecies === sp.species ? "active" : ""}" data-species="${escapeHtml(sp.species)}">
            <div class="species-item-top">
              <span class="species-item-name">${escapeHtml(sp.display_name)}</span>
              <span class="species-item-count ${total > 0 && done === total ? "species-item-done" : ""}">${done}/${total}</span>
            </div>
            <div class="mini-track"><div class="mini-fill" style="width:${pct}%"></div></div>
          </button>
        `;
      })
      .join("");
  }

  function renderCurrentSpecimen() {
    const emptyEl = $("emptyState");
    const wsEl = $("validatorWorkspace");
    if (state.filteredItems.length === 0) {
      emptyEl.classList.remove("hidden");
      wsEl.classList.add("hidden");
      return;
    }
    emptyEl.classList.add("hidden");
    wsEl.classList.remove("hidden");

    const item = state.filteredItems[state.currentIndex];
    const rec = state.records[item.id];
    const cMeta = CATEGORY_META[item.category_code] || { short: item.category_label, tone: "tone-warn" };

    $("currentPartBadge").textContent = item.plant_part === "bunga" ? "Bunga" : "Daun";
    $("currentBgBadge").textContent = item.background_type === "blank" ? "Latar Blank" : "Latar Natural";
    $("currentSpeciesTitle").textContent = item.species_display;
    $("currentFilename").textContent = item.filename;
    $("currentCounter").textContent = `Foto ${state.currentIndex + 1} dari ${state.filteredItems.length}`;

    const stBadge = $("currentStatusBadge");
    stBadge.className = "tag";
    if (!rec) {
      stBadge.classList.add("tag-pending");
      stBadge.textContent = "Belum Divalidasi";
    } else if (rec.status === "benar") {
      stBadge.classList.add("tag-benar");
      stBadge.textContent = "✓ Benar";
    } else {
      stBadge.classList.add("tag-lain");
      stBadge.textContent = `✗ Spesies Lain: ${rec.correct_species}`;
    }

    $("btnPrev").disabled = state.currentIndex <= 0;
    $("btnNext").disabled = state.currentIndex >= state.filteredItems.length - 1;
    $("mainImage").src = mediaUrl(item);
    $("sourceOverlayBadge").className = `stage-badge ${cMeta.tone}`;
    $("sourceOverlayBadge").textContent = cMeta.short;

    if (item.visual?.has_alpha && state.canvasBgIdx === 0) {
      $("imageStage").className = "image-stage bg-checker";
      $("btnToggleCanvasBg").textContent = "Latar: Kotak Transparan";
    } else {
      $("imageStage").className = `image-stage ${CANVAS_BGS[state.canvasBgIdx]}`;
      $("btnToggleCanvasBg").textContent = CANVAS_BG_LABELS[state.canvasBgIdx];
    }

    $("sourcePill").className = `source-pill ${cMeta.tone}`;
    $("sourcePill").textContent = cMeta.short;
    $("sourceBanner").className = `source-banner ${cMeta.tone}`;
    $("sourceBannerTitle").textContent = item.category_label;
    $("sourceBannerDesc").textContent = item.category_summary;

    const vis = item.visual || {};
    $("metricResolution").textContent = `${item.width}×${item.height} px · ${vis.resolution_tier || "-"}`;
    $("metricSharpness").textContent = vis.sharpness_label || "-";
    $("metricBgLight").textContent = `${(vis.bg_style || "-").split("/")[0].trim()} · ${vis.brightness_label || "-"}`;
    $("metricFormatDate").textContent = `${item.format} (${item.size_kb} KB) · ${(item.mtime || "").slice(0, 10)}`;

    $("dominantSwatches").innerHTML = (vis.dominant_colors || [])
      .map((hx) => `<span class="swatch" style="background:${escapeHtml(hx)}"></span>`)
      .join("");
    $("characteristicsList").innerHTML = (item.characteristics || [])
      .map((ch) => `<li class="forensic-item ${ch.tone ? `f-${ch.tone}` : ""}"><strong>${escapeHtml(ch.label)}</strong><span>${escapeHtml(ch.value)}</span></li>`)
      .join("");

    $("decisionSpeciesPrompt").textContent = item.species_display;
    $("btnChoiceBenar").classList.remove("selected");
    $("btnChoiceLain").classList.remove("selected");
    $("otherSpeciesBox").classList.add("hidden");
    $("savedFeedback").classList.add("hidden");
    $("btnResetDecision").classList.add("hidden");
    closeSuggestions();

    if (rec) {
      $("btnResetDecision").classList.remove("hidden");
      if (rec.status === "benar") {
        $("btnChoiceBenar").classList.add("selected");
        $("savedFeedback").className = "saved-feedback fb-benar";
        $("savedFeedback").textContent = `✓ Tersimpan Benar (${item.species_display}) · ${rec.updated_at}`;
        $("savedFeedback").classList.remove("hidden");
      } else {
        $("btnChoiceLain").classList.add("selected");
        $("otherSpeciesBox").classList.remove("hidden");
        $("correctSpeciesInput").value = rec.correct_species || "";
        $("validatorNoteInput").value = rec.note || "";
        $("savedFeedback").className = "saved-feedback fb-lain";
        $("savedFeedback").textContent = `✗ Spesies Lain: "${rec.correct_species}" · ${rec.updated_at}`;
        $("savedFeedback").classList.remove("hidden");
      }
    } else {
      $("correctSpeciesInput").value = "";
      $("validatorNoteInput").value = "";
    }

    $("filmstrip").innerHTML = state.filteredItems
      .map((it, idx) => {
        const r = state.records[it.id];
        const dot = r ? `<span class="thumb-dot ${r.status}">${r.status === "benar" ? "✓" : "✗"}</span>` : "";
        return `<button type="button" class="thumb-btn ${idx === state.currentIndex ? "active" : ""}" data-idx="${idx}"><img src="${mediaUrl(it)}" loading="lazy" />${dot}</button>`;
      })
      .join("");

    const refs = (state.manifest.references[item.species] || []).slice();
    refs.sort((a, b) => (a.part === item.plant_part ? 0 : 1) - (b.part === item.plant_part ? 0 : 1));
    $("refTitleSpecies").textContent = item.species_display;
    const isCam = refs.some((r) => r.source_type === "BUKAN_GOOGLE");
    $("refBadge").textContent = isCam ? "Kamera Asli" : "Dataset 640×640";
    $("refBadge").className = isCam ? "tag tag-ref" : "tag tag-bg";
    $("refSubtitle").textContent = isCam
      ? "Klik foto kamera asli untuk membandingkan berdampingan."
      : "Pembanding diambil dari dataset seragam 640×640.";
    $("refStrip").innerHTML = refs
      .map((r) => `<button type="button" class="ref-thumb" data-ref-url="${escapeHtml(mediaUrl(r))}" data-ref-cam="${escapeHtml(r.camera)}" data-ref-part="${escapeHtml(r.part)}"><img src="${mediaUrl(r)}" loading="lazy" /><div class="ref-thumb-meta"><span>${r.part === "bunga" ? "Bunga" : "Daun"}</span><span>${escapeHtml(r.camera.split(" ").slice(-2).join(" "))}</span></div></button>`)
      .join("");
  }

  function updateSuggestions(query) {
    const q = query.trim().toLowerCase();
    const curSp = state.filteredItems[state.currentIndex]?.species || "";
    const matches = state.manifest.species
      .filter((sp) => sp.species !== curSp)
      .filter((sp) => !q || sp.display_name.toLowerCase().includes(q) || sp.species.toLowerCase().includes(q));
    state.suggestionIndex = -1;
    const dd = $("speciesSuggestions");
    if (matches.length === 0) {
      dd.classList.add("hidden");
      return;
    }
    dd.innerHTML = matches
      .slice(0, 12)
      .map((sp, i) => `<button type="button" class="suggestion-item" data-sug-idx="${i}" data-sug-val="${escapeHtml(sp.display_name)}"><em>${escapeHtml(sp.display_name)}</em><span>${escapeHtml(sp.species)}</span></button>`)
      .join("");
    dd.classList.remove("hidden");
  }

  function closeSuggestions() {
    $("speciesSuggestions").classList.add("hidden");
    state.suggestionIndex = -1;
  }

  // ==================== GALLERY & SUMMARY VIEWS ====================
  function renderSpeciesGallery() {
    const q = state.gallerySearch.trim().toLowerCase();
    const grid = $("speciesGalleryGrid");
    const groupsBySp = {};
    for (const g of state.allGroups) {
      (groupsBySp[g.species] ||= []).push(g);
    }

    grid.innerHTML = state.manifest.species
      .filter((sp) => !q || sp.species.toLowerCase().includes(q) || sp.display_name.toLowerCase().includes(q))
      .map((sp) => {
        const grps = groupsBySp[sp.species] || [];
        const total = grps.reduce((a, g) => a + g.items.length, 0);
        const done = grps.reduce((a, g) => a + getGroupStats(g).done, 0);
        const doneGrps = grps.filter((g) => getGroupStats(g).isComplete).length;
        const pct = total > 0 ? Math.round((done / total) * 100) : 0;
        const sample = mediaUrl(sp);
        const catPills = grps
          .map((g) => {
            const st = getGroupStats(g);
            const cls = st.isComplete ? (st.lain > 0 ? "done-mixed" : "done") : "";
            return `<span class="gcat-pill ${cls}" style="pointer-events:none;">${escapeHtml(g.catShort)} (${g.items.length})</span>`;
          })
          .join("");

        return `
          <div class="species-card" data-open-species-group="${escapeHtml(sp.species)}">
            <div class="species-card-img">
              ${sample ? `<img src="${sample}" alt="${escapeHtml(sp.display_name)}" loading="lazy" />` : ""}
              <span class="species-card-pill">${grps.length} grup · ${total} foto</span>
            </div>
            <div class="species-card-body">
              <div class="species-card-title">${escapeHtml(sp.display_name)}</div>
              <div class="group-cat-pills">${catPills}</div>
              <div class="mini-track"><div class="mini-fill" style="width:${pct}%"></div></div>
              <div class="species-card-stats">
                <span><strong>${doneGrps}/${grps.length}</strong> grup selesai</span>
                <span>${done}/${total} foto (${pct}%)</span>
              </div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderSummaryView() {
    const totalGroups = state.allGroups.length;
    const doneGroups = state.allGroups.filter((g) => getGroupStats(g).isComplete).length;
    const total = state.manifest.total_to_validate;
    const allRecs = Object.values(state.records);
    const done = allRecs.length;
    const benar = allRecs.filter((r) => r.status === "benar").length;
    const lain = allRecs.filter((r) => r.status === "spesies_lain").length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;

    $("kpiGroupsDone").textContent = `${doneGroups} / ${totalGroups}`;
    $("kpiValidated").textContent = String(done);
    $("kpiValidatedPct").textContent = `${pct}% dari ${total} citra`;
    $("kpiBenar").textContent = String(benar);
    $("kpiLain").textContent = String(lain);

    const filter = state.summaryStatusFilter;
    const q = state.summarySearch.trim().toLowerCase();

    const rows = state.manifest.items
      .filter((it) => {
        const rec = state.records[it.id];
        if (!rec) return false;
        if (filter === "benar" && rec.status !== "benar") return false;
        if (filter === "spesies_lain" && rec.status !== "spesies_lain") return false;
        if (q) {
          const gm = state.itemGroupMeta[it.id] || {};
          const hay = `${it.filename} ${it.species} ${it.species_display} ${gm.groupShort} #${gm.num} ${rec.correct_species} ${rec.note}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (state.records[b.id].updated_at || "").localeCompare(state.records[a.id].updated_at || ""));

    const tbody = $("summaryTableBody");
    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:34px;color:var(--text-muted);">Belum ada data validasi yang cocok dengan filter ini.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows
      .map((it) => {
        const rec = state.records[it.id];
        const gm = state.itemGroupMeta[it.id] || { groupKey: "", groupShort: "-", num: 0 };
        const statusTag = rec.status === "benar"
          ? `<span class="tag tag-benar">✓ Benar</span>`
          : `<span class="tag tag-lain">✗ Spesies Lain</span>`;
        const cMeta = CATEGORY_META[it.category_code] || { tiny: "Web", tone: "tone-warn" };

        return `
          <tr>
            <td><img class="table-thumb" src="${mediaUrl(it)}" alt="" loading="lazy" /></td>
            <td><strong>${escapeHtml(gm.groupShort)}</strong> <span class="mono-file">#${gm.num}</span></td>
            <td>
              <div style="font-weight:700;font-style:italic;">${escapeHtml(it.species_display)}</div>
              <div style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);">${escapeHtml(it.filename)}</div>
            </td>
            <td><span class="source-pill ${cMeta.tone}">${escapeHtml(cMeta.tiny)}</span></td>
            <td>${statusTag}</td>
            <td><strong>${escapeHtml(rec.correct_species || "-")}</strong></td>
            <td class="muted">${escapeHtml(rec.note || "-")}</td>
            <td>
              <button type="button" class="btn btn-outline btn-sm" data-jump-gkey="${escapeHtml(gm.groupKey)}">Buka Grup</button>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  // ==================== VIEW SWITCHING ====================
  function switchView(view) {
    state.activeView = view;
    document.querySelectorAll(".nav-tab").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
    $("viewGroup").classList.toggle("hidden", view !== "group");
    $("viewFocus").classList.toggle("hidden", view !== "focus");
    $("viewSpecies").classList.toggle("hidden", view !== "species");
    $("viewSummary").classList.toggle("hidden", view !== "summary");
    if (view === "group") {
      const cur = state.filteredGroups[state.currentGroupIdx];
      if (cur) loadGroupDraftFromSaved(cur);
    }
    renderAll();
  }

  // ==================== EVENT BINDINGS ====================
  function bindEvents() {
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    $("btnToggleSidebar").addEventListener("click", () => {
      if (state.activeView === "group") $("groupSidebar").classList.toggle("open");
      if (state.activeView === "focus") $("focusSidebar").classList.toggle("open");
    });

    let nameTimer = null;
    $("validatorNameInput").addEventListener("input", (e) => {
      clearTimeout(nameTimer);
      nameTimer = setTimeout(() => saveValidatorName(e.target.value.trim()), 500);
    });

    $("groupSearchInput").addEventListener("input", (e) => {
      state.groupSearch = e.target.value;
      recomputeFilteredGroups(false);
      renderAll();
    });

    $("groupStatusFilter").addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      state.groupStatusFilter = btn.dataset.gstatus;
      document.querySelectorAll("#groupStatusFilter .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
      recomputeFilteredGroups(true);
      renderAll();
    });

    $("groupCat4Filter").addEventListener("change", (e) => {
      state.groupCat4Filter = e.target.value;
      recomputeFilteredGroups(true);
      renderAll();
    });

    $("btnResetGroupFilters").addEventListener("click", () => {
      state.groupStatusFilter = "all";
      state.groupCat4Filter = "all";
      state.groupSearch = "";
      $("groupSearchInput").value = "";
      $("groupCat4Filter").value = "all";
      document.querySelectorAll("#groupStatusFilter .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.gstatus === "all"));
      recomputeFilteredGroups(true);
      renderAll();
    });

    $("groupSidebarList").addEventListener("click", (e) => {
      const pill = e.target.closest(".gcat-pill");
      if (!pill) return;
      selectGroupByKey(pill.dataset.gkey);
      $("groupSidebar").classList.remove("open");
    });

    $("btnGrpPrev").addEventListener("click", () => {
      if (state.currentGroupIdx > 0) {
        state.currentGroupIdx -= 1;
        loadGroupDraftFromSaved(state.filteredGroups[state.currentGroupIdx]);
        renderAll();
      }
    });

    $("btnGrpNext").addEventListener("click", () => {
      if (state.currentGroupIdx < state.filteredGroups.length - 1) {
        state.currentGroupIdx += 1;
        loadGroupDraftFromSaved(state.filteredGroups[state.currentGroupIdx]);
        renderAll();
      }
    });

    $("btnGrpNextPending").addEventListener("click", () => {
      const n = state.filteredGroups.length;
      if (n === 0) return;
      for (let off = 1; off <= n; off++) {
        const idx = (state.currentGroupIdx + off) % n;
        if (!getGroupStats(state.filteredGroups[idx]).isComplete) {
          state.currentGroupIdx = idx;
          loadGroupDraftFromSaved(state.filteredGroups[idx]);
          renderAll();
          return;
        }
      }
      showToast("Semua grup pada filter ini sudah selesai divalidasi!");
    });

    $("btnToggleRefBar").addEventListener("click", () => {
      state.refBarCollapsed = !state.refBarCollapsed;
      const grp = state.filteredGroups[state.currentGroupIdx];
      if (grp) renderGroupReferences(grp);
    });

    $("grpRefStrip").addEventListener("click", (e) => {
      const btn = e.target.closest(".ref-thumb");
      if (!btn) return;
      const grp = state.filteredGroups[state.currentGroupIdx];
      openZoomModal(`Patokan Asli: ${grp.displayName} (${btn.dataset.grefPart === "bunga" ? "Bunga" : "Daun"} · ${btn.dataset.grefCam})`, btn.dataset.grefUrl);
    });

    $("numberedPhotoGrid").addEventListener("click", (e) => {
      const grp = state.filteredGroups[state.currentGroupIdx];
      if (!grp) return;
      const detailBtn = e.target.closest("[data-card-detail]");
      if (detailBtn) {
        openGroupPhotoDetailModal(grp, Number(detailBtn.dataset.cardDetail));
        return;
      }
      const toggleEl = e.target.closest("[data-card-toggle]");
      if (toggleEl) {
        toggleFlagNumber(grp, Number(toggleEl.dataset.cardToggle));
      }
    });

    $("quickNoteInput").addEventListener("input", (e) => {
      state.draftQuickText = e.target.value;
      const grp = state.filteredGroups[state.currentGroupIdx];
      if (grp) renderNumberedGridAndDecisionSync(grp);
    });

    $("groupGeneralNote").addEventListener("input", (e) => {
      state.draftGeneralNote = e.target.value;
    });

    $("flaggedRowsList").addEventListener("input", (e) => {
      const spInp = e.target.closest("[data-flag-species]");
      if (spInp) {
        const num = Number(spInp.dataset.flagSpecies);
        if (state.draftFlags[num]) state.draftFlags[num].species = spInp.value;
        const card = document.querySelector(`.num-card[data-num="${num}"]`);
        if (card) {
          const tag = card.querySelector(".num-correction-tag");
          if (tag) tag.textContent = `→ ${spInp.value.trim() || "(ketik spesies benarnya di kanan)"}`;
        }
        return;
      }
      const nInp = e.target.closest("[data-flag-note]");
      if (nInp) {
        const num = Number(nInp.dataset.flagNote);
        if (state.draftFlags[num]) state.draftFlags[num].note = nInp.value;
      }
    });

    $("flaggedRowsList").addEventListener("click", (e) => {
      const rmBtn = e.target.closest("[data-flag-rm]");
      if (!rmBtn) return;
      const grp = state.filteredGroups[state.currentGroupIdx];
      if (!grp) return;
      delete state.draftFlags[Number(rmBtn.dataset.flagRm)];
      renderNumberedGridAndDecisionSync(grp);
    });

    $("btnAddFlagRow").addEventListener("click", () => {
      const grp = state.filteredGroups[state.currentGroupIdx];
      if (!grp) return;
      const raw = window.prompt(`Masukkan nomor foto yang ingin ditandai (1 s.d. ${grp.items.length}):`, "");
      if (!raw) return;
      const num = parseInt(raw.trim(), 10);
      if (isNaN(num) || num < 1 || num > grp.items.length) {
        showToast(`Nomor harus antara 1 sampai ${grp.items.length}`);
        return;
      }
      if (!state.draftFlags[num]) {
        state.draftFlags[num] = { species: "", note: "" };
      }
      renderNumberedGridAndDecisionSync(grp);
      const inp = document.querySelector(`[data-flag-species="${num}"]`);
      if (inp) inp.focus();
    });

    $("btnGroupAllBenar").addEventListener("click", handleGroupAllBenar);
    $("btnSaveGroupMixed").addEventListener("click", handleSaveGroupMixed);
    $("btnResetGroupDecision").addEventListener("click", () => {
      const grp = state.filteredGroups[state.currentGroupIdx];
      if (grp) deleteGroupBatch(grp);
    });

    // Focus 1-by-1 mode events
    $("speciesSearchInput").addEventListener("input", (e) => {
      state.speciesSearch = e.target.value;
      renderSpeciesSidebar();
    });

    $("speciesSidebarList").addEventListener("click", (e) => {
      const btn = e.target.closest(".species-item");
      if (!btn) return;
      state.selectedSpecies = btn.dataset.species;
      recomputeFilteredItems(true);
      renderAll();
      $("focusSidebar").classList.remove("open");
    });

    $("statusFilterGroup").addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      state.statusFilter = btn.dataset.status;
      document.querySelectorAll("#statusFilterGroup .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
      recomputeFilteredItems(true);
      renderAll();
    });

    $("categoryFilter").addEventListener("change", (e) => {
      state.categoryFilter = e.target.value;
      recomputeFilteredItems(true);
      renderAll();
    });

    $("partFilter").addEventListener("change", (e) => {
      state.partFilter = e.target.value;
      recomputeFilteredItems(true);
      renderAll();
    });

    $("btnResetFilters").addEventListener("click", () => {
      state.statusFilter = "all";
      state.categoryFilter = "all";
      state.partFilter = "all";
      $("categoryFilter").value = "all";
      $("partFilter").value = "all";
      document.querySelectorAll("#statusFilterGroup .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.status === "all"));
      recomputeFilteredItems(true);
      renderAll();
    });

    $("btnPrev").addEventListener("click", () => {
      if (state.currentIndex > 0) {
        state.currentIndex -= 1;
        renderCurrentSpecimen();
      }
    });

    $("btnNext").addEventListener("click", () => {
      if (state.currentIndex < state.filteredItems.length - 1) {
        state.currentIndex += 1;
        renderCurrentSpecimen();
      }
    });

    $("btnNextPending").addEventListener("click", () => {
      const n = state.filteredItems.length;
      if (n === 0) return;
      for (let off = 1; off <= n; off++) {
        const idx = (state.currentIndex + off) % n;
        if (!state.records[state.filteredItems[idx].id]) {
          state.currentIndex = idx;
          renderCurrentSpecimen();
          return;
        }
      }
      showToast("Semua foto pada spesies ini sudah divalidasi!");
    });

    $("filmstrip").addEventListener("click", (e) => {
      const btn = e.target.closest(".thumb-btn");
      if (!btn) return;
      state.currentIndex = Number(btn.dataset.idx);
      renderCurrentSpecimen();
    });

    $("btnToggleCanvasBg").addEventListener("click", () => {
      state.canvasBgIdx = (state.canvasBgIdx + 1) % CANVAS_BGS.length;
      $("imageStage").className = `image-stage ${CANVAS_BGS[state.canvasBgIdx]}`;
      $("btnToggleCanvasBg").textContent = CANVAS_BG_LABELS[state.canvasBgIdx];
    });

    $("btnZoomImage").addEventListener("click", () => {
      const item = state.filteredItems[state.currentIndex];
      if (item) openZoomModal(`${item.species_display} — ${item.filename}`, mediaUrl(item));
    });

    $("mainImage").addEventListener("click", () => {
      const item = state.filteredItems[state.currentIndex];
      if (item) openZoomModal(`${item.species_display} — ${item.filename}`, mediaUrl(item));
    });

    $("refStrip").addEventListener("click", (e) => {
      const btn = e.target.closest(".ref-thumb");
      if (!btn) return;
      const item = state.filteredItems[state.currentIndex];
      if (item) openCompareModal(item, btn.dataset.refUrl, btn.dataset.refCam, btn.dataset.refPart);
    });

    $("btnChoiceBenar").addEventListener("click", async () => {
      const item = state.filteredItems[state.currentIndex];
      if (!item) return;
      const ok = await saveDecisionSingle(item.id, "benar", item.species_display, "");
      if (!ok) return;
      showToast(`✓ Disimpan Benar: ${item.species_display}`);
      if (state.statusFilter === "pending") recomputeFilteredItems(false);
      else if ($("autoAdvanceToggle").checked && state.currentIndex < state.filteredItems.length - 1) state.currentIndex += 1;
      renderAll();
    });

    $("btnChoiceLain").addEventListener("click", () => {
      $("btnChoiceBenar").classList.remove("selected");
      $("btnChoiceLain").classList.add("selected");
      $("otherSpeciesBox").classList.remove("hidden");
      $("correctSpeciesInput").focus();
      updateSuggestions($("correctSpeciesInput").value);
    });

    $("btnSaveOther").addEventListener("click", async () => {
      const item = state.filteredItems[state.currentIndex];
      if (!item) return;
      const sp = $("correctSpeciesInput").value.trim();
      const note = $("validatorNoteInput").value.trim();
      if (!sp) {
        showToast("Mohon ketik nama spesies yang benar");
        $("correctSpeciesInput").focus();
        return;
      }
      const ok = await saveDecisionSingle(item.id, "spesies_lain", sp, note);
      if (!ok) return;
      closeSuggestions();
      showToast(`✗ Disimpan sebagai: ${sp}`);
      if (state.statusFilter === "pending") recomputeFilteredItems(false);
      else if ($("autoAdvanceToggle").checked && state.currentIndex < state.filteredItems.length - 1) state.currentIndex += 1;
      renderAll();
    });

    $("btnResetDecision").addEventListener("click", () => {
      const item = state.filteredItems[state.currentIndex];
      if (item) deleteDecisionSingle(item.id);
    });

    document.querySelectorAll(".quick-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        $("correctSpeciesInput").value = chip.dataset.fill;
        closeSuggestions();
        $("correctSpeciesInput").focus();
      });
    });

    const spInput = $("correctSpeciesInput");
    spInput.addEventListener("input", (e) => updateSuggestions(e.target.value));
    spInput.addEventListener("focus", (e) => updateSuggestions(e.target.value));
    spInput.addEventListener("keydown", (e) => {
      const dd = $("speciesSuggestions");
      const visible = !dd.classList.contains("hidden");
      const opts = dd.querySelectorAll(".suggestion-item");
      if (e.key === "ArrowDown" && visible && opts.length > 0) {
        e.preventDefault();
        state.suggestionIndex = (state.suggestionIndex + 1) % opts.length;
        opts.forEach((el, idx) => el.classList.toggle("highlighted", idx === state.suggestionIndex));
      } else if (e.key === "ArrowUp" && visible && opts.length > 0) {
        e.preventDefault();
        state.suggestionIndex = (state.suggestionIndex - 1 + opts.length) % opts.length;
        opts.forEach((el, idx) => el.classList.toggle("highlighted", idx === state.suggestionIndex));
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (visible && state.suggestionIndex >= 0 && opts[state.suggestionIndex]) {
          spInput.value = opts[state.suggestionIndex].dataset.sugVal;
          closeSuggestions();
        } else {
          $("btnSaveOther").click();
        }
      }
    });

    $("speciesSuggestions").addEventListener("mousedown", (e) => {
      const item = e.target.closest(".suggestion-item");
      if (!item) return;
      e.preventDefault();
      $("correctSpeciesInput").value = item.dataset.sugVal;
      closeSuggestions();
    });

    $("gallerySearchInput").addEventListener("input", (e) => {
      state.gallerySearch = e.target.value;
      renderSpeciesGallery();
    });

    $("speciesGalleryGrid").addEventListener("click", (e) => {
      const card = e.target.closest("[data-open-species-group]");
      if (!card) return;
      const sp = card.dataset.openSpeciesGroup;
      const firstGrp = state.allGroups.find((g) => g.species === sp);
      if (firstGrp) {
        selectGroupByKey(firstGrp.key);
        switchView("group");
      }
    });

    $("summaryStatusFilter").addEventListener("change", (e) => {
      state.summaryStatusFilter = e.target.value;
      renderSummaryView();
    });

    $("summarySearchInput").addEventListener("input", (e) => {
      state.summarySearch = e.target.value;
      renderSummaryView();
    });

    $("summaryTableBody").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-jump-gkey]");
      if (!btn) return;
      selectGroupByKey(btn.dataset.jumpGkey);
      switchView("group");
    });

    $("btnCloseModal").addEventListener("click", closeModal);
    $("modalBackdrop").addEventListener("click", closeModal);

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeModal();
        closeSuggestions();
        return;
      }
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (!$("compareModal").classList.contains("hidden")) return;

      if (state.activeView === "group") {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          $("btnGrpPrev").click();
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          $("btnGrpNext").click();
        }
      } else if (state.activeView === "focus") {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          $("btnPrev").click();
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          $("btnNext").click();
        } else if (e.key === "b" || e.key === "B" || e.key === "1") {
          e.preventDefault();
          $("btnChoiceBenar").click();
        } else if (e.key === "s" || e.key === "S" || e.key === "2") {
          e.preventDefault();
          $("btnChoiceLain").click();
        } else if (e.key === "z" || e.key === "Z") {
          e.preventDefault();
          $("btnZoomImage").click();
        }
      }
    });
  }

  bindEvents();
  loadInitialData().catch((err) => {
    console.error(err);
    showToast("Gagal memuat data validator: " + err.message);
  });
})();
