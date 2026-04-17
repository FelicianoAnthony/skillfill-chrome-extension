// ── Content Script: Hover-to-Fill ─────────────────────────────

(() => {
  let fillModeActive = false;
  let hoveredElement = null;
  let selectedSection = null;
  let overlay = null;
  let tooltip = null;

  // ── Overlay & Tooltip ──────────────────────────────────────
  function createOverlay() {
    overlay = document.createElement('div');
    overlay.id = 'appfiller-overlay';
    document.body.appendChild(overlay);

    tooltip = document.createElement('div');
    tooltip.id = 'appfiller-tooltip';
    document.body.appendChild(tooltip);
  }

  function removeOverlay() {
    if (overlay) { overlay.remove(); overlay = null; }
    if (tooltip) { tooltip.remove(); tooltip = null; }
  }

  function positionOverlay(el) {
    if (!overlay || !el) return;
    const rect = el.getBoundingClientRect();
    overlay.style.top = (rect.top + window.scrollY) + 'px';
    overlay.style.left = (rect.left + window.scrollX) + 'px';
    overlay.style.width = rect.width + 'px';
    overlay.style.height = rect.height + 'px';
    overlay.style.display = 'block';

    // Count fillable fields
    const fields = FieldMatcher.getFields(el);

    tooltip.textContent = `${fields.length} field${fields.length !== 1 ? 's' : ''} detected — click to fill`;
    tooltip.style.top = (rect.top + window.scrollY - 32) + 'px';
    tooltip.style.left = (rect.left + window.scrollX) + 'px';
    tooltip.style.display = fields.length > 0 ? 'block' : 'none';
  }

  function hideOverlay() {
    if (overlay) overlay.style.display = 'none';
    if (tooltip) tooltip.style.display = 'none';
  }

  // ── Find best section container ────────────────────────────
  // Walk up from the hovered element to find a meaningful section
  // (something that contains form fields).
  function findSection(el) {
    let current = el;
    let best = null;
    let bestFieldCount = 0;
    const maxDepth = 15;
    let depth = 0;

    while (current && current !== document.body && depth < maxDepth) {
      const fields = FieldMatcher.getFields(current);
      if (fields.length > 0) {
        // Prefer the smallest container that still has fields
        // but stop growing once we hit a major section boundary
        if (best === null || fields.length > bestFieldCount) {
          best = current;
          bestFieldCount = fields.length;
        }

        // Check if this looks like a section boundary
        const tag = current.tagName.toLowerCase();
        if (['section', 'form', 'fieldset', 'article'].includes(tag) ||
            current.getAttribute('role') === 'group' ||
            current.getAttribute('role') === 'region') {
          return current;
        }
      }
      current = current.parentElement;
      depth++;
    }

    return best || el;
  }

  // ── Event Handlers ─────────────────────────────────────────
  function onMouseMove(e) {
    if (!fillModeActive) return;

    // Ignore our own UI elements
    if (e.target.id && e.target.id.startsWith('appfiller-')) return;

    const section = findSection(e.target);
    if (section !== hoveredElement) {
      hoveredElement = section;
      positionOverlay(section);
    }
  }

  function onClick(e) {
    if (!fillModeActive) return;
    if (e.target.id && e.target.id.startsWith('appfiller-')) return;

    e.preventDefault();
    e.stopPropagation();

    const section = findSection(e.target);
    if (!section) return;

    selectedSection = section;
    fillSelectedSection();
  }

  function onKeyDown(e) {
    if (e.key === 'Escape' && fillModeActive) {
      deactivate();
    }
  }

  // ── Fill the selected section ──────────────────────────────
  async function fillSelectedSection() {
    if (!selectedSection) return;

    chrome.storage.local.get('profile', async (data) => {
      if (!data.profile || !data.profile.skills || data.profile.skills.length === 0) {
        showNotification('No skills saved. Open the extension popup and add your skills first.', 'error');
        return;
      }

      const result = await FieldMatcher.fillSection(selectedSection, data.profile);
      if (result.filled > 0) {
        const allAdded = result.skillsAdded >= result.skillsTotal;
        const type = allAdded ? 'success' : 'warning';
        const msg = `Added ${result.skillsAdded} of ${result.skillsTotal} skills to ${result.filled} field${result.filled !== 1 ? 's' : ''}`;
        showNotification(msg, type);
        selectedSection.style.transition = 'outline 0.3s';
        selectedSection.style.outline = allAdded ? '3px solid #22c55e' : '3px solid #d97706';
        setTimeout(() => { selectedSection.style.outline = ''; }, 2000);
      } else {
        showNotification(`No matching fields found (${result.total} fields in section)`, 'error');
      }
    });
  }

  // ── Notification ───────────────────────────────────────────
  function showNotification(msg, type) {
    const existing = document.getElementById('appfiller-notification');
    if (existing) existing.remove();

    const notif = document.createElement('div');
    notif.id = 'appfiller-notification';
    notif.className = 'appfiller-notif-' + type;
    notif.textContent = msg;
    document.body.appendChild(notif);

    setTimeout(() => { notif.remove(); }, 3000);
  }

  // ── Activate / Deactivate ──────────────────────────────────
  function activate() {
    if (fillModeActive) return;
    fillModeActive = true;
    createOverlay();
    document.addEventListener('mousemove', onMouseMove, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.body.classList.add('appfiller-active');
    showNotification('Fill mode active — hover over a section and click to fill. Press ESC to cancel.', 'info');
  }

  function deactivate() {
    fillModeActive = false;
    hoveredElement = null;
    selectedSection = null;
    removeOverlay();
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKeyDown, true);
    document.body.classList.remove('appfiller-active');
    showNotification('Fill mode deactivated', 'info');
  }

  // ── Message Listener ───────────────────────────────────────
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.action === 'toggleFillMode') {
      if (fillModeActive) {
        deactivate();
        sendResponse({ active: false });
      } else {
        activate();
        sendResponse({ active: true });
      }
    } else if (msg.action === 'getStatus') {
      sendResponse({ active: fillModeActive });
    }
    return true;
  });

})();
