import test from 'node:test';
import assert from 'node:assert/strict';
import { UiLocalizer } from '../src/ui/engine.js';
import { UI_RULES } from '../src/ui/dictionary.js';
import { makeDom } from './helpers.js';

function boot(body, { before } = {}) {
  const dom = makeDom(body);
  if (before) before(dom.window.document);
  const engine = new UiLocalizer({
    document: dom.window.document,
    window: dom.window,
    rules: UI_RULES,
    enabled: true,
  });
  engine.flush();
  return { dom, engine, doc: dom.window.document };
}

/** Replace an element's content with adjacent text nodes, as React renders them. */
function splitText(doc, selector, ...parts) {
  const element = doc.querySelector(selector);
  assert.ok(element, `missing fixture element ${selector}`);
  element.textContent = '';
  for (const part of parts) element.append(part);
  return element;
}

test('F1: the result screen outside the game root translates its verdict and ledger', () => {
  const { doc } = boot(`
    <div class="match-record-scrim" role="dialog">
      <div class="match-record">
        <h1 id="verdict" class="match-record__verdict">Defeat</h1>
        <p id="caption" class="match-record__caption">You yield the match to <strong>Forge AI</strong> after <strong>1</strong> turns.</p>
        <dl>
          <dt id="life">Life total</dt><dd>20</dd>
          <dt id="hand">Cards in hand</dt><dd>7</dd>
        </dl>
      </div>
    </div>
    <div class="match-record-scrim"><h1 id="win">Victory</h1></div>
    <div id="outside">Defeat</div>
  `);
  assert.equal(doc.querySelector('#verdict').textContent, '失败');
  assert.equal(doc.querySelector('#win').textContent, '胜利');
  assert.equal(doc.querySelector('#caption').textContent, '你认输，对手是 Forge AI 用时 1 回合。');
  assert.equal(doc.querySelector('#life').textContent, '总生命');
  assert.equal(doc.querySelector('#hand').textContent, '手牌数');
  // The game-scoped wording must not leak onto the rest of the site.
  assert.equal(doc.querySelector('#outside').textContent, 'Defeat');
});

test('F2: the your-move toast outside the game root is localized', () => {
  const { doc } = boot(`
    <div data-testid="toast"><span id="toast-text" class="flex-1">Your move</span></div>
    <div class="wr-game-root"><span id="in-game">Your move</span></div>
    <div id="plain">Your move</div>
  `);
  assert.equal(doc.querySelector('#toast-text').textContent, '轮到你行动');
  assert.equal(doc.querySelector('#in-game').textContent, '轮到你行动');
  assert.equal(doc.querySelector('#plain').textContent, 'Your move');
});

test('F3: concede confirmation warnings are localized', () => {
  const { doc } = boot(`
    <div role="dialog">
      <p id="game">You'll lose. This can't be undone.</p>
      <p id="match">Lose this game. The match continues. This can't be undone.</p>
      <p id="series">Forfeit the series. Your opponent wins the match. This can't be undone.</p>
    </div>
  `);
  assert.equal(doc.querySelector('#game').textContent, '你将会输掉。此操作无法撤销。');
  assert.equal(doc.querySelector('#match').textContent, '你将输掉本局，比赛仍会继续。此操作无法撤销。');
  assert.equal(doc.querySelector('#series').textContent, '放弃整个系列赛，你的对手将赢得比赛。此操作无法撤销。');
});

test('F4: fullscreen, shortcut help and full-log tabs are localized', () => {
  const { doc } = boot(`
    <div data-testid="board-menu-popup"><button id="fullscreen">Enter fullscreen</button></div>
    <div data-testid="shortcuts-overlay">
      <p id="description">The keys the game listens for. Rebind the accelerators under Settings → Controls.</p>
      <p id="footer">Press <kbd>?</kbd> any time to open this sheet.</p>
      <button id="rebind" data-testid="shortcuts-open-settings">Rebind keys</button>
      <span id="confirm">(+confirm)</span>
      <span id="hold">(hold)</span>
    </div>
    <div data-testid="log-area">
      <button id="events" data-testid="log-view-events">Events</button>
      <button id="cards" data-testid="log-view-cards">Seen cards</button>
    </div>
  `);
  assert.equal(doc.querySelector('#fullscreen').textContent, '进入全屏');
  assert.equal(
    doc.querySelector('#description').textContent,
    '游戏会响应的按键。可在“设置 → 操作”中重新绑定快捷键。',
  );
  assert.equal(doc.querySelector('#footer').textContent, '按 ? 可随时打开此速查表。');
  assert.equal(doc.querySelector('#rebind').textContent, '重新绑定按键');
  assert.equal(doc.querySelector('#confirm').textContent, '（+确认）');
  assert.equal(doc.querySelector('#hold').textContent, '（按住）');
  assert.equal(doc.querySelector('#events').textContent, '事件');
  assert.equal(doc.querySelector('#cards').textContent, '已见卡牌');
});

