import test from 'node:test';
import assert from 'node:assert/strict';
import { UiLocalizer } from '../src/ui/engine.js';
import { UI_RULES } from '../src/ui/dictionary.js';
import { makeDom } from './helpers.js';

function boot(body) {
  const dom = makeDom(body);
  const engine = new UiLocalizer({
    document: dom.window.document,
    window: dom.window,
    rules: UI_RULES,
    enabled: true,
  });
  engine.flush();
  return { dom, engine };
}

test('leaderboard seasons, ranks, records and ladders are localized', () => {
  const { dom } = boot(`
    <div class="es-lb">
      <h1 class="es-lb-title">Modern ladder</h1>
      <p id="season">Season 2 · 11月5日 to 1月5日 · ends in 8 days · 2,644 ranked</p>
      <p id="menu-season">Season 2</p>
      <p id="ends-in">· ends in 8 days</p>
      <p id="season-note">Season 2 · placed players by rank, then provisional players by ranked score</p>
      <p id="rank">Rank 3:</p>
      <p id="record">216 wins, 59 losses, 0 draws</p>
      <p id="form">Last 8, oldest first: win, loss, draw</p>
      <p id="pages">1–50 of 5,177 · 50 a page</p>
      <span id="w">W</span>
      <p>There is no ranked ladder for 指挥官.</p>
      <p id="ladders">See the ladders</p>
      <section class="es-lb-you"><p class="es-lb-none" id="unrated"><span>You have no rating on this ladder </span><span>yet</span><span>.</span> <a>Play ranked</a></p></section>
    </div>
  `);
  const doc = dom.window.document;
  assert.equal(doc.querySelector('.es-lb-title').textContent, '摩登天梯');
  assert.equal(doc.querySelector('#season').textContent, '第 2 赛季 · 11月5日 至 1月5日 · 还剩 8 天 · 2,644 人排位');
  assert.equal(doc.querySelector('#menu-season').textContent, '第 2 赛季');
  assert.equal(doc.querySelector('#ends-in').textContent, '还剩 8 天');
  assert.equal(doc.querySelector('#season-note').textContent, '第 2 赛季 · 已上榜玩家按名次排列，暂定玩家按排位分排列');
  assert.equal(doc.querySelector('#rank').textContent, '第 3 名：');
  assert.equal(doc.querySelector('#record').textContent, '216 胜，59 负，0 平');
  assert.equal(doc.querySelector('#form').textContent, '最近 8 场（由远到近）：胜、负、平');
  assert.equal(doc.querySelector('#pages').textContent, '第 1–50 名，共 5,177 名 · 每页 50 名');
  assert.equal(doc.querySelector('#w').textContent, '胜');
  assert.equal(doc.body.textContent.includes('没有排位天梯：指挥官。'), true);
  assert.equal(doc.querySelector('#ladders').textContent, '查看天梯');
  assert.equal(doc.querySelector('#unrated').textContent, '你在本天梯还没有评分（尚未参与）。 参与排位对局');
});

