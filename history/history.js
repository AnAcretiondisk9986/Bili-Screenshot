// Bili Screenshot — 截图历史页面
// 两级视图：集合视图（按视频分组）→ 详情视图（某视频全部截图）。
// 详情视图内可多选截图，拼接"台词长图"（第一张完整画面 + 后续每张底部台词区域向下连接）。

"use strict";

const $ = (id) => document.getElementById(id);

let allHistory = [];        // 全量历史条目
let currentGroupKey = null; // 当前集合 key（bvid，空串为未关联视频）
let selectMode = false;
let selected = new Set();   // 选中的条目 id
let pendingStitch = null;   // 拼接预览数据 { dataUrl, thumb, bvid, title, width, height }

// ---------- 工具 ----------

function formatTime(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatSize(bytes) {
  if (bytes >= 1024 * 1024) return (bytes / 1024 / 1024).toFixed(2) + " MB";
  if (bytes >= 1024) return (bytes / 1024).toFixed(1) + " KB";
  return bytes + " B";
}

function typeBadge(item) {
  if (item.type === "burst") return '<span class="badge burst">连拍</span>';
  if (item.type === "recording") return '<span class="badge recording">录制</span>';
  if (item.type === "stitch") return '<span class="badge stitch">拼接</span>';
  return "";
}

function groupKeyOf(item) {
  return item.bvid || "__none__";
}

function groupHistory(list) {
  const map = new Map();
  for (const it of list) {
    const k = groupKeyOf(it);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(it);
  }
  const groups = [];
  for (const [k, items] of map) {
    groups.push({
      key: k,
      title: items[0].title || "未命名视频",
      items,
      latest: Math.max(...items.map((i) => i.ts || 0)),
    });
  }
  groups.sort((a, b) => b.latest - a.latest);
  return groups;
}

function thumbEl(it) {
  const img = document.createElement("img");
  img.className = "thumb";
  if (it.thumb) {
    img.src = it.thumb;
  } else {
    img.src = "../icons/icon48.png";
    img.style.opacity = "0.35";
  }
  img.loading = "lazy";
  return img;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("图片解码失败"));
    img.src = url;
  });
}

// 按 id 读取历史图像（storage 中存为独立 key：img_<id>）
async function loadHistoryImages(ids) {
  if (!ids.length) return {};
  const keys = ids.map((id) => "img_" + id);
  const data = await chrome.storage.local.get(keys);
  const map = {};
  for (const [k, v] of Object.entries(data)) {
    if (v && k.startsWith("img_")) map[k.slice(4)] = v;
  }
  return map;
}

// ---------- 集合视图 ----------

function filteredHistory() {
  const words = $("search").value.trim().toLowerCase().split(/\s+/);
  const type = $("typeFilter").value;
  const items = allHistory.filter(it => {
    if (type && (it.type || "screenshot") !== type) return false;
    const text = [it.title, it.bvid, it.filename, formatTime(it.ts)].join(" ").toLowerCase();
    return words.every(word => text.includes(word));
  });
  return items;
}

function showResults(items) {
  $("filters").hidden = selectMode;
  $("results").textContent = items.length + " / " + allHistory.length + " 条记录";
}

function renderGroups() {
  $("groupsView").hidden = false;
  $("groupView").hidden = true;
  $("empty").hidden = allHistory.length > 0;
  $("backBtn").hidden = true;
  $("selectBtn").hidden = true;
  $("cancelSelBtn").hidden = true;

  const filtered = filteredHistory();
  showResults(filtered);
  const groups = groupHistory(filtered);
  const wrap = $("groups");
  wrap.innerHTML = "";

  if (!groups.length && allHistory.length) wrap.textContent = "没有匹配的截图，请尝试其他关键词或重置筛选。";
  for (const g of groups) {
    const card = document.createElement("div");
    card.className = "group-card";

    const thumbs = document.createElement("div");
    thumbs.className = "group-thumbs";
    for (const it of g.items.slice(0, 4)) thumbs.appendChild(thumbEl(it));

    const meta = document.createElement("div");
    meta.className = "group-meta";
    const title = document.createElement("div");
    title.className = "group-title";
    title.textContent = g.title || "未命名视频";
    title.title = g.title;
    const sub = document.createElement("div");
    sub.className = "group-sub";
    sub.textContent = `${g.items.length} 条记录 · ${formatTime(g.latest)}`;
    meta.appendChild(title);
    meta.appendChild(sub);

    card.appendChild(thumbs);
    card.appendChild(meta);
    card.addEventListener("click", () => openGroup(g.key));
    wrap.appendChild(card);
  }
}