test('F5: public table clock facts are localized only inside the facts cell', () => {
  const { doc } = boot(`
    <table class="es-play-list"><tr class="es-play-row">
      <td><span id="clock" class="es-play-facts"></span></td>
      <td><span id="other">30 min clock</span></td>
    </tr></table>
  `, {
    before(doc) {
      splitText(doc, '#clock', ' · ', '30 min clock');
    },
  });
  assert.equal(doc.querySelector('#clock').textContent, ' · 30 分钟计时');
  assert.equal(doc.querySelector('#other').textContent, '30 min clock');
});

test('F6: tournament Today, countdowns and split Bo labels are localized', () => {
  const { doc } = boot(`
    <ul class="tn-cards"><li class="tn-cd">
      <p class="tn-cd-when"><span id="when" class="tn-cd-d"></span></p>
      <p class="tn-cd-f"><span id="bo" class="tn-nw"></span></p>
    </li></ul>
    <span id="hours" class="tn-cd-d"></span>
    <span id="minutes" class="tn-cd-d"></span>
    <span id="days" class="tn-cd-d"></span>
  `, {
    before(doc) {
      splitText(doc, '#when', 'Today', ' · in 1 h 25 min');
      splitText(doc, '#bo', 'Bo', '3');
      splitText(doc, '#hours', ' · in 3 h');
      splitText(doc, '#minutes', ' · in 45 min');
      splitText(doc, '#days', ' · in 2 d');
    },
  });
  assert.equal(doc.querySelector('#when').textContent, '今天 · 1 小时 25 分钟后');
  assert.equal(doc.querySelector('#bo').textContent, 'BO3');
  assert.equal(doc.querySelector('#hours').textContent, ' · 3 小时后');
  assert.equal(doc.querySelector('#minutes').textContent, ' · 45 分钟后');
  assert.equal(doc.querySelector('#days').textContent, ' · 2 天后');
});

test('F7: deck loading, empty state and import feedback are localized', () => {
  const { doc } = boot(`
    <div id="loading">Opening the deck…</div>
    <div class="es-empty es-ed-empty"><p><b id="empty"></b></p></div>
    <div class="es-toast-m"><span id="imported">60 cards imported from your list.</span></div>
  `, {
    before(doc) {
      splitText(doc, '#empty', 'This deck ', 'is empty.');
    },
  });
  assert.equal(doc.querySelector('#loading').textContent, '正在打开套牌…');
  assert.equal(doc.querySelector('#empty').textContent, '此套牌为空。');
  assert.equal(doc.querySelector('#imported').textContent, '已从你的牌表导入 60 张牌。');
});

test('F8: the chat button is localized while real chat content stays untouched', () => {
  const { doc } = boot(`
    <div data-testid="chat-panel"><span id="message">Cancel</span><span id="message2">Play</span></div>
    <div class="chat-body"><span id="message3">Cancel</span></div>
    <div class="chat-log"><span id="message4">Your move</span></div>
    <button id="chat" data-testid="chat-toggle" aria-label="Open chat"><span id="chat-label">Chat</span></button>
    <button id="chat-close" data-testid="chat-toggle" aria-label="Close chat. 3 unread messages."></button>
  `);
  assert.equal(doc.querySelector('#chat').getAttribute('aria-label'), '打开聊天');
  assert.equal(doc.querySelector('#chat-label').textContent, '聊天');
  assert.equal(doc.querySelector('#chat-close').getAttribute('aria-label'), '关闭聊天。3 条未读消息。');
  assert.equal(doc.querySelector('#message').textContent, 'Cancel');
  assert.equal(doc.querySelector('#message2').textContent, 'Play');
  assert.equal(doc.querySelector('#message3').textContent, 'Cancel');
  assert.equal(doc.querySelector('#message4').textContent, 'Your move');
});

