import test from 'node:test';
import assert from 'node:assert/strict';
import { StackLocalizer } from '../src/cards/stack-localizer.js';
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
  kaaliaOfTheVast,
  lightningBolt,
  llanowarElves,
  minscAndBoo,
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
import {
  createCatalog,
  makeDom,
  settle,
} from './helpers.js';

function okValue(item, requested = item.name) {
  return resolutionToValue(resolveName([buildRecord(item)], requested));
}

const MOMIR_NAME = '析米克幻视师莫秘维化身';
const MOMIR_TEXT = '析米克幻视师莫秘维化身 - 派出一个衍生物，此衍生物为一张随机选择之法术力值为X的生物牌之复制品。只能于法术时机起动，且每回合限一次。（X=3）';
const MOMIR_EN = "Momir Vig, Simic Visionary Avatar - Create a token that's a copy of a creature card with mana value X chosen at random. Activate only as a sorcery and only once each turn. (X=3)";

function boot({ body, values, translateNames = true, translateText = true }) {
  const dom = makeDom(body);
  const { window } = dom;
  const document = window.document;
  const catalog = createCatalog(values);
  const localizer = new StackLocalizer({
    catalog,
    document,
    window,
    translateNames,
    translateText,
  });
  localizer.start();
  localizer.flush();
  return { dom, window, document, catalog, localizer };
}

function symbolAwareText(element) {
  let text = '';
  for (const child of element.childNodes) {
    text += child.nodeType === 3 ? child.nodeValue : child.getAttribute?.('alt') ?? '';
  }
  return text;
}

test('stack ability names and descriptions are replaced in place, including the preview', async () => {
  const { document, localizer } = boot({
    body: `
      <div class="wr-game-root">
        <div data-stack-item-kind="ability" data-stack-item-id="10">
          <div><span>${momirAvatar.name}</span></div>
          <div>Activated Ability</div>
          <div data-testid="ability-body">${MOMIR_EN}</div>
        </div>
      </div>
      <div data-variant="anchored" role="dialog">
        <div data-ability-preview="true">
          <div><span>${momirAvatar.name}</span></div>
          <div>Activated Ability</div>
          <div data-testid="ability-preview-body">${MOMIR_EN}<div class="mt-2">target creature</div></div>
        </div>
      </div>
    `,
    values: { [momirAvatar.name.toLowerCase()]: okValue(momirAvatar) },
  });
  await settle();
  localizer.flush();

  const tile = document.querySelector('[data-stack-item-kind="ability"]');
  assert.equal(tile.querySelector('span').textContent, MOMIR_NAME);
  assert.equal(tile.querySelector('[data-testid="ability-body"]').textContent, MOMIR_TEXT);

  const preview = document.querySelector('[data-ability-preview]');
  assert.equal(preview.querySelector('span').textContent, MOMIR_NAME);
  assert.equal(
    preview.querySelector('[data-testid="ability-preview-body"]').firstChild.nodeValue,
    MOMIR_TEXT,
  );
  assert.equal(preview.querySelector('.mt-2').textContent, 'target creature');
  localizer.stop();
});

test('mana symbols stay in the same order while the surrounding text becomes Chinese', async () => {
  const { document, localizer } = boot({
    body: `
      <div data-stack-item-kind="ability">
        <div><span>Llanowar Elves</span></div>
        <div data-testid="ability-body">Llanowar Elves - Add <img alt="{G}">.</div>
      </div>
    `,
    values: { 'llanowar elves': okValue(llanowarElves) },
  });
  await settle();
  localizer.flush();

  const body = document.querySelector('[data-testid="ability-body"]');
  assert.equal(body.childNodes[0].nodeValue, '罗堰妖精 - 加');
  assert.equal(body.childNodes[1].tagName, 'IMG');
  assert.equal(body.childNodes[1].getAttribute('alt'), '{G}');
  assert.equal(body.childNodes[2].nodeValue, '。');
  localizer.stop();
});

test('an ability that cannot be matched line-for-line is left alone', async () => {
  const { document, localizer } = boot({
    body: `
      <div data-stack-item-kind="ability">
        <div><span>Solemn Simulacrum</span></div>
        <div data-testid="ability-body">Solemn Simulacrum - Draw seven cards.</div>
      </div>
    `,
    values: { 'solemn simulacrum': okValue(solemnSimulacrum) },
  });
  await settle();
  localizer.flush();
  assert.equal(
    document.querySelector('[data-testid="ability-body"]').textContent,
    'Solemn Simulacrum - Draw seven cards.',
  );
  assert.equal(document.querySelector('span').textContent, '黯色幻影');
  localizer.stop();
});

