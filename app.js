/* === Constants === */
const NODE_W = 230, NODE_H = 76, LEVEL_GAP = 300, NODE_GAP = 100, PAD = 80;
const VALID_STATUSES = ['pending', 'progress', 'blocked', 'failed', 'done'];
const $ = id => document.getElementById(id);

/* === State === */
const state = { project: null, selectedId: null, zoom: 1 };

/* === Sample Data === */
const SAMPLE = {
    name: "移动应用开发项目",
    nodes: [
        { id:"1", title:"需求分析", description:"收集和分析用户需求，确定功能范围", status:"done", icon:"📋", dependencies:[] },
        { id:"2", title:"技术选型", description:"评估技术栈，选择框架和工具链", status:"done", icon:"⚙️", dependencies:["1"] },
        { id:"3", title:"UI/UX 设计", description:"设计界面原型和交互流程", status:"done", icon:"🎨", dependencies:["1"] },
        { id:"4", title:"架构设计", description:"设计系统架构和模块划分", status:"progress", icon:"🏗️", dependencies:["2"] },
        { id:"5", title:"数据库设计", description:"设计数据模型和数据库架构", status:"progress", icon:"🗄️", dependencies:["2"] },
        { id:"6", title:"前端开发", description:"实现用户界面和交互逻辑", status:"pending", icon:"💻", dependencies:["3","4"] },
        { id:"7", title:"后端开发", description:"实现API服务和业务逻辑", status:"pending", icon:"🖥️", dependencies:["4","5"] },
        { id:"8", title:"接口联调", description:"前后端接口对接和联合调试", status:"pending", icon:"🔗", dependencies:["6","7"] },
        { id:"9", title:"测试阶段", description:"单元测试、集成测试和验收测试", status:"pending", icon:"🧪", dependencies:["8"] },
        { id:"10",title:"部署上线", description:"部署到生产环境并监控运行", status:"pending", icon:"🚀", dependencies:["9"] }
    ]
};

/* === Status Helpers === */
function statusText(s) { return {pending:'待办',progress:'进行中',blocked:'已阻塞',failed:'失败',done:'已完成'}[s]||s; }
function statusColor(s) { return {pending:'#5a6175',progress:'#6366f1',blocked:'#f59e0b',failed:'#ef4444',done:'#22c55e'}[s]||'#5a6175'; }

function validateProject(input) {
    if (!input || typeof input !== 'object' || !Array.isArray(input.nodes)) {
        throw new Error('缺少 nodes 数组');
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
        const dependencies = Array.isArray(raw.dependencies) ? raw.dependencies.map(String) : [];
        const status = raw.status === undefined ? 'pending' : String(raw.status);
        if (!VALID_STATUSES.includes(status)) throw new Error(`节点 ${id} 的状态无效: ${status}`);
        return {
            ...raw,
            id,
            title: String(raw.title || '未命名'),
            description: String(raw.description || ''),
            status,
            icon: String(raw.icon || '📌'),
            dependencies
        };
    });
    for (const node of nodes) {
        const seenDeps = new Set();
        for (const depId of node.dependencies) {
            if (!ids.has(depId)) throw new Error(`节点 ${node.id} 引用了不存在的依赖: ${depId}`);
            if (depId === node.id) throw new Error(`节点 ${node.id} 不能依赖自身`);
            if (seenDeps.has(depId)) throw new Error(`节点 ${node.id} 重复依赖: ${depId}`);
            seenDeps.add(depId);
        }
    }
    const indegree = new Map(nodes.map(n => [n.id, n.dependencies.length]));
    const children = new Map(nodes.map(n => [n.id, []]));
    nodes.forEach(n => n.dependencies.forEach(d => children.get(d).push(n.id)));
    const queue = nodes.filter(n => indegree.get(n.id) === 0).map(n => n.id);
    let visited = 0;
    for (let i = 0; i < queue.length; i++) {
        visited++;
        for (const child of children.get(queue[i])) {
            indegree.set(child, indegree.get(child) - 1);
            if (indegree.get(child) === 0) queue.push(child);
        }
    }
    if (visited !== nodes.length) throw new Error('工程图存在循环依赖');
    return { ...input, schemaVersion: input.schemaVersion || 1, name: String(input.name || '导入的项目'), nodes };
}

