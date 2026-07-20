// ---------- State ----------
let editor = null;
let monacoRef = null;
let currentFolder = null; // { path, name, tree }
const openTabs = []; // { id, path|null, name, content, language, modified, viewState }
let activeTabId = null;
let untitledCounter = 1;

const LANG_BY_EXT = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  ts: 'typescript', tsx: 'typescript',
  json: 'json', html: 'html', htm: 'html', css: 'css', scss: 'scss', less: 'less',
  py: 'python', java: 'java', c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp', cs: 'csharp',
  go: 'go', rs: 'rust', php: 'php', rb: 'ruby', sh: 'shell', bash: 'shell',
  yml: 'yaml', yaml: 'yaml', md: 'markdown', sql: 'sql', xml: 'xml',
  txt: 'plaintext', bat: 'bat', ps1: 'powershell', lua: 'lua', dockerfile: 'dockerfile',
};

function detectLanguage(name) {
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  return LANG_BY_EXT[ext] || 'plaintext';
}

function genId() {
  return 'tab_' + Math.random().toString(36).slice(2, 10);
}

// ---------- Monaco boot ----------
require.config({ paths: { vs: '../node_modules/monaco-editor/min/vs' } });
require(['vs/editor/editor.main'], () => {
  monacoRef = monaco;
  editor = monaco.editor.create(document.getElementById('editor-container'), {
    value: '',
    language: 'plaintext',
    theme: 'vs-dark',
    automaticLayout: true,
    fontSize: 14,
    minimap: { enabled: true },
    fontFamily: "'Cascadia Code', Consolas, 'Courier New', monospace",
  });

  editor.onDidChangeModelContent(() => {
    const tab = openTabs.find((t) => t.id === activeTabId);
    if (!tab) return;
    const content = editor.getValue();
    if (content !== tab.content) {
      tab.content = content;
      if (!tab.modified) {
        tab.modified = true;
        renderTabs();
      }
    }
  });

  editor.onDidChangeCursorPosition((e) => {
    document.getElementById('status-lang').textContent =
      (activeTabTextLanguage() || '') + `  Ln ${e.position.lineNumber}, Col ${e.position.column}`;
  });

  showEmptyState();
});

function activeTabTextLanguage() {
  const tab = openTabs.find((t) => t.id === activeTabId);
  return tab ? tab.language : '';
}

function showEmptyState() {
  document.getElementById('editor-container').style.display = 'none';
  let empty = document.getElementById('empty-state');
  if (!empty) {
    empty = document.createElement('div');
    empty.id = 'empty-state';
    empty.innerHTML = `
      <svg viewBox="0 0 24 24"><polygon points="12,2 21,7 21,17 12,22 3,17 3,7"/></svg>
      <div>Ouvre un dossier ou cree un fichier pour commencer</div>
    `;
    document.getElementById('main').insertBefore(empty, document.getElementById('editor-container'));
  }
  empty.style.display = 'flex';
  document.getElementById('status-path').textContent = 'Aucun fichier ouvert';
  document.getElementById('status-lang').textContent = '';
}

function hideEmptyState() {
  const empty = document.getElementById('empty-state');
  if (empty) empty.style.display = 'none';
  document.getElementById('editor-container').style.display = 'block';
}

// ---------- Tabs ----------
function openTab({ path, name, content, language }) {
  let tab = openTabs.find((t) => t.path && t.path === path);
  if (tab) {
    activateTab(tab.id);
    return;
  }
  tab = {
    id: genId(),
    path: path || null,
    name,
    content,
    language: language || detectLanguage(name),
    modified: false,
    model: monacoRef.editor.createModel(content, language || detectLanguage(name)),
  };
  openTabs.push(tab);
  activateTab(tab.id);
}

function activateTab(id) {
  activeTabId = id;
  const tab = openTabs.find((t) => t.id === id);
  if (!tab) return;
  hideEmptyState();
  editor.setModel(tab.model);
  document.getElementById('status-path').textContent = tab.path || tab.name;
  document.getElementById('status-lang').textContent = tab.language;
  renderTabs();
  highlightActiveFileInTree();
}

function closeTab(id) {
  const idx = openTabs.findIndex((t) => t.id === id);
  if (idx === -1) return;
  const tab = openTabs[idx];

  if (tab.modified) {
    const choice = confirm(
      `"${tab.name}" contient des modifications non enregistrees. Fermer quand meme ?`
    );
    if (!choice) return;
  }

  tab.model.dispose();
  openTabs.splice(idx, 1);

  if (activeTabId === id) {
    activeTabId = null;
    if (openTabs.length > 0) {
      activateTab(openTabs[Math.max(0, idx - 1)].id);
    } else {
      showEmptyState();
    }
  }
  renderTabs();
}

