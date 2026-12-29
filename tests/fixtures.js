export const lightningBolt = {
  name: 'Lightning Bolt',
  oracle_id: 'oracle-lightning-bolt',
  scryfall_id: 'bolt-1',
  face_name: null,
  type_line: 'Instant',
  oracle_text: 'Lightning Bolt deals 3 damage to any target.',
  zhs_oracle: {
    name: '闪电击',
    face_name: null,
    type_line: '瞬间',
    oracle_text: '闪电击对任意一个目标造成3点伤害。',
  },
  zhs_card: {
    name: '闪电击',
    face_name: null,
    type_line: '瞬间',
    printed_text: '闪电击对任意一个目标造成3点伤害。',
  },
  other_faces: [],
};

export const momirAvatar = {
  name: 'Momir Vig, Simic Visionary Avatar',
  oracle_id: 'oracle-momir-avatar',
  scryfall_id: 'momir-avatar-1',
  face_name: null,
  type_line: 'Vanguard',
  oracle_text: "{X}, Discard a card: Create a token that's a copy of a creature card with mana value X chosen at random. Activate only as a sorcery and only once each turn.",
  zhs_oracle: {
    name: '析米克幻视师莫秘维化身',
    face_name: null,
    type_line: '先锋',
    oracle_text: '{X}，弃一张牌：派出一个衍生物，此衍生物为一张随机选择之法术力值为X的生物牌之复制品。只能于法术时机起动，且每回合限一次。',
  },
  zhs_card: null,
  other_faces: [],
};

export const llanowarElves = {
  name: 'Llanowar Elves',
  oracle_id: 'oracle-llanowar-elves',
  scryfall_id: 'llanowar-elves-1',
  face_name: null,
  type_line: 'Creature — Elf Druid',
  oracle_text: '{T}: Add {G}.',
  zhs_oracle: {
    name: '罗堰妖精',
    face_name: null,
    type_line: '生物～妖精／德鲁伊',
    oracle_text: '{T}：加{G}。',
  },
  zhs_card: null,
  other_faces: [],
};

export const sealOfFire = {
  name: 'Seal of Fire',
  oracle_id: 'oracle-seal-of-fire',
  scryfall_id: 'seal-of-fire-1',
  face_name: null,
  type_line: 'Enchantment',
  oracle_text: 'Sacrifice this enchantment: It deals 2 damage to any target.',
  zhs_oracle: {
    name: '火焰之缄印',
    face_name: null,
    type_line: '结界',
    oracle_text: '牺牲此结界：它对任意一个目标造成2点伤害。',
  },
  zhs_card: null,
  other_faces: [],
};

export const slimefootAndSquee = {
  name: 'Slimefoot and Squee',
  oracle_id: 'oracle-slimefoot-and-squee',
  scryfall_id: 'slimefoot-and-squee-1',
  face_name: null,
  type_line: 'Legendary Creature — Fungus Warrior',
  oracle_text: 'Whenever Slimefoot and Squee enters or attacks, create a 1/1 green Saproling creature token.\n{1}{B}{R}{G}, Sacrifice a Saproling: Return this card and up to one other target creature card from your graveyard to the battlefield. Activate only as a sorcery.',
  zhs_oracle: {
    name: '黏足与斯奎',
    face_name: null,
    type_line: '传奇生物～真菌／鬼怪',
    oracle_text: '每当黏足与斯奎进场或攻击时，派出一个1/1绿色腐生物衍生生物。\n{1}{B}{R}{G}，牺牲一个腐生物：将此牌和至多另一张目标生物牌从你的坟墓场移回战场。只能于法术时机起动。',
  },
  zhs_card: null,
  other_faces: [],
};

export const solemnSimulacrum = {
  name: 'Solemn Simulacrum',
  oracle_id: 'oracle-solemn-simulacrum',
  scryfall_id: 'solemn-simulacrum-1',
  face_name: null,
  type_line: 'Artifact Creature — Golem',
  oracle_text: 'When this creature enters, you may search your library for a basic land card, put that card onto the battlefield tapped, then shuffle.\nWhen this creature dies, you may draw a card.',
  zhs_oracle: {
    name: '黯色幻影',
    face_name: null,
    type_line: '神器生物～魔像',
    oracle_text: '当此生物进场时，你可以从你牌库中搜寻一张基本地牌，将该牌横置放进战场，然后洗牌。\n当此生物死去时，你可以抓一张牌。',
  },
  zhs_card: null,
  other_faces: [],
};