function openGroup(key) {
  location.hash = "#g/" + encodeURIComponent(key);
}

// ---------- 详情视图 ----------

function currentItems() {
  return filteredHistory().filter((i) => groupKeyOf(i) === currentGroupKey);
}

function renderDetail() {
  const items = currentItems();
  // 集合已被清空 → 自动返回集合视图
  if (!items.length) {
    location.hash = "";
    return;
  }
  showResults(items);
  $("groupsView").hidden = true;
  $("groupView").hidden = false;
  $("empty").hidden = true;
  $("backBtn").hidden = false;
  $("selectBtn").hidden = selectMode;
  $("cancelSelBtn").hidden = !selectMode;
  $("selBar").hidden = !selectMode;
  $("selHint").hidden = !selectMode;

  $("detailTitle").textContent = items[0] ? items[0].title || "未命名视频" : "未知视频";
  $("detailTitle").title = $("detailTitle").textContent;
  $("detailMeta").textContent = `${items.length} 条记录`;
  $("detailEmpty").hidden = items.length > 0;

  const list = $("shots");
  list.innerHTML = "";
  for (const it of items) {
    const li = document.createElement("li");
    const img = thumbEl(it);
    const meta = document.createElement("div");
    meta.className = "meta";

    const name = document.createElement("div");
    name.className = "name";
    name.textContent = it.filename;
    name.title = it.filename;
    name.insertAdjacentHTML("beforeend", typeBadge(it));

    const sub = document.createElement("div");
    sub.className = "sub";
    sub.textContent =
      `${formatTime(it.ts)} · ${it.width || "?"}×${it.height || "?"} · ` +
      `${formatSize(it.size || 0)}` +
      (it.bvid ? ` · ${it.bvid}` : "");

    meta.appendChild(name);
    meta.appendChild(sub);
    li.appendChild(img);
    li.appendChild(meta);

    if (selectMode) {
      li.dataset.id = it.id;
      li.classList.add("selectable");
      if (selected.has(it.id)) li.classList.add("selected");
      li.addEventListener("click", () => {
        if (selected.has(it.id)) selected.delete(it.id);
        else selected.add(it.id);
        li.classList.toggle("selected", selected.has(it.id));
        updateSelBar();
      });
    } else {
      const actions = document.createElement("div");
      actions.className = "shot-actions";
      if (/^BV[a-z0-9]+$/i.test(it.bvid)) {
        const url = new URL("https://www.bilibili.com/video/" + it.bvid + "/");
        const link = document.createElement("a");
        link.textContent = "打开视频";
        if (Number.isSafeInteger(it.part) && it.part > 1) url.searchParams.set("p", it.part);
        if (Number.isSafeInteger(it.seconds) && it.seconds >= 0) {
          url.searchParams.set("t", it.seconds);
          const time = [Math.floor(it.seconds / 3600), Math.floor(it.seconds / 60) % 60, it.seconds % 60];
          link.textContent = "回到 " + time.map(n => String(n).padStart(2, "0")).join(":");
        }
        link.href = url.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        actions.append(link);
      }
      if (Number.isInteger(it.downloadId)) {
        const locate = document.createElement("button");
        locate.textContent = "在文件夹中显示";
        locate.onclick = async () => {
          try {
            const [entry] = await chrome.downloads.search({ id: it.downloadId });
            if (!entry?.exists) throw new Error();
            await chrome.downloads.show(it.downloadId);
          } catch {
            alert("找不到下载记录或文件已移动，请按文件名查找。");
          }
        };
        actions.append(locate);
      }
      actions.onclick = e => e.stopPropagation();
      if (actions.childElementCount) meta.append(actions);
      li.addEventListener("click", () => viewFull(it));
    }
    list.appendChild(li);
  }
  updateSelBar();
}

function updateSelBar() {
  const count = selected.size;
  $("selCount").textContent = `已选 ${count} 张`;
  const items = currentItems();
  const order = orderedImages(items);
  const usable = order.length;
  const numbers = new Map(order.map((it, i) => [it.id, i + 1]));
  for (const row of $("shots").querySelectorAll(".selected")) {
    row.dataset.order = numbers.get(row.dataset.id) || "–";
  }
  $("stitchBtn").disabled = usable < 2;
  if (count !== usable) $("selCount").textContent += " · 可拼接 " + usable + " 张";
  $("delSelBtn").disabled = count === 0;
  $("selAllBtn").textContent = items.length && selected.size === items.length ? "取消全选" : "全选";
}

// ---------- 大图预览 ----------

let previewId = null;
function stepPreview(delta) {
  const items = currentItems();
  const index = items.findIndex(it => it.id === previewId);
  if (index >= 0 && items[index + delta]) viewFull(items[index + delta]);
}