/* === Layout Algorithm === */
function calcLayout(nodes) {
    const normalized = validateProject({ name: state.project?.name || '项目', nodes }).nodes;
    const map = new Map(normalized.map(n => [n.id, {...n, level:0}]));
    const indegree = new Map(normalized.map(n => [n.id, n.dependencies.length]));
    const children = new Map(normalized.map(n => [n.id, []]));
    normalized.forEach(n => n.dependencies.forEach(d => children.get(d).push(n.id)));
    const queue = normalized.filter(n => indegree.get(n.id) === 0).map(n => n.id);
    for (let i = 0; i < queue.length; i++) {
        const current = map.get(queue[i]);
        for (const childId of children.get(current.id)) {
            const child = map.get(childId);
            child.level = Math.max(child.level, current.level + 1);
            indegree.set(childId, indegree.get(childId) - 1);
            if (indegree.get(childId) === 0) queue.push(childId);
        }
    }
    const levels = new Map();
    for (const n of map.values()) {
        if (!levels.has(n.level)) levels.set(n.level, []);
        levels.get(n.level).push(n);
    }
    const maxInLevel = Math.max(1, ...[...levels.values()].map(l => l.length));
    for (const [lv, arr] of levels) {
        const totalH = arr.length * NODE_H + (arr.length - 1) * NODE_GAP;
        const maxH = maxInLevel * NODE_H + (maxInLevel - 1) * NODE_GAP;
        const startY = PAD + (maxH - totalH) / 2;
        arr.forEach((n, i) => { n.x = PAD + lv * LEVEL_GAP; n.y = startY + i * (NODE_H + NODE_GAP); });
    }
    return [...map.values()];
}

/* === Render Nodes === */
function renderNodes(nodes) {
    const c = $('nodes-layer'); c.innerHTML = '';
    nodes.forEach((n, i) => {
        const el = document.createElement('div');
        el.className = `flow-node status-${n.status}`;
        el.dataset.id = n.id;
        el.style.left = n.x + 'px'; el.style.top = n.y + 'px';
        const icon = document.createElement('div');
        icon.className = 'node-icon';
        icon.textContent = n.icon;
        const content = document.createElement('div');
        content.className = 'node-content';
        const title = document.createElement('div');
        title.className = 'node-title';
        title.textContent = n.title;
        const badge = document.createElement('div');
        badge.className = 'node-badge';
        const dot = document.createElement('span');
        dot.className = 'badge-dot';
        badge.append(dot, document.createTextNode(statusText(n.status)));
        content.append(title, badge);
        el.append(icon, content);
        el.addEventListener('click', () => selectNode(n.id));
        c.appendChild(el);
        setTimeout(() => el.classList.add('visible'), 60 * i);
    });
}

function findNodeElement(id) {
    return [...document.querySelectorAll('.flow-node')].find(el => el.dataset.id === String(id)) || null;
}

function updateNodeElement(node) {
    const el = findNodeElement(node.id);
    if (!el) return;
    el.classList.remove(...VALID_STATUSES.map(status => `status-${status}`));
    el.classList.add(`status-${node.status}`);
    const badge = el.querySelector('.node-badge');
    if (badge) {
        badge.replaceChildren();
        const dot = document.createElement('span');
        dot.className = 'badge-dot';
        badge.append(dot, document.createTextNode(statusText(node.status)));
    }
}

/* === Render Connections === */
function renderConns(nodes) {
    const svg = $('connections-svg');
    const map = new Map(nodes.map(n => [n.id, n]));
    const maxX = Math.max(...nodes.map(n => n.x)) + NODE_W + PAD;
    const maxY = Math.max(...nodes.map(n => n.y)) + NODE_H + PAD;
    svg.setAttribute('width', maxX); svg.setAttribute('height', maxY);
    svg.style.width = maxX + 'px'; svg.style.height = maxY + 'px';
    $('canvas').style.minWidth = maxX + 'px'; $('canvas').style.minHeight = maxY + 'px';
    let html = `<defs><filter id="glow"><feGaussianBlur stdDeviation="3"/></filter></defs>`;
    for (const n of nodes) {
        for (const did of n.dependencies) {
            const d = map.get(did); if (!d) continue;
            const x1 = d.x+NODE_W, y1 = d.y+NODE_H/2, x2 = n.x, y2 = n.y+NODE_H/2;
            const dx = (x2-x1)*0.4, col = statusColor(d.status), cls = d.status==='progress'?'conn-progress':'';
            if (d.status==='progress') html += `<path d="M${x1} ${y1} C${x1+dx} ${y1},${x2-dx} ${y2},${x2} ${y2}" fill="none" stroke="${col}" stroke-width="5" opacity="0.2" filter="url(#glow)"/>`;
            html += `<path class="connection ${cls}" d="M${x1} ${y1} C${x1+dx} ${y1},${x2-dx} ${y2},${x2} ${y2}" fill="none" stroke="${col}" stroke-width="2" stroke-linecap="round" opacity="0.7"/>`;
            html += `<circle cx="${x2}" cy="${y2}" r="3" fill="${col}" opacity="0.6"/>`;
        }
    }
    svg.innerHTML = html;
}

