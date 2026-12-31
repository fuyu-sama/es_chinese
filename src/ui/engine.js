import {
  UI_ATTRIBUTE_NAMES,
  UI_SKIP_SELECTOR,
  isUiAttributeOnlyElement,
  isInsideOwnUi,
  isUiSkipElement,
} from '../cards/selectors.js';
import {
  phraseKey,
  replacePreservingWhitespace,
} from '../util.js';

function contextMatches(element, config) {
  if (!config) return true;
  const selectors = Array.isArray(config) ? config : [config];
  return selectors.some((selector) => {
    try {
      return Boolean(element.closest(selector));
    } catch {
      return false;
    }
  });
}

function compileRules(rules) {
  const exact = new Map();
  const patterns = [];
  for (const rule of rules) {
    if (typeof rule.en === 'string' && typeof rule.zh === 'string') {
      const key = phraseKey(rule.en);
      if (!exact.has(key)) exact.set(key, []);
      exact.get(key).push({ ...rule, key });
    }
    if (rule.re instanceof RegExp && typeof rule.zh === 'function') {
      patterns.push({
        ...rule,
        re: new RegExp(rule.re.source, rule.re.flags.replace('g', '')),
      });
    }
  }
  return { exact, patterns };
}

function outputFor(rule, match) {
  let text;
  if (typeof rule.zh === 'function') {
    try {
      text = rule.zh(match);
    } catch {
      return null;
    }
  } else {
    text = rule.zh;
  }
  return { text, tight: rule.tight === true };
}

/**
 * Translate interface text nodes and a small, fixed set of accessibility
 * attributes. It never replaces elements or modifies form values.
 */
export class UiLocalizer {
  constructor({
    document,
    window,
    rules,
    enabled = true,
    onError = () => {},
  }) {
    this.document = document;
    this.window = window;
    this.onError = onError;
    this.enabled = false;
    this.textRecords = new Map();
    this.attributeRecords = new Map();
    this.pendingText = new Set();
    this.pendingElements = new Set();
    this.scheduled = false;
    this.timer = null;
    this.timerKind = null;
    this.observer = null;
    this.mutations = null;
    const compiled = compileRules(rules);
    this.exact = compiled.exact;
    this.patterns = compiled.patterns;
    if (enabled) this.start();
  }