test('a target name in the ability text is matched through the target row or preview note', async () => {
  const english = 'Seal of Fire - Seal of Fire deals 2 damage to Forge AI.';
  const chinese = '火焰之缄印 - 它对任意一个目标造成2点伤害。';
  const { document, localizer } = boot({
    body: `
      <div data-stack-item-kind="ability">
        <div><span>Seal of Fire</span></div>
        <div>Activated Ability</div>
        <div data-testid="ability-body">${english}</div>
        <div data-testid="ability-targets">
          <span aria-hidden="true">→</span>
          <span title="Forge AI"><span>Forge AI</span></span>
        </div>
      </div>
      <div data-ability-preview="true">
        <div><span>Seal of Fire</span></div>
        <div>Activated Ability</div>
        <div data-testid="ability-preview-body">${english}<div class="mt-2">Forge AI</div></div>
      </div>
    `,
    values: { 'seal of fire': okValue(sealOfFire) },
  });
  await settle();
  localizer.flush();
  assert.equal(
    document.querySelector('[data-testid="ability-body"]').textContent,
    chinese,
  );
  const previewBody = document.querySelector('[data-testid="ability-preview-body"]');
  assert.equal(previewBody.firstChild.nodeValue, chinese);
  assert.equal(previewBody.querySelector('.mt-2').textContent, 'Forge AI');
  localizer.stop();
});

test('planeswalker ability menus translate each rules line and restore their original text', async () => {
  const first = 'Put three +1/+1 counters on up to one target creature with trample or haste.';
  const second = "Sacrifice a creature. When you do, Minsc & Boo deals X damage to any target, where X is that creature's power. If the sacrificed creature was a Hamster, draw X cards.";
  const unknown = 'Draw seven cards.';
  const { document, catalog, localizer } = boot({
    body: `
      <div role="menu" aria-label="Abilities for Minsc & Boo, Timeless Heroes">
        <div class="at-card-row"><button class="pk-row-hit" role="menuitem"><span class="at-card-clamp">${first}</span></button><kbd>1</kbd></div>
        <div class="at-card-row"><button class="pk-row-hit" role="menuitem"><span class="at-card-clamp">${second}</span></button><kbd>2</kbd></div>
        <div class="at-card-row"><button class="pk-row-hit" role="menuitem"><span class="at-card-clamp">${unknown}</span></button><kbd>3</kbd></div>
      </div>
    `,
    values: { [minscAndBoo.name.toLowerCase()]: okValue(minscAndBoo) },
  });
  await settle();
  localizer.flush();

  const menu = document.querySelector('[role="menu"]');
  const labels = [...menu.querySelectorAll('.at-card-clamp')];
  assert.equal(menu.getAttribute('aria-label'), 'Abilities for Minsc & Boo, Timeless Heroes');
  assert.deepEqual(
    labels.map((label) => label.textContent),
    [
      '在至多一个目标具践踏或敏捷异能的生物上放置三个+1/+1指示物。',
      '牺牲一个生物。当你如此作时，明斯克与布布对任意一个目标造成X点伤害，X为该生物的力量。如果所牺牲的生物是仓鼠，则抓X张牌。',
      unknown,
    ],
  );
  assert.deepEqual([...menu.querySelectorAll('kbd')].map((node) => node.textContent), ['1', '2', '3']);

  localizer.setTranslateText(false);
  assert.deepEqual(
    labels.map((label) => label.textContent),
    [first, second, unknown],
  );
  localizer.setTranslateText(true);
  assert.equal(labels[0].textContent, '在至多一个目标具践踏或敏捷异能的生物上放置三个+1/+1指示物。');
  assert.equal(labels[1].textContent, '牺牲一个生物。当你如此作时，明斯克与布布对任意一个目标造成X点伤害，X为该生物的力量。如果所牺牲的生物是仓鼠，则抓X张牌。');
  assert.equal(catalog.calls.length, 1);
  localizer.stop();
});

test('ability menu hover details translate the full loyalty lines with their costs', async () => {
  const plusOne = '+1: Put three +1/+1 counters on up to one target creature with trample or haste.';
  const minusTwo = "−2: Sacrifice a creature. When you do, Minsc & Boo deals X damage to any target, where X is that creature's power. If the sacrificed creature was a Hamster, draw X cards.";
  const plusOneZh = '+1：在至多一个目标具践踏或敏捷异能的生物上放置三个+1/+1指示物。';
  const minusTwoZh = "-2：牺牲一个生物。当你如此作时，明斯克与布布对任意一个目标造成X点伤害，X为该生物的力量。如果所牺牲的生物是仓鼠，则抓X张牌。";
  const { document, localizer } = boot({
    body: `
      <div role="menu" aria-label="Abilities for Minsc & Boo, Timeless Heroes">
        <div class="at-card-row"><button class="pk-row-hit" role="menuitem"><span class="at-card-clamp">Put three +1/+1 counters on up to one target creature with trample or haste.</span></button></div>
        <div class="at-card-row"><button class="pk-row-hit" role="menuitem"><span class="at-card-clamp">Sacrifice a creature. When you do, Minsc & Boo deals X damage to any target, where X is that creature's power. If the sacrificed creature was a Hamster, draw X cards.</span></button></div>
      </div>
      <div id="plus-one-tip" role="tooltip"><span class="block font-serif">${plusOne}</span><svg aria-hidden="true"><path></path></svg></div>
      <div id="minus-two-tip" role="tooltip"><span class="block font-serif">${minusTwo}</span><svg aria-hidden="true"><path></path></svg></div>
    `,
    values: { [minscAndBoo.name.toLowerCase()]: okValue(minscAndBoo) },
  });
  await settle();
  localizer.flush();
  await settle();
  localizer.flush();

  const plusTip = document.querySelector('#plus-one-tip');
  const minusTip = document.querySelector('#minus-two-tip');
  assert.equal(plusTip.textContent, plusOneZh);
  assert.equal(plusTip.querySelector('svg').textContent, '');
  assert.equal(minusTip.textContent, minusTwoZh);

  localizer.setTranslateText(false);
  assert.equal(plusTip.textContent, plusOne);
  assert.equal(minusTip.textContent, minusTwo);
  localizer.setTranslateText(true);
  await settle();
  localizer.flush();
  assert.equal(plusTip.textContent, plusOneZh);
  assert.equal(minusTip.textContent, minusTwoZh);
  localizer.stop();
});

