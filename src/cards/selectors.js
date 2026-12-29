/**
 * DOM contracts with endstep's current frontend. Selectors are intentionally
 * kept in one place: a site redesign should only require updating this file
 * and the fixtures that cover these surfaces.
 */

export const CARD_IMAGE_SELECTOR = 'img[data-testid="card-img"]';

export const CARD_NAME_SELECTORS = [
  '.gl-card-name',
  '.gl-card-name-static',
  '.es-dl-name',
  '[data-testid="card-load-frame"] > div',
  // The settings page reuses this test id for a radio group; only the
  // card-face label itself is a card-name surface.
  '[data-testid="card-name-overlay"]:not([role="radiogroup"])',
  // Game prompts name their source card in the prompt-shell heading.
  '[data-prompt-shell] .pk-title',
];

export const CARD_NAME_SELECTOR = CARD_NAME_SELECTORS.join(', ');

export const CARD_SURFACE_SELECTORS = [
  CARD_IMAGE_SELECTOR,
  CARD_NAME_SELECTOR,
  '[data-card-id]',
  '[data-hand-card-id]',
  '[data-reveal-card]',
  '[data-stack-item-id]',
  '[data-held-card]',
  '[data-es-card]',
  '[data-testid="card-text-fallback"]',
];

export const CARD_SURFACE_SELECTOR = CARD_SURFACE_SELECTORS.join(', ');

/**
 * Stack ability tiles and the site's anchored ability preview both render a
 * header span followed by a body with the Forge-generated ability description.
 */
export const STACK_ABILITY_ROOT_SELECTOR = '[data-stack-item-kind="ability"], [data-ability-preview]';
export const STACK_ABILITY_BODY_SELECTOR = '[data-testid="ability-body"], [data-testid="ability-preview-body"]';
export const STACK_SPELL_DESCRIPTION_SELECTOR = '[data-testid="spell-description"]';

/**
 * The card-anchored question surface used by the game's decision panel. The
 * heading is the source card's name and the body is the question text (often
 * a Forge rules prompt prefixed with that same name).
 */
export const QUESTION_PANEL_SELECTOR = '[data-testid="at-card-live-panel"][data-mode="question"]';
export const QUESTION_TITLE_SELECTOR = '.at-card-title';
export const QUESTION_BODY_SELECTOR = '.at-card-question';

export const STACK_INLINE_SELECTOR = `${STACK_ABILITY_ROOT_SELECTOR}, ${STACK_SPELL_DESCRIPTION_SELECTOR}, ${QUESTION_PANEL_SELECTOR}`;

/**
 * Card-library lookup controls. The deck editor's add-card field and its
 * "Fix a card" dialog share `.es-cn`; commander selection uses its own input
 * and listbox.
 */
export const CARD_SEARCH_INPUT_SELECTOR = '.es-cn-input, #commander-search-input';

export const CARD_SEARCH_SELECTORS = {
  combo: '.es-cn',
  comboAddButton: '.es-cn-add',
  comboCountContext: '.es-ed-add',
  comboList: '.es-cn-list',
  comboOption: '.es-cn-opt',
  comboNote: '.es-cn-note',
  commanderInput: '#commander-search-input',
  commanderRoot: '.flex-1',
  commanderList: '#commander-search-listbox',
  commanderOption: 'li button',
};

/** Regions whose text is user-generated or not part of the interface. */
export const UI_SKIP_SELECTORS = [
  CARD_NAME_SELECTOR,
  '[data-stack-item-kind="ability"] > div:first-child > span:first-child',
  '[data-ability-preview] > div:first-child > span:first-child',
  STACK_ABILITY_BODY_SELECTOR,
  STACK_SPELL_DESCRIPTION_SELECTOR,
  QUESTION_TITLE_SELECTOR,
  'script, style, noscript, template, code, pre, textarea, svg, math',
  '[contenteditable="true"]',
  '[data-es-zh-owned]',
  '[data-es-zh-skip]',
  '[data-testid^="chat"]',
  '[class*="chat-panel"]',
  '[class*="chat-body"]',
  '[class*="chat-log"]',
  // The horizontal phase-selection strip keeps endstep's original phase
  // abbreviations and current-phase label, including its accessible text.
  '.wr-mstrip',
  '[data-testid="card-text-fallback"]',
  '.es-pname',
  '.es-play-rowbtn',
];

export const UI_SKIP_SELECTOR = UI_SKIP_SELECTORS.join(', ');

export const UI_ATTRIBUTE_NAMES = ['title', 'aria-label', 'placeholder'];

export function isInsideOwnUi(node) {
  const element = node?.nodeType === 1 ? node : node?.parentElement;
  return Boolean(element?.closest?.('[data-es-zh-owned]'));
}

export function isUiSkipElement(element) {
  return Boolean(element?.closest?.(UI_SKIP_SELECTOR));
}

export function isCardNameSurface(element) {
  return Boolean(element?.closest?.(CARD_NAME_SELECTOR));
}
