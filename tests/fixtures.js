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

export const coastalPiracy = {
  "name": "Coastal Piracy",
  "oracle_id": "8a05ec32-7b0c-4f23-a4f7-413301c2a70a",
  "scryfall_id": "coastalPiracy-1",
  "face_name": null,
  "type_line": "Enchantment",
  "oracle_text": "Whenever a creature you control deals combat damage to an opponent, you may draw a card.",
  "zhs_oracle": {
    "name": "沿海盗虐",
    "face_name": null,
    "type_line": "结界",
    "oracle_text": "每当一个由你操控的生物向任一对手造成战斗伤害时，你可以抓一张牌。",
    "former_names": [],
    "name_source": "official",
    "name_stage": 9,
    "text_source": "MTGZH",
    "text_stage": 5,
    "type_stage": 5
  },
  "zhs_card": null,
  "other_faces": []
};

export const selvalaHeartOfTheWilds = {
  "name": "Selvala, Heart of the Wilds",
  "oracle_id": "1d725121-e50c-42f0-9128-56802f07c89e",
  "scryfall_id": "selvalaHeartOfTheWilds-1",
  "face_name": null,
  "type_line": "Legendary Creature — Elf Scout",
  "oracle_text": "Whenever another creature enters, its controller may draw a card if its power is greater than each other creature's power.\n{G}, {T}: Add X mana in any combination of colors, where X is the greatest power among creatures you control.",
  "zhs_oracle": {
    "name": "荒野之心塞瓦拉",
    "face_name": null,
    "type_line": "传奇生物～妖精／斥候",
    "oracle_text": "每当另一个生物进场时，如果其力量比每个其他生物都大，则其操控者可以抓一张牌。\n{G}，{T}：加X点法术力，其颜色组合由你选择，X为由你操控之生物中的最大力量。",
    "former_names": [],
    "name_source": "official",
    "name_stage": 9,
    "text_source": "MTGZH",
    "text_stage": 5,
    "type_stage": 5
  },
  "zhs_card": {
    "name": "荒野之心塞瓦拉",
    "face_name": null,
    "type_line": "传奇生物～妖精／斥候",
    "printed_text": "每当另一个生物进战场时，如果其力量比每个其他生物都大，则其操控者可以抓一张牌。\\n{G}，{T}：加X点法术力，其颜色组合由你选择，X为由你操控之生物中的最大力量。",
    "flavor_name": null,
    "flavor_text": null,
    "extra": null,
    "source": "Chinese Simplified",
    "multiverse_id": 629188
  },
  "other_faces": []
};

export const academyRector = {
  "name": "Academy Rector",
  "oracle_id": "e3c85068-b4b6-40b9-a16c-5c3b2d059ec4",
  "scryfall_id": "academyRector-1",
  "face_name": null,
  "type_line": "Creature — Human Cleric",
  "oracle_text": "When this creature dies, you may exile it. If you do, search your library for an enchantment card, put that card onto the battlefield, then shuffle.",
  "zhs_oracle": {
    "name": "学院教务长",
    "face_name": null,
    "type_line": "生物～人类／僧侣",
    "oracle_text": "当此生物死去时，你可以将它放逐。若你如此作，则从你的牌库中搜寻一张结界牌，将该牌放进战场，然后洗牌。",
    "former_names": [],
    "name_source": "official",
    "name_stage": 9,
    "text_source": "MTGZH",
    "text_stage": 5,
    "type_stage": 5
  },
  "zhs_card": {
    "name": "学院教务长",
    "face_name": null,
    "type_line": "生物～僧侣",
    "printed_text": "当学院教务长从场上置入任何坟墓场时，你可将学院教务长移出游戏。若你如此做，则从你的牌库中搜寻一张结界牌，并将其放置进场。然后将你的牌库洗牌。",
    "flavor_name": null,
    "flavor_text": null,
    "extra": null,
    "source": "Chinese Traditional",
    "multiverse_id": null
  },
  "other_faces": []
};

