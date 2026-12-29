import { clamp } from '../util.js';
import {
  displayFaces,
  untranslatedFields,
} from './records.js';
import { CARD_IMAGE_SELECTOR } from './selectors.js';

const OVERLAY_CSS = `
:host {
  all: initial;
  color-scheme: light;
}
:host([data-es-theme="dark"]) { color-scheme: dark; }
.panel {
  --background: #fffdf8;
  --foreground: #241d14;
  --muted: #6e6254;
  --quiet: #8d8070;
  --border: #d8cbb5;
  --accent: #8b5a12;
  --accent-soft: #f6e8cb;
  --shadow: 0 18px 50px rgba(20, 14, 5, 0.28);
  position: fixed;
  top: 0;
  left: 0;
  box-sizing: border-box;
  width: min(390px, calc(100vw - 24px));
  max-height: min(72vh, 640px);
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  pointer-events: auto;
  background: var(--background);
  color: var(--foreground);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: var(--shadow);
  font-family: "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  font-size: 14px;
  line-height: 1.6;
  text-align: left;
  z-index: 1;
}
:host([data-es-theme="dark"]) .panel {
  --background: #1b1814;
  --foreground: #f1e7d5;
  --muted: #c4b6a0;
  --quiet: #9d8f7d;
  --border: #4a4034;
  --accent: #e4b25b;
  --accent-soft: #32281b;
  --shadow: 0 18px 55px rgba(0, 0, 0, 0.55);
}
[hidden] { display: none !important; }
.top {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  flex-shrink: 0;
  padding: 14px 14px 8px 16px;
  border-bottom: 1px solid var(--border);
}
.top-copy { min-width: 0; flex: 1; }
.kicker {
  color: var(--accent);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  line-height: 1.4;
}
h2 {
  margin: 2px 0 0;
  font-size: 18px;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.original-name {
  margin-top: 2px;
  color: var(--quiet);
  font-size: 12px;
  overflow-wrap: anywhere;
}
.actions { display: flex; flex-shrink: 0; gap: 4px; }
button {
  box-sizing: border-box;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12px;
  line-height: 1.4;
  padding: 4px 8px;
  cursor: pointer;
}
button:hover, button:focus-visible {
  border-color: var(--accent);
  color: var(--foreground);
  outline: none;
}
button[aria-pressed="true"] {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--foreground);
}
.body {
  flex: 1 1 auto;
  min-height: 0;
  padding: 10px 16px 14px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}
.status {
  margin: 0;
  color: var(--muted);
}
.status strong { color: var(--foreground); }
.hint {
  margin: 6px 0 0;
  color: var(--quiet);
  font-size: 12px;
}
.face + .face {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed var(--border);
}
h3 {
  margin: 0 0 2px;
  font-size: 15px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.type {
  margin: 0 0 6px;
  color: var(--muted);
  font-size: 13px;
  overflow-wrap: anywhere;
}
.text {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 14px;
}
.fallback {
  margin: 8px 0 0;
  padding: 6px 8px;
  border-left: 2px solid var(--accent);
  background: var(--accent-soft);
  color: var(--muted);
  font-size: 12px;
}
.source-note {
  margin: 10px 0 0;
  color: var(--quiet);
  font-size: 12px;
}
.retry-row { margin-top: 10px; }
.retry {
  border-color: var(--accent);
  color: var(--foreground);
  padding: 6px 12px;
  font-size: 13px;
}
.original {
  margin-top: 12px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
  color: var(--quiet);
  font-size: 12px;
}
.original summary {
  cursor: pointer;
  color: var(--muted);
}
.original-face { margin-top: 8px; }
.original-face h4 {
  margin: 0 0 2px;
  color: var(--muted);
  font-size: 12px;
  overflow-wrap: anywhere;
}
.original-face .type { font-size: 12px; }
.original-face .text { color: var(--muted); font-size: 12px; }
.footer {
  margin-top: 12px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
  color: var(--quiet);
  font-size: 11px;
}
@keyframes es-card-preview-in {
  0% { opacity: 0; transform: scale(0.95); }
  100% { opacity: 1; transform: scale(1); }
}
.panel.preview-enter {
  animation: es-card-preview-in 150ms ease-out both;
}
`;

