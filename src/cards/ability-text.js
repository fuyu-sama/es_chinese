import { translatedLabel } from './records.js';

const SELF = '\u0001';
const TARGET = '\u0002';
const MAGIC_SYMBOL = /\{[^{}()\s]+\}/g;

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitLines(text) {
  if (typeof text !== 'string') return [];
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim().replace(/^[•·]\s*/, ''))
    .filter(Boolean);
}

function normalizeEnglish(text, names, targets = []) {
  if (typeof text !== 'string') return '';
  let value = text
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/^[\s•·]+/, '')
    .toLowerCase();

  const sortedTargets = [...new Set(targets.filter(Boolean))]
    .map((target) => target.normalize('NFKC').toLowerCase())
    .filter(Boolean)
    .sort((left, right) => right.length - left.length);

  for (const target of sortedTargets) {
    const pattern = new RegExp(`(?<![a-z0-9])${escapeRegExp(target)}(?![a-z0-9])`, 'g');
    value = value.replace(pattern, TARGET);
  }

  const sortedNames = [...new Set(names.filter(Boolean))]
    .map((name) => name.normalize('NFKC').toLowerCase())
    .filter(Boolean)
    .sort((left, right) => right.length - left.length);

  for (const name of sortedNames) {
    const pattern = new RegExp(`(?<![a-z0-9])${escapeRegExp(name)}(?![a-z0-9])`, 'g');
    value = value.replace(pattern, SELF);
  }

  return value
    .replace(/\b(?:this|that)\s+(?:creature|permanent|card|land|artifact|enchantment|planeswalker|spell|object)\b/g, SELF)
    .replace(/\bof their choice\b/g, '')
    .replace(/\bcardname\b/g, SELF)
    .replace(/\bit\b/g, SELF)
    .replace(/~/g, SELF)
    .replace(/\bany target\b/g, TARGET)
    .replace(/\benters the battlefield\b/g, 'enters')
    .replace(/\bleaves the battlefield\b/g, 'leaves')
    .replace(/[.\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitAtColon(text) {
  const match = /[:：]/.exec(text);
  if (!match) return null;
  return {
    before: text.slice(0, match.index).trim(),
    after: text.slice(match.index + 1).trim(),
  };
}

function linePairs(face) {
  const english = splitLines(face.enText);
  const chinese = splitLines(face.zhText);
  if (english.length === 0 || chinese.length === 0) return [];
  if (english.length !== chinese.length) {
    return [{ en: face.enText, zh: face.zhText }];
  }
  return english.map((line, index) => ({ en: line, zh: chinese[index] }));
}

function abilityVariants(pair) {
  const variants = [{ en: pair.en, zh: pair.zh }];
  const englishColon = splitAtColon(pair.en);
  const chineseColon = splitAtColon(pair.zh);
  if (englishColon?.after && chineseColon?.after) {
    variants.push({ en: englishColon.after, zh: chineseColon.after });
  }
  return variants;
}

function extractDynamicSuffix(description) {
  let core = description.trim();
  const suffixes = [];
  while (true) {
    const match = /\s*\((X|Y|Z)\s*(?:=|is)\s*([^)]+)\)\s*$/i.exec(core);
    if (!match) break;
    suffixes.unshift(`（${match[1].toUpperCase()}=${match[2].trim()}）`);
    core = core.slice(0, match.index).trimEnd();
  }
  return { core, suffix: suffixes.join('') };
}

function nameCandidates(record, faces) {
  const candidates = [];
  const seen = new Set();
  const add = (name, zh, face, fullRecord = false) => {
    if (!name || !zh) return;
    const key = `${name}\u0000${zh}\u0000${face?.enName ?? ''}\u0000${fullRecord}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ name, zh, face, fullRecord });
  };
  for (const face of faces) add(face.enName, face.zhName, face);
  add(record.en, record.zh, null, true);
  return candidates.sort((left, right) => right.name.length - left.name.length);
}

function stripCardPrefix(description, record, faces, sourceName) {
  const candidates = nameCandidates(record, faces);
  if (sourceName) {
    const matchingFace = faces.find((face) => face.enName.toLowerCase() === sourceName.toLowerCase());
    candidates.push({
      name: sourceName,
      zh: matchingFace?.zhName ?? (faces.length === 1 ? faces[0].zhName : record.zh),
      face: matchingFace ?? null,
      fullRecord: false,
    });
    candidates.sort((left, right) => right.name.length - left.name.length);
  }

  for (const candidate of candidates) {
    const pattern = new RegExp(`^${escapeRegExp(candidate.name)}\\s*[-–—]\\s*`, 'i');
    const match = pattern.exec(description);
    if (!match) continue;
    return {
      core: description.slice(match[0].length),
      zhPrefix: candidate.zh,
      face: candidate.face,
    };
  }
  return { core: description, zhPrefix: null, face: null };
}

function tokensMatchWithTarget(description, candidate) {
  if (!description.includes(TARGET) || !candidate.includes('target')) return false;
  const literalParts = description.split(TARGET).map((part) => part.trim());
  if (literalParts.length < 2) return false;

  const matchFrom = (index, remaining) => {
    const literal = literalParts[index];
    if (!remaining.startsWith(literal)) return false;
    remaining = remaining.slice(literal.length);
    if (index === literalParts.length - 1) return remaining.trim() === '';
    for (let end = remaining.length; end >= 0; end -= 1) {
      const gap = remaining.slice(0, end);
      if (!/\btarget\b/.test(gap)) continue;
      if (gap.trim().split(/\s+/).length > 12) continue;
      if (matchFrom(index + 1, remaining.slice(end))) return true;
    }
    return false;
  };
  return matchFrom(0, candidate);
}

function targetForFace(face, description, names, targetNames) {
  if (!face?.enText || !face.zhText || face.sources?.text === 'english') return null;
  const normalizedDescription = normalizeEnglish(description, names, targetNames);
  if (!normalizedDescription) return null;

  const matches = new Set();
  for (const pair of linePairs(face)) {
    for (const variant of abilityVariants(pair)) {
      const normalizedCandidate = normalizeEnglish(variant.en, names, targetNames);
      if (
        variant.zh
        && (
          normalizedCandidate === normalizedDescription
          || tokensMatchWithTarget(normalizedDescription, normalizedCandidate)
        )
      ) {
        matches.add(variant.zh.trim());
      }
    }
  }
  if (matches.size !== 1) return null;
  return [...matches][0];
}

/**
 * Translate a Forge stack ability description from the matching mtgch card's
 * English and Chinese rules text. The lookup is exact after normalizing only
 * card-name/self references and a few known wording differences; an unknown
 * ability returns null instead of guessing at a different line from the card.
 */
function matchAbilityText(value, description, {
  sourceName = '',
  targets: targetNames = [],
} = {}) {
  if (!value || value.status !== 'ok' || !value.record) return null;
  const record = value.record;
  if (!record.hasZh || !description) return null;

  const faces = value.faceIndex === null || value.faceIndex === undefined
    ? record.faces
    : [record.faces[value.faceIndex]].filter(Boolean);
  if (faces.length === 0) return null;

  const text = String(description).replace(/\r\n?/g, '\n').trim();
  if (!text) return null;
  const { core: withoutSuffix, suffix } = extractDynamicSuffix(text);
  const { core, zhPrefix, face: prefixFace } = stripCardPrefix(withoutSuffix, record, faces, sourceName);
  if (!core) return null;

  const allowedFaces = prefixFace ? [prefixFace] : faces;
  const names = [];
  for (const face of allowedFaces) {
    if (face.enName) names.push(face.enName);
    if (record.en) names.push(record.en);
    if (sourceName) names.push(sourceName);
  }

  const matches = new Set();
  for (const face of allowedFaces) {
    const target = targetForFace(face, core, names, targetNames);
    if (target) matches.add(target);
  }
  if (matches.size !== 1) return null;

  return {
    core,
    translated: [...matches][0],
    zhPrefix,
    suffix,
    faces: allowedFaces,
    record,
  };
}

/**
 * Translate a Forge stack ability description from the matching mtgch card's
 * English and Chinese rules text. The lookup is exact after normalizing only
 * card-name/self references and a few known wording differences; an unknown
 * ability returns null instead of guessing at a different line from the card.
 */
export function translateAbilityText(value, description, options = {}) {
  const match = matchAbilityText(value, description, options);
  if (!match) return null;
  return `${match.zhPrefix ? `${match.zhPrefix} - ` : ''}${match.translated}${match.suffix}`;
}

function labelKey(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function addSelfMatches(matches, text, pattern, kind) {
  pattern.lastIndex = 0;
  for (const match of text.matchAll(pattern)) {
    matches.push({
      start: match.index,
      end: match.index + match[0].length,
      text: match[0],
      kind,
    });
  }
}

function orderedNonOverlapping(matches) {
  const sorted = [...matches].sort((left, right) => (
    left.start - right.start || (right.end - right.start) - (left.end - left.start)
  ));
  const selected = [];
  for (const match of sorted) {
    if (selected.some((item) => match.start < item.end && match.end > item.start)) continue;
    selected.push(match);
  }
  return selected;
}

function englishSelfReferences(text, names) {
  const matches = [];
  const sortedNames = [...new Set(names.filter(Boolean))]
    .sort((left, right) => right.length - left.length);
  for (const name of sortedNames) {
    const pattern = new RegExp(
      `(?<![a-z0-9])${escapeRegExp(name)}(?![a-z0-9])`,
      'gi',
    );
    addSelfMatches(matches, text, pattern, 'name');
  }
  addSelfMatches(
    matches,
    text,
    /\b(?:this|that)\s+(?:creature|permanent|card|land|artifact|enchantment|planeswalker|spell|object)\b/gi,
    'self',
  );
  addSelfMatches(matches, text, /\bcardname\b/gi, 'self');
  addSelfMatches(matches, text, /\bit\b/gi, 'self');
  addSelfMatches(matches, text, /~/g, 'self');
  return orderedNonOverlapping(matches);
}

const CHINESE_SELF_TERMS = [
  '此生物',
  '该生物',
  '此永久物',
  '该永久物',
  '此咒语',
  '该咒语',
  '此神器',
  '该神器',
  '此结界',
  '该结界',
  '此鹏洛客',
  '该鹏洛客',
  '此物件',
  '该物件',
  '此牌',
  '该牌',
  '它',
];

function chineseSelfReferences(text, names) {
  const matches = [];
  const sortedNames = [...new Set(names.filter(Boolean))]
    .sort((left, right) => right.length - left.length);
  for (const name of sortedNames) {
    addSelfMatches(matches, text, new RegExp(escapeRegExp(name), 'g'), 'name');
  }
  for (const term of [...CHINESE_SELF_TERMS].sort((left, right) => right.length - left.length)) {
    const suffix = term === '它'
      ? '(?<!其)'
      : term.endsWith('牌')
        ? '(?![手库名])'
        : '';
    addSelfMatches(matches, text, new RegExp(`${term === '它' ? suffix : ''}${escapeRegExp(term)}`, 'g'), 'self');
  }
  return orderedNonOverlapping(matches);
}

/**
 * Translate a prompt rule line into text/name segments. Name segments mark
 * positions where the UI should reuse an existing card-name button. This
 * returns null when the official Chinese line cannot be aligned safely with
 * the English self references; callers may still use translateAbilityText.
 */
export function translateAbilitySegments(value, description, {
  sourceName = '',
  targets: targetNames = [],
  nameLinks = [],
} = {}) {
  const match = matchAbilityText(value, description, { sourceName, targets: targetNames });
  if (!match) return null;
  const prefix = match.zhPrefix ? `${match.zhPrefix} - ` : '';
  const fullText = `${prefix}${match.translated}${match.suffix}`;
  const rawLinks = (nameLinks ?? []).map(labelKey).filter(Boolean);
  const links = [...new Set(rawLinks)];
  if (rawLinks.length === 0) return [{ type: 'text', text: fullText }];

  const englishNames = [
    ...match.faces.map((face) => face.enName),
    match.record.en,
    sourceName,
    ...nameLinks,
  ];
  const chineseNames = [
    ...match.faces.map((face) => face.zhName),
    match.record.zh,
  ];
  const englishRefs = englishSelfReferences(match.core, englishNames);
  const chineseRefs = chineseSelfReferences(match.translated, chineseNames);
  if (englishRefs.length === 0 || englishRefs.length !== chineseRefs.length) return null;

  const linked = new Set(links);
  const linkedRefs = englishRefs.filter((reference) => (
    reference.kind === 'name' && linked.has(labelKey(reference.text))
  )).length;
  if (linkedRefs !== rawLinks.length) return null;

  const segments = [];
  if (prefix) segments.push({ type: 'text', text: prefix });
  let cursor = 0;
  for (let index = 0; index < englishRefs.length; index += 1) {
    const english = englishRefs[index];
    const chinese = chineseRefs[index];
    if (chinese.start < cursor) return null;
    if (chinese.start > cursor) {
      segments.push({ type: 'text', text: match.translated.slice(cursor, chinese.start) });
    }
    const isLinked = english.kind === 'name' && linked.has(labelKey(english.text));
    if (isLinked) segments.push({ type: 'name' });
    else segments.push({ type: 'text', text: match.translated.slice(chinese.start, chinese.end) });
    cursor = chinese.end;
  }
  if (cursor < match.translated.length) {
    segments.push({ type: 'text', text: match.translated.slice(cursor) });
  }
  if (match.suffix) segments.push({ type: 'text', text: match.suffix });
  return segments;
}

const FORGE_PROMPT_ZH = new Map([
  [
    'if a commander is in a graveyard or in exile and that card was put into that zone since the last time state-based actions were checked, its owner may put it into the command zone.',
    '如果指挥官在坟墓场或放逐区中，且该牌自上次检查状态动作以来被置入该区域，其拥有者可以将其置入统帅区。',
  ],
  [
    'if a commander is in a graveyard or in exile and that object was put into that zone since the last time state-based actions were checked, its owner may put it into the command zone.',
    '如果指挥官在坟墓场或放逐区中，且该物件自上次检查状态动作以来被置入该区域，其拥有者可以将其置入统帅区。',
  ],
  [
    "if a commander would be put into its owner's hand or library from anywhere, its owner may put it into the command zone instead.",
    '如果指挥官将从任何区域被置入其拥有者的手牌或牌库，其拥有者可以改为将其置入统帅区。',
  ],
  [
    "if a commander would be put into its owner's graveyard or exile from anywhere, that player may put it into the command zone instead.",
    '如果指挥官将从任何区域被置入其拥有者的坟墓场或放逐区，该牌手可以改为将其置入统帅区。',
  ],
  [
    'if a commander would be exiled or put into hand, graveyard, or library from anywhere, that player may put it into the command zone instead.',
    '如果指挥官将从任何区域被放逐，或被置入手牌、坟墓场或牌库，该牌手可以改为将其置入统帅区。',
  ],
  [
    'if a signature spell would be put into another zone from the stack, put it into the command zone instead.',
    '如果符印咒语将从堆叠被置入另一个区域，改为将其置入统帅区。',
  ],
]);

function normalizePrompt(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, ' ')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function promptCardName(value, faces, sourceName) {
  const source = String(sourceName ?? '').trim();
  if (!source) return null;
  const face = faces.find((item) => item.enName?.toLowerCase() === source.toLowerCase());
  const zh = face?.zhName
    ?? (value.record.en?.toLowerCase() === source.toLowerCase() ? value.record.zh : null)
    ?? translatedLabel(value);
  if (!zh) return null;
  return { en: source, zh };
}

/** The Chinese label for the source card of a card-linked prompt. */
export function translatePromptCardName(value, sourceName) {
  if (!value || value.status !== 'ok' || !value.record || !value.record.hasZh) return null;
  const record = value.record;
  const faces = value.faceIndex === null || value.faceIndex === undefined
    ? record.faces ?? []
    : [record.faces[value.faceIndex]].filter(Boolean);
  return promptCardName(value, faces, sourceName)?.zh ?? null;
}

/**
 * Translate a card-linked Forge prompt that is not card Oracle text. These
 * questions use a fixed rules reminder, usually repeated after the source
 * card's name. Unknown prompts are left untouched rather than machine
 * translated; callers may still try `translateAbilityText` for Oracle text.
 */
export function translatePromptText(value, prompt, {
  sourceName = '',
} = {}) {
  if (!value || value.status !== 'ok' || !value.record || !value.record.hasZh) return null;
  const text = normalizePrompt(prompt);
  if (!text) return null;

  const record = value.record;
  const faces = value.faceIndex === null || value.faceIndex === undefined
    ? record.faces ?? []
    : [record.faces[value.faceIndex]].filter(Boolean);
  const name = promptCardName(value, faces, sourceName);
  let core = text;
  let prefix = '';

  if (name) {
    const pattern = new RegExp(`^${escapeRegExp(name.en)}\\s*[:：]\\s*`, 'i');
    const match = pattern.exec(core);
    if (match) {
      prefix = `${name.zh}：`;
      core = core.slice(match[0].length).trim();
    }
  }

  const translated = FORGE_PROMPT_ZH.get(core.toLowerCase());
  if (!translated) return null;
  return `${prefix}${translated}`;
}

/**
 * Forge also generates short yes/no questions that are not Oracle lines, such
 * as "Draw 2 card(s) for Sylvan Library?". Return prompt segments when the
 * source card's name is known, keeping its existing link as a name slot.
 */
export function translatePromptTemplate(value, prompt, {
  sourceName = '',
} = {}) {
  if (!value || value.status !== 'ok' || !value.record || !value.record.hasZh) return null;
  const text = normalizePrompt(prompt);
  if (!text) return null;
  const record = value.record;
  const faces = value.faceIndex === null || value.faceIndex === undefined
    ? record.faces ?? []
    : [record.faces[value.faceIndex]].filter(Boolean);
  const name = promptCardName(value, faces, sourceName);
  if (!name) return null;
  const drawFor = /^Draw (\d+) card\(s\) for (.+?)\?$/i.exec(text);
  if (drawFor && labelKey(drawFor[2]) === labelKey(name.en)) {
    return [
      { type: 'name' },
      { type: 'text', text: `：抓 ${drawFor[1]} 张牌？` },
    ];
  }
  if (/^Do you want to draw a card\?$/i.test(text)) {
    return [{ type: 'text', text: '你想抓一张牌吗？' }];
  }
  const drawQuestion = /^Do you want to draw (\d+) cards?\?$/i.exec(text);
  if (drawQuestion) {
    return [{ type: 'text', text: `你想抓 ${drawQuestion[1]} 张牌吗？` }];
  }
  const payLife = /^Pay (\d+) life\?$/i.exec(text);
  if (payLife) {
    return [{ type: 'text', text: `支付 ${payLife[1]} 点生命？` }];
  }
  if (/^Do you want to sacrifice\?$/i.test(text)) {
    return [{ type: 'text', text: '要牺牲吗？' }];
  }
  return null;
}

const DAMAGE_ASSIGNMENT_CLAUSES_ZH = new Map([
  ['divide it among the blockers', '在阻挡者之间分配伤害'],
  ['divide it among the blockers and the defending player', '在阻挡者与防御牌手之间分配伤害'],
  ['divide it among the blockers and the defending planeswalker', '在阻挡者与防御鹏洛客之间分配伤害'],
  [
    'assign lethal to each before it tramples over',
    '必须先为每个阻挡者分配致命伤害，才能将溢出伤害分配给防御牌手',
  ],
  [
    'assign lethal to each blocker before it tramples over',
    '必须先为每个阻挡者分配致命伤害，才能将溢出伤害分配给防御牌手',
  ],
  [
    'assign lethal to the blocker before it tramples over',
    '必须先为该阻挡者分配致命伤害，才能将溢出伤害分配给防御牌手',
  ],
  [
    'assign lethal to the blocker before it can trample over',
    '必须先为该阻挡者分配致命伤害，才能将溢出伤害分配给防御牌手',
  ],
  ['assign the excess to the defending player', '将溢出伤害分配给防御牌手'],
  ['assign the excess damage to the defending player', '将溢出伤害分配给防御牌手'],
  ['assign the remaining damage to the defending player', '将剩余伤害分配给防御牌手'],
  ['assign the rest of the damage to the defending player', '将剩余伤害分配给防御牌手'],
  ['assign the rest to the defending player', '将剩余伤害分配给防御牌手'],
]);

/**
 * Forge generates the combat damage-assignment explanation from the attacking
 * creature's English name and its power. Translate only the known instruction
 * clauses, keeping the card name and amount supplied by the game.
 */
export function translateDamageDescription(value, message, {
  sourceName = '',
} = {}) {
  if (!value || value.status !== 'ok' || !value.record || !value.record.hasZh) return null;
  const text = normalizePrompt(message).replace(/[\u2013\u2014\u2212]/g, '-');
  if (!text) return null;
  const record = value.record;
  const faces = value.faceIndex === null || value.faceIndex === undefined
    ? record.faces ?? []
    : [record.faces[value.faceIndex]].filter(Boolean);
  const name = promptCardName(value, faces, sourceName);
  if (!name) return null;
  const match = /^(.+?) deals (\d+) damage - (.+)$/i.exec(text);
  if (!match || labelKey(match[1]) !== labelKey(name.en)) return null;
  const clauses = match[3]
    .replace(/[.。]\s*$/, '')
    .split(/\s*;\s*/)
    .map((clause) => clause.replace(/\s+/g, ' ').trim().toLowerCase());
  if (clauses.length === 0) return null;
  const translated = clauses.map((clause) => DAMAGE_ASSIGNMENT_CLAUSES_ZH.get(clause));
  if (translated.some((clause) => !clause)) return null;
  return `${name.zh}造成${match[2]}点伤害——${translated.join('；')}。`;
}

export function splitAbilitySymbols(text) {
  const segments = [];
  const tokens = [];
  let last = 0;
  for (const match of String(text ?? '').matchAll(MAGIC_SYMBOL)) {
    segments.push(text.slice(last, match.index));
    tokens.push(match[0]);
    last = match.index + match[0].length;
  }
  segments.push(text.slice(last));
  return { segments, tokens };
}
