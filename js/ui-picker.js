/**
 * Workspace 3: Dispatch / Picker UI (English)
 * Shows ONLY Pending & In-Progress tasks. Completed tasks disappear immediately into Admin Archive!
 */
(function () {
  "use strict";

  let query = "";
  let statusFilter = "active";

  function renderList() {
    const app = window.POApp;
    if (app.state.activeTab !== "picker") return;

    const all = app.getAllMergedItems();

    const activeTasks = all.filter(
      (it) => it.dispatchStatus === "pending" || it.dispatchStatus === "in_progress"
    );

    const pendingCount = activeTasks.filter((x) => x.dispatchStatus === "pending").length;
    const inProgCount = activeTasks.filter((x) => x.dispatchStatus === "in_progress").length;
    const completedCount = all.filter((x) => x.dispatchStatus === "completed").length;

    const filtered = activeTasks
      .filter((it) => {
        if (statusFilter === "pending" && it.dispatchStatus !== "pending") return false;
        if (statusFilter === "in_progress" && it.dispatchStatus !== "in_progress") return false;

        if (query) {
          const brText = it.allocBranches.map((b) => `${b} ${it.alloc[b]}`).join(" ");
          const hay = `${it.id} ${it.poNo} ${it.vendor} ${it.modelCode} ${it.nameZh} ${it.nameEn} ${it.barcode} ${brText}`.toLowerCase();
          const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
          for (const t of tokens) {
            if (!hay.includes(t)) return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        if (a.dispatchStatus !== b.dispatchStatus) {
          return a.dispatchStatus === "pending" ? -1 : 1;
        }
        return (b.allocAt || 0) - (a.allocAt || 0);
      });

    document.getElementById("pickerSummaryBar").innerHTML =
      `<span>🟡 Pending <strong>${pendingCount}</strong> · 🔵 In Progress <strong>${inProgCount}</strong></span>` +
      `<span>✅ Completed: ${completedCount} (hidden here)</span>`;

    const listEl = document.getElementById("pickerList");
    if (!filtered.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="big">🎉</div>
          <div><strong>No pending or active dispatch tasks!</strong></div>
          <div style="margin-top:6px;font-size:12.5px;">New orders published by Boss will appear here automatically in real time.</div>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered.map(renderTaskCard).join("");
  }

  function renderTaskCard(it) {
    const app = window.POApp;
    const { esc, fmtTime } = app;
    const isPending = it.dispatchStatus === "pending";
    const mainImg = (it.photos && it.photos.length ? it.photos[it.photos.length - 1].thumbUrl : "") || it.poPhoto || "";
    const doneCnt = it.doneBranches.length;
    const totalBr = it.allocBranches.length;

    const statusBadge = isPending
      ? `<span class="status-badge sb-amber">🟡 Pending Claim</span>`
      : `<span class="status-badge sb-blue">🔵 Claimed · In Progress (${doneCnt}/${totalBr})</span>`;

    const branchesHtml = it.allocBranches
      .map((b) => {
        const done = !!it.dispatchDone[b];
        return `
          <label class="pbranch-item ${done ? "done" : ""}">
            <span class="pbranch-left">
              <input type="checkbox" class="pbranch-chk" data-chk-item="${esc(it.id)}" data-chk-branch="${esc(b)}" ${done ? "checked" : ""} />
              <span class="pb-name">${esc(b)}</span>
            </span>
            <span class="pb-val">${esc(it.alloc[b])}</span>
          </label>
        `;
      })
      .join("");

    const footerActions = isPending
      ? `<button type="button" class="btn btn-amber btn-full" data-claim="${esc(it.id)}">✋ Claim Task</button>`
      : `<div class="quick-actions" style="width:100%;justify-content:space-between;">
           <button type="button" class="btn btn-outline btn-sm" data-release="${esc(it.id)}">↩️ Release</button>
           <button type="button" class="btn btn-green" data-complete="${esc(it.id)}" style="flex:1;">✅ Complete / Store Warehouse</button>
         </div>`;

    return `
      <article class="po-card ${isPending ? "state-pending" : "state-inprog"}" data-id="${esc(it.id)}">
        <div class="card-top">
          <div class="thumb-wrap" data-zoom="${esc(mainImg)}" data-cap="${esc(it.modelCode + " — " + it.nameEn)}">
            ${mainImg ? `<img src="${esc(mainImg)}" alt="" loading="lazy" />` : `<span class="thumb-placeholder">📦</span>`}
          </div>
          <div class="card-info">
            <div class="card-code-row">
              <span class="model-code">${esc(it.modelCode)}</span>
              <span class="vendor-tag">${esc(it.vendor)}</span>
            </div>
            <div class="name-en-main">${esc(it.nameEn)}</div>
            <div class="name-zh-sub">${esc(it.nameZh)}</div>
            <div style="font-size:11.5px;color:var(--muted);margin-top:3px;">
              Qty/Ctn: <strong>${it.qtyPerCtn || "-"}</strong> · PO: <strong>${it.poCtn} CTN</strong> · Checked: <strong style="color:var(--teal);">${it.checkedCtn} CTN${it.checkedPcs ? "+" + it.checkedPcs + " pcs" : ""}</strong>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:3px;">
              ${it.rspRm ? `<span class="status-badge sb-green" style="font-size:12px;">💰 RSP RM ${esc(it.rspRm.replace(/^RM\s*/i, ""))}</span>` : ""}
              ${it.barcode ? `<span class="barcode-chip" data-copy="${esc(it.barcode)}">🏷 ${esc(it.barcode)}</span>` : ""}
            </div>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
          ${statusBadge}
          <span style="font-size:11px;color:var(--muted);">Published: ${fmtTime(it.allocAt)}</span>
        </div>

        <div class="picker-branches">
          ${branchesHtml || `<div class="muted-note">No branches assigned.</div>`}
        </div>

        <div class="card-foot" style="margin-top:4px;">
          ${footerActions}
        </div>
      </article>
    `;
  }

  function claimTask(itemId) {
    const app = window.POApp;
    app.updateLive(itemId, {
      dispatchStatus: "in_progress",
      claimedBy: "Claimed",
      claimedAt: Date.now(),
    });
    app.toast("Task claimed!", "ok");
  }

  function releaseTask(itemId) {
    const app = window.POApp;
    app.updateLive(itemId, {
      dispatchStatus: "pending",
      claimedBy: "",
      claimedAt: 0,
    });
    app.toast("Released back to Pending queue (checked progress kept).", "warn");
  }

  function completeTask(itemId) {
    const app = window.POApp;
    const it = app.getMergedItem(itemId);
    if (!it) return;
    const undone = it.allocBranches.length - it.doneBranches.length;
    if (undone > 0) {
      const ok = window.confirm(
        `${undone} branch(es) are still unchecked.\nMark as Complete (e.g. balance stored to warehouse) and remove from Pending board?`
      );
      if (!ok) return;
    }
    app.updateLive(itemId, {
      dispatchStatus: "completed",
      completedBy: app.ensureUserName(),
      completedAt: Date.now(),
    });
    app.toast(`✅ ${it.modelCode} completed & moved out of Pending board!`, "ok");
  }

  function init() {
    const app = window.POApp;
    const inSearch = document.getElementById("pickerSearch");
    const btnClear = document.getElementById("btnClearPickerSearch");

    inSearch.addEventListener("input", () => {
      query = inSearch.value.trim();
      btnClear.hidden = !query;
      renderList();
    });
    btnClear.addEventListener("click", () => {
      inSearch.value = "";
      query = "";
      btnClear.hidden = true;
      renderList();
    });

    document.getElementById("pickerStatusPills").addEventListener("click", (e) => {
      const btn = e.target.closest(".fpill");
      if (!btn) return;
      document.querySelectorAll("#pickerStatusPills .fpill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      statusFilter = btn.dataset.filter;
      renderList();
    });

    const listEl = document.getElementById("pickerList");
    listEl.addEventListener("click", (e) => {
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
      const claimBtn = e.target.closest("[data-claim]");
      if (claimBtn) {
        claimTask(claimBtn.dataset.claim);
        return;
      }
      const relBtn = e.target.closest("[data-release]");
      if (relBtn) {
        releaseTask(relBtn.dataset.release);
        return;
      }
      const compBtn = e.target.closest("[data-complete]");
      if (compBtn) {
        completeTask(compBtn.dataset.complete);
      }
    });

    listEl.addEventListener("change", (e) => {
      const chk = e.target.closest("input[data-chk-item]");
      if (!chk) return;
      const itemId = chk.dataset.chkItem;
      const branch = chk.dataset.chkBranch;
      const it = app.getMergedItem(itemId);
      if (it && it.dispatchStatus === "pending") {
        app.updateLive(itemId, {
          dispatchStatus: "in_progress",
          claimedBy: "Claimed",
          claimedAt: Date.now(),
        });
      }
      app.toggleDispatchBranch(itemId, branch, chk.checked);
    });

    app.subscribe(renderList);
  }

  window.PickerUI = { init, renderList };
})();