/* === Stats === */
function updateStats() {
    if (!state.project) return;
    const ns = state.project.nodes, t = ns.length;
    const p = ns.filter(n=>n.status==='pending').length;
    const pr = ns.filter(n=>n.status==='progress').length;
    const b = ns.filter(n=>n.status==='blocked').length;
    const f = ns.filter(n=>n.status==='failed').length;
    const d = ns.filter(n=>n.status==='done').length;
    $('stat-total').textContent=t; $('stat-pending').textContent=p;
    $('stat-progress').textContent=pr; $('stat-blocked').textContent=b;
    $('stat-failed').textContent=f; $('stat-done').textContent=d;
    $('progress-fill').style.width = (t ? Math.round(d/t*100) : 0) + '%';
}

/* === Render Project === */
function renderProject(proj) {
    const normalized = validateProject(proj);
    state.project = normalized;
    $('project-name').textContent = normalized.name;
    $('empty-state').style.display = 'none';
    $('canvas-wrapper').style.display = 'flex';
    const layout = calcLayout(normalized.nodes);
    renderNodes(layout); renderConns(layout); updateStats();
}

/* === Select Node === */
function selectNode(id) {
    state.selectedId = id;
    const n = state.project.nodes.find(x => x.id === id); if (!n) return;
    document.querySelectorAll('.flow-node').forEach(el => el.classList.remove('selected'));
    const selected = findNodeElement(id);
    if (selected) selected.classList.add('selected');
    $('panel-icon').textContent = n.icon;
    $('panel-title').textContent = n.title;
    $('panel-desc').textContent = n.description;
    document.querySelectorAll('.status-btn').forEach(b => b.classList.toggle('active', b.dataset.status===n.status));
    const depList = $('panel-deps');
    depList.replaceChildren();
    const deps = n.dependencies.map(did => state.project.nodes.find(x=>x.id===did)).filter(Boolean);
    if (deps.length) {
        deps.forEach(d => {
            const tag = document.createElement('span');
            tag.className = 'dep-tag';
            tag.textContent = `${d.icon} ${d.title}`;
            depList.appendChild(tag);
        });
    } else {
        const empty = document.createElement('span');
        empty.className = 'text-muted';
        empty.textContent = '无前置依赖';
        depList.appendChild(empty);
    }
    const record = $('panel-record');
    const recordField = $('panel-record-field');
    record.replaceChildren();
    const recordItems = [
        n.attempts ? `尝试次数：${n.attempts}` : '',
        n.failReason ? `失败原因：${n.failReason}` : '',
        n.blockReason ? `阻塞原因：${n.blockReason}` : '',
        n.resultSummary ? `完成摘要：${n.resultSummary}` : '',
        Array.isArray(n.outputs) && n.outputs.length ? `产出：${n.outputs.join('\n')}` : '',
        n.verificationEvidence ? `验证：${n.verificationEvidence}` : ''
    ].filter(Boolean);
    recordItems.forEach(text => {
        const item = document.createElement('div');
        item.className = 'record-item';
        item.textContent = text;
        record.appendChild(item);
    });
    recordField.hidden = recordItems.length === 0;
    $('detail-panel').classList.add('open');
}
function closePanel() { $('detail-panel').classList.remove('open'); state.selectedId=null; document.querySelectorAll('.flow-node').forEach(el=>el.classList.remove('selected')); }