export const emeritus = {
  name: 'Emeritus of Conflict // Lightning Bolt',
  oracle_id: 'oracle-emeritus',
  scryfall_id: 'emeritus-1',
  face_name: 'Emeritus of Conflict',
  type_line: 'Creature — Human Wizard',
  oracle_text: 'First strike',
  zhs_oracle: {
    name: '兴战尊贤 // 闪电击',
    face_name: '兴战尊贤',
    type_line: '生物～人类／法术师',
    oracle_text: '先攻',
  },
  zhs_card: {},
  other_faces: [
    {
      name: 'Emeritus of Conflict // Lightning Bolt',
      face_name: 'Lightning Bolt',
      oracle_id: 'oracle-emeritus',
      type_line: 'Instant',
      oracle_text: 'Lightning Bolt deals 3 damage to any target.',
      zhs_oracle: {
        name: '兴战尊贤 // 闪电击',
        face_name: '闪电击',
        type_line: '瞬间',
        oracle_text: '闪电击对任意一个目标造成3点伤害。',
      },
      zhs_card: {},
      other_faces: [],
    },
  ],
};

export const fable = {
  name: 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki',
  oracle_id: 'oracle-fable',
  scryfall_id: 'fable-1',
  face_name: 'Fable of the Mirror-Breaker',
  type_line: 'Enchantment — Saga',
  oracle_text: 'Read ahead',
  zhs_oracle: {
    name: '破镜奇谭 // 奇奇几奇映影',
    face_name: '破镜奇谭',
    type_line: '结界～传纪',
    oracle_text: '（于此传纪进场时及于你抓牌步骤后，加一个学问指示物。）',
  },
  zhs_card: {},
  other_faces: [
    {
      name: 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki',
      face_name: 'Reflection of Kiki-Jiki',
      oracle_id: 'oracle-fable',
      type_line: 'Enchantment Creature — Goblin',
      oracle_text: '{T}: Create a token.',
      zhs_oracle: {
        name: '破镜奇谭 // 奇奇几奇映影',
        face_name: '奇奇几奇映影',
        type_line: '结界生物～鬼怪',
        oracle_text: '{1}，{T}：派出一个衍生物。',
      },
      zhs_card: {},
      other_faces: [],
    },
  ],
};

export const otherBoltFace = {
  name: 'Other Card // Lightning Bolt',
  oracle_id: 'oracle-other-bolt',
  face_name: 'Other Card',
  type_line: 'Sorcery',
  oracle_text: 'Other text',
  zhs_oracle: {
    name: '另一张牌 // 闪电击',
    face_name: '另一张牌',
    type_line: '法术',
    oracle_text: '另一段文本。',
  },
  other_faces: [
    {
      name: 'Other Card // Lightning Bolt',
      face_name: 'Lightning Bolt',
      oracle_id: 'oracle-other-bolt',
      type_line: 'Instant',
      oracle_text: 'A different Lightning Bolt.',
      zhs_oracle: {
        name: '另一张牌 // 闪电击',
        face_name: '闪电击',
        type_line: '瞬间',
        oracle_text: '另一个版本的闪电击。',
      },
      other_faces: [],
    },
  ],
};

export const partialCard = {
  name: 'Partial Card',
  oracle_id: 'oracle-partial',
  face_name: null,
  type_line: 'Artifact',
  oracle_text: 'Oracle text',
  zhs_oracle: {
    name: null,
    face_name: null,
    type_line: '神器',
    oracle_text: null,
  },
  zhs_card: {
    name: '部分牌',
    type_line: '神器',
    printed_text: '第一行\\n第二行',
  },
  other_faces: [],
};

export const untranslatedCard = {
  name: 'Untranslated Card',
  oracle_id: 'oracle-untranslated',
  face_name: null,
  type_line: 'Instant',
  oracle_text: 'Do the thing.',
  zhs_oracle: null,
  zhs_card: null,
  other_faces: [],
};

export const minscAndBoo = {
  name: 'Minsc & Boo, Timeless Heroes',
  oracle_id: 'oracle-minsc-and-boo',
  scryfall_id: 'minsc-and-boo-1',
  face_name: null,
  type_line: 'Legendary Planeswalker — Minsc',
  oracle_text: "When Minsc & Boo enters and at the beginning of your upkeep, you may create Boo, a legendary 1/1 red Hamster creature token with trample and haste.\n+1: Put three +1/+1 counters on up to one target creature with trample or haste.\n−2: Sacrifice a creature. When you do, Minsc & Boo deals X damage to any target, where X is that creature's power. If the sacrificed creature was a Hamster, draw X cards.\nMinsc & Boo, Timeless Heroes can be your commander.",
  zhs_oracle: {
    name: '历时英雄明斯克与布布',
    face_name: null,
    type_line: '传奇鹏洛客～明斯克',
    oracle_text: "当明斯克与布布进场和在你的维持开始时，你可以派出传奇衍生生物布布，其为1/1红色，具践踏与敏捷异能的仓鼠。\n+1：在至多一个目标具践踏或敏捷异能的生物上放置三个+1/+1指示物。\n-2：牺牲一个生物。当你如此作时，明斯克与布布对任意一个目标造成X点伤害，X为该生物的力量。如果所牺牲的生物是仓鼠，则抓X张牌。\n明斯克与布布可用作指挥官。",
  },
  zhs_card: null,
  other_faces: [],
};