test('disabling stack text and name translation restores originals and re-enabling reuses the cached lookup', async () => {
  const { document, catalog, localizer } = boot({
    body: `
      <div data-stack-item-kind="ability">
        <div><span>Llanowar Elves</span></div>
        <div data-testid="ability-body">Llanowar Elves - Add <img alt="{G}">.</div>
      </div>
    `,
    values: { 'llanowar elves': okValue(llanowarElves) },
  });
  await settle();
  localizer.flush();
  const name = document.querySelector('span');
  const body = document.querySelector('[data-testid="ability-body"]');
  assert.equal(name.textContent, '罗堰妖精');
  assert.equal(symbolAwareText(body), '罗堰妖精 - 加{G}。');

  localizer.setTranslateText(false);
  localizer.setTranslateNames(false);
  assert.equal(name.textContent, 'Llanowar Elves');
  assert.equal(symbolAwareText(body), 'Llanowar Elves - Add {G}.');
  localizer.setTranslateText(true);
  localizer.setTranslateNames(true);
  assert.equal(name.textContent, '罗堰妖精');
  assert.equal(symbolAwareText(body), '罗堰妖精 - 加{G}。');
  assert.equal(catalog.calls.length, 1);
  localizer.stop();
});

test('a body rewrite by React is translated again', async () => {
  const { document, localizer } = boot({
    body: `
      <div data-stack-item-kind="ability">
        <div><span>Lightning Bolt</span></div>
        <div data-testid="ability-body">Lightning Bolt - Lightning Bolt deals 3 damage to any target.</div>
      </div>
    `,
    values: {
      'lightning bolt': okValue(lightningBolt),
    },
  });
  await settle();
  localizer.flush();
  const body = document.querySelector('[data-testid="ability-body"]');
  assert.equal(body.textContent, '闪电击 - 闪电击对任意一个目标造成3点伤害。');
  body.firstChild.nodeValue = 'Lightning Bolt - Lightning Bolt deals 3 damage to any target.';
  localizer.scan(document.body);
  localizer.flush();
  assert.equal(body.textContent, '闪电击 - 闪电击对任意一个目标造成3点伤害。');
  localizer.stop();
});

test('modal spell stack descriptions with multiple substituted targets translate completely', async () => {
  const ability = "Archdruid's Charm - Put a +1/+1 counter on Lotus Cobra. It deals damage equal to its power to Grizzly Bears.";
  const description = `${ability}   guest_abc shuffles their library.`;
  const chinese = '高位德鲁伊护符 - 在目标由你操控的生物上放置一个+1/+1指示物。它对目标不由你操控的生物造成伤害，其数量等同于前者的力量。';
  const { document, localizer } = boot({
    body: `
      <div class="wr-game-root">
        <div data-stack-item-kind="spell" data-stack-item-id="33">
          <img data-testid="card-img" alt="Archdruid's Charm">
          <div data-testid="spell-description" title="${description}">${description}</div>
          <span title="Lotus Cobra">Lotus Cobra</span>
          <span title="Grizzly Bears">Grizzly Bears</span>
        </div>
      </div>
    `,
    values: { [archdruidsCharm.name.toLowerCase()]: okValue(archdruidsCharm) },
  });
  await settle();
  localizer.flush();
  const descriptionElement = document.querySelector('[data-testid="spell-description"]');
  assert.equal(descriptionElement.textContent, chinese);
  assert.equal(descriptionElement.getAttribute('title'), chinese);
  assert.deepEqual(
    [...document.querySelectorAll('[data-stack-item-id] span[title]')].map((node) => node.textContent),
    ['Lotus Cobra', 'Grizzly Bears'],
  );
  localizer.stop();
});

test('spell descriptions on stack cards are translated, including their title tooltip', async () => {
  const english = 'Lightning Bolt - Lightning Bolt deals 3 damage to Grizzly Bears.';
  const chinese = '闪电击 - 闪电击对任意一个目标造成3点伤害。';
  const { document, localizer } = boot({
    body: `
      <div class="wr-game-root">
        <div data-stack-item-kind="spell" data-stack-item-id="21">
          <img data-testid="card-img" alt="Lightning Bolt">
          <div data-testid="spell-description" title="${english}">${english}</div>
          <span title="Grizzly Bears">Grizzly Bears</span>
        </div>
      </div>
    `,
    values: { 'lightning bolt': okValue(lightningBolt) },
  });
  await settle();
  localizer.flush();
  const description = document.querySelector('[data-testid="spell-description"]');
  assert.equal(description.textContent, chinese);
  assert.equal(description.getAttribute('title'), chinese);

  localizer.setTranslateText(false);
  assert.equal(description.textContent, english);
  assert.equal(description.getAttribute('title'), english);
  localizer.stop();
});