async function viewFull(item) {
  previewId = item.id;
  let url = null;
  if (item.hasImage) {
    try {
      const data = await chrome.storage.local.get("img_" + item.id);
      url = data["img_" + item.id] || null;
    } catch (e) {
      url = null;
    }
  }
  if (previewId !== item.id) return;
  const items = currentItems();
  const index = items.indexOf(item);
  $("previous").hidden = $("next").hidden = items.length < 2;
  $("previous").disabled = index <= 0;
  $("next").disabled = index >= items.length - 1;
  url = url || item.thumb || null;
  $("modalTitle").textContent = item.filename;
  $("modalMsg").textContent = `${item.width || "?"}×${item.height || "?"} · ${formatSize(item.size || 0)} · ${formatTime(item.ts)}`;
  $("modalImg").src = url || "../icons/icon48.png";
  $("saveStitchBtn").hidden = true;
  openModal();
}

// ---------- 拼接台词长图 ----------

function orderedImages(items) {
  const usable = items.filter(it => selected.has(it.id) && it.hasImage);
  const order = $("order").value;
  if (order === "manual") {
    const ranks = new Map([...selected].map((id, i) => [id, i]));
    return usable.sort((a, b) => ranks.get(a.id) - ranks.get(b.id));
  }
  return usable.sort((a, b) => order === "time" ? a.ts - b.ts : b.ts - a.ts);
}

async function doStitch() {
  const usable = orderedImages(currentItems());
  if (usable.length < 2) return;
  const ratio = Number($("ratioRange").value) / 100;

  $("stitchBtn").disabled = true;
  const orig = $("stitchBtn").textContent;
  $("stitchBtn").textContent = "拼接中…";
  try {
    const images = await loadHistoryImages(usable.map(it => it.id));
    const loaded = await Promise.all(
      usable.map(async (it) => ({ it, img: await loadImage(images[it.id]) }))
    );

    const W = loaded[0].img.width;
    const H0 = loaded[0].img.height;
    const tails = loaded.slice(1).map(({ img }) => Math.round(img.height * ratio));
    const totalH = H0 + tails.reduce((a, b) => a + b, 0);
    // Chrome canvas 高度上限约 32767px，超出时提前提示而不是拼接中途报错
    if (totalH > 30000) {
      alert(
        `拼接后高度 ${totalH}px 超过浏览器画布上限（约 30000px）。\n` +
          `建议减少勾选的张数，或调低「台词区比例」。`
      );
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = totalH;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, totalH);
    ctx.drawImage(loaded[0].img, 0, 0);
    let y = H0;
    for (let i = 1; i < loaded.length; i++) {
      const { img } = loaded[i];
      const h = tails[i - 1];
      ctx.drawImage(img, 0, img.height - h, img.width, h, 0, y, W, h);
      y += h;
    }

    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    const thumb = makeThumb(canvas);
    pendingStitch = {
      dataUrl,
      thumb,
      bvid: usable[0].bvid || "",
      title: usable[0].title || "",
      width: W,
      height: totalH,
    };
    $("previous").hidden = $("next").hidden = true;
    $("modalTitle").textContent = "拼接预览";
    $("modalMsg").textContent =
      `第一张完整画面 + 后续 ${usable.length - 1} 张底部 ${Math.round(ratio * 100)}% 台词区域，共 ${usable.length} 张 → ${W}×${totalH}`;
    $("modalImg").src = dataUrl;
    $("saveStitchBtn").hidden = false;
    openModal();
  } catch (e) {
    alert("拼接失败：" + (e && e.message ? e.message : e));
  } finally {
    updateSelBar();
    $("stitchBtn").textContent = orig;
  }
}

function makeThumb(canvas) {
  try {
    const scale = Math.min(1, 256 / canvas.width);
    const tw = Math.max(1, Math.round(canvas.width * scale));
    const th = Math.max(1, Math.round(canvas.height * scale));
    const c = document.createElement("canvas");
    c.width = tw;
    c.height = th;
    c.getContext("2d").drawImage(canvas, 0, 0, tw, th);
    return c.toDataURL("image/jpeg", 0.55);
  } catch (e) {
    return null;
  }
}

