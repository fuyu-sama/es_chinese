import test from 'node:test';
import assert from 'node:assert/strict';
import {
  translateAbilitySegments,
  translateAbilityText,
  translateDamageDescription,
  translatePromptTemplate,
  translatePromptText,
} from '../src/cards/ability-text.js';
import {
  buildRecord,
  resolutionToValue,
  resolveName,
} from '../src/cards/records.js';
import {
  academyRector,
  archdruidsCharm,
  barrowgoyf,
  braidsArisenNightmare,
  coastalPiracy,
  fable,
  kaaliaOfTheVast,
  lightningBolt,
  llanowarElves,
  momirAvatar,
  nissaResurgentAnimist,
  primevalTitan,
  sealOfFire,
  selvalaHeartOfTheWilds,
  slimefootAndSquee,
  solemnSimulacrum,
  sowingMycospawn,
  sylvanLibrary,
  tymnaTheWeaver,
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

test('Oracle rule templates mark only linked card-name self references', () => {
  const value = okValue(barrowgoyf);
  const description = 'Whenever Barrowgoyf deals combat damage to a player, you may mill that many cards. If you do, you may put a creature card from among them into your hand.';
  assert.deepEqual(
    translateAbilitySegments(value, description, {
      sourceName: barrowgoyf.name,
      nameLinks: ['Barrowgoyf'],
    }),
    [
      { type: 'text', text: '每当' },
      { type: 'name' },
      {
        type: 'text',
        text: '对任一牌手造成战斗伤害时，你可以磨等量的牌。若你如此作，则你可以将其中一张生物牌置于你手上。',
      },
    ],
  );
});

test('pronoun and that-card self references stay text unless the prompt linked them', () => {
  const value = okValue(academyRector);
  const one = 'When Academy Rector dies, you may exile it. If you do, search your library for an enchantment card, put that card onto the battlefield, then shuffle.';
  const segments = translateAbilitySegments(value, one, {
    sourceName: academyRector.name,
    nameLinks: ['Academy Rector'],
  });
  assert.equal(segments.filter((segment) => segment.type === 'name').length, 1);
  assert.equal(segments.map((segment) => segment.text ?? '').join(''), '当死去时，你可以将它放逐。若你如此作，则从你的牌库中搜寻一张结界牌，将该牌放进战场，然后洗牌。');

  const two = 'When Academy Rector dies, you may exile Academy Rector. If you do, search your library for an enchantment card, put that card onto the battlefield, then shuffle.';
  assert.equal(
    translateAbilitySegments(value, two, {
      sourceName: academyRector.name,
      nameLinks: ['Academy Rector', 'Academy Rector'],
    }).filter((segment) => segment.type === 'name').length,
    2,
  );
});

test('short translated names that cannot be aligned return no inline template but still translate', () => {
  const value = okValue(kaaliaOfTheVast);
  const description = 'Whenever Kaalia attacks an opponent, you may put an Angel, Demon, or Dragon creature card from your hand onto the battlefield tapped and attacking that opponent.';
  assert.equal(
    translateAbilitySegments(value, description, {
      sourceName: kaaliaOfTheVast.name,
      nameLinks: ['Kaalia'],
    }),
    null,
  );
  assert.equal(
    translateAbilityText(value, description, { sourceName: kaaliaOfTheVast.name }),
    '每当卡莉雅攻击任一对手时，你可以将一张天使，恶魔或龙生物牌从你手上横置放进战场，且正向该对手进行攻击。',
  );
});

test('Oracle rules without a source self reference return one complete Chinese text segment', () => {
  const cases = [
    [coastalPiracy, 'Whenever a creature you control deals combat damage to an opponent, you may draw a card.', '每当一个由你操控的生物向任一对手造成战斗伤害时，你可以抓一张牌。'],
    [selvalaHeartOfTheWilds, "Whenever another creature enters, its controller may draw a card if its power is greater than each other creature's power.", '每当另一个生物进场时，如果其力量比每个其他生物都大，则其操控者可以抓一张牌。'],
    [sylvanLibrary, 'At the beginning of your draw step, you may draw two additional cards. If you do, choose two cards in your hand drawn this turn. For each of those cards, pay 4 life or put the card on top of your library.', '在你的抓牌步骤开始时，你可以额外抓两张牌。若你如此作，则从你手上选择两张本回合所抓的牌。对每张这类牌而言，除非支付4点生命，否则便将该牌置于你的牌库顶。'],
  ];
  for (const [card, description, chinese] of cases) {
    assert.deepEqual(
      translateAbilitySegments(okValue(card), description, {
        sourceName: card.name,
        nameLinks: [],
      }),
      [{ type: 'text', text: chinese }],
    );
  }
});

test('runtime draw-for-card questions become segmented prompts with one name slot', () => {
  const value = okValue(sylvanLibrary);
  assert.deepEqual(
    translatePromptTemplate(value, 'Draw 2 card(s) for Sylvan Library?', {
      sourceName: sylvanLibrary.name,
    }),
    [
      { type: 'name' },
      { type: 'text', text: '：抓 2 张牌？' },
    ],
  );
  assert.equal(
    translatePromptTemplate(value, 'Draw 2 card(s) for another card?', {
      sourceName: sylvanLibrary.name,
    }),
    null,
  );
  assert.deepEqual(
    translatePromptTemplate(value, 'Do you want to draw a card?', {
      sourceName: sylvanLibrary.name,
    }),
    [{ type: 'text', text: '你想抓一张牌吗？' }],
  );
  assert.deepEqual(
    translatePromptTemplate(okValue(tymnaTheWeaver), 'Pay 0 life?', {
      sourceName: tymnaTheWeaver.name,
    }),
    [{ type: 'text', text: '支付 0 点生命？' }],
  );
  assert.deepEqual(
    translatePromptTemplate(okValue(braidsArisenNightmare), 'Do you want to sacrifice?', {
      sourceName: braidsArisenNightmare.name,
    }),
    [{ type: 'text', text: '要牺牲吗？' }],
  );
});

test('an Oracle wording difference by phrase of choice still matches the official line', () => {
  const value = okValue(braidsArisenNightmare);
  const forgeText = "At the beginning of your end step, you may sacrifice an artifact, creature, enchantment, land, or planeswalker. If you do, each opponent may sacrifice a permanent that shares a card type with it. For each opponent who doesn't, that player loses 2 life and you draw a card.";
  assert.equal(
    translateAbilityText(value, forgeText, { sourceName: braidsArisenNightmare.name }),
    '在你的结束步骤开始时，你可以牺牲一个神器，生物，结界，地或鹏洛客。若你如此作，则每位对手各可以牺牲一个依其选择之与它具共通牌张类别的永久物。对每位未如此作的对手而言，该牌手失去2点生命且你抓一张牌。',
  );
});

test('modal spell mode descriptions match Oracle bullet lines with substituted targets', () => {
  const value = okValue(archdruidsCharm);
  assert.equal(
    translateAbilityText(
      value,
      "Archdruid's Charm - Put a +1/+1 counter on Lotus Cobra. It deals damage equal to its power to Grizzly Bears.",
      { sourceName: archdruidsCharm.name, targets: ['Lotus Cobra', 'Grizzly Bears'] },
    ),
    '高位德鲁伊护符 - 在目标由你操控的生物上放置一个+1/+1指示物。它对目标不由你操控的生物造成伤害，其数量等同于前者的力量。',
  );
  assert.equal(
    translateAbilityText(
      value,
      "Archdruid's Charm - Put a +1/+1 counter on target creature you control. It deals damage equal to its power to target creature you don't control.",
      { sourceName: archdruidsCharm.name },
    ),
    '高位德鲁伊护符 - 在目标由你操控的生物上放置一个+1/+1指示物。它对目标不由你操控的生物造成伤害，其数量等同于前者的力量。',
  );
});

test('combat damage-assignment explanations keep the live card name and amount', () => {
  assert.equal(
    translateDamageDescription(
      okValue(primevalTitan),
      'Primeval Titan deals 33 damage — divide it among the blockers; assign lethal to each before it tramples over.',
      { sourceName: primevalTitan.name },
    ),
    '太古泰坦造成33点伤害——在阻挡者之间分配伤害；必须先为每个阻挡者分配致命伤害，才能将溢出伤害分配给防御牌手。',
  );
  assert.equal(
    translateDamageDescription(
      okValue(nissaResurgentAnimist),
      'Nissa, Resurgent Animist deals 7 damage — assign lethal to the blocker before it tramples over.',
      { sourceName: nissaResurgentAnimist.name },
    ),
    '复生物灵师妮莎造成7点伤害——必须先为该阻挡者分配致命伤害，才能将溢出伤害分配给防御牌手。',
  );
  assert.equal(
    translateDamageDescription(
      okValue(sowingMycospawn),
      'Sowing Mycospawn deals 4 damage — divide it among the blockers.',
      { sourceName: sowingMycospawn.name },
    ),
    '茂生孽菌体造成4点伤害——在阻挡者之间分配伤害。',
  );
});

test('unknown damage-assignment wording or a mismatched source stays English', () => {
  assert.equal(
    translateDamageDescription(
      okValue(primevalTitan),
      'Primeval Titan deals 33 damage — arrange the damage as you like.',
      { sourceName: primevalTitan.name },
    ),
    null,
  );
  assert.equal(
    translateDamageDescription(
      okValue(primevalTitan),
      'Primeval Titan deals 33 damage — divide it among the defenders; the rest is yours.',
      { sourceName: primevalTitan.name },
    ),
    null,
  );
  assert.equal(
    translateDamageDescription(
      okValue(primevalTitan),
      'Sowing Mycospawn deals 33 damage — divide it among the blockers; assign lethal to each before it tramples over.',
      { sourceName: primevalTitan.name },
    ),
    null,
  );
});