test('card-anchored rules questions translate the card name and the Forge prompt', async () => {
  const prompt = 'Slimefoot and Squee: If a commander is in a graveyard or in exile and that card was put into that zone since the last time state-based actions were checked, its owner may put it into the command zone.';
  const chinese = '黏足与斯奎：如果指挥官在坟墓场或放逐区中，且该牌自上次检查状态动作以来被置入该区域，其拥有者可以将其置入统帅区。';
  const { document, catalog, localizer } = boot({
    body: `
      <div data-testid="at-card-live-panel" data-mode="question" class="at-card-panel pk-panel">
        <div class="at-card-head">
          <div class="at-card-head-line">
            <h2 class="at-card-title pk-title">Slimefoot and Squee</h2>
          </div>
          <p class="at-card-question pk-question">${prompt}</p>
        </div>
        <div class="at-card-rows"><button>Yes</button><button>No</button></div>
      </div>
    `,
    values: { 'slimefoot and squee': okValue(slimefootAndSquee) },
  });
  await settle();
  localizer.flush();

  const title = document.querySelector('.at-card-title');
  const question = document.querySelector('.at-card-question');
  assert.equal(title.textContent, '黏足与斯奎');
  assert.equal(question.textContent, chinese);
  assert.deepEqual(
    [...document.querySelectorAll('.at-card-rows button')].map((button) => button.textContent),
    ['Yes', 'No'],
  );

  localizer.setTranslateNames(false);
  assert.equal(title.textContent, 'Slimefoot and Squee');
  assert.equal(question.textContent, chinese);
  localizer.setTranslateText(false);
  assert.equal(question.textContent, prompt);
  localizer.setTranslateNames(true);
  localizer.setTranslateText(true);
  assert.equal(title.textContent, '黏足与斯奎');
  assert.equal(question.textContent, chinese);
  assert.equal(catalog.calls.length, 1);
  localizer.stop();
});

test('decision-surface prompts translate linked card names without flattening their buttons', async () => {
  const prompt = 'Slimefoot and Squee: If a commander is in a graveyard or in exile and that card was put into that zone since the last time state-based actions were checked, its owner may put it into the command zone.';
  const chinese = '黏足与斯奎：如果指挥官在坟墓场或放逐区中，且该牌自上次检查状态动作以来被置入该区域，其拥有者可以将其置入统帅区。';
  const { document, catalog, localizer } = boot({
    body: `
      <div data-zone="decision-surface" data-state="question" class="pk-frame">
        <div class="pk-title"><button type="button" aria-label="Preview Slimefoot and Squee">Slimefoot and Squee</button></div>
        <p class="pk-question pk-body"><span></span><button type="button" class="wr-surface-card-name" aria-label="Preview Slimefoot and Squee">Slimefoot and Squee</button><span>: If a commander is in a graveyard or in exile and that card was put into that zone since the last time state-based actions were checked, its owner may put it into the command zone.</span></p>
        <div class="pk-frame-foot"><button>Yes</button><button>No</button></div>
      </div>
    `,
    values: { 'slimefoot and squee': okValue(slimefootAndSquee) },
  });
  await settle();
  localizer.flush();

  const title = document.querySelector('.pk-title > button');
  const question = document.querySelector('.pk-question');
  const link = question.querySelector('.wr-surface-card-name');
  assert.equal(title.textContent, '黏足与斯奎');
  assert.equal(link.textContent, '黏足与斯奎');
  assert.equal(question.querySelectorAll('.wr-surface-card-name').length, 1);
  assert.equal(question.textContent, chinese);
  assert.deepEqual(
    [...document.querySelectorAll('.pk-frame-foot button')].map((button) => button.textContent),
    ['Yes', 'No'],
  );

  localizer.setTranslateNames(false);
  assert.equal(title.textContent, 'Slimefoot and Squee');
  assert.equal(link.textContent, 'Slimefoot and Squee');
  assert.equal(
    question.textContent,
    'Slimefoot and Squee：如果指挥官在坟墓场或放逐区中，且该牌自上次检查状态动作以来被置入该区域，其拥有者可以将其置入统帅区。',
  );
  localizer.setTranslateText(false);
  assert.equal(
    question.textContent,
    'Slimefoot and Squee: If a commander is in a graveyard or in exile and that card was put into that zone since the last time state-based actions were checked, its owner may put it into the command zone.',
  );
  localizer.setTranslateNames(true);
  localizer.setTranslateText(true);
  assert.equal(link.textContent, '黏足与斯奎');
  assert.equal(question.textContent, chinese);
  assert.equal(catalog.calls.length, 1);
  localizer.stop();
});