test('F9: error and empty-state recovery sentences are localized', () => {
  const { doc } = boot(`
    <div role="alert"><p id="code" class="es-lg-sub">The code may be mistyped, or the table may have closed.</p></div>
    <div class="es-pf-missing"><div class="es-empty"><p id="user"><span>没有名为 X 的玩家</span><span id="user-tail">. They may have changed their name, or the link is mistaken.</span></p></div></div>
    <p id="lobby" class="es-tbl-go-err">Lobby not found</p>
    <div class="empty-ornament"><p id="replay" class="body-serif">Replay files aren't kept after the page reloads. Choose it again to keep watching.</p></div>
  `);
  assert.equal(doc.querySelector('#code').textContent, '邀请码可能输入有误，或牌桌已关闭。');
  assert.equal(doc.querySelector('#user-tail').textContent, '。对方可能已改名，或链接有误。');
  assert.equal(doc.querySelector('#lobby').textContent, '未找到牌桌');
  assert.equal(
    doc.querySelector('#replay').textContent,
    '页面重新加载后不会保留回放文件。请重新选择文件以继续观看。',
  );
});

test('F10: spoken coin-toss and opening-hand announcements keep live names and numbers', () => {
  const { doc } = boot(`
    <span id="coin" data-testid="decision-spoken">Confirm: You have won the coin toss, guest_Z0idZbG0. Would you like to play or draw?</span>
    <span id="hand" data-testid="decision-spoken">Opening Hand: Keep this 7-card hand, or mulligan?</span>
  `);
  assert.equal(
    doc.querySelector('#coin').textContent,
    '确认：你赢得了抛硬币，guest_Z0idZbG0。你想先手还是后手？',
  );
  assert.equal(
    doc.querySelector('#hand').textContent,
    '起手牌：保留这 7 张手牌，还是重新调度？',
  );
});

test('F10: account and play-row accessible names keep the live player name', () => {
  const { doc } = boot(`
    <button id="account" class="es-av-btn" aria-label="Your account: guest_Z0idZbG0"></button>
    <button id="updates" class="es-av-btn" aria-label="Your account: guest_Z0idZbG0, 2 updates since your last visit"></button>
    <table><tr><td>
      <button id="row" class="es-rowlink es-play-rowbtn es-play-tname" title="Cancel" aria-label="Join Cancel, Casual, Commander, Bo1, hosted by Y1fel, 3 of 4 seated, 25 min clock, 1 seat open, 1 free mulligans">Cancel</button>
    </td></tr></table>
  `);
  assert.equal(doc.querySelector('#account').getAttribute('aria-label'), '你的账户：guest_Z0idZbG0');
  assert.equal(
    doc.querySelector('#updates').getAttribute('aria-label'),
    '你的账户：guest_Z0idZbG0，自上次访问以来有 2 条更新',
  );
  assert.equal(
    doc.querySelector('#row').getAttribute('aria-label'),
    '加入 Cancel，休闲，指挥官，BO1，主办：Y1fel，已入座 3/4，25 分钟计时，剩余 1 个座位，1 次免费调度',
  );
  // The table name is user content, so its visible text stays as written.
  assert.equal(doc.querySelector('#row').textContent, 'Cancel');
  assert.equal(doc.querySelector('#row').getAttribute('title'), 'Cancel');
});

test('F10: leaderboard links and pagination accessible names are localized', () => {
  const { doc } = boot(`
    <a id="not-rated" class="es-fx" aria-label="Pauper, not rated yet, best of 3"></a>
    <a id="ranked" class="es-fx" aria-label="Modern, your rank 5 of 100, best of 3"></a>
    <a id="provisional" class="es-fx" aria-label="Legacy, you are provisional"></a>
    <button id="page" class="es-pg es-num" aria-label="Page 2"></button>
  `);
  assert.equal(doc.querySelector('#not-rated').getAttribute('aria-label'), '纯铁，尚无评分，BO3');
  assert.equal(doc.querySelector('#ranked').getAttribute('aria-label'), '摩登，你的排名 5（共 100 人），BO3');
  assert.equal(doc.querySelector('#provisional').getAttribute('aria-label'), '薪传，你暂定');
  assert.equal(doc.querySelector('#page').getAttribute('aria-label'), '第 2 页');
});