test('tournament cards, filters and the event form are localized', () => {
  const { dom } = boot(`
    <div class="tn-cards">
      <p id="cap">No cap</p>
      <p id="left">109 left</p>
      <p id="friends">Not on verdugo's friends list</p>
      <p id="gate">0 rated Modern matches of 5</p>
      <p id="round">Round 4 of 4</p>
      <p id="swiss">6 Swiss rounds</p>
      <p id="bo">Bo3 · 4 Swiss rounds, top 4</p>
      <p id="elim">Single elimination</p>
    </div>
    <div class="tn-list">
      <span>Player</span><span id="winner">Winner</span><span>Your result</span>
    </div>
    <form class="tn-fm">
      <h2>Visibility</h2>
      <button>Public</button>
      <p>Clock, each player</p>
      <p id="clock-hint">5 to 1440 min, or empty for off</p>
      <p id="timezone">Times are in your time zone (Asia/Shanghai). Players see them in theirs.</p>
      <p>Best of three, sideboarding between games</p>
      <p>Minimum rated matches</p>
      <p id="best">Best of 5</p>
    </form>
  `);
  const doc = dom.window.document;
  assert.equal(doc.querySelector('#cap').textContent, '不限人数');
  assert.equal(doc.querySelector('#left').textContent, '剩余 109 个名额');
  assert.equal(doc.querySelector('#friends').textContent, '不在 verdugo 的好友列表中');
  assert.equal(doc.querySelector('#gate').textContent, '已完成 0/5 场摩登计分对局');
  assert.equal(doc.querySelector('#round').textContent, '第 4 轮，共 4 轮');
  assert.equal(doc.querySelector('#swiss').textContent, '6 轮瑞士轮');
  assert.equal(doc.querySelector('#bo').textContent, 'BO3 · 4 轮瑞士轮，取前 4 名');
  assert.equal(doc.querySelector('#elim').textContent, '单败淘汰');
  assert.equal(doc.querySelector('#winner').textContent, '冠军');
  assert.equal(doc.querySelector('.tn-list').textContent.includes('你的成绩'), true);
  assert.equal(doc.querySelector('.tn-fm').textContent.includes('可见性'), true);
  assert.equal(doc.querySelector('.tn-fm').textContent.includes('公开'), true);
  assert.equal(doc.querySelector('.tn-fm').textContent.includes('每位牌手的计时'), true);
  assert.equal(doc.querySelector('#clock-hint').textContent, '5 至 1440 分钟，留空则关闭');
  assert.equal(doc.querySelector('#timezone').textContent, '时间以你的时区（Asia/Shanghai）为准，其他玩家会看到自己时区的当地时间。');
  assert.equal(doc.querySelector('.tn-fm').textContent.includes('BO3，两局之间可替换备牌'), true);
  assert.equal(doc.querySelector('.tn-fm').textContent.includes('最少计分对局数'), true);
  assert.equal(doc.querySelector('#best').textContent, 'BO5');
});

test('format descriptions and match-length labels are localized', () => {
  const { dom } = boot(`
    <div id="formats">
      <p>Bring a deck. Banlist applies.</p>
      <p>100-card singleton, 40 life.</p>
      <p>Open packs, pick cards, pass left.</p>
      <p>Open six packs, build a 40-card deck.</p>
      <p>100-card singleton, 20 life, ten points.</p>
      <p>Competitive 1v1 Commander, 20 life.</p>
      <p>No deck, random creatures each turn.</p>
      <p>Two duelists, one shared library.</p>
      <p>Any cards, no deck rules.</p>
    </div>
    <div class="es-tbl"><span id="bo1">Bo1</span><span id="bo3">Bo3</span></div>
    <form class="tn-fm">
      <p id="one-game">One game</p>
      <p id="best-three">Best of three</p>
    </form>
  `);
  const doc = dom.window.document;
  const formats = doc.querySelector('#formats').textContent;
  for (const expected of [
    '携带一套套牌，遵循禁牌表。',
    '100 张牌每种限一张，40 点生命。',
    '打开补充包，选牌，然后向左传牌。',
    '打开六个补充包，构筑一套 40 张牌的套牌。',
    '100 张牌每种限一张，20 点生命，10 分。',
    '竞技 1v1 指挥官，20 点生命。',
    '无需套牌，每回合随机生成生物。',
    '两名牌手共用一副牌库。',
    '任意卡牌，不限组牌规则。',
  ]) {
    assert.equal(formats.includes(expected), true, expected);
  }
  assert.equal(doc.querySelector('#bo1').textContent, 'BO1');
  assert.equal(doc.querySelector('#bo3').textContent, 'BO3');
  assert.equal(doc.querySelector('#one-game').textContent, 'BO1');
  assert.equal(doc.querySelector('#best-three').textContent, 'BO3');
});

