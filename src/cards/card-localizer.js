import {
  CARD_IMAGE_SELECTOR,
  CARD_NAME_SELECTOR,
  CARD_SURFACE_SELECTOR,
  isInsideOwnUi,
} from './selectors.js';
import {
  directNameTextNode,
  extractImageName,
  extractVisibleName,
  knownNameInLabel,
  nameSurfaceForNode,
  surfaceForNode,
} from './extract.js';
import { translatedLabel } from './records.js';
import { CardOverlay } from './overlay.js';
import { findNativeCardPreview } from './native-preview.js';
import {
  isPlausibleCardName,
  normalizeName,
  replacePreservingWhitespace,
  safeError,
} from '../util.js';

const OPEN_DELAY_MS = 0;
const HIDE_DELAY_MS = 220;
const NATIVE_PREVIEW_POLL_MS = 60;
const NATIVE_PREVIEW_WATCH_MS = 100;

function cleanDisplayName(value) {
  const name = String(value ?? '').replace(/\s+/g, ' ').trim();
  return isPlausibleCardName(name) ? name : null;
}

function isOwnNode(node) {
  if (!node) return false;
  if (node.nodeType === 1) return Boolean(node.closest?.('[data-es-zh-owned]'));
  return isInsideOwnUi(node);
}

/**
 * Card names are translated in place only on dedicated name elements. Rules
 * and type lines are shown in a Shadow DOM panel so endstep's own mana-symbol
 * markup and click handling stay untouched.
 */
export class CardLocalizer {
  constructor({
    catalog,
    document,
    window,
    translateNames = true,
    showText = true,
    openDelayMs = OPEN_DELAY_MS,
    hideDelayMs = HIDE_DELAY_MS,
  }) {
    this.catalog = catalog;
    this.document = document;
    this.window = window;
    this.translateNames = Boolean(translateNames);
    this.showText = Boolean(showText);
    this.openDelayMs = openDelayMs;
    this.hideDelayMs = hideDelayMs;
    this.started = false;
    this.epoch = 0;

    this.observer = null;
    this.intersection = null;
    this.imageNames = new WeakMap();
    this.bindings = new Map();
    this.resolved = new Map();
    this.inflight = new Map();
    this.requestVersions = new Map();
    this.knownNames = new Map();
    this.pendingRoots = new Set();
    this.scheduled = false;
    this.timer = null;
    this.timerKind = null;
    this.active = null;
    this.pendingOpen = null;
    this.openTimer = null;
    this.hideTimer = null;
    this.previewAnchorTimer = null;

    this.overlay = new CardOverlay({
      document,
      window,
      onRetry: (name) => this.#retryActive(name),
      onHide: () => this.#onOverlayHidden(),
      resolveNativePreview: (name) => this.#resolveNativePreview(name),
    });

    this.handlePointerOver = (event) => {
      if (!this.started || !this.showText) return;
      if (event.pointerType === 'touch') return;
      if (this.overlay.containsEvent(event)) {
        this.#cancelHide();
        return;
      }
      const target = this.#targetElement(event.target);
      const surface = target ? surfaceForNode(target) : null;
      if (!surface) {
        this.#scheduleHide();
        return;
      }
      // Do not attach hover panels to the page's hidden-identity surfaces.
      if (isOwnNode(surface)) return;
      const name = this.#nameForSurface(surface);
      if (!name) {
        this.#scheduleHide();
        return;
      }
      this.#scheduleOpen(name, surface);
    };

    this.handleFocusIn = (event) => {
      if (!this.started || !this.showText) return;
      if (this.overlay.containsEvent(event)) {
        this.#cancelHide();
        return;
      }
      const target = this.#targetElement(event.target);
      const surface = target ? surfaceForNode(target) : null;
      if (!surface || isOwnNode(surface)) {
        this.#scheduleHide();
        return;
      }
      const name = this.#nameForSurface(surface);
      if (!name) {
        this.#scheduleHide();
        return;
      }
      this.#scheduleOpen(name, surface, Math.min(80, this.openDelayMs));
    };

    this.handlePointerLeave = () => this.#scheduleHide();
    this.handleWindowBlur = () => this.#scheduleHide();
  }