test('decision-surface Oracle rules keep an inline card name translated for self-reference wording', async () => {
  const { document, catalog, localizer } = boot({
    body: `
      <div data-zone="decision-surface" data-state="question" class="pk-frame">
        <div class="pk-title"><button type="button">Barrowgoyf</button></div>
        <p class="pk-question"><span>Whenever </span><button type="button" class="wr-surface-card-name">Barrowgoyf</button><span> deals combat damage to a player, you may mill that many cards. If you do, you may put a creature card from among them into your hand.</span></p>
        <div class="pk-frame-foot"><button>Yes</button><button>No</button></div>
      </div>
    `,
    values: { [barrowgoyf.name.toLowerCase()]: okValue(barrowgoyf) },
  });
  await settle();
  localizer.flush();

  const title = document.querySelector('.pk-title > button');
  const question = document.querySelector('.pk-question');
  const link = question.querySelector('.wr-surface-card-name');
  assert.equal(title.textContent, '墓冢耶夫');
  assert.equal(link.textContent, '墓冢耶夫');
  assert.equal(question.querySelectorAll('button').length, 1);
  assert.equal(question.textContent, '每当墓冢耶夫对任一牌手造成战斗伤害时，你可以磨等量的牌。若你如此作，则你可以将其中一张生物牌置于你手上。');

  localizer.setTranslateNames(false);
  assert.equal(link.textContent, 'Barrowgoyf');
  assert.equal(
    question.textContent,
    '每当Barrowgoyf对任一牌手造成战斗伤害时，你可以磨等量的牌。若你如此作，则你可以将其中一张生物牌置于你手上。',
  );
  localizer.setTranslateText(false);
  assert.equal(
    question.textContent,
    'Whenever Barrowgoyf deals combat damage to a player, you may mill that many cards. If you do, you may put a creature card from among them into your hand.',
  );
  localizer.setTranslateNames(true);
  localizer.setTranslateText(true);
  assert.equal(link.textContent, '墓冢耶夫');
  assert.equal(question.querySelectorAll('button').length, 1);
  assert.equal(question.textContent, '每当墓冢耶夫对任一牌手造成战斗伤害时，你可以磨等量的牌。若你如此作，则你可以将其中一张生物牌置于你手上。');
  assert.equal(catalog.calls.length, 1);
  localizer.stop();
});

test('an in-body pronoun self-reference is translated without turning the pronoun into a new link', async () => {
  const { document, localizer } = boot({
    body: `
      <div data-zone="decision-surface" data-state="question">
        <div class="pk-title"><button type="button">Academy Rector</button></div>
        <p class="pk-question"><span>When </span><button type="button" class="wr-surface-card-name">Academy Rector</button><span> dies, you may exile it. If you do, search your library for an enchantment card, put that card onto the battlefield, then shuffle.</span></p>
      </div>
    `,
    values: { [academyRector.name.toLowerCase()]: okValue(academyRector) },
  });
  await settle();
  localizer.flush();
  const question = document.querySelector('.pk-question');
  assert.equal(question.querySelectorAll('.wr-surface-card-name').length, 1);
  assert.equal(question.querySelector('.wr-surface-card-name').textContent, '学院教务长');
  assert.equal(
    question.textContent,
    '当学院教务长死去时，你可以将它放逐。若你如此作，则从你的牌库中搜寻一张结界牌，将该牌放进战场，然后洗牌。',
  );
  localizer.stop();
});

test('an unalignable short Chinese name still shows the full official rule with a card-name label', async () => {
  const { document, localizer } = boot({
    body: `
      <div data-zone="decision-surface" data-state="question">
        <div class="pk-title"><button type="button">Kaalia of the Vast</button></div>
        <p class="pk-question"><span>Whenever </span><button type="button" class="wr-surface-card-name">Kaalia</button><span> attacks an opponent, you may put an Angel, Demon, or Dragon creature card from your hand onto the battlefield tapped and attacking that opponent.</span></p>
      </div>
    `,
    values: { [kaaliaOfTheVast.name.toLowerCase()]: okValue(kaaliaOfTheVast) },
  });
  await settle();
  localizer.flush();
  const question = document.querySelector('.pk-question');
  assert.equal(question.querySelectorAll('button').length, 1);
  assert.equal(question.querySelector('button').textContent, '穹境的卡莉雅');
  assert.equal(
    question.textContent,
    '穹境的卡莉雅：每当卡莉雅攻击任一对手时，你可以将一张天使，恶魔或龙生物牌从你手上横置放进战场，且正向该对手进行攻击。',
  );
  localizer.stop();
});

test('the prompt-shell modal translates both its title and Oracle body', async () => {
  const { document, catalog, localizer } = boot({
    body: `
      <div data-prompt-shell>
        <h2 class="pk-title">Barrowgoyf</h2>
        <p class="pk-question">Whenever Barrowgoyf deals combat damage to a player, you may mill that many cards. If you do, you may put a creature card from among them into your hand.</p>
      </div>
    `,
    values: { [barrowgoyf.name.toLowerCase()]: okValue(barrowgoyf) },
  });
  await settle();
  localizer.flush();
  assert.equal(document.querySelector('.pk-title').textContent, '墓冢耶夫');
  assert.equal(
    document.querySelector('.pk-question').textContent,
    '每当此生物对任一牌手造成战斗伤害时，你可以磨等量的牌。若你如此作，则你可以将其中一张生物牌置于你手上。',
  );
  localizer.setTranslateText(false);
  assert.equal(
    document.querySelector('.pk-question').textContent,
    'Whenever Barrowgoyf deals combat damage to a player, you may mill that many cards. If you do, you may put a creature card from among them into your hand.',
  );
  localizer.setTranslateText(true);
  assert.equal(catalog.calls.length, 1);
  localizer.stop();
});