test('F10: tournament controls keep event names in their accessible names', () => {
  const { doc } = boot(`
    <a id="join" class="tn-cd-go" aria-label="Join New Years Premodern"></a>
    <a id="code" class="tn-cd-go" aria-label="Enter the code to join New Years Premodern"></a>
    <button id="date" class="es-df-btn" aria-label="Choose a date and time"></button>
    <input id="opens" placeholder="Not set">
  `);
  assert.equal(doc.querySelector('#join').getAttribute('aria-label'), '加入 New Years Premodern');
  assert.equal(
    doc.querySelector('#code').getAttribute('aria-label'),
    '输入邀请码加入 New Years Premodern',
  );
  assert.equal(doc.querySelector('#date').getAttribute('aria-label'), '选择日期和时间');
  assert.equal(doc.querySelector('#opens').getAttribute('placeholder'), '未设置');
});

test('F10/F11: table and deck selectors localize labels and only the default deck name', () => {
  const { doc } = boot(`
    <button id="deck" class="es-tbl-deck" aria-label="Your deck: Untitled. Change"></button>
    <button id="custom-deck" class="es-tbl-deck" aria-label="Your deck: Mono Red. Change"></button>
    <button id="opponent" class="es-tbl-tbtn" aria-label="Opponent: Forge AI, Balanced. Change"></button>
    <button id="autopilot" class="es-tbl-tbtn" aria-label="Opponent: Auto-pilot, mirrors your deck. Change"></button>
    <button id="more" class="es-tbl-dots" aria-label="More for this table"></button>
    <button id="picker-format" class="es-dp-set" aria-label="Set format for Untitled"></button>
    <button id="picker-format-custom" class="es-dp-set" aria-label="Set format for Mono Red"></button>
    <div class="es-lib">
      <button id="lib-format" class="es-lib-setfmt" aria-label="Set format for Untitled"></button>
      <button id="open" class="es-lib-go" aria-label="Open Untitled, no format"></button>
      <button id="lib-more" class="es-lib-dots" aria-label="More for Untitled"></button>
      <button id="rename" class="es-name-btn" aria-label="Untitled, rename"></button>
    </div>
  `);
  assert.equal(doc.querySelector('#deck').getAttribute('aria-label'), '你的套牌：未命名。更改');
  assert.equal(doc.querySelector('#custom-deck').getAttribute('aria-label'), '你的套牌：Mono Red。更改');
  assert.equal(doc.querySelector('#opponent').getAttribute('aria-label'), '对手：Forge AI，均衡。更改');
  assert.equal(doc.querySelector('#autopilot').getAttribute('aria-label'), '对手：自动托管，镜像你的套牌。更改');
  assert.equal(doc.querySelector('#more').getAttribute('aria-label'), '此牌桌的更多操作');
  assert.equal(doc.querySelector('#picker-format').getAttribute('aria-label'), '为 未命名 设置赛制');
  assert.equal(doc.querySelector('#picker-format-custom').getAttribute('aria-label'), '为 Mono Red 设置赛制');
  assert.equal(doc.querySelector('#lib-format').getAttribute('aria-label'), '为 未命名 设置赛制');
  assert.equal(doc.querySelector('#open').getAttribute('aria-label'), '打开 未命名，未设置赛制');
  assert.equal(doc.querySelector('#lib-more').getAttribute('aria-label'), '未命名 的更多操作');
  assert.equal(doc.querySelector('#rename').getAttribute('aria-label'), '重命名 未命名');
});

test('F10: rebindable hotkey accessible names keep the action and key names', () => {
  const { doc } = boot(`
    <button id="confirm" class="es-st-key" aria-label="Change the key for Pass / Confirm, now Space"></button>
    <button id="combat" class="es-st-key" aria-label="Change the key for Pass until combat, now C"></button>
    <button id="undo" class="es-st-key" aria-label="Change the key for Undo, now ⌘+Z"></button>
    <button id="blocks" class="es-st-key" aria-label="Change the key for Clear attackers or blocks, now ⇧+A"></button>
    <button id="strike" class="es-st-key" aria-label="Change the key for Alpha Strike, now A"></button>
    <button id="capturing" class="es-st-cap" aria-label="Press a key for Pass / Confirm. Escape cancels, Backspace restores the default."></button>
  `);
  assert.equal(doc.querySelector('#confirm').getAttribute('aria-label'), '更改“让过 / 确认”的按键，当前为 Space');
  assert.equal(doc.querySelector('#combat').getAttribute('aria-label'), '更改“让过直到战斗”的按键，当前为 C');
  assert.equal(doc.querySelector('#undo').getAttribute('aria-label'), '更改“撤销”的按键，当前为 ⌘+Z');
  assert.equal(
    doc.querySelector('#blocks').getAttribute('aria-label'),
    '更改“清除攻击者或阻挡者”的按键，当前为 ⇧+A',
  );
  assert.equal(doc.querySelector('#strike').getAttribute('aria-label'), '更改“全员攻击”的按键，当前为 A');
  assert.equal(
    doc.querySelector('#capturing').getAttribute('aria-label'),
    '请为“让过 / 确认”按下新按键。按 Esc 取消，按 Backspace 恢复默认。',
  );
});

