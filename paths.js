"use strict";

function pad2(n) {
  return String(n).padStart(2, "0");
}

function sanitize(str) {
  return String(str)
    .replace(/[\\/:*?"<>|\r\n]+/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

function buildPath(template, filename, now = new Date(), info = {}) {
  const vars = {
    title: sanitize(info.title || "bilibili"),
    bvid: sanitize(info.bvid || "未知视频"),
    type: info.kind || "单张",
    year: String(now.getFullYear()),
    month: pad2(now.getMonth() + 1),
    day: pad2(now.getDate()),
    date: `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`,
    time: `${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`,
  };
  const rendered = template.replace(/\{(\w+)\}/g, (m, k) =>
    Object.hasOwn(vars, k) ? String(vars[k]) : ""
  );
  const segs = rendered
    .split(/[\\/]+/)
    .map((s) => sanitize(s).replace(/[. ]+$/, ""))
    .map((s) => /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s) ? "_" + s : s)
    .filter(Boolean);
  return [...segs, filename].join("/");
}

function buildFilename(settings, info, width, height, now = new Date()) {
  const vars = {
    date: `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`,
    time: `${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`,
    bvid: info.bvid || "BV",
    title: sanitize(info.title || "bilibili"),
    progress: info.progress || "00_00_00",
    duration: info.duration || "00_00_00",
    width: width || 0,
    height: height || 0,
  };
  const ext = settings.format === "png" ? "png" : "jpg";
  let name = settings.filenameTemplate.replace(/\{(\w+)\}/g, (m, k) =>
    Object.hasOwn(vars, k) ? String(vars[k]) : ""
  );
  name = sanitize(name) || `screenshot_${vars.time}`;
  return name + (info.kind === "拼接" ? "_长图.jpg" : "." + ext);
}

// 预览、测试保存和实际下载共用同一次时间取值和渲染逻辑。
function outputPath(settings, key, info, width, height, now = new Date()) {
  const kind = { savePath: "单张", burstPath: "连拍", stitchPath: "拼接" }[key];
  const data = { ...info, kind };
  const template = settings[key + "Linked"] ? settings.savePath : settings[key];
  return buildPath(template, buildFilename(settings, data, width, height, now), now, data);
}
