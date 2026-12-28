"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const outputPath = vm.runInNewContext(fs.readFileSync(require.resolve("../paths.js"), "utf8") + "\noutputPath");
const now = new Date(2026, 0, 9, 8, 7, 6);
const settings = {
  savePath: "BiliScreenshots/{date}/",
  burstPath: "",
  stitchPath: "长图/",
  format: "png",
  filenameTemplate: "{bvid}_{time}",
};
function render(key, changes = {}) {
  return outputPath({ ...settings, ...changes }, key, { bvid: "BV1", title: "旅行/夜:景" }, 1920, 1080, now);
}

test("原有日期模板和无子目录连拍", () => {
  assert.equal(render("savePath"), "BiliScreenshots/20260109/BV1_080706.png");
  assert.equal(render("burstPath"), "BV1_080706.png");
  assert.equal(render("stitchPath"), "长图/BV1_080706_长图.jpg");
});
test("跟随目录按类型分别渲染，标题中的斜线不能创建子目录", () => {
  const shared = { savePath: "{year}/{month}/{title}/{type}", burstPathLinked: true, stitchPathLinked: true };
  assert.equal(render("burstPath", shared), "2026/01/旅行_夜_景/连拍/BV1_080706.png");
  assert.equal(render("stitchPath", shared), "2026/01/旅行_夜_景/拼接/BV1_080706_长图.jpg");
  assert.equal(render("stitchPath", { ...shared, savePath: "" }), "BV1_080706_长图.jpg");
});
test("混合分隔符、保留目录名和空文件名", () => {
  const input = { savePath: "../CON\\{bvid}//./", filenameTemplate: "", format: "jpeg" };
  assert.equal(render("savePath", input), "_CON/BV1/screenshot_080706.jpg");
});
