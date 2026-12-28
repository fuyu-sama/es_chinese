import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRecord,
  buildRecords,
  displayFaces,
  resolveName,
  resolutionToValue,
  translatedLabel,
  untranslatedFields,
} from '../src/cards/records.js';
import {
  fable,
  emeritus,
  lightningBolt,
  otherBoltFace,
  partialCard,
  untranslatedCard,
} from './fixtures.js';

test('buildRecord keeps oracle text and per-face names', () => {
  const record = buildRecord(fable);
  assert.equal(record.en, fable.name);
  assert.equal(record.zh, '破镜奇谭 // 奇奇几奇映影');
  assert.equal(record.faces.length, 2);
  assert.equal(record.faces[0].enName, 'Fable of the Mirror-Breaker');
  assert.equal(record.faces[0].zhName, '破镜奇谭');
  assert.equal(record.faces[1].enName, 'Reflection of Kiki-Jiki');
  assert.equal(record.faces[1].zhName, '奇奇几奇映影');
  assert.match(record.faces[1].zhText, /派出一个衍生物/);
  assert.equal(record.zhSource, 'oracle');
});

test('oracle fields fall back to printed Chinese and literal newlines are normalized', () => {
  const record = buildRecord(partialCard);
  assert.equal(record.zh, '部分牌');
  assert.equal(record.faces[0].zhName, '部分牌');
  assert.equal(record.faces[0].zhType, '神器');
  assert.equal(record.faces[0].sources.type, 'oracle');
  assert.equal(record.faces[0].sources.name, 'printed');
  assert.equal(record.faces[0].sources.text, 'printed');
  assert.equal(record.faces[0].zhText, '第一行\n第二行');
  assert.equal(record.zhSource, 'mixed');
});

test('a card with no Chinese fields is untranslated and keeps English text', () => {
  const record = buildRecord(untranslatedCard);
  assert.equal(record.hasZh, false);
  assert.equal(record.zh, 'Untranslated Card');
  assert.equal(record.faces[0].zhText, 'Do the thing.');
  assert.equal(translatedLabel({ status: 'ok', record, faceIndex: null }), 'Untranslated Card');
  const value = resolutionToValue(resolveName([record], 'Untranslated Card'));
  assert.equal(value.status, 'untranslated');
});

test('whole-card names win over face aliases', () => {
  const records = buildRecords([lightningBolt, emeritus, fable]);
  const bolt = resolveName(records, 'Lightning Bolt');
  assert.equal(bolt.match, 'full');
  assert.equal(bolt.record.en, 'Lightning Bolt');
  assert.equal(bolt.faceIndex, null);
  assert.equal(translatedLabel(resolutionToValue(bolt)), '闪电击');

  const full = resolveName(records, fable.name);
  assert.equal(full.match, 'full');
  assert.equal(full.faceIndex, null);
  assert.equal(translatedLabel(resolutionToValue(full)), '破镜奇谭 // 奇奇几奇映影');

  const front = resolveName(records, 'Fable of the Mirror-Breaker');
  assert.equal(front.match, 'face');
  assert.equal(front.faceIndex, 0);
  assert.equal(translatedLabel(resolutionToValue(front)), '破镜奇谭');

  const back = resolveName(records, 'Reflection of Kiki-Jiki');
  assert.equal(back.match, 'face');
  assert.equal(back.faceIndex, 1);
  assert.equal(translatedLabel(resolutionToValue(back)), '奇奇几奇映影');
});

test('an ambiguous face name is skipped when no whole-card name exists', () => {
  const records = buildRecords([otherBoltFace, {
    ...otherBoltFace,
    name: 'Yet Another Card // Lightning Bolt',
    oracle_id: 'oracle-yet-another',
    other_faces: otherBoltFace.other_faces.map((face) => ({
      ...face,
      name: 'Yet Another Card // Lightning Bolt',
      oracle_id: 'oracle-yet-another',
    })),
  }]);
  const result = resolveName(records, 'Lightning Bolt');
  assert.equal(result.ambiguous, true);
  assert.equal(resolutionToValue(result).status, 'ambiguous');
  assert.equal(translatedLabel(resolutionToValue(result)), null);
});

test('multiple whole-card matches are ambiguous rather than silently choosing one', () => {
  const records = buildRecords([
    lightningBolt,
    { ...lightningBolt, oracle_id: 'oracle-lightning-bolt-2', scryfall_id: 'bolt-2' },
  ]);
  assert.equal(records.length, 2);
  const result = resolveName(records, 'Lightning Bolt');
  assert.equal(result.ambiguous, true);
  assert.equal(result.reason, 'full-name');
});

test('displayFaces shows the requested face only for a face lookup', () => {
  const record = buildRecord(fable);
  const fullValue = { status: 'ok', record, faceIndex: null };
  assert.equal(displayFaces(fullValue).length, 2);
  const faceValue = { status: 'ok', record, faceIndex: 1 };
  const faces = displayFaces(faceValue);
  assert.equal(faces.length, 1);
  assert.equal(faces[0].zhName, '奇奇几奇映影');
});

test('missing fields are reported without discarding the translated ones', () => {
  const record = buildRecord({
    ...untranslatedCard,
    zhs_oracle: {
      name: '只有名字',
      type_line: null,
      oracle_text: null,
    },
  });
  assert.equal(record.hasZh, true);
  const fields = untranslatedFields(record.faces[0]);
  assert.deepEqual(fields, ['类别', '规则文本']);
});

test('numeric HTML-looking text is kept as text', () => {
  const record = buildRecord({
    ...lightningBolt,
    zhs_oracle: { ...lightningBolt.zhs_oracle, oracle_text: '<img src=x onerror=alert(1)>' },
  });
  assert.equal(record.faces[0].zhText, '<img src=x onerror=alert(1)>');
});