/* === Status Switch === */
async function setNodeStatus(id, s) {
    const n = state.project.nodes.find(x=>x.id===id); if(!n) return;
    if (!VALID_STATUSES.includes(s)) return;
    n.status = s;
    if (s !== 'failed') delete n.failReason;
    updateNodeElement(n);
    document.querySelectorAll('.status-btn').forEach(b => b.classList.toggle('active', b.dataset.status===s));
    const layout = calcLayout(state.project.nodes);
    renderConns(layout); updateStats();
    if (lastFileHandle?.createWritable) {
        try {
            const writable = await lastFileHandle.createWritable();
            await writable.write(JSON.stringify(state.project, null, 2));
            await writable.close();
            flashRefreshIcon();
        } catch (error) {
            alert(`状态已在页面中修改，但写回原文件失败: ${error.message}`);
        }
    } else {
        alert('状态只修改在当前页面中；请点击“导出数据”保存为 JSON 文件。');
    }
}

/* === Import === */
function openModal() { $('modal-overlay').classList.add('open'); $('json-input').value=''; }
function closeModal() { $('modal-overlay').classList.remove('open'); }
function importJSON(str) {
    try {
        const d = validateProject(JSON.parse(str));
        renderProject(d); closeModal();
    } catch(e) { alert('JSON 解析失败: '+e.message); }
}

/* === Project Prompt Builder === */
function getProjectPromptTemplate() {
    return $('prompt-template-source').textContent.trim();
}

function openPromptModal() {
    $('prompt-copy-status').textContent = '';
    $('prompt-copy-status').classList.remove('error');
    document.querySelectorAll('#prompt-modal-overlay .text-input').forEach(el => el.classList.remove('invalid'));
    $('prompt-modal-overlay').classList.add('open');
    setTimeout(() => $('prompt-project-name').focus(), 100);
}

function closePromptModal() {
    $('prompt-modal-overlay').classList.remove('open');
}

function showPromptStatus(message, isError = false) {
    const status = $('prompt-copy-status');
    status.textContent = message;
    status.classList.toggle('error', isError);
}

async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return;
    }
    const helper = document.createElement('textarea');
    helper.value = text;
    helper.setAttribute('readonly', '');
    helper.style.position = 'fixed';
    helper.style.opacity = '0';
    document.body.appendChild(helper);
    helper.select();
    const copied = document.execCommand('copy');
    helper.remove();
    if (!copied) throw new Error('浏览器拒绝了剪贴板访问');
}

async function copyRawPromptTemplate() {
    try {
        await copyText(getProjectPromptTemplate());
        showPromptStatus('原始模板已复制，可以粘贴到任意 AI。');
    } catch (error) {
        showPromptStatus(`复制失败：${error.message}`, true);
    }
}

async function copyFilledProjectPrompt() {
    const fields = {
        name: $('prompt-project-name'),
        workspace: $('prompt-workspace'),
        requirement: $('prompt-requirement')
    };
    Object.values(fields).forEach(el => el.classList.remove('invalid'));

    const missing = Object.values(fields).filter(el => !el.value.trim());
    if (missing.length) {
        missing.forEach(el => el.classList.add('invalid'));
        missing[0].focus();
        showPromptStatus('请先填写项目名称、产出目录和需求描述。', true);
        return;
    }

    const workspace = fields.workspace.value.trim();
    if (!/^(?:[a-zA-Z]:[\\/]|\/|\\\\)/.test(workspace)) {
        fields.workspace.classList.add('invalid');
        fields.workspace.focus();
        showPromptStatus('产出目录必须是绝对路径，例如 D:/Projects/my-app。', true);
        return;
    }

    const replacements = {
        '[项目名称]': fields.name.value.trim(),
        '[项目描述，1-2句话]': fields.requirement.value.trim(),
        '[项目产出目录的绝对路径]': workspace
    };
    let prompt = getProjectPromptTemplate();
    for (const [placeholder, value] of Object.entries(replacements)) {
        prompt = prompt.split(placeholder).join(value);
    }

    try {
        await copyText(prompt);
        showPromptStatus('完整提示词已复制。现在粘贴给 AI，得到 JSON 后再导入这里。');
    } catch (error) {
        showPromptStatus(`复制失败：${error.message}`, true);
    }
}

/* === Export === */
function exportJSON() {
    if(!state.project) return;
    const blob = new Blob([JSON.stringify(state.project,null,2)], {type:'application/json'});
    const a = document.createElement('a'); a.href=URL.createObjectURL(blob);
    a.download = (state.project.name||'project')+'.json'; a.click(); URL.revokeObjectURL(a.href);
}

