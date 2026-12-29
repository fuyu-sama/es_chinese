import {
  displayFaces,
  untranslatedFields,
} from './records.js';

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
  position: relative;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  max-height: none;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  pointer-events: none;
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
.panel.docked {
  box-shadow: none;
  font-size: 14px;
}
.panel.docked h2 { font-size: 1.38em; line-height: 1.3; }
.panel.docked .original-name { font-size: 0.79em; line-height: 1.4; }
.panel.docked h3 { font-size: 1.07em; line-height: 1.35; }
.panel.docked .type { font-size: 0.93em; }
.panel.docked .text { font-size: 1em; line-height: 1.55; }
.panel.docked .status { font-size: 1em; }
.panel.docked .fallback,
.panel.docked .hint,
.panel.docked .source-note,
.panel.docked .footer { font-size: 0.82em; line-height: 1.45; }
.panel.docked .body {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  overscroll-behavior: auto;
  scrollbar-gutter: auto;
}
.panel.docked .face { flex: 0 0 auto; }
.panel.docked .footer {
  margin-top: auto;
  padding-top: 8px;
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
    onHide = () => {},
    resolveNativePreview = null,
  }) {
    this.document = document;
    this.window = window;
    this.onHide = onHide;
    this.resolveNativePreview = resolveNativePreview;
    this.host = document.createElement('div');
    this.host.setAttribute('data-es-zh-owned', '');
    this.host.setAttribute('data-es-zh-overlay', '');
    this.shadow = this.host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = OVERLAY_CSS;
    this.shadow.append(style);

    this.panel = element(document, 'section', 'panel docked');
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'region');
    this.panel.setAttribute('aria-label', '卡牌中文译文');
    this.panel.setAttribute('aria-live', 'polite');
    this.shadow.append(this.panel);

    this.current = null;
    this.nativeMatch = null;
    this.dockedContainer = null;
    this.dockedMeta = null;
    this.repositionScheduled = false;
    this.viewportHandler = () => this.scheduleReposition();
    window.addEventListener?.('resize', this.viewportHandler, { passive: true });
    window.addEventListener?.('scroll', this.viewportHandler, true);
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

  openLoading(name) {
    this.#releaseDocked();
    this.panel.hidden = true;
    this.current = { name, token: Symbol(name) };
    this.nativeMatch = null;
    this.#clearPanelSize();
    if (!this.#refreshNativePreview()) {
      this.current = null;
      this.onHide();
      return;
    }
    this.panel.hidden = false;
    this.#renderHeader(name);
    const body = element(this.document, 'div', 'body');
    const status = element(this.document, 'p', 'status', '正在向 mtgch 获取中文译文…');
    status.setAttribute('role', 'status');
    body.append(status);
    this.#renderFooter(body);
    this.#replaceBody(body);
    this.reposition();
  }

  setValue(name, value) {
    if (!this.current || this.current.name !== name) return;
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

  hide() {
    if (!this.current) return;
    this.current = null;
    this.nativeMatch = null;
    this.panel.hidden = true;
    this.panel.replaceChildren();
    this.#clearPanelSize();
    this.#releaseDocked();
    this.onHide();
  }

  /**
   * Re-check endstep's own large card preview. It is mounted in a portal after
   * the hover starts, so the localizer calls this while a preview is opening.
   */
  refreshPreviewAnchor() {
    if (!this.current || this.panel.hidden) return false;
    if (!this.#refreshNativePreview()) {
      this.hide();
      return false;
    }
    this.#placeCard();
    return true;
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
    if (!this.#refreshNativePreview()) {
      this.hide();
      return;
    }
    this.#placeCard();
  }

  #refreshNativePreview() {
    if (!this.current || typeof this.resolveNativePreview !== 'function') {
      this.nativeMatch = null;
      return false;
    }
    const match = this.resolveNativePreview(this.current.name);
    if (!match?.cardElement?.isConnected || !match.cardRect) {
      this.nativeMatch = null;
      return false;
    }
    this.nativeMatch = match;
    return true;
  }

  #placeCard() {
    const container = this.nativeMatch?.container;
    const cardRect = this.nativeMatch?.cardRect;
    if (!container || !cardRect) return;

    if (this.dockedContainer !== container) {
      this.#releaseDocked();
      this.dockedContainer = container;
      this.dockedMeta = {
        baseWidth: container.getBoundingClientRect().width || cardRect.width,
        originalMinWidth: container.style.minWidth,
        originalMarginLeft: container.style.marginLeft,
        appliedShift: 0,
      };
    }
    const meta = this.dockedMeta;
    if (this.host.parentElement !== container) container.append(this.host);

    let gap = 4;
    try {
      const style = this.window.getComputedStyle?.(container);
      const measured = Number.parseFloat(style?.columnGap || style?.gap || '');
      if (Number.isFinite(measured)) gap = Math.max(0, measured);
    } catch {
      // Keep the site's flex gap fallback.
    }

    const inlineWidth = Number.parseFloat(container.style.width);
    const baseWidth = Number.isFinite(inlineWidth) && inlineWidth > 0
      ? inlineWidth
      : meta.baseWidth;
    const viewportWidth = Number(this.window.innerWidth) || 0;
    const margin = 12;
    const available = viewportWidth > 0
      ? viewportWidth - baseWidth - gap - (margin * 2)
      : 380;
    const panelWidth = Math.max(220, Math.min(380, available));

    this.host.style.cssText = [
      'display:block',
      'position:relative',
      'flex:0 0 auto',
      `width:${panelWidth}px`,
      `height:${cardRect.height}px`,
      'min-width:0',
      'pointer-events:none',
    ].join(';');

    const totalWidth = baseWidth + gap + panelWidth;
    container.style.minWidth = `${totalWidth}px`;

    if (viewportWidth > 0) {
      const rect = container.getBoundingClientRect();
      const baseLeft = rect.left - meta.appliedShift;
      const maximumLeft = Math.max(margin, viewportWidth - margin - totalWidth);
      const desiredLeft = Math.min(Math.max(baseLeft, margin), maximumLeft);
      const shift = desiredLeft - baseLeft;
      meta.appliedShift = shift;
      const originalMargin = Number.parseFloat(meta.originalMarginLeft) || 0;
      container.style.marginLeft = Math.abs(shift) > 0.5
        ? `${originalMargin + shift}px`
        : meta.originalMarginLeft;
    }

    const baseSize = Math.min(16, Math.max(10, panelWidth * (14 / 380)));
    this.panel.style.fontSize = `${baseSize}px`;
    this.#fitCardText(baseSize);
  }

  #fitCardText(baseSize) {
    const body = this.panel.querySelector(':scope > .body');
    if (!body) return;
    let size = baseSize;
    while (size > 6.5 && body.clientHeight > 0 && body.scrollHeight > body.clientHeight + 1) {
      size = Math.max(6.5, size - 0.25);
      this.panel.style.fontSize = `${size}px`;
    }
  }

  #clearPanelSize() {
    this.panel.style.fontSize = '';
  }

  #releaseDocked() {
    if (this.dockedContainer && this.dockedMeta) {
      this.dockedContainer.style.minWidth = this.dockedMeta.originalMinWidth;
      this.dockedContainer.style.marginLeft = this.dockedMeta.originalMarginLeft;
    }
    this.host.remove();
    this.dockedContainer = null;
    this.dockedMeta = null;
  }

  #renderHeader(name, value) {
    const top = element(this.document, 'div', 'top');
    const copy = element(this.document, 'div', 'top-copy');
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
    top.append(copy);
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
      body.append(element(
        this.document,
        'p',
        'hint',
        '移开后再悬停可自动重试。',
      ));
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

  }

  #renderFooter(body) {
    body.append(element(
      this.document,
      'div',
      'footer',
      '译文来源：mtgch.com',
    ));
  }
}
