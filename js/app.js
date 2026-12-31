/**
 * China PO Tracker — Core State, Firebase RTDB Ultra-Low-Quota Sync, GAS Drive/Sheet Engine
 */
(function () {
  "use strict";

  const LS_STATE = "chinaPo_local_state_v1";
  const LS_CLOUD = "chinaPo_cloud_cfg_v1";

  const DEFAULT_QUICK_CHIPS = [
    "1box", "2box", "3box", "0.5box", "half box", "1ctn", "2ctn", "12pcs", "24pcs", "48pcs",
  ];

  const DEFAULT_TEMPLATES = {
    tpl_all_1box: {
      name: "All Branches 1box",
      alloc: Object.fromEntries((window.DEFAULT_PO_SEED?.branches || []).map((b) => [b, "1box"])),
    },
    tpl_main_2_small_1: {
      name: "Main Branches 2box / Others 1box",
      alloc: Object.fromEntries(
        (window.DEFAULT_PO_SEED?.branches || []).map((b) => [
          b,
          ["MBS WORLD", "SEMAMBU", "TEMERLOH", "CHUKAI", "MENTAKAB", "SEGAMAT", "TRG AUSTIN"].includes(b)
            ? "2box"
            : "1box",
        ])
      ),
    },
  };

  const TAB_TITLES = {
    home: "China PO Tracker",
    checker: "Warehouse Checker",
    boss: "Boss Allocation",
    picker: "Dispatch / Picker",
    admin: "Master & Settings",
  };

  const state = {
    containerId: window.APP_CLOUD_CONFIG?.defaultContainer || window.DEFAULT_PO_SEED?.containerId || "MBS26-A-9M",
    branches: [...(window.DEFAULT_PO_SEED?.branches || [])],
    quickChips: [...DEFAULT_QUICK_CHIPS],
    templates: JSON.parse(JSON.stringify(DEFAULT_TEMPLATES)),
    items: JSON.parse(JSON.stringify(window.DEFAULT_PO_SEED?.items || {})),
    live: {},
    lastBossAlloc: null,
    cloud: {
      firebaseDatabaseURL: "",
      gasWebAppURL: "",
    },
    syncMode: "local",
    fbInitialLoaded: true,
    activeTab: "home",
    listeners: new Set(),
  };

  let fbApp = null;
  let fbDb = null;
  let fbUnsubs = [];
  let scannerStream = null;
  let scannerTimer = null;

  // ================= HELPERS =================
  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isImeEnter(e) {
    return e.isComposing || e.keyCode === 229;
  }

  function toast(msg, type = "") {
    const stack = document.getElementById("toastStack");
    if (!stack) return;
    const el = document.createElement("div");
    el.className = "toast" + (type ? " " + type : "");
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  function fmtTime(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");
    return `${mm}/${dd} ${hh}:${mi}`;
  }

  function getMergedItem(id) {
    const base = state.items[id];
    if (!base) return null;
    const lv = state.live[id] || {};
    const qpc = Number(base.qtyPerCtn) || 0;
    const checkedCtn = Number(lv.checkedCtn) || 0;
    const checkedPcs = Number(lv.checkedPcs) || 0;
    const checkedTotalPcs = Math.round((checkedCtn * qpc + checkedPcs) * 100) / 100;
    const barcode = lv.barcode !== undefined && lv.barcode !== "" ? lv.barcode : (base.barcode || "");
    const alloc = lv.alloc || {};
    const dispatchDone = lv.dispatchDone || {};
    const allocBranches = state.branches.filter((b) => alloc[b] !== undefined && String(alloc[b]).trim() !== "");
    const doneBranches = allocBranches.filter((b) => !!dispatchDone[b]);
    return {
      ...base,
      barcode,
      checkedCtn,
      checkedPcs,
      checkedTotalPcs,
      checkLogs: Array.isArray(lv.checkLogs) ? lv.checkLogs : Object.values(lv.checkLogs || {}),
      photos: Array.isArray(lv.photos) ? lv.photos : Object.values(lv.photos || {}),
      alloc,
      rspRm: lv.rspRm !== undefined ? String(lv.rspRm) : "",
      allocBy: lv.allocBy || "",
      allocAt: lv.allocAt || 0,
      dispatchStatus: lv.dispatchStatus || "",
      claimedBy: lv.claimedBy || "",
      claimedAt: lv.claimedAt || 0,
      dispatchDone,
      completedBy: lv.completedBy || "",
      completedAt: lv.completedAt || 0,
      archived: !!lv.archived,
      archivedAt: lv.archivedAt || 0,
      remark: lv.remark || "",
      allocBranches,
      doneBranches,
      lastCheckedAt: lv.lastCheckedAt || 0,
    };
  }

  function getAllMergedItems() {
    return Object.keys(state.items)
      .sort((a, b) => {
        const na = parseInt(a.replace(/\D/g, ""), 10) || 999999;
        const nb = parseInt(b.replace(/\D/g, ""), 10) || 999999;
        if (na !== nb) return na - nb;
        return a.localeCompare(b);
      })
      .map(getMergedItem)
      .filter(Boolean);
  }

  function getActiveMergedItems() {
    return getAllMergedItems().filter((it) => !it.archived);
  }

  function getArchivedMergedItems() {
    return getAllMergedItems().filter((it) => !!it.archived);
  }

  /**
   * Smart non-blocking parser for Boss free-text branch allocations.
   * Understands "1box", "2ctn", "0.5box", "half box", "半箱", "24pcs", bare numbers, etc.
   */
  function parseAllocationSummary(alloc, qtyPerCtn) {
    const qpc = Number(qtyPerCtn) || 0;
    let filledCount = 0;
    let totalBoxes = 0;
    let totalPcs = 0;
    let unparsedCount = 0;

    for (const b of state.branches) {
      const raw = String((alloc || {})[b] || "").trim();
      if (!raw) continue;
      filledCount++;
      const s = raw.toLowerCase();
      if (s.includes("half") || s.includes("半箱") || s.includes("半件")) {
        totalBoxes += 0.5;
        continue;
      }
      const mBox = s.match(/(\d+(?:\.\d+)?)\s*(?:box|boxes|ctn|ctns|carton|cartons|箱|件)/i);
      const mPcs = s.match(/(\d+(?:\.\d+)?)\s*(?:pcs|pc|units|unit|个|支|本|套|包|盒)/i);
      if (mBox || mPcs) {
        if (mBox) totalBoxes += parseFloat(mBox[1]);
        if (mPcs) totalPcs += parseFloat(mPcs[1]);
      } else if (/^\d+(?:\.\d+)?$/.test(s)) {
        totalBoxes += parseFloat(s);
      } else {
        unparsedCount++;
      }
    }
    const estTotalBoxes = qpc > 0 ? totalBoxes + totalPcs / qpc : totalBoxes;
    return {
      filledCount,
      totalBoxes: Math.round(totalBoxes * 100) / 100,
      totalPcs: Math.round(totalPcs * 100) / 100,
      estTotalBoxes: Math.round(estTotalBoxes * 100) / 100,
      unparsedCount,
    };
  }

  // ================= PERSISTENCE & REALTIME SYNC =================
  function loadLocalConfigAndState() {
    const params = new URLSearchParams(window.location.search);
    const qFb = params.get("fb");
    const qGas = params.get("gas");

    let savedCloud = {};
    try {
      savedCloud = JSON.parse(localStorage.getItem(LS_CLOUD) || "{}");
    } catch {}

    state.cloud.firebaseDatabaseURL =
      (qFb || savedCloud.firebaseDatabaseURL || window.APP_CLOUD_CONFIG?.firebaseDatabaseURL || "").trim().replace(/\/+$/, "");
    state.cloud.gasWebAppURL =
      (qGas || savedCloud.gasWebAppURL || window.APP_CLOUD_CONFIG?.gasWebAppURL || "").trim();

    if (qFb || qGas) {
      localStorage.setItem(LS_CLOUD, JSON.stringify(state.cloud));
      try {
        window.history.replaceState({}, document.title, window.location.pathname);
      } catch {}
    }

    try {
      const saved = JSON.parse(localStorage.getItem(LS_STATE) || "null");
      if (saved && saved.containerId === state.containerId) {
        if (Array.isArray(saved.branches) && saved.branches.length) state.branches = saved.branches;
        if (Array.isArray(saved.quickChips) && saved.quickChips.length) state.quickChips = saved.quickChips;
        if (saved.templates && typeof saved.templates === "object") state.templates = saved.templates;
        if (saved.items && typeof saved.items === "object") {
          state.items = { ...state.items, ...saved.items };
        }
        if (saved.live && typeof saved.live === "object") state.live = saved.live;
        if (saved.lastBossAlloc) state.lastBossAlloc = saved.lastBossAlloc;
      }
    } catch {}
  }

  function persistLocal() {
    try {
      localStorage.setItem(
        LS_STATE,
        JSON.stringify({
          containerId: state.containerId,
          branches: state.branches,
          quickChips: state.quickChips,
          templates: state.templates,
          items: state.items,
          live: state.live,
          lastBossAlloc: state.lastBossAlloc,
        })
      );
    } catch (e) {
      console.warn("localStorage save warning:", e);
    }
  }

  function notify() {
    updateHeaderAndBadges();
    for (const fn of state.listeners) {
      try {
        fn();
      } catch (e) {
        console.error(e);
      }
    }
  }

  function subscribe(fn) {
    state.listeners.add(fn);
    return () => state.listeners.delete(fn);
  }

  function setSyncPill(mode, text) {
    state.syncMode = mode;
    const pill = document.getElementById("syncPill");
    if (!pill) return;
    pill.className = "sync-pill " + mode;
    pill.textContent = text;
  }

  function connectFirebase() {
    disconnectFirebase();
    const url = state.cloud.firebaseDatabaseURL;
    if (!url) {
      state.fbInitialLoaded = true;
      setSyncPill("local", "🟡 Local Mode");
      return false;
    }
    if (!window.firebase || !window.firebase.database) {
      state.fbInitialLoaded = true;
      setSyncPill("offline", "🔴 SDK Error");
      return false;
    }
    state.fbInitialLoaded = false;
    try {
      const appName = "chinaPoApp_" + Date.now();
      const baseCfg = window.APP_CLOUD_CONFIG?.firebaseConfig || {};
      fbApp = window.firebase.initializeApp({ ...baseCfg, databaseURL: url }, appName);
      fbDb = fbApp.database();

      const base = `chinaPo`;
      const cPath = `${base}/containers/${state.containerId}`;

      const connRef = fbDb.ref(".info/connected");
      const connCb = connRef.on("value", (snap) => {
        if (snap.val() === true) {
          setSyncPill("live", "🟢 Live Sync");
        } else {
          setSyncPill("offline", "🟠 Offline Queue");
        }
      });
      fbUnsubs.push(() => connRef.off("value", connCb));

      const metaRef = fbDb.ref(`${base}/meta`);
      const metaCb = metaRef.on("value", (snap) => {
        const val = snap.val();
        if (!val) {
          metaRef.set({
            activeContainer: state.containerId,
            branches: state.branches,
            quickChips: state.quickChips,
            templates: state.templates,
          });
          return;
        }
        if (Array.isArray(val.branches) && val.branches.length) state.branches = val.branches;
        if (Array.isArray(val.quickChips) && val.quickChips.length) state.quickChips = val.quickChips;
        if (val.templates && typeof val.templates === "object") state.templates = val.templates;
        persistLocal();
        notify();
      });
      fbUnsubs.push(() => metaRef.off("value", metaCb));

      const itemsRef = fbDb.ref(`${cPath}/items`);
      const onItemAdd = itemsRef.on("child_added", (snap) => {
        const k = snap.key;
        const v = snap.val();
        if (k && v) {
          state.items[k] = v;
          populateVendorSelects();
          persistLocal();
          notify();
        }
      });
      const onItemChg = itemsRef.on("child_changed", (snap) => {
        const k = snap.key;
        const v = snap.val();
        if (k && v) {
          state.items[k] = v;
          populateVendorSelects();
          persistLocal();
          notify();
        }
      });
      const onItemRem = itemsRef.on("child_removed", (snap) => {
        const k = snap.key;
        if (k && !window.DEFAULT_PO_SEED?.items?.[k]) {
          delete state.items[k];
          populateVendorSelects();
          persistLocal();
          notify();
        }
      });
      fbUnsubs.push(() => {
        itemsRef.off("child_added", onItemAdd);
        itemsRef.off("child_changed", onItemChg);
        itemsRef.off("child_removed", onItemRem);
      });

      const liveRef = fbDb.ref(`${cPath}/live`);
      liveRef.once("value").then(() => {
        state.fbInitialLoaded = true;
        populateVendorSelects();
        notify();
      }).catch(() => {
        state.fbInitialLoaded = true;
      });
      const onLiveAdd = liveRef.on("child_added", (snap) => {
        if (snap.key) {
          const prevArch = !!state.live[snap.key]?.archived;
          state.live[snap.key] = snap.val() || {};
          if (!!state.live[snap.key].archived !== prevArch) populateVendorSelects();
          persistLocal();
          notify();
        }
      });
      const onLiveChg = liveRef.on("child_changed", (snap) => {
        if (snap.key) {
          const prevArch = !!state.live[snap.key]?.archived;
          state.live[snap.key] = snap.val() || {};
          if (!!state.live[snap.key].archived !== prevArch) populateVendorSelects();
          persistLocal();
          notify();
        }
      });
      const onLiveRem = liveRef.on("child_removed", (snap) => {
        if (snap.key) {
          const prevArch = !!state.live[snap.key]?.archived;
          delete state.live[snap.key];
          if (prevArch) populateVendorSelects();
          persistLocal();
          notify();
        }
      });
      fbUnsubs.push(() => {
        liveRef.off("child_added", onLiveAdd);
        liveRef.off("child_changed", onLiveChg);
        liveRef.off("child_removed", onLiveRem);
      });

      return true;
    } catch (err) {
      console.error("Firebase connect error:", err);
      setSyncPill("offline", "🔴 Sync Failed");
      toast("Firebase connection failed: " + err.message, "err");
      return false;
    }
  }

  function disconnectFirebase() {
    fbUnsubs.forEach((fn) => {
      try { fn(); } catch {}
    });
    fbUnsubs = [];
    if (fbApp) {
      try { fbApp.delete(); } catch {}
      fbApp = null;
      fbDb = null;
    }
  }

  function saveCloudConfig(fbUrl, gasUrl) {
    state.cloud.firebaseDatabaseURL = (fbUrl || "").trim().replace(/\/+$/, "");
    state.cloud.gasWebAppURL = (gasUrl || "").trim();
    localStorage.setItem(LS_CLOUD, JSON.stringify(state.cloud));
    connectFirebase();
    notify();
  }

  function updateLive(itemId, patch) {
    if (!state.live[itemId]) state.live[itemId] = {};
    Object.assign(state.live[itemId], patch);
    persistLocal();
    notify();

    if (fbDb) {
      fbDb.ref(`chinaPo/containers/${state.containerId}/live/${itemId}`).update(patch).catch((e) => {
        console.error("RTDB updateLive error:", e);
        toast("Cloud write failed. Check Firebase RTDB rules allow read/write.", "err");
      });
    }
  }

  function removeLive(itemId) {
    delete state.live[itemId];
    const isExtra = String(itemId).startsWith("EX");
    if (isExtra) delete state.items[itemId];
    persistLocal();
    notify();

    if (fbDb) {
      fbDb.ref(`chinaPo/containers/${state.containerId}/live/${itemId}`).remove().catch((e) => {
        toast("Cloud delete failed: " + e.message, "err");
      });
      if (isExtra) {
        fbDb.ref(`chinaPo/containers/${state.containerId}/items/${itemId}`).remove().catch(() => {});
      }
    }
  }

  async function clearAllLiveTestData() {
    state.live = {};
    Object.keys(state.items).forEach((k) => {
      if (k.startsWith("EX")) delete state.items[k];
    });
    state.lastBossAlloc = null;
    persistLocal();
    notify();

    if (fbDb) {
      await fbDb.ref(`chinaPo/containers/${state.containerId}/live`).remove();
      const snap = await fbDb.ref(`chinaPo/containers/${state.containerId}/items`).once("value");
      const val = snap.val() || {};
      const removals = {};
      Object.keys(val).forEach((k) => {
        if (k.startsWith("EX")) removals[k] = null;
      });
      if (Object.keys(removals).length) {
        await fbDb.ref(`chinaPo/containers/${state.containerId}/items`).update(removals);
      }
    }
    toast("Cleared all live test records (PO catalog kept intact)!", "ok");
  }

  function toggleDispatchBranch(itemId, branchName, checked) {
    if (!state.live[itemId]) state.live[itemId] = {};
    if (!state.live[itemId].dispatchDone) state.live[itemId].dispatchDone = {};
    state.live[itemId].dispatchDone[branchName] = !!checked;
    persistLocal();
    notify();

    if (fbDb) {
      fbDb
        .ref(`chinaPo/containers/${state.containerId}/live/${itemId}/dispatchDone/${encodeFbKey(branchName)}`)
        .set(!!checked)
        .catch(() => {
          fbDb.ref(`chinaPo/containers/${state.containerId}/live/${itemId}/dispatchDone`).set(state.live[itemId].dispatchDone);
        });
    }
  }

  function encodeFbKey(k) {
    return String(k).replace(/[.#$\[\]/]/g, "_");
  }

  /**
   * Append newly imported PO items WITHOUT touching any existing items or live checking data.
   * Uses incremental Firebase update() with collision-proof IMP... unique IDs.
   */
  async function importPoItems(rawItems, batchMeta = {}) {
    if (!Array.isArray(rawItems) || !rawItems.length) return [];
    const now = Date.now();
    const d = new Date(now);
    const stamp =
      String(d.getFullYear()).slice(-2) +
      String(d.getMonth() + 1).padStart(2, "0") +
      String(d.getDate()).padStart(2, "0") +
      String(d.getHours()).padStart(2, "0") +
      String(d.getMinutes()).padStart(2, "0") +
      String(d.getSeconds()).padStart(2, "0");

    const batchName = String(batchMeta.batchName || "").trim() || `IMP-${stamp.slice(0, 6)}`;
    const fbUpdates = {};
    const added = [];

    rawItems.forEach((raw, idx) => {
      const seq = String(idx + 1).padStart(3, "0");
      let id = `IMP${stamp}_${seq}`;
      while (state.items[id] || fbUpdates[id]) {
        id = `IMP${stamp}_${seq}_${Math.floor(Math.random() * 90 + 10)}`;
      }
      const qpc = Number(raw.qtyPerCtn) || 0;
      const poCtn = Number(raw.poCtn) || 0;
      const poTotalQty = Number(raw.poTotalQty) || Math.round(qpc * poCtn * 100) / 100;
      const nameEn = String(raw.nameEn || raw.nameZh || raw.modelCode || "Unnamed Item").trim();
      const nameZh = String(raw.nameZh || raw.nameEn || "").trim();
      const itemObj = {
        id,
        poNo: String(raw.poNo || batchMeta.poNo || batchName).trim(),
        vendor: String(raw.vendor || batchMeta.vendor || "New Supplier").trim(),
        modelCode: String(raw.modelCode || `ITEM-${seq}`).trim(),
        nameEn,
        nameZh,
        barcode: String(raw.barcode || "").trim(),
        costRmb: Number(raw.costRmb) || 0,
        qtyPerCtn: qpc,
        poCtn,
        poTotalQty,
        poPhoto: String(raw.poPhoto || "").trim(),
        notes: String(raw.notes || "").trim(),
        batch: batchName,
        importedAt: now,
      };
      state.items[id] = itemObj;
      fbUpdates[id] = itemObj;
      added.push(itemObj);
    });

    populateVendorSelects();
    persistLocal();
    notify();

    if (fbDb && Object.keys(fbUpdates).length) {
      await fbDb.ref(`chinaPo/containers/${state.containerId}/items`).update(fbUpdates);
    }
    return added;
  }

  /**
   * Non-destructively archive or restore one or many items.
   * Preserves ALL existing checked counts, photos, RSP, and allocations in Firebase!
   */
  async function setItemsArchived(itemIds, archived = true) {
    if (!Array.isArray(itemIds) || !itemIds.length) return 0;
    const now = Date.now();
    const fbUpdates = {};

    for (const id of itemIds) {
      if (!state.items[id]) continue;
      if (!state.live[id]) state.live[id] = {};
      if (archived) {
        state.live[id].archived = true;
        state.live[id].archivedAt = now;
        fbUpdates[`${id}/archived`] = true;
        fbUpdates[`${id}/archivedAt`] = now;
      } else {
        delete state.live[id].archived;
        delete state.live[id].archivedAt;
        fbUpdates[`${id}/archived`] = null;
        fbUpdates[`${id}/archivedAt`] = null;
      }
    }

    populateVendorSelects();
    persistLocal();
    notify();

    if (fbDb && Object.keys(fbUpdates).length) {
      await fbDb.ref(`chinaPo/containers/${state.containerId}/live`).update(fbUpdates);
    }
    return itemIds.length;
  }

  function addExtraItem(itemObj) {
    const id = itemObj.id || "EX" + String(Date.now()).slice(-5);
    const full = { ...itemObj, id };
    state.items[id] = full;
    persistLocal();
    notify();
    if (fbDb) {
      fbDb.ref(`chinaPo/containers/${state.containerId}/items/${id}`).set(full).catch((e) => {
        toast("Failed to save item to cloud: " + e.message, "err");
      });
    }
    return full;
  }

  function saveBranches(newBranches) {
    state.branches = newBranches;
    persistLocal();
    notify();
    if (fbDb) {
      fbDb.ref(`chinaPo/meta/branches`).set(newBranches);
    }
  }

  function saveTemplate(tplId, name, alloc) {
    const id = tplId || "tpl_" + Date.now();
    state.templates[id] = { name, alloc: { ...alloc } };
    persistLocal();
    notify();
    if (fbDb) {
      fbDb.ref(`chinaPo/meta/templates/${id}`).set(state.templates[id]);
    }
    return id;
  }

  function deleteTemplate(tplId) {
    delete state.templates[tplId];
    persistLocal();
    notify();
    if (fbDb) {
      fbDb.ref(`chinaPo/meta/templates/${tplId}`).remove();
    }
  }

  async function seedContainerToFirebase() {
    if (!fbDb) {
      toast("Please save and connect your Firebase RTDB URL first.", "warn");
      return;
    }
    await fbDb.ref(`chinaPo/meta`).update({
      activeContainer: state.containerId,
      branches: state.branches,
      quickChips: state.quickChips,
      templates: state.templates,
    });
    await fbDb.ref(`chinaPo/containers/${state.containerId}/items`).update(state.items);
    toast(`Synced all ${Object.keys(state.items).length} PO SKUs to Firebase!`, "ok");
  }

  // ================= PHOTO COMPRESSION + GAS DRIVE UPLOAD =================
  function compressImageFile(file, maxSide = 1024, quality = 0.72) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          let { width, height } = img;
          if (width > maxSide || height > maxSide) {
            const ratio = Math.min(maxSide / width, maxSide / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function uploadWarehousePhoto(itemId, file) {
    const item = getMergedItem(itemId);
    if (!item) return null;
    const dataUrl = await compressImageFile(file, 1024, 0.72);
    const by = ensureUserName();
    const gasUrl = state.cloud.gasWebAppURL;

    if (gasUrl) {
      toast("Uploading compressed photo to Google Drive...");
      const res = await fetch(gasUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "uploadPhoto",
          container: state.containerId,
          vendor: item.vendor,
          itemId: item.id,
          modelCode: item.modelCode,
          uploader: by,
          mimeType: "image/jpeg",
          base64: dataUrl,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || "Drive upload failed");
      const entry = {
        thumbUrl: json.thumbUrl,
        fallbackUrl: json.fallbackUrl,
        driveUrl: json.driveUrl,
        fileId: json.fileId,
        by,
        at: Date.now(),
      };
      const photos = [...item.photos, entry];
      updateLive(itemId, { photos });
      toast("Photo saved to Google Drive & synced!", "ok");
      return entry;
    } else {
      const tiny = await compressImageFile(file, 480, 0.58);
      const entry = {
        thumbUrl: tiny,
        driveUrl: "",
        by,
        at: Date.now(),
        localOnly: true,
      };
      const photos = [...item.photos, entry];
      updateLive(itemId, { photos });
      toast("Photo saved locally (set GAS URL in Settings to upload to Google Drive).", "warn");
      return entry;
    }
  }

  async function syncToGoogleSheet() {
    const gasUrl = state.cloud.gasWebAppURL;
    if (!gasUrl) {
      toast("Please enter your Google Apps Script Web App URL in Settings first.", "warn");
      return null;
    }
    const items = getAllMergedItems();
    toast(`Syncing ${items.length} items to Google Sheet...`);
    const res = await fetch(gasUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "syncSheet",
        container: state.containerId,
        branches: state.branches,
        templates: state.templates,
        items,
      }),
    });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || "Sheet sync failed");
    toast(`Synced ${json.syncedRows} rows to Google Sheet!`, "ok");
    return json;
  }

  async function pingGas() {
    const gasUrl = state.cloud.gasWebAppURL;
    if (!gasUrl) throw new Error("GAS URL is empty");
    const res = await fetch(gasUrl);
    return await res.json();
  }

  function ensureUserName() {
    return "WH";
  }

  function updateHeaderAndBadges() {
    const cEl = document.getElementById("headerContainer");
    if (cEl) cEl.textContent = state.containerId;
    const hcEl = document.getElementById("homeContainerCode");
    if (hcEl) hcEl.textContent = state.containerId;

    const all = getActiveMergedItems();
    const archivedCnt = getArchivedMergedItems().length;
    let checkedCnt = 0;
    let bossWaitingCnt = 0;
    let bossHistoryCnt = 0;
    let pendingCnt = 0;
    let inProgCnt = 0;
    let holdCnt = 0;

    for (const it of all) {
      const foundByChecker = it.checkedCtn > 0 || it.checkedPcs > 0 || (it.photos && it.photos.length > 0);
      if (foundByChecker) checkedCnt++;
      if (foundByChecker && !it.dispatchStatus) bossWaitingCnt++;
      if (it.allocBranches.length > 0 && !!it.dispatchStatus) bossHistoryCnt++;
      if (it.dispatchStatus === "pending") pendingCnt++;
      if (it.dispatchStatus === "in_progress") inProgCnt++;
      if (it.dispatchStatus === "on_hold") holdCnt++;
    }
    const activeDispatchCnt = pendingCnt + inProgCnt + holdCnt;

    // Update Home Page live pills
    const hChk = document.getElementById("homeBadgeChecker");
    if (hChk) hChk.textContent = `${checkedCnt} / ${all.length} checked`;
    const hBoss = document.getElementById("homeBadgeBoss");
    if (hBoss) hBoss.textContent = `${bossWaitingCnt} to allocate · ${bossHistoryCnt} history`;
    const hPick = document.getElementById("homeBadgePicker");
    if (hPick) hPick.textContent = `${pendingCnt} pending · ${inProgCnt + holdCnt} active${holdCnt ? " (" + holdCnt + " hold)" : ""}`;
    const hAdm = document.getElementById("homeBadgeAdmin");
    if (hAdm) hAdm.textContent = `${state.branches.length} branches · ${all.length} active${archivedCnt ? " · " + archivedCnt + " archived" : ""}`;

    // Update Bottom Nav badges
    const setBadge = (id, n) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = n > 99 ? "99+" : n;
      el.hidden = n <= 0;
    };
    setBadge("badgeChecker", checkedCnt);
    setBadge("badgeBoss", bossWaitingCnt);
    setBadge("badgePicker", activeDispatchCnt);
  }

  // ================= BARCODE SCANNER =================
  async function openBarcodeScanner(onResult) {
    const dlg = document.getElementById("dlgScanner");
    const vp = document.getElementById("scannerViewport");
    const manualIn = document.getElementById("manualBarcodeInput");
    const manualBtn = document.getElementById("btnManualBarcodeOk");
    manualIn.value = "";

    const finish = (code) => {
      stopScanner();
      if (dlg.open) dlg.close();
      if (code && typeof onResult === "function") onResult(String(code).trim());
    };

    manualBtn.onclick = () => {
      if (manualIn.value.trim()) finish(manualIn.value.trim());
    };
    manualIn.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (isImeEnter(e)) return;
        if (manualIn.value.trim()) finish(manualIn.value.trim());
      }
    };

    dlg.showModal();
    vp.innerHTML = '<div class="scanner-hint">Starting rear camera...</div>';

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        vp.innerHTML = '<div class="scanner-hint">Camera requires HTTPS (GitHub Pages). Use a Bluetooth barcode scanner or type below.</div>';
        manualIn.focus();
        return;
      }
      scannerStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      const video = document.createElement("video");
      video.setAttribute("playsinline", "true");
      video.muted = true;
      video.srcObject = scannerStream;
      await video.play();
      vp.innerHTML = "";
      vp.appendChild(video);

      if ("BarcodeDetector" in window) {
        const detector = new window.BarcodeDetector({
          formats: ["ean_13", "ean_8", "code_128", "code_39", "upc_a", "upc_e", "qr_code"],
        });
        scannerTimer = setInterval(async () => {
          if (!dlg.open) { stopScanner(); return; }
          try {
            const codes = await detector.detect(video);
            if (codes && codes.length > 0 && codes[0].rawValue) {
              toast("Scanned: " + codes[0].rawValue, "ok");
              finish(codes[0].rawValue);
            }
          } catch {}
        }, 280);
      } else {
        const note = document.createElement("div");
        note.className = "scanner-hint";
        note.style.cssText = "position:absolute;bottom:0;left:0;right:0;background:rgba(15,23,42,.75);padding:6px;font-size:11.5px;";
        note.textContent = "Note: Safari does not support built-in BarcodeDetector. Use a Bluetooth scanner or type below.";
        vp.appendChild(note);
        manualIn.focus();
      }
    } catch (err) {
      vp.innerHTML = `<div class="scanner-hint">Camera unavailable (${esc(err.message)}). Use a Bluetooth scanner or type below.</div>`;
      manualIn.focus();
    }
  }

  function stopScanner() {
    if (scannerTimer) {
      clearInterval(scannerTimer);
      scannerTimer = null;
    }
    if (scannerStream) {
      scannerStream.getTracks().forEach((t) => t.stop());
      scannerStream = null;
    }
  }

  // ================= LIGHTBOX =================
  function openLightbox(src, caption = "") {
    const dlg = document.getElementById("dlgLightbox");
    const img = document.getElementById("lightboxImg");
    const cap = document.getElementById("lightboxCaption");
    img.src = src;
    cap.textContent = caption;
    cap.hidden = !caption;
    dlg.showModal();
  }

  // ================= DIALOG LIGHT-DISMISS FALLBACK =================
  function setupDialogs() {
    document.querySelectorAll("dialog").forEach((dlg) => {
      if (!("closedBy" in HTMLDialogElement.prototype)) {
        dlg.addEventListener("click", (event) => {
          if (event.target !== dlg) return;
          const rect = dlg.getBoundingClientRect();
          const inside =
            rect.top <= event.clientY &&
            event.clientY <= rect.top + rect.height &&
            rect.left <= event.clientX &&
            event.clientX <= rect.left + rect.width;
          if (!inside) dlg.close();
        });
      }
    });

    document.getElementById("dlgScanner")?.addEventListener("close", stopScanner);

    document.addEventListener("click", (e) => {
      const closeBtn = e.target.closest("[data-close-dialog]");
      if (closeBtn) {
        const id = closeBtn.getAttribute("data-close-dialog");
        document.getElementById(id)?.close();
      }
    });
  }

  // ================= NAVIGATION & SHELL =================
  function switchTab(tab) {
    state.activeTab = tab;
    const isHome = tab === "home";

    document.body.classList.toggle("on-home", isHome);
    document.getElementById("btnBackHome").hidden = isHome;
    document.getElementById("brandLogo").hidden = !isHome;
    document.getElementById("bottomNav").hidden = isHome;
    document.getElementById("headerTitle").textContent = TAB_TITLES[tab] || "China PO Tracker";

    document.querySelectorAll(".tab-view").forEach((sec) => {
      const show = sec.id === "view-" + tab;
      sec.hidden = !show;
      sec.classList.toggle("active", show);
    });
    document.querySelectorAll(".bottom-nav .nav-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tab);
    });
    window.scrollTo({ top: 0, behavior: "instant" });
    notify();
  }

  function initShell() {
    setupDialogs();
    loadLocalConfigAndState();

    // Home Page 4 big portal buttons
    document.querySelectorAll("[data-enter-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.enterTab));
    });

    // Header Back-to-Home button
    document.getElementById("btnBackHome").addEventListener("click", () => switchTab("home"));

    // Bottom nav buttons
    document.querySelectorAll(".bottom-nav .nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    populateVendorSelects();
    connectFirebase();

    // If this device has a Focus-Locked In-Progress item saved in localStorage, reopen straight to Picker!
    const savedLocked = localStorage.getItem("chinaPo_picker_locked_item_v1");
    if (savedLocked && state.items[savedLocked]) {
      const lv = state.live[savedLocked];
      // Reopen straight to Picker if still in_progress and not archived (or waiting for cloud sync)
      if (!lv || (!lv.archived && (!lv.dispatchStatus || lv.dispatchStatus === "in_progress"))) {
        switchTab("picker");
        return;
      }
      // Already held/completed locally -> clear stale lock and open Home
      localStorage.removeItem("chinaPo_picker_locked_item_v1");
    }
    switchTab("home");
  }

  function populateVendorSelects() {
    const active = getActiveMergedItems();
    const vendors = Array.from(new Set(active.map((x) => x.vendor))).sort();
    ["checkerVendor", "bossVendor"].forEach((selId) => {
      const sel = document.getElementById(selId);
      if (!sel) return;
      const cur = sel.value;
      sel.innerHTML =
        `<option value="">All Vendors (${vendors.length})</option>` +
        vendors.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
      sel.value = vendors.includes(cur) ? cur : "";
    });
  }

  window.POApp = {
    state,
    esc,
    isImeEnter,
    toast,
    fmtTime,
    getMergedItem,
    getAllMergedItems,
    getActiveMergedItems,
    getArchivedMergedItems,
    parseAllocationSummary,
    subscribe,
    notify,
    switchTab,
    updateLive,
    removeLive,
    clearAllLiveTestData,
    importPoItems,
    setItemsArchived,
    toggleDispatchBranch,
    addExtraItem,
    saveBranches,
    saveTemplate,
    deleteTemplate,
    saveCloudConfig,
    seedContainerToFirebase,
    uploadWarehousePhoto,
    syncToGoogleSheet,
    pingGas,
    ensureUserName,
    openBarcodeScanner,
    openLightbox,
    populateVendorSelects,
    initShell,
  };

  document.addEventListener("DOMContentLoaded", () => {
    window.POApp.initShell();
    window.CheckerUI?.init();
    window.BossUI?.init();
    window.PickerUI?.init();
    window.AdminUI?.init();
    window.POApp.notify();
  });
})();