test('F10: turn chips and log turn labels keep real player names and localize You', () => {
  const { doc } = boot(`
    <div id="you" class="wr-turn-chip" aria-label="Your turn, turn 5, active player You"></div>
    <div id="named" class="wr-turn-chip" aria-label="Your turn, turn 6, active player Alice"></div>
    <div id="opponent" class="wr-turn-chip" aria-label="Opponent's turn, turn 1, active player Forge AI"></div>
    <div id="log" class="gl-turn" aria-label="Turn 1, Forge AI's turn"></div>
  `);
  assert.equal(doc.querySelector('#you').getAttribute('aria-label'), '第 5 回合，你的回合，当前牌手为你');
  assert.equal(doc.querySelector('#named').getAttribute('aria-label'), '第 6 回合，你的回合，当前牌手为 Alice');
  assert.equal(
    doc.querySelector('#opponent').getAttribute('aria-label'),
    '对手回合，第 1 回合，当前牌手为 Forge AI',
  );
  assert.equal(doc.querySelector('#log').getAttribute('aria-label'), '第 1 回合，Forge AI 的回合');
});

test('F10: settings-preview grips, stack chips and keyword labels are localized', () => {
  const { doc } = boot(`
    <div id="grip" class="wr-grip" aria-label="Resize the match controls and the chat area"></div>
    <button id="move" class="es-sp-grip" aria-label="Move the settings panel: arrow keys, Shift for bigger steps"></button>
    <div id="chip" data-stack-count-chip title="Fan out" aria-label="Fan out 2 Plains">2</div>
    <div id="stack" data-stack="true" aria-label="Plains (2, 1 tapped)"></div>
    <span id="slot" data-stack-slot aria-label="Plains (tapped)"></span>
    <div id="sigils" class="wr-sigil-col" aria-label="Active keyword abilities"></div>
  `);
  assert.equal(doc.querySelector('#grip').getAttribute('aria-label'), '调整对局控制栏与聊天区的大小');
  assert.equal(
    doc.querySelector('#move').getAttribute('aria-label'),
    '移动设置面板：方向键，Shift 加大步长',
  );
  assert.equal(doc.querySelector('#chip').getAttribute('title'), '展开');
  assert.equal(doc.querySelector('#chip').getAttribute('aria-label'), '展开 2 张 Plains');
  assert.equal(doc.querySelector('#stack').getAttribute('aria-label'), 'Plains（共 2 张，1 张已横置）');
  assert.equal(doc.querySelector('#slot').getAttribute('aria-label'), 'Plains（已横置）');
  assert.equal(doc.querySelector('#sigils').getAttribute('aria-label'), '生效的关键词异能');
});

test('F11: the default Untitled name is displayed as 未命名 in buttons and counters', () => {
  const { doc } = boot(`
    <div id="begin">Begin with Untitled</div>
    <div id="begin-custom">Begin with Mono Red</div>
    <div id="count">Constructed · 1 deck</div>
    <div id="count-custom">Modern · 12 decks</div>
  `);
  assert.equal(doc.querySelector('#begin').textContent, '以 未命名 开始');
  assert.equal(doc.querySelector('#begin-custom').textContent, '以 Mono Red 开始');
  assert.equal(doc.querySelector('#count').textContent, '构筑 · 1 副套牌');
  assert.equal(doc.querySelector('#count-custom').textContent, '摩登 · 12 副套牌');
});

test('F12: Founding Patron achievement titles are localized', () => {
  const { doc } = boot(`
    <div class="es-pf">
      <h3 id="patron">Founding Patron</h3>
      <button><span id="acolyte">Founding Patron Acolyte</span></button>
      <button><span id="mage">Founding Patron Mage</span></button>
      <button><span id="archmage">Founding Patron Archmage</span></button>
    </div>
  `);
  assert.equal(doc.querySelector('#patron').textContent, '创始赞助人');
  assert.equal(doc.querySelector('#acolyte').textContent, '创始赞助人·学徒');
  assert.equal(doc.querySelector('#mage').textContent, '创始赞助人·法师');
  assert.equal(doc.querySelector('#archmage').textContent, '创始赞助人·大法师');
});

