/**
 * Workspace 4: Master / Print / Branches / Cloud Settings (English)
 */
(function () {
  "use strict";

  function renderAdmin() {
    const app = window.POApp;
    if (app.state.activeTab !== "admin") return;

    const { esc, fmtTime } = app;
    const all = app.getAllMergedItems();
    const checkedSkus = all.filter((x) => x.checkedCtn > 0 || x.checkedPcs > 0).length;
    const totalPoCtn = Math.round(all.reduce((s, x) => s + (Number(x.poCtn) || 0), 0) * 100) / 100;
    const totalChkCtn = Math.round(all.reduce((s, x) => s + (Number(x.checkedCtn) || 0), 0) * 100) / 100;
    const pendingTasks = all.filter((x) => x.dispatchStatus === "pending");
    const inProgTasks = all.filter((x) => x.dispatchStatus === "in_progress" || x.dispatchStatus === "on_hold");
    const completedTasks = all
      .filter((x) => x.dispatchStatus === "completed")
      .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));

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
                <div style="display:flex;gap:6px;">
                  <button type="button" class="btn btn-soft-red btn-xs" data-del-archive="${esc(it.id)}">🗑️ Delete</button>
                  <button type="button" class="btn btn-outline btn-xs" data-reopen="${esc(it.id)}">🔄 Reopen</button>
                </div>
              </div>`
          )
          .join("")
      : `<div class="muted-note">No completed dispatch tasks yet.</div>`;

    const wrap = document.getElementById("adminContainer");
    wrap.innerHTML = `
      <!-- KPI OVERVIEW -->
      <div class="admin-card">
        <h3>📊 Container Live Progress — ${esc(app.state.containerId)}</h3>
        <div class="kpi-grid">
          <div class="kpi-tile"><div class="n">${all.length}</div><div class="l">Total SKUs (22 POs)</div></div>
          <div class="kpi-tile"><div class="n" style="color:var(--teal);">${totalChkCtn} / ${totalPoCtn}</div><div class="l">Checked / PO CTN</div></div>
          <div class="kpi-tile"><div class="n" style="color:var(--amber);">${pendingTasks.length} / ${inProgTasks.length}</div><div class="l">Pending / In Progress</div></div>
          <div class="kpi-tile"><div class="n" style="color:var(--green);">${completedTasks.length}</div><div class="l">Completed Archive</div></div>
        </div>
        <div style="margin-top:8px;font-size:12px;color:var(--muted);">Checked SKUs: ${checkedSkus} / ${all.length}</div>
      </div>

      <!-- PRINT & EXPORT -->
      <div class="admin-card">
        <h3>🖨️ Print &amp; Export (English / Bilingual A4)</h3>
        <p class="muted-note" style="margin-bottom:10px;">Print live updated data with English translations, thumbnails, barcodes, checked counts, and branch allocations.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="btnPrintPo" class="btn btn-primary btn-sm">🖨️ Print PO Checklist (A4)</button>
          <button type="button" id="btnPrintDispatch" class="btn btn-indigo btn-sm">🚚 Print Item Distribution Sheet (A4)</button>
          <button type="button" id="btnExportCsv" class="btn btn-teal btn-sm">📥 Export Excel / CSV (All Branches)</button>
          <a href="./exports/MBS26-A-9M_PO_Printable_A4.html" target="_blank" class="btn btn-outline btn-sm" style="text-decoration:none;">📄 Open Standalone A4 Catalog</a>
        </div>
      </div>

      <!-- COMPLETED ARCHIVE -->
      <div class="admin-card">
        <h3>✅ Completed Dispatch Archive (${completedTasks.length})</h3>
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
            <button type="button" id="btnSeedFb" class="btn btn-outline btn-xs">📤 Seed All 479 SKUs to Firebase</button>
            <button type="button" id="btnClearAllLive" class="btn btn-soft-red btn-xs">🧹 Reset All Cloud Test Data</button>
            <button type="button" id="btnResetLocal" class="btn btn-outline btn-xs">Clear Local Cache</button>
          </div>
        </div>
      </div>
    `;

    document.getElementById("btnPrintPo").addEventListener("click", () => openPrintDialog("po"));
    document.getElementById("btnPrintDispatch").addEventListener("click", () => openPrintDialog("dispatch"));
    document.getElementById("btnExportCsv").addEventListener("click", exportCsvExcel);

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
      if (!window.confirm("⚠️ Clear ALL live test records (checked counts, allocations, dispatch history) in Firebase?\n\nYour 479 PO items, branches & templates will stay safe!")) return;
      try {
        await app.clearAllLiveTestData();
      } catch (err) {
        app.toast("Failed to clear test data: " + err.message, "err");
      }
    });
    document.getElementById("btnResetLocal").addEventListener("click", () => {
      if (!window.confirm("Clear local browser cache and reload default PO data? (Cloud data is untouched.)")) return;
      localStorage.removeItem("chinaPo_local_state_v1");
      window.location.reload();
    });
  }

  function openPrintDialog(mode) {
    const app = window.POApp;
    const { esc } = app;
    const vendors = Array.from(new Set(Object.values(app.state.items).map((x) => x.vendor))).sort();
    const body = document.getElementById("dlgPrintBody");
    document.getElementById("dlgPrintTitle").textContent =
      mode === "dispatch" ? "🚚 Print Item Distribution Sheet (A4)" : "🖨️ Print PO Receiving Checklist (A4)";

    body.innerHTML = `
      <div class="form-stack">
        <div class="field">
          <label for="prVendor">Filter by Vendor</label>
          <select id="prVendor">
            <option value="">All Vendors</option>
            ${vendors.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("")}
          </select>
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-weight:600;">
          <input type="checkbox" id="prShowPrice" checked /> Show Cost (RMB)
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-weight:600;">
          <input type="checkbox" id="prShowImg" checked /> Show Product Thumbnails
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
      const onlyAlloc = mode === "dispatch" ? document.getElementById("prOnlyAllocated").checked : false;
      buildPrintMount(mode, { vFilter, showPrice, showImg, onlyAlloc });
      document.getElementById("dlgPrint").close();
      setTimeout(() => window.print(), 120);
    });

    document.getElementById("dlgPrint").showModal();
  }

  function buildPrintMount(mode, opts) {
    const app = window.POApp;
    const { esc } = app;
    let list = app.getAllMergedItems();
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
      "Dispatch Status", "Notes",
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
        it.dispatchStatus || "", it.remark || it.notes || "",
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

  window.AdminUI = { init, renderAdmin };
})();
