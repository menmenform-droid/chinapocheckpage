/**
 * Workspace 3: Dispatch / Picker UI (English)
 * Tabs (in order): In Progress (Default) | Pending | On Hold | History
 * Local Focus Lock (localStorage only, does not affect other devices):
 *  - Tap "🔒 Lock" on any In Progress item to focus strictly on that item (hides all others on this device)
 *  - Survives page reload / close & reopen on this device
 *  - Real-time branch checkbox sync continues identically for all users
 *  - Automatically unlocks on "⏸️ Hold to Save", "✅ Complete", or if item leaves In Progress
 */
(function () {
  "use strict";

  const LS_LOCKED_ITEM = "chinaPo_picker_locked_item_v1";

  let query = "";
  let statusFilter = "in_progress"; // 'in_progress' (default) | 'pending' | 'on_hold' | 'history'
  let lockedItemId = localStorage.getItem(LS_LOCKED_ITEM) || "";

  function setLock(itemId) {
    lockedItemId = itemId || "";
    if (lockedItemId) {
      localStorage.setItem(LS_LOCKED_ITEM, lockedItemId);
      statusFilter = "in_progress";
      syncFilterPills();
    } else {
      localStorage.removeItem(LS_LOCKED_ITEM);
    }
    renderList();
  }

  function syncBodyLockClass(isLocked) {
    document.body.classList.toggle("picker-locked", !!isLocked);
  }

  function clearLock(silent = false) {
    syncBodyLockClass(false);
    if (!lockedItemId) return;
    lockedItemId = "";
    localStorage.removeItem(LS_LOCKED_ITEM);
    if (!silent) {
      window.POApp.toast("🔓 Focus unlocked — showing all items.", "ok");
    }
  }

  function syncFilterPills() {
    document.querySelectorAll("#pickerStatusPills .fpill").forEach((b) => {
      b.classList.toggle("active", b.dataset.filter === statusFilter);
    });
  }

  function renderList() {
    const app = window.POApp;
    if (app.state.activeTab !== "picker") {
      syncBodyLockClass(false);
      return;
    }

    const all = app.getActiveMergedItems();

    // Auto-unlock if locked item is archived or no longer In Progress (locally or remotely)
    if (lockedItemId) {
      const lockedIt = app.getMergedItem(lockedItemId);
      const st = lockedIt ? lockedIt.dispatchStatus : "";
      const definitelyNotInProg =
        !lockedIt ||
        lockedIt.archived ||
        (st && st !== "in_progress") ||
        (app.state.fbInitialLoaded && st !== "in_progress");
      if (definitelyNotInProg) {
        clearLock(true);
      }
    }

    const inProgList = all.filter((x) => x.dispatchStatus === "in_progress");
    const pendingList = all.filter((x) => x.dispatchStatus === "pending");
    const holdList = all.filter((x) => x.dispatchStatus === "on_hold");
    const historyTasks = all.filter((x) => x.dispatchStatus === "completed");

    // Update live counts on pills
    const pills = document.getElementById("pickerStatusPills");
    if (pills) {
      const setTxt = (f, t) => {
        const el = pills.querySelector(`[data-filter="${f}"]`);
        if (el) el.textContent = t;
      };
      setTxt("in_progress", `🔵 In Progress (${inProgList.length})`);
      setTxt("pending", `🟡 Pending (${pendingList.length})`);
      setTxt("on_hold", `⏸️ On Hold (${holdList.length})`);
      setTxt("history", `📜 History (${historyTasks.length})`);
    }

    const listEl = document.getElementById("pickerList");
    const sumEl = document.getElementById("pickerSummaryBar");
    const { esc } = app;

    // ---------- FULL DISTRACTION-FREE FOCUS LOCK MODE ----------
    if (lockedItemId) {
      const lockedIt = app.getMergedItem(lockedItemId);
      if (lockedIt) {
        statusFilter = "in_progress";
        syncFilterPills();
        syncBodyLockClass(true);

        listEl.innerHTML =
          `<div class="focus-lock-banner">
            <div>
              <strong>🔒 Focus Locked: ${esc(lockedIt.modelCode)}</strong>
              <div style="font-size:11.5px;opacity:.9;">Navigation hidden to prevent mis-taps · Live sync active</div>
            </div>
            <div class="fl-actions">
              <button type="button" class="btn btn-outline btn-xs" data-unlock-focus style="background:#fff;color:#1e3a8a;border-color:#fff;">🔓 Unlock</button>
            </div>
          </div>` +
          renderTaskCard(lockedIt, false, true);
        return;
      }
    }

    syncBodyLockClass(false);

    const basePool =
      statusFilter === "in_progress"
        ? inProgList
        : statusFilter === "pending"
        ? pendingList
        : statusFilter === "on_hold"
        ? holdList
        : historyTasks;

    const filtered = basePool
      .filter((it) => {
        if (!query) return true;
        const brText = it.allocBranches.map((b) => `${b} ${it.alloc[b]}`).join(" ");
        const hay = `${it.id} ${it.poNo} ${it.vendor} ${it.modelCode} ${it.nameZh} ${it.nameEn} ${it.barcode} ${brText}`.toLowerCase();
        const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
        for (const t of tokens) {
          if (!hay.includes(t)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (statusFilter === "history") {
          return (b.completedAt || 0) - (a.completedAt || 0);
        }
        return (b.allocAt || 0) - (a.allocAt || 0);
      });

    sumEl.innerHTML =
      statusFilter === "history"
        ? `<span>📜 Completed History: <strong>${filtered.length}</strong> item(s)</span><span>Tap 🔄 Reopen to return an item to On Hold</span>`
        : `<span>🔵 In Progress <strong>${inProgList.length}</strong> · 🟡 Pending <strong>${pendingList.length}</strong> · ⏸️ On Hold <strong>${holdList.length}</strong></span>` +
          `<span>✅ History: ${historyTasks.length}</span>`;

    // If user switched to another tab while still having a locked In Progress item, show quick return banner
    let lockedReminderHtml = "";
    if (lockedItemId && statusFilter !== "in_progress") {
      const lockedIt = app.getMergedItem(lockedItemId);
      if (lockedIt && lockedIt.dispatchStatus === "in_progress") {
        lockedReminderHtml = `
          <div class="focus-lock-banner subtle">
            <span>🔒 Focus locked on <strong>${esc(lockedIt.modelCode)}</strong> (In Progress)</span>
            <div class="fl-actions">
              <button type="button" class="btn btn-primary btn-xs" data-goto-locked>👁️ Back to Locked Item</button>
              <button type="button" class="btn btn-outline btn-xs" data-unlock-focus>🔓 Unlock</button>
            </div>
          </div>`;
      }
    }

    if (!filtered.length) {
      const emptyMsg =
        statusFilter === "history"
          ? `<div class="empty-state"><div class="big">📜</div><div><strong>No completed dispatch tasks yet.</strong></div><div style="margin-top:6px;font-size:12.5px;">Tasks marked "✅ Complete" will move here automatically.</div></div>`
          : statusFilter === "in_progress"
          ? `<div class="empty-state"><div class="big">🔵</div><div><strong>No items currently In Progress.</strong></div><div style="margin-top:6px;font-size:12.5px;">Tap <strong>🟡 Pending (${pendingList.length})</strong> or <strong>⏸️ On Hold (${holdList.length})</strong> to claim or resume a task.</div></div>`
          : `<div class="empty-state"><div class="big">🎉</div><div><strong>No dispatch tasks in this tab!</strong></div><div style="margin-top:6px;font-size:12.5px;">New orders published by Boss will appear in Pending automatically in real time.</div></div>`;
      listEl.innerHTML = lockedReminderHtml + emptyMsg;
      return;
    }

    listEl.innerHTML =
      lockedReminderHtml +
      filtered.map((it) => renderTaskCard(it, statusFilter === "history", false)).join("");
  }

  function renderTaskCard(it, isHistory, isLockedView) {
    const app = window.POApp;
    const { esc, fmtTime } = app;
    const st = it.dispatchStatus;
    const isPending = st === "pending";
    const isHold = st === "on_hold";
    const isInProg = st === "in_progress";
    const mainImg = (it.photos && it.photos.length ? it.photos[it.photos.length - 1].thumbUrl : "") || it.poPhoto || "";
    const doneCnt = it.doneBranches.length;
    const totalBr = it.allocBranches.length;

    let cardCls = "state-inprog";
    let statusBadge = `<span class="status-badge sb-blue">🔵 In Progress (${doneCnt}/${totalBr})</span>`;
    if (isHistory || st === "completed") {
      cardCls = "state-done";
      statusBadge = `<span class="status-badge sb-green">✅ Completed (${doneCnt}/${totalBr}) · ${fmtTime(it.completedAt)}</span>`;
    } else if (isPending) {
      cardCls = "state-pending";
      statusBadge = `<span class="status-badge sb-amber">🟡 Pending Claim</span>`;
    } else if (isHold) {
      cardCls = "state-hold";
      statusBadge = `<span class="status-badge sb-orange">⏸️ On Hold — Saved (${doneCnt}/${totalBr})</span>`;
    }
    if (isLockedView) {
      cardCls += " is-locked-focus";
    }

    const branchesHtml = it.allocBranches
      .map((b) => {
        const done = !!it.dispatchDone[b];
        return `
          <label class="pbranch-item ${done ? "done" : ""}">
            <span class="pbranch-left">
              <input type="checkbox" class="pbranch-chk" data-chk-item="${esc(it.id)}" data-chk-branch="${esc(b)}" ${done ? "checked" : ""} ${isHistory ? "disabled" : ""} />
              <span class="pb-name">${esc(b)}</span>
            </span>
            <span class="pb-val">${esc(it.alloc[b])}</span>
          </label>
        `;
      })
      .join("");

    let footerActions = "";
    if (isHistory) {
      footerActions = `
        <div class="quick-actions" style="width:100%;justify-content:space-between;">
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-soft-red btn-sm" data-delete-history="${esc(it.id)}" title="Delete test/completed record and reset item">🗑️ Delete</button>
            <button type="button" class="btn btn-outline btn-sm" data-archive-one="${esc(it.id)}" title="Archive this completed item so it leaves active views">🗄️ Archive</button>
          </div>
          <button type="button" class="btn btn-outline btn-sm" data-reopen="${esc(it.id)}">🔄 Reopen</button>
        </div>`;
    } else if (isPending) {
      footerActions = `<button type="button" class="btn btn-amber btn-full" data-claim="${esc(it.id)}">✋ Claim Task</button>`;
    } else if (isHold) {
      footerActions = `
        <div class="quick-actions" style="width:100%;justify-content:space-between;">
          <button type="button" class="btn btn-soft-blue btn-sm" data-resume="${esc(it.id)}">▶️ Resume</button>
          <button type="button" class="btn btn-green" data-complete="${esc(it.id)}" style="flex:1;">✅ Complete → History</button>
        </div>`;
    } else {
      footerActions = `
        <div class="quick-actions" style="width:100%;justify-content:space-between;">
          <button type="button" class="btn btn-outline btn-sm" data-hold="${esc(it.id)}" style="border-color:#fb923c;color:#c2410c;background:#fff7ed;">⏸️ Hold to Save</button>
          <button type="button" class="btn btn-green" data-complete="${esc(it.id)}" style="flex:1;">✅ Complete → History</button>
        </div>`;
    }

    const lockControlHtml = isInProg
      ? isLockedView
        ? `<button type="button" class="btn btn-outline btn-xs" data-unlock-focus title="Unlock view to show all In Progress items">🔓 Unlock</button>`
        : `<button type="button" class="btn btn-soft-blue btn-xs" data-lock-focus="${esc(it.id)}" title="Lock screen to focus only on this item">🔒 Lock Focus</button>`
      : `<span style="font-size:11px;color:var(--muted);">Published: ${fmtTime(it.allocAt)}</span>`;

    return `
      <article class="po-card ${cardCls}" data-id="${esc(it.id)}">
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
          ${lockControlHtml}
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
    app.toast("Task claimed! Moved to In Progress.", "ok");
  }

  function holdToSaveTask(itemId) {
    const app = window.POApp;
    const it = app.getMergedItem(itemId);
    if (!it) return;
    if (lockedItemId === itemId) {
      clearLock(true);
    }
    app.updateLive(itemId, {
      dispatchStatus: "on_hold",
      heldAt: Date.now(),
    });
    app.toast(`⏸️ ${it.modelCode} saved & put On Hold (${it.doneBranches.length}/${it.allocBranches.length} done)!`, "warn");
  }

  function resumeTask(itemId) {
    const app = window.POApp;
    app.updateLive(itemId, {
      dispatchStatus: "in_progress",
    });
    app.toast("Resumed task to In Progress.", "ok");
  }

  function reopenTask(itemId) {
    const app = window.POApp;
    app.updateLive(itemId, {
      dispatchStatus: "on_hold",
      completedAt: 0,
    });
    app.toast("Reopened back to On Hold (progress kept).", "ok");
  }

  function deleteHistoryTask(itemId) {
    const app = window.POApp;
    const it = app.getMergedItem(itemId);
    if (!it) return;
    const ok = window.confirm(
      `Delete "${it.modelCode}" from History & reset its test record?\n\nThis clears its dispatch, allocation, RSP, and checked count from Firebase.`
    );
    if (!ok) return;
    if (lockedItemId === itemId) clearLock(true);
    app.removeLive(itemId);
    app.toast(`🗑️ Deleted & reset record for ${it.modelCode}`, "warn");
  }

  function completeTask(itemId) {
    const app = window.POApp;
    const it = app.getMergedItem(itemId);
    if (!it) return;
    const undone = it.allocBranches.length - it.doneBranches.length;
    if (undone > 0) {
      const ok = window.confirm(
        `${undone} branch(es) are still unchecked.\nMove to History as Completed (e.g. balance stored to warehouse)?`
      );
      if (!ok) return;
    }
    if (lockedItemId === itemId) {
      clearLock(true);
    }
    app.updateLive(itemId, {
      dispatchStatus: "completed",
      completedBy: app.ensureUserName(),
      completedAt: Date.now(),
    });
    app.toast(`✅ ${it.modelCode} completed & moved to History!`, "ok");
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
      statusFilter = btn.dataset.filter;
      syncFilterPills();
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
      const lockBtn = e.target.closest("[data-lock-focus]");
      if (lockBtn) {
        const id = lockBtn.dataset.lockFocus;
        const it = app.getMergedItem(id);
        setLock(id);
        app.toast(`🔒 Focus locked on ${it?.modelCode || id} (this device only)`, "ok");
        return;
      }
      if (e.target.closest("[data-unlock-focus]")) {
        clearLock(false);
        renderList();
        return;
      }
      if (e.target.closest("[data-goto-locked]")) {
        statusFilter = "in_progress";
        syncFilterPills();
        renderList();
        return;
      }
      const claimBtn = e.target.closest("[data-claim]");
      if (claimBtn) { claimTask(claimBtn.dataset.claim); return; }
      const holdBtn = e.target.closest("[data-hold]");
      if (holdBtn) { holdToSaveTask(holdBtn.dataset.hold); return; }
      const resumeBtn = e.target.closest("[data-resume]");
      if (resumeBtn) { resumeTask(resumeBtn.dataset.resume); return; }
      const reopenBtn = e.target.closest("[data-reopen]");
      if (reopenBtn) { reopenTask(reopenBtn.dataset.reopen); return; }
      const delHistBtn = e.target.closest("[data-delete-history]");
      if (delHistBtn) { deleteHistoryTask(delHistBtn.dataset.deleteHistory); return; }
      const archBtn = e.target.closest("[data-archive-one]");
      if (archBtn) {
        const id = archBtn.dataset.archiveOne;
        const it = app.getMergedItem(id);
        app.setItemsArchived([id], true);
        app.toast(`🗄️ Archived ${it?.modelCode || id} (can restore anytime in Master)`, "ok");
        return;
      }
      const compBtn = e.target.closest("[data-complete]");
      if (compBtn) { completeTask(compBtn.dataset.complete); }
    });

    listEl.addEventListener("change", (e) => {
      const chk = e.target.closest("input[data-chk-item]");
      if (!chk) return;
      const itemId = chk.dataset.chkItem;
      const branch = chk.dataset.chkBranch;
      const it = app.getMergedItem(itemId);
      // Tapping a branch checkbox on Pending or On Hold auto-activates it to In Progress
      if (it && (it.dispatchStatus === "pending" || it.dispatchStatus === "on_hold")) {
        app.updateLive(itemId, {
          dispatchStatus: "in_progress",
          claimedBy: "Claimed",
          claimedAt: it.claimedAt || Date.now(),
        });
      }
      app.toggleDispatchBranch(itemId, branch, chk.checked);
    });

    app.subscribe(renderList);
  }

  window.PickerUI = { init, renderList };
})();