test('decision-surface Oracle rules without a card-name link still translate completely', async () => {
  const { document, localizer } = boot({
    body: `
      <div data-zone="decision-surface" data-state="question">
        <div class="pk-title"><button type="button">Coastal Piracy</button></div>
        <p class="pk-question">Whenever a creature you control deals combat damage to an opponent, you may draw a card.</p>
      </div>
    `,
    values: { [coastalPiracy.name.toLowerCase()]: okValue(coastalPiracy) },
  });
  await settle();
  localizer.flush();
  assert.equal(
    document.querySelector('.pk-question').textContent,
    '每当一个由你操控的生物向任一对手造成战斗伤害时，你可以抓一张牌。',
  );
  localizer.stop();
});

test('runtime Forge questions such as drawing cards keep their source name link', async () => {
  const { document, localizer } = boot({
    body: `
      <div data-zone="decision-surface" data-state="question">
        <div class="pk-title"><button type="button">Sylvan Library</button></div>
        <p class="pk-question"><span>Draw 2 card(s) for </span><button type="button" class="wr-surface-card-name">Sylvan Library</button><span>?</span></p>
      </div>
    `,
    values: { [sylvanLibrary.name.toLowerCase()]: okValue(sylvanLibrary) },
  });
  await settle();
  localizer.flush();
  const question = document.querySelector('.pk-question');
  assert.equal(question.querySelectorAll('.wr-surface-card-name').length, 1);
  assert.equal(question.querySelector('.wr-surface-card-name').textContent, '森林图书馆');
  assert.equal(question.textContent, '森林图书馆：抓 2 张牌？');
  localizer.setTranslateNames(false);
  assert.equal(question.textContent, 'Sylvan Library：抓 2 张牌？');
  localizer.stop();
});

test('a generated yes/no question and its italic Oracle source line are both translated', async () => {
  const { document, localizer } = boot({
    body: `
      <div data-zone="decision-surface" data-state="question">
        <div class="pk-title"><button type="button">Selvala, Heart of the Wilds</button></div>
        <p class="pk-question">Do you want to draw a card?</p>
        <p class="pk-source">Whenever another creature enters, its controller may draw a card if its power is greater than each other creature's power.</p>
      </div>
    `,
    values: { [selvalaHeartOfTheWilds.name.toLowerCase()]: okValue(selvalaHeartOfTheWilds) },
  });
  await settle();
  localizer.flush();
  const question = document.querySelector('.pk-question');
  const source = document.querySelector('.pk-source');
  assert.equal(question.textContent, '你想抓一张牌吗？');
  assert.equal(
    source.textContent,
    '每当另一个生物进场时，如果其力量比每个其他生物都大，则其操控者可以抓一张牌。',
  );
  localizer.setTranslateText(false);
  assert.equal(question.textContent, 'Do you want to draw a card?');
  assert.equal(
    source.textContent,
    "Whenever another creature enters, its controller may draw a card if its power is greater than each other creature's power.",
  );
  localizer.stop();
});

test('runtime pay-life questions are localized with their actual amount', async () => {
  const { document, localizer } = boot({
    body: `
      <div data-zone="decision-surface" data-state="question">
        <div class="pk-title"><button type="button">Tymna the Weaver</button></div>
        <p class="pk-question">Pay 0 life?</p>
        <div class="pk-frame-foot"><button>Yes</button><button>No</button></div>
      </div>
    `,
    values: { [tymnaTheWeaver.name.toLowerCase()]: okValue(tymnaTheWeaver) },
  });
  await settle();
  localizer.flush();
  assert.equal(document.querySelector('.pk-title').textContent, '织命使堤谟娜');
  assert.equal(document.querySelector('.pk-question').textContent, '支付 0 点生命？');
  localizer.stop();
});

test('a sacrifice question and its wording-variant Oracle source both translate', async () => {
  const { document, localizer } = boot({
    body: `
      <div data-zone="decision-surface" data-state="question">
        <div class="pk-title"><button type="button">Braids, Arisen Nightmare</button></div>
        <p class="pk-question">Do you want to sacrifice?</p>
        <p class="pk-source">At the beginning of your end step, you may sacrifice an artifact, creature, enchantment, land, or planeswalker. If you do, each opponent may sacrifice a permanent that shares a card type with it. For each opponent who doesn't, that player loses 2 life and you draw a card.</p>
      </div>
    `,
    values: { [braidsArisenNightmare.name.toLowerCase()]: okValue(braidsArisenNightmare) },
  });
  await settle();
  localizer.flush();
  assert.equal(document.querySelector('.pk-question').textContent, '要牺牲吗？');
  assert.equal(
    document.querySelector('.pk-source').textContent,
    '在你的结束步骤开始时，你可以牺牲一个神器，生物，结界，地或鹏洛客。若你如此作，则每位对手各可以牺牲一个依其选择之与它具共通牌张类别的永久物。对每位未如此作的对手而言，该牌手失去2点生命且你抓一张牌。',
  );
  localizer.stop();
});