  start() {
    if (this.enabled) return;
    const root = this.document.body;
    if (!root) return;
    this.enabled = true;
    this.observer = new this.window.MutationObserver((records) => this.#observe(records));
    this.observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: UI_ATTRIBUTE_NAMES,
    });
    this.#collectSubtree(root);
    this.#schedule();
  }

  stop() {
    if (!this.enabled) return;
    this.enabled = false;
    this.observer?.disconnect();
    this.observer = null;
    this.#cancelScheduled();
    this.pendingText.clear();
    this.pendingElements.clear();
    this.restore();
  }

  setEnabled(enabled) {
    if (enabled) this.start();
    else this.stop();
  }

  destroy() {
    this.stop();
    this.textRecords.clear();
    this.attributeRecords.clear();
  }

  scan(root = this.document.body) {
    if (!this.enabled || !root) return;
    this.#collectSubtree(root);
    this.#schedule();
  }

  /** Drain queued work synchronously. Useful after DOM changes in tests. */
  flush() {
    this.#cancelScheduled();
    const textNodes = [...this.pendingText];
    const elements = [...this.pendingElements];
    this.pendingText.clear();
    this.pendingElements.clear();
    for (const node of textNodes) {
      if (node.isConnected) this.#translateTextNode(node);
    }
    for (const element of elements) {
      if (element.isConnected) this.#translateAttributes(element);
    }
    this.#prune();
  }

  translateAllNow() {
    if (!this.enabled) return;
    this.#collectSubtree(this.document.body);
    this.flush();
  }

  get size() {
    return this.textRecords.size;
  }

  #observe(records) {
    if (!this.enabled) return;
    for (const record of records) {
      if (record.type === 'characterData') {
        if (record.target.nodeType === 3) this.pendingText.add(record.target);
      } else if (record.type === 'attributes') {
        if (record.target.nodeType === 1) this.pendingElements.add(record.target);
      } else if (record.type === 'childList') {
        for (const node of record.addedNodes) {
          if (node.nodeType === 3) this.pendingText.add(node);
          else if (node.nodeType === 1) this.#collectSubtree(node);
        }
      }
    }
    this.#schedule();
  }

  #collectSubtree(root) {
    if (!root) return;
    if (root.nodeType === 3) {
      this.pendingText.add(root);
      return;
    }
    if (root.nodeType !== 1) return;
    if (isInsideOwnUi(root)) return;
    if (root.matches(UI_SKIP_SELECTOR)) {
      if (isUiAttributeOnlyElement(root)) this.pendingElements.add(root);
      return;
    }
    this.pendingElements.add(root);
    const walker = this.document.createTreeWalker(root, 4);
    let node = walker.nextNode();
    while (node) {
      const parent = node.parentElement;
      if (parent && !isUiSkipElement(parent)) this.pendingText.add(node);
      node = walker.nextNode();
    }
    for (const element of root.querySelectorAll('*')) {
      if (isInsideOwnUi(element)) continue;
      if (!isUiSkipElement(element) || isUiAttributeOnlyElement(element)) {
        this.pendingElements.add(element);
      }
    }
  }

  #schedule() {
    if (this.scheduled || !this.enabled) return;
    this.scheduled = true;
    const run = () => {
      this.scheduled = false;
      this.timer = null;
      this.flush();
    };
    if (typeof this.window?.requestAnimationFrame === 'function') {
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
      if (this.timerKind === 'raf' && typeof this.window?.cancelAnimationFrame === 'function') {
        this.window.cancelAnimationFrame(this.timer);
      } else if (this.timerKind === 'timeout') {
        clearTimeout(this.timer);
      }
      this.timer = null;
      this.timerKind = null;
    }
  }

  #translateTextNode(node) {
    if (!this.enabled) return;
    const parent = node.parentElement;
    if (!parent || isUiSkipElement(parent)) return;
    const current = node.nodeValue ?? '';
    const existing = this.textRecords.get(node);
    if (existing && current === existing.applied) return;
    const result = this.#lookup(current, parent);
    if (result === null) {
      if (existing) this.textRecords.delete(node);
      return;
    }
    const applied = result.tight
      ? result.text
      : replacePreservingWhitespace(current, result.text);
    if (applied === current) {
      if (existing) this.textRecords.delete(node);
      return;
    }
    node.nodeValue = applied;
    this.textRecords.set(node, { original: current, applied });
  }

  #translateAttributes(element) {
    if (!this.enabled || isInsideOwnUi(element)) return;
    const attributeOnly = isUiSkipElement(element) && isUiAttributeOnlyElement(element);
    if (isUiSkipElement(element) && !attributeOnly) return;
    for (const attribute of UI_ATTRIBUTE_NAMES) {
      // A skipped element may opt in to its accessible name only; its title
      // and placeholder can still be user content.
      if (attributeOnly && attribute !== 'aria-label') continue;
      if (!element.hasAttribute(attribute)) continue;
      const current = element.getAttribute(attribute) ?? '';
      let records = this.attributeRecords.get(element);
      const existing = records?.get(attribute);
      if (existing && current === existing.applied) continue;
      const result = this.#lookup(current, element);
      if (result === null) {
        if (existing) records.delete(attribute);
        if (records && records.size === 0) this.attributeRecords.delete(element);
        continue;
      }
      const applied = result.tight
        ? result.text
        : replacePreservingWhitespace(current, result.text);
      if (applied === current) {
        if (existing) records.delete(attribute);
        if (records && records.size === 0) this.attributeRecords.delete(element);
        continue;
      }
      element.setAttribute(attribute, applied);
      if (!records) {
        records = new Map();
        this.attributeRecords.set(element, records);
      }
      records.set(attribute, { original: current, applied });
    }
  }

  #lookup(raw, element) {
    const key = phraseKey(raw);
    // A few help paragraphs are up to about 420 characters. This remains a
    // guard against attempting to match whole articles and announcement copy.
    if (!key || key.length > 500) return null;
    const exactRules = this.exact.get(key);
    if (exactRules) {
      for (const rule of exactRules) {
        if (contextMatches(element, rule.where)) return outputFor(rule, null);
      }
    }
    for (const rule of this.patterns) {
      if (rule.where && !contextMatches(element, rule.where)) continue;
      const match = rule.re.exec(key);
      if (!match) continue;
      return outputFor(rule, match);
    }
    return null;
  }

  restore() {
    for (const [node, record] of this.textRecords) {
      if (node.isConnected && node.nodeValue === record.applied) {
        node.nodeValue = record.original;
      }
    }
    this.textRecords.clear();
    for (const [element, records] of this.attributeRecords) {
      if (!element.isConnected) continue;
      for (const [attribute, record] of records) {
        if (element.getAttribute(attribute) === record.applied) {
          element.setAttribute(attribute, record.original);
        }
      }
    }
    this.attributeRecords.clear();
  }

  #prune() {
    for (const node of this.textRecords.keys()) {
      if (!node.isConnected) this.textRecords.delete(node);
    }
    for (const element of this.attributeRecords.keys()) {
      if (!element.isConnected) this.attributeRecords.delete(element);
    }
  }
}
