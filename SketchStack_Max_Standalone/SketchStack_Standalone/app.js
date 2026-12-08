'use strict';

(() => {
  const STORAGE_KEY = 'sketchstack.standalone.v2';
  const WORLD_WIDTH = 2400;
  const WORLD_HEIGHT = 1600;
  const NODE_WIDTH = 214;
  const NODE_HEIGHT = 110;
  const MAX_NODES = 100;
  const MAX_HISTORY = 60;

  const TYPE_INFO = {
    page:      { label: 'Page', category: 'INTERFACE', symbol: '▣', color: 'purple', description: 'A screen or route in your application.', endpoint: '/', fields: 'title, content' },
    component: { label: 'UI Component', category: 'INTERFACE', symbol: '◇', color: 'violet', description: 'A reusable interface building block.', endpoint: 'components/', fields: 'props, state' },
    api:       { label: 'API Route', category: 'BACKEND', symbol: '⌘', color: 'blue', description: 'An HTTP endpoint for client requests.', endpoint: '/api/resource', method: 'GET', fields: 'id, createdAt' },
    service:   { label: 'Service', category: 'BACKEND', symbol: '⚙', color: 'cyan', description: 'Business logic and application operations.', endpoint: 'services/resource', fields: 'input, result' },
    auth:      { label: 'Authentication', category: 'BACKEND', symbol: '◈', color: 'orange', description: 'Identity, sessions, and access control.', endpoint: '/api/auth', method: 'POST', fields: 'userId, session' },
    database:  { label: 'Database', category: 'DATA', symbol: '▤', color: 'green', description: 'Persistent application data.', endpoint: 'PostgreSQL', fields: 'id, name, createdAt' },
    queue:     { label: 'Queue', category: 'DATA', symbol: '⇄', color: 'pink', description: 'Asynchronous jobs and background work.', endpoint: 'jobs.default', fields: 'jobId, payload, status' },
    docker:    { label: 'Docker Service', category: 'INFRASTRUCTURE', symbol: '▦', color: 'slate', description: 'A containerized application service.', endpoint: 'app:3000', fields: 'image, port, healthcheck' }
  };

  const $ = (selector) => document.querySelector(selector);
  const els = {
    projectName: $('#projectName'), saveStatus: $('#saveStatus'), saveDot: $('#saveDot'),
    undoBtn: $('#undoBtn'), redoBtn: $('#redoBtn'), importBtn: $('#importBtn'), importFile: $('#importFile'),
    exportJsonBtn: $('#exportJsonBtn'), generateBtn: $('#generateBtn'), exportZipBtn: $('#exportZipBtn'),
    palette: $('#palette'), paletteSearch: $('#paletteSearch'), nodeCount: $('#nodeCount'),
    sampleBtn: $('#sampleBtn'), emptyAddBtn: $('#emptyAddBtn'),
    canvasViewport: $('#canvasViewport'), canvasWorld: $('#canvasWorld'), edgeLayer: $('#edgeLayer'), nodesLayer: $('#nodesLayer'), emptyCanvas: $('#emptyCanvas'),
    selectModeBtn: $('#selectModeBtn'), connectModeBtn: $('#connectModeBtn'), fitBtn: $('#fitBtn'), zoomOutBtn: $('#zoomOutBtn'), zoomInBtn: $('#zoomInBtn'), zoomValue: $('#zoomValue'), modeHint: $('#modeHint'),
    codePanel: $('#codePanel'), codeContent: $('#codeContent'), codeSummary: $('#codeSummary'), generatedLabel: $('#generatedLabel'), fileList: $('#fileList'), activeFileName: $('#activeFileName'), codeLanguage: $('#codeLanguage'), codeOutput: $('#codeOutput'), copyCodeBtn: $('#copyCodeBtn'), toggleCodeBtn: $('#toggleCodeBtn'),
    inspectorContent: $('#inspectorContent'), clearSelectionBtn: $('#clearSelectionBtn'), projectStats: $('#projectStats'), toastStack: $('#toastStack')
  };

  const defaultState = () => ({
    projectName: 'Untitled project',
    nodes: [],
    edges: [],
    selectedId: null,
    mode: 'select',
    zoom: 0.85,
    pan: { x: 100, y: 45 }
  });

  let state = defaultState();
  let undoStack = [];
  let redoStack = [];
  let activeFile = '';
  let generatedFiles = null;
  let connectSource = null;
  let activePointer = null;
  let spaceDown = false;
  let saveTimer = null;
  let toastTimerIds = [];

  function uid() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    } catch (_) { /* Browser fallback below. */ }
    return `node-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function snapshot() {
    return {
      projectName: state.projectName,
      nodes: clone(state.nodes),
      edges: clone(state.edges)
    };
  }

  function pushHistory() {
    undoStack.push(snapshot());
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack = [];
    updateHistoryButtons();
  }

  function applySnapshot(data) {
    state.projectName = data.projectName || 'Untitled project';
    state.nodes = Array.isArray(data.nodes) ? clone(data.nodes) : [];
    state.edges = Array.isArray(data.edges) ? clone(data.edges) : [];
    state.selectedId = null;
    state.mode = 'select';
    connectSource = null;
    state.projectName = String(state.projectName).slice(0, 64);
    els.projectName.value = state.projectName;
    generatedFiles = null;
    activeFile = '';
    render();
    saveLocal();
  }

  function undo() {
    if (!undoStack.length) return;
    redoStack.push(snapshot());
    const item = undoStack.pop();
    applySnapshot(item);
    updateHistoryButtons();
    toast('Undo applied');
  }

  function redo() {
    if (!redoStack.length) return;
    undoStack.push(snapshot());
    const item = redoStack.pop();
    applySnapshot(item);
    updateHistoryButtons();
    toast('Redo applied');
  }

  function updateHistoryButtons() {
    els.undoBtn.disabled = undoStack.length === 0;
    els.redoBtn.disabled = redoStack.length === 0;
  }

  function saveLocal() {
    clearTimeout(saveTimer);
    els.saveStatus.textContent = 'Saving…';
    els.saveDot.parentElement.classList.add('saving');
    saveTimer = setTimeout(() => {
      try {
        const data = {
          version: 2,
          projectName: state.projectName,
          nodes: state.nodes,
          edges: state.edges,
          savedAt: new Date().toISOString()
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        els.saveStatus.textContent = 'Saved locally';
        els.saveDot.parentElement.classList.remove('saving');
      } catch (error) {
        els.saveStatus.textContent = 'Save unavailable';
        els.saveDot.parentElement.classList.remove('saving');
        toast('Browser storage is unavailable. Export your diagram JSON to keep a backup.', 'error', 5200);
      }
    }, 180);
  }

  function loadLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) return false;
      const normalized = normalizeImport(parsed);
      state.projectName = normalized.projectName;
      state.nodes = normalized.nodes;
      state.edges = normalized.edges;
      return true;
    } catch (_) {
      return false;
    }
  }

  function toast(message, type = 'normal', duration = 2800) {
    const item = document.createElement('div');
    item.className = `toast ${type === 'error' ? 'error' : type === 'success' ? 'success' : ''}`;
    item.textContent = message;
    els.toastStack.appendChild(item);
    const timer = setTimeout(() => {
      item.classList.add('fade');
      setTimeout(() => item.remove(), 220);
    }, duration);
    toastTimerIds.push(timer);
    if (toastTimerIds.length > 20) toastTimerIds = toastTimerIds.slice(-10);
  }

  function createNode(type, x, y) {
    const info = TYPE_INFO[type] || TYPE_INFO.component;
    const count = state.nodes.filter((node) => node.type === type).length + 1;
    const title = type === 'page' ? `New Page ${count}`
      : type === 'component' ? `Component ${count}`
      : type === 'api' ? `API Route ${count}`
      : type === 'service' ? `Service ${count}`
      : type === 'auth' ? 'Authentication'
      : type === 'database' ? 'Main Database'
      : type === 'queue' ? 'Job Queue'
      : 'Docker Service';
    return {
      id: uid(), type, title,
      description: info.description,
      endpoint: info.endpoint || '',
      method: info.method || 'GET',
      fields: info.fields || '',
      x: clamp(Number(x) || 0, 0, WORLD_WIDTH - NODE_WIDTH),
      y: clamp(Number(y) || 0, 0, WORLD_HEIGHT - NODE_HEIGHT)
    };
  }

  function addNode(type, x, y) {
    if (!TYPE_INFO[type]) type = 'component';
    if (state.nodes.length >= MAX_NODES) {
      toast(`A project can contain up to ${MAX_NODES} components.`, 'error');
      return;
    }
    pushHistory();
    const rect = els.canvasViewport.getBoundingClientRect();
    const center = screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const node = createNode(type, x ?? center.x - NODE_WIDTH / 2, y ?? center.y - NODE_HEIGHT / 2);
    state.nodes.push(node);
    state.selectedId = node.id;
    render();
    saveLocal();
    toast(`${TYPE_INFO[type].label} added`, 'success', 1700);
  }

  function removeSelected() {
    if (!state.selectedId) return;
    const id = state.selectedId;
    const node = state.nodes.find((item) => item.id === id);
    if (!node) return;
    pushHistory();
    state.nodes = state.nodes.filter((item) => item.id !== id);
    state.edges = state.edges.filter((edge) => edge.from !== id && edge.to !== id);
    if (connectSource === id) connectSource = null;
    state.selectedId = null;
    render();
    saveLocal();
    toast(`${node.title} removed`);
  }

  function duplicateSelected() {
    const source = state.nodes.find((node) => node.id === state.selectedId);
    if (!source) return;
    if (state.nodes.length >= MAX_NODES) return toast(`A project can contain up to ${MAX_NODES} components.`, 'error');
    pushHistory();
    const duplicate = { ...clone(source), id: uid(), title: `${source.title} copy`, x: clamp(source.x + 38, 0, WORLD_WIDTH - NODE_WIDTH), y: clamp(source.y + 38, 0, WORLD_HEIGHT - NODE_HEIGHT) };
    state.nodes.push(duplicate);
    state.selectedId = duplicate.id;
    render();
    saveLocal();
  }

  function screenToWorld(clientX, clientY) {
    const rect = els.canvasViewport.getBoundingClientRect();
    return {
      x: (clientX - rect.left - state.pan.x) / state.zoom,
      y: (clientY - rect.top - state.pan.y) / state.zoom
    };
  }

  function applyCanvasTransform() {
    els.canvasWorld.style.transform = `translate(${state.pan.x}px, ${state.pan.y}px) scale(${state.zoom})`;
    els.zoomValue.textContent = `${Math.round(state.zoom * 100)}%`;
  }

  function renderCanvas() {
    applyCanvasTransform();
    const edgeMarkup = [
      '<defs><marker id="edgeArrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#858ca2"></path></marker></defs>'
    ];
    for (const edge of state.edges) {
      const from = state.nodes.find((node) => node.id === edge.from);
      const to = state.nodes.find((node) => node.id === edge.to);
      if (!from || !to) continue;
      const forward = to.x >= from.x;
      const x1 = forward ? from.x + NODE_WIDTH : from.x;
      const y1 = from.y + NODE_HEIGHT / 2;
      const x2 = forward ? to.x : to.x + NODE_WIDTH;
      const y2 = to.y + NODE_HEIGHT / 2;
      const bend = Math.max(55, Math.abs(x2 - x1) * 0.42);
      const direction = forward ? 1 : -1;
      const d = `M ${x1} ${y1} C ${x1 + direction * bend} ${y1}, ${x2 - direction * bend} ${y2}, ${x2} ${y2}`;
      edgeMarkup.push(`<path class="edge-line" d="${d}"></path>`);
    }
    els.edgeLayer.innerHTML = edgeMarkup.join('');

    els.nodesLayer.innerHTML = state.nodes.map((node) => {
      const info = TYPE_INFO[node.type] || TYPE_INFO.component;
      const selected = node.id === state.selectedId ? ' selected' : '';
      const source = node.id === connectSource ? ' connect-source' : '';
      const methodChip = node.type === 'api' || node.type === 'auth' ? `<span class="node-chip method">${escapeHTML(node.method || 'GET')}</span>` : '';
      const endpoint = node.endpoint ? `<span class="node-chip">${escapeHTML(node.endpoint)}</span>` : '';
      return `<div class="node-card${selected}${source}" data-node-id="${escapeHTML(node.id)}" style="left:${node.x}px;top:${node.y}px">
        <span class="node-port in"></span><span class="node-port out"></span>
        <div class="node-head"><span class="node-symbol ${info.color}">${info.symbol}</span><span class="node-category">${info.category}</span><span class="node-more">•••</span></div>
        <div class="node-main"><div class="node-title">${escapeHTML(node.title)}</div><div class="node-description">${escapeHTML(node.description)}</div><div class="node-footer">${methodChip}${endpoint}</div></div>
      </div>`;
    }).join('');
    els.emptyCanvas.style.display = state.nodes.length ? 'none' : 'block';
    els.nodeCount.textContent = String(state.nodes.length);
    els.projectStats.textContent = `${state.nodes.length} components · ${state.edges.length} links`;
  }

  function renderInspector() {
    const node = state.nodes.find((item) => item.id === state.selectedId);
    if (!node) {
      els.inspectorContent.innerHTML = '<div class="inspector-empty"><div class="empty-target">⌖</div><b>Nothing selected</b><p>Select a component on the canvas to edit its properties and settings.</p></div>';
      return;
    }
    const info = TYPE_INFO[node.type] || TYPE_INFO.component;
    const isHttp = node.type === 'api' || node.type === 'auth';
    els.inspectorContent.innerHTML = `
      <div class="inspector-type"><span class="node-symbol ${info.color}">${info.symbol}</span><div><b>${info.label}</b><small>${info.category.toLowerCase()} component</small></div></div>
      <div class="inspector-block"><label class="field-label" for="nodeTitle">Component name</label><input class="field-control" id="nodeTitle" data-field="title" maxlength="72" value="${escapeHTML(node.title)}" placeholder="Give this component a name"></div>
      <div class="inspector-block"><label class="field-label" for="nodeDescription">Description</label><textarea class="field-control" id="nodeDescription" data-field="description" rows="3" maxlength="240" placeholder="What does this component do?">${escapeHTML(node.description)}</textarea></div>
      <div class="inspector-divider"></div>
      <div class="inspector-block"><label class="field-label" for="nodeEndpoint">${isHttp ? 'Route / endpoint' : node.type === 'database' ? 'Database' : 'Identifier'}</label><input class="field-control" id="nodeEndpoint" data-field="endpoint" maxlength="120" value="${escapeHTML(node.endpoint)}" placeholder="/api/resource"></div>
      ${isHttp ? `<div class="inspector-block"><label class="field-label" for="nodeMethod">HTTP method</label><select class="field-control" id="nodeMethod" data-field="method"><option ${node.method === 'GET' ? 'selected' : ''}>GET</option><option ${node.method === 'POST' ? 'selected' : ''}>POST</option><option ${node.method === 'PUT' ? 'selected' : ''}>PUT</option><option ${node.method === 'PATCH' ? 'selected' : ''}>PATCH</option><option ${node.method === 'DELETE' ? 'selected' : ''}>DELETE</option></select></div>` : ''}
      <div class="inspector-block"><label class="field-label" for="nodeFields">Data / fields</label><textarea class="field-control" id="nodeFields" data-field="fields" rows="3" maxlength="240" placeholder="id, name, createdAt">${escapeHTML(node.fields)}</textarea><div class="field-help">Separate field names with commas. These are included in the generated architecture overview.</div></div>
      <div class="inspector-divider"></div>
      <button class="secondary-wide" id="duplicateNodeBtn">＋ Duplicate component</button>
      <button class="danger-button" id="deleteNodeBtn">Delete component</button>
      <div class="field-help" style="margin-top:12px">Component ID: <code>${escapeHTML(node.id.slice(0, 18))}</code></div>`;
  }

  function render() {
    renderCanvas();
    renderInspector();
    updateHistoryButtons();
    els.projectName.value = state.projectName;
    updateModeButtons();
    renderCodePanel();
  }

  function updateModeButtons() {
    els.selectModeBtn.classList.toggle('active', state.mode === 'select');
    els.connectModeBtn.classList.toggle('active', state.mode === 'connect');
    els.modeHint.textContent = state.mode === 'connect'
      ? (connectSource ? 'Now select the component you want to connect to' : 'Select the first component, then the second')
      : 'Drag components to arrange your architecture';
  }

  function setMode(mode) {
    state.mode = mode === 'connect' ? 'connect' : 'select';
    connectSource = null;
    updateModeButtons();
    renderCanvas();
  }

  function connectNode(id) {
    if (!connectSource) {
      connectSource = id;
      state.selectedId = id;
      renderCanvas();
      renderInspector();
      updateModeButtons();
      toast('First component selected. Choose a destination.');
      return;
    }
    if (connectSource === id) {
      connectSource = null;
      renderCanvas();
      updateModeButtons();
      return;
    }
    const exists = state.edges.some((edge) => edge.from === connectSource && edge.to === id);
    if (!exists) {
      pushHistory();
      state.edges.push({ id: uid(), from: connectSource, to: id });
      saveLocal();
      toast('Connection created', 'success', 1700);
    } else {
      toast('Those components are already connected.');
    }
    state.selectedId = id;
    connectSource = null;
    render();
  }

  function renderCodePanel() {
    if (!generatedFiles) {
      els.fileList.innerHTML = '<div class="file-placeholder">Generate code to see project files.</div>';
      els.activeFileName.textContent = 'No file selected';
      els.codeLanguage.textContent = '—';
      els.codeOutput.textContent = '// Your generated code will appear here.\n// Add components to the canvas, then click “Generate code”.';
      els.codeSummary.textContent = 'Generate code from your architecture';
      els.generatedLabel.textContent = 'NOT GENERATED';
      els.generatedLabel.classList.remove('ready');
      els.copyCodeBtn.disabled = true;
      return;
    }
    const fileNames = Object.keys(generatedFiles).sort((a, b) => {
      const rank = (name) => name === 'README.md' ? 0 : name === 'package.json' ? 1 : name.includes('src/app/page') ? 2 : 3;
      return rank(a) - rank(b) || a.localeCompare(b);
    });
    if (!fileNames.includes(activeFile)) activeFile = fileNames[0] || '';
    els.fileList.innerHTML = fileNames.map((name) => `<button class="file-item${name === activeFile ? ' active' : ''}" data-file="${escapeHTML(name)}"><span class="file-dot"></span>${escapeHTML(name)}</button>`).join('');
    els.activeFileName.textContent = activeFile || 'No file selected';
    els.codeLanguage.textContent = fileLanguage(activeFile);
    els.codeOutput.textContent = generatedFiles[activeFile] || '';
    els.codeSummary.textContent = `${state.nodes.length} components · ${state.edges.length} connections · ${fileNames.length} files`;
    els.generatedLabel.textContent = 'READY';
    els.generatedLabel.classList.add('ready');
    els.copyCodeBtn.disabled = !activeFile;
  }

  function fileLanguage(name) {
    if (!name) return '—';
    const extension = name.split('.').pop().toLowerCase();
    return ({ tsx: 'TSX', ts: 'TYPESCRIPT', css: 'CSS', json: 'JSON', md: 'MARKDOWN', yml: 'YAML', prisma: 'PRISMA', example: 'ENV', dockerfile: 'DOCKER' })[extension] || extension.toUpperCase();
  }

  function buildArchitectureData() {
    const ids = new Set(state.nodes.map((node) => node.id));
    return {
      projectName: state.projectName,
      generatedAt: new Date().toISOString(),
      nodes: state.nodes.map((node) => ({
        id: node.id,
        type: node.type,
        name: node.title,
        description: node.description,
        endpoint: node.endpoint,
        method: node.method,
        fields: String(node.fields || '').split(',').map((field) => field.trim()).filter(Boolean),
        position: { x: Math.round(node.x), y: Math.round(node.y) }
      })),
      connections: state.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to)).map((edge) => ({ from: edge.from, to: edge.to }))
    };
  }

  function generateProjectFiles() {
    const architecture = buildArchitectureData();
    const safeProjectName = state.projectName.replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'SketchStack project';
    const architectureString = JSON.stringify(architecture, null, 2);
    const architectureTS = `// Generated by SketchStack. Edit this file to customize your architecture.\nexport const architecture = ${architectureString} as const;\n\nexport type ArchitectureNode = (typeof architecture.nodes)[number];\n`;
    const pageTSX = `import { architecture } from "@/lib/architecture";\n\nexport default function Home() {\n  return (\n    <main className="page-shell">\n      <header className="hero">\n        <div className="eyebrow">GENERATED APPLICATION BLUEPRINT</div>\n        <h1>${safeProjectName.replace(/\\/g, '\\\\').replace(/`/g, '\\`')}</h1>\n        <p>This starter was generated from a visual architecture in SketchStack.</p>\n      </header>\n      <section className="summary-grid">\n        <article className="summary-card"><span>COMPONENTS</span><strong>{architecture.nodes.length}</strong></article>\n        <article className="summary-card"><span>CONNECTIONS</span><strong>{architecture.connections.length}</strong></article>\n        <article className="summary-card"><span>BLUEPRINT</span><strong>Ready</strong></article>\n      </section>\n      <section className="section-heading"><div><div className="eyebrow">SYSTEM MAP</div><h2>Application components</h2></div></section>\n      <div className="component-grid">\n        {architecture.nodes.map((node) => (\n          <article className="component-card" key={node.id}>\n            <div className="component-kind">{node.type.toUpperCase()}</div>\n            <h3>{node.name}</h3>\n            <p>{node.description}</p>\n            {node.endpoint ? <code>{node.endpoint}</code> : null}\n            {node.fields.length ? <small>Fields: {node.fields.join(", ")}</small> : null}\n          </article>\n        ))}\n      </div>\n      <footer className="footer-note">Generated with SketchStack · Next.js App Router</footer>\n    </main>\n  );\n}\n`;
    const globalsCSS = `:root{color-scheme:dark;--bg:#0b0d12;--card:#141925;--line:#2b3342;--text:#eef1fa;--muted:#97a2b8;--accent:#8b7cff}*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at 50% 0,#242044 0,transparent 38%),var(--bg);color:var(--text);font-family:Inter,ui-sans-serif,system-ui,sans-serif}.page-shell{max-width:1120px;margin:0 auto;padding:72px 28px}.eyebrow{font-size:10px;font-weight:800;letter-spacing:1.8px;color:#9a8cff}.hero h1{font-size:clamp(36px,6vw,64px);letter-spacing:-2px;margin:14px 0}.hero p,.component-card p{color:var(--muted);line-height:1.7}.summary-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin:42px 0 58px}.summary-card,.component-card{background:linear-gradient(145deg,#191f2d,#121722);border:1px solid var(--line);border-radius:14px;padding:21px}.summary-card span{display:block;color:#8d99b0;font-size:10px;letter-spacing:1.2px}.summary-card strong{display:block;font-size:28px;margin-top:9px}.section-heading h2{font-size:24px;margin:8px 0 18px}.component-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(245px,1fr));gap:14px}.component-kind{font-size:9px;letter-spacing:1.1px;color:#a99cff;font-weight:800}.component-card h3{font-size:17px;margin:12px 0 7px}.component-card p{font-size:13px;min-height:42px}.component-card code,.component-card small{display:block;margin-top:10px;color:#85d7c5;font-size:11px;overflow-wrap:anywhere}.component-card small{color:#909bb1}.footer-note{margin-top:55px;padding-top:20px;border-top:1px solid var(--line);color:#6f7b92;font-size:11px}@media(max-width:600px){.page-shell{padding:42px 18px}.summary-grid{grid-template-columns:1fr}.hero h1{letter-spacing:-1px}}`;
    const packageHasDatabase = state.nodes.some((node) => node.type === 'database');
    const packageJson = {
      name: 'sketchstack-generated-app',
      version: '1.0.0',
      private: true,
      scripts: {
        dev: 'next dev', build: 'next build', start: 'next start', typecheck: 'tsc --noEmit',
        ...(packageHasDatabase ? { 'db:generate': 'prisma generate', 'db:migrate': 'prisma migrate dev' } : {})
      },
      dependencies: {
        next: '16.5.1', react: '19.3.1', 'react-dom': '19.3.1',
        ...(packageHasDatabase ? { '@prisma/client': '7.10.1' } : {})
      },
      devDependencies: {
        '@types/node': '^22.15.0', '@types/react': '^19.0.0', '@types/react-dom': '^19.0.0', typescript: '^5.9.3',
        ...(packageHasDatabase ? { prisma: '7.10.1' } : {})
      }
    };
    const prismaSchema = `generator client {\n  provider = "prisma-client"\n  output   = "../src/generated/prisma"\n}\n\ndatasource db {\n  provider = "postgresql"\n}\n\nmodel Record {\n  id        String   @id @default(cuid())\n  name      String\n  data      Json?\n  createdAt DateTime @default(now())\n  updatedAt DateTime @updatedAt\n}\n`;
    const dockerCompose = packageHasDatabase
      ? `services:
  app:
    build: .
    ports:
      - "3000:3000"
    environment:
      NODE_ENV: production
      DATABASE_URL: "postgresql://postgres:postgres@db:5432/appdb?schema=public"
    depends_on:
      db:
        condition: service_healthy
  db:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: appdb
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d appdb"]
      interval: 5s
      timeout: 3s
      retries: 10
volumes:
  postgres_data:
`
      : `services:
  app:
    build: .
    ports:
      - "3000:3000"
    environment:
      NODE_ENV: production
    restart: unless-stopped
`;
    const files = {
      'package.json': JSON.stringify(packageJson, null, 2) + '\n',
      'README.md': `# ${safeProjectName}\n\nThis project scaffold was generated by SketchStack from a visual architecture.\n\n## Requirements\n\n- Node.js 20.9 or newer (an actively supported LTS release is recommended)\n- npm\n\n## Start locally\n\n\`\`\`bash\nnpm install\nnpm run dev\n\`\`\`\n\nOpen http://localhost:3000.\n\n## Checks\n\n\`\`\`bash\nnpm run typecheck\nnpm run build\n\`\`\`\n\n## Architecture\n\nThe visual blueprint is stored in \`src/lib/architecture.ts\`. The health endpoint is available at \`/api/health\`. This is a starter scaffold: connect real services, configure secrets, add validation, and implement business logic before production use.\n\n${packageHasDatabase ? 'A PostgreSQL service and Prisma 7 starter are included. Copy .env.example to .env, then run npm run db:generate and npm run db:migrate. Review the Prisma adapter setup before adding database queries.' : 'Add a database provider and persistence layer when your application needs one.'}\n`,
      'next.config.ts': `import type { NextConfig } from "next";\n\nconst nextConfig: NextConfig = {\n  poweredByHeader: false,\n  reactStrictMode: true,\n};\n\nexport default nextConfig;\n`,
      'tsconfig.json': JSON.stringify({ compilerOptions: { target: 'ES2017', lib: ['dom', 'dom.iterable', 'esnext'], allowJs: true, skipLibCheck: true, strict: true, noEmit: true, esModuleInterop: true, module: 'esnext', moduleResolution: 'bundler', resolveJsonModule: true, isolatedModules: true, jsx: 'preserve', incremental: true, plugins: [{ name: 'next' }], paths: { '@/*': ['./src/*'] } }, include: ['next-env.d.ts', '.next/types/**/*.ts', '.next/dev/types/**/*.ts', '**/*.ts', '**/*.tsx'], exclude: ['node_modules'] }, null, 2) + '\n',
      'next-env.d.ts': '/// <reference types="next" />\n/// <reference types="next/image-types/global" />\n\n// NOTE: This file should not be edited\n',
      '.gitignore': 'node_modules\n.next\nout\n.env\n.env.*\n!.env.example\n*.log\n',
      '.env.example': 'DATABASE_URL="postgresql://postgres:postgres@localhost:5432/appdb?schema=public"\n',
      'Dockerfile': 'FROM node:22-alpine AS deps\nWORKDIR /app\nCOPY package*.json ./\nRUN npm install\n\nFROM node:22-alpine AS builder\nWORKDIR /app\nCOPY --from=deps /app/node_modules ./node_modules\nCOPY . .\nRUN npm run build\n\nFROM node:22-alpine AS runner\nWORKDIR /app\nENV NODE_ENV=production\nCOPY --from=builder /app/.next ./.next\nCOPY --from=builder /app/public ./public\nCOPY --from=builder /app/package.json ./package.json\nCOPY --from=builder /app/node_modules ./node_modules\nEXPOSE 3000\nCMD ["npm", "run", "start"]\n',
      'docker-compose.yml': dockerCompose,
      'src/app/layout.tsx': `import type { Metadata } from "next";\nimport type { ReactNode } from "react";\nimport "./globals.css";\n\nexport const metadata: Metadata = {\n  title: "${safeProjectName.replace(/"/g, '\\"')}",\n  description: "A visual architecture starter generated with SketchStack.",\n};\n\nexport default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {\n  return <html lang="en"><body>{children}</body></html>;\n}\n`,
      'src/app/page.tsx': pageTSX,
      'src/app/globals.css': globalsCSS,
      'src/app/api/health/route.ts': `import { architecture } from "@/lib/architecture";\n\nexport function GET() {\n  return Response.json({\n    status: "ok",\n    project: architecture.projectName,\n    components: architecture.nodes.length,\n    connections: architecture.connections.length,\n    timestamp: new Date().toISOString(),\n  });\n}\n`,
      'src/lib/architecture.ts': architectureTS,
      'src/lib/README.md': 'Keep application services and integrations in this directory. The architecture blueprint is in architecture.ts.\n',
      'public/.gitkeep': ''
    };
    if (packageHasDatabase) {
      files['prisma/schema.prisma'] = prismaSchema;
      files['prisma/README.md'] = 'Prisma ORM schema starter using Prisma 7 conventions. Run npm run db:generate and npm run db:migrate after configuring DATABASE_URL.\n';
      files['prisma.config.ts'] = `import { defineConfig } from \"prisma/config\";\n\nexport default defineConfig({\n  schema: \"prisma/schema.prisma\",\n  datasource: { url: process.env.DATABASE_URL ?? \"postgresql://postgres:postgres@localhost:5432/appdb?schema=public\" },\n});\n`;
    }
    files['architecture.json'] = architectureString + '\n';
    return files;
  }

  function generateCode() {
    if (!state.nodes.length) {
      toast('Add at least one component before generating code.', 'error');
      return;
    }
    try {
      generatedFiles = generateProjectFiles();
      activeFile = 'README.md';
      renderCodePanel();
      document.body.classList.remove('collapsed');
      toast(`Generated ${Object.keys(generatedFiles).length} project files`, 'success');
    } catch (error) {
      console.error(error);
      toast('Code generation failed. Try removing unusual characters from component names.', 'error', 5000);
    }
  }

  function normalizeImport(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.nodes) || !Array.isArray(data.edges)) {
      throw new Error('This file is not a valid SketchStack diagram.');
    }
    if (data.nodes.length > MAX_NODES) throw new Error(`This diagram has more than ${MAX_NODES} components.`);
    const ids = new Set();
    const nodes = data.nodes.map((item) => {
      if (!item || typeof item !== 'object') return null;
      const type = TYPE_INFO[item.type] ? item.type : 'component';
      const id = typeof item.id === 'string' && item.id.length < 100 && !ids.has(item.id) ? item.id : uid();
      ids.add(id);
      return {
        id,
        type,
        title: String(item.title || item.name || TYPE_INFO[type].label).slice(0, 72),
        description: String(item.description || TYPE_INFO[type].description).slice(0, 240),
        endpoint: String(item.endpoint || '').slice(0, 120),
        method: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(item.method) ? item.method : 'GET',
        fields: String(item.fields || (Array.isArray(item.fields) ? item.fields.join(', ') : '')).slice(0, 240),
        x: clamp(Number(item.x) || 0, 0, WORLD_WIDTH - NODE_WIDTH),
        y: clamp(Number(item.y) || 0, 0, WORLD_HEIGHT - NODE_HEIGHT)
      };
    }).filter(Boolean);
    const validIds = new Set(nodes.map((node) => node.id));
    const seenEdges = new Set();
    const edges = data.edges.slice(0, 300).filter((edge) => {
      if (!edge || !validIds.has(edge.from) || !validIds.has(edge.to) || edge.from === edge.to) return false;
      const key = `${edge.from}->${edge.to}`;
      if (seenEdges.has(key)) return false;
      seenEdges.add(key);
      return true;
    }).map((edge) => ({ id: uid(), from: edge.from, to: edge.to }));
    return { projectName: String(data.projectName || 'Imported project').slice(0, 64), nodes, edges };
  }

  function exportDiagram() {
    const data = { version: 2, projectName: state.projectName, nodes: state.nodes, edges: state.edges, exportedAt: new Date().toISOString() };
    downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' }), `${fileSlug(state.projectName)}-diagram.json`);
    toast('Diagram JSON exported', 'success');
  }

  function fileSlug(name) {
    const slug = String(name || 'sketchstack').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
    return slug || 'sketchstack';
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function crc32(bytes) {
    if (!crc32.table) {
      crc32.table = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        crc32.table[n] = c >>> 0;
      }
    }
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) crc = crc32.table[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function concatBytes(chunks) {
    const length = chunks.reduce((total, chunk) => total + chunk.length, 0);
    const result = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; }
    return result;
  }

  // ZIP method 0 (stored) keeps the exporter dependency-free and creates standard ZIP archives.
  function createZipBlob(files) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let localOffset = 0;
    const now = new Date();
    const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | (Math.floor(now.getSeconds() / 2) & 31);
    const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);

    for (const [filename, content] of Object.entries(files)) {
      const nameBytes = encoder.encode(filename.replace(/\\/g, '/'));
      const dataBytes = encoder.encode(String(content));
      const checksum = crc32(dataBytes);
      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, checksum, true);
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      localParts.push(local, dataBytes);

      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, checksum, true);
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, localOffset, true);
      central.set(nameBytes, 46);
      centralParts.push(central);
      localOffset += local.length + dataBytes.length;
    }

    const centralDirectory = concatBytes(centralParts);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, centralParts.length, true);
    ev.setUint16(10, centralParts.length, true);
    ev.setUint32(12, centralDirectory.length, true);
    ev.setUint32(16, localOffset, true);
    ev.setUint16(20, 0, true);
    return new Blob([concatBytes([...localParts, centralDirectory, end])], { type: 'application/zip' });
  }

  function exportProjectZip() {
    if (!state.nodes.length) {
      toast('Add components and generate code before exporting the project.', 'error');
      return;
    }
    try {
      generatedFiles = generateProjectFiles();
      const blob = createZipBlob(generatedFiles);
      downloadBlob(blob, `${fileSlug(state.projectName)}-generated-project.zip`);
      activeFile = 'README.md';
      renderCodePanel();
      toast(`Project ZIP ready · ${Object.keys(generatedFiles).length} files`, 'success');
    } catch (error) {
      console.error(error);
      toast('ZIP export failed. Export the diagram JSON as a backup and try again.', 'error', 5000);
    }
  }

  function fitToContent() {
    if (!state.nodes.length) {
      state.zoom = 0.85;
      state.pan = { x: 100, y: 45 };
      applyCanvasTransform();
      return;
    }
    const minX = Math.min(...state.nodes.map((node) => node.x));
    const minY = Math.min(...state.nodes.map((node) => node.y));
    const maxX = Math.max(...state.nodes.map((node) => node.x + NODE_WIDTH));
    const maxY = Math.max(...state.nodes.map((node) => node.y + NODE_HEIGHT));
    const rect = els.canvasViewport.getBoundingClientRect();
    const contentWidth = maxX - minX + 140;
    const contentHeight = maxY - minY + 140;
    state.zoom = clamp(Math.min(rect.width / contentWidth, rect.height / contentHeight, 1.1), 0.32, 1.1);
    state.pan = {
      x: (rect.width - (maxX - minX) * state.zoom) / 2 - minX * state.zoom,
      y: (rect.height - (maxY - minY) * state.zoom) / 2 - minY * state.zoom
    };
    applyCanvasTransform();
  }

  function setZoom(nextZoom, clientX, clientY) {
    const newZoom = clamp(nextZoom, 0.3, 1.8);
    if (typeof clientX === 'number' && typeof clientY === 'number') {
      const rect = els.canvasViewport.getBoundingClientRect();
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      const worldX = (localX - state.pan.x) / state.zoom;
      const worldY = (localY - state.pan.y) / state.zoom;
      state.pan.x = localX - worldX * newZoom;
      state.pan.y = localY - worldY * newZoom;
    } else {
      const rect = els.canvasViewport.getBoundingClientRect();
      const worldX = (rect.width / 2 - state.pan.x) / state.zoom;
      const worldY = (rect.height / 2 - state.pan.y) / state.zoom;
      state.pan.x = rect.width / 2 - worldX * newZoom;
      state.pan.y = rect.height / 2 - worldY * newZoom;
    }
    state.zoom = newZoom;
    applyCanvasTransform();
  }

  function loadSample() {
    pushHistory();
    const sample = [
      { type: 'page', title: 'Dashboard', description: 'Main workspace for signed-in users.', endpoint: '/', fields: 'widgets, activity, profile', x: 390, y: 350 },
      { type: 'api', title: 'Dashboard API', description: 'Returns dashboard data to the client.', endpoint: '/api/dashboard', method: 'GET', fields: 'summary, recentItems', x: 700, y: 350 },
      { type: 'auth', title: 'Session Auth', description: 'Validates sessions and user access.', endpoint: '/api/auth/session', method: 'POST', fields: 'userId, token, expiresAt', x: 700, y: 590 },
      { type: 'service', title: 'Dashboard Service', description: 'Combines data for the dashboard view.', endpoint: 'services/dashboard', fields: 'summary, activityFeed', x: 1010, y: 350 },
      { type: 'database', title: 'Application DB', description: 'Stores users, records, and preferences.', endpoint: 'PostgreSQL', fields: 'User, Record, Preference', x: 1320, y: 350 },
      { type: 'queue', title: 'Background Jobs', description: 'Processes notifications and scheduled work.', endpoint: 'jobs.notifications', fields: 'jobId, payload, status', x: 1320, y: 590 },
      { type: 'docker', title: 'App Container', description: 'Runs the web application service.', endpoint: 'web:3000', fields: 'image, port, healthcheck', x: 1010, y: 100 }
    ];
    state.nodes = sample.map((item) => ({ ...createNode(item.type, item.x, item.y), ...item, id: uid() }));
    const byTitle = (title) => state.nodes.find((node) => node.title === title).id;
    state.edges = [
      { id: uid(), from: byTitle('Dashboard'), to: byTitle('Dashboard API') },
      { id: uid(), from: byTitle('Dashboard API'), to: byTitle('Dashboard Service') },
      { id: uid(), from: byTitle('Session Auth'), to: byTitle('Dashboard API') },
      { id: uid(), from: byTitle('Dashboard Service'), to: byTitle('Application DB') },
      { id: uid(), from: byTitle('Dashboard Service'), to: byTitle('Background Jobs') },
      { id: uid(), from: byTitle('App Container'), to: byTitle('Dashboard') }
    ];
    state.selectedId = state.nodes[0].id;
    state.projectName = 'Dashboard architecture';
    state.mode = 'select';
    generatedFiles = null;
    connectSource = null;
    render();
    fitToContent();
    saveLocal();
    toast('Sample architecture loaded', 'success');
  }

  function bindEvents() {
    els.palette.addEventListener('click', (event) => {
      const button = event.target.closest('[data-add]');
      if (button) addNode(button.dataset.add);
    });
    els.paletteSearch.addEventListener('input', () => {
      const query = els.paletteSearch.value.trim().toLowerCase();
      els.palette.querySelectorAll('.palette-item').forEach((item) => {
        item.style.display = item.textContent.toLowerCase().includes(query) ? 'flex' : 'none';
      });
      els.palette.querySelectorAll('.palette-group').forEach((group) => {
        const hasVisible = Array.from(group.querySelectorAll('.palette-item')).some((item) => item.style.display !== 'none');
        group.style.display = hasVisible ? 'block' : 'none';
      });
    });

    els.projectName.addEventListener('change', () => {
      const nextName = els.projectName.value.trim().slice(0, 64) || 'Untitled project';
      if (nextName !== state.projectName) {
        pushHistory();
        state.projectName = nextName;
        els.projectName.value = nextName;
        saveLocal();
        if (generatedFiles) generateCode();
      }
    });
    els.projectName.addEventListener('keydown', (event) => { if (event.key === 'Enter') els.projectName.blur(); });

    els.undoBtn.addEventListener('click', undo);
    els.redoBtn.addEventListener('click', redo);
    els.importBtn.addEventListener('click', () => els.importFile.click());
    els.importFile.addEventListener('change', async () => {
      const file = els.importFile.files && els.importFile.files[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const normalized = normalizeImport(parsed);
        pushHistory();
        applySnapshot(normalized);
        toast('Diagram imported successfully', 'success');
      } catch (error) {
        toast(error.message || 'Could not import this file.', 'error', 4200);
      } finally {
        els.importFile.value = '';
      }
    });
    els.exportJsonBtn.addEventListener('click', exportDiagram);
    els.generateBtn.addEventListener('click', generateCode);
    els.exportZipBtn.addEventListener('click', exportProjectZip);
    els.sampleBtn.addEventListener('click', loadSample);
    els.emptyAddBtn.addEventListener('click', () => addNode('page'));

    els.selectModeBtn.addEventListener('click', () => setMode('select'));
    els.connectModeBtn.addEventListener('click', () => setMode('connect'));
    els.fitBtn.addEventListener('click', fitToContent);
    els.zoomInBtn.addEventListener('click', () => setZoom(state.zoom + 0.1));
    els.zoomOutBtn.addEventListener('click', () => setZoom(state.zoom - 0.1));
    els.clearSelectionBtn.addEventListener('click', () => { state.selectedId = null; connectSource = null; renderCanvas(); renderInspector(); });

    els.canvasViewport.addEventListener('pointerdown', (event) => {
      const nodeElement = event.target.closest('.node-card');
      if (nodeElement && els.canvasViewport.contains(nodeElement)) {
        const id = nodeElement.dataset.nodeId;
        if (state.mode === 'connect') {
          event.preventDefault();
          connectNode(id);
          return;
        }
        if (state.mode === 'select' && !spaceDown && event.button !== 1) {
          event.preventDefault();
          const node = state.nodes.find((item) => item.id === id);
          if (!node) return;
          state.selectedId = id;
          renderInspector();
          els.nodesLayer.querySelectorAll('.node-card').forEach((el) => el.classList.toggle('selected', el.dataset.nodeId === id));
          activePointer = { type: 'node', id, startX: event.clientX, startY: event.clientY, originX: node.x, originY: node.y, element: nodeElement };
          nodeElement.classList.add('dragging');
          return;
        }
      }
      if (state.mode === 'connect') return;
      if (event.button === 1 || spaceDown || event.shiftKey) {
        event.preventDefault();
        activePointer = { type: 'pan', startX: event.clientX, startY: event.clientY, originX: state.pan.x, originY: state.pan.y };
        return;
      }
      if (state.selectedId) {
        state.selectedId = null;
        connectSource = null;
        renderCanvas();
        renderInspector();
      }
    });

    window.addEventListener('pointermove', (event) => {
      if (!activePointer) return;
      if (activePointer.type === 'node') {
        const node = state.nodes.find((item) => item.id === activePointer.id);
        if (!node) return;
        if (!activePointer.moved && (Math.abs(event.clientX - activePointer.startX) + Math.abs(event.clientY - activePointer.startY) > 2)) {
          pushHistory();
          activePointer.moved = true;
        }
        node.x = clamp(activePointer.originX + (event.clientX - activePointer.startX) / state.zoom, 0, WORLD_WIDTH - NODE_WIDTH);
        node.y = clamp(activePointer.originY + (event.clientY - activePointer.startY) / state.zoom, 0, WORLD_HEIGHT - NODE_HEIGHT);
        if (activePointer.element && activePointer.element.isConnected) {
          activePointer.element.style.left = `${node.x}px`;
          activePointer.element.style.top = `${node.y}px`;
        }
        renderEdgesOnly();
      } else if (activePointer.type === 'pan') {
        state.pan.x = activePointer.originX + event.clientX - activePointer.startX;
        state.pan.y = activePointer.originY + event.clientY - activePointer.startY;
        applyCanvasTransform();
      }
    });
    window.addEventListener('pointerup', () => {
      if (!activePointer) return;
      if (activePointer.type === 'node') {
        if (activePointer.element && activePointer.element.isConnected) activePointer.element.classList.remove('dragging');
        if (activePointer.moved) saveLocal();
      }
      activePointer = null;
    });
    els.canvasViewport.addEventListener('wheel', (event) => {
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.08 : 0.92;
      setZoom(state.zoom * factor, event.clientX, event.clientY);
    }, { passive: false });
    els.canvasViewport.addEventListener('contextmenu', (event) => event.preventDefault());

    els.inspectorContent.addEventListener('change', (event) => {
      const field = event.target.closest('[data-field]');
      if (!field) return;
      const node = state.nodes.find((item) => item.id === state.selectedId);
      if (!node) return;
      const key = field.dataset.field;
      if (!['title', 'description', 'endpoint', 'method', 'fields'].includes(key)) return;
      const nextValue = String(field.value).slice(0, key === 'title' ? 72 : key === 'description' || key === 'fields' ? 240 : 120);
      if (node[key] === nextValue) return;
      pushHistory();
      node[key] = nextValue;
      renderCanvas();
      renderInspector();
      saveLocal();
      if (generatedFiles) generateCode();
    });
    els.inspectorContent.addEventListener('click', (event) => {
      if (event.target.closest('#deleteNodeBtn')) removeSelected();
      if (event.target.closest('#duplicateNodeBtn')) duplicateSelected();
    });

    els.fileList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-file]');
      if (!button || !generatedFiles) return;
      activeFile = button.dataset.file;
      renderCodePanel();
    });
    els.copyCodeBtn.addEventListener('click', async () => {
      const text = generatedFiles && generatedFiles[activeFile];
      if (typeof text !== 'string') return;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
        else throw new Error('Clipboard API unavailable');
        toast('File copied to clipboard', 'success', 1700);
      } catch (_) {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed'; textarea.style.opacity = '0';
        document.body.appendChild(textarea); textarea.select();
        const copied = document.execCommand('copy');
        textarea.remove();
        toast(copied ? 'File copied to clipboard' : 'Clipboard access was blocked by the browser.', copied ? 'success' : 'error');
      }
    });
    els.toggleCodeBtn.addEventListener('click', () => document.body.classList.toggle('collapsed'));

    window.addEventListener('keydown', (event) => {
      const target = event.target;
      const isTyping = target && (target.matches('input,textarea,select') || target.isContentEditable);
      if (event.code === 'Space' && !isTyping) { spaceDown = true; event.preventDefault(); }
      if (isTyping) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); }
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); exportDiagram(); }
      else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); removeSelected(); }
      else if (event.key.toLowerCase() === 'v') setMode('select');
      else if (event.key.toLowerCase() === 'c') setMode('connect');
      else if (event.key === 'Escape') { setMode('select'); state.selectedId = null; render(); }
    });
    window.addEventListener('keyup', (event) => { if (event.code === 'Space') spaceDown = false; });
    window.addEventListener('blur', () => { spaceDown = false; activePointer = null; });
  }

  function renderEdgesOnly() {
    const edgeMarkup = ['<defs><marker id="edgeArrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#858ca2"></path></marker></defs>'];
    for (const edge of state.edges) {
      const from = state.nodes.find((node) => node.id === edge.from);
      const to = state.nodes.find((node) => node.id === edge.to);
      if (!from || !to) continue;
      const forward = to.x >= from.x;
      const x1 = forward ? from.x + NODE_WIDTH : from.x, y1 = from.y + NODE_HEIGHT / 2;
      const x2 = forward ? to.x : to.x + NODE_WIDTH, y2 = to.y + NODE_HEIGHT / 2;
      const bend = Math.max(55, Math.abs(x2 - x1) * 0.42);
      const direction = forward ? 1 : -1;
      edgeMarkup.push(`<path class="edge-line" d="M ${x1} ${y1} C ${x1 + direction * bend} ${y1}, ${x2 - direction * bend} ${y2}, ${x2} ${y2}"></path>`);
    }
    els.edgeLayer.innerHTML = edgeMarkup.join('');
  }

  function initialize() {
    const loaded = loadLocal();
    if (!loaded) state = defaultState();
    bindEvents();
    render();
    if (!loaded) saveLocal();
    updateHistoryButtons();
  }

  window.addEventListener('error', (event) => {
    console.error(event.error || event.message);
    toast('An unexpected error occurred. Your last autosaved diagram is kept locally.', 'error', 5000);
  });
  window.addEventListener('unhandledrejection', (event) => {
    console.error(event.reason);
    toast('A background task failed. Your diagram is still available.', 'error', 5000);
  });

  initialize();
})();
