export const SETTINGS_KEY = 'endstep-zh:settings:v1';

export const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  ui: true,
  cardNames: true,
  cardText: true,
  cardSearch: true,
});

function asBoolean(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

export function normalizeSettings(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: asBoolean(source.enabled, DEFAULT_SETTINGS.enabled),
    ui: asBoolean(source.ui, DEFAULT_SETTINGS.ui),
    cardNames: asBoolean(source.cardNames, DEFAULT_SETTINGS.cardNames),
    cardText: asBoolean(source.cardText, DEFAULT_SETTINGS.cardText),
    cardSearch: asBoolean(source.cardSearch, DEFAULT_SETTINGS.cardSearch),
  };
}

export function parseStoredSettings(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return { ...DEFAULT_SETTINGS };
  try {
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function serializeSettings(settings) {
  return JSON.stringify(normalizeSettings(settings));
}
