const MENU_SELECTOR = [
  'ul[role="menu"][aria-label="More pages"]',
  'ul[role="menu"][aria-label="更多页面"]',
].join(', ');

const RETRY_DELAYS = [0, 40, 110, 220];

function isVisible(element) {
  if (!element) return false;
  try {
    const rect = element.getBoundingClientRect();
    const style = element.ownerDocument.defaultView?.getComputedStyle?.(element);
    return rect.width > 0
      && rect.height > 0
      && style?.display !== 'none'
      && style?.visibility !== 'hidden';
  } catch {
    return false;
  }
}

/**
 * endstep's "More pages" menu is a portal that React mounts on demand. Add a
 * clearly marked extra item after it opens. The item is appended as an
 * untracked sibling at the end of the list and is re-created if React ever
 * replaces the list contents.
 */
export class MoreMenuIntegration {
  constructor({ document, window, onOpen }) {
    this.document = document;
    this.window = window;
    this.onOpen = onOpen;
    this.timers = new Set();
    this.started = false;
    this.onDocumentClick = (event) => {
      const target = event.target?.closest?.('.es-nav-more');
      if (target) this.#scheduleAttempts();
    };
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.document.addEventListener('click', this.onDocumentClick, true);
    // Covers a menu that was already open when the script was installed.
    this.#scheduleAttempts();
  }

  stop() {
    if (!this.started) return;
    this.started = false;
    this.document.removeEventListener('click', this.onDocumentClick, true);
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }

  tryInject() {
    const menu = this.#findMenu();
    if (!menu) return false;
    if (menu.querySelector('[data-es-zh-menu-entry]')) return false;

    const { document } = this;
    const separator = document.createElement('li');
    separator.className = 'es-menu-sep';
    separator.setAttribute('role', 'separator');
    separator.setAttribute('data-es-zh-menu-entry', '');

    const row = document.createElement('li');
    row.setAttribute('role', 'presentation');
    row.setAttribute('data-es-zh-menu-entry', '');
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'menuitem');
    button.setAttribute('tabindex', '-1');
    button.className = 'es-menu-i';
    button.setAttribute('data-es-zh-menu-entry', '');
    const label = document.createElement('span');
    label.className = 'es-menu-l';
    label.textContent = '汉化设置…';
    button.append(label);
    button.addEventListener('click', (event) => this.#openSettings(event, menu));
    row.append(button);
    menu.append(separator, row);
    return true;
  }

  #findMenu() {
    for (const menu of this.document.querySelectorAll(MENU_SELECTOR)) {
      if (isVisible(menu)) return menu;
    }
    return null;
  }

  #scheduleAttempts() {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    for (const delay of RETRY_DELAYS) {
      const timer = setTimeout(() => {
        this.timers.delete(timer);
        if (this.started) this.tryInject();
      }, delay);
      this.timers.add(timer);
    }
  }

  #openSettings(event, menu) {
    event.preventDefault();
    event.stopPropagation();
    this.#closeSiteMenu(menu);
    this.onOpen?.();
  }

  #closeSiteMenu(menu) {
    const closeButton = menu.querySelector('.es-sh-head .es-x');
    if (closeButton) {
      closeButton.click();
      return;
    }
    const moreButton = this.document.querySelector('.es-nav-more');
    if (moreButton && moreButton.getAttribute('aria-expanded') === 'true') {
      moreButton.click();
    }
  }
}