test('deck picker, seats and card counts in a table lobby are localized', () => {
  const { dom } = boot(`
    <div class="es-tbl">
      <p id="seats">Seats <span class="es-num">1 of 2</span></p>
      <p id="count">60 cards</p>
      <button id="begin">Begin with Audit Beasts</button>
      <p id="loading">Loading the table…</p>
      <p id="hosting">, your table stays open and you keep hosting it</p>
      <p>Private</p>
      <p>Only people with the invite link</p>
      <p id="ready">Ready</p>
    </div>
    <div class="es-dp">
      <p id="picker">Constructed · 1 deck</p>
      <button>Build a new deck</button>
    </div>
  `);
  const doc = dom.window.document;
  assert.equal(doc.querySelector('#seats').textContent, '座位 1 / 2');
  assert.equal(doc.querySelector('#count').textContent, '60 张牌');
  assert.equal(doc.querySelector('#begin').textContent, '以 Audit Beasts 开始');
  assert.equal(doc.querySelector('#loading').textContent, '正在加载牌桌…');
  assert.equal(doc.querySelector('#hosting').textContent, '，你的牌桌会保持开放，你仍为房主');
  assert.equal(doc.querySelector('.es-tbl').textContent.includes('私密'), true);
  assert.equal(doc.querySelector('.es-tbl').textContent.includes('仅持有邀请链接的人'), true);
  assert.equal(doc.querySelector('#ready').textContent, '准备就绪');
  assert.equal(doc.querySelector('#picker').textContent, '构筑 · 1 副套牌');
  assert.equal(doc.querySelector('.es-dp').textContent.includes('新建套牌'), true);
});

test('profiles, match history and replay quotas are localized', () => {
  const { dom } = boot(`
    <div class="es-pf">
      <p id="joined"><span>Joined </span><span>Dec 2026</span></p>
      <p id="seen"><span>Last seen </span><span>5 min ago</span></p>
      <p id="badges">Badges <span class="es-pf-h-n"><b>13</b> of <b>40</b></span></p>
      <p>No ranked matches yet. Your record appears after your first rated match.</p>
      <p id="rated-rule">A rated match counts when both players were already established on that ladder this season: at least 10 rated matches, not counting agreed draws, against at least 5 different opponents, and on a season using the original rating rules, a settled rating as well. It is the leaderboard's earlier placement bar, which counted every opponent rather than only established ones, without its requirement to have played recently.</p>
      <p>Play rated matches against established opponents.</p>
      <p>Rated win streak</p>
      <p>Mull to four</p>
      <p>Hours played</p>
      <p id="fifty">50 Rated Matches</p>
      <p id="counted">0 / 50 counted matches</p>
      <p id="five">0 / 5 counted wins</p>
      <p id="games">0 / 4 counted games</p>
      <p id="hours">0 / 10 hours</p>
    </div>
    <div class="es-hs">
      <p>No matches yet. Your results appear here once the first one ends.</p>
      <p>No replays yet. Your next game is recorded here.</p>
      <p id="quota" class="es-hs-quota-s"><span>Supporters keep </span><span>100</span><span> to </span><span>1,000</span><span> games, with no time limit.</span></p>
      <p id="used" class="es-hs-used"><b>0</b> of <b>15</b> games kept</p>
      <p id="last">Replays of your last 15 games from the past 14 days (a best-of-three is two or three games).</p>
      <p>Drop an .esreplay file here, or</p>
      <p>It opens in your browser and is never uploaded.</p>
    </div>
  `);
  const doc = dom.window.document;
  assert.equal(doc.querySelector('#joined').textContent, '加入于 2026年12月');
  assert.equal(doc.querySelector('#seen').textContent, '上次在线 5 分钟前');
  assert.equal(doc.querySelector('#badges').textContent, '徽章 13 / 40');
  assert.equal(doc.querySelector('.es-pf').textContent.includes('尚无排位对局。完成首场计分对局后会显示战绩。'), true);
  assert.equal(doc.querySelector('.es-pf').textContent.includes('双方都已在本赛季该天梯上建立资格时'), true);
  assert.equal(doc.querySelector('.es-pf').textContent.includes('排位连胜'), true);
  assert.equal(doc.querySelector('.es-pf').textContent.includes('游玩时长'), true);
  assert.equal(doc.querySelector('#fifty').textContent, '完成 50 场计分对局');
  assert.equal(doc.querySelector('#counted').textContent, '已计入 0/50 场');
  assert.equal(doc.querySelector('#five').textContent, '已计入 0/5 场胜利');
  assert.equal(doc.querySelector('#games').textContent, '已计入 0/4 局');
  assert.equal(doc.querySelector('#hours').textContent, '已游玩 0/10 小时');
  assert.equal(doc.querySelector('.es-hs').textContent.includes('尚无对局。首场对局结束后，结果会显示在这里。'), true);
  assert.equal(doc.querySelector('.es-hs').textContent.includes('尚无回放。下一场对局会录制并显示在这里。'), true);
  assert.equal(doc.querySelector('#quota').textContent, '支持者可保留 100 至 1,000 场对局，且无时间限制。');
  assert.equal(doc.querySelector('#used').textContent, '0 / 15 场对局已保留');
  assert.equal(doc.querySelector('#last').textContent, '保留你过去 14 天内最近 15 场对局的回放（三局两胜按两到三场计算）。');
  assert.equal(doc.querySelector('.es-hs').textContent.includes('将 .esreplay 文件拖到此处，或'), true);
  assert.equal(doc.querySelector('.es-hs').textContent.includes('文件会在浏览器中打开，绝不会上传。'), true);
});

