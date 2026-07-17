const fs = require('fs');
const path = require('path');

const VALID_STATUSES = new Set(['pending', 'progress', 'blocked', 'failed', 'done']);

function validateProject(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.nodes)) {
    throw new Error('工程图必须包含 nodes 数组');
  }
  if (input.nodes.length === 0) throw new Error('nodes 数组不能为空');

  const ids = new Set();
  const nodes = input.nodes.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || raw.id === undefined || raw.id === null) {
      throw new Error(`第 ${index + 1} 个节点缺少 id`);
    }
    const id = String(raw.id).trim();
    if (!id) throw new Error(`第 ${index + 1} 个节点 id 不能为空`);
    if (ids.has(id)) throw new Error(`节点 id 重复: ${id}`);
    ids.add(id);
    const status = raw.status === undefined ? 'pending' : String(raw.status);
    if (!VALID_STATUSES.has(status)) throw new Error(`节点 ${id} 的状态无效: ${status}`);
    return {
      ...raw,
      id,
      title: String(raw.title || '未命名'),
      description: String(raw.description || ''),
      status,
      icon: String(raw.icon || '📌'),
      dependencies: Array.isArray(raw.dependencies) ? raw.dependencies.map(String) : [],
    };
  });

  for (const node of nodes) {
    const seen = new Set();
    for (const depId of node.dependencies) {
      if (!ids.has(depId)) throw new Error(`节点 ${node.id} 引用了不存在的依赖: ${depId}`);
      if (depId === node.id) throw new Error(`节点 ${node.id} 不能依赖自身`);
      if (seen.has(depId)) throw new Error(`节点 ${node.id} 重复依赖: ${depId}`);
      seen.add(depId);
    }
  }

  const indegree = new Map(nodes.map((node) => [node.id, node.dependencies.length]));
  const children = new Map(nodes.map((node) => [node.id, []]));
  nodes.forEach((node) => node.dependencies.forEach((depId) => children.get(depId).push(node.id)));
  const queue = nodes.filter((node) => indegree.get(node.id) === 0).map((node) => node.id);
  let visited = 0;
  for (let index = 0; index < queue.length; index++) {
    visited += 1;
    for (const childId of children.get(queue[index])) {
      indegree.set(childId, indegree.get(childId) - 1);
      if (indegree.get(childId) === 0) queue.push(childId);
    }
  }
  if (visited !== nodes.length) throw new Error('工程图存在循环依赖');

  return {
    ...input,
    schemaVersion: input.schemaVersion || 1,
    name: String(input.name || '未命名项目'),
    nodes,
  };
}

function findNode(project, id) {
  return project.nodes.find((node) => node.id === String(id));
}

function depsAllDone(project, node) {
  return node.dependencies.every((depId) => findNode(project, depId)?.status === 'done');
}

function getReadyNodes(project) {
  return project.nodes.filter((node) => node.status === 'pending' && depsAllDone(project, node));
}

function getStats(project) {
  const counts = { pending: 0, progress: 0, blocked: 0, failed: 0, done: 0 };
  project.nodes.forEach((node) => { counts[node.status] += 1; });
  const total = project.nodes.length;
  return { total, ...counts, pct: total ? ((counts.done / total) * 100).toFixed(1) : '0.0' };
}

function recordEvent(node, type, details = {}) {
  if (!Array.isArray(node.history)) node.history = [];
  node.history.push({ type, at: new Date().toISOString(), ...details });
}

class ProjectStore {
  constructor(filePath = '') {
    this.filePath = filePath;
  }

  loadFile(filePath) {
    if (!path.isAbsolute(filePath)) throw new Error('file_path 必须是绝对路径');
    const resolved = path.resolve(filePath);
    const project = this.read(resolved);
    this.filePath = resolved;
    return project;
  }

  requirePath() {
    if (!this.filePath) throw new Error('尚未加载工程图，请先调用 load_project');
    return this.filePath;
  }

  read(filePath = this.requirePath()) {
    if (!fs.existsSync(filePath)) throw new Error(`项目文件不存在: ${filePath}`);
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (error) {
      throw new Error(`项目 JSON 读取失败: ${error.message}`);
    }
    return validateProject(parsed);
  }