  start() {
    if (this.started) return;
    const root = this.document.body;
    if (!root) return;
    this.started = true;
    this.epoch += 1;
    this.resolved.clear();
    this.inflight.clear();
    this.imageNames = new WeakMap();
    this.observer = new this.window.MutationObserver((records) => this.#observe(records));
    this.observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['alt', 'src'],
    });
    const Intersection = this.window.IntersectionObserver ?? globalThis.IntersectionObserver;
    if (typeof Intersection === 'function') {
      this.intersection = new Intersection(
        (entries) => this.#onIntersect(entries),
        { rootMargin: '200px' },
      );
    } else {
      this.intersection = null;
    }
    const doc = this.document;
    doc.addEventListener('pointerover', this.handlePointerOver, true);
    doc.addEventListener('focusin', this.handleFocusIn, true);
    doc.addEventListener('pointerleave', this.handlePointerLeave, true);
    this.window.addEventListener?.('blur', this.handleWindowBlur);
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
    this.#cancelOpen();
    this.#cancelHide();
    this.#stopPreviewAnchorWatch();
    this.#clearOverlay();
    this.resolved.clear();
    this.inflight.clear();
    this.restoreNames();
    this.bindings.clear();
    this.intersection?.disconnect?.();
    this.intersection = null;
    this.imageNames = new WeakMap();
    const doc = this.document;
    doc.removeEventListener('pointerover', this.handlePointerOver, true);
    doc.removeEventListener('focusin', this.handleFocusIn, true);
    doc.removeEventListener('pointerleave', this.handlePointerLeave, true);
    this.window.removeEventListener?.('blur', this.handleWindowBlur);
  }

  destroy() {
    this.stop();
    this.overlay.host.remove();
  }

  setTheme(theme) {
    this.overlay.setTheme(theme);
  }

  setTranslateNames(value) {
    const enabled = Boolean(value);
    if (this.translateNames === enabled) return;
    this.translateNames = enabled;
    if (!enabled) {
      this.restoreNames();
      return;
    }
    if (!this.started) return;
    for (const binding of this.bindings.values()) {
      if (!binding.element.isConnected) continue;
      const value = this.resolved.get(binding.key);
      if (value) this.#applyBinding(binding, value);
      else this.#request(binding.originalName);
    }
  }

  setShowText(value) {
    this.showText = Boolean(value);
    if (!this.showText) {
      this.#cancelOpen();
      this.#cancelHide();
      this.#clearOverlay();
    }
  }

  scan(root = this.document.body) {
    if (!this.started || !root) return;
    this.#queueRoot(root);
    this.#scheduleFlush();
  }

  flush() {
    this.#cancelScheduled();
    const roots = [...this.pendingRoots];
    this.pendingRoots.clear();
    for (const root of roots) {
      if (root.isConnected) this.#scanRoot(root);
    }
    for (const [element, binding] of this.bindings) {
      if (!element.isConnected || !binding.node.isConnected) this.bindings.delete(element);
    }
    if (this.active?.anchorElement && !this.active.anchorElement.isConnected) {
      this.#hideNow(true);
    }
  }

  /** Re-fetch current names after the caller has cleared the catalog cache. */
  async refresh() {
    this.epoch += 1;
    this.resolved.clear();
    this.inflight.clear();
    if (!this.started) return;
    const names = new Map();
    for (const binding of this.bindings.values()) {
      if (binding.element.isConnected) {
        names.set(binding.key, binding.originalName);
      }
    }
    if (this.active) names.set(this.active.key, this.active.name);
    this.pendingRoots.clear();
    const tasks = [];
    for (const name of names.values()) {
      tasks.push(this.#request(name, { force: true }).then((value) => {
        if (this.active?.key === normalizeName(name) && value.status !== 'error') {
          this.overlay.setValue(this.active.name, value, this.active.anchorElement);
        }
      }));
    }
    await Promise.all(tasks);
    this.scan(this.document.body);
  }

  restoreNames() {
    for (const binding of this.bindings.values()) {
      const { node, appliedText, originalText } = binding;
      if (node.isConnected && appliedText !== null && node.nodeValue === appliedText) {
        node.nodeValue = originalText;
      }
      binding.appliedText = null;
    }
  }

  #targetElement(target) {
    if (!target) return null;
    if (target.nodeType === 1) return target;
    return target.parentElement ?? null;
  }

  #rememberName(name) {
    const clean = cleanDisplayName(name);
    if (!clean) return null;
    const key = normalizeName(clean);
    if (!this.knownNames.has(key)) this.knownNames.set(key, clean);
    return clean;
  }

  #knownNameList() {
    return [...this.knownNames.values()];
  }

  #nameForSurface(surface) {
    if (!surface) return null;
    if (surface.matches(CARD_NAME_SELECTOR)) {
      const binding = this.bindings.get(surface);
      if (binding?.node?.isConnected) {
        const current = binding.node.nodeValue;
        if (current === binding.originalText || current === binding.appliedText) {
          return binding.originalName;
        }
      }
      const visible = extractVisibleName(surface);
      if (visible) return this.#rememberName(visible);
      return knownNameInLabel(surface.getAttribute('aria-label'), this.#knownNameList());
    }
    if (surface.matches(CARD_IMAGE_SELECTOR)) {
      const name = extractImageName(surface, this.document.baseURI);
      return name ? this.#rememberName(name) : null;
    }
    const image = surface.querySelector(CARD_IMAGE_SELECTOR);
    if (image) {
      const name = extractImageName(image, this.document.baseURI);
      if (name) return this.#rememberName(name);
    }
    const nameElement = surface.querySelector(CARD_NAME_SELECTOR);
    if (nameElement) {
      const binding = this.bindings.get(nameElement);
      if (binding?.node?.isConnected) {
        const current = binding.node.nodeValue;
        if (current === binding.originalText || current === binding.appliedText) {
          return binding.originalName;
        }
      }
      const visible = extractVisibleName(nameElement);
      if (visible) return this.#rememberName(visible);
    }
    for (const attribute of ['aria-label', 'title']) {
      const name = knownNameInLabel(surface.getAttribute(attribute), this.#knownNameList());
      if (name) return name;
    }
    return null;
  }

  #scheduleOpen(name, anchorElement, delay = this.openDelayMs) {
    if (!this.showText || !this.started) return;
    if (this.overlay.pinned) return;
    this.#cancelHide();
    if (this.active?.name === name && this.overlay.isOpen()) {
      this.overlay.refreshPreviewAnchor();
      return;
    }
    if (this.pendingOpen?.name === name) {
      this.pendingOpen.anchorElement = anchorElement;
      return;
    }
    this.#cancelOpen();
    const pending = { name, anchorElement };
    this.pendingOpen = pending;
    this.openTimer = setTimeout(() => {
      this.openTimer = null;
      if (this.pendingOpen !== pending) return;
      this.#tryOpenPending();
    }, delay);
  }

  #tryOpenPending() {
    const pending = this.pendingOpen;
    if (!pending) return;
    if (!this.started || !this.showText) {
      this.#cancelOpen();
      return;
    }
    if (this.#resolveNativePreview(pending.name)) {
      this.#openNow(pending.name, pending.anchorElement);
      return;
    }
    // The site decides whether a card gets a large preview. Keep waiting while
    // the pointer is still on that card; never open a standalone fallback.
    this.openTimer = setTimeout(() => {
      this.openTimer = null;
      if (this.pendingOpen !== pending) return;
      this.#tryOpenPending();
    }, NATIVE_PREVIEW_POLL_MS);
  }

  #openNow(name, anchorElement) {
    if (this.overlay.pinned) return;
    const clean = cleanDisplayName(name);
    if (!clean) return;
    this.#cancelOpen();
    const key = normalizeName(clean);
    const token = Symbol(clean);
    this.active = { name: clean, key, token, anchorElement, previewPresent: true };
    this.overlay.openLoading(clean, anchorElement);
    this.active.previewPresent = Boolean(this.overlay.nativeMatch);
    this.#startPreviewAnchorWatch(token);
    const known = this.resolved.get(key);
    if (known && known.status !== 'error') {
      this.overlay.setValue(clean, known, anchorElement);
    }
    this.#request(clean, { useResolved: false, retryError: true }).then((value) => {
      if (!this.active || this.active.token !== token || !this.showText) return;
      if (value.status === 'error' && known && known.status !== 'error') return;
      this.overlay.setValue(clean, value, anchorElement);
    });
  }

  #retryActive(name) {
    if (!this.active || this.active.name !== name) return;
    const token = this.active.token;
    this.overlay.setLoading(name);
    this.#request(name, { force: true }).then((value) => {
      if (!this.active || this.active.token !== token) return;
      this.overlay.setValue(name, value, this.active.anchorElement);
    });
  }

  #scheduleHide(delay = this.hideDelayMs) {
    if (this.overlay.pinned) return;
    if (!this.active) {
      this.#cancelOpen();
      return;
    }
    this.#cancelOpen();
    if (this.hideTimer !== null) return;
    const token = this.active.token;
    this.hideTimer = setTimeout(() => {
      this.hideTimer = null;
      if (!this.active || this.active.token !== token || this.overlay.pinned) return;
      this.overlay.hide();
    }, delay);
  }

  #cancelOpen() {
    if (this.openTimer !== null) {
      clearTimeout(this.openTimer);
      this.openTimer = null;
    }
    this.pendingOpen = null;
  }

  #cancelHide() {
    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }

  #resolveNativePreview(name) {
    const aliases = [name];
    const value = this.resolved.get(normalizeName(name));
    if (value?.record) {
      if (value.record.en) aliases.push(value.record.en);
      for (const face of value.record.faces ?? []) {
        if (face.enName) aliases.push(face.enName);
      }
    }
    return findNativeCardPreview(this.document, aliases);
  }

  #startPreviewAnchorWatch(token) {
    this.#stopPreviewAnchorWatch();
    const tick = () => {
      this.previewAnchorTimer = null;
      if (!this.active || this.active.token !== token || !this.overlay.isOpen() || !this.showText) {
        return;
      }
      const found = this.overlay.refreshPreviewAnchor();
      if (found) {
        this.active.previewPresent = true;
      } else if (!this.overlay.pinned && !this.overlay.isInteracting()) {
        if (this.active.previewPresent) this.active.previewPresent = false;
        this.#scheduleHide();
      }
      this.previewAnchorTimer = setTimeout(tick, NATIVE_PREVIEW_WATCH_MS);
    };
    this.previewAnchorTimer = setTimeout(tick, NATIVE_PREVIEW_WATCH_MS);
  }

  #stopPreviewAnchorWatch() {
    if (this.previewAnchorTimer !== null) {
      clearTimeout(this.previewAnchorTimer);
      this.previewAnchorTimer = null;
    }
  }

  #hideNow(force = false) {
    this.#cancelOpen();
    this.#cancelHide();
    if (this.overlay.isOpen()) this.overlay.hide(force);
    else this.#onOverlayHidden();
  }

  #clearOverlay() {
    this.#cancelOpen();
    this.#cancelHide();
    if (this.overlay.isOpen()) this.overlay.hide(true);
    else this.#onOverlayHidden();
  }

  #onOverlayHidden() {
    this.#cancelOpen();
    this.#cancelHide();
    this.#stopPreviewAnchorWatch();
    this.active = null;
  }

  async #request(name, { useResolved = true, retryError = false, force = false } = {}) {
    const clean = cleanDisplayName(name);
    if (!clean) return { status: 'missing' };
    this.#rememberName(clean);
    const key = normalizeName(clean);
    if (!force && useResolved) {
      const existing = this.resolved.get(key);
      if (existing && !(retryError && existing.status === 'error')) return existing;
    }
    if (!force && this.inflight.has(key)) return this.inflight.get(key);

    const epoch = this.epoch;
    const version = (this.requestVersions.get(key) ?? 0) + 1;
    this.requestVersions.set(key, version);
    const promise = Promise.resolve()
      .then(() => this.catalog.lookup(clean))
      .catch((error) => ({
        status: 'error',
        error: { code: 'internal', retryable: false, message: safeError(error) },
      }))
      .then((value) => {
        if (epoch !== this.epoch || version !== this.requestVersions.get(key)) return value;
        if (this.inflight.get(key) === promise) this.inflight.delete(key);
        this.resolved.set(key, value);
        this.#applyForKey(key, value);
        return value;
      });
    this.inflight.set(key, promise);
    return promise;
  }

  #applyForKey(key, value) {
    for (const binding of this.bindings.values()) {
      if (binding.key === key) this.#applyBinding(binding, value);
    }
  }

  #applyBinding(binding, value) {
    if (!this.translateNames) return;
    const { node, originalText } = binding;
    if (!node.isConnected) return;
    const current = node.nodeValue ?? '';
    if (current !== originalText && current !== binding.appliedText) return;
    if (value.status === 'error') return;
    if (value.status === 'ok') {
      const translated = translatedLabel(value);
      if (!translated) return;
      const applied = replacePreservingWhitespace(originalText, translated);
      if (applied !== current) node.nodeValue = applied;
      binding.appliedText = applied;
      binding.value = value;
      return;
    }
    if (binding.appliedText !== null) {
      if (current === binding.appliedText) node.nodeValue = originalText;
      binding.appliedText = null;
    }
    binding.value = value;
  }

  #bindNameElement(element) {
    const node = directNameTextNode(element);
    if (!node) return;
    const current = node.nodeValue ?? '';
    const existing = this.bindings.get(element);
    if (existing && existing.node === node) {
      if (existing.appliedText !== null && current === existing.appliedText) return;
      if (current === existing.originalText) {
        const value = this.resolved.get(existing.key);
        if (value) this.#applyBinding(existing, value);
        else this.#request(existing.originalName);
        return;
      }
    }
    const name = cleanDisplayName(current);
    if (!name) return;
    const key = normalizeName(name);
    const binding = {
      element,
      node,
      originalName: name,
      originalText: current,
      key,
      appliedText: null,
      value: null,
    };
    this.bindings.set(element, binding);
    this.#rememberName(name);
    const value = this.resolved.get(key);
    if (value) this.#applyBinding(binding, value);
    this.#request(name);
  }

  #considerImage(image) {
    const name = extractImageName(image, this.document.baseURI);
    if (!name) return;
    this.#rememberName(name);
    const key = normalizeName(name);
    if (this.resolved.has(key) || this.inflight.has(key)) return;
    if (!this.intersection) {
      this.#request(name);
      return;
    }
    const previous = this.imageNames.get(image);
    if (previous === name) return;
    this.imageNames.set(image, name);
    this.intersection.observe(image);
  }

  #onIntersect(entries) {
    if (!this.started) return;
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const name = this.imageNames.get(entry.target);
      this.intersection?.unobserve?.(entry.target);
      if (name) this.#request(name);
    }
  }

  #scanRoot(root) {
    if (isOwnNode(root)) return;
    if (root.nodeType === 3) {
      const nameElement = nameSurfaceForNode(root);
      if (nameElement) this.#bindNameElement(nameElement);
      return;
    }
    if (root.nodeType !== 1) return;
    const surfaces = [];
    if (root.matches(CARD_SURFACE_SELECTOR)) surfaces.push(root);
    for (const element of root.querySelectorAll(CARD_SURFACE_SELECTOR)) surfaces.push(element);
    for (const surface of surfaces) {
      if (isOwnNode(surface)) continue;
      if (surface.matches(CARD_NAME_SELECTOR)) {
        this.#bindNameElement(surface);
      } else if (surface.matches(CARD_IMAGE_SELECTOR)) {
        this.#considerImage(surface);
      } else {
        const image = surface.querySelector(CARD_IMAGE_SELECTOR);
        if (image) this.#considerImage(image);
        const ariaName = this.#nameForSurface(surface);
        if (ariaName) this.#rememberName(ariaName);
      }
    }
  }

  #queueRoot(root) {
    if (!root || isOwnNode(root)) return;
    if (root.nodeType === 3) {
      if (nameSurfaceForNode(root)) this.pendingRoots.add(root);
      return;
    }
    if (root.nodeType !== 1) return;
    if (root.matches(CARD_SURFACE_SELECTOR) || root.querySelector(CARD_SURFACE_SELECTOR)) {
      this.pendingRoots.add(root);
    }
  }

  #observe(records) {
    if (!this.started) return;
    const overlayOpen = this.overlay.isOpen();
    let sitePreviewChanged = false;
    for (const record of records) {
      if (record.type === 'characterData') {
        if (record.target.nodeType === 3 && nameSurfaceForNode(record.target)) {
          this.pendingRoots.add(record.target);
        }
      } else if (record.type === 'attributes') {
        if (record.target.nodeType === 1 && record.target.matches(CARD_IMAGE_SELECTOR)) {
          this.pendingRoots.add(record.target);
        }
      } else if (record.type === 'childList') {
        for (const node of record.addedNodes) {
          if (node.nodeType === 3) {
            if (nameSurfaceForNode(node)) this.pendingRoots.add(node);
          } else if (node.nodeType === 1) {
            this.#queueRoot(node);
            if (
              overlayOpen
              && !isOwnNode(node)
              && (node.matches('[data-variant="anchored"]')
                || node.querySelector('[data-variant="anchored"]'))
            ) {
              sitePreviewChanged = true;
            }
          }
        }
      }
    }
    if (this.pendingOpen) this.#tryOpenPending();
    if (sitePreviewChanged) this.overlay.refreshPreviewAnchor();
    if (this.active?.anchorElement && !this.active.anchorElement.isConnected) {
      this.#scheduleFlush();
    }
    this.#scheduleFlush();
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
      } else if (this.timerKind === 'timeout') {
        clearTimeout(this.timer);
      }
      this.timer = null;
      this.timerKind = null;
    }
  }
}
