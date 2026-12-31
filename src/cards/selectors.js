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
  // The newer prompt renderer turns card references into buttons.
  '.wr-surface-card-name',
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

/**
 * The current decision surface renders its question through `.pk-title` and
 * `.pk-question`. Card names inside those regions are buttons, so the stack
 * localizer owns them and translates the surrounding rules text.
 */
export const QUESTION_SURFACE_SELECTOR = '[data-zone="decision-surface"]';
export const QUESTION_SURFACE_TITLE_SELECTOR = '.pk-title';
export const QUESTION_SURFACE_BODY_SELECTOR = '.pk-question';
export const QUESTION_SURFACE_NAME_SELECTOR = '.wr-surface-card-name';

/**
 * The prompt-shell modal uses the same heading/question structure as the
 * decision surface, but renders both as plain text instead of card links.
 */
export const PROMPT_SHELL_SELECTOR = '[data-prompt-shell]';
export const PROMPT_SHELL_TITLE_SELECTOR = '.pk-title';
export const PROMPT_SHELL_BODY_SELECTOR = '.pk-question';

/** The italic Oracle/source explanation shown below some generated questions. */
export const QUESTION_SOURCE_SELECTOR = '.pk-source';

/**
 * The combat damage-assignment panel is a floating `bp-dmg` surface rather
 * than a decision-surface sidebar. Its source name and rules explanation live
 * in the header, and each recipient name is plain text in a damage row.
 */
export const DAMAGE_PANEL_SELECTOR = '[data-testid="damage-panel"]';
export const DAMAGE_ROW_SELECTOR = '.bp-dmg-row';
export const DAMAGE_ROW_KEYS_SELECTOR = '.bp-dmg-row-keys';
/** The phone decision dock repeats the active prompt above the hand. */
export const DOCK_CAPTION_SELECTOR = '[data-testid="dock-caption"]';
export const DOCK_CAPTION_SOURCE_SELECTOR = '[data-testid="dock-caption-source"]';
export const DOCK_CAPTION_TEXT_SELECTOR = '[data-testid="dock-caption-text"]';

/**
 * Ability selection menus (for example planeswalker loyalty abilities) render
 * each rules line inside an `.at-card-clamp`. The menu's accessible name is
 * the only place that identifies the source card.
 */
export const ABILITY_MENU_SELECTOR = '[role="menu"][aria-label^="Abilities for "]';
export const ABILITY_MENU_ROW_SELECTOR = '.at-card-row';
export const ABILITY_MENU_DESCRIPTION_SELECTOR = '.at-card-clamp';
export const ABILITY_TOOLTIP_SELECTOR = '[role="tooltip"]';

export const CARD_NAME_SKIP_SELECTOR = [
  `${QUESTION_SURFACE_SELECTOR} ${QUESTION_SURFACE_TITLE_SELECTOR} > button`,
  `${QUESTION_SURFACE_SELECTOR} ${QUESTION_SURFACE_TITLE_SELECTOR} > [role="button"]`,
  `${QUESTION_SURFACE_SELECTOR} ${QUESTION_SURFACE_BODY_SELECTOR} ${QUESTION_SURFACE_NAME_SELECTOR}`,
].join(', ');

export const STACK_INLINE_SELECTOR = `${STACK_ABILITY_ROOT_SELECTOR}, ${STACK_SPELL_DESCRIPTION_SELECTOR}, ${QUESTION_PANEL_SELECTOR}, ${QUESTION_SURFACE_SELECTOR}, ${PROMPT_SHELL_SELECTOR}, ${ABILITY_MENU_SELECTOR}, ${ABILITY_TOOLTIP_SELECTOR}, ${DAMAGE_PANEL_SELECTOR}, ${DOCK_CAPTION_SELECTOR}`;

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
  // Chat transcripts are user content, but the button that opens the chat is
  // part of the interface and keeps its own test id.
  '[data-testid^="chat"]:not([data-testid="chat-toggle"])',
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

/**
 * Elements whose visible text is user content but whose accessible name is
 * generated by endstep. They stay skipped for text nodes and descendants; only
 * their own attributes are allowed through the translation pass.
 */
export const UI_ATTRIBUTE_ONLY_SELECTORS = ['.es-play-rowbtn'];
export const UI_ATTRIBUTE_ONLY_SELECTOR = UI_ATTRIBUTE_ONLY_SELECTORS.join(', ');

export const UI_ATTRIBUTE_NAMES = ['title', 'aria-label', 'placeholder'];

export function isInsideOwnUi(node) {
  const element = node?.nodeType === 1 ? node : node?.parentElement;
  return Boolean(element?.closest?.('[data-es-zh-owned]'));
}

export function isUiSkipElement(element) {
  return Boolean(element?.closest?.(UI_SKIP_SELECTOR));
}

export function isUiAttributeOnlyElement(element) {
  if (!element?.matches?.(UI_ATTRIBUTE_ONLY_SELECTOR)) return false;
  const parent = element.parentElement;
  return !parent || !parent.closest(UI_SKIP_SELECTOR);
}

export function isCardNameSurface(element) {
  return Boolean(element?.closest?.(CARD_NAME_SELECTOR));
}

export function isCardNameSkipped(element) {
  return Boolean(element?.closest?.(CARD_NAME_SKIP_SELECTOR));
}
