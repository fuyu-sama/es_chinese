import { normalizeName } from '../util.js';

function isObject(value) {
  return Boolean(value) && typeof value === 'object';
}

function normalizePrintedText(text) {
  if (typeof text !== 'string') return null;
  return text.replace(/\\r\\n|\\n|\\r/g, '\n');
}

function firstText(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') return value;
  }
  return null;
}

function buildFace(raw, index, isMulti, fullEnglishName) {
  const oracle = isObject(raw.zhs_oracle) ? raw.zhs_oracle : null;
  const card = isObject(raw.zhs_card) ? raw.zhs_card : null;
  const fallbackEnglishName = isMulti
    ? firstText(
      raw.face_name,
      String(fullEnglishName ?? '').split(' // ')[index],
      raw.name,
    )
    : firstText(raw.face_name, raw.name, fullEnglishName);
  const enName = fallbackEnglishName ?? '';
  const enType = firstText(raw.type_line) ?? '';
  const enText = normalizePrintedText(firstText(raw.oracle_text, raw.printed_text)) ?? '';

  const oracleName = firstText(
    oracle?.face_name,
    isMulti ? null : oracle?.name,
  );
  const cardName = firstText(
    card?.face_name,
    isMulti ? null : card?.name,
  );
  const nameSource = oracleName ? 'oracle' : cardName ? 'printed' : 'english';

  const oracleType = firstText(oracle?.type_line);
  const cardType = firstText(card?.type_line);
  const typeSource = oracleType ? 'oracle' : cardType ? 'printed' : 'english';

  const oracleText = normalizePrintedText(firstText(oracle?.oracle_text));
  const cardText = normalizePrintedText(firstText(card?.printed_text));
  const textSource = oracleText ? 'oracle' : cardText ? 'printed' : 'english';

  const flavorText = normalizePrintedText(firstText(
    isObject(raw.zhs_flavor) ? raw.zhs_flavor.flavor_text : null,
    card?.flavor_text,
  ));

  return {
    enName,
    enType,
    enText,
    zhName: firstText(oracleName, cardName, enName) ?? enName,
    zhType: firstText(oracleType, cardType, enType) ?? enType,
    zhText: firstText(oracleText, cardText, enText) ?? enText,
    zhFlavor: flavorText,
    sources: {
      name: nameSource,
      type: typeSource,
      text: textSource,
    },
    hasZh: Boolean(oracleName || cardName || oracleType || cardType || oracleText || cardText),
  };
}

/**
 * Convert one mtgch CardSchema item (view=0) to the small, display-oriented
 * shape the script needs. No HTML from the response is retained.
 */
export function buildRecord(raw) {
  if (!isObject(raw) || typeof raw.name !== 'string' || raw.name.trim() === '') return null;
  const rawFaces = [raw, ...(Array.isArray(raw.other_faces) ? raw.other_faces : [])]
    .filter((face) => isObject(face) && typeof face.name === 'string');
  if (rawFaces.length === 0) return null;
  const isMulti = rawFaces.length > 1 || raw.name.includes(' // ');
  const faces = rawFaces.map((face, index) => buildFace(face, index, isMulti, raw.name));
  const oracle = isObject(raw.zhs_oracle) ? raw.zhs_oracle : null;
  const card = isObject(raw.zhs_card) ? raw.zhs_card : null;
  const translatedFullName = firstText(oracle?.name, card?.name);
  const hasZh = Boolean(translatedFullName) || faces.some((face) => face.hasZh);
  const usedPrinted = faces.some((face) =>
    face.sources.name === 'printed' || face.sources.type === 'printed' || face.sources.text === 'printed',
  );
  const usedOracle = faces.some((face) =>
    face.sources.name === 'oracle' || face.sources.type === 'oracle' || face.sources.text === 'oracle',
  );

  return {
    en: raw.name,
    zh: translatedFullName ?? raw.name,
    oracleId: typeof raw.oracle_id === 'string' ? raw.oracle_id : null,
    scryfallId: typeof raw.scryfall_id === 'string' ? raw.scryfall_id : null,
    faces,
    hasZh,
    zhSource: usedOracle && usedPrinted ? 'mixed' : usedPrinted ? 'printed' : usedOracle ? 'oracle' : 'none',
  };
}

export function buildRecords(items) {
  if (!Array.isArray(items)) return [];
  const unique = new Map();
  for (const item of items) {
    const record = buildRecord(item);
    if (!record) continue;
    const key = `${record.oracleId ?? record.scryfallId ?? record.en}|${normalizeName(record.en)}`;
    const previous = unique.get(key);
    if (!previous || (!previous.hasZh && record.hasZh)) unique.set(key, record);
  }
  return [...unique.values()];
}

/**
 * Exact-name resolution with an explicit precedence:
 *   1. a whole-card name match;
 *   2. otherwise exactly one face-name match.
 * Ambiguous names are reported as such; fuzzy suggestions are never used.
 */
export function resolveName(records, requestedName) {
  const key = normalizeName(requestedName);
  if (!key) return null;

  const fullMatches = records.filter((record) => normalizeName(record.en) === key);
  if (fullMatches.length === 1) {
    return { record: fullMatches[0], faceIndex: null, match: 'full' };
  }
  if (fullMatches.length > 1) return { ambiguous: true, reason: 'full-name' };

  const aliases = [];
  for (const record of records) {
    record.faces.forEach((face, faceIndex) => {
      if (normalizeName(face.enName) === key) aliases.push({ record, faceIndex });
    });
  }
  if (aliases.length === 1) {
    const alias = aliases[0];
    return { ...alias, match: 'face' };
  }
  if (aliases.length > 1) return { ambiguous: true, reason: 'face-name' };
  return null;
}

export function resolutionToValue(resolution) {
  if (!resolution) return { status: 'missing' };
  if (resolution.ambiguous) return { status: 'ambiguous', reason: resolution.reason ?? null };
  if (!resolution.record.hasZh) {
    return {
      status: 'untranslated',
      record: resolution.record,
      faceIndex: resolution.faceIndex,
    };
  }
  return {
    status: 'ok',
    record: resolution.record,
    faceIndex: resolution.faceIndex,
  };
}

/**
 * The name shown when replacing a requested label in place.
 */
export function translatedLabel(value) {
  if (!value || value.status !== 'ok' || !value.record) return null;
  const { record, faceIndex } = value;
  if (faceIndex === null || faceIndex === undefined) return record.zh;
  const face = record.faces[faceIndex];
  return face?.zhName ?? null;
}

/**
 * Faces to show in the card-text panel. A full-name lookup exposes every face;
 * a face-name lookup exposes only the face the user is looking at.
 */
export function displayFaces(value) {
  if (!value?.record) return [];
  const { record, faceIndex } = value;
  if (faceIndex === null || faceIndex === undefined) {
    return record.faces.map((face, index) => ({ ...face, index }));
  }
  const face = record.faces[faceIndex];
  return face ? [{ ...face, index: faceIndex }] : [];
}

export function untranslatedFields(face) {
  if (!face) return [];
  const fields = [];
  if (face.sources.name === 'english') fields.push('牌名');
  if (face.sources.type === 'english' && face.enType) fields.push('类别');
  if (face.sources.text === 'english' && face.enText) fields.push('规则文本');
  return fields;
}