test('operation toasts translate templates and preserve live counts and card names', () => {
  const { doc } = boot(`
    <div class="es-toast-m"><span id="added">Added 1 Lightning Bolt.</span></div>
    <div class="es-toast-m"><span id="sideboard">Added 2 Counterspell to the sideboard.</span></div>
    <div class="es-toast-m"><span id="removed">Removed 3 Sol Ring.</span></div>
    <div class="es-toast-m"><span id="unresolved">Removed 1 Lightning Bolt. Add the card that replaces it.</span></div>
    <div class="es-toast-m"><span id="clock">Added 5 min to Y1fel's clock at table 3.</span></div>
    <div class="es-toast-m"><span id="multiword">Added 1 Swords to Plowshares.</span></div>
  `);
  assert.equal(doc.querySelector('#added').textContent, '已添加 1 张 Lightning Bolt。');
  assert.equal(doc.querySelector('#sideboard').textContent, '已添加 2 张 Counterspell 到备牌。');
  assert.equal(doc.querySelector('#removed').textContent, '已移除 3 张 Sol Ring。');
  assert.equal(
    doc.querySelector('#unresolved').textContent,
    '已移除 1 Lightning Bolt。请添加替换它的牌。',
  );
  assert.equal(doc.querySelector('#clock').textContent, '已在 3 号牌桌为 Y1fel 的计时增加 5 分钟。');
  assert.equal(doc.querySelector('#multiword').textContent, '已添加 1 张 Swords to Plowshares。');
});

test('new F3: deck-editor toasts and screen-reader Undo copies are localized', () => {
  const { doc } = boot(`
    <div class="es-toast-m"><span id="added">Added 1 Lightning Bolt.</span></div>
    <div class="es-toast-m"><span id="sideboard">Added 1 Lightning Bolt to the sideboard.</span></div>
    <div class="es-toast-m"><span id="removed">Removed 1 Lightning Bolt.</span></div>
    <div class="es-toast-m"><span id="cover">Changed the cover.</span></div>
    <div class="es-toast-m"><span id="moved">Moved Lightning Bolt to the deck.</span></div>
    <div class="es-notices">
      <div role="status" aria-live="polite" id="sr-added">Added 4 Lightning Bolt.</div>
      <div role="status" aria-live="polite" id="sr-sideboard">Added 1 Lightning Bolt to the sideboard.</div>
      <div role="status" aria-live="polite" id="sr-added-undo">Added 1 Lightning Bolt. Undo with ⌘Z.</div>
      <div role="status" aria-live="polite" id="sr-removed">Removed 1 Lightning Bolt. Undo with ⌘Z.</div>
      <div role="status" aria-live="polite" id="sr-removed5">Removed 5 Lightning Bolt. Undo with ⌘Z.</div>
      <div role="status" aria-live="polite" id="sr-removed-ctrl">Removed 2 Lightning Bolt. Undo with Ctrl+Z.</div>
      <div role="status" aria-live="polite" id="sr-cover">Changed the cover. Undo with ⌘Z.</div>
      <div role="status" aria-live="polite" id="sr-cover-of">Changed the cover of Mono Red. Undo with ⌘Z.</div>
      <div role="status" aria-live="polite" id="sr-moved">Moved 2 Lightning Bolt to the sideboard. Undo with ⌘Z.</div>
      <div role="status" aria-live="polite" id="sr-print">Preferred printing removed for Lightning Bolt.</div>
      <div role="status" aria-live="polite" id="sr-future">Lightning Bolt will use this printing in future decks.</div>
      <div role="status" aria-live="polite" id="sr-companion">Lightning Bolt is your companion. Undo with ⌘Z.</div>
      <div role="status" aria-live="polite" id="sr-no-companion">Lightning Bolt is no longer your companion. Undo with ⌘Z.</div>
      <div role="status" aria-live="polite" id="sr-replace">Removed Lightning Bolt. Add the card that replaces it.</div>
      <div role="status" aria-live="polite" id="sr-cover-error">The cover of Mono Red could not be changed.</div>
      <div role="status" aria-live="polite" id="sr-cover-back">The cover could not be put back.</div>
      <div role="status" aria-live="polite" id="sr-cover-error2">The cover could not be changed. Try again in a moment.</div>
    </div>
  `);
  assert.equal(doc.querySelector('#added').textContent, '已添加 1 张 Lightning Bolt。');
  assert.equal(doc.querySelector('#sideboard').textContent, '已添加 1 张 Lightning Bolt 到备牌。');
  assert.equal(doc.querySelector('#removed').textContent, '已移除 1 张 Lightning Bolt。');
  assert.equal(doc.querySelector('#cover').textContent, '已更换封面。');
  assert.equal(doc.querySelector('#moved').textContent, '已将 Lightning Bolt 移到主牌。');
  assert.equal(doc.querySelector('#sr-added').textContent, '已添加 4 张 Lightning Bolt。');
  assert.equal(doc.querySelector('#sr-sideboard').textContent, '已添加 1 张 Lightning Bolt 到备牌。');
  assert.equal(doc.querySelector('#sr-added-undo').textContent, '已添加 1 张 Lightning Bolt。可按 ⌘Z 撤销。');
  assert.equal(doc.querySelector('#sr-removed').textContent, '已移除 1 张 Lightning Bolt。可按 ⌘Z 撤销。');
  assert.equal(doc.querySelector('#sr-removed5').textContent, '已移除 5 张 Lightning Bolt。可按 ⌘Z 撤销。');
  assert.equal(doc.querySelector('#sr-removed-ctrl').textContent, '已移除 2 张 Lightning Bolt。可按 Ctrl+Z 撤销。');
  assert.equal(doc.querySelector('#sr-cover').textContent, '已更换封面。可按 ⌘Z 撤销。');
  assert.equal(doc.querySelector('#sr-cover-of').textContent, '已更换 Mono Red 的封面。可按 ⌘Z 撤销。');
  assert.equal(doc.querySelector('#sr-moved').textContent, '已将 2 张 Lightning Bolt 移到备牌。可按 ⌘Z 撤销。');
  assert.equal(doc.querySelector('#sr-print').textContent, '已取消 Lightning Bolt 的偏好印刷版本。');
  assert.equal(doc.querySelector('#sr-future').textContent, '今后的套牌将使用 Lightning Bolt 的这个印刷版本。');
  assert.equal(doc.querySelector('#sr-companion').textContent, 'Lightning Bolt 是你的行侣。可按 ⌘Z 撤销。');
  assert.equal(doc.querySelector('#sr-no-companion').textContent, 'Lightning Bolt 不再是你的行侣。可按 ⌘Z 撤销。');
  assert.equal(doc.querySelector('#sr-replace').textContent, '已移除 Lightning Bolt。请添加替换它的牌。');
  assert.equal(doc.querySelector('#sr-cover-error').textContent, '无法更换 Mono Red 的封面。');
  assert.equal(doc.querySelector('#sr-cover-back').textContent, '无法恢复原来的封面。');
  assert.equal(doc.querySelector('#sr-cover-error2').textContent, '无法更换封面，请稍后重试。');
});