test('the prompt shell can flatten a runtime Forge question without a card link', async () => {
  const { document, localizer } = boot({
    body: `
      <div data-prompt-shell>
        <h2 class="pk-title">Sylvan Library</h2>
        <p class="pk-question">Draw 2 card(s) for Sylvan Library?</p>
      </div>
    `,
    values: { [sylvanLibrary.name.toLowerCase()]: okValue(sylvanLibrary) },
  });
  await settle();
  localizer.flush();
  assert.equal(document.querySelector('.pk-question').textContent, '森林图书馆：抓 2 张牌？');
  localizer.stop();
});

test('an unknown Forge question stays in English while its card title still translates', async () => {
  const prompt = 'Slimefoot and Squee: If a permanent leaves the battlefield, its owner may do the thing.';
  const { document, localizer } = boot({
    body: `
      <div data-testid="at-card-live-panel" data-mode="question">
        <h2 class="at-card-title">Slimefoot and Squee</h2>
        <p class="at-card-question">${prompt}</p>
        <div class="at-card-rows"><button>Yes</button><button>No</button></div>
      </div>
    `,
    values: { 'slimefoot and squee': okValue(slimefootAndSquee) },
  });
  await settle();
  localizer.flush();
  assert.equal(document.querySelector('.at-card-title').textContent, '黏足与斯奎');
  assert.equal(document.querySelector('.at-card-question').textContent, prompt);
  localizer.stop();
});

test('damage assignment translates its source, blockers, and live explanation', async () => {
  const message = 'Primeval Titan deals 33 damage — divide it among the blockers; assign lethal to each before it tramples over.';
  const { document, localizer } = boot({
    body: `
      <div data-testid="damage-panel" class="bp-dmg-panel pk-panel" role="group" aria-labelledby="dmg-title">
        <div class="bp-dmg-head flex">
          <span class="flex min-w-0 flex-1 flex-col">
            <span id="dmg-title" class="break-words font-display text-match-lg italic">Primeval Titan</span>
            <p class="m-0 break-words font-serif text-match-md">${message}</p>
          </span>
          <span class="flex shrink-0 items-baseline gap-1"><span>33</span><span>left of 33</span></span>
        </div>
        <ul class="m-0 flex list-none flex-col">
          <li>
            <div class="bp-dmg-row" role="group" aria-label="Sowing Mycospawn: 0 of 6 lethal">
              <span class="bp-dmg-thumb" aria-hidden="true"></span>
              <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                <span class="break-words font-serif text-match-lg">Sowing Mycospawn</span>
                <span class="bp-dmg-seg" aria-hidden="true">6</span>
              </span>
              <span class="bp-dmg-row-keys">
                <button aria-label="Remove 1 damage from Sowing Mycospawn">−</button>
                <input aria-label="Damage to Sowing Mycospawn" value="6">
                <button aria-label="Assign 1 damage to Sowing Mycospawn">+</button>
                <button aria-label="Assign lethal to Sowing Mycospawn">→</button>
              </span>
            </div>
          </li>
          <li>
            <div class="bp-dmg-row" role="group" aria-label="Nissa, Resurgent Animist: 0 of 3 lethal">
              <span class="bp-dmg-thumb" aria-hidden="true"></span>
              <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                <span class="break-words font-serif text-match-lg">Nissa, Resurgent Animist</span>
                <span class="bp-dmg-seg" aria-hidden="true">2</span>
              </span>
              <span class="bp-dmg-row-keys">
                <button aria-label="Remove 1 damage from Nissa, Resurgent Animist">−</button>
                <input aria-label="Damage to Nissa, Resurgent Animist" value="2">
                <button aria-label="Assign 1 damage to Nissa, Resurgent Animist">+</button>
                <button aria-label="Assign lethal to Nissa, Resurgent Animist">→</button>
              </span>
            </div>
          </li>
          <li>
            <div class="bp-dmg-row" role="group" aria-label="Forge AI: locked until every blocker has lethal damage">
              <span class="bp-dmg-thumb" aria-hidden="true"></span>
              <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                <span class="break-words font-serif text-match-lg">Forge AI</span>
                <span class="bp-dmg-seg" aria-hidden="true">0</span>
              </span>
              <span class="bp-dmg-row-keys">
                <button aria-label="Remove 1 damage from Forge AI">−</button>
                <input aria-label="Damage to Forge AI" value="0">
                <button aria-label="Assign 1 damage to Forge AI">+</button>
                <button aria-label="Assign all to Forge AI">→</button>
              </span>
            </div>
          </li>
        </ul>
      </div>
    `,
    values: {
      [primevalTitan.name.toLowerCase()]: okValue(primevalTitan),
      [sowingMycospawn.name.toLowerCase()]: okValue(sowingMycospawn),
      [nissaResurgentAnimist.name.toLowerCase()]: okValue(nissaResurgentAnimist),
    },
  });
  await settle();
  localizer.flush();

  const panel = document.querySelector('[data-testid="damage-panel"]');
  const title = panel.querySelector('#dmg-title');
  const explanation = panel.querySelector('.bp-dmg-head p');
  const rows = [...panel.querySelectorAll('.bp-dmg-row')];
  const rowName = (row) => row.querySelector('.bp-dmg-row-keys').previousElementSibling.firstElementChild;
  const chinese = '太古泰坦造成33点伤害——在阻挡者之间分配伤害；必须先为每个阻挡者分配致命伤害，才能将溢出伤害分配给防御牌手。';

  assert.equal(title.textContent, '太古泰坦');
  assert.equal(explanation.textContent, chinese);
  assert.deepEqual(
    rows.map((row) => rowName(row).textContent),
    ['茂生孽菌体', '复生物灵师妮莎', 'Forge AI'],
  );
  assert.equal(rows[0].getAttribute('aria-label'), '茂生孽菌体：已分配 0 点，致命伤害需 6 点');
  assert.equal(rows[0].querySelector('button').getAttribute('aria-label'), '从茂生孽菌体移除 1 点伤害');
  assert.equal(rows[0].querySelector('input').getAttribute('aria-label'), '分配给茂生孽菌体的伤害');
  assert.equal(rows[0].querySelectorAll('button')[1].getAttribute('aria-label'), '向茂生孽菌体分配 1 点伤害');
  assert.equal(rows[0].querySelectorAll('button')[2].getAttribute('aria-label'), '向茂生孽菌体分配致命伤害');
  assert.equal(rows[2].getAttribute('aria-label'), 'Forge AI：须先为所有阻挡者分配致命伤害');
  assert.equal(rows[2].querySelector('button').getAttribute('aria-label'), '从Forge AI移除 1 点伤害');
  assert.equal(rows[2].querySelectorAll('button')[2].getAttribute('aria-label'), '将剩余伤害全部分配给Forge AI');

  localizer.setTranslateNames(false);
  assert.equal(title.textContent, 'Primeval Titan');
  assert.deepEqual(
    rows.map((row) => rowName(row).textContent),
    ['Sowing Mycospawn', 'Nissa, Resurgent Animist', 'Forge AI'],
  );
  assert.equal(explanation.textContent, chinese);
  assert.equal(rows[0].getAttribute('aria-label'), 'Sowing Mycospawn: 0 of 6 lethal');
  assert.equal(rows[0].querySelector('button').getAttribute('aria-label'), 'Remove 1 damage from Sowing Mycospawn');

  localizer.setTranslateNames(true);
  assert.equal(title.textContent, '太古泰坦');
  assert.deepEqual(
    rows.map((row) => rowName(row).textContent),
    ['茂生孽菌体', '复生物灵师妮莎', 'Forge AI'],
  );

  localizer.setTranslateText(false);
  assert.equal(explanation.textContent, message);
  assert.equal(title.textContent, '太古泰坦');
  assert.equal(rowName(rows[0]).textContent, '茂生孽菌体');
  assert.equal(rows[0].getAttribute('aria-label'), 'Sowing Mycospawn: 0 of 6 lethal');

  localizer.setTranslateText(true);
  assert.equal(explanation.textContent, chinese);
  assert.equal(rows[0].getAttribute('aria-label'), '茂生孽菌体：已分配 0 点，致命伤害需 6 点');

  rowName(rows[0]).firstChild.nodeValue = 'Sowing Mycospawn';
  rows[0].setAttribute('aria-label', 'Sowing Mycospawn: 5 of 6 lethal');
  localizer.scan(rowName(rows[0]));
  localizer.scan(rows[0]);
  localizer.flush();
  assert.equal(rowName(rows[0]).textContent, '茂生孽菌体');
  assert.equal(rows[0].getAttribute('aria-label'), '茂生孽菌体：已分配 5 点，致命伤害需 6 点');
  localizer.stop();
});

