// ── Field Matcher Engine (Skills-focused) ────────────────────
// Matches form fields against user-configured keys and fills
// with the user's skills list.

const FieldMatcher = (() => {

  /**
   * Get all text clues from a form field for matching.
   * Collects: name, id, placeholder, aria-label, associated label text, class names.
   */
  function getFieldClues(field) {
    const clues = [];
    ['name', 'id', 'placeholder', 'aria-label', 'aria-labelledby',
     'autocomplete', 'data-field', 'data-name', 'data-key',
     'data-testid', 'data-automation-id'].forEach(attr => {
      const val = field.getAttribute(attr);
      if (val) clues.push(val);
    });

    // Associated <label>
    if (field.id) {
      const label = document.querySelector(`label[for="${CSS.escape(field.id)}"]`);
      if (label) clues.push(label.textContent.trim());
    }

    // Parent label
    const parentLabel = field.closest('label');
    if (parentLabel) clues.push(parentLabel.textContent.trim());

    // Nearby label (previous sibling)
    const prev = field.previousElementSibling;
    if (prev && ['LABEL', 'SPAN', 'DIV', 'P'].includes(prev.tagName)) {
      clues.push(prev.textContent.trim());
    }

    // Class names
    if (field.className && typeof field.className === 'string') {
      clues.push(field.className);
    }

    return clues.filter(Boolean);
  }

  /**
   * Check if a field matches any of the user's configured keys.
   * Returns true if any key appears in the field's clues.
   */
  function fieldMatchesKeys(field, keys) {
    const clues = getFieldClues(field);
    const clueStr = clues.join(' ').toLowerCase();

    for (const key of keys) {
      const keyLower = key.toLowerCase();
      // Check if the key appears as a substring or word boundary
      if (clueStr.includes(keyLower)) return true;
      // Also try with common separators removed
      const normalized = clueStr.replace(/[-_\s.]/g, '');
      const keyNormalized = keyLower.replace(/[-_\s.]/g, '');
      if (normalized.includes(keyNormalized)) return true;
    }
    return false;
  }

  /**
   * Get all fillable fields in a container element.
   */
  function getFields(container) {
    return Array.from(container.querySelectorAll(
      'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="file"]):not([type="image"]):not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable="true"]'
    )).filter(f => {
      if (f.disabled || f.readOnly) return false;
      const style = window.getComputedStyle(f);
      return style.display !== 'none' && style.visibility !== 'hidden';
    });
  }

  /**
   * Set a text field's value with proper event dispatching for React/Angular/Vue.
   */
  function setTextValue(field, value) {
    if (!value && value !== 0) return false;

    if (field.getAttribute('contenteditable') === 'true') {
      field.textContent = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }

    // Native setter for React controlled components
    const nativeSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype, 'value'
    )?.set || Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype, 'value'
    )?.set;

    if (nativeSetter) {
      nativeSetter.call(field, value);
    } else {
      field.value = value;
    }

    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    field.dispatchEvent(new Event('blur', { bubbles: true }));
    return true;
  }

  /**
   * For a multi-select <select multiple>, select every option that matches a skill.
   */
  function fillMultiSelect(select, skills) {
    const options = Array.from(select.options);
    let matched = 0;

    options.forEach(opt => {
      const optText = opt.textContent.trim().toLowerCase();
      const optVal = opt.value.toLowerCase();
      const isMatch = skills.some(s => {
        const sl = s.toLowerCase();
        return optText === sl || optVal === sl ||
               optText.includes(sl) || sl.includes(optText);
      });
      if (isMatch) {
        opt.selected = true;
        matched++;
      }
    });

    if (matched > 0) {
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return matched;
  }

  /**
   * For a single <select>, cycle through skills and pick the best matching option.
   * Priority: exact match on text > exact match on value > partial match.
   */
  function fillSingleSelect(select, skills) {
    const options = Array.from(select.options);

    for (const skill of skills) {
      const sl = skill.toLowerCase();

      // Exact text match
      let match = options.find(o => o.textContent.trim().toLowerCase() === sl);
      // Exact value match
      if (!match) match = options.find(o => o.value.toLowerCase() === sl);
      // Partial: option text contains skill
      if (!match) match = options.find(o => o.textContent.trim().toLowerCase().includes(sl));
      // Partial: skill contains option text (for short option labels)
      if (!match) match = options.find(o => {
        const ot = o.textContent.trim().toLowerCase();
        return ot.length > 2 && sl.includes(ot);
      });

      if (match && match.value !== '') {
        select.value = match.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }
    }
    return false;
  }

  /**
   * Detect if a text input is likely a tag/token input (add one skill at a time)
   * vs a plain text field (paste all at once).
   * 
   * Clues: small input near an "add" button, container with existing tag chips,
   * aria role "combobox", or data attributes suggesting autocomplete behavior.
   */
  function isTagInput(field) {
    const clues = [];
    const attrs = ['role', 'aria-role', 'aria-autocomplete', 'data-testid',
                   'class', 'id', 'aria-haspopup', 'data-uxi-widget-type',
                   'data-automation-id'];
    attrs.forEach(a => {
      const v = field.getAttribute(a);
      if (v) clues.push(v.toLowerCase());
    });
    const clueStr = clues.join(' ');

    // Combobox or autocomplete roles / widget types are tag-style inputs
    if (/combobox|listbox|autocomplete|typeahead|tag.?input|chip.?input|token|selectinput/i.test(clueStr)) {
      return true;
    }

    // Explicit multi-select association (e.g. Workday data-uxi-multiselect-id)
    if (field.hasAttribute('data-uxi-multiselect-id') ||
        field.getAttribute('aria-autocomplete')) {
      return true;
    }

    // Walk up ancestors to find multi-select container patterns
    let el = field.parentElement;
    for (let depth = 0; depth < 6 && el; depth++) {
      const cn = (el.className && typeof el.className === 'string') ? el.className.toLowerCase() : '';
      if (/tag|chip|token|pill|badge|multi.?select/i.test(cn)) return true;

      // Check data attributes on ancestors
      const widgetType = el.getAttribute('data-uxi-widget-type');
      const autoId = el.getAttribute('data-automation-id');
      if (widgetType && /multiselect|taglist/i.test(widgetType)) return true;
      if (autoId && /multiselect|taglist|chipcontainer/i.test(autoId)) return true;

      el = el.parentElement;
    }

    return false;
  }

  /**
   * Find the autocomplete/suggestion dropdown associated with an input field.
   * Searches by aria attributes, then walks up the DOM looking for suggestion
   * containers using common patterns (ARIA roles, data attributes, structure).
   */
  function findDropdown(field) {
    // 1. aria-owns / aria-controls / aria-activedescendant points to a container
    for (const attr of ['aria-owns', 'aria-controls', 'aria-activedescendant']) {
      const id = field.getAttribute(attr);
      if (id) {
        const el = document.getElementById(id);
        if (el && isVisible(el)) return el;
      }
    }

    // 1b. Workday: data-uxi-multiselect-id links to dropdown via data-associated-widget
    const multiselectId = field.getAttribute('data-uxi-multiselect-id');
    if (multiselectId) {
      const associated = document.querySelector(
        `[data-associated-widget="${CSS.escape(multiselectId)}"] [role="listbox"]`
      );
      if (associated && isVisible(associated)) return associated;
    }

    // 2. Walk up from the input looking for a sibling/cousin suggestion container
    //    Check for expanded state, role attributes, or common class patterns
    let container = field.parentElement;
    for (let depth = 0; depth < 6 && container; depth++) {
      const candidates = container.querySelectorAll(
        '[role="listbox"], [role="menu"], [role="list"], [data-expanded="true"], ' +
        '[role="checkbox"][tabindex], [role="option"], [role="menuitem"]'
      );
      for (const c of candidates) {
        if (c.contains(field) || !isVisible(c)) continue;
        // If we found an interactive suggestion element directly, return its parent
        const role = c.getAttribute('role');
        if (['checkbox', 'option', 'menuitem'].includes(role)) {
          return c.parentElement || c;
        }
        return c;
      }
      container = container.parentElement;
    }

    // 3. Check for any [data-expanded="true"] wrappers around the input
    const expandedWrapper = field.closest('[data-expanded="true"]');
    if (expandedWrapper) {
      return expandedWrapper;
    }

    // 4. Broad search — visible listboxes or menus anywhere in the document
    //    (for portaled dropdowns rendered outside the input's DOM tree)
    const allContainers = document.querySelectorAll(
      '[role="listbox"], [role="menu"], [role="list"]'
    );
    for (const c of allContainers) {
      if (isVisible(c) && c.children.length > 0) return c;
    }

    return null;
  }

  /**
   * Get the first clickable suggestion inside a dropdown container.
   * Handles multiple patterns: ARIA options, checkboxes, list items, labels, etc.
   */
  function getFirstOption(dropdown) {
    // Priority order of selectors for clickable suggestions
    const selectors = [
      '[role="option"]',
      '[role="menuitem"]',
      '[role="checkbox"][tabindex]',
      'label[for]',
      'li[tabindex]',
      'li',
      '[tabindex="0"]'
    ];

    for (const sel of selectors) {
      const candidates = dropdown.querySelectorAll(sel);
      for (const el of candidates) {
        if (isVisible(el) && el.textContent.trim()) return el;
      }
    }

    // Fallback: first visible child with text
    for (const child of dropdown.children) {
      if (isVisible(child) && child.textContent.trim()) return child;
    }
    return null;
  }

  function isVisible(el) {
    return el.offsetParent !== null || el.offsetWidth > 0 || el.offsetHeight > 0;
  }

  /**
   * Simulate realistic keyboard typing into a field character-by-character.
   * Fires InputEvent with proper inputType so React/Angular/Vue typeaheads
   * actually trigger their search handlers.
   */
  function simulateTyping(field, text) {
    field.focus();
    field.dispatchEvent(new Event('focus', { bubbles: true }));

    const nativeSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype, 'value'
    )?.set;

    // Clear existing value
    if (nativeSetter) {
      nativeSetter.call(field, '');
    } else {
      field.value = '';
    }
    field.dispatchEvent(new InputEvent('input', {
      bubbles: true, inputType: 'deleteContent'
    }));

    // Type each character with proper events
    for (const char of text) {
      field.dispatchEvent(new KeyboardEvent('keydown', {
        key: char, code: `Key${char.toUpperCase()}`, bubbles: true
      }));

      // Update value one character at a time
      if (nativeSetter) {
        nativeSetter.call(field, field.value + char);
      } else {
        field.value += char;
      }

      // InputEvent is what React actually listens to for controlled inputs
      field.dispatchEvent(new InputEvent('input', {
        bubbles: true, data: char, inputType: 'insertText'
      }));

      field.dispatchEvent(new KeyboardEvent('keyup', {
        key: char, code: `Key${char.toUpperCase()}`, bubbles: true
      }));
    }
  }

  /**
   * Use a MutationObserver to wait for new suggestion nodes to appear
   * after typing. Falls back to polling findDropdown if observer finds nothing.
   */
  function waitForSuggestion(field, maxWait = 2000) {
    return new Promise(resolve => {
      let resolved = false;

      const done = (result) => {
        if (resolved) return;
        resolved = true;
        observer.disconnect();
        clearInterval(poll);
        clearTimeout(timer);
        resolve(result);
      };

      // Watch for any new DOM nodes appearing (suggestion dropdown rendering)
      const observer = new MutationObserver(() => {
        const dropdown = findDropdown(field);
        if (dropdown) {
          const option = getFirstOption(dropdown);
          if (option) done(option);
        }
      });
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-expanded', 'aria-expanded', 'class', 'style'] });

      // Also poll in case mutations fire before the content is ready
      const poll = setInterval(() => {
        const dropdown = findDropdown(field);
        if (dropdown) {
          const option = getFirstOption(dropdown);
          if (option) done(option);
        }
      }, 150);

      const timer = setTimeout(() => {
        // Final attempt
        const dropdown = findDropdown(field);
        if (dropdown) {
          const option = getFirstOption(dropdown);
          if (option) { done(option); return; }
        }
        done(null);
      }, maxWait);
    });
  }

  /**
   * For tag/combobox inputs: type each skill then press Enter to submit it.
   * Returns the number of skills successfully entered.
   */
  async function fillTagInput(field, skills) {
    let entered = 0;

    for (const skill of skills) {
      field.focus();
      await delay(50);

      simulateTyping(field, skill);
      await delay(300);

      // Press Enter to submit the typed skill
      field.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true
      }));
      field.dispatchEvent(new KeyboardEvent('keypress', {
        key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true
      }));
      field.dispatchEvent(new KeyboardEvent('keyup', {
        key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true
      }));
      await delay(300);

      entered++;
    }

    field.dispatchEvent(new Event('blur', { bubbles: true }));
    return entered;
  }

  function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Fill all matching fields in a container with the user's skills.
   * Strategy depends on field type:
   *   - <textarea> / contenteditable → comma-separated list
   *   - <select multiple> → select all matching options
   *   - <select> (single) → select best single match
   *   - <input> (tag/combobox) → enter skills one at a time with Enter key
   *   - <input> (plain text) → comma-separated list
   * 
   * Returns { filled, total, skillsAdded, skillsTotal } (async because tag inputs need delays)
   */
  async function fillSection(container, profile) {
    const fields = getFields(container);
    const keys = profile.allKeys || [];
    const skillsList = profile.skills || [];
    let filled = 0;
    let skillsAdded = 0;

    for (const field of fields) {
      if (!fieldMatchesKeys(field, keys)) continue;

      const tag = field.tagName.toLowerCase();
      const type = (field.getAttribute('type') || 'text').toLowerCase();
      let success = false;

      if (tag === 'select' && field.multiple) {
        const count = fillMultiSelect(field, skillsList);
        success = count > 0;
        if (success) skillsAdded += count;

      } else if (tag === 'select') {
        success = fillSingleSelect(field, skillsList);
        if (success) skillsAdded += 1;

      } else if (tag === 'textarea' || field.getAttribute('contenteditable') === 'true') {
        success = setTextValue(field, skillsList.join(', '));
        if (success) skillsAdded += skillsList.length;

      } else if (tag === 'input' && isTagInput(field)) {
        const count = await fillTagInput(field, skillsList);
        success = count > 0;
        if (success) skillsAdded += count;

      } else {
        success = setTextValue(field, skillsList.join(', '));
        if (success) skillsAdded += skillsList.length;
      }

      if (success) {
        filled++;
        field.style.outline = '2px solid #22c55e';
        setTimeout(() => { field.style.outline = ''; }, 2000);
      }
    }

    return { filled, total: fields.length, skillsAdded, skillsTotal: skillsList.length };
  }

  return {
    getFields,
    fillSection
  };
})();
