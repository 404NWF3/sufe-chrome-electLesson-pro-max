const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

const full = { 410001: { sc: 40, lc: 40 } };
const open = { 410001: { sc: 39, lc: 40 } };
const settle = () => new Promise(resolve => setImmediate(resolve));

// Drive the real queue and runner with a local clock and no network.
function fixture() {
  let now = 0;
  const timers = new Set();
  const queries = [], submissions = [];
  const api = {
    queryStdCount: async () => { queries.push(now); return full; },
    batchOperator: async () => { submissions.push(now); return "未成功"; }
  };
  const window = { MYRatingEamsApi: api };
  const env = vm.createContext({
    window, performance: { now: () => now }, Date: { now: () => 10000 + now },
    setTimeout(fn, delay) {
      const timer = {fn, delay};
      timers.add(timer);
      return timer;
    },
    clearTimeout: timer => timers.delete(timer)
  });
  for (const file of ["queue.js", "runner.js"]) {
    vm.runInContext(readFileSync(join(__dirname, "../src/core", file), "utf8"), env);
  }
  window.MYRatingQueue.add({electId: "410001"});
  async function next() {
    await settle();
    assert.equal(timers.size, 1);
    const [timer] = timers;
    timers.delete(timer);
    now += timer.delay;
    timer.fn();
  }
  return { api, runner: window.MYRatingRunner, queries, submissions, timers, next,
    advance(ms) { now += ms; } };
}

test("首次立即查，扣除响应耗时，慢查询不重叠也不补发", async () => {
  const f = fixture();
  const query = f.api.queryStdCount;
  f.api.queryStdCount = () => {
    const result = query();
    assert.equal(f.timers.size, 0);
    f.advance(f.queries.length === 2 ? 2400 : 180);
    return result;
  };
  f.runner.start();
  for (let i = 0; i < 3; i++) await f.next();
  assert.deepEqual(f.queries, [0, 1000, 3400, 4400]);
  assert.deepEqual(f.submissions, []);
  await settle();
  f.runner.stop();
  assert.equal(f.timers.size, 0);
});

test("查询每秒一次，同一门课的提交仍间隔至少三秒", async () => {
  const f = fixture();
  f.api.queryStdCount = async () => open;
  f.runner.start();
  for (let i = 0; i < 6; i++) await f.next();
  assert.deepEqual(f.submissions, [0, 3000, 6000]);
});

test("上次提交还没返回时不重复提交", async () => {
  const f = fixture();
  let calls = 0;
  f.api.queryStdCount = async () => open;
  f.api.batchOperator = () => { calls++; return new Promise(() => {}); };
  f.runner.start();
  for (let i = 0; i < 5; i++) await f.next();
  assert.equal(calls, 1);
});

test("停止并重启后忽略上一轮迟到的查询结果", async () => {
  const f = fixture();
  let resolve;
  const query = f.api.queryStdCount;
  f.api.queryStdCount = () => new Promise(r => { resolve = r; });
  f.runner.start();
  f.runner.stop();
  f.api.queryStdCount = query;
  f.runner.start();
  resolve(open);
  await settle();
  assert.equal(f.timers.size, 1);
  assert.deepEqual(f.submissions, []);
});

test("连续五次查询失败后停止", async () => {
  const f = fixture();
  f.api.queryStdCount = async () => { throw Error("模拟失败"); };
  f.runner.start();
  for (let i = 0; i < 4; i++) await f.next();
  await settle();
  assert.equal(f.timers.size, 0);
  assert.equal(f.runner.isRunning(), false);
});
