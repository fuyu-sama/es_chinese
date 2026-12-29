import {
  isPlausibleCardName,
  normalizeName,
  replacePreservingWhitespace,
  safeError,
} from '../util.js';
import {
  splitAbilitySymbols,
  translateAbilitySegments,
  translateAbilityText,
  translatePromptCardName,
  translatePromptTemplate,
  translatePromptText,
} from './ability-text.js';
import { directNameTextNode, extractImageName } from './extract.js';
import { translatedLabel } from './records.js';
import {
  ABILITY_MENU_DESCRIPTION_SELECTOR,
  ABILITY_MENU_ROW_SELECTOR,
  ABILITY_MENU_SELECTOR,
  ABILITY_TOOLTIP_SELECTOR,
  CARD_IMAGE_SELECTOR,
  QUESTION_BODY_SELECTOR,
  QUESTION_PANEL_SELECTOR,
  QUESTION_SURFACE_BODY_SELECTOR,
  QUESTION_SURFACE_NAME_SELECTOR,
  QUESTION_SURFACE_SELECTOR,
  QUESTION_SURFACE_TITLE_SELECTOR,
  PROMPT_SHELL_BODY_SELECTOR,
  PROMPT_SHELL_SELECTOR,
  QUESTION_SOURCE_SELECTOR,
  PROMPT_SHELL_TITLE_SELECTOR,
  QUESTION_TITLE_SELECTOR,
  STACK_ABILITY_BODY_SELECTOR,
  STACK_INLINE_SELECTOR,
  STACK_SPELL_DESCRIPTION_SELECTOR,
} from './selectors.js';

function cleanDisplayName(value) {
  const name = String(value ?? '').replace(/\s+/g, ' ').trim();
  return isPlausibleCardName(name) ? name : null;
}

function abilityNameElement(root) {
  const header = root?.firstElementChild;
  const nameElement = header?.firstElementChild;
  return nameElement?.tagName === 'SPAN' ? nameElement : null;
}

function promptNameElement(root) {
  const title = root.querySelector(QUESTION_SURFACE_TITLE_SELECTOR);
  if (!title) return null;
  for (const child of title.children) {
    if (child.tagName === 'BUTTON' || child.getAttribute('role') === 'button') return child;
  }
  return title;
}

function abilityMenuSourceName(root) {
  const label = String(root.getAttribute('aria-label') ?? '').trim();
  const match = /^Abilities for\s+(.+)$/i.exec(label);
  return match ? match[1].trim() : '';
}

