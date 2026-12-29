import test from 'node:test';
import assert from 'node:assert/strict';
import { StackLocalizer } from '../src/cards/stack-localizer.js';
import {
  buildRecord,
  resolutionToValue,
  resolveName,
} from '../src/cards/records.js';
import {
  lightningBolt,
  llanowarElves,
  minscAndBoo,
  momirAvatar,
  sealOfFire,
  slimefootAndSquee,
  solemnSimulacrum,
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