test('in-game panels, connection messages and settings previews are localized', () => {
  const { dom } = boot(`
    <div class="wr-game-root">
      <p>The stack is empty.</p>
      <p>Active effects</p>
      <p>Monarch</p>
      <p>Auto Pay</p>
      <p>You'll auto-pass through the rest of this turn. Cancel anytime with Esc.</p>
      <p>Too many Endstep tabs are connected. Close another tab to make room. This tab will retry automatically.</p>
    </div>
    <div class="es-sp">
      <h1>Settings preview</h1>
      <h2>Try your settings</h2>
      <p>A practice table: nothing here is a game. Every change is saved as you make it.</p>
      <p>A question</p>
      <button>Hide</button>
    </div>
    <div class="es-st">
      <p>Allow pop-ups</p>
      <p id="seconds">0 to 30 s, or empty for off</p>
    </div>
  `);
  const doc = dom.window.document;
  assert.equal(doc.querySelector('.wr-game-root').textContent.includes('堆叠为空。'), true);
  assert.equal(doc.querySelector('.wr-game-root').textContent.includes('生效中的效应'), true);
  assert.equal(doc.querySelector('.wr-game-root').textContent.includes('君主'), true);
  assert.equal(doc.querySelector('.wr-game-root').textContent.includes('自动支付'), true);
  assert.equal(doc.querySelector('.wr-game-root').textContent.includes('你将在本回合余下时间自动让过。可随时按 Esc 取消。'), true);
  assert.equal(doc.querySelector('.wr-game-root').textContent.includes('连接的 Endstep 标签页过多。'), true);
  assert.equal(doc.querySelector('.es-sp').textContent.includes('设置预览'), true);
  assert.equal(doc.querySelector('.es-sp').textContent.includes('试用你的设置'), true);
  assert.equal(doc.querySelector('.es-sp').textContent.includes('这是练习牌桌，不是真正的对局。'), true);
  assert.equal(doc.querySelector('.es-sp').textContent.includes('隐藏'), true);
  assert.equal(doc.querySelector('.es-st').textContent.includes('允许弹出窗口'), true);
  assert.equal(doc.querySelector('#seconds').textContent, '0 至 30 秒，留空则关闭');
});