/* === Refresh === */
let lastFileHandle = null;
let autoRefreshTimer = null;

// Incremental update: only change nodes whose status changed (no flashing)
function softRefresh(newData) {
    const normalized = validateProject(newData);
    if (!state.project) {
        renderProject(normalized);
        return true;
    }
    const oldShape = state.project.nodes.map(({id,title,description,icon,dependencies}) => ({id,title,description,icon,dependencies}));
    const newShape = normalized.nodes.map(({id,title,description,icon,dependencies}) => ({id,title,description,icon,dependencies}));
    if (JSON.stringify(oldShape) !== JSON.stringify(newShape)) {
        renderProject(normalized);
        return true;
    }
    let changed = false;
    let detailsChanged = false;
    normalized.nodes.forEach(newNode => {
        const old = state.project.nodes.find(n => n.id === newNode.id);
        const before = JSON.stringify(old);
        if (old.status !== newNode.status) {
            Object.assign(old, newNode);
            updateNodeElement(old);
            changed = true;
        } else {
            Object.assign(old, newNode);
        }
        if (JSON.stringify(old) !== before) detailsChanged = true;
    });
    if (changed) {
        updateStats();
        renderConns(calcLayout(state.project.nodes));
    }
    if (state.selectedId && detailsChanged) selectNode(state.selectedId);
    // Update project name if changed
    if (normalized.name !== state.project.name) {
        state.project.name = normalized.name;
        $('project-name').textContent = normalized.name;
    }
    return changed || detailsChanged;
}

async function refreshProject() {
    if (lastFileHandle) {
        try {
            const file = await lastFileHandle.getFile();
            const text = await file.text();
            const data = JSON.parse(text);
            // Try soft refresh first (no flashing)
            if (state.project && state.project.nodes) {
                softRefresh(data);
                flashRefreshIcon();
            } else {
                renderProject(data);
            }
            return;
        } catch(e) {
            alert(`刷新失败: ${e.message}`);
            return;
        }
    }
    if (window.showOpenFilePicker) {
        try {
            const [handle] = await window.showOpenFilePicker({types:[{description:'JSON',accept:{'application/json':['.json']}}]});
            lastFileHandle = handle;
            const file = await handle.getFile();
            const text = await file.text();
            importJSON(text);
            return;
        } catch(e) { /* cancelled */ }
    }
    $('file-input').click();
}

function flashRefreshIcon() {
    const btn = $('btn-refresh');
    btn.style.color = '#22c55e';
    setTimeout(() => btn.style.color = '', 600);
}

function toggleAutoRefresh() {
    const btn = $('btn-auto-refresh');
    if (autoRefreshTimer) {
        clearInterval(autoRefreshTimer);
        autoRefreshTimer = null;
        btn.title = '开启实时刷新';
        btn.classList.remove('auto-refresh-active');
    } else {
        if (!lastFileHandle) {
            // Need to pick file first
            refreshProject().then(() => {
                if (lastFileHandle) toggleAutoRefresh();
            });
            return;
        }
        autoRefreshTimer = setInterval(() => { if(lastFileHandle) refreshProject(); }, 3000);
        btn.title = '关闭实时刷新（每3秒）';
        btn.classList.add('auto-refresh-active');
    }
}

/* === Zoom === */
function setZoom(z) {
    state.zoom = Math.max(0.3, Math.min(2, z));
    $('canvas').style.transform = `scale(${state.zoom})`;
    $('zoom-level').textContent = Math.round(state.zoom*100)+'%';
}

function fitCanvas() {
    const wrapper = $('canvas-wrapper');
    const svg = $('connections-svg');
    const width = Number(svg.getAttribute('width')) || wrapper.clientWidth;
    const height = Number(svg.getAttribute('height')) || wrapper.clientHeight;
    const zoom = Math.min((wrapper.clientWidth - 40) / width, (wrapper.clientHeight - 40) / height, 1);
    setZoom(zoom);
    wrapper.scrollLeft = 0;
    wrapper.scrollTop = 0;
}