test('follow-up audit: game-over prompt, Alpha strike and leave/import dialogs are localized', () => {
  const { doc } = boot(`
    <div class="wr-game-root">
      <p id="question" class="pk-question">You lost the last game, guest_JEq3R0j7. Would you like to play or draw?</p>
      <span id="spoken" data-testid="decision-spoken">Confirm: You lost the last game, guest_JEq3R0j7. Would you like to play or draw?</span>
      <span id="decision" data-testid="decision-spoken">Decision: Gray Ogre</span>
      <button id="alpha"><span id="alpha-label">Alpha strike</span><kbd id="alpha-key">A</kbd></button>
      <button id="alpha-more"><span id="alpha-more-label">Alpha strike…</span><kbd id="alpha-more-key">A</kbd></button>
      <button id="alpha-combined">ALPHA STRIKE A</button>
      <div id="log-over">Game over</div>
      <div id="log-finished">Game finished</div>
      <div id="mixed-played">Forge AI played Plains</div>
      <div id="mixed-declared">guest_JEq3R0j7 declared 0 attackers</div>
    </div>
    <div role="dialog">
      <h2 id="replace-title">Replace the deck?</h2>
      <button id="replace-button">Replace the deck</button>
    </div>
    <div role="dialog">
      <p id="leave">You're still in a game against Forge AI. Concede it to start a new one?</p>
      <p id="leave-starting">You're still in a game against Forge AI, and it is just starting.</p>
      <p id="leave-other">You're still in another game. Concede it to start a new one?</p>
      <p id="leave-finish">You're still in another game. Finish it before starting a new one.</p>
      <button id="back">Back to my game</button>
    </div>
  `);
  assert.equal(
    doc.querySelector('#question').textContent,
    '你输掉了上一局，guest_JEq3R0j7。你想先手还是后手？',
  );
  assert.equal(
    doc.querySelector('#spoken').textContent,
    '确认：你输掉了上一局，guest_JEq3R0j7。你想先手还是后手？',
  );
  assert.equal(doc.querySelector('#decision').textContent, '决策：Gray Ogre');
  assert.equal(doc.querySelector('#alpha-label').textContent, '全员攻击');
  assert.equal(doc.querySelector('#alpha-key').textContent, 'A');
  assert.equal(doc.querySelector('#alpha-more-label').textContent, '全员攻击…');
  assert.equal(doc.querySelector('#alpha-more-key').textContent, 'A');
  assert.equal(doc.querySelector('#alpha-combined').textContent, '全员攻击 A');
  assert.equal(doc.querySelector('#log-over').textContent, '对局结束');
  assert.equal(doc.querySelector('#log-finished').textContent, '对局已结束');
  // Mixed engine log lines are intentionally left to the game engine.
  assert.equal(doc.querySelector('#mixed-played').textContent, 'Forge AI played Plains');
  assert.equal(doc.querySelector('#mixed-declared').textContent, 'guest_JEq3R0j7 declared 0 attackers');
  assert.equal(doc.querySelector('#replace-title').textContent, '替换套牌？');
  assert.equal(doc.querySelector('#replace-button').textContent, '替换套牌');
  assert.equal(
    doc.querySelector('#leave').textContent,
    '你还在与 Forge AI 的对局中。要认输并开始新对局吗？',
  );
  assert.equal(
    doc.querySelector('#leave-starting').textContent,
    '你还在与 Forge AI 的对局中，而且对局即将开始。',
  );
  assert.equal(doc.querySelector('#leave-other').textContent, '你还在另一场对局中。要认输并开始新对局吗？');
  assert.equal(doc.querySelector('#leave-finish').textContent, '你还在另一场对局中。请先完成它再开始新对局。');
  assert.equal(doc.querySelector('#back').textContent, '返回我的对局');
});