export const kaaliaOfTheVast = {
  "name": "Kaalia of the Vast",
  "oracle_id": "cb8d80c9-ed58-4f2d-aa8c-c383370c7f1a",
  "scryfall_id": "kaaliaOfTheVast-1",
  "face_name": null,
  "type_line": "Legendary Creature — Human Cleric",
  "oracle_text": "Flying\nWhenever Kaalia attacks an opponent, you may put an Angel, Demon, or Dragon creature card from your hand onto the battlefield tapped and attacking that opponent.",
  "zhs_oracle": {
    "name": "穹境的卡莉雅",
    "face_name": null,
    "type_line": "传奇生物～人类／僧侣",
    "oracle_text": "飞行\n每当卡莉雅攻击任一对手时，你可以将一张天使，恶魔或龙生物牌从你手上横置放进战场，且正向该对手进行攻击。",
    "former_names": [],
    "name_source": "official",
    "name_stage": 9,
    "text_source": "MTGZH",
    "text_stage": 5,
    "type_stage": 5
  },
  "zhs_card": {
    "name": "穹境的卡莉雅",
    "face_name": null,
    "type_line": "传奇生物～人类／僧侣",
    "printed_text": "飞行\\n每当穹境的卡莉雅攻击任一对手时，你可以将一张天使，恶魔或龙生物牌从你手上横置放进战场，且正向该对手进行攻击。",
    "flavor_name": null,
    "flavor_text": "在广袤无垠的虚无之中，卡莉雅发现自己并非孤立无援。",
    "extra": null,
    "source": "Chinese Simplified",
    "multiverse_id": 664363
  },
  "other_faces": []
};

export const sylvanLibrary = {
  "name": "Sylvan Library",
  "oracle_id": "92eed395-62ca-4293-882b-8565c40daab5",
  "scryfall_id": "sylvanLibrary-1",
  "face_name": null,
  "type_line": "Enchantment",
  "oracle_text": "At the beginning of your draw step, you may draw two additional cards. If you do, choose two cards in your hand drawn this turn. For each of those cards, pay 4 life or put the card on top of your library.",
  "zhs_oracle": {
    "name": "森林图书馆",
    "face_name": null,
    "type_line": "结界",
    "oracle_text": "在你的抓牌步骤开始时，你可以额外抓两张牌。若你如此作，则从你手上选择两张本回合所抓的牌。对每张这类牌而言，除非支付4点生命，否则便将该牌置于你的牌库顶。",
    "former_names": [],
    "name_source": "official",
    "name_stage": 9,
    "text_source": "MTGZH",
    "text_stage": 5,
    "type_stage": 5
  },
  "zhs_card": {
    "name": "森林图书馆",
    "face_name": null,
    "type_line": "结界",
    "printed_text": "在你的抓牌步骤开始时，你可以额外抓两张牌。若你如此作，则从你手上选择两张本回合所抓的牌。对每张这类牌而言，除非支付4点生命，否则便将该牌置于你的牌库顶。",
    "flavor_name": null,
    "flavor_text": null,
    "extra": null,
    "source": "Chinese Simplified",
    "multiverse_id": 600880
  },
  "other_faces": []
};

export const barrowgoyf = {
  "name": "Barrowgoyf",
  "oracle_id": "74c0164c-130f-4572-9066-626c77f6e2ff",
  "scryfall_id": "barrowgoyf-1",
  "face_name": null,
  "type_line": "Creature — Lhurgoyf",
  "oracle_text": "Deathtouch, lifelink\nBarrowgoyf's power is equal to the number of card types among cards in all graveyards and its toughness is equal to that number plus 1.\nWhenever this creature deals combat damage to a player, you may mill that many cards. If you do, you may put a creature card from among them into your hand.",
  "zhs_oracle": {
    "name": "墓冢耶夫",
    "face_name": null,
    "type_line": "生物～拉高耶夫",
    "oracle_text": "死触，系命\n墓冢耶夫的力量等同于所有坟墓场中牌的牌张类别数量，其防御力等同于该数量加1。\n每当此生物对任一牌手造成战斗伤害时，你可以磨等量的牌。若你如此作，则你可以将其中一张生物牌置于你手上。",
    "former_names": [
      "大黑鳖"
    ],
    "name_source": "official",
    "name_stage": 9,
    "text_source": "MTGZH",
    "text_stage": 5,
    "type_stage": 5
  },
  "zhs_card": null,
  "other_faces": []
};

export const tymnaTheWeaver = {
  name: 'Tymna the Weaver',
  oracle_id: 'oracle-tymphna-the-weaver',
  scryfall_id: 'tymphna-the-weaver-1',
  face_name: null,
  type_line: 'Legendary Creature — Human Cleric',
  oracle_text: "Lifelink\nAt the beginning of each of your postcombat main phases, you may pay X life, where X is the number of opponents that were dealt combat damage this turn. If you do, draw X cards.\nPartner (You can have two commanders if both have partner.)",
  zhs_oracle: {
    name: '织命使堤谟娜',
    face_name: null,
    type_line: '传奇生物～人类／僧侣',
    oracle_text: "系命\n在你的每个战斗后的行动阶段开始时，你可以支付X点生命，X为本回合中受过战斗伤害的对手数量。若你如此作，则抓X张牌。\n拍档（你可将两个具有拍档异能的生物共同用作指挥官。）",
  },
  zhs_card: null,
  other_faces: [],
};

