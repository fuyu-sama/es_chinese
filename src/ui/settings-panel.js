const SETTINGS_CSS = `
:host {
  all: initial;
  color-scheme: light;
}
:host([data-es-theme="dark"]) { color-scheme: dark; }
[hidden] { display: none !important; }
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(7, 6, 4, 0.72);
  -webkit-backdrop-filter: blur(3px);
  backdrop-filter: blur(3px);
}
.dialog {
  --background: #fffdf8;
  --panel: #f6f0e4;
  --foreground: #261e14;
  --muted: #695d4e;
  --quiet: #877a68;
  --border: #d8cbb5;
  --accent: #875610;
  --accent-strong: #6e4509;
  --accent-soft: #f5e7c9;
  --danger: #9f3125;
  box-sizing: border-box;
  width: min(580px, 100%);
  max-height: calc(100vh - 40px);
  overflow: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--background);
  color: var(--foreground);
  box-shadow: 0 24px 80px rgba(0, 0, 0, 0.48);
  font-family: "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  font-size: 14px;
  line-height: 1.6;
  text-align: left;
}
:host([data-es-theme="dark"]) .dialog {
  --background: #1c1915;
  --panel: #25211b;
  --foreground: #f2e8d7;
  --muted: #c5b7a1;
  --quiet: #9d8f7d;
  --border: #4a4034;
  --accent: #e4b25b;
  --accent-strong: #f3c670;
  --accent-soft: #32281b;
  --danger: #f09182;
}
.header {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 20px 22px 14px;
  border-bottom: 1px solid var(--border);
}
.header-copy { flex: 1; min-width: 0; }
.kicker {
  color: var(--accent);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.09em;
}
h2 {
  margin: 2px 0 0;
  font-size: 23px;
  line-height: 1.3;
}
.lede {
  margin: 8px 0 0;
  color: var(--muted);
  font-size: 13px;
}
.body { padding: 16px 22px 20px; }
fieldset {
  margin: 0;
  padding: 12px 14px 6px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel);
}
legend {
  padding: 0 6px;
  color: var(--muted);
  font-size: 12px;
  font-weight: 700;
}
.option {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 0 10px;
  cursor: pointer;
}
.option + .option { border-top: 1px dashed var(--border); }
.option input {
  width: 16px;
  height: 16px;
  margin: 3px 0 0;
  accent-color: var(--accent-strong);
  flex-shrink: 0;
}
.option-copy { display: block; min-width: 0; }
.option-title { display: block; font-weight: 600; }
.option-help { display: block; color: var(--muted); font-size: 12px; }
.option.is-disabled { opacity: 0.55; }
button {
  box-sizing: border-box;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: transparent;
  color: var(--foreground);
  font: inherit;
  font-size: 13px;
  line-height: 1.4;
  padding: 7px 12px;
  cursor: pointer;
}
button:hover, button:focus-visible {
  border-color: var(--accent);
  outline: none;
}
button:focus-visible, .option input:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
button.primary {
  background: var(--accent-strong);
  border-color: var(--accent-strong);
  color: #fffaf0;
}
button:disabled { opacity: 0.55; cursor: default; }
.close { flex-shrink: 0; }
.status {
  margin-top: 16px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel);
}
h3 {
  margin: 0 0 4px;
  font-size: 13px;
}
.status-text {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  white-space: pre-line;
}
.action-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}
.action-note {
  min-height: 1.4em;
  margin: 8px 0 0;
  color: var(--muted);
  font-size: 12px;
}
.privacy, .limits {
  margin: 12px 0 0;
  color: var(--quiet);
  font-size: 12px;
}
.privacy strong, .limits strong { color: var(--muted); }
.error { color: var(--danger) !important; }
.dialog a { color: var(--accent); }
`;