test('disabling localization restores text and attributes, including the play-row aria', () => {
  const { doc, engine } = boot(`
    <div class="match-record-scrim"><h1 id="verdict">Defeat</h1></div>
    <div data-testid="toast"><span id="toast-text">Your move</span></div>
    <button id="row" class="es-play-rowbtn" aria-label="Join B3, Casual, Commander, Bo1, hosted by Y1fel, 3 of 4 seated, 25 min clock, 1 seat open, 1 free mulligans">B3</button>
    <button id="chat" data-testid="chat-toggle" aria-label="Open chat"><span id="chat-label">Chat</span></button>
    <div data-testid="chat-panel"><span id="message">Cancel</span></div>
  `);
  assert.equal(doc.querySelector('#verdict').textContent, '失败');
  assert.equal(doc.querySelector('#toast-text').textContent, '轮到你行动');
  assert.equal(doc.querySelector('#row').getAttribute('aria-label'), '加入 B3，休闲，指挥官，BO1，主办：Y1fel，已入座 3/4，25 分钟计时，剩余 1 个座位，1 次免费调度');
  assert.equal(doc.querySelector('#chat').getAttribute('aria-label'), '打开聊天');
  assert.equal(doc.querySelector('#chat-label').textContent, '聊天');
  assert.equal(doc.querySelector('#message').textContent, 'Cancel');

  engine.stop();
  assert.equal(doc.querySelector('#verdict').textContent, 'Defeat');
  assert.equal(doc.querySelector('#toast-text').textContent, 'Your move');
  assert.equal(
    doc.querySelector('#row').getAttribute('aria-label'),
    'Join B3, Casual, Commander, Bo1, hosted by Y1fel, 3 of 4 seated, 25 min clock, 1 seat open, 1 free mulligans',
  );
  assert.equal(doc.querySelector('#chat').getAttribute('aria-label'), 'Open chat');
  assert.equal(doc.querySelector('#chat-label').textContent, 'Chat');
  assert.equal(doc.querySelector('#message').textContent, 'Cancel');

  engine.setEnabled(true);
  engine.flush();
  assert.equal(doc.querySelector('#verdict').textContent, '失败');
  assert.equal(doc.querySelector('#row').getAttribute('aria-label'), '加入 B3，休闲，指挥官，BO1，主办：Y1fel，已入座 3/4，25 分钟计时，剩余 1 个座位，1 次免费调度');
  assert.equal(doc.querySelector('#message').textContent, 'Cancel');
});
