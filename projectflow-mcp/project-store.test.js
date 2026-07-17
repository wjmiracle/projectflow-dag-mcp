const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ProjectStore, validateProject, getReadyNodes, getStats } = require('./project-store.js');

function project(nodes) {
  return { name: '测试项目', nodes };
}

function node(id, dependencies = [], status = 'pending') {
  return { id, title: `任务${id}`, description: '', icon: '📌', status, dependencies };
}

function fixture(nodes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'projectflow-'));
  const file = path.join(dir, 'project.json');
  fs.writeFileSync(file, JSON.stringify(project(nodes)), 'utf8');
  const store = new ProjectStore();
  store.loadFile(file);
  return { store, file, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('rejects duplicate, missing, self and cyclic dependencies', () => {
  assert.throws(() => validateProject(project([node('1'), node('1')])), /重复/);
  assert.throws(() => validateProject(project([node('1', ['2'])])), /不存在/);
  assert.throws(() => validateProject(project([node('1', ['1'])])), /依赖自身/);
  assert.throws(() => validateProject(project([node('1', ['2']), node('2', ['1'])])), /循环依赖/);
});

test('enforces dependencies and legal completion transitions', (t) => {
  const { store, cleanup } = fixture([node('1'), node('2', ['1'])]);
  t.after(cleanup);
  assert.throws(() => store.start('2'), /依赖尚未全部完成/);
  assert.throws(() => store.done('1'), /只有 progress/);
  store.start('1');
  store.done('1', { summary: '完成', outputs: ['a.js'], verification: 'node a.js: exit 0' });
  store.start('2');
  const saved = store.read();
  assert.equal(saved.nodes[0].status, 'done');
  assert.equal(saved.nodes[0].resultSummary, '完成');
  assert.equal(saved.nodes[1].status, 'progress');
});

test('failed and blocked are first-class states', (t) => {
  const { store, cleanup } = fixture([node('1'), node('2')]);
  t.after(cleanup);
  store.start('1');
  store.fail('1', '测试失败');
  store.block('2', '等待人工输入');
  const stats = getStats(store.read());
  assert.equal(stats.failed, 1);
  assert.equal(stats.blocked, 1);
  assert.equal(stats.done, 0);
});

test('claim atomically changes the selected node before the next claim', (t) => {
  const { store, cleanup } = fixture([node('1'), node('2')]);
  t.after(cleanup);
  const first = store.claim().node.id;
  const second = store.claim().node.id;
  assert.notEqual(first, second);
  assert.equal(getReadyNodes(store.read()).length, 0);
});

test('reset protects completed dependents unless cascade is explicit', (t) => {
  const { store, cleanup } = fixture([node('1', [], 'done'), node('2', ['1'], 'done')]);
  t.after(cleanup);
  assert.throws(() => store.reset('1'), /cascade=true/);
  const result = store.reset('1', true);
  assert.deepEqual(result.resetIds.sort(), ['1', '2']);
  assert.ok(store.read().nodes.every((item) => item.status === 'pending'));
});

test('skip explicitly satisfies dependencies', (t) => {
  const { store, cleanup } = fixture([node('1'), node('2', ['1'])]);
  t.after(cleanup);
  store.skip('1', '用户确认无需执行');
  const saved = store.read();
  assert.equal(saved.nodes[0].skipped, true);
  assert.deepEqual(getReadyNodes(saved).map((item) => item.id), ['2']);
});
