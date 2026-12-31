/**
 * Workspace 2: Boss Allocation UI (English)
 * Logic:
 *  - "To Allocate" (default): ONLY shows items found/checked by Warehouse Checkers & not yet published!
 *  - "History": Shows all items Boss has allocated/published, with 1-tap Copy, Save as Template, and Edit!
 *  - "Templates": Dedicated view to create, inspect, edit, or delete reusable branch distribution templates!
 */
(function () {
  "use strict";

  let query = "";
  let vendorFilter = "";
  let subTab = "to_allocate"; // 'to_allocate' | 'history' | 'templates'
  let pageLimit = 40;
  let focusedBranchInput = null;

  function isFoundByChecker(it) {
    return it.checkedCtn > 0 || it.checkedPcs > 0 || (it.photos && it.photos.length > 0);
  }

  function isAllocatedHistory(it) {
    return it.allocBranches.length > 0 && !!it.dispatchStatus;
  }

  function matchesSearchAndVendor(it) {
    if (vendorFilter && it.vendor !== vendorFilter) return false;
    if (query) {
      const brText = it.allocBranches.map((b) => `${b} ${it.alloc[b]}`).join(" ");
      const hay = `${it.id} ${it.poNo} ${it.vendor} ${it.modelCode} ${it.nameZh} ${it.nameEn} ${it.barcode} ${it.notes} ${brText}`.toLowerCase();
      const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
      for (const t of tokens) {
        if (!hay.includes(t)) return false;
      }
    }
    return true;
  }

  function renderList() {
    const app = window.POApp;
    if (app.state.activeTab !== "boss") return;

    const all = app.getActiveMergedItems();
    const toAllocAll = all.filter((it) => isFoundByChecker(it) && !it.dispatchStatus);
    const historyAll = all.filter(isAllocatedHistory);
    const tplCount = Object.keys(app.state.templates || {}).length;

    // Update live counts on the 3 Boss sub-tabs
    const pillWrap = document.getElementById("bossStatusPills");
    if (pillWrap) {
      const p1 = pillWrap.querySelector('[data-filter="to_allocate"]');
      const p2 = pillWrap.querySelector('[data-filter="history"]');
      const p3 = pillWrap.querySelector('[data-filter="templates"]');
      if (p1) p1.textContent = `🔥 To Allocate (${toAllocAll.length})`;
      if (p2) p2.textContent = `📜 History (${historyAll.length})`;
      if (p3) p3.textContent = `⭐ Templates (${tplCount})`;
    }

    const listEl = document.getElementById("bossList");
    const sumEl = document.getElementById("bossSummaryBar");

    // ---------- SUB-TAB 3: TEMPLATES ----------
    if (subTab === "templates") {
      renderTemplatesTab(listEl, sumEl);
      return;
    }

    // ---------- SUB-TAB 1: TO ALLOCATE (Checked by warehouse ONLY) ----------
    if (subTab === "to_allocate") {
      const filtered = toAllocAll
        .filter(matchesSearchAndVendor)
        .sort((a, b) => (b.lastCheckedAt || 0) - (a.lastCheckedAt || 0));

      const copiedHint = app.state.lastBossAlloc
        ? `<span>📋 Copied buffer: <strong>${app.esc(app.state.lastBossAlloc.label)}</strong></span>`
        : `<span>Checked by warehouse only (PO total: ${all.length})</span>`;

      sumEl.innerHTML =
        `<span>Waiting for Boss: <strong>${filtered.length}</strong> item(s)</span>` + copiedHint;

      if (!filtered.length) {
        listEl.innerHTML = `
          <div class="empty-state">
            <div class="big">📦</div>
            <div><strong>No newly checked items waiting for allocation.</strong></div>
            <div style="margin-top:6px;font-size:12.5px;">Items appear here automatically in real time once Warehouse Checkers count cartons or upload photos.</div>
            ${historyAll.length ? `<div style="margin-top:12px;"><button type="button" class="btn btn-outline btn-sm" id="btnJumpHistory">📜 View ${historyAll.length} item(s) in History</button></div>` : ""}
          </div>
        `;
        return;
      }

      const slice = filtered.slice(0, pageLimit);
      let html = slice.map((it) => renderCard(it, false)).join("");
      if (filtered.length > pageLimit) {
        html += `<div class="load-more-wrap"><button type="button" class="btn btn-outline" id="btnBossMore">Load More (${filtered.length - pageLimit} remaining)</button></div>`;
      }
      listEl.innerHTML = html;
      return;
    }

    // ---------- SUB-TAB 2: HISTORY ----------
    const filtered = historyAll
      .filter(matchesSearchAndVendor)
      .sort((a, b) => (b.allocAt || 0) - (a.allocAt || 0));

    const copiedHint = app.state.lastBossAlloc
      ? `<span>📋 Ready to paste: <strong>${app.esc(app.state.lastBossAlloc.label)}</strong></span>`
      : `<span>Tap 📋 Copy or ⭐ Save Template on any item below</span>`;

    sumEl.innerHTML =
      `<span>Allocated History: <strong>${filtered.length}</strong> item(s)</span>` + copiedHint;

    if (!filtered.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="big">📜</div>
          <div><strong>No allocation history yet.</strong></div>
          <div style="margin-top:6px;font-size:12.5px;">Items published from "To Allocate" will be saved here so you can copy or save them as reusable templates.</div>
        </div>
      `;
      return;
    }

    const slice = filtered.slice(0, pageLimit);
    let html = slice.map((it) => renderCard(it, true)).join("");
    if (filtered.length > pageLimit) {
      html += `<div class="load-more-wrap"><button type="button" class="btn btn-outline" id="btnBossMore">Load More (${filtered.length - pageLimit} remaining)</button></div>`;
    }
    listEl.innerHTML = html;
  }

  function renderTemplatesTab(listEl, sumEl) {
    const app = window.POApp;
    const { esc } = app;
    const entries = Object.entries(app.state.templates || {}).filter(([, tpl]) => {
      if (!query) return true;
      const brs = Object.entries(tpl.alloc || {}).map(([b, v]) => `${b} ${v}`).join(" ");
      return `${tpl.name} ${brs}`.toLowerCase().includes(query.toLowerCase());
    });

    sumEl.innerHTML =
      `<span>Saved Templates: <strong>${entries.length}</strong></span>` +
      `<span>Reusable across all items &amp; synced to all devices</span>`;

    if (!entries.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="big">⭐</div>
          <div><strong>No saved templates yet.</strong></div>
          <div style="margin-top:8px;"><button type="button" class="btn btn-indigo btn-sm" data-create-tpl>+ Create New Template</button></div>
        </div>
      `;
      return;
    }

    listEl.innerHTML = entries
      .map(([id, tpl]) => {
        const filled = app.state.branches
          .filter((b) => tpl.alloc && String(tpl.alloc[b] || "").trim() !== "")
          .map((b) => [b, tpl.alloc[b]]);
        const summary = app.parseAllocationSummary(tpl.alloc || {}, 0);
        return `
          <article class="po-card" style="border-left:4px solid var(--indigo);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <strong style="font-size:15px;color:var(--navy);">⭐ ${esc(tpl.name)}</strong>
              <span class="status-badge sb-blue">${filled.length} branches · ~${summary.totalBoxes} box</span>
            </div>
            <div style="font-size:11.5px;color:#334155;background:#f8fafc;border:1px solid var(--line);border-radius:8px;padding:7px 9px;">
              ${filled.map(([b, v]) => `<span style="display:inline-block;margin:2px 8px 2px 0;"><strong>${esc(b)}</strong>:${esc(v)}</span>`).join("") || "<span class='muted-note'>Empty template</span>"}
            </div>
            <div class="card-foot">
              <button type="button" class="btn btn-soft-blue btn-xs" data-copy-tpl="${esc(id)}">📋 Copy to Buffer</button>
              <div class="quick-actions">
                <button type="button" class="btn btn-outline btn-xs" data-edit-tpl="${esc(id)}">✏️ Edit</button>
                <button type="button" class="btn btn-soft-red btn-xs" data-del-tpl="${esc(id)}">Delete</button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderCard(it, isHistory) {
    const app = window.POApp;
    const { esc, fmtTime } = app;
    const mainImg = (it.photos && it.photos.length ? it.photos[it.photos.length - 1].thumbUrl : "") || it.poPhoto || "";
    const photoCount = (it.poPhoto ? 1 : 0) + (it.photos ? it.photos.length : 0);

    const parsed = app.parseAllocationSummary(it.alloc, it.qtyPerCtn);
    let statusBadge = `<span class="status-badge sb-teal">🔥 Checked ${it.checkedCtn} CTN${it.checkedPcs ? "+" + it.checkedPcs + " pcs" : ""}</span>`;
    let cardCls = "state-checked";

    if (it.dispatchStatus === "completed") {
      statusBadge = `<span class="status-badge sb-green">✅ Completed (${it.allocBranches.length} branches)</span>`;
      cardCls = "state-done";
    } else if (it.dispatchStatus === "on_hold") {
      statusBadge = `<span class="status-badge sb-orange">⏸️ On Hold (${it.doneBranches.length}/${it.allocBranches.length})</span>`;
      cardCls = "state-hold";
    } else if (it.dispatchStatus === "in_progress") {
      statusBadge = `<span class="status-badge sb-blue">🔵 In Progress (${it.doneBranches.length}/${it.allocBranches.length})</span>`;
      cardCls = "state-inprog";
    } else if (it.dispatchStatus === "pending") {
      statusBadge = `<span class="status-badge sb-amber">🟡 Pending Claim (${it.allocBranches.length} branches · ~${parsed.estTotalBoxes} box)</span>`;
      cardCls = "state-pending";
    } else if (it.allocBranches.length > 0) {
      statusBadge = `<span class="status-badge sb-amber">📝 Draft (${it.allocBranches.length} branches)</span>`;
      cardCls = "state-pending";
    }

    const allocPreview = it.allocBranches.length
      ? `<div style="font-size:11.5px;color:#334155;background:#f8fafc;border:1px solid var(--line);border-radius:7px;padding:6px 8px;">
          ${it.allocBranches
            .map((b) => `<span style="display:inline-block;margin:1px 7px 1px 0;"><strong>${esc(b)}</strong>:${esc(it.alloc[b])}</span>`)
            .join("")}
        </div>`
      : "";

    const actionButtons = isHistory
      ? `<div class="quick-actions">
           <button type="button" class="btn btn-soft-blue btn-xs" data-copy-history="${esc(it.id)}" title="Copy this allocation to paste onto another item">📋 Copy</button>
           <button type="button" class="btn btn-outline btn-xs" data-save-history-tpl="${esc(it.id)}" title="Save this allocation as a reusable template">⭐ Save Template</button>
           <button type="button" class="btn btn-indigo btn-xs" data-open-boss="${esc(it.id)}">✏️ Edit</button>
         </div>`
      : `<div class="quick-actions">
           ${app.state.lastBossAlloc ? `<button type="button" class="btn btn-soft-blue btn-sm" data-quick-paste="${esc(it.id)}" title="Open & pre-fill with copied allocation">📋 Paste &amp; Edit</button>` : ""}
           <button type="button" class="btn btn-indigo btn-sm" data-open-boss="${esc(it.id)}">✏️ Allocate</button>
         </div>`;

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
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:3px;">
              ${it.barcode ? `<span class="barcode-chip" data-copy="${esc(it.barcode)}">🏷 ${esc(it.barcode)}</span>` : ""}
              <span style="font-size:11px;color:var(--muted);">
                ${isHistory ? `Allocated: ${fmtTime(it.allocAt)}` : `Checked: ${fmtTime(it.lastCheckedAt)} (${it.checkedCtn} CTN${it.checkedPcs ? "+" + it.checkedPcs + "p" : ""})`}
              </span>
            </div>
            ${it.remark ? `<div class="warn-note">Checker Note: ${esc(it.remark)}</div>` : ""}
            ${it.notes ? `<div class="warn-note">${esc(it.notes)}</div>` : ""}
          </div>
        </div>
        <div class="stats-grid" style="grid-template-columns:repeat(5,minmax(0,1fr));">
          <div class="stat-cell price"><span class="k">Cost RMB</span><span class="v">¥${Number(it.costRmb).toFixed(2)}</span></div>
          <div class="stat-cell" style="background:#f0fdf4;border-radius:6px;"><span class="k" style="color:var(--green);">RSP (RM)</span><span class="v" style="color:var(--green);">${it.rspRm ? "RM " + esc(it.rspRm.replace(/^RM\s*/i, "")) : "—"}</span></div>
          <div class="stat-cell"><span class="k">Qty/Ctn</span><span class="v">${it.qtyPerCtn || "-"}</span></div>
          <div class="stat-cell"><span class="k">PO CTN</span><span class="v">${it.poCtn}</span></div>
          <div class="stat-cell"><span class="k">PO Total</span><span class="v">${Number(it.poTotalQty).toLocaleString()}</span></div>
        </div>
        ${allocPreview}
        <div class="card-foot">
          ${statusBadge}
          ${actionButtons}
        </div>
      </article>
    `;
  }

  function openBossModal(itemId, prefillAlloc = null) {
    const app = window.POApp;
    const { esc, fmtTime } = app;
    const it = app.getMergedItem(itemId);
    if (!it) return;

    focusedBranchInput = null;
    document.getElementById("dlgBossTitle").textContent = `👔 Allocate: ${it.modelCode}`;
    const body = document.getElementById("dlgBossBody");

    const initialAlloc = prefillAlloc ? { ...prefillAlloc } : { ...it.alloc };

    const photosHtml = [
      it.poPhoto
        ? `<div class="photo-tile"><img src="${esc(it.poPhoto)}" data-zoom="${esc(it.poPhoto)}" data-cap="Factory PO Photo - ${esc(it.modelCode)}" /><span class="ptag">PO Photo</span></div>`
        : "",
      ...(it.photos || []).map(
        (ph, i) =>
          `<div class="photo-tile"><img src="${esc(ph.thumbUrl)}" data-zoom="${esc(ph.thumbUrl)}" data-cap="Warehouse #${i + 1} (${fmtTime(ph.at)})" onerror="if(this.dataset.fb)this.src=this.dataset.fb" data-fb="${esc(ph.fallbackUrl || "")}" /><span class="ptag">Photo #${i + 1}</span></div>`
      ),
    ]
      .filter(Boolean)
      .join("");

    const tplEntries = Object.entries(app.state.templates || {});
    const tplOptions =
      `<option value="">📂 Apply Template...</option>` +
      tplEntries.map(([id, t]) => `<option value="${esc(id)}">${esc(t.name)}</option>`).join("");

    const historyItems = app
      .getAllMergedItems()
      .filter((x) => x.id !== itemId && x.allocBranches.length > 0)
      .sort((a, b) => (b.allocAt || 0) - (a.allocAt || 0))
      .slice(0, 30);
    const copyOptions =
      `<option value="">📜 Copy from History...</option>` +
      historyItems
        .map((x) => `<option value="${esc(x.id)}">${esc(x.modelCode)} — ${esc(x.nameEn.slice(0, 18))} (${x.allocBranches.length})</option>`)
        .join("");

    const chipsHtml =
      app.state.quickChips.map((c) => `<button type="button" class="qchip" data-chip="${esc(c)}">${esc(c)}</button>`).join("") +
      `<button type="button" class="qchip" data-chip="__CLEAR__" style="background:#fee2e2;color:#b91c1c;border-color:#fca5a5;">Clear Cell</button>`;

    const branchesHtml = app.state.branches
      .map((b, idx) => {
        const val = initialAlloc[b] !== undefined ? String(initialAlloc[b]) : "";
        return `
          <div class="branch-cell ${val.trim() ? "filled" : ""}" data-bcell="${idx}">
            <label for="br_${idx}" title="${esc(b)}">${idx + 1}. ${esc(b)}</label>
            <input type="text" id="br_${idx}" data-branch="${esc(b)}" value="${esc(val)}" placeholder="e.g. 1box" autocomplete="off" />
          </div>
        `;
      })
      .join("");

    body.innerHTML = `
      <div class="section-box">
        <div style="display:flex;gap:10px;align-items:flex-start;">
          <div class="photo-strip" style="flex-shrink:0;max-width:160px;">
            ${photosHtml || `<div class="thumb-wrap"><span class="thumb-placeholder">📦</span></div>`}
          </div>
          <div style="flex:1;min-width:0;">
            <div class="card-code-row">
              <span class="model-code">${esc(it.modelCode)}</span>
              <span class="vendor-tag">${esc(it.vendor)}</span>
            </div>
            <div class="name-en-main" style="margin-top:3px;">${esc(it.nameEn)}</div>
            <div class="name-zh-sub">${esc(it.nameZh)}</div>
            <div style="font-size:11.5px;color:var(--muted);margin-top:3px;">
              PO: <strong>${esc(it.poNo)}</strong>
              ${it.barcode ? ` · ISBN: <span class="barcode-chip" data-copy="${esc(it.barcode)}">${esc(it.barcode)}</span>` : ""}
            </div>
            ${it.remark ? `<div class="warn-note">Warehouse Note: ${esc(it.remark)}</div>` : ""}
          </div>
        </div>
        <div class="stats-grid" style="margin-top:8px;">
          <div class="stat-cell price"><span class="k">Cost RMB</span><span class="v">¥${Number(it.costRmb).toFixed(2)}</span></div>
          <div class="stat-cell"><span class="k">Qty/Ctn</span><span class="v">${it.qtyPerCtn || "-"}</span></div>
          <div class="stat-cell"><span class="k">PO CTN</span><span class="v">${it.poCtn}</span></div>
          <div class="stat-cell"><span class="k">PO Total</span><span class="v">${Number(it.poTotalQty).toLocaleString()}</span></div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;margin-top:10px;background:#f0fdf4;border:1.5px solid #86efac;border-radius:9px;padding:8px 10px;">
          <label for="inBossRspRm" style="font-weight:800;font-size:13px;color:var(--green);white-space:nowrap;">💰 RSP (RM):</label>
          <input type="text" id="inBossRspRm" inputmode="decimal" value="${esc(it.rspRm)}" placeholder="e.g. 9.90 or 3 for RM10" autocomplete="off" style="flex:1;height:36px;border:1.5px solid #4ade80;border-radius:8px;padding:0 10px;font-size:15px;font-weight:800;color:var(--green);background:#fff;" />
        </div>
      </div>

      <div id="bossPoRefBanner" class="po-ref-banner"></div>

      <div class="boss-tools-bar">
        <button type="button" id="btnCopyLastAlloc" class="btn btn-soft-blue btn-xs" ${app.state.lastBossAlloc ? "" : "disabled"} title="Paste copied/last allocation">📋 Paste Copied${app.state.lastBossAlloc ? " (" + esc(app.state.lastBossAlloc.label) + ")" : ""}</button>
        <select id="selApplyTpl" aria-label="Apply Template">${tplOptions}</select>
        ${historyItems.length ? `<select id="selCopyFromItem" aria-label="Copy From History">${copyOptions}</select>` : ""}
        <button type="button" id="btnSaveAsTpl" class="btn btn-outline btn-xs">⭐ Save Template</button>
        <button type="button" id="btnClearAllBranches" class="btn btn-soft-red btn-xs">🧹 Clear</button>
      </div>

      <div class="quick-chips-bar" id="bossQuickChips" aria-label="Quick fill chips">
        <span style="font-size:11px;color:var(--muted);align-self:center;flex-shrink:0;">Quick Fill:</span>
        ${chipsHtml}
      </div>

      <div class="branch-grid" id="bossBranchGrid">
        ${branchesHtml}
      </div>

      <div class="dlg-actions" style="position:sticky;bottom:-14px;background:#fff;padding:10px 0 4px;border-top:1px solid var(--line);margin-top:12px;">
        <button type="button" class="btn btn-outline btn-sm" id="btnBossSaveDraft">💾 Save Draft</button>
        <button type="button" class="btn btn-amber" id="btnBossPublish">📤 Publish to Dispatch</button>
      </div>
    `;

    const readGridAlloc = () => {
      const alloc = {};
      body.querySelectorAll("#bossBranchGrid input[data-branch]").forEach((inp) => {
        const val = inp.value.trim();
        if (val) alloc[inp.dataset.branch] = val;
      });
      return alloc;
    };

    const fillGridAlloc = (allocObj) => {
      body.querySelectorAll("#bossBranchGrid input[data-branch]").forEach((inp) => {
        const b = inp.dataset.branch;
        const v = allocObj && allocObj[b] ? String(allocObj[b]) : "";
        inp.value = v;
        inp.closest(".branch-cell").classList.toggle("filled", !!v.trim());
      });
      updatePoRefBanner();
    };

    const updatePoRefBanner = () => {
      const alloc = readGridAlloc();
      const s = app.parseAllocationSummary(alloc, it.qtyPerCtn);
      const poCtn = Number(it.poCtn) || 0;
      const banner = document.getElementById("bossPoRefBanner");
      let cls = "po-ref-banner";
      let hint = "";
      if (poCtn > 0 && s.estTotalBoxes > poCtn + 0.001) {
        cls += " over";
        hint = `⚠️ Over PO by ~${(s.estTotalBoxes - poCtn).toFixed(2).replace(/\.00$/, "")} CTN`;
      } else if (poCtn > 0 && Math.abs(s.estTotalBoxes - poCtn) < 0.01 && s.filledCount > 0) {
        cls += " exact";
        hint = "✅ Matches PO Expected CTN";
      } else if (poCtn > 0 && s.filledCount > 0) {
        hint = `~${(poCtn - s.estTotalBoxes).toFixed(2).replace(/\.00$/, "")} CTN left`;
      }
      const qtyStr = [
        s.totalBoxes ? `${s.totalBoxes} box` : "",
        s.totalPcs ? `${s.totalPcs} pcs` : "",
      ]
        .filter(Boolean)
        .join(" + ") || "0";

      banner.className = cls;
      banner.innerHTML =
        `<span>📊 <strong>PO Ref (${poCtn} CTN)</strong>: <strong>${s.filledCount}</strong> branches · Est. <strong>${qtyStr}</strong> ${s.unparsedCount ? `(+${s.unparsedCount} text)` : ""}</span>` +
        `<span><strong>${hint}</strong> <span style="opacity:.75;">(Checked: ${it.checkedCtn} CTN)</span></span>`;
    };

    updatePoRefBanner();

    body.querySelectorAll("#bossBranchGrid input[data-branch]").forEach((inp) => {
      inp.addEventListener("focus", () => {
        body.querySelectorAll(".branch-cell.focused").forEach((c) => c.classList.remove("focused"));
        inp.closest(".branch-cell").classList.add("focused");
        focusedBranchInput = inp;
      });
      inp.addEventListener("input", () => {
        inp.closest(".branch-cell").classList.toggle("filled", !!inp.value.trim());
        updatePoRefBanner();
      });
    });

    document.getElementById("bossQuickChips").addEventListener("click", (e) => {
      const chip = e.target.closest("[data-chip]");
      if (!chip) return;
      const target = focusedBranchInput || body.querySelector("#bossBranchGrid input[data-branch]");
      if (!target) return;
      const val = chip.dataset.chip;
      target.value = val === "__CLEAR__" ? "" : val;
      target.closest(".branch-cell").classList.toggle("filled", !!target.value.trim());
      updatePoRefBanner();
      const allInps = Array.from(body.querySelectorAll("#bossBranchGrid input[data-branch]"));
      const idx = allInps.indexOf(target);
      if (val !== "__CLEAR__" && idx >= 0 && idx + 1 < allInps.length) {
        allInps[idx + 1].focus();
      }
    });

    document.getElementById("btnCopyLastAlloc").addEventListener("click", () => {
      if (!app.state.lastBossAlloc?.alloc) return;
      fillGridAlloc(app.state.lastBossAlloc.alloc);
      app.toast(`Pasted allocation from ${app.state.lastBossAlloc.label}!`, "ok");
    });

    document.getElementById("selApplyTpl").addEventListener("change", (e) => {
      const tid = e.target.value;
      if (!tid) return;
      const tpl = app.state.templates[tid];
      if (tpl) {
        fillGridAlloc(tpl.alloc);
        app.toast(`Applied template "${tpl.name}"`, "ok");
      }
      e.target.value = "";
    });

    document.getElementById("selCopyFromItem")?.addEventListener("change", (e) => {
      const sid = e.target.value;
      if (!sid) return;
      const src = app.getMergedItem(sid);
      if (src) {
        fillGridAlloc(src.alloc);
        app.toast(`Copied allocation from ${src.modelCode}`, "ok");
      }
      e.target.value = "";
    });

    document.getElementById("btnSaveAsTpl").addEventListener("click", () => {
      const alloc = readGridAlloc();
      if (!Object.keys(alloc).length) {
        app.toast("Fill at least one branch before saving a template.", "warn");
        return;
      }
      const name = window.prompt("Enter template name (e.g. All Branches 1box):");
      if (!name || !name.trim()) return;
      app.saveTemplate(null, name.trim(), alloc);
      app.toast(`Saved template "${name.trim()}"`, "ok");
      openBossModal(itemId, alloc);
    });

    document.getElementById("btnClearAllBranches").addEventListener("click", () => {
      fillGridAlloc({});
    });

    const saveAlloc = (publish) => {
      const alloc = readGridAlloc();
      const rspRm = (document.getElementById("inBossRspRm")?.value || "").trim();
      const hasAny = Object.keys(alloc).length > 0;
      if (publish && !hasAny) {
        app.toast("Enter at least 1 branch quantity before publishing.", "warn");
        return;
      }
      app.state.lastBossAlloc = {
        itemId: it.id,
        label: `${it.modelCode}`,
        alloc,
      };
      let nextStatus = it.dispatchStatus;
      if (publish) {
        nextStatus =
          it.dispatchStatus === "in_progress" || it.dispatchStatus === "on_hold"
            ? it.dispatchStatus
            : "pending";
      } else if (!hasAny) {
        nextStatus = "";
      }
      app.updateLive(itemId, {
        alloc,
        rspRm,
        allocBy: app.ensureUserName(),
        allocAt: Date.now(),
        dispatchStatus: nextStatus,
      });
      document.getElementById("dlgBoss").close();
      app.toast(
        publish
          ? `Published ${it.modelCode} (${Object.keys(alloc).length} branches) -> moved to History & Dispatch!`
          : `Saved draft for ${it.modelCode}`,
        "ok"
      );
    };

    document.getElementById("btnBossSaveDraft").addEventListener("click", () => saveAlloc(false));
    document.getElementById("btnBossPublish").addEventListener("click", () => saveAlloc(true));

    document.getElementById("dlgBoss").showModal();
  }

  // Create or edit a standalone reusable template
  function openTemplateEditorModal(editTplId = null) {
    const app = window.POApp;
    const { esc } = app;
    const existing = editTplId ? app.state.templates[editTplId] : null;
    const initialAlloc = existing ? existing.alloc || {} : {};
    let focusedInp = null;

    document.getElementById("dlgTemplatesTitle").textContent = existing
      ? `⭐ Edit Template: ${existing.name}`
      : "⭐ Create New Allocation Template";
    const body = document.getElementById("dlgTemplatesBody");

    const chipsHtml =
      app.state.quickChips.map((c) => `<button type="button" class="qchip" data-tchip="${esc(c)}">${esc(c)}</button>`).join("") +
      `<button type="button" class="qchip" data-tchip="__CLEAR__" style="background:#fee2e2;color:#b91c1c;border-color:#fca5a5;">Clear Cell</button>`;

    const branchesHtml = app.state.branches
      .map((b, idx) => {
        const val = initialAlloc[b] !== undefined ? String(initialAlloc[b]) : "";
        return `
          <div class="branch-cell ${val.trim() ? "filled" : ""}">
            <label for="tbr_${idx}">${idx + 1}. ${esc(b)}</label>
            <input type="text" id="tbr_${idx}" data-tbranch="${esc(b)}" value="${esc(val)}" placeholder="e.g. 1box" autocomplete="off" />
          </div>
        `;
      })
      .join("");

    body.innerHTML = `
      <div class="field" style="margin-bottom:10px;">
        <label for="inTplName">Template Name *</label>
        <input type="text" id="inTplName" value="${esc(existing?.name || "")}" placeholder="e.g. Kuantan Area Only / All 1box" />
      </div>
      <div class="quick-chips-bar" id="tplQuickChips">
        <span style="font-size:11px;color:var(--muted);align-self:center;flex-shrink:0;">Quick Fill:</span>
        ${chipsHtml}
      </div>
      <div class="branch-grid" id="tplBranchGrid">${branchesHtml}</div>
      <div class="dlg-actions" style="position:sticky;bottom:-14px;background:#fff;padding:10px 0 4px;border-top:1px solid var(--line);margin-top:12px;">
        <button type="button" class="btn btn-outline btn-sm" data-close-dialog="dlgTemplates">Cancel</button>
        <button type="button" class="btn btn-indigo" id="btnSaveTplEditor">💾 Save Template</button>
      </div>
    `;

    body.querySelectorAll("#tplBranchGrid input[data-tbranch]").forEach((inp) => {
      inp.addEventListener("focus", () => {
        focusedInp = inp;
      });
      inp.addEventListener("input", () => {
        inp.closest(".branch-cell").classList.toggle("filled", !!inp.value.trim());
      });
    });

    document.getElementById("tplQuickChips").addEventListener("click", (e) => {
      const chip = e.target.closest("[data-tchip]");
      if (!chip) return;
      const target = focusedInp || body.querySelector("#tplBranchGrid input[data-tbranch]");
      if (!target) return;
      const val = chip.dataset.tchip;
      target.value = val === "__CLEAR__" ? "" : val;
      target.closest(".branch-cell").classList.toggle("filled", !!target.value.trim());
      const allInps = Array.from(body.querySelectorAll("#tplBranchGrid input[data-tbranch]"));
      const idx = allInps.indexOf(target);
      if (val !== "__CLEAR__" && idx >= 0 && idx + 1 < allInps.length) {
        allInps[idx + 1].focus();
      }
    });

    document.getElementById("btnSaveTplEditor").addEventListener("click", () => {
      const name = document.getElementById("inTplName").value.trim();
      if (!name) {
        app.toast("Please enter a template name.", "warn");
        return;
      }
      const alloc = {};
      body.querySelectorAll("#tplBranchGrid input[data-tbranch]").forEach((inp) => {
        if (inp.value.trim()) alloc[inp.dataset.tbranch] = inp.value.trim();
      });
      if (!Object.keys(alloc).length) {
        app.toast("Fill at least one branch.", "warn");
        return;
      }
      app.saveTemplate(editTplId, name, alloc);
      document.getElementById("dlgTemplates").close();
      app.toast(`Saved template "${name}"!`, "ok");
    });

    document.getElementById("dlgTemplates").showModal();
  }

  function setSubTab(tab) {
    subTab = tab;
    pageLimit = 40;
    document.querySelectorAll("#bossStatusPills .fpill").forEach((b) => {
      b.classList.toggle("active", b.dataset.filter === tab);
    });
    renderList();
  }

  function init() {
    const app = window.POApp;
    const inSearch = document.getElementById("bossSearch");
    const btnClear = document.getElementById("btnClearBossSearch");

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

    document.getElementById("bossVendor").addEventListener("change", (e) => {
      vendorFilter = e.target.value;
      pageLimit = 40;
      renderList();
    });

    document.getElementById("bossStatusPills").addEventListener("click", (e) => {
      const btn = e.target.closest(".fpill");
      if (!btn) return;
      setSubTab(btn.dataset.filter);
    });

    document.getElementById("btnNewTemplateTop").addEventListener("click", () => openTemplateEditorModal(null));

    document.getElementById("bossList").addEventListener("click", (e) => {
      if (e.target.closest("#btnBossMore")) {
        pageLimit += 50;
        renderList();
        return;
      }
      if (e.target.closest("#btnJumpHistory")) {
        setSubTab("history");
        return;
      }
      if (e.target.closest("[data-create-tpl]")) {
        openTemplateEditorModal(null);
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
      // History card: 1-tap Copy to buffer
      const copyHist = e.target.closest("[data-copy-history]");
      if (copyHist) {
        const it = app.getMergedItem(copyHist.dataset.copyHistory);
        if (it) {
          app.state.lastBossAlloc = { itemId: it.id, label: it.modelCode, alloc: { ...it.alloc } };
          app.notify();
          app.toast(`Copied allocation from ${it.modelCode}! Ready to paste.`, "ok");
        }
        return;
      }
      // History card: 1-tap Save as Template
      const saveHistTpl = e.target.closest("[data-save-history-tpl]");
      if (saveHistTpl) {
        const it = app.getMergedItem(saveHistTpl.dataset.saveHistoryTpl);
        if (it) {
          const name = window.prompt(`Save ${it.modelCode}'s branch allocation as template name:`, `${it.modelCode} Pattern`);
          if (name && name.trim()) {
            app.saveTemplate(null, name.trim(), it.alloc);
            app.toast(`Saved template "${name.trim()}"!`, "ok");
          }
        }
        return;
      }
      // Template card: Copy to buffer / Edit / Delete
      const copyTpl = e.target.closest("[data-copy-tpl]");
      if (copyTpl) {
        const tpl = app.state.templates[copyTpl.dataset.copyTpl];
        if (tpl) {
          app.state.lastBossAlloc = { itemId: copyTpl.dataset.copyTpl, label: tpl.name, alloc: { ...tpl.alloc } };
          app.notify();
          app.toast(`Copied template "${tpl.name}"! Ready to paste.`, "ok");
        }
        return;
      }
      const editTpl = e.target.closest("[data-edit-tpl]");
      if (editTpl) {
        openTemplateEditorModal(editTpl.dataset.editTpl);
        return;
      }
      const delTpl = e.target.closest("[data-del-tpl]");
      if (delTpl) {
        const tpl = app.state.templates[delTpl.dataset.delTpl];
        if (window.confirm(`Delete template "${tpl?.name || ""}"?`)) {
          app.deleteTemplate(delTpl.dataset.delTpl);
          app.toast("Template deleted.", "warn");
        }
        return;
      }
      // Quick Paste & Edit on To Allocate card
      const qPaste = e.target.closest("[data-quick-paste]");
      if (qPaste && app.state.lastBossAlloc?.alloc) {
        openBossModal(qPaste.dataset.quickPaste, app.state.lastBossAlloc.alloc);
        return;
      }
      const openBtn = e.target.closest("[data-open-boss]");
      if (openBtn) {
        openBossModal(openBtn.dataset.openBoss);
      }
    });

    document.getElementById("dlgBoss").addEventListener("click", (e) => {
      const zoomEl = e.target.closest("[data-zoom]");
      if (zoomEl && zoomEl.dataset.zoom) {
        app.openLightbox(zoomEl.dataset.zoom, zoomEl.dataset.cap || "");
      }
      const copyEl = e.target.closest("[data-copy]");
      if (copyEl) {
        navigator.clipboard?.writeText(copyEl.dataset.copy).then(() => app.toast("Copied barcode: " + copyEl.dataset.copy, "ok"));
      }
    });

    app.subscribe(renderList);
  }

  window.BossUI = { init, renderList, openBossModal };
})();
