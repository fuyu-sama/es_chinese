import {
  gmGetValue,
  gmRegisterMenuCommand,
  gmSetValue,
  gmStore,
  gmXhrTransport,
  hasGmXhr,
} from './gm.js';
import {
  SETTINGS_KEY,
  normalizeSettings,
  parseStoredSettings,
  serializeSettings,
} from './settings.js';
import {
  CardCache,
} from './cards/cache.js';
import { CardCatalog } from './cards/catalog.js';
import { NameSearch } from './cards/name-search.js';
import {
  MTGCH_API_BASE,
  MtgchClient,
} from './cards/mtgch.js';
import { CardLocalizer } from './cards/card-localizer.js';
import { StackLocalizer } from './cards/stack-localizer.js';
import { UiLocalizer } from './ui/engine.js';
import { UI_RULES } from './ui/dictionary.js';
import { SettingsPanel } from './ui/settings-panel.js';
import { watchSiteTheme } from './ui/theme.js';
import { MoreMenuIntegration } from './ui/more-menu.js';
import { CardSearchAssistant } from './ui/card-search.js';

const LOG_PREFIX = '[Endstep 中文汉化]';

function reportError(message, error) {
  console.warn(`${LOG_PREFIX} ${message}`, error);
}

function waitForBody() {
  if (document.body) return Promise.resolve();
  return new Promise((resolve) => {
    document.addEventListener('DOMContentLoaded', () => resolve(), { once: true });
  });
}

function parseSettingsValue(raw) {
  if (typeof raw === 'string') return parseStoredSettings(raw);
  return normalizeSettings(raw);
}

async function boot() {
  await waitForBody();

  let settings = parseSettingsValue(await Promise.resolve(gmGetValue(SETTINGS_KEY, '')));
  let settingsPanel = null;

  const store = gmStore();
  const cache = new CardCache({
    store,
    onError: (error) => reportError('卡牌缓存读写失败', error),
  });
  await cache.load();

  const canUseXhr = hasGmXhr();
  const client = canUseXhr
    ? new MtgchClient({ transport: gmXhrTransport })
    : {
      baseUrl: MTGCH_API_BASE,
      status: { pauseUntil: 0 },
      async search() {
        const error = new Error('当前油猴管理器未提供跨域请求 API');
        error.code = 'gm_unavailable';
        error.retryable = false;
        throw error;
      },
      async autocomplete() {
        const error = new Error('当前油猴管理器未提供跨域请求 API');
        error.code = 'gm_unavailable';
        error.retryable = false;
        throw error;
      },
    };
  const catalog = new CardCatalog({
    client,
    cache,
    onChange: (status) => settingsPanel?.updateStatus(status),
  });
  if (!canUseXhr) {
    catalog.noteError(
      'gm_unavailable',
      '当前油猴管理器未提供 GM_xmlhttpRequest；请使用 Tampermonkey 或 Violentmonkey 并重新安装脚本。',
    );
  }
  const nameSearch = new NameSearch({ client });

  const uiLocalizer = new UiLocalizer({
    document,
    window,
    rules: UI_RULES,
    enabled: false,
    onError: (error) => reportError('界面翻译失败', error),
  });
  const cardLocalizer = new CardLocalizer({
    catalog,
    document,
    window,
    translateNames: settings.cardNames,
    showText: settings.cardText,
  });
  const stackLocalizer = new StackLocalizer({
    catalog,
    document,
    window,
    translateNames: settings.cardNames,
    translateText: settings.cardText,
  });
  const cardSearch = new CardSearchAssistant({
    document,
    window,
    nameSearch,
    onError: (error) => reportError('中文查牌失败', error),
  });

  const applySettings = () => {
    if (!settings.enabled) {
      uiLocalizer.setEnabled(false);
      cardLocalizer.stop();
      stackLocalizer.stop();
      cardSearch.setEnabled(false);
      return;
    }
    cardLocalizer.setTranslateNames(settings.cardNames);
    cardLocalizer.setShowText(settings.cardText);
    stackLocalizer.setTranslateNames(settings.cardNames);
    stackLocalizer.setTranslateText(settings.cardText);
    cardLocalizer.start();
    stackLocalizer.start();
    uiLocalizer.setEnabled(settings.ui);
    cardSearch.setEnabled(settings.cardSearch);
  };

  const saveSettings = (next) => {
    settings = normalizeSettings(next);
    gmSetValue(SETTINGS_KEY, serializeSettings(settings));
    applySettings();
    settingsPanel?.updateStatus(catalog.status());
  };

  const refreshCards = async () => {
    await catalog.clearCache();
    nameSearch.clearCache();
    if (cardLocalizer.started) await cardLocalizer.refresh();
    if (stackLocalizer.started) stackLocalizer.refresh();
  };

  settingsPanel = new SettingsPanel({
    document,
    window,
    getSettings: () => ({ ...settings }),
    onChange: saveSettings,
    onRefresh: refreshCards,
    getStatus: () => catalog.status(),
  });
  settingsPanel.updateStatus(catalog.status());

  watchSiteTheme(document, window, (theme) => {
    cardLocalizer.setTheme(theme);
    settingsPanel.setTheme(theme);
    cardSearch.setTheme(theme);
  });

  const moreMenu = new MoreMenuIntegration({
    document,
    window,
    onOpen: () => settingsPanel.open(),
  });
  moreMenu.start();

  const menuRegistered = gmRegisterMenuCommand('Endstep 汉化设置…', () => {
    settingsPanel.open();
  });
  if (!menuRegistered) {
    reportError('无法注册油猴菜单，请确认脚本运行在 Tampermonkey 或 Violentmonkey 中。', new Error('GM_registerMenuCommand unavailable'));
  }
  if (!canUseXhr) {
    reportError('GM_xmlhttpRequest 不可用，卡牌译文将无法获取。', new Error('GM_xmlhttpRequest unavailable'));
  }

  applySettings();

  window.addEventListener('pagehide', () => {
    cache.flush().catch((error) => reportError('退出前保存缓存失败', error));
  }, { once: true });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    boot().catch((error) => reportError('初始化失败', error));
  }, { once: true });
} else {
  boot().catch((error) => reportError('初始化失败', error));
}