async function saveStitch() {
  if (!pendingStitch) return;
  $("saveStitchBtn").disabled = true;
  const orig = $("saveStitchBtn").textContent;
  $("saveStitchBtn").textContent = "保存中…";
  try {
    const resp = await chrome.runtime.sendMessage({
      type: "save-stitch",
      dataUrl: pendingStitch.dataUrl,
      thumb: pendingStitch.thumb,
      bvid: pendingStitch.bvid,
      title: pendingStitch.title,
      width: pendingStitch.width,
      height: pendingStitch.height,
    });
    if (resp && resp.ok) {
      alert(`长图已保存：${resp.path}`);
      closeModal();
      await load();
    } else {
      alert("保存失败：" + ((resp && resp.error) || "未知错误"));
    }
  } catch (e) {
    alert("保存失败：" + (e && e.message ? e.message : e));
  } finally {
    $("saveStitchBtn").disabled = false;
    $("saveStitchBtn").textContent = orig;
  }
}

// ---------- 删除 ----------

async function deleteSelected() {
  const ids = [...selected];
  if (!ids.length) return;
  if (!confirm(`确定删除选中的 ${ids.length} 条记录？（仅删除历史记录，不影响已下载的文件）`)) return;
  const resp = await chrome.runtime.sendMessage({ type: "history-delete", ids });
  if (!resp || !resp.ok) {
    alert("删除失败：" + ((resp && resp.error) || "未知错误"));
    return;
  }
  selected.clear();
  await load();
}

// ---------- 弹窗 ----------

function openModal() {
  $("modal").hidden = false;
  $("modal").style.display = "flex";
}

function closeModal() {
  previewId = null;
  pendingStitch = null;
  $("modalImg").removeAttribute("src");
  $("modal").hidden = true;
  $("modal").style.display = "none";
}

// ---------- 路由 ----------

function onHash() {
  closeModal();
  const m = /^#g\/(.+)$/.exec(location.hash);
  if (m) {
    const key = decodeURIComponent(m[1]);
    if (key !== currentGroupKey) {
      selectMode = false;
      selected.clear();
    }
    currentGroupKey = key;
    renderDetail();
  } else {
    currentGroupKey = null;
    selectMode = false;
    selected.clear();
    renderGroups();
  }
}

async function load() {
  const { history = [] } = await chrome.storage.local.get("history");
  allHistory = history;
  const valid = new Set(allHistory.map((i) => i.id));
  selected = new Set([...selected].filter((id) => valid.has(id)));
  onHash();
}

// ---------- 初始化 ----------

function initEvents() {
  $("order").onchange = updateSelBar;
  $("search").oninput = $("typeFilter").onchange = onHash;
  $("resetFilters").onclick = () => {
    $("search").value = $("typeFilter").value = "";
    onHash();
  };
  $("previous").onclick = () => stepPreview(-1);
  $("next").onclick = () => stepPreview(1);
  document.addEventListener("keydown", e => {
    if ($("modal").hidden) return;
    if (e.key === "Escape") closeModal();
    if (previewId && e.key === "ArrowLeft") stepPreview(-1);
    if (previewId && e.key === "ArrowRight") stepPreview(1);
  });
  chrome.storage.sync.get({ stitchRatio: 20 }).then(({ stitchRatio }) => {
    $("ratioRange").value = stitchRatio;
    $("ratioVal").textContent = $("ratioRange").value;
  });
  $("backBtn").addEventListener("click", () => {
    location.hash = "";
  });
  $("selectBtn").addEventListener("click", () => {
    selectMode = true;
    selected.clear();
    renderDetail();
  });
  $("cancelSelBtn").addEventListener("click", () => {
    selectMode = false;
    selected.clear();
    renderDetail();
  });
  $("clearBtn").addEventListener("click", async () => {
    if (!allHistory.length) return;
    if (!confirm("确定清空全部截图记录？（仅删除历史记录，不影响已下载的文件）")) return;
    const resp = await chrome.runtime.sendMessage({ type: "history-clear" });
    if (!resp || !resp.ok) {
      alert("清空失败：" + ((resp && resp.error) || "未知错误"));
      return;
    }
    await load();
  });
  $("selAllBtn").addEventListener("click", () => {
    const items = currentItems();
    if (selected.size === items.length) selected.clear();
    else items.forEach((i) => selected.add(i.id));
    renderDetail();
  });
  $("stitchBtn").addEventListener("click", () => doStitch().catch((e) => console.error(e)));
  $("delSelBtn").addEventListener("click", () => deleteSelected().catch((e) => console.error(e)));
  $("ratioRange").addEventListener("input", () => {
    $("ratioVal").textContent = $("ratioRange").value;
  });
  $("saveStitchBtn").addEventListener("click", () => saveStitch().catch((e) => console.error(e)));
  $("closeModalBtn").addEventListener("click", closeModal);
  $("modal").addEventListener("click", (e) => {
    if (e.target === $("modal")) closeModal();
  });
  window.addEventListener("hashchange", onHash);
}

initEvents();
load();
