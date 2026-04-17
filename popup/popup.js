// ── Popup Script ─────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', init);

// ── State ────────────────────────────────────────────────────
let skills = [];

// Default field matching keys — patterns the content script uses
// to find skill fields on the page
const DEFAULT_KEYS = [
  'skills', 'skill', 'competencies', 'competency', 'expertise',
  'abilities', 'proficiency', 'proficiencies', 'qualifications',
  'technical_skills', 'technical-skills', 'technicalSkills',
  'programming', 'technologies', 'tools', 'frameworks',
  'languages', 'certifications', 'specialties', 'strengths'
];

let customKeys = [];

// ── Skills Rendering ─────────────────────────────────────────
function renderSkills() {
  const list = document.getElementById('skills-list');
  if (skills.length === 0) {
    list.innerHTML = '<div class="empty">No skills added yet</div>';
    return;
  }
  list.innerHTML = skills.map((s, i) =>
    `<span class="skill-chip">${esc(s)}<span class="remove" data-skill-idx="${i}">&times;</span></span>`
  ).join('');

  list.querySelectorAll('.remove').forEach(btn => {
    btn.addEventListener('click', () => {
      skills.splice(parseInt(btn.dataset.skillIdx), 1);
      renderSkills();
    });
  });
}

function addSkill(value) {
  const v = value.trim();
  if (!v) return;
  if (skills.some(s => s.toLowerCase() === v.toLowerCase())) return; // no dupes
  skills.push(v);
  renderSkills();
}

// ── Keys Rendering ───────────────────────────────────────────
function renderKeys() {
  const list = document.getElementById('keys-list');
  const allKeys = [...DEFAULT_KEYS.map(k => ({ key: k, isDefault: true })),
                   ...customKeys.map(k => ({ key: k, isDefault: false }))];

  list.innerHTML = allKeys.map((item, i) =>
    `<span class="key-chip${item.isDefault ? ' default' : ''}">${esc(item.key)}` +
    (item.isDefault ? '' : `<span class="remove" data-custom-idx="${i - DEFAULT_KEYS.length}">&times;</span>`) +
    `</span>`
  ).join('');

  list.querySelectorAll('.remove').forEach(btn => {
    btn.addEventListener('click', () => {
      customKeys.splice(parseInt(btn.dataset.customIdx), 1);
      renderKeys();
    });
  });
}

function addKey(value) {
  const v = value.trim().toLowerCase();
  if (!v) return;
  if (DEFAULT_KEYS.includes(v) || customKeys.includes(v)) return;
  customKeys.push(v);
  renderKeys();
}

// ── Autocomplete ─────────────────────────────────────────────
let acTimer = null;
const suggestionsEl = () => document.getElementById('skill-suggestions');

function initAutocomplete() {
  const input = document.getElementById('new-skill');
  let mouseDownOnDropdown = false;

  input.addEventListener('input', () => {
    clearTimeout(acTimer);
    const q = input.value.trim();
    if (q.length < 2) { closeSuggestions(); return; }

    acTimer = setTimeout(async () => {
      const results = await SkillsAPI.search(q);
      showSuggestions(results);
    }, 250);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addSkill(input.value);
      input.value = '';
      closeSuggestions();
    }
  });

  input.addEventListener('paste', (e) => {
    const pasted = (e.clipboardData || window.clipboardData).getData('text');
    // Split on commas, newlines, semicolons, or tabs
    const items = pasted.split(/[,;\n\t]+/).map(s => s.trim()).filter(Boolean);
    if (items.length > 1) {
      e.preventDefault();
      items.forEach(addSkill);
      input.value = '';
      closeSuggestions();
    }
  });

  // Track mousedown on dropdown to prevent blur from closing it
  document.getElementById('skill-suggestions').addEventListener('mousedown', () => {
    mouseDownOnDropdown = true;
  });

  input.addEventListener('blur', () => {
    if (mouseDownOnDropdown) {
      mouseDownOnDropdown = false;
      return; // don't close — the dropdown mousedown handler will fire
    }
    setTimeout(() => closeSuggestions(), 150);
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.add-input-wrap')) closeSuggestions();
  });
}

function showSuggestions(items) {
  const el = suggestionsEl();
  if (!items || items.length === 0) { closeSuggestions(); return; }

  el.innerHTML = items.map(item =>
    `<div class="ac-option">${esc(item.label)}` +
    (item.category ? `<span class="ac-category">${esc(item.category)}</span>` : '') +
    `</div>`
  ).join('');

  el.classList.add('open');

  el.querySelectorAll('.ac-option').forEach((opt, i) => {
    opt.addEventListener('mousedown', (e) => {
      e.preventDefault();
      addSkill(items[i].label);
      document.getElementById('new-skill').value = '';
      closeSuggestions();
    });
  });
}

function closeSuggestions() {
  suggestionsEl().classList.remove('open');
  suggestionsEl().innerHTML = '';
}

// ── Save / Load ──────────────────────────────────────────────
function save() {
  const data = {
    skills,
    customKeys,
    allKeys: [...DEFAULT_KEYS, ...customKeys]
  };
  chrome.storage.local.set({ profile: data }, () => {
    showStatus('Saved!', 'success');
  });
}

function load() {
  chrome.storage.local.get('profile', (data) => {
    if (!data.profile) return;
    if (data.profile.skills) skills = data.profile.skills;
    if (data.profile.customKeys) customKeys = data.profile.customKeys;
    renderSkills();
    renderKeys();
  });
}

function showStatus(msg, type) {
  const el = document.getElementById('status');
  el.textContent = msg;
  el.className = 'status ' + type;
  setTimeout(() => { el.textContent = ''; el.className = 'status'; }, 2500);
}

// ── Fill Mode ────────────────────────────────────────────────
async function activateFillMode() {
  // Save first
  save();

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) { showStatus('No active tab found', 'error'); return; }

  chrome.tabs.sendMessage(tab.id, { action: 'toggleFillMode' }, (response) => {
    if (chrome.runtime.lastError) {
      showStatus('Cannot connect to page. Reload and try again.', 'error');
      return;
    }
    const btn = document.getElementById('fill-btn');
    if (response && response.active) {
      showStatus('Fill mode ON — hover & click a section', 'success');
      btn.textContent = 'Deactivate Fill Mode';
      btn.classList.add('active');
    } else {
      showStatus('Fill mode OFF', 'success');
      btn.textContent = 'Activate Fill Mode';
      btn.classList.remove('active');
    }
  });
}

// ── Init ─────────────────────────────────────────────────────
function init() {
  load();
  renderSkills();
  renderKeys();
  initAutocomplete();

  document.getElementById('add-skill-btn').addEventListener('click', () => {
    const input = document.getElementById('new-skill');
    addSkill(input.value);
    input.value = '';
    closeSuggestions();
  });

  document.getElementById('add-key-btn').addEventListener('click', () => {
    const input = document.getElementById('new-key');
    addKey(input.value);
    input.value = '';
  });

  document.getElementById('new-key').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addKey(e.target.value);
      e.target.value = '';
    }
  });

  document.getElementById('save-btn').addEventListener('click', save);
  document.getElementById('fill-btn').addEventListener('click', activateFillMode);

  // Check fill mode status on current tab
  chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
    if (!tab) return;
    chrome.tabs.sendMessage(tab.id, { action: 'getStatus' }, (response) => {
      if (chrome.runtime.lastError) return;
      if (response && response.active) {
        document.getElementById('fill-btn').textContent = 'Deactivate Fill Mode';
        document.getElementById('fill-btn').classList.add('active');
      }
    });
  });
}

// ── Util ─────────────────────────────────────────────────────
function esc(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
