/**
 * Workspace 4: Master / 1-Click PO Import / Archive & Restore / Print / Branches / Cloud Settings
 */
(function () {
  "use strict";

  let xlsxLoadPromise = null;

  // Lazy-load SheetJS ONLY when user imports an .xlsx/.xls file (0 overhead on normal page load!)
  function ensureSheetJS() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (xlsxLoadPromise) return xlsxLoadPromise;
    xlsxLoadPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js";
      s.onload = () => (window.XLSX ? resolve(window.XLSX) : reject(new Error("XLSX library failed to initialize")));
      s.onerror = () => reject(new Error("Failed to load Excel parser (check internet connection)"));
      document.head.appendChild(s);
    });
    return xlsxLoadPromise;
  }

  // ================= MAIN ADMIN RENDER =================
  function renderAdmin() {
    const app = window.POApp;
    if (app.state.activeTab !== "admin") return;

    const { esc, fmtTime } = app;
    const active = app.getActiveMergedItems();
    const archived = app.getArchivedMergedItems();

    const checkedSkus = active.filter((x) => x.checkedCtn > 0 || x.checkedPcs > 0).length;
    const totalPoCtn = Math.round(active.reduce((s, x) => s + (Number(x.poCtn) || 0), 0) * 100) / 100;
    const totalChkCtn = Math.round(active.reduce((s, x) => s + (Number(x.checkedCtn) || 0), 0) * 100) / 100;
    const pendingTasks = active.filter((x) => x.dispatchStatus === "pending");
    const inProgTasks = active.filter((x) => x.dispatchStatus === "in_progress" || x.dispatchStatus === "on_hold");
    const completedTasks = active
      .filter((x) => x.dispatchStatus === "completed")
      .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));

    const importedCount = Object.keys(app.state.items).filter((k) => k.startsWith("IMP")).length;

    const branchesHtml = app.state.branches
      .map(
        (b, idx) =>
          `<span class="bm-pill">
            <span>${idx + 1}. ${esc(b)}</span>
            <button type="button" data-br-up="${idx}" title="Move Left">◀</button>
            <button type="button" data-br-del="${idx}" title="Remove Branch">✕</button>
          </span>`
      )
      .join("");

    const completedHtml = completedTasks.length
      ? completedTasks
          .map(
            (it) =>
              `<div class="log-row" style="padding:8px 10px;">
                <div>
                  <strong>${esc(it.modelCode)}</strong> — ${esc(it.nameEn)}
                  <div style="font-size:11px;color:var(--muted);">${esc(it.vendor)} · ${fmtTime(it.completedAt)} · ${it.allocBranches.length} branches</div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button type="button" class="btn btn-outline btn-xs" data-arch-one="${esc(it.id)}" title="Archive so it hides from active tabs">🗄️ Archive</button>
                  <button type="button" class="btn btn-outline btn-xs" data-reopen="${esc(it.id)}">🔄 Reopen</button>
                  <button type="button" class="btn btn-soft-red btn-xs" data-del-archive="${esc(it.id)}">🗑️ Delete</button>
                </div>
              </div>`
          )
          .join("")
      : `<div class="muted-note">No active completed tasks (archived items are stored in the Archive Vault).</div>`;

    const wrap = document.getElementById("adminContainer");
    wrap.innerHTML = `
      <!-- KPI OVERVIEW -->
      <div class="admin-card">
        <h3>📊 Live Active Progress — ${esc(app.state.containerId)}</h3>
        <div class="kpi-grid">
          <div class="kpi-tile"><div class="n">${active.length}</div><div class="l">Active SKUs${importedCount ? ` (+${importedCount} imported)` : ""}</div></div>
          <div class="kpi-tile"><div class="n" style="color:var(--teal);">${totalChkCtn} / ${totalPoCtn}</div><div class="l">Checked / PO CTN</div></div>
          <div class="kpi-tile"><div class="n" style="color:var(--amber);">${pendingTasks.length} / ${inProgTasks.length}</div><div class="l">Pending / Active+Hold</div></div>
          <div class="kpi-tile"><div class="n" style="color:var(--muted);">${archived.length}</div><div class="l">Archived SKUs</div></div>
        </div>
        <div style="margin-top:8px;font-size:12px;color:var(--muted);">Active Checked SKUs: ${checkedSkus} / ${active.length} · Completed (not archived): ${completedTasks.length}</div>
      </div>

      <!-- 1-CLICK IMPORT & ARCHIVE MANAGEMENT (LONG-TERM USE) -->
      <div class="admin-card" style="border-left:4px solid var(--teal);">
        <h3>📦 Long-Term PO Management (Import New / Archive Old)</h3>
        <p class="muted-note" style="margin-bottom:10px;">
          • <strong>Import New PO</strong>: Safely append new Excel / CSV / JSON / pasted orders into the live list — <strong>never touches existing checked data</strong>.<br>
          • <strong>Archive Old Orders</strong>: Hide old checked/completed orders from Checker, Boss &amp; Dispatch while preserving all records (100% restorable anytime).
        </p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="btnOpenImport" class="btn btn-teal">📥 1-Click Import New PO</button>
          <button type="button" id="btnOpenArchive" class="btn btn-primary">🗄️ Archive Old Orders (${archived.length} archived)</button>
          <button type="button" id="btnDlImportTpl" class="btn btn-outline btn-sm" style="height:40px;">📄 Download Excel Template (.xlsx)</button>
        </div>
      </div>

      <!-- PRINT & EXPORT -->
      <div class="admin-card">
        <h3>🖨️ Print &amp; Export (English / Bilingual A4)</h3>
        <p class="muted-note" style="margin-bottom:10px;">Print live updated data with English translations, thumbnails, barcodes, checked counts, RSP, and branch allocations.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="btnPrintPo" class="btn btn-primary btn-sm">🖨️ Print PO Checklist (A4)</button>
          <button type="button" id="btnPrintDispatch" class="btn btn-indigo btn-sm">🚚 Print Item Distribution Sheet (A4)</button>
          <button type="button" id="btnExportCsv" class="btn btn-teal btn-sm">📥 Export Excel / CSV (All Data)</button>
          <a href="./exports/MBS26-A-9M_PO_Printable_A4.html" target="_blank" class="btn btn-outline btn-sm" style="text-decoration:none;">📄 Open Standalone A4 Catalog</a>
        </div>
      </div>

      <!-- COMPLETED ARCHIVE (ACTIVE) -->
      <div class="admin-card">
        <h3>
          <span>✅ Active Completed Dispatch (${completedTasks.length})</span>
          ${completedTasks.length ? `<button type="button" id="btnQuickArchCompleted" class="btn btn-outline btn-xs">🗄️ Archive All ${completedTasks.length}</button>` : ""}
        </h3>
        <div class="log-list" style="max-height:240px;">
          ${completedHtml}
        </div>
      </div>

      <!-- DYNAMIC BRANCHES MANAGER -->
      <div class="admin-card">
        <h3>🏢 Branch List (${app.state.branches.length} Branches · Add Anytime)</h3>
        <div class="branch-mgr-list">${branchesHtml}</div>
        <div class="inline-form">
          <input type="text" id="inNewBranch" placeholder="Enter new branch name (e.g. KUANTAN 2)..." />
          <button type="button" id="btnAddBranch" class="btn btn-teal btn-sm" style="height:38px;">+ Add Branch</button>
        </div>
      </div>

      <!-- CLOUD CONFIG -->
      <div class="admin-card">
        <h3>☁️ Cloud Sync (Firebase RTDB + Google Drive / Sheet)</h3>
        <p class="muted-note" style="margin-bottom:10px;">
          • <strong>Firebase Realtime Database</strong>: Real-time sync across all phones with ultra-low quota usage.<br>
          • <strong>Google Apps Script</strong>: Compresses &amp; uploads photos to Google Drive and syncs master table to Google Sheet.
        </p>
        <div class="form-stack">
          <div class="field">
            <label for="inFbUrl">1. Firebase Realtime Database URL</label>
            <input type="url" id="inFbUrl" value="${esc(app.state.cloud.firebaseDatabaseURL)}" placeholder="https://chinapocheckpage-default-rtdb.asia-southeast1.firebasedatabase.app" />
          </div>
          <div class="field">
            <label for="inGasUrl">2. Google Apps Script Web App URL</label>
            <input type="url" id="inGasUrl" value="${esc(app.state.cloud.gasWebAppURL)}" placeholder="https://script.google.com/macros/s/.../exec" />
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="btnSaveCloud" class="btn btn-primary btn-sm">💾 Save &amp; Connect</button>
            <button type="button" id="btnSyncSheet" class="btn btn-green btn-sm">📊 Sync to Google Sheet</button>
            <button type="button" id="btnTestGas" class="btn btn-outline btn-sm">🔌 Test GAS</button>
            <button type="button" id="btnShareLink" class="btn btn-soft-blue btn-sm">🔗 Copy Team Share Link</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;padding-top:6px;border-top:1px dashed var(--line);">
            ${window.APP_CLOUD_CONFIG?.googleSheetURL ? `<a href="${esc(window.APP_CLOUD_CONFIG.googleSheetURL)}" target="_blank" class="btn btn-outline btn-xs" style="text-decoration:none;">📗 Open Google Sheet</a>` : ""}
            ${window.APP_CLOUD_CONFIG?.googleDriveFolderURL ? `<a href="${esc(window.APP_CLOUD_CONFIG.googleDriveFolderURL)}" target="_blank" class="btn btn-outline btn-xs" style="text-decoration:none;">📁 Open Drive Photos</a>` : ""}
            <button type="button" id="btnSeedFb" class="btn btn-outline btn-xs">📤 Seed All SKUs to Firebase</button>
            <button type="button" id="btnClearAllLive" class="btn btn-soft-red btn-xs">🧹 Reset All Cloud Test Data</button>
            <button type="button" id="btnResetLocal" class="btn btn-outline btn-xs">Clear Local Cache</button>
          </div>
        </div>
      </div>
    `;

    // Wire Long-Term Import / Archive buttons
    document.getElementById("btnOpenImport").addEventListener("click", openImportDialog);
    document.getElementById("btnOpenArchive").addEventListener("click", () => openArchiveDialog("archive"));
    document.getElementById("btnDlImportTpl").addEventListener("click", downloadImportTemplate);
    document.getElementById("btnQuickArchCompleted")?.addEventListener("click", async () => {
      const ids = completedTasks.map((x) => x.id);
      if (!ids.length) return;
      if (!window.confirm(`Archive all ${ids.length} completed items?\n\nThey will hide from Checker, Boss & Dispatch tabs (all records kept safely in Archive Vault).`)) return;
      await app.setItemsArchived(ids, true);
      app.toast(`🗄️ Archived ${ids.length} completed items!`, "ok");
    });

    // Print / Export
    document.getElementById("btnPrintPo").addEventListener("click", () => openPrintDialog("po"));
    document.getElementById("btnPrintDispatch").addEventListener("click", () => openPrintDialog("dispatch"));
    document.getElementById("btnExportCsv").addEventListener("click", exportCsvExcel);

    // Completed list actions
    wrap.querySelectorAll("[data-arch-one]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const it = app.getMergedItem(btn.dataset.archOne);
        await app.setItemsArchived([btn.dataset.archOne], true);
        app.toast(`🗄️ Archived ${it?.modelCode || "item"}!`, "ok");
      });
    });
    wrap.querySelectorAll("[data-reopen]").forEach((btn) => {
      btn.addEventListener("click", () => {
        app.updateLive(btn.dataset.reopen, {
          dispatchStatus: "on_hold",
          completedAt: 0,
        });
        app.toast("Reopened back to On Hold!", "ok");
      });
    });
    wrap.querySelectorAll("[data-del-archive]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const it = app.getMergedItem(btn.dataset.delArchive);
        if (!window.confirm(`Delete "${it?.modelCode || ""}" record & reset its test data from Firebase?`)) return;
        app.removeLive(btn.dataset.delArchive);
        app.toast(`Deleted & reset ${it?.modelCode || "item"}`, "warn");
      });
    });

    // Branch manager
    const addBr = () => {
      const inp = document.getElementById("inNewBranch");
      const name = inp.value.trim().toUpperCase();
      if (!name) return;
      if (app.state.branches.includes(name)) {
        app.toast("Branch already exists.", "warn");
        return;
      }
      app.saveBranches([...app.state.branches, name]);
      inp.value = "";
      app.toast(`Added branch: ${name}`, "ok");
    };
    document.getElementById("btnAddBranch").addEventListener("click", addBr);
    document.getElementById("inNewBranch").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (app.isImeEnter(e)) return;
        addBr();
      }
    });
    wrap.querySelectorAll("[data-br-up]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.dataset.brUp, 10);
        if (idx <= 0) return;
        const arr = [...app.state.branches];
        [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
        app.saveBranches(arr);
      });
    });
    wrap.querySelectorAll("[data-br-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.dataset.brDel, 10);
        const name = app.state.branches[idx];
        if (!window.confirm(`Remove branch "${name}"?`)) return;
        const arr = app.state.branches.filter((_, i) => i !== idx);
        app.saveBranches(arr);
        app.toast(`Removed branch: ${name}`, "warn");
      });
    });

    // Cloud config
    document.getElementById("btnSaveCloud").addEventListener("click", () => {
      const fb = document.getElementById("inFbUrl").value.trim();
      const gas = document.getElementById("inGasUrl").value.trim();
      app.saveCloudConfig(fb, gas);
      app.toast("Cloud configuration saved!", "ok");
    });
    document.getElementById("btnSyncSheet").addEventListener("click", async () => {
      try {
        const res = await app.syncToGoogleSheet();
        if (res?.sheetUrl) {
          if (window.confirm(`Synced ${res.syncedRows} items to Google Sheet!\nOpen Google Sheet now?`)) {
            window.open(res.sheetUrl, "_blank");
          }
        }
      } catch (err) {
        app.toast("Sync failed: " + err.message, "err");
      }
    });
    document.getElementById("btnTestGas").addEventListener("click", async () => {
      try {
        const res = await app.pingGas();
        if (res.ok) {
          app.toast(`GAS Connected! Sheet: ${res.sheetName}`, "ok");
        } else {
          app.toast("GAS Error: " + res.error, "err");
        }
      } catch (err) {
        app.toast("Cannot reach GAS: " + err.message, "err");
      }
    });
    document.getElementById("btnShareLink").addEventListener("click", () => {
      const base = window.location.origin + window.location.pathname;
      const p = new URLSearchParams();
      if (app.state.cloud.firebaseDatabaseURL) p.set("fb", app.state.cloud.firebaseDatabaseURL);
      if (app.state.cloud.gasWebAppURL) p.set("gas", app.state.cloud.gasWebAppURL);
      const url = p.toString() ? `${base}?${p.toString()}` : base;
      navigator.clipboard?.writeText(url).then(
        () => app.toast("Copied team auto-config link! Share via WhatsApp.", "ok"),
        () => window.prompt("Copy this link:", url)
      );
    });
    document.getElementById("btnSeedFb").addEventListener("click", async () => {
      try {
        await app.seedContainerToFirebase();
      } catch (err) {
        app.toast("Firebase seed failed: " + err.message, "err");
      }
    });
    document.getElementById("btnClearAllLive").addEventListener("click", async () => {
      if (!window.confirm("⚠️ DANGER: Clear ALL live checking, allocation & dispatch records in Firebase?\n\nOnly use this to wipe test data — do NOT click if you have real warehouse work saved!")) return;
      if (!window.confirm("Second confirmation: Are you 100% sure you want to wipe ALL live cloud records?")) return;
      try {
        await app.clearAllLiveTestData();
      } catch (err) {
        app.toast("Failed to clear test data: " + err.message, "err");
      }
    });
    document.getElementById("btnResetLocal").addEventListener("click", () => {
      if (!window.confirm("Clear local browser cache and reload from Firebase? (Cloud data is untouched.)")) return;
      localStorage.removeItem("chinaPo_local_state_v1");
      window.location.reload();
    });
  }

  // ================= OFFICIAL TEMPLATE DOWNLOAD & 1-CLICK PO IMPORT ENGINE =================
  const OFFICIAL_HEADERS = [
    "PO No",
    "Vendor",
    "Model Code",
    "Name (EN)",
    "Name (ZH)",
    "Barcode / ISBN",
    "Qty/Ctn",
    "PO Ctn",
    "PO Total",
    "Cost RMB",
    "Notes",
  ];

  async function downloadImportTemplate() {
    const app = window.POApp;
    const sampleRow = [
      "SAMPLE-PO-01",
      "SAMPLE VENDOR",
      "AB-100",
      "Example Gel Pen 0.5mm Black (Overwrite or delete this row)",
      "示例中性笔0.5mm黑",
      "6949029900001",
      144,
      2,
      288,
      1.2,
      "SAMPLE ROW - auto-skipped if unchanged",
    ];
    const guideRows = [
      ["China PO Official Import Template — Guide"],
      [""],
      ["Column", "Description"],
      ["PO No", "PO number (optional — if blank, uses Default PO No entered on upload)"],
      ["Vendor", "Supplier name (optional — if blank, uses Default Vendor entered on upload)"],
      ["Model Code *", "REQUIRED — Carton item / model code"],
      ["Name (EN) *", "REQUIRED — English product name"],
      ["Name (ZH)", "Optional — Chinese product name"],
      ["Barcode / ISBN", "Optional — Enter as text (e.g. 6949029900001)"],
      ["Qty/Ctn", "Units per carton (e.g. 144)"],
      ["PO Ctn", "Ordered cartons (e.g. 2 or 0.5)"],
      ["PO Total", "Total units (leave blank to auto-calculate Qty/Ctn × PO Ctn)"],
      ["Cost RMB", "Unit cost in RMB (e.g. 1.20)"],
      ["Notes", "Optional remarks"],
      [""],
      ["Tip", "Keep Row 1 headers unchanged for 100% accurate import. Uploading appends new SKUs and NEVER modifies existing live data!"],
    ];

    // 1. Prefer the pre-styled static Excel template if hosted on GitHub Pages (colors, formulas, @ text barcode rows)
    try {
      const resp = await fetch("./exports/ChinaPO_Import_Template.xlsx", { cache: "no-cache" });
      if (resp.ok) {
        const blob = await resp.blob();
        if (blob.size > 1000) {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = "ChinaPO_Import_Template.xlsx";
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1500);
          app.toast("Downloaded ChinaPO_Import_Template.xlsx!", "ok");
          return;
        }
      }
    } catch (_) {
      // Fall through to client-side SheetJS generation
    }

    // 2. Fallback: generate real 2-sheet .xlsx dynamically in-browser via SheetJS
    try {
      app.toast("Generating official Excel template (.xlsx)...");
      const XLSX = await ensureSheetJS();
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([OFFICIAL_HEADERS, sampleRow]);
      ws["!cols"] = [
        { wch: 16 }, { wch: 22 }, { wch: 16 }, { wch: 36 }, { wch: 26 },
        { wch: 18 }, { wch: 10 }, { wch: 10 }, { wch: 11 }, { wch: 11 }, { wch: 26 },
      ];
      // Force Barcode cell as text string format
      if (ws["F2"]) {
        ws["F2"].t = "s";
        ws["F2"].z = "@";
      }
      XLSX.utils.book_append_sheet(wb, ws, "PO_Import");

      const wsGuide = XLSX.utils.aoa_to_sheet(guideRows);
      wsGuide["!cols"] = [{ wch: 20 }, { wch: 76 }];
      XLSX.utils.book_append_sheet(wb, wsGuide, "Instructions");

      XLSX.writeFile(wb, "ChinaPO_Import_Template.xlsx");
      app.toast("Downloaded ChinaPO_Import_Template.xlsx!", "ok");
    } catch (err) {
      // Offline fallback to CSV template
      const csv = "\uFEFF" + [OFFICIAL_HEADERS, sampleRow].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "ChinaPO_Import_Template.csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      app.toast("Downloaded CSV Template (offline fallback).", "warn");
    }
  }

  function parseCsvText(text) {
    // Handles both comma-separated CSV and tab-separated Excel/Sheet paste cleanly!
    const clean = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const firstLines = clean.split("\n").slice(0, 5).join("\n");
    const delim = (firstLines.match(/\t/g) || []).length >= (firstLines.match(/,/g) || []).length && firstLines.includes("\t") ? "\t" : ",";

    const rows = [];
    let row = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"' && clean[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delim) {
          row.push(cur.trim());
          cur = "";
        } else if (ch === "\n") {
          row.push(cur.trim());
          if (row.some((c) => c !== "")) rows.push(row);
          row = [];
          cur = "";
        } else {
          cur += ch;
        }
      }
    }
    row.push(cur.trim());
    if (row.some((c) => c !== "")) rows.push(row);
    return rows;
  }

  function parseNumVal(v) {
    if (typeof v === "number" && !Number.isNaN(v)) return v;
    const s = String(v ?? "").replace(/[,¥￥$RM\s]/gi, "");
    const m = s.match(/-?\d+(?:\.\d+)?/);
    return m ? parseFloat(m[0]) : 0;
  }

  function mapHeaderKey(rawHeader) {
    const h = String(rawHeader || "").toLowerCase().replace(/\s+/g, " ").trim();
    if (!h) return null;
    if (/^(id|no\.?|#|序号|编号|序 号)$/.test(h)) return "seq";
    if (/(model|item\s*no|ref\.?|货号|型号|样品编号|客户货号|货物型号)/.test(h)) return "modelCode";
    if (/(name\s*\(en\)|english|en\s*name|英文)/.test(h)) return "nameEn";
    if (/(name\s*\(zh\)|中文|品名|商品名称|存货名称|样品名称|货物品名)/.test(h)) return "nameZh";
    if (/(description|desc|product\s*name|specification|name)/.test(h)) return "nameEn";
    if (/(vendor|supplier|供应商|卖方|品牌)/.test(h)) return "vendor";
    if (/(po\s*no|po\s*#|order\s*no|单号|订单号|invoice\s*no)/.test(h)) return "poNo";
    if (/(barcode|isbn|ean|upc|条码|条形码)/.test(h)) return "barcode";
    if (/(qty\s*\/\s*ctn|pcs\s*\/\s*ctn|qty\s*per|unid\s*\/\s*caja|每箱|装箱|每件数量|外箱装量|单件数量|规格)/.test(h)) return "qtyPerCtn";
    if (/(po\s*ctn|ctn|carton|caja|箱数|件数)/.test(h)) return "poCtn";
    if (/(po\s*total|total\s*qty|t\.?\s*qty|unid\s*total|总数量|总数|数量)/.test(h)) return "poTotalQty";
    if (/(cost|unit\s*price|u\.?\s*price|u\.?\s*rice|exw|precio(?!\s*total)|price|单价|价格|原价)/.test(h) && !/(amount|total|金额)/.test(h)) return "costRmb";
    if (/(note|remark|备注|要求)/.test(h)) return "notes";
    return null;
  }

  function cleanBarcodeVal(v) {
    if (v === null || v === undefined || v === "") return "";
    if (typeof v === "number" && Number.isFinite(v)) {
      return Math.round(v).toString();
    }
    let s = String(v).trim().replace(/^'/, "");
    // Rescue scientific notation if Excel formatted a 13-digit EAN as 6.94903E+12
    if (/^\d+(?:\.\d+)?e\+\d+$/i.test(s)) {
      const n = Number(s);
      if (Number.isFinite(n)) return Math.round(n).toString();
    }
    if (/^\d+\.0+$/.test(s)) s = s.replace(/\.0+$/, "");
    return s;
  }

  function extractRowsToItems(matrix, defaults = {}) {
    if (!Array.isArray(matrix) || !matrix.length) {
      return { items: [], isOfficialTemplate: false, matchedCols: 0, skippedSamples: 0, warnings: [] };
    }

    // 1. Check exact Official Template header match first (Row 0 or within top 5 rows)
    const officialNorm = OFFICIAL_HEADERS.map((x) => x.toLowerCase().trim());
    let headerIdx = -1;
    let bestMap = {};
    let isOfficialTemplate = false;
    let matchedCols = 0;

    for (let r = 0; r < Math.min(5, matrix.length); r++) {
      const row = (matrix[r] || []).map((c) => String(c ?? "").toLowerCase().trim());
      const hits = officialNorm.filter((h) => row.includes(h)).length;
      if (hits >= 8) {
        headerIdx = r;
        isOfficialTemplate = true;
        matchedCols = hits;
        const idxOf = (name) => row.indexOf(name.toLowerCase());
        bestMap = {
          poNo: idxOf("PO No"),
          vendor: idxOf("Vendor"),
          modelCode: idxOf("Model Code"),
          nameEn: idxOf("Name (EN)"),
          nameZh: idxOf("Name (ZH)"),
          barcode: idxOf("Barcode / ISBN") >= 0 ? idxOf("Barcode / ISBN") : idxOf("Barcode"),
          qtyPerCtn: idxOf("Qty/Ctn"),
          poCtn: idxOf("PO Ctn"),
          poTotalQty: idxOf("PO Total"),
          costRmb: idxOf("Cost RMB"),
          notes: idxOf("Notes"),
        };
        break;
      }
    }

    // 2. Fallback smart header detection (for general supplier Excels / CSVs)
    if (!isOfficialTemplate) {
      let bestScore = 0;
      const scanLimit = Math.min(20, matrix.length);
      for (let r = 0; r < scanLimit; r++) {
        const row = matrix[r] || [];
        const colMap = {};
        let score = 0;
        row.forEach((cell, c) => {
          const key = mapHeaderKey(cell);
          if (key && key !== "seq" && colMap[key] === undefined) {
            colMap[key] = c;
            score++;
          }
        });
        if (score >= 2 && score > bestScore) {
          bestScore = score;
          headerIdx = r;
          bestMap = colMap;
          matchedCols = score;
        }
      }
    }

    const startRow = headerIdx >= 0 ? headerIdx + 1 : 0;
    if (headerIdx < 0) {
      bestMap = {
        poNo: 0, vendor: 1, modelCode: 2, nameEn: 3, nameZh: 4,
        barcode: 5, qtyPerCtn: 6, poCtn: 7, poTotalQty: 8, costRmb: 9, notes: 10,
      };
    }

    const items = [];
    const warnings = [];
    let skippedSamples = 0;
    const skipWords = /^(total|subtotal|grand\s*total|合计|总计|小计|备注|remarks?|客户|地址|电话|付款|唛头)/i;

    for (let r = startRow; r < matrix.length; r++) {
      const row = matrix[r] || [];
      if (!row.some((c) => String(c ?? "").trim() !== "")) continue;

      const getRaw = (k) => (bestMap[k] !== undefined && bestMap[k] >= 0 ? row[bestMap[k]] : "");
      const get = (k) => String(getRaw(k) ?? "").trim();

      const firstNonEmpty = row.find((c) => String(c ?? "").trim() !== "") || "";
      if (skipWords.test(String(firstNonEmpty).trim())) continue;
      if (!isOfficialTemplate && r === startRow && /(model\s*no|description|qty\/ctn|货号|品名|箱数)/i.test(row.join(" "))) continue;

      const poNo = get("poNo") || defaults.poNo || "";
      const vendor = get("vendor") || defaults.vendor || "";
      const modelCode = get("modelCode");
      const nameEn = get("nameEn");
      const nameZh = get("nameZh");
      const barcode = cleanBarcodeVal(getRaw("barcode"));
      const qtyPerCtn = parseNumVal(getRaw("qtyPerCtn"));
      const poCtn = parseNumVal(getRaw("poCtn"));
      let poTotalQty = parseNumVal(getRaw("poTotalQty"));
      const costRmb = parseNumVal(getRaw("costRmb"));
      const notes = get("notes");

      // Auto-skip unmodified template sample row cleanly
      if (poNo.toUpperCase() === "SAMPLE-PO-01" || vendor.toUpperCase() === "SAMPLE VENDOR" || notes.toUpperCase().includes("SAMPLE ROW")) {
        skippedSamples++;
        continue;
      }

      if (!modelCode && !nameEn && !nameZh) continue;
      if (qtyPerCtn === 0 && poCtn === 0 && poTotalQty === 0 && costRmb === 0 && !modelCode) continue;

      if (!modelCode) warnings.push(`Row ${r + 1}: Missing Model Code (auto-filled from name)`);
      if (poCtn === 0 && poTotalQty === 0) warnings.push(`Row ${r + 1} (${modelCode || nameEn}): PO Ctn is 0`);

      if (!poTotalQty && qtyPerCtn && poCtn) {
        poTotalQty = Math.round(qtyPerCtn * poCtn * 100) / 100;
      }
      const computedCtn = poCtn || (poTotalQty && qtyPerCtn ? Math.round((poTotalQty / qtyPerCtn) * 100) / 100 : 0);

      items.push({
        poNo,
        vendor,
        modelCode: modelCode || (nameEn || nameZh).slice(0, 14),
        nameEn: nameEn || nameZh || modelCode,
        nameZh: nameZh || nameEn || modelCode,
        barcode,
        qtyPerCtn,
        poCtn: computedCtn,
        poTotalQty: poTotalQty || Math.round(qtyPerCtn * computedCtn * 100) / 100,
        costRmb,
        notes,
      });
    }
    return { items, isOfficialTemplate, matchedCols, skippedSamples, warnings };
  }

  function openImportDialog() {
    const app = window.POApp;
    const { esc } = app;
    const todayTag = new Date().toISOString().slice(0, 10);
    let parsedItems = [];

    const body = document.getElementById("dlgImportBody");
    body.innerHTML = `
      <div class="po-ref-banner exact" style="margin-bottom:10px;">
        <span>🛡️ <strong>Safe Append Only</strong>: New POs get unique IDs — all existing checked, allocated &amp; photo records remain 100% untouched!</span>
      </div>

      <div class="section-box" style="background:#f0fdfa;border-color:#99f6e4;">
        <div class="section-title"><span>Step 1 · Download Official Excel Template (.xlsx)</span></div>
        <p class="muted-note" style="margin-bottom:8px;">
          Fill your new PO into this standard 11-column Excel template for <strong>100% stable, mistake-free recognition</strong> (Barcode column pre-formatted as text, PO Total auto-calculates).
        </p>
        <button type="button" id="btnImpModalTpl" class="btn btn-primary btn-sm">📄 Download ChinaPO_Import_Template.xlsx</button>
      </div>

      <div class="section-box">
        <div class="section-title"><span>Step 2 · Default PO / Vendor (Auto-fills blank cells)</span></div>
        <div class="form-grid-3">
          <div class="field">
            <label for="impBatch">Batch Label</label>
            <input type="text" id="impBatch" value="PO-${todayTag}" placeholder="e.g. Container-2" />
          </div>
          <div class="field">
            <label for="impPoNo">Default PO No</label>
            <input type="text" id="impPoNo" placeholder="Optional if filled in Excel" />
          </div>
          <div class="field">
            <label for="impVendor">Default Vendor</label>
            <input type="text" id="impVendor" placeholder="Optional if filled in Excel" />
          </div>
        </div>
      </div>

      <div class="section-box">
        <div class="section-title"><span>Step 3 · Upload Filled Template (.xlsx / .csv)</span></div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          <label class="btn btn-teal" style="cursor:pointer;">
            📁 Upload Filled Excel Template (.xlsx / .csv)
            <input type="file" id="inImpFile" accept=".xlsx,.xls,.csv,.tsv,.json,.txt" hidden />
          </label>
          <span id="impFileStatus" style="font-size:12px;color:var(--muted);">Waiting for file...</span>
        </div>
        <details style="margin-top:10px;">
          <summary style="font-size:12px;font-weight:700;color:var(--muted);cursor:pointer;">Advanced: Paste rows from Excel / Google Sheets instead</summary>
          <div class="field" style="margin-top:8px;">
            <textarea id="inImpPaste" rows="4" placeholder="Paste table rows (including header row) then click Parse..."></textarea>
          </div>
          <div style="margin-top:6px;">
            <button type="button" id="btnParsePaste" class="btn btn-soft-blue btn-xs">🔍 Parse Pasted Rows</button>
          </div>
        </details>
      </div>

      <div id="impPreviewBox" class="section-box" hidden></div>

      <div class="dlg-actions">
        <button type="button" class="btn btn-outline" data-close-dialog="dlgImport">Cancel</button>
        <button type="button" id="btnConfirmImport" class="btn btn-green" disabled>📥 Confirm &amp; Append to Live App</button>
      </div>
    `;

    const previewBox = document.getElementById("impPreviewBox");
    const btnConfirm = document.getElementById("btnConfirmImport");
    const statusEl = document.getElementById("impFileStatus");

    const getDefaults = () => ({
      batchName: document.getElementById("impBatch").value.trim(),
      poNo: document.getElementById("impPoNo").value.trim(),
      vendor: document.getElementById("impVendor").value.trim(),
    });

    const showPreview = (resObj, sourceLabel) => {
      const items = Array.isArray(resObj) ? resObj : resObj.items || [];
      const isOfficial = !Array.isArray(resObj) && !!resObj.isOfficialTemplate;
      const skippedSamples = !Array.isArray(resObj) ? resObj.skippedSamples || 0 : 0;
      const warnings = !Array.isArray(resObj) ? resObj.warnings || [] : [];
      parsedItems = items;

      if (!items.length) {
        previewBox.hidden = false;
        previewBox.innerHTML = `<div class="warn-note">⚠️ No valid product rows found in ${esc(sourceLabel)}.${skippedSamples ? ` (${skippedSamples} sample row skipped — make sure you added your real items below Row 1!)` : " Please use the official Excel template."}</div>`;
        btnConfirm.disabled = true;
        return;
      }

      const existingModels = new Set(app.getActiveMergedItems().map((x) => x.modelCode.toUpperCase()));
      const totCtn = Math.round(items.reduce((s, x) => s + (Number(x.poCtn) || 0), 0) * 100) / 100;
      const totAmt = items.reduce((s, x) => s + (Number(x.poTotalQty) || 0) * (Number(x.costRmb) || 0), 0);
      const defs = getDefaults();

      const badgeHtml = isOfficial
        ? `<span class="status-badge sb-green">✅ Official Template Verified</span>`
        : `<span class="status-badge sb-amber">⚠️ Custom Format (Auto-mapped — please double check columns)</span>`;

      const warnHtml = warnings.length
        ? `<div class="warn-note" style="margin-bottom:6px;">⚠️ Notes: ${esc(warnings.slice(0, 4).join(" · "))}${warnings.length > 4 ? ` (+${warnings.length - 4} more)` : ""}</div>`
        : "";

      const rowsHtml = items
        .slice(0, 20)
        .map((x, i) => {
          const isDup = existingModels.has(String(x.modelCode || "").toUpperCase());
          return `
            <tr>
              <td>${i + 1}</td>
              <td><strong>${esc(x.modelCode)}</strong>${isDup ? ` <span title="Same model code exists in active PO (restock OK)" style="color:#d97706;font-size:10px;">(restock)</span>` : ""}${x.barcode ? `<br><span style="color:#0f766e;font-size:10px;">${esc(x.barcode)}</span>` : ""}</td>
              <td>${esc(x.nameEn)}${x.nameZh && x.nameZh !== x.nameEn ? `<br><span style="color:#64748b;font-size:10.5px;">${esc(x.nameZh)}</span>` : ""}</td>
              <td>${esc(x.vendor || defs.vendor || "New Supplier")}<br><span style="color:#64748b;font-size:10px;">${esc(x.poNo || defs.poNo || defs.batchName)}</span></td>
              <td style="text-align:right;">${x.qtyPerCtn || "-"}</td>
              <td style="text-align:right;"><strong>${x.poCtn || 0}</strong></td>
              <td style="text-align:right;">¥${Number(x.costRmb || 0).toFixed(2)}</td>
            </tr>`;
        })
        .join("");

      previewBox.hidden = false;
      previewBox.innerHTML = `
        <div class="section-title" style="flex-wrap:wrap;gap:6px;">
          <span>${badgeHtml} &nbsp; <strong>${items.length} SKUs</strong> · ${totCtn} CTN · ¥${totAmt.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
          <span style="font-size:11px;color:var(--muted);">${esc(sourceLabel)}${skippedSamples ? ` · ${skippedSamples} sample skipped` : ""}</span>
        </div>
        ${warnHtml}
        <div style="overflow-x:auto;max-height:240px;">
          <table style="width:100%;border-collapse:collapse;font-size:11.5px;">
            <thead><tr style="background:#eef2f7;text-align:left;">
              <th style="padding:4px;border:1px solid var(--line);">#</th>
              <th style="padding:4px;border:1px solid var(--line);">Model / BC</th>
              <th style="padding:4px;border:1px solid var(--line);">Product Name</th>
              <th style="padding:4px;border:1px solid var(--line);">Vendor / PO</th>
              <th style="padding:4px;border:1px solid var(--line);text-align:right;">Qty/Ctn</th>
              <th style="padding:4px;border:1px solid var(--line);text-align:right;">PO CTN</th>
              <th style="padding:4px;border:1px solid var(--line);text-align:right;">RMB</th>
            </tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          ${items.length > 20 ? `<div class="muted-note" style="margin-top:6px;">...and ${items.length - 20} more items ready to import.</div>` : ""}
        </div>
      `;
      btnConfirm.disabled = false;
      btnConfirm.textContent = `📥 Append ${items.length} SKUs to Live App`;
    };

    document.getElementById("btnImpModalTpl").addEventListener("click", downloadImportTemplate);

    document.getElementById("inImpFile").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const ext = file.name.split(".").pop().toLowerCase();
      statusEl.textContent = `Reading ${file.name}...`;

      try {
        if (ext === "json") {
          const obj = JSON.parse(await file.text());
          const arr = Array.isArray(obj) ? obj : Array.isArray(obj.items) ? obj.items : Object.values(obj.items || {});
          showPreview({ items: arr, isOfficialTemplate: true, skippedSamples: 0, warnings: [] }, file.name);
        } else if (ext === "csv" || ext === "tsv" || ext === "txt") {
          const matrix = parseCsvText(await file.text());
          showPreview(extractRowsToItems(matrix, getDefaults()), file.name);
        } else if (ext === "xlsx" || ext === "xls") {
          statusEl.textContent = "Loading Excel parser...";
          const XLSX = await ensureSheetJS();
          const buf = await file.arrayBuffer();
          const wb = XLSX.read(buf, { type: "array" });
          const sheetName = wb.SheetNames.includes("PO_Import") ? "PO_Import" : wb.SheetNames[0];
          const ws = wb.Sheets[sheetName];
          const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: true });
          showPreview(extractRowsToItems(matrix, getDefaults()), `${file.name} [${sheetName}]`);
        } else {
          app.toast("Unsupported file type. Use .xlsx, .xls, .csv, or .json", "err");
        }
        statusEl.textContent = `Loaded: ${file.name}`;
      } catch (err) {
        statusEl.textContent = "Parse error: " + err.message;
        app.toast("Failed to read file: " + err.message, "err");
      }
      e.target.value = "";
    });

    document.getElementById("btnParsePaste").addEventListener("click", () => {
      const txt = document.getElementById("inImpPaste").value.trim();
      if (!txt) {
        app.toast("Paste rows from Excel/Google Sheets first.", "warn");
        return;
      }
      const matrix = parseCsvText(txt);
      showPreview(extractRowsToItems(matrix, getDefaults()), "Pasted Table");
    });

    btnConfirm.addEventListener("click", async () => {
      if (!parsedItems.length) return;
      btnConfirm.disabled = true;
      btnConfirm.textContent = "Importing...";
      try {
        const defs = getDefaults();
        const added = await app.importPoItems(parsedItems, defs);
        document.getElementById("dlgImport").close();
        app.toast(`🎉 Imported & synced ${added.length} new SKUs! Ready in Checker now.`, "ok");
      } catch (err) {
        btnConfirm.disabled = false;
        btnConfirm.textContent = `📥 Append ${parsedItems.length} SKUs to Live App`;
        app.toast("Import failed: " + err.message, "err");
      }
    });

    document.getElementById("dlgImport").showModal();
  }

  // ================= BATCH ARCHIVE & RESTORE VAULT =================
  function openArchiveDialog(initialTab = "archive") {
    let tab = initialTab; // 'archive' | 'vault'
    let vaultQuery = "";

    const renderModal = () => {
      const app = window.POApp;
      const { esc, fmtTime } = app;
      const active = app.getActiveMergedItems();
      const archived = app.getArchivedMergedItems();

      const completedActive = active.filter((x) => x.dispatchStatus === "completed");
      const checkedActive = active.filter((x) => x.checkedCtn > 0 || x.checkedPcs > 0 || (x.photos && x.photos.length > 0));

      // Group active items by Vendor + PO No
      const groupMap = new Map();
      for (const it of active) {
        const key = `${it.vendor}  |  PO: ${it.poNo}`;
        if (!groupMap.has(key)) groupMap.set(key, []);
        groupMap.get(key).push(it);
      }
      const activeGroups = Array.from(groupMap.entries()).sort((a, b) => b[1].length - a[1].length);

      // Group archived items by Vendor + PO No
      const archGroupMap = new Map();
      for (const it of archived) {
        const key = `${it.vendor}  |  PO: ${it.poNo}`;
        if (!archGroupMap.has(key)) archGroupMap.set(key, []);
        archGroupMap.get(key).push(it);
      }
      const archGroups = Array.from(archGroupMap.entries());

      const body = document.getElementById("dlgArchiveBody");

      const tabsBar = `
        <div class="pill-group" style="margin-bottom:10px;">
          <button type="button" class="fpill ${tab === "archive" ? "active" : ""}" data-atab="archive">🗄️ Archive Old Orders (${active.length} active)</button>
          <button type="button" class="fpill ${tab === "vault" ? "active" : ""}" data-atab="vault">♻️ Archived Vault (${archived.length})</button>
        </div>
      `;

      if (tab === "archive") {
        const groupsHtml = activeGroups
          .map(([label, list], idx) => {
            const chkList = list.filter((x) => x.checkedCtn > 0 || x.checkedPcs > 0 || x.dispatchStatus === "completed");
            const compCount = list.filter((x) => x.dispatchStatus === "completed").length;
            return `
              <div class="log-row" style="padding:8px 10px;gap:8px;flex-wrap:wrap;">
                <div style="min-width:0;flex:1;">
                  <strong style="font-size:12.5px;">${esc(label)}</strong>
                  <div style="font-size:11px;color:var(--muted);">Active: ${list.length} · Checked: ${chkList.length} · Completed: ${compCount}</div>
                </div>
                <div style="display:flex;gap:5px;flex-wrap:wrap;">
                  ${chkList.length ? `<button type="button" class="btn btn-soft-blue btn-xs" data-arch-grp-chk="${idx}">Archive Checked (${chkList.length})</button>` : ""}
                  <button type="button" class="btn btn-outline btn-xs" data-arch-grp-all="${idx}">Archive All (${list.length})</button>
                </div>
              </div>
            `;
          })
          .join("");

        body.innerHTML = `
          ${tabsBar}
          <div class="po-ref-banner" style="margin-bottom:10px;">
            <span>🛡️ Archiving hides items from <strong>Checker, Boss &amp; Dispatch</strong> without deleting any checked counts, photos, RSP or allocations. You can restore anytime!</span>
          </div>

          <div class="section-box">
            <div class="section-title"><span>⚡ 1-Click Quick Archive</span></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" id="btnArchAllComp" class="btn btn-green btn-sm" ${completedActive.length ? "" : "disabled"}>🗄️ Archive All Completed (${completedActive.length})</button>
              <button type="button" id="btnArchAllChk" class="btn btn-primary btn-sm" ${checkedActive.length ? "" : "disabled"}>🗄️ Archive All Checked (${checkedActive.length})</button>
            </div>
          </div>

          <div class="section-box">
            <div class="section-title"><span>📂 Archive by Vendor / PO Group</span></div>
            <div class="log-list" style="max-height:320px;">
              ${groupsHtml || `<div class="muted-note">No active items left to archive.</div>`}
            </div>
          </div>
        `;

        document.getElementById("btnArchAllComp")?.addEventListener("click", async () => {
          if (!window.confirm(`Archive all ${completedActive.length} Completed items?`)) return;
          await app.setItemsArchived(completedActive.map((x) => x.id), true);
          app.toast(`🗄️ Archived ${completedActive.length} completed items!`, "ok");
          renderModal();
        });
        document.getElementById("btnArchAllChk")?.addEventListener("click", async () => {
          if (!window.confirm(`Archive all ${checkedActive.length} Checked items (even if not yet dispatched)?\n\nThey will hide from Checker, Boss & Pending.`)) return;
          await app.setItemsArchived(checkedActive.map((x) => x.id), true);
          app.toast(`🗄️ Archived ${checkedActive.length} checked items!`, "ok");
          renderModal();
        });

        body.querySelectorAll("[data-arch-grp-chk]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const [label, list] = activeGroups[parseInt(btn.dataset.archGrpChk, 10)];
            const ids = list
              .filter((x) => x.checkedCtn > 0 || x.checkedPcs > 0 || x.dispatchStatus === "completed")
              .map((x) => x.id);
            if (!window.confirm(`Archive ${ids.length} checked/completed items from "${label}"?`)) return;
            await app.setItemsArchived(ids, true);
            app.toast(`🗄️ Archived ${ids.length} items!`, "ok");
            renderModal();
          });
        });
        body.querySelectorAll("[data-arch-grp-all]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const [label, list] = activeGroups[parseInt(btn.dataset.archGrpAll, 10)];
            if (!window.confirm(`Archive ALL ${list.length} items in "${label}"?`)) return;
            await app.setItemsArchived(list.map((x) => x.id), true);
            app.toast(`🗄️ Archived ${list.length} items!`, "ok");
            renderModal();
          });
        });
      } else {
        const filteredArch = archived
          .filter((it) => {
            if (!vaultQuery) return true;
            const hay = `${it.id} ${it.poNo} ${it.vendor} ${it.modelCode} ${it.nameEn} ${it.nameZh} ${it.barcode}`.toLowerCase();
            return hay.includes(vaultQuery.toLowerCase());
          })
          .sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0));

        const groupRestoreHtml = archGroups.length
          ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
              ${archGroups
                .map(
                  ([label, list], idx) =>
                    `<button type="button" class="btn btn-outline btn-xs" data-restore-grp="${idx}">♻️ Restore ${esc(label.split("|")[0].trim())} (${list.length})</button>`
                )
                .join("")}
            </div>`
          : "";

        const itemsHtml = filteredArch.length
          ? filteredArch
              .slice(0, 80)
              .map(
                (it) => `
                  <div class="log-row" style="padding:7px 9px;gap:8px;">
                    <div style="min-width:0;flex:1;">
                      <strong>${esc(it.modelCode)}</strong> — ${esc(it.nameEn)}
                      <div style="font-size:11px;color:var(--muted);">${esc(it.vendor)} · PO:${esc(it.poNo)} · Checked: ${it.checkedCtn} CTN · Archived: ${fmtTime(it.archivedAt)}</div>
                    </div>
                    <button type="button" class="btn btn-soft-teal btn-xs" data-restore-one="${esc(it.id)}">♻️ Restore</button>
                  </div>`
              )
              .join("")
          : `<div class="muted-note">No archived items found.</div>`;

        body.innerHTML = `
          ${tabsBar}
          <div class="inline-form" style="margin-bottom:10px;">
            <input type="search" id="inVaultSearch" value="${esc(vaultQuery)}" placeholder="Search archived model / vendor / PO..." />
            ${archived.length ? `<button type="button" id="btnRestoreAllArch" class="btn btn-outline btn-sm" style="height:38px;">♻️ Restore All (${archived.length})</button>` : ""}
          </div>
          ${groupRestoreHtml}
          <div class="log-list" style="max-height:340px;">
            ${itemsHtml}
            ${filteredArch.length > 80 ? `<div class="muted-note" style="text-align:center;padding:6px;">Showing top 80 of ${filteredArch.length} — type in search box to filter.</div>` : ""}
          </div>
        `;

        const inSearch = document.getElementById("inVaultSearch");
        inSearch?.addEventListener("input", () => {
          vaultQuery = inSearch.value.trim();
          renderModal();
          const el = document.getElementById("inVaultSearch");
          if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
        });

        document.getElementById("btnRestoreAllArch")?.addEventListener("click", async () => {
          if (!window.confirm(`Restore ALL ${archived.length} archived items back to active views?`)) return;
          await app.setItemsArchived(archived.map((x) => x.id), false);
          app.toast(`♻️ Restored ${archived.length} items!`, "ok");
          renderModal();
        });

        body.querySelectorAll("[data-restore-grp]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const [label, list] = archGroups[parseInt(btn.dataset.restoreGrp, 10)];
            await app.setItemsArchived(list.map((x) => x.id), false);
            app.toast(`♻️ Restored ${list.length} items from ${label}!`, "ok");
            renderModal();
          });
        });

        body.querySelectorAll("[data-restore-one]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const it = app.getMergedItem(btn.dataset.restoreOne);
            await app.setItemsArchived([btn.dataset.restoreOne], false);
            app.toast(`♻️ Restored ${it?.modelCode || "item"} back to active!`, "ok");
            renderModal();
          });
        });
      }

      body.querySelectorAll("[data-atab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          tab = btn.dataset.atab;
          renderModal();
        });
      });
    };

    renderModal();
    document.getElementById("dlgArchive").showModal();
  }

  // ================= PRINT & EXPORT =================
  function openPrintDialog(mode) {
    const app = window.POApp;
    const { esc } = app;
    const vendors = Array.from(new Set(app.getActiveMergedItems().map((x) => x.vendor))).sort();
    const body = document.getElementById("dlgPrintBody");
    document.getElementById("dlgPrintTitle").textContent =
      mode === "dispatch" ? "🚚 Print Item Distribution Sheet (A4)" : "🖨️ Print PO Receiving Checklist (A4)";

    body.innerHTML = `
      <div class="form-stack">
        <div class="field">
          <label for="prVendor">Filter by Vendor</label>
          <select id="prVendor">
            <option value="">All Active Vendors</option>
            ${vendors.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("")}
          </select>
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-weight:600;">
          <input type="checkbox" id="prShowPrice" checked /> Show Cost (RMB)
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-weight:600;">
          <input type="checkbox" id="prShowImg" checked /> Show Product Thumbnails
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-weight:600;">
          <input type="checkbox" id="prIncArch" /> Include Archived Old Orders
        </label>
        ${
          mode === "dispatch"
            ? `<label style="display:flex;align-items:center;gap:8px;font-weight:600;">
                 <input type="checkbox" id="prOnlyAllocated" checked /> Only print items with branch allocations
               </label>`
            : ""
        }
        <div class="dlg-actions">
          <button type="button" class="btn btn-outline" data-close-dialog="dlgPrint">Cancel</button>
          <button type="button" id="btnDoPrintNow" class="btn btn-primary">🖨️ Print / Save PDF</button>
        </div>
      </div>
    `;

    document.getElementById("btnDoPrintNow").addEventListener("click", () => {
      const vFilter = document.getElementById("prVendor").value;
      const showPrice = document.getElementById("prShowPrice").checked;
      const showImg = document.getElementById("prShowImg").checked;
      const incArch = document.getElementById("prIncArch").checked;
      const onlyAlloc = mode === "dispatch" ? document.getElementById("prOnlyAllocated").checked : false;
      buildPrintMount(mode, { vFilter, showPrice, showImg, incArch, onlyAlloc });
      document.getElementById("dlgPrint").close();
      setTimeout(() => window.print(), 120);
    });

    document.getElementById("dlgPrint").showModal();
  }

  function buildPrintMount(mode, opts) {
    const app = window.POApp;
    const { esc } = app;
    let list = opts.incArch ? app.getAllMergedItems() : app.getActiveMergedItems();
    if (opts.vFilter) list = list.filter((x) => x.vendor === opts.vFilter);
    if (opts.onlyAlloc) list = list.filter((x) => x.allocBranches.length > 0);

    const mount = document.getElementById("printMount");
    const nowStr = new Date().toLocaleString();

    if (mode === "dispatch") {
      const rows = list
        .map((it, idx) => {
          const img = (it.photos && it.photos.length ? it.photos[it.photos.length - 1].thumbUrl : "") || it.poPhoto || "";
          const tags = it.allocBranches
            .map((b) => `<span class="pm-tag">${it.dispatchDone[b] ? "☑" : "☐"} <strong>${esc(b)}</strong>: ${esc(it.alloc[b])}</span>`)
            .join("");
          return `
            <tr>
              <td style="text-align:center;">${idx + 1}</td>
              ${opts.showImg ? `<td style="text-align:center;">${img ? `<img src="${esc(img)}" />` : "—"}</td>` : ""}
              <td><strong>${esc(it.modelCode)}</strong><br><span style="font-size:9px;color:#475569;">${esc(it.vendor)}<br>${esc(it.barcode || "")}</span></td>
              <td><strong>${esc(it.nameEn)}</strong><br><span style="color:#475569;">${esc(it.nameZh)}</span></td>
              <td style="text-align:right;">${it.qtyPerCtn || "-"}</td>
              <td style="text-align:right;"><strong>${it.poCtn}</strong><br><span style="font-size:9px;">Chk:${it.checkedCtn}</span></td>
              ${opts.showPrice ? `<td style="text-align:right;">¥${Number(it.costRmb).toFixed(2)}</td>` : ""}
              <td style="text-align:right;font-weight:700;color:#15803d;">${it.rspRm ? "RM " + esc(it.rspRm.replace(/^RM\s*/i, "")) : "—"}</td>
              <td><div class="pm-alloc-tags">${tags || "—"}</div></td>
            </tr>
          `;
        })
        .join("");

      mount.innerHTML = `
        <h1>CHINA PO ITEM DISTRIBUTION SHEET — ${esc(app.state.containerId)}</h1>
        <div class="pm-meta">Printed: ${esc(nowStr)} · Items: ${list.length} · Vendor: ${esc(opts.vFilter || "All Vendors")}</div>
        <table>
          <thead><tr>
            <th style="width:28px;">#</th>
            ${opts.showImg ? `<th style="width:52px;">Photo</th>` : ""}
            <th style="width:110px;">Model / Vendor</th>
            <th style="width:200px;">Description (EN / ZH)</th>
            <th style="width:48px;">Qty/Ctn</th>
            <th style="width:52px;">PO/Chk</th>
            ${opts.showPrice ? `<th style="width:58px;">Cost RMB</th>` : ""}
            <th style="width:62px;">RSP (RM)</th>
            <th>Branch Distribution (Per Item)</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      `;
    } else {
      const rows = list
        .map((it, idx) => {
          const img = it.poPhoto || (it.photos && it.photos[0]?.thumbUrl) || "";
          return `
            <tr>
              <td style="text-align:center;">${idx + 1}</td>
              ${opts.showImg ? `<td style="text-align:center;">${img ? `<img src="${esc(img)}" />` : "—"}</td>` : ""}
              <td><strong>${esc(it.modelCode)}</strong><br><span style="font-size:9px;color:#475569;">${esc(it.vendor)}<br>PO:${esc(it.poNo)}</span></td>
              <td><strong>${esc(it.nameEn)}</strong><br><span style="color:#475569;">${esc(it.nameZh)}</span>${it.barcode ? `<br><span style="font-size:9px;color:#0f766e;">ISBN/BC: ${esc(it.barcode)}</span>` : ""}</td>
              <td style="text-align:right;">${it.qtyPerCtn || "-"}</td>
              <td style="text-align:right;"><strong>${it.poCtn}</strong></td>
              <td style="text-align:right;">${Number(it.poTotalQty).toLocaleString()}</td>
              ${opts.showPrice ? `<td style="text-align:right;">¥${Number(it.costRmb).toFixed(2)}</td>` : ""}
              <td style="text-align:center;">${it.checkedCtn || it.checkedPcs ? `${it.checkedCtn} CTN${it.checkedPcs ? "+" + it.checkedPcs + "p" : ""}` : ""}</td>
              <td>${esc(it.remark || it.notes)}</td>
            </tr>
          `;
        })
        .join("");

      mount.innerHTML = `
        <h1>CHINA PO RECEIVING CHECKLIST — ${esc(app.state.containerId)}</h1>
        <div class="pm-meta">Printed: ${esc(nowStr)} · SKUs: ${list.length} · Vendor: ${esc(opts.vFilter || "All Vendors")}</div>
        <table>
          <thead><tr>
            <th style="width:28px;">#</th>
            ${opts.showImg ? `<th style="width:52px;">Photo</th>` : ""}
            <th style="width:115px;">Model / PO</th>
            <th>Product Description (EN / ZH) &amp; Barcode</th>
            <th style="width:50px;">Qty/Ctn</th>
            <th style="width:48px;">PO Ctn</th>
            <th style="width:62px;">PO Total</th>
            ${opts.showPrice ? `<th style="width:60px;">Cost RMB</th>` : ""}
            <th style="width:64px;">Checked</th>
            <th style="width:110px;">Remarks</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      `;
    }
  }

  function exportCsvExcel() {
    const app = window.POApp;
    const all = app.getAllMergedItems();
    const branches = app.state.branches;
    const headers = [
      "ID", "PO No", "Vendor", "Model Code", "Name (EN)", "Name (ZH)", "Barcode/ISBN",
      "Cost (RMB)", "RSP (RM)", "Qty/Ctn", "PO Ctn", "PO Total", "Checked Ctn", "Checked Pcs",
      "Dispatch Status", "Archived", "Notes",
      ...branches,
    ];
    const csvEsc = (v) => {
      const s = String(v ?? "");
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [headers.map(csvEsc).join(",")];
    for (const it of all) {
      const row = [
        it.id, it.poNo, it.vendor, it.modelCode, it.nameEn, it.nameZh,
        it.barcode ? `\t${it.barcode}` : "",
        it.costRmb, it.rspRm || "", it.qtyPerCtn, it.poCtn, it.poTotalQty, it.checkedCtn, it.checkedPcs,
        it.dispatchStatus || "", it.archived ? "YES" : "", it.remark || it.notes || "",
        ...branches.map((b) => it.alloc[b] || ""),
      ];
      lines.push(row.map(csvEsc).join(","));
    }
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${app.state.containerId}_PO_Live_Export_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    app.toast("Exported live Excel/CSV with all branches!", "ok");
  }

  function init() {
    window.POApp.subscribe(renderAdmin);
  }

  window.AdminUI = { init, renderAdmin, openImportDialog, openArchiveDialog };
})();
