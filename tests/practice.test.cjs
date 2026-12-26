const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "../single-leg-calf-raise-practice.html"), "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

function openPractice() {
  let now = 0;
  let frame;
  const elements = new Map();
  const documentEvents = {};
  for (const [, id, attributes] of html.matchAll(/<\w+[^>]* id="([^"]+)"([^>]*)>/g)) {
    elements.set(id, {
      value: attributes.match(/value="([^"]+)"/)?.[1] ?? "",
      setAttribute(name, value) { this[name] = value; },
      get valueAsNumber() { return Number(this.value); },
      events: {},
      addEventListener(name, fn) { this.events[name] = fn; },
      focus() {},
    });
  }
  const element = (id) => elements.get(id);
  element("tempo").value = html.match(/<option value="([^"]+)"/)[1];
  const document = {
    getElementById: element,
    addEventListener(name, fn) { documentEvents[name] = fn; },
  };
  const context = vm.createContext({
    document,
    window: {},
    performance: { now: () => now },
    requestAnimationFrame(fn) { assert.equal(frame, undefined); frame = fn; },
    cancelAnimationFrame() { frame = undefined; },
  });
  vm.runInContext(script, context);
  return {
    element,
    read: (id) => element(id).textContent,
    startPause: () => element("settings").events.submit({ preventDefault() {} }),
    reset: () => element("reset").events.click(),
    hide: () => { document.hidden = true; documentEvents.visibilitychange(); },
    advance(ms) {
      now += ms;
      const callback = frame;
      frame = undefined;
      callback?.(now);
    },
    timeline: () => JSON.parse(vm.runInContext("JSON.stringify(makeTimeline())", context)),
  };
}

test("Default practice completes both legs per set and rests only between sets", () => {
  const practice = openPractice();
  const timeline = practice.timeline();
  const duration = (segment) => (segment.end - segment.start) / 1000;
  assert.equal(timeline.filter((segment) => segment.title === "慢慢下放").length, 4 * 2 * 12);
  assert.deepEqual(timeline.slice(1, 5).map(duration), [2, 1, 2, 1]);
  assert.deepEqual(timeline.filter((segment) => segment.title === "组间休息").map(duration), [60, 60, 60]);
  assert.equal(timeline.at(-1).side, "右腿");
  assert.equal(timeline.at(-1).position, "4/4 组 · 12/12 次");

  practice.startPause();
  assert.equal(practice.read("phase"), "准备开始");
  assert.equal(practice.read("side"), "左腿");
  assert.equal(practice.element("volume").disabled, true);
  for (const seconds of ["3", "2", "1"]) {
    assert.equal(practice.read("seconds"), seconds);
    practice.advance(1000);
  }
  assert.equal(practice.read("phase"), "慢慢下放");
  practice.advance(72000);
  assert.equal(practice.read("phase"), "换腿准备");
  assert.equal(practice.read("side"), "右腿");
  for (const seconds of ["3", "2", "1"]) {
    assert.equal(practice.read("seconds"), seconds);
    practice.advance(1000);
  }
  assert.equal(practice.read("position"), "1/4 组 · 1/12 次");
  assert.equal(practice.read("side"), "右腿");
  practice.advance(72000);
  assert.equal(practice.read("phase"), "组间休息");
  assert.equal(practice.read("side"), "");
  assert.equal(practice.read("seconds"), "60");
  practice.advance(59000);
  assert.equal(practice.read("seconds"), "1");
  practice.advance(1000);
  assert.equal(practice.read("position"), "2/4 组 · 1/12 次");
  assert.equal(practice.read("side"), "左腿");
  practice.advance(timeline.at(-1).end);
  assert.equal(practice.read("phase"), "训练完成");
  assert.equal(practice.element("volume").disabled, false);
});

test("Strength tempo skips the bottom hold, pause preserves time, and reset keeps settings", () => {
  const practice = openPractice();
  for (const [key, value] of Object.entries({ sets: 2, reps: 1, rest: 0, tempo: "2-0-1-1" })) {
    practice.element(key).value = String(value);
  }
  const timeline = practice.timeline();
  assert.ok(timeline.every((segment) => segment.end > segment.start));
  assert.deepEqual(timeline.map((segment) => segment.title), [
    "准备开始", "慢慢下放", "抬起脚跟", "顶端停住", "换腿准备", "慢慢下放", "抬起脚跟", "顶端停住",
    "换腿准备", "慢慢下放", "抬起脚跟", "顶端停住", "换腿准备", "慢慢下放", "抬起脚跟", "顶端停住",
  ]);
  practice.startPause();
  practice.advance(3250);
  practice.hide();
  assert.equal(practice.read("toggle"), "继续");
  assert.equal(practice.read("seconds"), "2");
  practice.advance(30000);
  assert.equal(practice.read("seconds"), "2");
  practice.startPause();
  practice.advance(1750);
  assert.equal(practice.read("phase"), "抬起脚跟");
  practice.startPause();
  assert.equal(practice.read("toggle"), "继续");
  practice.reset();
  assert.equal(practice.read("position"), "动作演示");
  assert.equal(practice.element("sets").value, "2");
  assert.equal(practice.element("volume").disabled, false);
});