function element(document, tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export class CardOverlay {
  constructor({
    document,
    window,
    onRetry = () => {},
    onHide = () => {},
    resolveNativePreview = null,
  }) {
    this.document = document;
    this.window = window;
    this.onRetry = onRetry;
    this.onHide = onHide;
    this.resolveNativePreview = resolveNativePreview;
    this.host = document.createElement('div');
    this.host.setAttribute('data-es-zh-owned', '');
    this.host.setAttribute('data-es-zh-overlay', '');
    this.host.style.cssText = [
      'all: initial',
      'position: fixed',
      'top: 0',
      'left: 0',
      'width: 0',
      'height: 0',
      'z-index: 2147483646',
      'pointer-events: none',
    ].join(';');
    this.shadow = this.host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = OVERLAY_CSS;
    this.shadow.append(style);

    this.panel = element(document, 'section', 'panel');
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'region');
    this.panel.setAttribute('aria-label', '卡牌中文译文');
    this.panel.setAttribute('aria-live', 'polite');
    this.shadow.append(this.panel);

    this.current = null;
    this.fallbackElement = null;
    this.fallbackRect = null;
    this.nativeMatch = null;
    this.pinned = false;
    this.repositionScheduled = false;
    this.viewportHandler = () => this.scheduleReposition();
    window.addEventListener?.('resize', this.viewportHandler, { passive: true });
    window.addEventListener?.('scroll', this.viewportHandler, true);
    this.#installPropagationGuards();
  }

  mount() {
    if (!this.host.isConnected) {
      (this.document.body ?? this.document.documentElement).append(this.host);
    }
  }

  isOpen() {
    return Boolean(this.current) && !this.panel.hidden;
  }

  setTheme(theme) {
    this.host.setAttribute('data-es-theme', theme === 'dark' ? 'dark' : 'light');
  }

  containsEvent(event) {
    return Boolean(event.composedPath?.().includes(this.host));
  }

  /**
   * True while the reader is deliberately using the panel: pinned, hovering
   * it, or focused inside it. Used to keep an already-open translation box
   * usable when the site's big preview closes because the pointer moved away
   * from the card.
   */
  isInteracting() {
    if (this.pinned) return true;
    try {
      if (this.host.matches?.(':hover')) return true;
    } catch {
      // Some DOM implementations do not support :hover in matches().
    }
    if (this.shadow?.activeElement) return true;
    const active = this.document.activeElement;
    return Boolean(active && (active === this.host || this.host.contains(active)));
  }

  openLoading(name, anchorElement) {
    this.mount();
    this.current = { name, token: Symbol(name) };
    this.fallbackElement = anchorElement;
    this.fallbackRect = this.#safeRect(anchorElement);
    this.nativeMatch = null;
    this.pinned = false;
    this.#refreshNativePreview();
    this.#clearPanelSize();
    this.panel.hidden = false;
    this.#renderHeader(name);
    const body = element(this.document, 'div', 'body');
    const status = element(this.document, 'p', 'status', '正在向 mtgch 获取中文译文…');
    status.setAttribute('role', 'status');
    body.append(status);
    this.#renderFooter(body);
    this.#replaceBody(body);
    this.reposition();
    if (this.panel.classList.contains('card-sized')) this.#restartEnterAnimation();
  }

  setValue(name, value, anchorElement) {
    if (!this.current || this.current.name !== name) return;
    if (anchorElement) {
      this.fallbackElement = anchorElement;
      const rect = this.#safeRect(anchorElement);
      if (rect) this.fallbackRect = rect;
    }
    this.panel.hidden = false;
    this.#renderHeader(name, value);
    const body = element(this.document, 'div', 'body');
    this.#renderValue(body, name, value);
    this.#renderFooter(body);
    this.#replaceBody(body);
    this.reposition();
  }

  setLoading(name) {
    if (!this.current || this.current.name !== name) return;
    this.#renderHeader(name);
    const body = element(this.document, 'div', 'body');
    const status = element(this.document, 'p', 'status', '正在向 mtgch 获取中文译文…');
    status.setAttribute('role', 'status');
    body.append(status);
    this.#renderFooter(body);
    this.#replaceBody(body);
    this.reposition();
  }

  hide(force = false) {
    if (!this.current) return;
    if (this.pinned && !force) return;
    this.current = null;
    this.fallbackElement = null;
    this.fallbackRect = null;
    this.nativeMatch = null;
    this.pinned = false;
    this.panel.hidden = true;
    this.panel.replaceChildren();
    this.#clearPanelSize();
    this.panel.style.left = '';
    this.panel.style.top = '';
    this.panel.classList.remove('preview-enter');
    this.onHide();
  }

  /**
   * Re-check endstep's own large card preview. It is mounted in a portal after
   * the hover starts, so the localizer calls this while a preview is opening.
   */
  refreshPreviewAnchor() {
    if (!this.current || this.panel.hidden) return false;
    const found = this.#refreshNativePreview();
    this.reposition();
    return found;
  }

  scheduleReposition() {
    if (this.repositionScheduled) return;
    this.repositionScheduled = true;
    const run = () => {
      this.repositionScheduled = false;
      this.reposition();
    };
    if (typeof this.window?.requestAnimationFrame === 'function') {
      this.window.requestAnimationFrame(run);
    } else {
      setTimeout(run, 0);
    }
  }

  reposition() {
    if (!this.current || this.panel.hidden) return;
    const margin = 12;
    const gap = 12;
    const viewportWidth = Number(this.window.innerWidth) || 0;
    const viewportHeight = Number(this.window.innerHeight) || 0;
    if (viewportWidth <= 0 || viewportHeight <= 0) return;

    this.#refreshNativePreview();

    let width;
    let height;
    let placementRect;
    let anchorTop;
    if (this.nativeMatch) {
      const { cardRect, placementRect: nativePlacement } = this.nativeMatch;
      if (!cardRect) return;
      width = cardRect.width;
      height = cardRect.height;
      placementRect = nativePlacement ?? cardRect;
      anchorTop = cardRect.top;
      this.#applyCardSize(width, height);
    } else {
      const fallback = this.fallbackElement?.isConnected
        ? this.#safeRect(this.fallbackElement)
        : this.fallbackRect;
      if (!fallback) return;
      placementRect = fallback;
      anchorTop = fallback.top;
      if (this.#isLargeCardImage(this.fallbackElement, fallback)) {
        width = fallback.width;
        height = fallback.height;
        this.#applyCardSize(width, height);
      } else {
        this.#clearPanelSize();
        this.panel.style.left = '0px';
        this.panel.style.top = '0px';
        const panelRect = this.panel.getBoundingClientRect();
        width = panelRect.width || 390;
        height = panelRect.height || 260;
      }
    }

    let left;
    if (placementRect.right + gap + width <= viewportWidth - margin) {
      left = placementRect.right + gap;
    } else if (placementRect.left - gap - width >= margin) {
      left = placementRect.left - gap - width;
    } else {
      left = clamp(placementRect.left, margin, Math.max(margin, viewportWidth - width - margin));
    }
    const top = clamp(anchorTop, margin, Math.max(margin, viewportHeight - height - margin));
    this.panel.style.left = `${left}px`;
    this.panel.style.top = `${top}px`;
  }

  #refreshNativePreview() {
    if (!this.current || typeof this.resolveNativePreview !== 'function') return false;
    const match = this.resolveNativePreview(this.current.name);
    if (!match?.cardElement?.isConnected) return false;
    this.nativeMatch = match;
    return true;
  }

  #applyCardSize(width, height) {
    this.panel.classList.add('card-sized');
    this.panel.style.width = `${width}px`;
    this.panel.style.height = `${height}px`;
    this.panel.style.maxHeight = 'none';
  }

  #clearPanelSize() {
    this.panel.classList.remove('card-sized');
    this.panel.classList.remove('preview-enter');
    this.panel.style.width = '';
    this.panel.style.height = '';
    this.panel.style.maxHeight = '';
  }

  #restartEnterAnimation() {
    this.panel.classList.remove('preview-enter');
    // Force a style flush so reusing the panel for the next hovered card
    // restarts the entrance animation.
    void this.panel.offsetWidth;
    this.panel.classList.add('preview-enter');
  }

  #isLargeCardImage(element, rect) {
    if (!element?.matches?.(CARD_IMAGE_SELECTOR)) return false;
    if (rect.width < 180 || rect.height < 240) return false;
    const ratio = rect.width / rect.height;
    return ratio > 0.45 && ratio < 1.05;
  }

  #safeRect(element) {
    try {
      const rect = element.getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) return null;
      return {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      };
    } catch {
      return null;
    }
  }

  #installPropagationGuards() {
    this.panel.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      this.hide(true);
    });
    const stop = (event) => event.stopPropagation();
    for (const type of ['click', 'pointerdown', 'keydown', 'wheel']) {
      this.panel.addEventListener(type, stop);
    }
  }

  #renderHeader(name, value) {
    const top = element(this.document, 'div', 'top');
    const copy = element(this.document, 'div', 'top-copy');
    copy.append(element(this.document, 'div', 'kicker', '中文卡牌译文'));
    let title = name;
    let original = name;
    if (value?.status === 'ok' && value.record) {
      title = this.#panelTitle(value) ?? name;
      original = value.record.en;
    }
    copy.append(element(this.document, 'h2', '', title));
    if (original && original !== title) {
      copy.append(element(this.document, 'div', 'original-name', `原文：${original}`));
    }

    const actions = element(this.document, 'div', 'actions');
    const pin = element(this.document, 'button', '', this.pinned ? '已固定' : '固定');
    pin.type = 'button';
    pin.setAttribute('aria-pressed', String(this.pinned));
    pin.setAttribute('aria-label', this.pinned ? '取消固定译文' : '固定译文');
    pin.addEventListener('click', () => {
      this.pinned = !this.pinned;
      pin.textContent = this.pinned ? '已固定' : '固定';
      pin.setAttribute('aria-pressed', String(this.pinned));
      pin.setAttribute('aria-label', this.pinned ? '取消固定译文' : '固定译文');
    });
    const close = element(this.document, 'button', '', '关闭');
    close.type = 'button';
    close.setAttribute('aria-label', '关闭卡牌译文');
    close.addEventListener('click', () => this.hide(true));
    actions.append(pin, close);
    top.append(copy, actions);
    this.panel.replaceChildren(top);
  }

  #panelTitle(value) {
    if (!value?.record) return null;
    if (value.faceIndex === null || value.faceIndex === undefined) return value.record.zh;
    return value.record.faces[value.faceIndex]?.zhName ?? value.record.zh;
  }

  #replaceBody(body) {
    const existing = this.panel.querySelector(':scope > .body');
    if (existing) existing.replaceWith(body);
    else this.panel.append(body);
  }

  #renderValue(body, name, value) {
    if (!value || value.status === 'error') {
      const error = value?.error;
      let hint = '请稍后再试。';
      if (error?.code === 'rate_limited') hint = 'mtgch 请求已达频率限制，稍后会自动恢复。';
      else if (error?.code === 'server') hint = 'mtgch 服务暂时不可用，请稍后再试。';
      else if (error?.code === 'network') hint = '无法连接 mtgch，请检查网络后重试。';
      else if (error?.code === 'invalid_response') hint = 'mtgch 返回了无法识别的数据格式。';
      else if (error?.code === 'gm_unavailable') {
        hint = '当前油猴管理器没有向脚本提供跨域请求 API。请改用 Tampermonkey 或 Violentmonkey，并重新安装脚本。';
      }
      body.append(element(
        this.document,
        'p',
        'status',
        `译文暂时获取失败。${hint}`,
      ));
      const row = element(this.document, 'div', 'retry-row');
      const retry = element(this.document, 'button', 'retry', '重试');
      retry.type = 'button';
      retry.addEventListener('click', () => {
        this.setLoading(name);
        this.onRetry(name);
      });
      row.append(retry);
      body.append(row);
      return;
    }

    if (value.status === 'missing') {
      body.append(element(
        this.document,
        'p',
        'status',
        'mtgch 中没有找到与这张牌名称完全一致的条目。为避免误译，这里保留英文原文。',
      ));
      body.append(element(this.document, 'p', 'hint', '自定义牌、未收录的新牌或名称有差异的牌可能出现这种情况。'));
      return;
    }

    if (value.status === 'ambiguous') {
      body.append(element(
        this.document,
        'p',
        'status',
        'mtgch 中有多张同名卡牌，无法确定当前是哪一张。为避免套用错误的效果，这里保留英文原文。',
      ));
      return;
    }

    if (value.status === 'untranslated') {
      body.append(element(
        this.document,
        'p',
        'status',
        'mtgch 已收录这张牌，但暂未提供中文译文。以下为英文原文。',
      ));
    } else if (value.status !== 'ok') {
      body.append(element(this.document, 'p', 'status', '目前没有可显示的译文。'));
      return;
    }

    if (!value.record) return;
    const faces = displayFaces(value);
    for (const face of faces) {
      const section = element(this.document, 'section', 'face');
      if (faces.length > 1) {
        section.append(element(this.document, 'h3', '', face.zhName));
      }
      if (face.zhType) {
        section.append(element(this.document, 'p', 'type', face.zhType));
      }
      if (face.zhText) {
        section.append(element(this.document, 'p', 'text', face.zhText));
      }
      const fields = untranslatedFields(face);
      if (fields.length > 0 && value.status === 'ok') {
        section.append(element(
          this.document,
          'p',
          'fallback',
          `以下字段暂无中文译文，显示英文原文：${fields.join('、')}。`,
        ));
      }
      body.append(section);
    }

    if (value.status === 'ok' && (value.record.zhSource === 'printed' || value.record.zhSource === 'mixed')) {
      body.append(element(
        this.document,
        'p',
        'source-note',
        '部分或全部文本取自中文印刷版；规范 Oracle 译文缺失时以此补充。',
      ));
    }

    if (value.record.faces.some((face) => face.enType || face.enText)) {
      const details = element(this.document, 'details', 'original');
      details.append(element(this.document, 'summary', '', '查看英文原文'));
      for (const face of value.record.faces) {
        const original = element(this.document, 'div', 'original-face');
        original.append(element(this.document, 'h4', '', face.enName));
        if (face.enType) original.append(element(this.document, 'p', 'type', face.enType));
        if (face.enText) original.append(element(this.document, 'p', 'text', face.enText));
        details.append(original);
      }
      body.append(details);
    }
  }

  #renderFooter(body) {
    body.append(element(
      this.document,
      'div',
      'footer',
      '译文来源：mtgch.com · 实时获取',
    ));
  }
}