function abilityLineKey(value) {
  return String(value ?? '')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function collectTooltipText(body) {
  const entries = [];
  const visit = (parent) => {
    for (const child of parent.childNodes) {
      if (child.nodeType === 3) {
        entries.push({ kind: 'text', node: child, original: child.nodeValue ?? '' });
        continue;
      }
      if (child.nodeType !== 1) continue;
      if (
        child.tagName === 'SVG'
        || child.tagName === 'SCRIPT'
        || child.tagName === 'STYLE'
        || child.getAttribute('aria-hidden') === 'true'
      ) continue;
      if (child.tagName === 'IMG') {
        entries.push({ kind: 'symbol', node: child, token: imageToken(child) });
        continue;
      }
      visit(child);
    }
  };
  visit(body);
  if (entries.length === 0) return null;
  if (!entries.some((entry) => entry.kind !== 'text' || (entry.node.nodeValue ?? '').trim() !== '')) {
    return null;
  }
  return { entries, text: entriesText(entries, true) };
}

function imageToken(image) {
  return image.getAttribute('alt') || image.getAttribute('title') || '';
}

const PROMPT_INLINE_TAGS = new Set([
  'SPAN', 'BUTTON', 'STRONG', 'EM', 'B', 'I', 'S', 'MARK', 'SMALL', 'ABBR',
]);

/**
 * Collect a prompt body that may contain card-name buttons. The buttons stay
 * in the DOM; their text nodes are tracked separately so the card name can be
 * translated without flattening the rest of the sentence into the link.
 */
function collectPromptBody(body) {
  const entries = [];
  let valid = true;
  const visit = (parent, nameElement) => {
    for (const child of parent.childNodes) {
      if (child.nodeType === 3) {
        entries.push({
          kind: nameElement ? 'name' : 'text',
          node: child,
          original: child.nodeValue ?? '',
          nameElement,
        });
        continue;
      }
      if (child.nodeType === 1 && child.tagName === 'IMG') {
        entries.push({ kind: 'symbol', node: child, token: imageToken(child) });
        continue;
      }
      if (child.nodeType !== 1) {
        valid = false;
        continue;
      }
      const isName = child.matches(`${QUESTION_SURFACE_NAME_SELECTOR}, .gl-card-name`);
      if (isName || PROMPT_INLINE_TAGS.has(child.tagName)) {
        if (!child.hasChildNodes()) {
          const slot = child.ownerDocument.createTextNode('');
          child.appendChild(slot);
          entries.push({
            kind: isName ? 'name' : nameElement ? 'name' : 'text',
            node: slot,
            original: '',
            nameElement: isName ? child : nameElement,
          });
          continue;
        }
        visit(child, isName ? child : nameElement);
        continue;
      }
      valid = false;
    }
  };
  visit(body, null);
  if (!valid || entries.length === 0) return null;
  return { entries, text: entriesText(entries, true) };
}

function splitPromptEntries(entries) {
  const groups = [];
  const gaps = [[]];
  for (const entry of entries) {
    if (entry.kind !== 'name') {
      gaps[gaps.length - 1].push(entry);
      continue;
    }
    let group = groups[groups.length - 1];
    if (!group || group.element !== entry.nameElement) {
      group = { element: entry.nameElement, entries: [] };
      groups.push(group);
      gaps.push([]);
    }
    group.entries.push(entry);
  }
  return { groups, gaps };
}

function splitPromptSegments(segments) {
  const gaps = [''];
  let nameCount = 0;
  for (const segment of segments ?? []) {
    if (segment.type === 'name') {
      nameCount += 1;
      gaps.push('');
    } else {
      gaps[gaps.length - 1] += segment.text ?? '';
    }
  }
  return { gaps, nameCount };
}

function planPromptSegments(entries, segments) {
  const { groups, gaps } = splitPromptEntries(entries);
  const split = splitPromptSegments(segments);
  if (split.nameCount !== groups.length || split.gaps.length !== gaps.length) return null;
  const updates = [];
  for (let index = 0; index < gaps.length; index += 1) {
    const plan = planBodyUpdate(gaps[index], split.gaps[index]);
    if (!plan) return null;
    updates.push(...plan);
  }
  return updates;
}

function collectBody(body) {
  const preview = body.getAttribute('data-testid') === 'ability-preview-body';
  const entries = [];
  let text = '';
  for (const child of body.childNodes) {
    if (child.nodeType === 3) {
      entries.push({ kind: 'text', node: child, original: child.nodeValue ?? '' });
      text += child.nodeValue ?? '';
      continue;
    }
    if (child.nodeType === 1 && child.tagName === 'IMG') {
      const token = imageToken(child);
      entries.push({ kind: 'symbol', node: child, token });
      text += token;
      continue;
    }
    // The preview appends target details in a trailing block. They are not
    // part of the ability description and are translated separately later.
    if (preview && child.nodeType === 1 && child.tagName === 'DIV') continue;
    return null;
  }
  return { entries, text };
}

function sameEntries(left, right) {
  if (!left || !right || left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index].kind !== right[index].kind || left[index].node !== right[index].node) {
      return false;
    }
  }
  return true;
}

function inlineText(entries) {
  let text = '';
  for (const entry of entries ?? []) {
    if (entry.kind === 'symbol') text += entry.token;
    else text += entry.node.nodeValue ?? '';
  }
  return text;
}

function entriesText(entries, original = false) {
  let text = '';
  for (const entry of entries ?? []) {
    if (entry.kind === 'symbol') text += entry.token;
    else text += original ? entry.original ?? '' : entry.node.nodeValue ?? '';
  }
  return text;
}

/** True when every text node still holds either its source or our value. */
function entriesIntact(entries, applied) {
  for (const entry of entries ?? []) {
    if (entry.kind === 'symbol') continue;
    const current = entry.node.nodeValue ?? '';
    if (current === (entry.original ?? '')) continue;
    if (applied?.has(entry.node) && current === applied.get(entry.node)) continue;
    return false;
  }
  return true;
}

function planBodyUpdate(entries, translated) {
  const { segments, tokens } = splitAbilitySymbols(translated);
  const originalTokens = entries
    .filter((entry) => entry.kind === 'symbol')
    .map((entry) => entry.token);
  if (
    tokens.length !== originalTokens.length
    || tokens.some((token, index) => token !== originalTokens[index])
  ) {
    return null;
  }

  const groups = [[]];
  for (const entry of entries) {
    if (entry.kind === 'symbol') groups.push([]);
    else groups[groups.length - 1].push(entry.node);
  }
  if (groups.length !== segments.length) return null;

  const plan = [];
  for (let index = 0; index < groups.length; index += 1) {
    const nodes = groups[index];
    const segment = segments[index];
    if (nodes.length === 0) {
      if (segment.trim() !== '') return null;
      continue;
    }
    plan.push({ node: nodes[0], value: segment });
    for (let rest = 1; rest < nodes.length; rest += 1) {
      plan.push({ node: nodes[rest], value: '' });
    }
  }
  return plan;
}

function promptSegmentsText(segments, name) {
  return segments.map((segment) => (
    segment.type === 'name' ? name : segment.text ?? ''
  )).join('');
}

function prefixNameSegments(count, rule) {
  const segments = [];
  for (let index = 0; index < count; index += 1) {
    if (index > 0) segments.push({ type: 'text', text: '、' });
    segments.push({ type: 'name' });
  }
  segments.push({ type: 'text', text: `：${rule}` });
  return segments;
}