  write(project) {
    const filePath = this.requirePath();
    const normalized = validateProject(project);
    const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(tempPath, `${JSON.stringify(normalized, null, 2)}\n`, 'utf8');
      fs.renameSync(tempPath, filePath);
    } finally {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    }
    return normalized;
  }

  withLock(mutator) {
    const filePath = this.requirePath();
    const lockPath = `${filePath}.lock`;
    let lockFd;
    const deadline = Date.now() + 3000;
    while (lockFd === undefined) {
      try {
        lockFd = fs.openSync(lockPath, 'wx');
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        try {
          const age = Date.now() - fs.statSync(lockPath).mtimeMs;
          if (age > 30000) fs.unlinkSync(lockPath);
        } catch (statError) {
          if (statError.code !== 'ENOENT') throw statError;
        }
        if (Date.now() >= deadline) throw new Error('项目文件正被其他进程更新，请稍后重试');
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
      }
    }
    try {
      const project = this.read(filePath);
      const result = mutator(project);
      this.write(project);
      return result;
    } finally {
      fs.closeSync(lockFd);
      try { fs.unlinkSync(lockPath); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  }

  start(id) {
    return this.withLock((project) => {
      const node = findNode(project, id);
      if (!node) throw new Error(`节点 ${id} 不存在`);
      if (node.status !== 'pending') throw new Error(`节点 ${id} 当前为 ${node.status}，不能开始`);
      if (!depsAllDone(project, node)) throw new Error(`节点 ${id} 的依赖尚未全部完成`);
      node.status = 'progress';
      node.startedAt = new Date().toISOString();
      node.attempts = Number(node.attempts || 0) + 1;
      delete node.failReason;
      delete node.blockReason;
      recordEvent(node, 'started', { attempt: node.attempts });
      return { project, node };
    });
  }

  claim() {
    return this.withLock((project) => {
      const node = getReadyNodes(project)[0];
      if (!node) throw new Error('没有可领取的节点');
      node.status = 'progress';
      node.startedAt = new Date().toISOString();
      node.attempts = Number(node.attempts || 0) + 1;
      recordEvent(node, 'claimed', { attempt: node.attempts });
      return { project, node };
    });
  }

  done(id, details = {}) {
    return this.withLock((project) => {
      const node = findNode(project, id);
      if (!node) throw new Error(`节点 ${id} 不存在`);
      if (node.status !== 'progress') throw new Error(`节点 ${id} 当前为 ${node.status}，只有 progress 节点可完成`);
      if (!depsAllDone(project, node)) throw new Error(`节点 ${id} 的依赖尚未全部完成`);
      node.status = 'done';
      node.completedAt = new Date().toISOString();
      if (details.summary) node.resultSummary = details.summary;
      if (details.outputs) node.outputs = details.outputs;
      if (details.verification) node.verificationEvidence = details.verification;
      recordEvent(node, 'completed', details.summary ? { summary: details.summary } : {});
      return { project, node };
    });
  }

  fail(id, reason) {
    return this.withLock((project) => {
      const node = findNode(project, id);
      if (!node) throw new Error(`节点 ${id} 不存在`);
      if (node.status !== 'progress') throw new Error(`节点 ${id} 当前为 ${node.status}，只有 progress 节点可标记失败`);
      node.status = 'failed';
      node.failReason = reason;
      node.failedAt = new Date().toISOString();
      recordEvent(node, 'failed', { reason });
      return { project, node };
    });
  }

  block(id, reason) {
    return this.withLock((project) => {
      const node = findNode(project, id);
      if (!node) throw new Error(`节点 ${id} 不存在`);
      if (!['pending', 'progress'].includes(node.status)) throw new Error(`节点 ${id} 当前为 ${node.status}，不能阻塞`);
      node.status = 'blocked';
      node.blockReason = reason;
      recordEvent(node, 'blocked', { reason });
      return { project, node };
    });
  }

  skip(id, reason = '用户要求跳过') {
    return this.withLock((project) => {
      const node = findNode(project, id);
      if (!node) throw new Error(`节点 ${id} 不存在`);
      if (node.status === 'done') throw new Error(`节点 ${id} 已完成`);
      node.status = 'done';
      node.skipped = true;
      node.resultSummary = reason;
      node.completedAt = new Date().toISOString();
      recordEvent(node, 'skipped', { reason });
      return { project, node };
    });
  }

  reset(id, cascade = false) {
    return this.withLock((project) => {
      const target = findNode(project, id);
      if (!target) throw new Error(`节点 ${id} 不存在`);
      const affected = new Set([target.id]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const node of project.nodes) {
          if (node.dependencies.some((depId) => affected.has(depId)) && !affected.has(node.id)) {
            affected.add(node.id);
            changed = true;
          }
        }
      }
      const activeDependents = project.nodes.filter((node) => node.id !== target.id && affected.has(node.id) && node.status !== 'pending');
      if (activeDependents.length && !cascade) {
        throw new Error(`节点 ${id} 有已执行的后续节点: ${activeDependents.map((node) => node.id).join(', ')}；请使用 cascade=true`);
      }
      const resetIds = cascade ? affected : new Set([target.id]);
      for (const node of project.nodes.filter((item) => resetIds.has(item.id))) {
        recordEvent(node, 'reset');
        node.status = 'pending';
        delete node.startedAt;
        delete node.completedAt;
        delete node.failedAt;
        delete node.failReason;
        delete node.blockReason;
        delete node.skipped;
        delete node.resultSummary;
        delete node.outputs;
        delete node.verificationEvidence;
      }
      return { project, node: target, resetIds: [...resetIds] };
    });
  }
}

module.exports = { ProjectStore, validateProject, findNode, depsAllDone, getReadyNodes, getStats };