test('ordering triggered abilities and replacement effects is localized', () => {
  const { dom } = boot(`
    <div data-prompt-shell>
      <p class="pk-question" id="order-instruction">Choose the order to resolve these abilities (first resolves first)</p>
      <span id="resolves-first">resolves first</span>
      <span id="resolves-last">resolves last</span>
      <span id="applies-first">applies first</span>
      <span id="applies-last">applies last if it still applies</span>
      <span id="resolve-earlier">Resolve earlier (move left)</span>
      <span id="resolve-later">Resolve later (move right)</span>
      <span id="apply-earlier">Apply earlier (move left)</span>
      <span id="apply-later">Apply later (move right)</span>
      <span id="damage-first">is dealt damage first</span>
      <span id="damage-last">is dealt damage last</span>
      <span id="order-abilities">Order Abilities</span>
      <span id="replacement-effects">Replacement Effects</span>
      <span id="order-cards">Order Cards</span>
      <span id="earlier">Earlier (move left)</span>
      <span id="later">Later (move right)</span>
      <button id="done-remember">Done & remember</button>
      <p id="remember-description">Use this order without asking whenever these same effects meet again this game. Forget it under Auto-yields.</p>
      <p data-order-hint>
        <span id="hint-drag">Drag a tile or use</span>
        <span id="hint-number">. A tile’s number key moves it first;</span>
        <span id="hint-lift">lifts it. Click, right-click</span>
        <span id="hint-or">or</span>
        <span id="hint-read">to read it.</span>
      </p>
      <p data-order-hint>
        <span id="hint-grip">Drag a tile by its grip, or use</span>
        <span id="hint-mobile">under it. Tap a tile to read it.</span>
      </p>
    </div>
    <p id="plain-or">or</p>
    <p id="resolution-label">Resolution order, 2 abilities. The leftmost resolves first.</p>
    <p id="damage-label">Damage order, 1 creature. The leftmost is dealt damage first.</p>
    <p id="application-label">Application order, 2 replacement effects to apply, 1 not applied. The leftmost applies first; each later one applies only if it still can.</p>
  `);
  const doc = dom.window.document;
  assert.equal(doc.querySelector('#order-instruction').textContent, '选择这些异能的结算顺序（排在前面的先结算）');
  assert.equal(doc.querySelector('#resolves-first').textContent, '最先结算');
  assert.equal(doc.querySelector('#resolves-last').textContent, '最后结算');
  assert.equal(doc.querySelector('#applies-first').textContent, '最先生效');
  assert.equal(doc.querySelector('#applies-last').textContent, '若仍适用，最后生效');
  assert.equal(doc.querySelector('#resolve-earlier').textContent, '提前结算（左移）');
  assert.equal(doc.querySelector('#resolve-later').textContent, '延后结算（右移）');
  assert.equal(doc.querySelector('#apply-earlier').textContent, '提前生效（左移）');
  assert.equal(doc.querySelector('#apply-later').textContent, '延后生效（右移）');
  assert.equal(doc.querySelector('#damage-first').textContent, '最先受到伤害');
  assert.equal(doc.querySelector('#damage-last').textContent, '最后受到伤害');
  assert.equal(doc.querySelector('#order-abilities').textContent, '异能排序');
  assert.equal(doc.querySelector('#replacement-effects').textContent, '替代性效应');
  assert.equal(doc.querySelector('#order-cards').textContent, '卡牌排序');
  assert.equal(doc.querySelector('#earlier').textContent, '提前（左移）');
  assert.equal(doc.querySelector('#later').textContent, '延后（右移）');
  assert.equal(doc.querySelector('#done-remember').textContent, '完成并记住');
  assert.equal(doc.querySelector('#remember-description').textContent, '本局中再次遇到这些相同的效应时，沿用此顺序并不再询问。可在“自动让过”中忘记。');
  assert.equal(doc.querySelector('#hint-drag').textContent, '拖动牌块，或使用');
  assert.equal(doc.querySelector('#hint-number').textContent, '。按牌块对应的数字键可将其移到最前；');
  assert.equal(doc.querySelector('#hint-lift').textContent, '可拿起该牌块。单击、右键');
  assert.equal(doc.querySelector('#hint-or').textContent, '或按');
  assert.equal(doc.querySelector('#hint-read').textContent, '查看它。');
  assert.equal(doc.querySelector('#hint-grip').textContent, '拖动牌块的握柄，或使用其下方的');
  assert.equal(doc.querySelector('#hint-mobile').textContent, '移动牌块。点击牌块可查看它。');
  assert.equal(doc.querySelector('#plain-or').textContent, 'or');
  assert.equal(doc.querySelector('#resolution-label').textContent, '结算顺序：2 个异能。最左侧的先结算。');
  assert.equal(doc.querySelector('#damage-label').textContent, '伤害分配顺序：1 个生物。最左侧的最先受到伤害。');
  assert.equal(doc.querySelector('#application-label').textContent, '替代性效应的生效顺序：2 个待生效，1 个未生效。最左侧的最先生效；之后每个仅在仍适用时生效。');
});