function cleanTargetText(value) {
  return String(value ?? '')
    .replace(/^[\s→]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Translate stack ability names and Forge-generated ability descriptions in
 * place. Only text nodes are changed: the site's mana-symbol images and React
 * element references stay intact, and the original text can be restored.
 */
export class StackLocalizer {
  constructor({
    catalog,
    document,
    window,
    translateNames = true,
    translateText = true,
  }) {
    this.catalog = catalog;
    this.document = document;
    this.window = window;
    this.translateNames = Boolean(translateNames);
    this.translateText = Boolean(translateText);
    this.started = false;
    this.epoch = 0;
    this.observer = null;
    this.bindings = new Map();
    this.resolved = new Map();
    this.inflight = new Map();
    this.pendingRoots = new Set();
    this.scheduled = false;
    this.timer = null;
    this.timerKind = null;
  }

  start() {
    if (this.started) return;
    const root = this.document.body;
    if (!root) return;
    this.started = true;
    this.epoch += 1;
    this.observer = new this.window.MutationObserver((records) => this.#observe(records));
    this.observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    this.scan(root);
  }

  stop() {
    if (!this.started) return;
    this.started = false;
    this.epoch += 1;
    this.observer?.disconnect();
    this.observer = null;
    this.#cancelScheduled();
    this.pendingRoots.clear();
    this.#restoreAll();
    this.bindings.clear();
    this.resolved.clear();
    this.inflight.clear();
  }

  scan(root = this.document.body) {
    if (!this.started || !root) return;
    this.#queueRoots(root);
    this.#scheduleFlush();
  }

  flush() {
    this.#cancelScheduled();
    const roots = [...this.pendingRoots];
    this.pendingRoots.clear();
    for (const root of roots) {
      if (root.isConnected) this.#processRoot(root);
      else this.bindings.delete(root);
    }
    for (const root of this.bindings.keys()) {
      if (!root.isConnected) this.bindings.delete(root);
    }
  }

  refresh() {
    if (!this.started) return;
    this.epoch += 1;
    this.resolved.clear();
    this.inflight.clear();
    this.#restoreAll();
    this.scan(this.document.body);
  }

  setTranslateNames(value) {
    const enabled = Boolean(value);
    if (this.translateNames === enabled) return;
    this.translateNames = enabled;
    if (!enabled) {
      for (const binding of this.bindings.values()) {
        this.#restoreName(binding);
        this.#restoreBodyNames(binding);
      }
      return;
    }
    if (!this.started) return;
    for (const binding of this.bindings.values()) this.#ensureValue(binding);
  }

  setTranslateText(value) {
    const enabled = Boolean(value);
    if (this.translateText === enabled) return;
    this.translateText = enabled;
    if (!enabled) {
      for (const binding of this.bindings.values()) this.#restoreBodyText(binding);
      return;
    }
    if (!this.started) return;
    for (const binding of this.bindings.values()) this.#ensureValue(binding);
  }

  #restoreAll() {
    for (const binding of this.bindings.values()) {
      this.#restoreName(binding);
      this.#restoreBody(binding);
    }
  }

  #restoreName(binding) {
    if (!binding.nameNode || binding.nameAppliedText === null) return;
    if (binding.nameNode.nodeValue === binding.nameAppliedText) {
      binding.nameNode.nodeValue = binding.nameOriginalText;
    }
    binding.nameAppliedText = null;
  }

  #restoreBody(binding) {
    this.#restoreBodyText(binding);
    this.#restoreBodyNames(binding);
  }

  #restoreBodyText(binding) {
    if (binding.abilityMenu) {
      for (const state of binding.rows?.values() ?? []) this.#restoreMenuRow(state);
      return;
    }
    for (const state of binding.sourceStates?.values() ?? []) this.#restoreSourceState(state);
    this.#restoreBodyEntries(binding, (entry) => entry.kind !== 'name');
    if (
      binding.titleOriginal !== null
      && binding.body
      && binding.body.getAttribute('title') === binding.titleApplied
    ) {
      binding.body.setAttribute('title', binding.titleOriginal);
    }
    binding.titleApplied = null;
  }

  #restoreBodyNames(binding) {
    this.#restoreBodyEntries(binding, (entry) => entry.kind === 'name');
  }

  #restoreBodyEntries(binding, matches) {
    if (!binding.bodyEntries || !binding.bodyApplied) return;
    for (const entry of binding.bodyEntries) {
      if (entry.kind === 'symbol' || !matches(entry)) continue;
      const applied = binding.bodyApplied.get(entry.node);
      if (applied !== undefined && entry.node.nodeValue === applied) {
        entry.node.nodeValue = entry.original;
      }
      binding.bodyApplied.delete(entry.node);
    }
    binding.bodyAppliedRendered = inlineText(binding.bodyEntries);
  }

  #processRoot(root) {
    const spellDescription = root.matches(STACK_SPELL_DESCRIPTION_SELECTOR);
    const questionPanel = root.matches(QUESTION_PANEL_SELECTOR);
    const questionSurface = root.matches(QUESTION_SURFACE_SELECTOR);
    const promptShell = root.matches(PROMPT_SHELL_SELECTOR);
    const abilityMenu = root.matches(ABILITY_MENU_SELECTOR);
    const abilityTooltip = root.matches(ABILITY_TOOLTIP_SELECTOR);
    let binding = this.bindings.get(root);
    if (!binding) {
      binding = {
        root,
        spellDescription,
        questionPanel,
        questionSurface,
        promptShell,
        abilityMenu,
        abilityTooltip,
      };
      this.bindings.set(root, binding);
    }
    if (abilityTooltip) {
      this.#processAbilityTooltip(binding, root);
      return;
    }
    if (abilityMenu) {
      this.#processAbilityMenu(binding, root);
      return;
    }
    if (spellDescription) this.#syncSpellName(binding, root);
    else this.#syncName(binding, root);
    this.#syncBody(binding, root);
    this.#syncSources(binding, root);
    this.#ensureValue(binding);
  }

  #processAbilityMenu(binding, root) {
    const sourceName = abilityMenuSourceName(root);
    if (binding.nameOriginalName !== sourceName) {
      for (const state of binding.rows?.values() ?? []) this.#restoreMenuRow(state);
      binding.nameOriginalName = sourceName;
      binding.key = sourceName ? normalizeName(sourceName) : null;
      binding.rows = new Map();
    }
    const rows = binding.rows ?? new Map();
    binding.rows = rows;
    const seen = new Set();
    for (const row of root.querySelectorAll(ABILITY_MENU_ROW_SELECTOR)) {
      const body = row.querySelector(ABILITY_MENU_DESCRIPTION_SELECTOR);
      if (!body || seen.has(body)) continue;
      seen.add(body);
      let state = rows.get(body);
      if (!state) {
        const collected = collectBody(body);
        if (!collected) continue;
        state = {
          body,
          entries: collected.entries,
          originalText: collected.text,
          applied: null,
        };
        rows.set(body, state);
        continue;
      }
      if (!entriesIntact(state.entries, state.applied)) {
        this.#restoreMenuRow(state);
        const refreshed = collectBody(body);
        if (!refreshed) continue;
        state.entries = refreshed.entries;
        state.originalText = refreshed.text;
      }
    }
    for (const body of rows.keys()) {
      if (!body.isConnected || !seen.has(body)) rows.delete(body);
    }
    this.#ensureValue(binding);
  }

  #restoreMenuRow(state) {
    if (!state?.applied) return;
    for (const entry of state.entries ?? []) {
      if (entry.kind === 'symbol') continue;
      const applied = state.applied.get(entry.node);
      if (applied !== undefined && entry.node.nodeValue === applied) {
        entry.node.nodeValue = entry.original;
      }
    }
    state.applied = null;
  }

  #processAbilityTooltip(binding, root) {
    const collected = collectTooltipText(root);
    if (!collected) {
      binding.body = null;
      binding.bodyEntries = null;
      binding.bodyApplied = null;
      binding.bodyAppliedRendered = null;
      return;
    }
    binding.body = root;
    binding.titleOriginal = null;
    binding.titleApplied = null;
    if (binding.body !== root || !sameEntries(binding.bodyEntries, collected.entries)) {
      binding.bodyEntries = collected.entries;
      binding.bodyApplied = null;
      binding.bodyAppliedRendered = null;
    } else if (!entriesIntact(binding.bodyEntries, binding.bodyApplied)) {
      this.#restoreBody(binding);
      const refreshed = collectTooltipText(root);
      binding.bodyEntries = refreshed?.entries ?? collected.entries;
      binding.bodyApplied = null;
      binding.bodyAppliedRendered = null;
    }
    this.#applyAbilityTooltip(binding);
  }

  #applyAbilityTooltip(binding) {
    if (!binding.body || !binding.bodyEntries) return;
    if (!this.translateText) {
      this.#restoreBody(binding);
      return;
    }
    if (!entriesIntact(binding.bodyEntries, binding.bodyApplied)) return;
    const original = entriesText(binding.bodyEntries, true);
    const translated = this.#abilityTooltipTranslation(original);
    const plan = translated ? planBodyUpdate(binding.bodyEntries, translated) : null;
    if (!plan) {
      this.#restoreBody(binding);
      return;
    }
    for (const { node, value: next } of plan) {
      if (node.nodeValue !== next) node.nodeValue = next;
    }
    binding.bodyApplied = new Map(plan.map(({ node, value: next }) => [node, next]));
    binding.bodyAppliedRendered = inlineText(binding.bodyEntries);
  }

  #abilityTooltipTranslation(original) {
    const wanted = abilityLineKey(original);
    if (!wanted) return null;
    const translations = new Set();
    for (const binding of this.bindings.values()) {
      if (!binding.abilityMenu || !binding.rows) continue;
      const value = this.resolved.get(binding.key);
      if (!value || value.status !== 'ok') continue;
      const faces = value.faceIndex === null || value.faceIndex === undefined
        ? value.record.faces ?? []
        : [value.record.faces[value.faceIndex]].filter(Boolean);
      const lines = new Set();
      for (const state of binding.rows.values()) {
        const rowKey = abilityLineKey(state.originalText);
        if (!rowKey) continue;
        if (rowKey === wanted) lines.add(state.originalText);
        for (const face of faces) {
          for (const rawLine of String(face.enText ?? '').split(/\r?\n/)) {
            const line = rawLine.trim();
            if (!line) continue;
            const colon = line.search(/[:：]/);
            const detail = colon >= 0 ? line.slice(colon + 1) : line;
            if (abilityLineKey(detail) === rowKey) lines.add(line);
          }
        }
      }
      for (const line of lines) {
        if (abilityLineKey(line) !== wanted) continue;
        const translated = translateAbilityText(value, line, {
          sourceName: binding.nameOriginalName ?? '',
        });
        if (translated) translations.add(translated);
      }
    }
    return translations.size === 1 ? [...translations][0] : null;
  }

  #rescanAbilityTooltips() {
    for (const tooltip of this.document.querySelectorAll(ABILITY_TOOLTIP_SELECTOR)) {
      this.pendingRoots.add(tooltip);
    }
    if (this.pendingRoots.size > 0) this.#scheduleFlush();
  }

  #applyAbilityMenu(binding, value) {
    if (!binding.rows) return;
    if (!this.translateText) {
      for (const state of binding.rows.values()) this.#restoreMenuRow(state);
      return;
    }
    for (const state of binding.rows.values()) {
      if (!state.body.isConnected) continue;
      if (!entriesIntact(state.entries, state.applied)) continue;
      const translated = value?.status === 'ok'
        ? translateAbilityText(value, state.originalText, {
          sourceName: binding.nameOriginalName ?? '',
        })
        : null;
      if (!translated) {
        this.#restoreMenuRow(state);
        continue;
      }
      const plan = planBodyUpdate(state.entries, translated);
      if (!plan) {
        this.#restoreMenuRow(state);
        continue;
      }
      for (const { node, value: next } of plan) {
        if (node.nodeValue !== next) node.nodeValue = next;
      }
      state.applied = new Map(plan.map(({ node, value: next }) => [node, next]));
    }
    this.#rescanAbilityTooltips();
  }

  #syncSources(binding, root) {
    if (!binding.questionSurface && !binding.promptShell) return;
    const states = binding.sourceStates ?? new Map();
    binding.sourceStates = states;
    const seen = new Set();
    for (const element of root.querySelectorAll(QUESTION_SOURCE_SELECTOR)) {
      if (seen.has(element)) continue;
      seen.add(element);
      let state = states.get(element);
      if (!state) {
        const collected = collectPromptBody(element);
        if (!collected) continue;
        state = {
          body: element,
          entries: collected.entries,
          originalText: collected.text,
          applied: null,
        };
        states.set(element, state);
        continue;
      }
      if (!entriesIntact(state.entries, state.applied)) {
        this.#restoreSourceState(state);
        const refreshed = collectPromptBody(element);
        if (!refreshed) continue;
        state.entries = refreshed.entries;
        state.originalText = refreshed.text;
      }
    }
    for (const element of states.keys()) {
      if (!element.isConnected || !seen.has(element)) states.delete(element);
    }
  }

  #restoreSourceState(state) {
    if (!state?.applied) return;
    for (const entry of state.entries ?? []) {
      if (entry.kind === 'symbol') continue;
      const applied = state.applied.get(entry.node);
      if (applied !== undefined && entry.node.nodeValue === applied) {
        entry.node.nodeValue = entry.original;
      }
    }
    state.applied = null;
  }

  #applySources(binding, value) {
    if (!binding.sourceStates) return;
    if (!this.translateText || value?.status !== 'ok') {
      for (const state of binding.sourceStates.values()) this.#restoreSourceState(state);
      return;
    }
    const sourceName = binding.nameOriginalName ?? '';
    for (const state of binding.sourceStates.values()) {
      if (!state.body.isConnected) continue;
      if (!entriesIntact(state.entries, state.applied)) continue;
      const original = entriesText(state.entries, true) || state.originalText;
      const translated = translatePromptText(value, original, { sourceName })
        ?? translateAbilityText(value, original, { sourceName });
      const plan = translated ? planBodyUpdate(state.entries, translated) : null;
      if (!plan) {
        this.#restoreSourceState(state);
        continue;
      }
      for (const { node, value: next } of plan) {
        if (node.nodeValue !== next) node.nodeValue = next;
      }
      state.applied = new Map(plan.map(({ node, value: next }) => [node, next]));
    }
  }

  #syncSpellName(binding, root) {
    const tile = root.closest('[data-stack-item-id]') ?? root;
    const image = tile.querySelector(CARD_IMAGE_SELECTOR);
    const sourceName = image ? extractImageName(image, this.document.baseURI) : null;
    if (binding.spellSourceName === sourceName) return;
    binding.spellSourceName = sourceName;
    binding.nameElement = null;
    binding.nameNode = null;
    binding.nameOriginalText = null;
    binding.nameAppliedText = null;
    binding.nameOriginalName = sourceName;
    binding.key = sourceName ? normalizeName(sourceName) : null;
  }

  #syncName(binding, root) {
    const nameElement = binding.questionPanel
      ? root.querySelector(QUESTION_TITLE_SELECTOR)
      : binding.questionSurface
        ? promptNameElement(root)
        : binding.promptShell
          ? root.querySelector(PROMPT_SHELL_TITLE_SELECTOR)
          : abilityNameElement(root);
    const nameNode = nameElement ? directNameTextNode(nameElement) : null;
    if (binding.nameElement !== nameElement || binding.nameNode !== nameNode) {
      binding.nameElement = nameElement;
      binding.nameNode = nameNode;
      binding.nameOriginalText = nameNode ? nameNode.nodeValue ?? '' : null;
      binding.nameOriginalName = nameNode ? cleanDisplayName(binding.nameOriginalText) : null;
      binding.nameAppliedText = null;
      binding.key = binding.nameOriginalName ? normalizeName(binding.nameOriginalName) : null;
      return;
    }
    if (!nameNode) return;
    const current = nameNode.nodeValue ?? '';
    if (current === binding.nameAppliedText || current === binding.nameOriginalText) return;
    binding.nameOriginalText = current;
    binding.nameOriginalName = cleanDisplayName(current);
    binding.nameAppliedText = null;
    binding.key = binding.nameOriginalName ? normalizeName(binding.nameOriginalName) : null;
  }

  #syncBody(binding, root) {
    const body = binding.questionPanel
      ? root.querySelector(QUESTION_BODY_SELECTOR)
      : binding.questionSurface
        ? root.querySelector(QUESTION_SURFACE_BODY_SELECTOR)
        : binding.promptShell
          ? root.querySelector(PROMPT_SHELL_BODY_SELECTOR)
          : binding.spellDescription
            ? root
            : root.querySelector(STACK_ABILITY_BODY_SELECTOR);
    const collected = body
      ? (binding.questionSurface ? collectPromptBody(body) : collectBody(body))
      : null;
    if (!body || !collected) {
      binding.body = null;
      binding.bodyEntries = null;
      binding.bodyOriginalText = null;
      binding.bodyApplied = null;
      binding.bodyAppliedRendered = null;
      binding.titleOriginal = null;
      binding.titleApplied = null;
      return;
    }

    if (binding.body !== body || !sameEntries(binding.bodyEntries, collected.entries)) {
      binding.body = body;
      binding.bodyEntries = collected.entries;
      binding.bodyOriginalText = collected.text;
      binding.bodyApplied = null;
      binding.bodyAppliedRendered = null;
      binding.titleOriginal = body.hasAttribute('title') ? body.getAttribute('title') : null;
      binding.titleApplied = null;
      return;
    }

    if (entriesIntact(binding.bodyEntries, binding.bodyApplied)) return;

    // One of our text nodes was rewritten in a way we do not own. Restore
    // only the nodes that still hold our value, then re-read the fresh DOM.
    this.#restoreBody(binding);
    const refreshed = binding.questionSurface ? collectPromptBody(body) : collectBody(body);
    binding.bodyEntries = refreshed?.entries ?? collected.entries;
    binding.bodyOriginalText = refreshed?.text ?? collected.text;
    binding.bodyApplied = null;
    binding.bodyAppliedRendered = null;
    binding.titleOriginal = body.hasAttribute('title') ? body.getAttribute('title') : null;
    binding.titleApplied = null;
  }

  #ensureValue(binding) {
    if (!binding.key || !binding.nameOriginalName) return;
    if (!this.translateNames && !this.translateText) return;
    if (this.resolved.has(binding.key)) {
      this.#applyValue(binding, this.resolved.get(binding.key));
      return;
    }
    this.#request(binding.nameOriginalName);
  }

  #request(name) {
    const key = normalizeName(name);
    if (!key || this.resolved.has(key) || this.inflight.has(key)) return;
    const epoch = this.epoch;
    const promise = Promise.resolve()
      .then(() => this.catalog.lookup(name))
      .catch((error) => ({
        status: 'error',
        error: { code: 'internal', retryable: false, message: safeError(error) },
      }))
      .then((value) => {
        if (epoch !== this.epoch) return;
        this.inflight.delete(key);
        this.resolved.set(key, value);
        this.#applyKey(key, value);
      });
    this.inflight.set(key, promise);
  }

  #applyKey(key, value) {
    for (const binding of this.bindings.values()) {
      if (binding.key !== key || !binding.root.isConnected) continue;
      this.#applyValue(binding, value);
    }
  }

  #applyValue(binding, value) {
    if (binding.abilityMenu) {
      this.#applyAbilityMenu(binding, value);
      return;
    }
    this.#applyName(binding, value);
    this.#applyBody(binding, value);
    this.#applySources(binding, value);
  }

  #applyName(binding, value) {
    if (!this.translateNames || !binding.nameNode?.isConnected) return;
    const current = binding.nameNode.nodeValue ?? '';
    if (current !== binding.nameOriginalText && current !== binding.nameAppliedText) return;
    const label = value?.status === 'ok' ? translatedLabel(value) : null;
    if (!label) {
      this.#restoreName(binding);
      return;
    }
    const applied = replacePreservingWhitespace(binding.nameOriginalText ?? current, label);
    if (current !== applied) binding.nameNode.nodeValue = applied;
    binding.nameAppliedText = applied;
  }

  #applyBody(binding, value) {
    if (!binding.body || !binding.bodyEntries || !binding.body.isConnected) return;
    if (!this.translateNames && !this.translateText) return;
    if (!entriesIntact(binding.bodyEntries, binding.bodyApplied)) return;

    if (binding.questionSurface && binding.bodyEntries.some((entry) => entry.kind === 'name')) {
      this.#applyQuestionSurfaceBody(binding, value);
      return;
    }
    if (!this.translateText) return;

    const targets = this.#targetNamesFor(binding);
    const sourceName = binding.nameOriginalName ?? '';
    let translated = null;
    if (value?.status === 'ok') {
      if (binding.questionPanel || binding.questionSurface || binding.promptShell) {
        translated = translatePromptText(value, binding.bodyOriginalText, { sourceName });
        if (!translated) {
          const segments = translatePromptTemplate(value, binding.bodyOriginalText, { sourceName });
          if (segments) {
            const zhName = translatePromptCardName(value, sourceName) ?? translatedLabel(value) ?? '';
            translated = promptSegmentsText(segments, zhName);
          }
        }
      }
      if (!translated) {
        translated = translateAbilityText(value, binding.bodyOriginalText, {
          sourceName,
          targets,
        });
      }
      if (!translated && binding.spellDescription) {
        const separator = /\s{3,}/.exec(binding.bodyOriginalText);
        if (separator && separator.index > 0) {
          const description = binding.bodyOriginalText.slice(0, separator.index).trimEnd();
          translated = translatePromptText(value, description, { sourceName })
            ?? translateAbilityText(value, description, { sourceName, targets });
        }
      }
    }
    if (!translated) {
      this.#restoreBody(binding);
      return;
    }
    const plan = planBodyUpdate(binding.bodyEntries, translated);
    if (!plan) {
      this.#restoreBody(binding);
      return;
    }
    for (const { node, value: next } of plan) {
      if (node.nodeValue !== next) node.nodeValue = next;
    }
    binding.bodyApplied = new Map(plan.map(({ node, value: next }) => [node, next]));
    binding.bodyAppliedRendered = inlineText(binding.bodyEntries);
    if (
      binding.titleOriginal !== null
      && (binding.body.getAttribute('title') === binding.titleOriginal
        || binding.body.getAttribute('title') === binding.titleApplied)
    ) {
      binding.body.setAttribute('title', translated);
      binding.titleApplied = translated;
    }
  }

  /**
   * The current decision surface wraps card names in buttons. Translate those
   * buttons independently of the rules sentence so either setting can be
   * toggled without flattening the link or losing the surrounding text.
   */
  #applyQuestionSurfaceBody(binding, value) {
    const entries = binding.bodyEntries;
    const { groups } = splitPromptEntries(entries);
    const sourceName = binding.nameOriginalName ?? '';
    const ok = value?.status === 'ok';
    const zhName = ok
      ? (translatePromptCardName(value, sourceName) ?? translatedLabel(value))
      : null;
    const nameLinks = groups.map((group) => (
      group.entries.map((entry) => entry.original ?? '').join('').trim()
    ));

    let textPlan = null;
    if (this.translateText && ok) {
      const fullOriginal = entriesText(entries, true);
      const promptTranslated = translatePromptText(value, fullOriginal, { sourceName });
      if (promptTranslated && groups.length === 1 && zhName && promptTranslated.startsWith(zhName)) {
        textPlan = planPromptSegments(entries, [
          { type: 'name' },
          { type: 'text', text: promptTranslated.slice(zhName.length) },
        ]);
      }
      if (!textPlan) {
        const promptSegments = translatePromptTemplate(value, fullOriginal, { sourceName });
        if (promptSegments) textPlan = planPromptSegments(entries, promptSegments);
      }
      if (!textPlan) {
        const segments = translateAbilitySegments(value, fullOriginal, {
          sourceName,
          nameLinks,
        });
        if (segments) textPlan = planPromptSegments(entries, segments);
      }
      if (!textPlan) {
        const rule = translateAbilityText(value, fullOriginal, { sourceName });
        if (rule) {
          textPlan = planPromptSegments(entries, prefixNameSegments(groups.length, rule));
        }
      }
    }

    for (const group of groups) {
      const original = group.entries.map((entry) => entry.original ?? '').join('');
      const label = this.translateNames && zhName ? zhName : original;
      for (let index = 0; index < group.entries.length; index += 1) {
        const entry = group.entries[index];
        const next = index === 0
          ? (this.translateNames && zhName
            ? replacePreservingWhitespace(entry.original ?? '', label)
            : entry.original ?? '')
          : (this.translateNames && zhName ? '' : entry.original ?? '');
        if (entry.node.nodeValue !== next) entry.node.nodeValue = next;
      }
    }

    if (textPlan) {
      for (const { node, value: next } of textPlan) {
        if (node.nodeValue !== next) node.nodeValue = next;
      }
    } else {
      for (const entry of entries) {
        if (entry.kind !== 'text') continue;
        const original = entry.original ?? '';
        if (entry.node.nodeValue !== original) entry.node.nodeValue = original;
      }
    }

    const applied = new Map();
    for (const entry of entries) {
      if (entry.kind === 'symbol') continue;
      const next = entry.node.nodeValue ?? '';
      if (next !== (entry.original ?? '')) applied.set(entry.node, next);
    }
    binding.bodyApplied = applied.size > 0 ? applied : null;
    binding.bodyAppliedRendered = inlineText(entries);
  }

  #targetNamesFor(binding) {
    const names = [];
    const push = (value) => {
      const clean = cleanTargetText(value);
      if (clean) names.push(clean);
    };

    if (binding.questionPanel || binding.questionSurface || binding.promptShell) return [];

    if (binding.spellDescription) {
      const tile = binding.root.closest('[data-stack-item-id]') ?? binding.root;
      for (const label of tile.querySelectorAll('span[title]')) {
        push(label.getAttribute('title'));
      }
      return [...new Set(names)];
    }

    if (binding.body?.getAttribute('data-testid') === 'ability-preview-body') {
      for (const child of binding.body.children) {
        if (child.tagName === 'DIV') push(child.textContent);
      }
    }

    const row = binding.root.querySelector('[data-testid="ability-targets"]');
    if (row) {
      const labels = [...row.querySelectorAll('[title]')]
        .map((element) => element.getAttribute('title'))
        .filter(Boolean);
      if (labels.length > 0) {
        for (const label of labels) push(label);
      } else {
        push(row.textContent);
      }
    }
    return [...new Set(names)];
  }

  #queueRoots(node) {
    if (!node) return;
    if (node.nodeType === 3) {
      const root = node.parentElement?.closest?.(STACK_INLINE_SELECTOR);
      if (root) this.pendingRoots.add(root);
      return;
    }
    if (node.nodeType !== 1) return;
    if (node.matches?.(STACK_INLINE_SELECTOR)) this.pendingRoots.add(node);
    for (const root of node.querySelectorAll?.(STACK_INLINE_SELECTOR) ?? []) {
      this.pendingRoots.add(root);
    }
    const parent = node.closest?.(STACK_INLINE_SELECTOR);
    if (parent) this.pendingRoots.add(parent);
  }

  #containsRoot(node) {
    if (!node) return false;
    if (node.nodeType === 3) return false;
    if (node.nodeType !== 1) return false;
    return node.matches?.(STACK_INLINE_SELECTOR)
      || Boolean(node.querySelector?.(STACK_INLINE_SELECTOR));
  }

  #observe(records) {
    if (!this.started) return;
    let shouldFlush = false;
    for (const record of records) {
      if (record.type === 'characterData') {
        const root = record.target.parentElement?.closest?.(STACK_INLINE_SELECTOR);
        if (root) {
          this.pendingRoots.add(root);
          shouldFlush = true;
        }
        continue;
      }
      if (record.type !== 'childList') continue;
      const parent = record.target.nodeType === 1
        ? record.target.closest?.(STACK_INLINE_SELECTOR)
        : null;
      if (parent) {
        this.pendingRoots.add(parent);
        shouldFlush = true;
      }
      for (const added of record.addedNodes) {
        const before = this.pendingRoots.size;
        this.#queueRoots(added);
        if (this.pendingRoots.size !== before || this.#containsRoot(added)) shouldFlush = true;
      }
      for (const removed of record.removedNodes) {
        if (this.#containsRoot(removed)) {
          shouldFlush = true;
          break;
        }
      }
    }
    if (shouldFlush) this.#scheduleFlush();
  }

  #scheduleFlush() {
    if (this.scheduled || !this.started) return;
    this.scheduled = true;
    const run = () => {
      this.scheduled = false;
      this.timer = null;
      this.flush();
    };
    if (typeof this.window.requestAnimationFrame === 'function') {
      this.timerKind = 'raf';
      this.timer = this.window.requestAnimationFrame(run);
    } else {
      this.timerKind = 'timeout';
      this.timer = setTimeout(run, 0);
    }
  }

  #cancelScheduled() {
    if (!this.scheduled) return;
    this.scheduled = false;
    if (this.timer !== null) {
      if (this.timerKind === 'raf' && typeof this.window.cancelAnimationFrame === 'function') {
        this.window.cancelAnimationFrame(this.timer);
      } else {
        clearTimeout(this.timer);
      }
      this.timer = null;
      this.timerKind = null;
    }
  }
}