export const braidsArisenNightmare = {
  "name": "Braids, Arisen Nightmare",
  "oracle_id": "e0445c80-fa53-4c3e-881e-940e9fce7f57",
  "scryfall_id": "braids-arisen-nightmare-1",
  "face_name": null,
  "type_line": "Legendary Creature — Nightmare",
  "oracle_text": "At the beginning of your end step, you may sacrifice an artifact, creature, enchantment, land, or planeswalker. If you do, each opponent may sacrifice a permanent of their choice that shares a card type with it. For each opponent who doesn't, that player loses 2 life and you draw a card.",
  "zhs_oracle": {
    "name": "觉醒梦魇布蕾德",
    "face_name": null,
    "type_line": "传奇生物～梦魇",
    "oracle_text": "在你的结束步骤开始时，你可以牺牲一个神器，生物，结界，地或鹏洛客。若你如此作，则每位对手各可以牺牲一个依其选择之与它具共通牌张类别的永久物。对每位未如此作的对手而言，该牌手失去2点生命且你抓一张牌。",
    "former_names": [],
    "name_source": "official",
    "name_stage": 9,
    "text_source": "MTGZH",
    "text_stage": 5,
    "type_stage": 5
  },
  "zhs_card": null,
  "other_faces": []
};

export const archdruidsCharm = {
  "name": "Archdruid's Charm",
  "oracle_id": "3c1ef404-e2c6-486d-a5a2-d5779c71d498",
  "scryfall_id": "archdruids-charm-1",
  "face_name": null,
  "type_line": "Instant",
  "oracle_text": "Choose one —\n• Search your library for a creature or land card and reveal it. Put it onto the battlefield tapped if it's a land card. Otherwise, put it into your hand. Then shuffle.\n• Put a +1/+1 counter on target creature you control. It deals damage equal to its power to target creature you don't control.\n• Exile target artifact or enchantment.",
  "zhs_oracle": {
    "name": "高位德鲁伊护符",
    "face_name": null,
    "type_line": "瞬间",
    "oracle_text": "选择一项～\n•从你牌库中搜寻一张生物或地牌并展示之。如果它是地牌，则将它横置放进战场。若否，则将它置于你手上。然后洗牌。\n•在目标由你操控的生物上放置一个+1/+1指示物。它对目标不由你操控的生物造成伤害，其数量等同于前者的力量。\n•放逐目标神器或结界。",
    "former_names": [],
    "name_source": "official",
    "name_stage": 9,
    "text_source": "MTGZH",
    "text_stage": 5,
    "type_stage": 5
  },
  "zhs_card": {
    "name": "高位德鲁伊护符",
    "face_name": null,
    "type_line": "瞬间",
    "printed_text": "选择一项～\\n•从你牌库中搜寻一张生物或地牌并展示之。如果它是地牌，则将它横置放进战场。若否，则将它置于你手上。然后洗牌。\\n•在目标由你操控的生物上放置一个+1/+1指示物。它对目标不由你操控的生物造成伤害，其数量等同于前者的力量。\\n•放逐目标神器或结界。",
    "flavor_name": null,
    "flavor_text": null,
    "extra": null,
    "source": "Chinese Simplified",
    "multiverse_id": 648605
  },
  "other_faces": []
};

export const primevalTitan = {
  "name": "Primeval Titan",
  "oracle_id": "ae83ef2c-960f-4c5b-97cc-52465c687c18",
  "scryfall_id": "53760940-50e4-45d4-8297-353c9fc896e9",
  "face_name": null,
  "type_line": "Creature — Giant",
  "oracle_text": "Trample\nWhenever this creature enters or attacks, you may search your library for up to two land cards, put them onto the battlefield tapped, then shuffle.",
  "zhs_oracle": {
    "name": "太古泰坦",
    "face_name": null,
    "type_line": "生物～巨人",
    "oracle_text": "践踏\n每当此生物进场或攻击时，你可以从你的牌库中搜寻至多两张地牌，将它们横置放进战场，然后洗牌。",
    "former_names": [],
    "name_source": "official",
    "name_stage": 9,
    "text_source": "MTGZH",
    "text_stage": 5,
    "type_stage": 5
  },
  "zhs_card": {
    "name": "太古泰坦",
    "face_name": null,
    "type_line": "生物～巨人",
    "printed_text": "践踏\\n每当太古泰坦进战场或攻击时，你可以从你的牌库中搜寻至多两张地牌，将它们横置放进战场，然后将你的牌库洗牌。",
    "flavor_name": null,
    "flavor_text": "当大自然呼叫时，*跑*。",
    "extra": null,
    "source": "Chinese Simplified",
    "multiverse_id": 513299
  },
  "other_faces": []
};

