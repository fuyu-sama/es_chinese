import test from 'node:test';
import assert from 'node:assert/strict';
import { translateAbilityText, translatePromptText } from '../src/cards/ability-text.js';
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
  slimefootAndSquee,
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

test('fixed Forge rules questions translate with the source card name', () => {
  const value = okValue(slimefootAndSquee);
  assert.equal(
    translatePromptText(
      value,
      'Slimefoot and Squee: If a commander is in a graveyard or in exile and that card was put into that zone since the last time state-based actions were checked, its owner may put it into the command zone.',
      { sourceName: 'Slimefoot and Squee' },
    ),
    '黏足与斯奎：如果指挥官在坟墓场或放逐区中，且该牌自上次检查状态动作以来被置入该区域，其拥有者可以将其置入统帅区。',
  );
  assert.equal(
    translatePromptText(
      value,
      "If a commander would be put into its owner's hand or library from anywhere, its owner may put it into the command zone instead.",
      { sourceName: 'Slimefoot and Squee' },
    ),
    '如果指挥官将从任何区域被置入其拥有者的手牌或牌库，其拥有者可以改为将其置入统帅区。',
  );
  assert.equal(
    translatePromptText(
      value,
      'Slimefoot and Squee: If a permanent leaves the battlefield, its owner may do the thing.',
      { sourceName: 'Slimefoot and Squee' },
    ),
    null,
  );
});
