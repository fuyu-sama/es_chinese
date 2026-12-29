import {
  isPlausibleCardName,
  normalizeName,
  replacePreservingWhitespace,
  safeError,
} from '../util.js';
import {
  splitAbilitySymbols,
  translateAbilityText,
  translatePromptText,
} from './ability-text.js';
import { directNameTextNode, extractImageName } from './extract.js';
import { translatedLabel } from './records.js';
import {
  CARD_IMAGE_SELECTOR,
  QUESTION_BODY_SELECTOR,
  QUESTION_PANEL_SELECTOR,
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

function imageToken(image) {
  return image.getAttribute('alt') || image.getAttribute('title') || '';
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
    text += entry.kind === 'text' ? entry.node.nodeValue ?? '' : entry.token;
  }
  return text;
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
    if (entry.kind === 'text') groups[groups.length - 1].push(entry.node);
    else groups.push([]);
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
      for (const binding of this.bindings.values()) this.#restoreName(binding);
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
      for (const binding of this.bindings.values()) this.#restoreBody(binding);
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
    if (binding.bodyEntries && binding.bodyApplied) {
      for (const entry of binding.bodyEntries) {
        if (entry.kind !== 'text') continue;
        const applied = binding.bodyApplied.get(entry.node);
        if (applied !== undefined && entry.node.nodeValue === applied) {
          entry.node.nodeValue = entry.original;
        }
      }
    }
    binding.bodyApplied = null;
    binding.bodyAppliedRendered = null;
    if (
      binding.titleOriginal !== null
      && binding.body
      && binding.body.getAttribute('title') === binding.titleApplied
    ) {
      binding.body.setAttribute('title', binding.titleOriginal);
    }
    binding.titleApplied = null;
  }

  #processRoot(root) {
    const spellDescription = root.matches(STACK_SPELL_DESCRIPTION_SELECTOR);
    const questionPanel = root.matches(QUESTION_PANEL_SELECTOR);
    let binding = this.bindings.get(root);
    if (!binding) {
      binding = { root, spellDescription, questionPanel };
      this.bindings.set(root, binding);
    }
    if (spellDescription) this.#syncSpellName(binding, root);
    else this.#syncName(binding, root);
    this.#syncBody(binding, root);
    this.#ensureValue(binding);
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
      : binding.spellDescription
        ? root
        : root.querySelector(STACK_ABILITY_BODY_SELECTOR);
    const collected = body ? collectBody(body) : null;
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

    const current = inlineText(binding.bodyEntries);
    if (current === binding.bodyAppliedRendered) return;
    if (current === binding.bodyOriginalText) {
      this.#restoreBody(binding);
      return;
    }

    binding.bodyEntries = collected.entries;
    binding.bodyOriginalText = collected.text;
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
    this.#applyName(binding, value);
    this.#applyBody(binding, value);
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
    if (!this.translateText || !binding.body || !binding.bodyEntries) return;
    if (!binding.body.isConnected) return;
    const current = inlineText(binding.bodyEntries);
    if (current !== binding.bodyOriginalText && current !== binding.bodyAppliedRendered) return;

    const targets = this.#targetNamesFor(binding);
    const sourceName = binding.nameOriginalName ?? '';
    const translated = value?.status === 'ok'
      ? (
          (binding.questionPanel
            ? translatePromptText(value, binding.bodyOriginalText, { sourceName })
            : null)
          ?? translateAbilityText(value, binding.bodyOriginalText, {
            sourceName,
            targets,
          })
        )
      : null;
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

  #targetNamesFor(binding) {
    const names = [];
    const push = (value) => {
      const clean = cleanTargetText(value);
      if (clean) names.push(clean);
    };

    if (binding.questionPanel) return [];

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