function element(document, tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const ERROR_LABELS = {
  network: '无法连接 mtgch',
  rate_limited: 'mtgch 请求达到频率限制',
  server: 'mtgch 服务暂时不可用',
  invalid_response: 'mtgch 返回格式异常',
  gm_unavailable: '当前油猴管理器未提供跨域请求 API',
  http: 'mtgch 拒绝了请求',
  internal: '脚本内部请求异常',
  unknown: '未知错误',
};

/**
 * The settings surface is entirely owned by the userscript. It is appended
 * outside the app root so opening it cannot be reconciled away by React.
 */
export class SettingsPanel {
  constructor({
    document,
    window,
    getSettings,
    onChange,
    onRefresh,
    getStatus,
  }) {
    this.document = document;
    this.window = window;
    this.getSettings = getSettings;
    this.onChange = onChange;
    this.onRefresh = onRefresh;
    this.getStatus = getStatus;
    this.opened = false;
    this.previousFocus = null;
    this.host = null;
    this.shadow = null;
    this.backdrop = null;
    this.dialog = null;
    this.controls = {};
    this.options = {};
    this.statusText = null;
    this.actionNote = null;
    this.refreshButton = null;
    this.handleKeyDown = (event) => this.#onKeyDown(event);
    this.#build();
  }

  open() {
    if (this.opened) return;
    this.opened = true;
    this.previousFocus = this.document.activeElement;
    this.#syncControls();
    this.host.style.display = 'block';
    this.backdrop.hidden = false;
    this.document.addEventListener('keydown', this.handleKeyDown, true);
    this.#updateStatus(this.getStatus?.() ?? {});
    this.actionNote.textContent = '';
    this.window.setTimeout?.(() => {
      this.controls.enabled?.focus();
    }, 0);
  }

  setTheme(theme) {
    this.host.setAttribute('data-es-theme', theme === 'dark' ? 'dark' : 'light');
  }

  close() {
    if (!this.opened) return;
    this.opened = false;
    this.backdrop.hidden = true;
    this.host.style.display = 'none';
    this.document.removeEventListener('keydown', this.handleKeyDown, true);
    const previous = this.previousFocus;
    this.previousFocus = null;
    if (previous?.isConnected && typeof previous.focus === 'function') {
      previous.focus({ preventScroll: true });
    }
  }

  updateStatus(status) {
    this.#updateStatus(status);
  }

  #build() {
    this.host = this.document.createElement('div');
    this.host.setAttribute('data-es-zh-owned', '');
    this.host.setAttribute('data-es-zh-settings', '');
    this.host.style.cssText = 'all: initial; position: fixed; inset: 0; z-index: 2147483647; display: none;';
    this.shadow = this.host.attachShadow({ mode: 'open' });
    const style = element(this.document, 'style');
    style.textContent = SETTINGS_CSS;
    this.shadow.append(style);

    this.backdrop = element(this.document, 'div', 'backdrop');
    this.backdrop.hidden = true;
    this.dialog = element(this.document, 'section', 'dialog');
    this.dialog.setAttribute('role', 'dialog');
    this.dialog.setAttribute('aria-modal', 'true');
    this.dialog.setAttribute('aria-labelledby', 'eszh-settings-title');
    this.dialog.tabIndex = -1;

    const header = element(this.document, 'header', 'header');
    const headerCopy = element(this.document, 'div', 'header-copy');
    headerCopy.append(element(this.document, 'div', 'kicker', 'ENDSTEP 中文汉化'));
    const title = element(this.document, 'h2', '', '汉化设置');
    title.id = 'eszh-settings-title';
    headerCopy.append(title);
    headerCopy.append(element(
      this.document,
      'p',
      'lede',
      '界面文字由脚本在本机翻译；卡牌名称、规则和中文查牌在需要时向 mtgch 实时获取。',
    ));
    const close = element(this.document, 'button', 'close', '关闭');
    close.type = 'button';
    close.addEventListener('click', () => this.close());
    header.append(headerCopy, close);

    const body = element(this.document, 'div', 'body');
    const fieldset = element(this.document, 'fieldset');
    fieldset.append(element(this.document, 'legend', '', '功能'));
    this.#addOption(fieldset, 'enabled', '启用汉化', '总开关。关闭后恢复英文，并停止卡牌名称替换、中文内容浮层和中文查牌。');
    this.#addOption(fieldset, 'ui', '翻译界面文字', '按钮、菜单、阶段、提示和错误状态。用户内容与聊天不会改动。');
    this.#addOption(fieldset, 'cardNames', '翻译卡牌名称', '在牌表、选牌、手牌和堆叠等明确的卡名位置替换为 mtgch 的中文名称。');
    this.#addOption(fieldset, 'cardText', '翻译卡牌文本', '悬停或键盘聚焦卡牌时显示中文类别与规则文本；堆叠中的能力说明会直接替换为中文，不保留英文原文。');
    this.#addOption(fieldset, 'cardSearch', '中文 / 别称查牌', '在组牌器、修正牌名和选择指挥官时，用中文牌名、别称或拼音查找；选中后仍交给站点处理。会向 mtgch 发送输入内容。');
    body.append(fieldset);

    const status = element(this.document, 'section', 'status');
    status.setAttribute('aria-live', 'polite');
    status.append(element(this.document, 'h3', '', 'mtgch 请求状态'));
    this.statusText = element(this.document, 'p', 'status-text', '尚无卡牌请求。');
    status.append(this.statusText);
    body.append(status);

    const actionRow = element(this.document, 'div', 'action-row');
    this.refreshButton = element(this.document, 'button', 'primary', '刷新译文与查牌缓存');
    this.refreshButton.type = 'button';
    this.refreshButton.addEventListener('click', () => this.#refresh());
    const reset = element(this.document, 'button', '', '恢复默认设置');
    reset.type = 'button';
    reset.addEventListener('click', () => this.#reset());
    actionRow.append(this.refreshButton, reset);
    body.append(actionRow);
    this.actionNote = element(this.document, 'p', 'action-note', '');
    body.append(this.actionNote);

    const privacy = element(this.document, 'p', 'privacy');
    privacy.append(element(this.document, 'strong', '', '隐私：'));
    privacy.append(this.document.createTextNode(
      '脚本只向 mtgch.com 发送英文牌名和查牌框中的牌名、别称或拼音片段，不发送账号、聊天、套牌名称或对局状态。卡牌图片、出牌和游戏操作不会被修改。',
    ));
    body.append(privacy);
    const limits = element(this.document, 'p', 'limits');
    limits.append(element(this.document, 'strong', '', '说明：'));
    limits.append(this.document.createTextNode(
      '仅处理简体中文。mtgch 缺译或同名有歧义时保留英文；中文查牌依赖 mtgch 的牌名索引，未覆盖的句子会保持英文。',
    ));
    body.append(limits);

    this.dialog.append(header, body);
    this.backdrop.append(this.dialog);
    this.shadow.append(this.backdrop);
    (this.document.body ?? this.document.documentElement).append(this.host);

    this.backdrop.addEventListener('pointerdown', (event) => {
      if (event.target === this.backdrop) this.close();
    });
    for (const type of ['click', 'pointerdown', 'keydown', 'wheel']) {
      this.dialog.addEventListener(type, (event) => event.stopPropagation());
    }
    this.backdrop.addEventListener('wheel', (event) => {
      if (event.composedPath?.().includes(this.dialog)) return;
      event.preventDefault();
    }, { passive: false });
  }

  #addOption(container, key, title, help) {
    const label = element(this.document, 'label', 'option');
    const input = this.document.createElement('input');
    input.type = 'checkbox';
    input.dataset.setting = key;
    input.addEventListener('change', () => this.#changed());
    const copy = element(this.document, 'span', 'option-copy');
    copy.append(element(this.document, 'span', 'option-title', title));
    copy.append(element(this.document, 'span', 'option-help', help));
    label.append(input, copy);
    container.append(label);
    this.controls[key] = input;
    this.options[key] = label;
  }

  #changed() {
    const next = this.#readControls();
    this.#reflectDisabled(next);
    try {
      this.onChange(next);
    } catch (error) {
      this.actionNote.textContent = `保存设置失败：${error instanceof Error ? error.message : String(error)}`;
    }
    this.#updateStatus(this.getStatus?.() ?? {});
  }

  #reset() {
    const next = { enabled: true, ui: true, cardNames: true, cardText: true, cardSearch: true };
    this.#applyToControls(next);
    this.#reflectDisabled(next);
    try {
      this.onChange(next);
    } catch (error) {
      this.actionNote.textContent = `恢复默认设置失败：${error instanceof Error ? error.message : String(error)}`;
      return;
    }
    this.actionNote.textContent = '已恢复默认设置。';
    this.#updateStatus(this.getStatus?.() ?? {});
  }

  async #refresh() {
    if (this.refreshButton.disabled) return;
    this.refreshButton.disabled = true;
    const original = this.refreshButton.textContent;
    this.refreshButton.textContent = '正在刷新…';
    this.actionNote.textContent = '正在清空译文和查牌候选缓存，并重新获取当前可见牌名的译文。';
    try {
      await this.onRefresh?.();
      this.actionNote.textContent = '已清空译文和查牌候选缓存；当前可见牌名已重新请求，新译文会随返回更新。';
    } catch (error) {
      this.actionNote.textContent = `刷新失败：${error instanceof Error ? error.message : String(error)}`;
    } finally {
      this.refreshButton.disabled = false;
      this.refreshButton.textContent = original;
      this.#updateStatus(this.getStatus?.() ?? {});
    }
  }

  #syncControls() {
    this.#applyToControls(this.getSettings?.() ?? {});
  }

  #applyToControls(settings) {
    for (const key of Object.keys(this.controls)) {
      this.controls[key].checked = Boolean(settings[key]);
    }
    this.#reflectDisabled(settings);
  }

  #reflectDisabled(settings) {
    const master = Boolean(settings.enabled);
    for (const key of ['ui', 'cardNames', 'cardText', 'cardSearch']) {
      this.controls[key].disabled = !master;
      this.options[key].classList.toggle('is-disabled', !master);
    }
  }

  #readControls() {
    return {
      enabled: this.controls.enabled.checked,
      ui: this.controls.ui.checked,
      cardNames: this.controls.cardNames.checked,
      cardText: this.controls.cardText.checked,
      cardSearch: this.controls.cardSearch.checked,
    };
  }

  #updateStatus(status) {
    if (!this.statusText) return;
    const entries = Number(status.cacheEntries) || 0;
    const requests = Number(status.requests) || 0;
    const hits = Number(status.cacheHits) || 0;
    const failures = Number(status.failures) || 0;
    const queued = Number(status.queued) || 0;
    const lines = [
      `缓存 ${entries} 条 · 已请求 ${requests} 个批次 · 命中缓存 ${hits} 次`,
      queued > 0 ? `队列中有 ${queued} 个牌名等待获取。` : '队列空闲。',
    ];
    const pausedUntil = Number(status.pausedUntil) || 0;
    if (pausedUntil > Date.now()) {
      lines.push('mtgch 请求正在等待限流窗口结束，稍后会自动继续。');
    }
    if (status.lastError) {
      const label = ERROR_LABELS[status.lastError.code] ?? status.lastError.code ?? ERROR_LABELS.unknown;
      const failed = failures > 0 ? `（累计 ${failures} 个牌名失败）` : '';
      lines.push(`最近一次错误：${label}${failed}。`);
      this.statusText.classList.add('error');
    } else {
      this.statusText.classList.remove('error');
    }
    this.statusText.textContent = lines.join('\n');
  }

  #focusableElements() {
    return [...this.dialog.querySelectorAll('button, input, summary, a[href]')]
      .filter((element) => !element.disabled && !element.hidden && element.getClientRects().length > 0);
  }

  #onKeyDown(event) {
    if (!this.opened) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      return;
    }
    if (event.key === 'Tab') {
      const focusable = this.#focusableElements();
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (this.shadow.activeElement === first || !this.shadow.activeElement)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && this.shadow.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
      event.stopPropagation();
      return;
    }
    // Keep game keyboard shortcuts from firing while this modal has focus.
    event.stopPropagation();
  }
}
