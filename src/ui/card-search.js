import {
  containsHan,
  isSearchableQuery,
  MAX_SUGGESTION_QUERY_LENGTH,
} from '../cards/name-search.js';
import {
  CARD_SEARCH_INPUT_SELECTOR,
  CARD_SEARCH_SELECTORS as SEL,
} from '../cards/selectors.js';
import { clamp, normalizeName } from '../util.js';

const SITE_STYLE_ID = 'es-zh-card-search-native-style';
const NATIVE_ATTRIBUTE = 'data-es-zh-search-native';
const INPUT_DEBOUNCE_MS = 250;
const FALLBACK_DELAY_MS = 750;
const BRIDGE_TIMEOUT_MS = 3000;
const BRIDGE_POLL_MS = 50;
const TOAST_MS = 4500;
const POSITION_MARGIN = 8;
const POSITION_GAP = 6;

let hostSequence = 0;

const NATIVE_SUPPRESSION_CSS = `
[${NATIVE_ATTRIBUTE}="suppressed"] .es-cn-list,
[${NATIVE_ATTRIBUTE}="suppressed"] .es-cn-note,
[${NATIVE_ATTRIBUTE}="suppressed"] #commander-search-listbox,
[${NATIVE_ATTRIBUTE}="suppressed"] [data-testid="commander-search-spinner"],
[${NATIVE_ATTRIBUTE}="suppressed"] .mt-3.min-h-\\[3rem\\] {
  display: none !important;
}
`;

const PANEL_CSS = `
:host { all: initial; color-scheme: light; pointer-events: none; }
:host([hidden]) { display: none !important; }
:host([data-es-theme="dark"]) { color-scheme: dark; }
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
.panel, .toast {
  --background: #fffdf8;
  --foreground: #241d14;
  --muted: #6e6254;
  --quiet: #8d8070;
  --border: #d8cbb5;
  --accent: #8b5a12;
  --accent-soft: #f6e8cb;
  --danger: #9c3324;
  --shadow: 0 16px 44px rgba(20, 14, 5, 0.26);
  color: var(--foreground);
  font-family: "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  font-size: 14px;
  line-height: 1.5;
  text-align: left;
}
:host([data-es-theme="dark"]) .panel,
:host([data-es-theme="dark"]) .toast {
  --background: #1b1814;
  --foreground: #f1e7d5;
  --muted: #c4b6a0;
  --quiet: #9d8f7d;
  --border: #4a4034;
  --accent: #e4b25b;
  --accent-soft: #32281b;
  --danger: #f2a18f;
  --shadow: 0 16px 48px rgba(0, 0, 0, 0.55);
}
.panel {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-height: min(420px, calc(100vh - 16px));
  overflow: hidden;
  pointer-events: auto;
  background: var(--background);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: var(--shadow);
}
.head {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px 7px;
  border-bottom: 1px solid var(--border);
  color: var(--quiet);
  font-size: 11px;
  line-height: 1.4;
}
.brand {
  color: var(--accent);
  font-weight: 700;
  letter-spacing: 0.08em;
}
.hint { text-align: right; }
.list {
  min-height: 0;
  max-height: 310px;
  margin: 0;
  padding: 4px;
  overflow-y: auto;
  overscroll-behavior: contain;
  list-style: none;
}
.option {
  display: flex;
  flex-direction: column;
  gap: 1px;
  width: 100%;
  margin: 0;
  padding: 8px 10px;
  border-left: 3px solid transparent;
  border-radius: 7px;
  cursor: default;
  outline: none;
}
.option[aria-selected="true"] {
  background: var(--accent-soft);
  border-left-color: var(--accent);
}
.zh {
  color: var(--foreground);
  font-weight: 600;
  overflow-wrap: anywhere;
}
.en {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.status {
  margin: 0;
  padding: 12px 14px;
  color: var(--muted);
  overflow-wrap: anywhere;
}
.status.is-error { color: var(--danger); }
.footer {
  flex-shrink: 0;
  padding: 6px 12px 8px;
  border-top: 1px solid var(--border);
  color: var(--quiet);
  font-size: 11px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.toast {
  width: 100%;
  padding: 9px 12px;
  background: var(--background);
  border: 1px solid var(--accent);
  border-radius: 9px;
  box-shadow: var(--shadow);
  font-size: 13px;
  overflow-wrap: anywhere;
}
`;

export function parseCardSearchInput(value, { allowCount = false } = {}) {
  const raw = String(value ?? '');
  if (allowCount) {
    const match = /^(\s*\d{1,2}\s*x?\s+)(.+?)\s*$/i.exec(raw);
    if (match) return { query: match[2].trim(), prefix: match[1], hasCount: true };
  }
  return { query: raw.trim(), prefix: '', hasCount: false };
}

