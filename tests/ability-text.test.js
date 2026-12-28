import test from 'node:test';
import assert from 'node:assert/strict';
import { translateAbilityText } from '../src/cards/ability-text.js';
import {
  buildRecord,
  resolutionToValue,
  resolveName,
} from '../src/cards/records.js';
import {
  fable,
  lightningBolt,
  llanowarElves,
  momirAvatar,
  sealOfFire,
  solemnSimulacrum,
} from './fixtures.js';

function okValue(item, requested = item.name) {
  return resolutionToValue(resolveName([buildRecord(item)], requested));
}

test('activated abilities omit their cost and keep chosen X values', () => {
  const description = "Momir Vig, Simic Visionary Avatar - Create a token that's a copy of a creature card with mana value X chosen at random. Activate only as a sorcery and only once each turn. (X=3)";
  assert.equal(
    translateAbilityText(okValue(momirAvatar), description, {
      sourceName: momirAvatar.name,
    }),
    '析米克幻视师莫秘维化身 - 派出一个衍生物，此衍生物为一张随机选择之法术力值为X的生物牌之复制品。只能于法术时机起动，且每回合限一次。（X=3）',
  );
  assert.equal(
    translateAbilityText(okValue(llanowarElves), 'Llanowar Elves - Add {G}.', {
      sourceName: 'Llanowar Elves',
    }),
    '罗堰妖精 - 加{G}。',
  );
});

test('spell descriptions and self-referential triggered abilities match the right line', () => {
  assert.equal(
    translateAbilityText(
      okValue(lightningBolt),
      'Lightning Bolt - Lightning Bolt deals 3 damage to any target.',
      { sourceName: 'Lightning Bolt' },
    ),
    '闪电击 - 闪电击对任意一个目标造成3点伤害。',
  );
  assert.equal(
    translateAbilityText(
      okValue(solemnSimulacrum),
      'Solemn Simulacrum - When Solemn Simulacrum enters, you may search your library for a basic land card, put that card onto the battlefield tapped, then shuffle.',
      { sourceName: 'Solemn Simulacrum' },
    ),
    '黯色幻影 - 当此生物进场时，你可以从你牌库中搜寻一张基本地牌，将该牌横置放进战场，然后洗牌。',
  );
});

test('an unidentified ability stays untranslated instead of showing another line', () => {
  assert.equal(
    translateAbilityText(
      okValue(solemnSimulacrum),
      'Solemn Simulacrum - Draw seven cards.',
      { sourceName: 'Solemn Simulacrum' },
    ),
    null,
  );
});

test('abilities whose target was substituted still match their Oracle line', () => {
  assert.equal(
    translateAbilityText(
      okValue(sealOfFire),
      'Seal of Fire - Seal of Fire deals 2 damage to Forge AI.',
      { sourceName: 'Seal of Fire', targets: ['Forge AI'] },
    ),
    '火焰之缄印 - 它对任意一个目标造成2点伤害。',
  );
  assert.equal(
    translateAbilityText(
      okValue(lightningBolt),
      'Lightning Bolt - Lightning Bolt deals 3 damage to Grizzly Bears.',
      { sourceName: 'Lightning Bolt', targets: ['Grizzly Bears'] },
    ),
    '闪电击 - 闪电击对任意一个目标造成3点伤害。',
  );
  assert.equal(
    translateAbilityText(
      okValue(sealOfFire),
      'Seal of Fire - Seal of Fire deals 2 damage to Forge AI.',
      { sourceName: 'Seal of Fire' },
    ),
    null,
  );
});

test('a generic target phrase keeps working when the target label is a card name', () => {
  const shatter = {
    name: 'Shatter',
    oracle_id: 'oracle-shatter',
    scryfall_id: 'shatter-1',
    face_name: null,
    type_line: 'Instant',
    oracle_text: 'Destroy target artifact.',
    zhs_oracle: {
      name: '粉碎',
      type_line: '瞬间',
      oracle_text: '消灭目标神器。',
    },
    other_faces: [],
  };
  assert.equal(
    translateAbilityText(
      okValue(shatter),
      'Shatter - Destroy Sol Ring.',
      { sourceName: 'Shatter', targets: ['Sol Ring'] },
    ),
    '粉碎 - 消灭目标神器。',
  );
});

test('face-specific ideal descriptions use that face translation', () => {
  const value = okValue(fable, 'Reflection of Kiki-Jiki');
  assert.equal(
    translateAbilityText(value, 'Reflection of Kiki-Jiki - Create a token.', {
      sourceName: 'Reflection of Kiki-Jiki',
    }),
    '奇奇几奇映影 - 派出一个衍生物。',
  );
});
