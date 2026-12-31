/**
 * Workspace 1: Warehouse Checker UI (English)
 * Search / Barcode Scan / Cumulative CTN + PCS Count / Photo Upload / Extra Item
 */
(function () {
  "use strict";

  let query = "";
  let vendorFilter = "";
  let statusFilter = "all";
  let pageLimit = 40;
  let activeModalItemId = null;

  function matchesFilter(it) {
    if (vendorFilter && it.vendor !== vendorFilter) return false;
    const hasChecked = it.checkedCtn > 0 || it.checkedPcs > 0;
    const isFull = it.poCtn > 0 && it.checkedCtn >= it.poCtn;
    if (statusFilter === "unchecked" && hasChecked) return false;
    if (statusFilter === "partial" && !hasChecked) return false;
    if (statusFilter === "done" && !isFull) return false;

    if (query) {
      const hay = `${it.id} ${it.poNo} ${it.vendor} ${it.modelCode} ${it.nameZh} ${it.nameEn} ${it.barcode} ${it.notes}`.toLowerCase();
      const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
      for (const t of tokens) {
        if (!hay.includes(t)) return false;
      }
    }
    return true;
  }

  function renderList() {
    const app = window.POApp;
    if (app.state.activeTab !== "checker") return;

    const all = app.getActiveMergedItems();
    const filtered = all.filter(matchesFilter);

    const totalCtn = Math.round(all.reduce((s, x) => s + (Number(x.poCtn) || 0), 0) * 100) / 100;
    const checkedCtn = Math.round(all.reduce((s, x) => s + (Number(x.checkedCtn) || 0), 0) * 100) / 100;
    const checkedSkus = all.filter((x) => x.checkedCtn > 0 || x.checkedPcs > 0).length;

    const sumEl = document.getElementById("checkerSummaryBar");
    sumEl.innerHTML =
      `<span>Showing <strong>${filtered.length}</strong> / ${all.length} SKUs</span>` +
      `<span>Checked <strong>${checkedSkus}</strong> SKUs · <strong>${checkedCtn}</strong> / PO ${totalCtn} CTN</span>`;

    const listEl = document.getElementById("checkerList");
    if (!filtered.length) {
      listEl.innerHTML = `<div class="empty-state"><div class="big">🔍</div><div>No matching items found. Try another keyword or tap "+ Extra" to log an unlisted item.</div></div>`;
      return;
    }

    const slice = filtered.slice(0, pageLimit);
    let html = slice.map(renderCard).join("");
    if (filtered.length > pageLimit) {
      html += `<div class="load-more-wrap"><button type="button" class="btn btn-outline" id="btnCheckerMore">Load More (${filtered.length - pageLimit} remaining)</button></div>`;
    }
    listEl.innerHTML = html;

    if (activeModalItemId && document.getElementById("dlgChecker").open) {
      renderCheckerModalBody(activeModalItemId);
    }
  }

  function renderCard(it) {
    const { esc } = window.POApp;
    const hasChecked = it.checkedCtn > 0 || it.checkedPcs > 0;
    const isFull = it.poCtn > 0 && it.checkedCtn >= it.poCtn;
    const cardCls = isFull ? "state-done" : hasChecked ? "state-checked" : (it.notes.includes("⚠️") ? "state-warn" : "");

    const mainImg = (it.photos && it.photos.length ? it.photos[it.photos.length - 1].thumbUrl : "") || it.poPhoto || "";
    const photoCount = (it.poPhoto ? 1 : 0) + (it.photos ? it.photos.length : 0);

    const statusBadge = isFull
      ? `<span class="status-badge sb-green">✅ Complete (${it.checkedCtn} ctn${it.checkedPcs ? "+" + it.checkedPcs + " pcs" : ""})</span>`
      : hasChecked
      ? `<span class="status-badge sb-teal">📦 Checked ${it.checkedCtn} ctn${it.checkedPcs ? "+" + it.checkedPcs + " pcs" : ""}</span>`
      : `<span class="status-badge sb-gray">Unchecked</span>`;

    return `
      <article class="po-card ${cardCls}" data-id="${esc(it.id)}">
        <div class="card-top">
          <div class="thumb-wrap" data-zoom="${esc(mainImg)}" data-cap="${esc(it.modelCode + " — " + it.nameEn)}">
            ${mainImg ? `<img src="${esc(mainImg)}" alt="" loading="lazy" />` : `<span class="thumb-placeholder">📦</span>`}
            ${photoCount > 0 ? `<span class="photo-count-badge">🖼 ${photoCount}</span>` : ""}
          </div>
          <div class="card-info">
            <div class="card-code-row">
              <span class="model-code">${esc(it.modelCode)}</span>
              <span class="vendor-tag">${esc(it.vendor)}</span>
              <span class="po-tag">PO:${esc(it.poNo)}</span>
            </div>
            <div class="name-en-main">${esc(it.nameEn)}</div>
            <div class="name-zh-sub">${esc(it.nameZh)}</div>
            ${it.barcode ? `<span class="barcode-chip" data-copy="${esc(it.barcode)}">🏷 ${esc(it.barcode)}</span>` : ""}
            ${it.rspRm ? `<span class="status-badge sb-green" style="margin-left:4px;font-size:11px;">RSP RM ${esc(it.rspRm.replace(/^RM\s*/i, ""))}</span>` : ""}
            ${it.notes ? `<div class="warn-note">${esc(it.notes)}</div>` : ""}
          </div>
        </div>
        <div class="stats-grid">
          <div class="stat-cell"><span class="k">Qty/Ctn</span><span class="v">${it.qtyPerCtn || "-"}</span></div>
          <div class="stat-cell"><span class="k">PO CTN</span><span class="v">${it.poCtn}</span></div>
          <div class="stat-cell checked"><span class="k">Checked</span><span class="v">${it.checkedCtn}${it.checkedPcs ? "+" + it.checkedPcs + "p" : ""}</span></div>
          <div class="stat-cell price"><span class="k">Cost RMB</span><span class="v">¥${Number(it.costRmb).toFixed(2)}</span></div>
        </div>
        <div class="card-foot">
          ${statusBadge}
          <div class="quick-actions">
            ${it.checkedCtn > 0 ? `<button type="button" class="btn btn-soft-red btn-sm" data-quick-sub="${esc(it.id)}" title="Subtract 1 CTN">-1</button>` : ""}
            <button type="button" class="btn btn-soft-teal btn-sm" data-quick-add="${esc(it.id)}">+1 CTN</button>
            <button type="button" class="btn btn-primary btn-sm" data-open-check="${esc(it.id)}">Check / Photo</button>
          </div>
        </div>
      </article>
    `;
  }

  function addCheckCount(itemId, dCtn, dPcs) {
    const app = window.POApp;
    const it = app.getMergedItem(itemId);
    if (!it) return;
    const addC = Number(dCtn) || 0;
    const addP = Number(dPcs) || 0;
    if (addC === 0 && addP === 0) {
      app.toast("Enter cartons (CTN) or loose pieces (PCS) to add.", "warn");
      return;
    }
    const newCtn = Math.max(0, Math.round((it.checkedCtn + addC) * 100) / 100);
    const newPcs = Math.max(0, Math.round((it.checkedPcs + addP) * 100) / 100);
    const log = {
      by: app.ensureUserName(),
      dCtn: addC,
      dPcs: addP,
      at: Date.now(),
    };
    const logs = [...it.checkLogs, log].slice(-30);
    app.updateLive(itemId, {
      checkedCtn: newCtn,
      checkedPcs: newPcs,
      checkLogs: logs,
      lastCheckedAt: Date.now(),
    });
    const parts = [];
    if (addC) parts.push(`${addC > 0 ? "+" : ""}${addC} CTN`);
    if (addP) parts.push(`${addP > 0 ? "+" : ""}${addP} PCS`);
    app.toast(`${it.modelCode}: ${parts.join(" ")} (Total: ${newCtn} CTN${newPcs ? " + " + newPcs + " PCS" : ""})`, "ok");
  }

  function undoLastLog(itemId) {
    const app = window.POApp;
    const it = app.getMergedItem(itemId);
    if (!it || !it.checkLogs.length) return;
    const logs = [...it.checkLogs];
    const last = logs.pop();
    const newCtn = Math.max(0, Math.round((it.checkedCtn - (Number(last.dCtn) || 0)) * 100) / 100);
    const newPcs = Math.max(0, Math.round((it.checkedPcs - (Number(last.dPcs) || 0)) * 100) / 100);
    app.updateLive(itemId, {
      checkedCtn: newCtn,
      checkedPcs: newPcs,
      checkLogs: logs,
      lastCheckedAt: Date.now(),
    });
    app.toast("Undid last count entry.", "warn");
  }

  function openCheckerModal(itemId) {
    activeModalItemId = itemId;
    renderCheckerModalBody(itemId);
    document.getElementById("dlgChecker").showModal();
  }

  function renderCheckerModalBody(itemId) {
    const app = window.POApp;
    const { esc, fmtTime } = app;
    const it = app.getMergedItem(itemId);
    if (!it) return;

    document.getElementById("dlgCheckerTitle").textContent = `📦 Check Item: ${it.modelCode}`;
    const body = document.getElementById("dlgCheckerBody");

    const factoryTile = it.poPhoto
      ? `<div class="photo-tile"><img src="${esc(it.poPhoto)}" alt="PO Photo" data-zoom="${esc(it.poPhoto)}" data-cap="Factory PO Photo - ${esc(it.modelCode)}" /><span class="ptag">PO Photo</span></div>`
      : "";
    const liveTiles = (it.photos || [])
      .map(
        (ph, idx) =>
          `<div class="photo-tile">
            <img src="${esc(ph.thumbUrl)}" alt="Warehouse Photo" data-zoom="${esc(ph.thumbUrl)}" data-cap="Warehouse Photo (${fmtTime(ph.at)})" onerror="if(this.dataset.fb)this.src=this.dataset.fb" data-fb="${esc(ph.fallbackUrl || "")}" />
            <span class="ptag">Photo #${idx + 1}</span>
            <button type="button" class="pdel" data-del-photo="${idx}" title="Remove photo">✕</button>
          </div>`
      )
      .join("");

    const logsHtml = it.checkLogs.length
      ? [...it.checkLogs]
          .reverse()
          .map(
            (lg, revIdx) =>
              `<div class="log-row">
                <span>${fmtTime(lg.at)}</span>
                <span><strong>${lg.dCtn ? (lg.dCtn > 0 ? "+" : "") + lg.dCtn + " CTN " : ""}${lg.dPcs ? (lg.dPcs > 0 ? "+" : "") + lg.dPcs + " PCS" : ""}</strong>${revIdx === 0 ? ` <button type="button" class="btn btn-soft-red btn-xs" id="btnUndoCheck">↩ Undo</button>` : ""}</span>
              </div>`
          )
          .join("")
      : `<div class="muted-note">No counts logged yet. Tap buttons above whenever you find cartons.</div>`;

    body.innerHTML = `
      <div class="section-box">
        <div class="card-code-row" style="margin-bottom:4px;">
          <span class="model-code">${esc(it.modelCode)}</span>
          <span class="vendor-tag">${esc(it.vendor)}</span>
          <span class="po-tag">PO: ${esc(it.poNo)}</span>
        </div>
        <div class="name-en-main">${esc(it.nameEn)}</div>
        <div class="name-zh-sub">${esc(it.nameZh)}</div>
        ${it.notes ? `<div class="warn-note">${esc(it.notes)}</div>` : ""}
        <div class="stats-grid" style="margin-top:8px;">
          <div class="stat-cell"><span class="k">Qty/Ctn</span><span class="v">${it.qtyPerCtn || "-"}</span></div>
          <div class="stat-cell"><span class="k">PO CTN</span><span class="v">${it.poCtn}</span></div>
          <div class="stat-cell"><span class="k">PO Total</span><span class="v">${Number(it.poTotalQty).toLocaleString()}</span></div>
          <div class="stat-cell price"><span class="k">${it.rspRm ? "RSP (RM)" : "Cost RMB"}</span><span class="v" style="${it.rspRm ? "color:var(--green);" : ""}">${it.rspRm ? "RM " + esc(it.rspRm.replace(/^RM\s*/i, "")) : "¥" + Number(it.costRmb).toFixed(2)}</span></div>
        </div>
      </div>

      <div class="section-box">
        <div class="section-title">
          <span>➕ Adjust Checked Qty (CTN / PCS)</span>
          <span style="color:var(--teal);font-size:12.5px;">Total: ${it.checkedCtn} CTN${it.checkedPcs ? " + " + it.checkedPcs + " PCS" : ""} (${it.checkedTotalPcs.toLocaleString()} pcs)</span>
        </div>
        <div class="quick-add-row">
          <button type="button" class="btn-qty btn-qty-minus" data-add-ctn="-1">-1</button>
          <button type="button" class="btn-qty" data-add-ctn="1">+1</button>
          <button type="button" class="btn-qty" data-add-ctn="2">+2</button>
          <button type="button" class="btn-qty" data-add-ctn="5">+5</button>
          <button type="button" class="btn-qty" data-add-ctn="10">+10</button>
        </div>
        <div class="custom-add-grid">
          <div class="field">
            <label for="inAddCtn">Add / Minus CTN</label>
            <input type="number" id="inAddCtn" step="any" placeholder="e.g. 3 or -1" />
          </div>
          <div class="field">
            <label for="inAddPcs">Add / Minus PCS</label>
            <input type="number" id="inAddPcs" step="any" placeholder="e.g. 24 or -12" />
          </div>
          <button type="button" id="btnApplyCustomAdd" class="btn btn-teal" style="height:38px;">Apply</button>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:8px;padding-top:8px;border-top:1px dashed var(--line);flex-wrap:wrap;">
          <span style="font-size:11.5px;color:var(--muted);">Need direct fix?</span>
          <div style="display:flex;gap:6px;">
            <button type="button" id="btnSetExactQty" class="btn btn-outline btn-xs">✏️ Set Exact Qty</button>
            ${it.checkedCtn > 0 || it.checkedPcs > 0 ? `<button type="button" id="btnResetZero" class="btn btn-soft-red btn-xs">🗑️ Reset to 0</button>` : ""}
          </div>
        </div>
      </div>

      <div class="section-box">
        <div class="section-title"><span>🏷 Barcode / ISBN</span></div>
        <div class="inline-form">
          <input type="text" id="inItemBarcode" value="${esc(it.barcode)}" placeholder="Scan or enter barcode / ISBN..." />
          <button type="button" id="btnScanItemBarcode" class="btn btn-teal btn-sm" style="height:38px;">📷 Scan</button>
          <button type="button" id="btnSaveItemBarcode" class="btn btn-primary btn-sm" style="height:38px;">Save</button>
        </div>
      </div>

      <div class="section-box">
        <div class="section-title">
          <span>📸 Warehouse Photos (Auto-compressed to Google Drive)</span>
          <label class="btn btn-teal btn-xs" style="cursor:pointer;">
            📷 Take Photo
            <input type="file" id="inPhotoFile" accept="image/*" capture="environment" hidden />
          </label>
        </div>
        <div class="photo-strip">
          ${factoryTile}
          ${liveTiles}
          ${!factoryTile && !liveTiles ? `<span class="muted-note">No photos yet. Tap "Take Photo" to upload.</span>` : ""}
        </div>
      </div>

      <div class="section-box">
        <div class="section-title"><span>📝 Checker Remarks</span></div>
        <div class="inline-form">
          <input type="text" id="inItemRemark" value="${esc(it.remark)}" placeholder="e.g. Damaged box, Bay A, missing color..." />
          <button type="button" id="btnSaveRemark" class="btn btn-outline btn-sm" style="height:38px;">Save</button>
        </div>
      </div>

      <div class="section-box">
        <div class="section-title"><span>🕒 Check History Log</span></div>
        <div class="log-list">${logsHtml}</div>
      </div>

      <div class="dlg-actions">
        <button type="button" class="btn btn-indigo btn-sm" id="btnJumpToBoss">👔 Open in Boss View</button>
        <button type="button" class="btn btn-primary" data-close-dialog="dlgChecker">Done</button>
      </div>
    `;

    body.querySelectorAll("[data-add-ctn]").forEach((btn) => {
      btn.addEventListener("click", () => addCheckCount(itemId, parseFloat(btn.dataset.addCtn), 0));
    });

    document.getElementById("btnApplyCustomAdd").addEventListener("click", () => {
      const c = parseFloat(document.getElementById("inAddCtn").value) || 0;
      const p = parseFloat(document.getElementById("inAddPcs").value) || 0;
      addCheckCount(itemId, c, p);
    });

    document.getElementById("btnSetExactQty").addEventListener("click", () => {
      const ctnStr = window.prompt(`Enter exact Checked Cartons (CTN) for ${it.modelCode}:`, String(it.checkedCtn));
      if (ctnStr === null) return;
      const pcsStr = window.prompt(`Enter exact loose PCS for ${it.modelCode} (leave 0 if none):`, String(it.checkedPcs));
      if (pcsStr === null) return;
      const newCtn = Math.max(0, parseFloat(ctnStr) || 0);
      const newPcs = Math.max(0, parseFloat(pcsStr) || 0);
      const dCtn = Math.round((newCtn - it.checkedCtn) * 100) / 100;
      const dPcs = Math.round((newPcs - it.checkedPcs) * 100) / 100;
      const logs = [...it.checkLogs, { by: app.ensureUserName(), dCtn, dPcs, at: Date.now() }].slice(-30);
      app.updateLive(itemId, {
        checkedCtn: newCtn,
        checkedPcs: newPcs,
        checkLogs: logs,
        lastCheckedAt: newCtn > 0 || newPcs > 0 ? Date.now() : 0,
      });
      app.toast(`Updated ${it.modelCode} to ${newCtn} CTN${newPcs ? " + " + newPcs + " PCS" : ""}`, "ok");
    });

    document.getElementById("btnResetZero")?.addEventListener("click", () => {
      if (!window.confirm(`Reset checked quantity for ${it.modelCode} back to 0?`)) return;
      app.updateLive(itemId, {
        checkedCtn: 0,
        checkedPcs: 0,
        checkLogs: [],
        lastCheckedAt: 0,
      });
      app.toast(`Reset ${it.modelCode} checked count to 0`, "warn");
    });

    const inBc = document.getElementById("inItemBarcode");
    const saveBc = () => {
      app.updateLive(itemId, { barcode: inBc.value.trim() });
      app.toast("Barcode saved & synced!", "ok");
    };
    document.getElementById("btnSaveItemBarcode").addEventListener("click", saveBc);
    inBc.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (app.isImeEnter(e)) return;
        saveBc();
      }
    });
    document.getElementById("btnScanItemBarcode").addEventListener("click", () => {
      app.openBarcodeScanner((code) => {
        inBc.value = code;
        saveBc();
      });
    });

    document.getElementById("inPhotoFile").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        await app.uploadWarehousePhoto(itemId, file);
      } catch (err) {
        app.toast("Photo upload failed: " + err.message, "err");
      }
      e.target.value = "";
    });

    body.querySelectorAll("[data-del-photo]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.dataset.delPhoto, 10);
        const cur = app.getMergedItem(itemId);
        const next = cur.photos.filter((_, i) => i !== idx);
        app.updateLive(itemId, { photos: next });
        app.toast("Photo removed.", "warn");
      });
    });

    document.getElementById("btnSaveRemark").addEventListener("click", () => {
      const val = document.getElementById("inItemRemark").value.trim();
      app.updateLive(itemId, { remark: val });
      app.toast("Remark saved!", "ok");
    });

    document.getElementById("btnUndoCheck")?.addEventListener("click", () => undoLastLog(itemId));

    document.getElementById("btnJumpToBoss").addEventListener("click", () => {
      document.getElementById("dlgChecker").close();
      app.switchTab("boss");
      window.BossUI?.openBossModal(itemId);
    });
  }

  function init() {
    const app = window.POApp;
    const inSearch = document.getElementById("checkerSearch");
    const btnClear = document.getElementById("btnClearCheckerSearch");

    inSearch.addEventListener("input", () => {
      query = inSearch.value.trim();
      btnClear.hidden = !query;
      pageLimit = 40;
      renderList();
    });
    btnClear.addEventListener("click", () => {
      inSearch.value = "";
      query = "";
      btnClear.hidden = true;
      renderList();
    });

    document.getElementById("checkerVendor").addEventListener("change", (e) => {
      vendorFilter = e.target.value;
      pageLimit = 40;
      renderList();
    });

    document.getElementById("checkerStatusPills").addEventListener("click", (e) => {
      const btn = e.target.closest(".fpill");
      if (!btn) return;
      document.querySelectorAll("#checkerStatusPills .fpill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      statusFilter = btn.dataset.filter;
      pageLimit = 40;
      renderList();
    });

    document.getElementById("btnScanSearch").addEventListener("click", () => {
      app.openBarcodeScanner((code) => {
        inSearch.value = code;
        query = code;
        btnClear.hidden = false;
        renderList();
      });
    });

    const dlgExtra = document.getElementById("dlgExtra");
    document.getElementById("btnAddExtraItem").addEventListener("click", () => {
      document.getElementById("formExtraItem").reset();
      dlgExtra.showModal();
    });
    document.getElementById("formExtraItem").addEventListener("submit", (e) => {
      e.preventDefault();
      const qpc = parseFloat(document.getElementById("exQpc").value) || 0;
      const poCtn = parseFloat(document.getElementById("exPoCtn").value) || 0;
      const nameEn = document.getElementById("exNameEn").value.trim();
      const nameZh = document.getElementById("exNameZh").value.trim() || nameEn;
      const item = app.addExtraItem({
        poNo: document.getElementById("exPoNo").value.trim() || "EXTRA",
        vendor: document.getElementById("exVendor").value.trim(),
        modelCode: document.getElementById("exModel").value.trim(),
        nameEn,
        nameZh,
        barcode: document.getElementById("exBarcode").value.trim(),
        qtyPerCtn: qpc,
        poCtn,
        poTotalQty: Math.round(qpc * poCtn),
        costRmb: parseFloat(document.getElementById("exCost").value) || 0,
        poPhoto: "",
        notes: document.getElementById("exNotes").value.trim() || "Extra item added on-site",
      });
      app.populateVendorSelects();
      dlgExtra.close();
      app.toast(`Added ${item.modelCode}`, "ok");
      openCheckerModal(item.id);
    });

    document.getElementById("checkerList").addEventListener("click", (e) => {
      if (e.target.closest("#btnCheckerMore")) {
        pageLimit += 50;
        renderList();
        return;
      }
      const zoomEl = e.target.closest("[data-zoom]");
      if (zoomEl && zoomEl.dataset.zoom) {
        app.openLightbox(zoomEl.dataset.zoom, zoomEl.dataset.cap || "");
        return;
      }
      const copyEl = e.target.closest("[data-copy]");
      if (copyEl) {
        navigator.clipboard?.writeText(copyEl.dataset.copy).then(() => app.toast("Copied barcode: " + copyEl.dataset.copy, "ok"));
        return;
      }
      const qsBtn = e.target.closest("[data-quick-sub]");
      if (qsBtn) {
        addCheckCount(qsBtn.dataset.quickSub, -1, 0);
        return;
      }
      const qaBtn = e.target.closest("[data-quick-add]");
      if (qaBtn) {
        addCheckCount(qaBtn.dataset.quickAdd, 1, 0);
        return;
      }
      const openBtn = e.target.closest("[data-open-check]");
      if (openBtn) {
        openCheckerModal(openBtn.dataset.openCheck);
      }
    });

    document.getElementById("dlgChecker").addEventListener("click", (e) => {
      const zoomEl = e.target.closest("[data-zoom]");
      if (zoomEl && zoomEl.dataset.zoom) {
        app.openLightbox(zoomEl.dataset.zoom, zoomEl.dataset.cap || "");
      }
    });
    document.getElementById("dlgChecker").addEventListener("close", () => {
      activeModalItemId = null;
    });

    app.subscribe(renderList);
  }

  window.CheckerUI = { init, renderList, openCheckerModal };
})();
