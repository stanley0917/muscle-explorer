const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");
const { crc32 } = require("../js/download.js");
const root = path.resolve(__dirname, "..");

test("Portable build contains complete, CRC-valid UTF-8 archive entries", () => {
  execFileSync(process.execPath, [path.join(root, "scripts/build-share.cjs")]);
  const bytes = fs.readFileSync(path.join(root, "dist/训练肌肉图谱.zip"));
  const files = new Map();
  let offset = 0;
  while (bytes.readUInt32LE(offset) === 0x04034b50) {
    assert.equal(bytes.readUInt16LE(offset + 6), 0x0800);
    assert.equal(bytes.readUInt16LE(offset + 8), 0);
    const size = bytes.readUInt32LE(offset + 18);
    const length = bytes.readUInt16LE(offset + 26);
    const extra = bytes.readUInt16LE(offset + 28);
    const name = bytes
      .subarray(offset + 30, offset + 30 + length)
      .toString("utf8");
    const start = offset + 30 + length + extra;
    const data = bytes.subarray(start, start + size);
    assert.equal(crc32(data), bytes.readUInt32LE(offset + 14));
    files.set(name, data);
    offset = start + size;
  }
  assert.deepEqual(
    [...files.keys()],
    ["训练肌肉图谱.html", "办公室碎片化运动方案.png"],
  );
  assert.deepEqual(
    files.get("训练肌肉图谱.html"),
    fs.readFileSync(path.join(root, "dist/训练肌肉图谱.html")),
  );
  assert.deepEqual(
    files.get("办公室碎片化运动方案.png"),
    fs.readFileSync(path.join(root, "assets/images/办公室碎片化运动方案.png")),
  );
  const html = files.get("训练肌肉图谱.html").toString("utf8");
  assert.equal(
    /<script[^>]+src=|<link[^>]+rel="stylesheet"|fetch\(|XMLHttpRequest/.test(
      html,
    ),
    false,
  );
  const embeddedImages = [
    ...html.match(/Object\.assign\(ASSETS, (\{[^\n]+\})\);/)[1]
      .matchAll(/data:(image\/(?:png|webp));base64,([A-Za-z0-9+/=]+)/g),
  ];
  const assets = vm.runInNewContext(
    fs.readFileSync(path.join(root, "js/data.js"), "utf8") + "\nASSETS;",
  );
  const assetPaths = Object.values(assets);
  assert.equal(embeddedImages.length, assetPaths.length);
  for (const [index, filename] of assetPaths.entries()) {
    const mime = path.extname(filename) === ".png" ? "image/png" : "image/webp";
    assert.equal(embeddedImages[index][1], mime);
    assert.deepEqual(
      Buffer.from(embeddedImages[index][2], "base64"),
      fs.readFileSync(path.join(root, filename)),
    );
  }
  const practice = JSON.parse(html.match(/const CALF_PRACTICE_HTML = (.+);/)[1]);
  const practiceImage = fs.readFileSync(path.join(root, assets.singleLegCalfRaise));
  assert.ok(practice.includes('src="data:image/webp;base64,' + practiceImage.toString("base64") + '"'));
  assert.ok(practice.includes("<title>单腿提踵跟练</title>"));
  assert.ok(!/<script[^>]+src=|<img[^>]+src="(?!data:)/.test(practice));
  assert.ok(html.includes("设计人：Stanley"));
  assert.ok(html.includes("shareableSource"));
  assert.equal(bytes.readUInt32LE(offset), 0x02014b50);
  assert.equal(bytes.readUInt32LE(bytes.length - 22), 0x06054b50);
  assert.equal(bytes.readUInt16LE(bytes.length - 12), 2);
});