test("Movement durations stay fixed while the heel and progress bar advance", () => {
  const practice = openPractice();
  const angle = () => Number(practice.element("heel").transform.match(/rotate\(([-.\d]+)/)[1]);
  assert.equal(angle(), -34);
  practice.advance(1000);
  assert.equal(angle(), -9.5);
  assert.equal(practice.read("seconds"), "2");
  assert.equal(practice.element("progress").value, 0.5);
  const middle = practice.element("athlete").transform;
  practice.element("demo-toggle").events.click();
  practice.advance(2000);
  assert.equal(angle(), -9.5);
  practice.element("demo-toggle").events.click();
  practice.advance(1500);
  assert.equal(angle(), 15);
  assert.equal(practice.read("phase"), "底部停住");
  practice.advance(1500);
  assert.equal(practice.element("athlete").transform, middle);
  practice.advance(1500);
  assert.equal(angle(), -34);
  practice.advance(500);
  assert.equal(practice.read("phase"), "慢慢下放");
  practice.element("tempo").value = "3-2-3-1";
  practice.element("tempo").events.input();
  practice.advance(1500);
  assert.equal(angle(), -9.5);
  assert.equal(practice.read("seconds"), "3");
  practice.startPause();
  practice.advance(4500);
  assert.equal(angle(), 7.5);
  assert.equal(practice.read("seconds"), "3");
  practice.startPause();
  practice.advance(5000);
  assert.equal(angle(), 7.5);
  assert.equal(practice.element("direction").d, "");
  practice.startPause();
  practice.advance(1500);
  assert.equal(angle(), 15);
  assert.equal(practice.read("phase"), "底部停住");
  practice.advance(1999);
  assert.equal(practice.read("seconds"), "2");
  practice.advance(1);
  assert.equal(practice.read("phase"), "抬起脚跟");
  practice.advance(2999);
  assert.equal(practice.read("seconds"), "3");
});

test("Each tempo holds the correct pose during countdowns, rests and holds on both legs", () => {
  for (const tempo of ["2-1-2-1", "2-0-1-1", "3-2-3-1"]) {
    const practice = openPractice();
    practice.element("sets").value = "2";
    practice.element("reps").value = "2";
    practice.element("rest").value = "3";
    practice.element("tempo").value = tempo;
    const angle = () => Number(practice.element("heel").transform.match(/rotate\(([-.\d]+)/)[1]);
    const timeline = practice.timeline();
    practice.startPause();
    for (const segment of timeline) {
      const duration = segment.end - segment.start;
      const firstRep = segment.position.endsWith("1/2 次");
      const start = firstRep ? 0 : -34;
      const poses = {
        prepare: [0, 0],
        rest: [0, 0],
        lower: [start, (start + 15) / 2],
        bottom: [15, 15],
        raise: [15, -9.5],
        top: [-34, -34],
      };
      const [initial, middle] = poses[segment.phase];
      assert.equal(practice.read("phase"), segment.title);
      assert.equal(angle(), initial, segment.title);
      const body = practice.element("athlete").transform;
      practice.advance(duration / 2);
      assert.equal(angle(), middle, segment.title);
      practice.advance(duration / 2 - 1);
      if (initial === middle) {
        assert.equal(angle(), initial);
        assert.equal(practice.element("athlete").transform, body);
        assert.equal(practice.element("direction").d, "");
      } else {
        assert.ok(segment.phase === "lower" ? angle() > middle : angle() < middle);
        assert.notEqual(practice.element("direction").d, "");
      }
      practice.advance(1);
    }
    assert.equal(practice.read("phase"), "训练完成");
    assert.equal(angle(), 0);
    assert.equal(practice.element("direction").d, "");
  }
});

test("Skipping rest counts down three seconds and preserves pause and future rests", () => {
  const practice = openPractice();
  practice.element("reps").value = "1";
  practice.element("rest").value = "17";
  const skip = practice.element("skip-rest");
  assert.equal(skip.hidden, true);
  practice.startPause();
  practice.advance(18000);
  assert.equal(skip.hidden, false);
  assert.equal(practice.read("seconds"), "17");
  practice.advance(2000);
  assert.equal(practice.read("seconds"), "15");
  skip.events.click();
  skip.events.click();
  assert.equal(skip.hidden, true);
  assert.equal(practice.read("side"), "左腿");
  for (const seconds of ["3", "2", "1"]) {
    assert.equal(practice.read("phase"), "换腿准备");
    assert.equal(practice.read("seconds"), seconds);
    assert.equal(practice.element("heel").transform, "rotate(0 180 440)");
    practice.advance(1000);
  }
  assert.equal(practice.read("phase"), "慢慢下放");
  assert.equal(practice.read("position"), "2/4 组 · 1/1 次");
  assert.equal(practice.element("progress").value, 0);
  practice.advance(15000);
  assert.equal(practice.read("seconds"), "17");
  practice.startPause();
  skip.events.click();
  practice.advance(30000);
  assert.equal(practice.read("toggle"), "继续");
  assert.equal(practice.read("phase"), "换腿准备");
  assert.equal(practice.read("seconds"), "3");
  assert.equal(practice.element("progress").value, 0);
  practice.startPause();
  practice.advance(3000);
  assert.equal(practice.read("position"), "3/4 组 · 1/1 次");
  practice.advance(15000);
  assert.equal(practice.read("seconds"), "17");
  practice.advance(17000);
  assert.equal(practice.read("position"), "4/4 组 · 1/1 次");
  assert.equal(skip.hidden, true);
});

test("Skipping with less than three seconds left still gives the full preparation time", () => {
  const practice = openPractice();
  practice.element("reps").value = "1";
  practice.element("rest").value = "1";
  practice.startPause();
  practice.advance(18900);
  practice.element("skip-rest").events.click();
  assert.equal(practice.read("seconds"), "3");
  practice.advance(2999);
  assert.equal(practice.read("seconds"), "1");
  practice.advance(1);
  assert.equal(practice.read("position"), "2/4 组 · 1/1 次");
});