export function cardSearchErrorMessage(error) {
  switch (error?.code) {
    case 'gm_unavailable':
      return '当前油猴管理器未提供跨域请求 API，无法查询中文牌名。';
    case 'rate_limited':
      return 'mtgch 请求过于频繁，请稍后再试。';
    case 'network':
      return '无法连接 mtgch，请检查网络后重试。';
    case 'invalid_response':
      return 'mtgch 返回的内容无法解析，请稍后再试。';
    case 'server':
      return 'mtgch 暂时不可用，请稍后再试。';
    default:
      return '暂时无法查询中文牌名，请稍后再试。';
  }
}

function isQuietHttpFailure(error) {
  return error?.code === 'http' && [400, 414, 422].includes(Number(error?.status));
}

function make(document, tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null) element.textContent = text;
  return element;
}

function readAttribute(element, name) {
  return element.hasAttribute(name) ? element.getAttribute(name) : null;
}

function restoreAttribute(element, name, value) {
  if (value === null) element.removeAttribute(name);
  else element.setAttribute(name, value);
}

export class CardSearchAssistant {
  constructor({
    document,
    window,
    nameSearch,
    debounceMs = INPUT_DEBOUNCE_MS,
    fallbackDelayMs = FALLBACK_DELAY_MS,
    bridgeTimeoutMs = BRIDGE_TIMEOUT_MS,
    bridgePollMs = BRIDGE_POLL_MS,
    toastMs = TOAST_MS,
    onError = () => {},
  } = {}) {
    if (!document || !window) throw new TypeError('CardSearchAssistant 需要 document 和 window');
    if (!nameSearch?.suggest) throw new TypeError('CardSearchAssistant 需要 nameSearch');
    this.document = document;
    this.window = window;
    this.nameSearch = nameSearch;
    this.debounceMs = debounceMs;
    this.fallbackDelayMs = fallbackDelayMs;
    this.bridgeTimeoutMs = bridgeTimeoutMs;
    this.bridgePollMs = bridgePollMs;
    this.toastMs = toastMs;
    this.onError = onError;
    this.started = false;
    this.theme = 'light';
    this.controllersByInput = new WeakMap();
    this.controllers = new Set();
    this.programmaticEvents = new WeakSet();
    this.active = null;
    this.observer = null;
    this.styleElement = null;
    this.positionTimer = null;

    this.handleInput = this.#handleInput.bind(this);
    this.handleCompositionStart = this.#handleCompositionStart.bind(this);
    this.handleCompositionEnd = this.#handleCompositionEnd.bind(this);
    this.handleKeyDown = this.#handleKeyDown.bind(this);
    this.handleFocusIn = this.#handleFocusIn.bind(this);
    this.handleFocusOut = this.#handleFocusOut.bind(this);
    this.handlePointerDown = this.#handlePointerDown.bind(this);
    this.handleViewportChange = this.#handleViewportChange.bind(this);
    this.handleMutations = this.#handleMutations.bind(this);
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.#injectNativeStyle();
    this.document.addEventListener('input', this.handleInput, true);
    this.document.addEventListener('compositionstart', this.handleCompositionStart, true);
    this.document.addEventListener('compositionend', this.handleCompositionEnd, true);
    this.document.addEventListener('keydown', this.handleKeyDown, true);
    this.document.addEventListener('focusin', this.handleFocusIn, true);
    this.document.addEventListener('focusout', this.handleFocusOut, true);
    this.document.addEventListener('pointerdown', this.handlePointerDown, true);
    this.window.addEventListener('scroll', this.handleViewportChange, true);
    this.window.addEventListener('resize', this.handleViewportChange);
    const Observer = this.window.MutationObserver;
    if (typeof Observer === 'function') {
      this.observer = new Observer(this.handleMutations);
      this.observer.observe(this.document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          'hidden',
          'aria-expanded',
          'aria-controls',
          'aria-activedescendant',
        ],
      });
    }
    this.window.setTimeout(() => this.#adoptActiveInput(), 0);
  }

  setEnabled(enabled) {
    if (enabled) this.start();
    else this.stop();
  }

  setTheme(theme) {
    this.theme = theme === 'dark' ? 'dark' : 'light';
    for (const controller of this.controllers) this.#applyTheme(controller);
  }

  stop() {
    if (!this.started) return;
    this.started = false;
    for (const controller of [...this.controllers]) this.#disposeController(controller);
    this.document.removeEventListener('input', this.handleInput, true);
    this.document.removeEventListener('compositionstart', this.handleCompositionStart, true);
    this.document.removeEventListener('compositionend', this.handleCompositionEnd, true);
    this.document.removeEventListener('keydown', this.handleKeyDown, true);
    this.document.removeEventListener('focusin', this.handleFocusIn, true);
    this.document.removeEventListener('focusout', this.handleFocusOut, true);
    this.document.removeEventListener('pointerdown', this.handlePointerDown, true);
    this.window.removeEventListener('scroll', this.handleViewportChange, true);
    this.window.removeEventListener('resize', this.handleViewportChange);
    this.observer?.disconnect();
    this.observer = null;
    if (this.positionTimer !== null) {
      this.window.clearTimeout(this.positionTimer);
      this.positionTimer = null;
    }
    this.styleElement?.remove();
    this.styleElement = null;
    this.controllersByInput = new WeakMap();
    this.controllers = new Set();
    this.active = null;
  }

  #injectNativeStyle() {
    const existing = this.document.getElementById(SITE_STYLE_ID);
    if (existing) {
      this.styleElement = existing;
      return;
    }
    const style = make(this.document, 'style');
    style.id = SITE_STYLE_ID;
    style.textContent = NATIVE_SUPPRESSION_CSS;
    (this.document.head ?? this.document.documentElement).append(style);
    this.styleElement = style;
  }

  #isInput(target) {
    return Boolean(
      target
      && target.nodeType === 1
      && typeof target.matches === 'function'
      && target.matches(CARD_SEARCH_INPUT_SELECTOR),
    );
  }

  #controllerFor(input) {
    let controller = this.controllersByInput.get(input);
    if (controller) return controller;
    controller = {
      input,
      host: null,
      shadow: null,
      panel: null,
      list: null,
      status: null,
      footer: null,
      toast: null,
      query: '',
      prefix: '',
      items: [],
      count: 0,
      highlighted: -1,
      mode: null,
      timer: null,
      fallbackTimer: null,
      toastTimer: null,
      bridgeTimer: null,
      generation: 0,
      composing: false,
      bridge: null,
      initialized: false,
      lastSeenValue: null,
      ariaBackup: null,
      suppressedRoot: null,
      suppressedPrevious: null,
      toastVisible: false,
      pressUntil: 0,
    };
    this.controllersByInput.set(input, controller);
    this.controllers.add(controller);
    return controller;
  }

  #allowsCount(input) {
    if (!input.matches('.es-cn-input')) return false;
    const combo = input.closest(SEL.combo);
    return Boolean(
      combo
      && (combo.closest(SEL.comboCountContext) || combo.querySelector(SEL.comboAddButton)),
    );
  }

  #handleInput(event) {
    if (!this.started || this.programmaticEvents.has(event)) return;
    if (!this.#isInput(event.target)) return;
    const controller = this.#controllerFor(event.target);
    if (controller.composing) return;
    if (controller.bridge) this.#abortBridge(controller);
    this.#startFromValue(controller);
  }

  #handleCompositionStart(event) {
    if (!this.started || !this.#isInput(event.target)) return;
    const controller = this.#controllerFor(event.target);
    controller.composing = true;
    this.#cancelQuery(controller);
  }

  #handleCompositionEnd(event) {
    if (!this.started || !this.#isInput(event.target)) return;
    const controller = this.#controllerFor(event.target);
    controller.composing = false;
    if (controller.bridge) this.#abortBridge(controller);
    this.#startFromValue(controller);
  }

  #handleFocusIn(event) {
    if (!this.started || !this.#isInput(event.target)) return;
    const controller = this.#controllerFor(event.target);
    if (controller.composing || controller.bridge) return;
    this.#startFromValue(controller);
  }

  #handleFocusOut(event) {
    if (!this.started || !this.#isInput(event.target)) return;
    const controller = this.#controllerFor(event.target);
    this.window.setTimeout(() => {
      if (!this.started || this.document.activeElement === controller.input) return;
      if (controller.pressUntil > Date.now()) return;
      if (controller.bridge) this.#abortBridge(controller);
      const hasOpenUi = this.active === controller
        || controller.timer !== null
        || controller.fallbackTimer !== null;
      if (hasOpenUi) this.#cancelQuery(controller);
    }, 0);
  }

  #handlePointerDown(event) {
    if (!this.started || !this.active) return;
    const controller = this.active;
    const target = event.target;
    if (controller.host && (target === controller.host || controller.host.contains(target))) return;
    if (target === controller.input) return;
    this.#cancelQuery(controller);
  }

  #handleKeyDown(event) {
    if (!this.started || event.isComposing || event.keyCode === 229) return;
    const controller = this.controllersByInput.get(event.target);
    if (!controller || this.active !== controller || !controller.panel) return;
    const { key } = event;
    if (key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.#cancelQuery(controller);
      return;
    }
    if (key === 'Tab') {
      this.#cancelQuery(controller);
      return;
    }
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      if (controller.mode !== 'list' || controller.items.length === 0) return;
      event.preventDefault();
      event.stopPropagation();
      const direction = key === 'ArrowDown' ? 1 : -1;
      const size = controller.items.length;
      controller.highlighted = (controller.highlighted + direction + size) % size;
      this.#updateHighlight(controller);
      return;
    }
    if (key === 'Enter') {
      if (controller.mode === 'list' && controller.items.length > 0) {
        event.preventDefault();
        event.stopPropagation();
        this.#choose(controller, controller.items[controller.highlighted] ?? controller.items[0]);
        return;
      }
      if (controller.mode === 'loading' || controller.mode === 'empty' || controller.mode === 'error') {
        event.preventDefault();
        event.stopPropagation();
      }
    }
  }

  #startFromValue(controller) {
    if (!this.started) return;
    const { input } = controller;
    const parsed = parseCardSearchInput(input.value, { allowCount: this.#allowsCount(input) });
    controller.initialized = true;
    controller.lastSeenValue = input.value;
    controller.generation += 1;
    const generation = controller.generation;
    this.#clearQueryTimers(controller);
    this.#clearToast(controller);
    this.#hidePopup(controller);
    controller.query = parsed.query;
    controller.prefix = parsed.prefix;
    controller.items = [];
    controller.count = 0;
    controller.highlighted = -1;
    controller.mode = null;
    if (!controller.query) return;

    if (containsHan(controller.query)) {
      this.#setNativeSuppressed(controller, true);
      controller.timer = this.window.setTimeout(() => {
        controller.timer = null;
        if (!this.#isCurrent(controller, generation)) return;
        if (controller.query.length > MAX_SUGGESTION_QUERY_LENGTH) {
          this.#renderMessage(
            controller,
            'empty',
            '输入的牌名片段过长，请缩短后再试。',
          );
          return;
        }
        this.#query(controller, generation);
      }, this.debounceMs);
      return;
    }

    this.#setNativeSuppressed(controller, false);
    if (!isSearchableQuery(controller.query)) return;
    controller.fallbackTimer = this.window.setTimeout(() => {
      controller.fallbackTimer = null;
      if (!this.#isCurrent(controller, generation)) return;
      if (containsHan(controller.query) || !isSearchableQuery(controller.query)) return;
      if (this.#nativeMatchesQuery(input, controller.query)) return;
      this.#query(controller, generation);
    }, this.fallbackDelayMs);
  }

  #isCurrent(controller, generation) {
    return this.started
      && controller.generation === generation
      && controller.input.isConnected
      && Boolean(controller.query);
  }

  #query(controller, generation) {
    const han = containsHan(controller.query);
    if (!han && this.#nativeMatchesQuery(controller.input, controller.query)) {
      this.#cancelToNative(controller);
      return;
    }
    this.#renderLoading(controller);
    Promise.resolve()
      .then(() => this.nameSearch.suggest(controller.query))
      .then((result) => {
        if (!this.#isCurrent(controller, generation)) return;
        if (!han && this.#nativeMatchesQuery(controller.input, controller.query)) {
          this.#cancelToNative(controller);
          return;
        }
        controller.count = Number.isFinite(result?.count)
          ? result.count
          : (result?.items?.length ?? 0);
        const items = Array.isArray(result?.items) ? result.items : [];
        if (items.length === 0) {
          if (han) this.#renderMessage(controller, 'empty', '没有找到匹配的牌名，换个写法试试。');
          else this.#hidePopup(controller);
          return;
        }
        controller.items = items;
        controller.highlighted = 0;
        this.#renderItems(controller);
      })
      .catch((error) => {
        if (!this.#isCurrent(controller, generation)) return;
        if (isQuietHttpFailure(error)) {
          if (han) this.#renderMessage(controller, 'empty', '没有找到匹配的牌名，换个写法试试。');
          else this.#hidePopup(controller);
          return;
        }
        this.onError(error);
        this.#renderMessage(controller, 'error', cardSearchErrorMessage(error));
      });
  }

  #cancelQuery(controller) {
    controller.generation += 1;
    this.#clearQueryTimers(controller);
    this.#hidePopup(controller);
  }

  #clearQueryTimers(controller) {
    if (controller.timer !== null) {
      this.window.clearTimeout(controller.timer);
      controller.timer = null;
    }
    if (controller.fallbackTimer !== null) {
      this.window.clearTimeout(controller.fallbackTimer);
      controller.fallbackTimer = null;
    }
  }

  #cancelToNative(controller) {
    controller.generation += 1;
    this.#clearQueryTimers(controller);
    this.#hidePopup(controller);
  }

  #nativeRoot(input) {
    if (input.matches(SEL.commanderInput)) {
      return input.closest(SEL.commanderRoot) ?? input.parentElement?.parentElement ?? null;
    }
    return input.closest(SEL.combo) ?? null;
  }

  #nativeList(input) {
    if (input.matches(SEL.commanderInput)) {
      return this.#nativeRoot(input)?.querySelector(SEL.commanderList) ?? null;
    }
    return input.closest(SEL.combo)?.querySelector(SEL.comboList) ?? null;
  }

  #nativeHasOptions(input) {
    if (input.matches(SEL.commanderInput)) {
      const list = this.#nativeList(input);
      if (!list) return false;
      return [...list.querySelectorAll(SEL.commanderOption)]
        .some((option) => this.#isElementVisible(option));
    }
    const list = this.#nativeList(input);
    if (!list || list.hidden) return false;
    return [...list.querySelectorAll(SEL.comboOption)]
      .some((option) => this.#isElementVisible(option));
  }

  /**
   * The site keeps its previous candidates visible while the next lookup is
   * in flight. Those old names must not block an mtgch fallback for a new
   * ASCII query such as pinyin. At least one visible native name has to
   * contain the current query to count as an answer to it.
   */
  #nativeMatchesQuery(input, query) {
    const wanted = normalizeName(query);
    if (!wanted) return false;
    const list = this.#nativeList(input);
    if (!list) return false;
    if (!input.matches(SEL.commanderInput) && list.hidden) return false;
    const selector = input.matches(SEL.commanderInput) ? SEL.commanderOption : SEL.comboOption;
    for (const option of list.querySelectorAll(selector)) {
      if (!this.#isElementVisible(option)) continue;
      if (normalizeName(this.#nativeOptionName(option)).includes(wanted)) return true;
    }
    return false;
  }

  #isElementVisible(element) {
    if (!element || !element.isConnected) return false;
    try {
      const style = this.window.getComputedStyle?.(element);
      if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
    } catch {
      // A detached node or a test double without computed styles is not
      // evidence that the native option is usable.
    }
    return true;
  }

  #nativeOptionName(option) {
    const clone = option.cloneNode(true);
    for (const decoration of clone.querySelectorAll('[aria-hidden="true"], .es-num, img')) {
      decoration.remove();
    }
    return String(clone.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  #nativeExactOption(input, canonicalName) {
    if (!this.#nativeHasOptions(input)) return null;
    const wanted = normalizeName(canonicalName);
    if (!wanted) return null;
    const list = this.#nativeList(input);
    if (!list) return null;
    const selector = input.matches(SEL.commanderInput) ? SEL.commanderOption : SEL.comboOption;
    for (const option of list.querySelectorAll(selector)) {
      if (!this.#isElementVisible(option)) continue;
      if (normalizeName(this.#nativeOptionName(option)) === wanted) return option;
    }
    return null;
  }

  #setNativeSuppressed(controller, suppressed) {
    if (!suppressed) {
      const root = controller.suppressedRoot;
      if (root) restoreAttribute(root, NATIVE_ATTRIBUTE, controller.suppressedPrevious);
      controller.suppressedRoot = null;
      controller.suppressedPrevious = null;
      return;
    }
    const root = this.#nativeRoot(controller.input);
    if (!root) return;
    if (controller.suppressedRoot && controller.suppressedRoot !== root) {
      restoreAttribute(
        controller.suppressedRoot,
        NATIVE_ATTRIBUTE,
        controller.suppressedPrevious,
      );
      controller.suppressedRoot = null;
      controller.suppressedPrevious = null;
    }
    if (!controller.suppressedRoot) {
      controller.suppressedRoot = root;
      controller.suppressedPrevious = readAttribute(root, NATIVE_ATTRIBUTE);
    }
    if (root.getAttribute(NATIVE_ATTRIBUTE) !== 'suppressed') {
      root.setAttribute(NATIVE_ATTRIBUTE, 'suppressed');
    }
  }

  #ensureHost(controller) {
    if (controller.host) return;
    const host = this.document.createElement('div');
    host.id = `es-zh-card-search-host-${++hostSequence}`;
    host.setAttribute('data-es-zh-owned', '');
    host.hidden = true;
    host.style.position = 'fixed';
    host.style.left = '0px';
    host.style.top = '0px';
    host.style.width = '0px';
    host.style.zIndex = '2147483000';
    host.style.pointerEvents = 'none';
    const shadow = host.attachShadow({ mode: 'open' });
    const style = make(this.document, 'style');
    style.textContent = PANEL_CSS;

    const panel = make(this.document, 'div', 'panel');
    panel.hidden = true;
    panel.addEventListener('pointerdown', (event) => event.stopPropagation());
    panel.addEventListener('click', (event) => event.stopPropagation());
    const head = make(this.document, 'div', 'head');
    const brand = make(this.document, 'span', 'brand', 'MTGCH');
    const hint = make(this.document, 'span', 'hint', '中文名 · 别称 · 拼音');
    head.append(brand, hint);
    const list = make(this.document, 'ul', 'list');
    list.id = `${host.id}-list`;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', '中文牌名与别称候选');
    list.hidden = true;
    const status = make(this.document, 'p', 'status');
    status.setAttribute('role', 'status');
    status.hidden = true;
    const footer = make(this.document, 'div', 'footer');
    footer.hidden = true;
    panel.append(head, list, status, footer);

    const toast = make(this.document, 'div', 'toast');
    toast.setAttribute('role', 'status');
    toast.hidden = true;
    shadow.append(style, panel, toast);

    controller.host = host;
    controller.shadow = shadow;
    controller.panel = panel;
    controller.list = list;
    controller.status = status;
    controller.footer = footer;
    controller.toast = toast;
    this.document.body.append(host);
    this.#applyTheme(controller);
  }

  #applyTheme(controller) {
    if (controller.host) controller.host.setAttribute('data-es-theme', this.theme);
  }

  #showPanel(controller) {
    if (this.active && this.active !== controller) this.#cancelQuery(this.active);
    controller.host.hidden = false;
    controller.panel.hidden = false;
    this.#clearToast(controller);
    if (!controller.ariaBackup) {
      controller.ariaBackup = {
        expanded: readAttribute(controller.input, 'aria-expanded'),
        controls: readAttribute(controller.input, 'aria-controls'),
        activeDescendant: readAttribute(controller.input, 'aria-activedescendant'),
      };
    }
    this.active = controller;
    this.#enforceAria(controller);
    this.#position(controller);
  }

  #preparePanel(controller) {
    this.#ensureHost(controller);
    controller.panel.setAttribute('aria-busy', 'false');
    controller.list.replaceChildren();
    controller.list.hidden = true;
    controller.status.hidden = true;
    controller.status.classList.remove('is-error');
    controller.footer.hidden = true;
  }

  #renderLoading(controller) {
    this.#ensureHost(controller);
    this.#preparePanel(controller);
    controller.items = [];
    controller.count = 0;
    controller.highlighted = -1;
    controller.mode = 'loading';
    controller.status.textContent = '正在查询 mtgch…';
    controller.status.hidden = false;
    controller.panel.setAttribute('aria-busy', 'true');
    this.#showPanel(controller);
  }

  #renderMessage(controller, mode, text) {
    this.#ensureHost(controller);
    this.#preparePanel(controller);
    controller.items = [];
    controller.highlighted = -1;
    controller.mode = mode;
    controller.status.textContent = text;
    controller.status.hidden = false;
    controller.status.classList.toggle('is-error', mode === 'error');
    this.#showPanel(controller);
  }

  #renderItems(controller) {
    this.#ensureHost(controller);
    this.#preparePanel(controller);
    controller.mode = 'list';
    for (const [index, suggestion] of controller.items.entries()) {
      const option = make(this.document, 'li', 'option');
      option.id = `${controller.list.id}-opt-${index}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', index === controller.highlighted ? 'true' : 'false');
      const primary = make(this.document, 'div', 'zh', suggestion.display);
      option.append(primary);
      if (suggestion.secondary) option.append(make(this.document, 'div', 'en', suggestion.secondary));
      option.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        controller.pressUntil = Date.now() + 500;
      });
      option.addEventListener('pointerenter', () => {
        if (controller.mode !== 'list' || controller.highlighted === index) return;
        controller.highlighted = index;
        this.#updateHighlight(controller);
      });
      option.addEventListener('click', (event) => {
        event.stopPropagation();
        this.#choose(controller, suggestion);
      });
      controller.list.append(option);
    }
    controller.list.hidden = false;
    const total = controller.items.length;
    const count = controller.count > total
      ? `共 ${controller.count} 个候选，显示前 ${total} 个`
      : `${total} 个候选`;
    controller.footer.textContent = `${count} · 来自 mtgch · ↑↓ 选择，Enter 确认`;
    controller.footer.hidden = false;
    this.#showPanel(controller);
  }

  #updateHighlight(controller) {
    const options = controller.list?.querySelectorAll('[role="option"]') ?? [];
    for (const [index, option] of [...options].entries()) {
      option.setAttribute('aria-selected', index === controller.highlighted ? 'true' : 'false');
    }
    this.#enforceAria(controller);
    const active = options[controller.highlighted];
    if (active && typeof active.scrollIntoView === 'function') {
      active.scrollIntoView({ block: 'nearest' });
    }
  }

  #enforceAria(controller) {
    if (this.active !== controller) return;
    const { input } = controller;
    if (input.getAttribute('aria-expanded') !== 'true') input.setAttribute('aria-expanded', 'true');
    if (input.getAttribute('aria-controls') !== controller.list.id) {
      input.setAttribute('aria-controls', controller.list.id);
    }
    const active = controller.mode === 'list' && controller.highlighted >= 0
      ? controller.list.children[controller.highlighted]
      : null;
    if (active && active.id) {
      if (input.getAttribute('aria-activedescendant') !== active.id) {
        input.setAttribute('aria-activedescendant', active.id);
      }
    } else if (input.hasAttribute('aria-activedescendant')) {
      input.removeAttribute('aria-activedescendant');
    }
  }

  #restoreAria(controller) {
    const backup = controller.ariaBackup;
    if (!backup) return;
    controller.ariaBackup = null;
    const { input } = controller;
    restoreAttribute(input, 'aria-expanded', backup.expanded);
    restoreAttribute(input, 'aria-controls', backup.controls);
    restoreAttribute(input, 'aria-activedescendant', backup.activeDescendant);
    if (!this.#nativeHasOptions(input)) return;
    input.setAttribute('aria-expanded', 'true');
    const list = this.#nativeList(input);
    if (list?.id) input.setAttribute('aria-controls', list.id);
    const highlighted = list?.querySelector('[role="option"][aria-selected="true"]');
    if (highlighted?.id) input.setAttribute('aria-activedescendant', highlighted.id);
    else input.removeAttribute('aria-activedescendant');
  }

  #hidePopup(controller) {
    if (controller.panel) controller.panel.hidden = true;
    if (controller.host && !controller.toastVisible) controller.host.hidden = true;
    if (controller.panel) controller.panel.setAttribute('aria-busy', 'false');
    if (controller.list) {
      controller.list.replaceChildren();
      controller.list.hidden = true;
    }
    if (controller.status) {
      controller.status.textContent = '';
      controller.status.hidden = true;
      controller.status.classList.remove('is-error');
    }
    if (controller.footer) controller.footer.hidden = true;
    this.#restoreAria(controller);
    if (this.active === controller) this.active = null;
    controller.items = [];
    controller.count = 0;
    controller.highlighted = -1;
    controller.mode = null;
    this.#setNativeSuppressed(controller, false);
  }

  #position(controller) {
    if (!controller.host || controller.host.hidden) return;
    const rect = controller.input.getBoundingClientRect();
    const viewportWidth = this.window.innerWidth
      || this.document.documentElement?.clientWidth
      || 1024;
    const viewportHeight = this.window.innerHeight
      || this.document.documentElement?.clientHeight
      || 768;
    const box = !controller.panel.hidden ? controller.panel : controller.toast;
    const available = Math.max(160, viewportWidth - POSITION_MARGIN * 2);
    const width = Math.min(Math.max(rect.width || 0, 280), available);
    const left = clamp(
      rect.left || 0,
      POSITION_MARGIN,
      Math.max(POSITION_MARGIN, viewportWidth - width - POSITION_MARGIN),
    );
    controller.host.style.width = `${width}px`;
    controller.host.style.left = `${left}px`;
    const height = box?.getBoundingClientRect?.().height || 0;
    let top = (rect.bottom ?? 0) + POSITION_GAP;
    const above = (rect.top ?? 0) - height - POSITION_GAP;
    if (top + height > viewportHeight - POSITION_MARGIN && above >= POSITION_MARGIN) {
      top = above;
    } else {
      top = clamp(
        top,
        POSITION_MARGIN,
        Math.max(POSITION_MARGIN, viewportHeight - height - POSITION_MARGIN),
      );
    }
    controller.host.style.top = `${top}px`;
  }

  #schedulePosition() {
    if (!this.started || this.positionTimer !== null) return;
    this.positionTimer = this.window.setTimeout(() => {
      this.positionTimer = null;
      for (const controller of this.controllers) {
        if (controller.host && !controller.host.hidden) this.#position(controller);
      }
    }, 0);
  }

  #handleViewportChange() {
    if (!this.started) return;
    for (const controller of [...this.controllers]) {
      if (!controller.input.isConnected) {
        this.#disposeController(controller);
        continue;
      }
      if (controller.host && !controller.host.hidden) this.#position(controller);
    }
  }

  #handleMutations() {
    if (!this.started) return;
    this.#adoptActiveInput();
    for (const controller of [...this.controllers]) {
      if (!controller.input.isConnected) {
        this.#disposeController(controller);
        continue;
      }
      if (
        !controller.composing
        && !controller.bridge
        && this.document.activeElement === controller.input
        && controller.input.value !== controller.lastSeenValue
      ) {
        this.#startFromValue(controller);
      }
      if (controller.bridge) this.#checkBridge(controller);
      if (
        controller.query
        && !containsHan(controller.query)
        && (this.active === controller
          || controller.timer !== null
          || controller.fallbackTimer !== null)
        && this.#nativeMatchesQuery(controller.input, controller.query)
      ) {
        this.#cancelToNative(controller);
      }
      if (this.active === controller) this.#enforceAria(controller);
    }
    if (this.active?.host) this.#position(this.active);
  }

  #adoptActiveInput() {
    if (!this.started) return;
    const active = this.document.activeElement;
    if (!this.#isInput(active)) return;
    const controller = this.#controllerFor(active);
    if (controller.composing || controller.bridge) return;
    if (!controller.initialized || controller.lastSeenValue !== active.value) {
      this.#startFromValue(controller);
    }
  }

  #choose(controller, suggestion) {
    if (!this.started || this.active !== controller || controller.mode !== 'list') return;
    if (!suggestion?.english) return;
    const { input } = controller;
    const desired = `${controller.prefix}${suggestion.english}`;
    controller.generation += 1;
    this.#clearQueryTimers(controller);
    this.#hidePopup(controller);
    this.#clearToast(controller);
    this.#ensureHost(controller);
    this.#setInputValue(input, desired);
    controller.lastSeenValue = desired;
    const bridge = {
      canonical: suggestion.english,
      desired,
      deadline: Date.now() + this.bridgeTimeoutMs,
      timer: null,
    };
    controller.bridge = bridge;
    try {
      input.focus({ preventScroll: true });
    } catch {
      input.focus();
    }
    this.#dispatchValueInput(input, desired);
    bridge.timer = this.window.setTimeout(() => this.#pollBridge(controller, bridge), 0);
  }

  #setInputValue(input, value) {
    const prototype = this.window.HTMLInputElement?.prototype;
    const descriptor = prototype ? Object.getOwnPropertyDescriptor(prototype, 'value') : null;
    if (descriptor?.set) descriptor.set.call(input, value);
    else input.value = value;
  }

  #dispatchValueInput(input, value) {
    let event;
    try {
      const InputEventCtor = this.window.InputEvent;
      if (typeof InputEventCtor === 'function') {
        event = new InputEventCtor('input', {
          bubbles: true,
          inputType: 'insertReplacementText',
          data: value,
        });
      }
    } catch {
      event = null;
    }
    if (!event) {
      event = new this.window.Event('input', { bubbles: true });
    }
    this.programmaticEvents.add(event);
    try {
      input.dispatchEvent(event);
    } finally {
      this.programmaticEvents.delete(event);
    }
  }

  #pollBridge(controller, bridge) {
    bridge.timer = null;
    if (!this.started || controller.bridge !== bridge) return;
    this.#checkBridge(controller);
    if (controller.bridge !== bridge) return;
    if (Date.now() >= bridge.deadline) {
      this.#finishBridge(controller, false);
      return;
    }
    bridge.timer = this.window.setTimeout(
      () => this.#pollBridge(controller, bridge),
      this.bridgePollMs,
    );
  }

  #checkBridge(controller) {
    const bridge = controller.bridge;
    if (!bridge) return;
    if (!controller.input.isConnected) {
      this.#finishBridge(controller, false, { notify: false });
      return;
    }
    const option = this.#nativeExactOption(controller.input, bridge.canonical);
    if (!option) return;
    this.#finishBridge(controller, true);
    try {
      option.click();
    } catch (error) {
      this.onError(error);
      this.#showToast(controller, '已换成英文牌名，请从站点列表中选择。');
    }
  }

  #finishBridge(controller, success, { notify = true } = {}) {
    const bridge = controller.bridge;
    if (!bridge) return;
    if (bridge.timer !== null) {
      this.window.clearTimeout(bridge.timer);
      bridge.timer = null;
    }
    controller.bridge = null;
    if (!success && notify) {
      this.#showToast(controller, '已换成英文牌名，请从站点列表中选择。');
    }
  }

  #abortBridge(controller) {
    this.#finishBridge(controller, false, { notify: false });
  }

  #showToast(controller, message) {
    this.#ensureHost(controller);
    this.#clearToast(controller);
    controller.toast.textContent = message;
    controller.toast.hidden = false;
    controller.toastVisible = true;
    controller.host.hidden = false;
    this.#position(controller);
    controller.toastTimer = this.window.setTimeout(() => {
      controller.toastTimer = null;
      this.#clearToast(controller);
    }, this.toastMs);
  }

  #clearToast(controller) {
    if (controller.toastTimer !== null) {
      this.window.clearTimeout(controller.toastTimer);
      controller.toastTimer = null;
    }
    controller.toastVisible = false;
    if (controller.toast) {
      controller.toast.hidden = true;
      controller.toast.textContent = '';
    }
    if (controller.host && controller.panel?.hidden) controller.host.hidden = true;
  }

  #disposeController(controller) {
    controller.generation += 1;
    this.#clearQueryTimers(controller);
    this.#finishBridge(controller, false, { notify: false });
    this.#clearToast(controller);
    this.#hidePopup(controller);
    controller.host?.remove();
    controller.host = null;
    controller.shadow = null;
    controller.panel = null;
    controller.list = null;
    controller.status = null;
    controller.footer = null;
    controller.toast = null;
    this.controllers.delete(controller);
    this.controllersByInput.delete(controller.input);
  }
}