test('the phone prompt dock repeats a translated damage caption without touching the player', async () => {
  const message = 'Primeval Titan deals 6 damage — divide it among the blockers; assign lethal to each before it tramples over.';
  const chinese = '太古泰坦造成6点伤害——在阻挡者之间分配伤害；必须先为每个阻挡者分配致命伤害，才能将溢出伤害分配给防御牌手。';
  const { document, localizer } = boot({
    body: `
      <p data-testid="dock-caption" data-dock-clamp>
        <span class="sr-only">${message}</span>
        <strong aria-hidden="true" data-testid="dock-caption-source">Primeval Titan<!-- --> · </strong>
        <span data-testid="dock-caption-text" aria-hidden="true">${message}</span>
      </p>
    `,
    values: { [primevalTitan.name.toLowerCase()]: okValue(primevalTitan) },
  });
  await settle();
  localizer.flush();
  const caption = document.querySelector('[data-testid="dock-caption"]');
  const srOnly = caption.querySelector('.sr-only');
  const source = caption.querySelector('[data-testid="dock-caption-source"]');
  const visible = caption.querySelector('[data-testid="dock-caption-text"]');
  assert.equal(srOnly.textContent, chinese);
  assert.equal(source.textContent, '太古泰坦 · ');
  assert.equal(visible.textContent, chinese);

  localizer.setTranslateNames(false);
  assert.equal(source.textContent, 'Primeval Titan · ');
  assert.equal(visible.textContent, chinese);
  localizer.setTranslateNames(true);
  localizer.setTranslateText(false);
  assert.equal(source.textContent, '太古泰坦 · ');
  assert.equal(srOnly.textContent, message);
  assert.equal(visible.textContent, message);
  localizer.setTranslateText(true);
  assert.equal(visible.textContent, chinese);
  localizer.stop();
  assert.equal(source.textContent, 'Primeval Titan · ');
  assert.equal(visible.textContent, message);
});
