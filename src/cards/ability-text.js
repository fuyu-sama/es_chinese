const SELF = '\u0001';
const TARGET = '\u0002';
const MAGIC_SYMBOL = /\{[^{}()\s]+\}/g;

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitLines(text) {
  if (typeof text !== 'string') return [];
  return text.replace(/\r\n?/g, '\n').split('\n').map((line) => line.trim()).filter(Boolean);
}

function normalizeEnglish(text, names, targets = []) {
  if (typeof text !== 'string') return '';
  let value = text
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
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

  let prefix = 0;
  while (
    prefix < description.length
    && prefix < candidate.length
    && description[prefix] === candidate[prefix]
  ) {
    prefix += 1;
  }

  let suffix = 0;
  while (
    suffix < description.length - prefix
    && suffix < candidate.length - prefix
    && description[description.length - 1 - suffix] === candidate[candidate.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const descriptionMiddle = description.slice(prefix, description.length - suffix);
  const candidateMiddle = candidate.slice(prefix, candidate.length - suffix);
  if (!descriptionMiddle.includes(TARGET) || !candidateMiddle.includes('target')) return false;

  const leftover = descriptionMiddle
    .split(TARGET)
    .join('')
    .replace(/[\s,.;:()\-]+/g, '')
    .toLowerCase();
  if (leftover && !/^(?:and|or)+$/.test(leftover)) return false;

  const candidateWords = candidateMiddle.trim().split(/\s+/).filter(Boolean);
  return candidateWords.length > 0 && candidateWords.length <= 10;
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
export function translateAbilityText(value, description, {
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

  const translated = [...matches][0];
  return `${zhPrefix ? `${zhPrefix} - ` : ''}${translated}${suffix}`;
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