export const sowingMycospawn = {
  "name": "Sowing Mycospawn",
  "oracle_id": "63a19c7c-49d7-4b75-aac8-d0ff36c45fb8",
  "scryfall_id": "cdfadb17-76ad-4d4d-9fa7-33c4b88b4c0a",
  "face_name": null,
  "type_line": "Creature — Eldrazi Fungus",
  "oracle_text": "Devoid (This card has no color.)\nKicker {1}{C} (You may pay an additional {1}{C} as you cast this spell.)\nWhen you cast this spell, search your library for a land card, put it onto the battlefield, then shuffle.\nWhen you cast this spell, if it was kicked, exile target land.",
  "zhs_oracle": {
    "name": "茂生孽菌体",
    "face_name": null,
    "type_line": "生物～奥札奇／真菌",
    "oracle_text": "虚色（此牌没有颜色。）\n增幅{1}{C}（你施放此咒语时可以额外支付{1}{C}。）\n当你施放此咒语时，从你牌库中搜寻一张地牌，将之放进战场，然后洗牌。\n当你施放此咒语时，若它已增幅，则放逐目标地。",
    "former_names": [
      "蘑菇"
    ],
    "name_source": "official",
    "name_stage": 9,
    "text_source": "MTGZH",
    "text_stage": 5,
    "type_stage": 5
  },
  "zhs_card": {
    "name": "茂生孽菌体",
    "face_name": null,
    "type_line": "生物～奥札奇／真菌",
    "printed_text": "虚色（此牌没有颜色。）\\n增幅{1}{C}（你施放此咒语时可以额外支付{1}{C}。）\\n当你施放此咒语时，从你牌库中搜寻一张地牌，将之放进战场，然后洗牌。\\n当你施放此咒语时，若它已增幅，则放逐目标地。",
    "flavor_name": null,
    "flavor_text": null,
    "extra": null,
    "source": "Chinese Simplified",
    "multiverse_id": 663974
  },
  "other_faces": []
};

export const nissaResurgentAnimist = {
  "name": "Nissa, Resurgent Animist",
  "oracle_id": "c1fc5923-c3cd-448a-98d1-c154661c2812",
  "scryfall_id": "248c76d3-b5cb-4582-be17-7cd1d0cb0f58",
  "face_name": null,
  "type_line": "Legendary Creature — Elf Scout",
  "oracle_text": "Landfall — Whenever a land you control enters, add one mana of any color. Then if this is the second time this ability has resolved this turn, reveal cards from the top of your library until you reveal an Elf or Elemental card. Put that card into your hand and the rest on the bottom of your library in a random order.",
  "zhs_oracle": {
    "name": "复生物灵师妮莎",
    "face_name": null,
    "type_line": "传奇生物～妖精／斥候",
    "oracle_text": "地落～每当一个由你操控的地进场时，加一点任意颜色的法术力。然后如果这是此异能在本回合第二次的结算，则从你的牌库顶开始展示牌，直到展示出一张妖精或元素牌为止。将该牌置于你手上，其余则以随机顺序置于你的牌库底。",
    "former_names": [],
    "name_source": "official",
    "name_stage": 9,
    "text_source": "MTGZH",
    "text_stage": 5,
    "type_stage": 5
  },
  "zhs_card": {
    "name": "复生物灵师妮莎",
    "face_name": null,
    "type_line": "传奇生物～妖精／斥候",
    "printed_text": "地落～每当一个地在你的操控下进战场时，加一点任意颜色的法术力。然后如果这是此异能在本回合第二次的结算，则从你的牌库顶开始展示牌，直到展示出一张妖精或元素牌为止。将该牌置于你手上，其余则以随机顺序置于你的牌库底。",
    "flavor_name": null,
    "flavor_text": null,
    "extra": null,
    "source": "Chinese Simplified",
    "multiverse_id": 615765
  },
  "other_faces": []
};