function renderTabs() {
  const bar = document.getElementById('tabbar');
  bar.innerHTML = '';
  openTabs.forEach((tab) => {
    const el = document.createElement('div');
    el.className = 'tab' + (tab.id === activeTabId ? ' active' : '') + (tab.modified ? ' modified' : '');
    el.innerHTML = `
      <span class="modified-dot"></span>
      <span class="tab-name">${escapeHtml(tab.name)}</span>
      <span class="close-btn">✕</span>
    `;
    el.addEventListener('click', (e) => {
      if (e.target.classList.contains('close-btn')) {
        closeTab(tab.id);
      } else {
        activateTab(tab.id);
      }
    });
    bar.appendChild(el);
  });
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// ---------- File tree ----------
function renderTree(container, nodes) {
  container.innerHTML = '';
  nodes.forEach((node) => container.appendChild(renderNode(node)));
}

function renderNode(node) {
  const wrapper = document.createElement('div');

  const row = document.createElement('div');
  row.className = 'tree-node ' + (node.type === 'dir' ? 'dir' : 'file');
  row.dataset.path = node.path;
  row.innerHTML = `<span class="tree-icon"></span><span>${escapeHtml(node.name)}</span>`;
  wrapper.appendChild(row);

  if (node.type === 'dir') {
    const childrenEl = document.createElement('div');
    childrenEl.className = 'tree-children';
    childrenEl.style.display = 'none';
    node.children.forEach((child) => childrenEl.appendChild(renderNode(child)));
    wrapper.appendChild(childrenEl);

    row.addEventListener('click', () => {
      childrenEl.style.display = childrenEl.style.display === 'none' ? 'block' : 'none';
    });
  } else {
    row.addEventListener('click', async () => {
      const res = await window.hexstools.readFile(node.path);
      if (!res.ok) {
        alert('Impossible d\'ouvrir ce fichier : ' + res.error);
        return;
      }
      openTab({ path: node.path, name: node.name, content: res.content });
    });
  }

  return wrapper;
}

function highlightActiveFileInTree() {
  document.querySelectorAll('.tree-node.file').forEach((el) => {
    const tab = openTabs.find((t) => t.id === activeTabId);
    el.classList.toggle('active-file', !!tab && tab.path === el.dataset.path);
  });
}

// ---------- Actions ----------
async function handleOpenFolder() {
  const result = await window.hexstools.openFolder();
  if (!result) return;
  currentFolder = result;
  document.getElementById('folder-name').textContent = result.name;
  renderTree(document.getElementById('file-tree'), result.tree);
}

function handleNewFile() {
  const name = `sans-titre-${untitledCounter++}.txt`;
  openTab({ path: null, name, content: '' });
}

async function handleSave() {
  const tab = openTabs.find((t) => t.id === activeTabId);
  if (!tab) return;

  if (!tab.path) {
    return handleSaveAs();
  }
  const res = await window.hexstools.saveFile(tab.path, tab.content);
  if (!res.ok) {
    alert('Erreur a l\'enregistrement : ' + res.error);
    return;
  }
  tab.modified = false;
  renderTabs();
}

async function handleSaveAs() {
  const tab = openTabs.find((t) => t.id === activeTabId);
  if (!tab) return;

  const res = await window.hexstools.saveFileAs(tab.content, tab.name);
  if (!res || res.error) {
    if (res && res.error) alert('Erreur a l\'enregistrement : ' + res.error);
    return;
  }
  tab.path = res.path;
  tab.name = res.name;
  tab.modified = false;
  tab.language = detectLanguage(res.name);
  monacoRef.editor.setModelLanguage(tab.model, tab.language);
  renderTabs();
  document.getElementById('status-path').textContent = tab.path;
  document.getElementById('status-lang').textContent = tab.language;
}

// ---------- Wiring ----------
document.getElementById('open-folder-btn').addEventListener('click', handleOpenFolder);

window.addEventListener('keydown', (e) => {
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && e.key.toLowerCase() === 's' && !e.shiftKey) {
    e.preventDefault();
    handleSave();
  } else if (ctrl && e.shiftKey && e.key.toLowerCase() === 's') {
    e.preventDefault();
    handleSaveAs();
  } else if (ctrl && e.key.toLowerCase() === 'n') {
    e.preventDefault();
    handleNewFile();
  } else if (ctrl && e.key.toLowerCase() === 'o') {
    e.preventDefault();
    handleOpenFolder();
  }
});

window.hexstools.onMenuAction((action) => {
  if (action === 'open-folder') handleOpenFolder();
  else if (action === 'new-file') handleNewFile();
  else if (action === 'save-file') handleSave();
  else if (action === 'save-file-as') handleSaveAs();
});