/* === Init === */
document.addEventListener('DOMContentLoaded', () => {
    const load = () => renderProject(JSON.parse(JSON.stringify(SAMPLE)));
    $('btn-demo').addEventListener('click', load);
    $('btn-empty-demo').addEventListener('click', load);
    $('btn-import').addEventListener('click', openModal);
    $('btn-empty-import').addEventListener('click', openModal);
    $('btn-create-prompt').addEventListener('click', openPromptModal);
    $('btn-empty-create-prompt').addEventListener('click', openPromptModal);
    $('btn-close-prompt-modal').addEventListener('click', closePromptModal);
    $('prompt-modal-overlay').addEventListener('click', e => { if(e.target===$('prompt-modal-overlay')) closePromptModal(); });
    $('btn-copy-raw-template').addEventListener('click', copyRawPromptTemplate);
    $('btn-copy-filled-prompt').addEventListener('click', copyFilledProjectPrompt);
    $('btn-close-modal').addEventListener('click', closeModal);
    $('btn-cancel-import').addEventListener('click', closeModal);
    $('modal-overlay').addEventListener('click', e => { if(e.target===$('modal-overlay')) closeModal(); });
    $('btn-confirm-import').addEventListener('click', () => { const v=$('json-input').value.trim(); if(v) importJSON(v); });
    $('btn-choose-file').addEventListener('click', async () => {
        if (window.showOpenFilePicker) {
            try {
                const [handle] = await window.showOpenFilePicker({types:[{description:'JSON',accept:{'application/json':['.json']}}]});
                lastFileHandle = handle;
                const file = await handle.getFile();
                const text = await file.text();
                importJSON(text);
            } catch(e) {}
        } else { $('file-input').click(); }
    });
    $('file-input').addEventListener('change', e => { const f=e.target.files[0]; if(!f) return; const r=new FileReader(); r.onload=()=>importJSON(r.result); r.readAsText(f); });
    const dz = $('drop-zone');
    dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', async (e) => {
        e.preventDefault(); dz.classList.remove('dragover');
        const items = [...(e.dataTransfer.items || [])];
        const fileItem = items.find(i => i.kind === 'file');
        if (fileItem && fileItem.getAsFileSystemHandle) {
            const handle = await fileItem.getAsFileSystemHandle();
            if (handle.kind === 'file') { lastFileHandle = handle; }
        }
        const f = e.dataTransfer.files[0];
        if (f) { const r = new FileReader(); r.onload=()=>{$('json-input').value=r.result;importJSON(r.result);}; r.readAsText(f); }
    });
    $('btn-close-panel').addEventListener('click', closePanel);
    document.querySelectorAll('.status-btn').forEach(b => b.addEventListener('click', () => { if(state.selectedId) setNodeStatus(state.selectedId, b.dataset.status); }));
    $('btn-export').addEventListener('click', exportJSON);
    $('btn-refresh').addEventListener('click', refreshProject);
    $('btn-auto-refresh').addEventListener('click', toggleAutoRefresh);
    // File handle is now obtained during import (btn-choose-file / drop)
    $('btn-zoom-in').addEventListener('click', () => setZoom(state.zoom+0.1));
    $('btn-zoom-out').addEventListener('click', () => setZoom(state.zoom-0.1));
    $('btn-fit').addEventListener('click', fitCanvas);
    $('canvas-wrapper').addEventListener('wheel', e => { e.preventDefault(); setZoom(state.zoom+(e.deltaY>0?-0.05:0.05)); }, {passive:false});

    /* Drag to pan */
    const cw = $('canvas-wrapper'), cv = $('canvas');
    let dragging = false, dragStart = {x:0, y:0}, scrollStart = {x:0, y:0};
    cw.addEventListener('mousedown', e => {
        if (e.target.closest('.flow-node') || e.target.closest('.tool-btn')) return;
        dragging = true; cv.classList.add('dragging');
        dragStart = {x: e.clientX, y: e.clientY};
        scrollStart = {x: cw.scrollLeft, y: cw.scrollTop};
    });
    window.addEventListener('mousemove', e => {
        if (!dragging) return;
        cw.scrollLeft = scrollStart.x - (e.clientX - dragStart.x);
        cw.scrollTop = scrollStart.y - (e.clientY - dragStart.y);
    });
    window.addEventListener('mouseup', () => { dragging = false; cv.classList.remove('dragging'); });
    window.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        closeModal();
        closePromptModal();
        closePanel();
    });
});
