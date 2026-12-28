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

test('deck library action menus, sort menus and move menus are localized', () => {
  const { dom } = boot(`
    <div class="es-lib">
      <button class="es-lib-dots" aria-label="More for My Deck"></button>
      <button id="change-cover">Change cover</button>
      <button id="rename">Rename</button>
      <button id="move-to">Move to…</button>
      <button id="move-up">Move up</button>
      <button id="move-down">Move down</button>
      <button id="set-format">Set format…</button>
      <button id="clear-format">No format</button>
      <span id="clear-format-sub">Clear the format tag</span>
      <button id="duplicate">Duplicate</button>
      <button id="export">Export</button>
      <span id="export-sub">Copy the list, or download it</span>
      <button id="delete-cube">Delete cube</button>
      <button id="delete-folder">Delete folder</button>
      <button id="show-issues">Show the issues</button>
      <span id="not-legal">Not legal in Modern · 2 issues</span>
      <span id="one-issue">1 issue</span>
      <span id="not-legal-one">Not legal in Modern · 1 issue</span>
      <button id="new-folder-inside">New folder inside</button>
      <input id="folder-name" placeholder="Folder name">
      <button id="top-level">Top level</button>
      <button id="not-in-folder">Not in a folder</button>
      <span id="from-cube-cobra">From Cube Cobra</span>
      <button id="sort">Sort</button>
      <button id="view-and-sort">View and sort</button>
      <button id="one-list">One list</button>
      <button id="your-order">Your order</button>
      <button id="most-cards">Most cards</button>
      <button id="open-all">Open all folders</button>
      <button id="close-all">Close all folders</button>
      <span id="drag-reorder">Drag to reorder inside a folder</span>
      <span id="list-sub">Every deck, its folder named on each</span>
      <span id="cube-list-sub">Every cube, its folder named on each</span>
      <button id="new-deck-here">New deck here</button>
      <button id="new-cube-here">New cube here</button>
      <button id="import-sub">Import</button>
      <span id="import-sub-note">A list, or a Moxfield, Archidekt, MTGGoldfish or TappedOut link</span>
      <button id="show-more-in">Show 3 more in Folder</button>
      <button id="show-more">Show 3 more</button>
      <button id="show-fewer">Show fewer</button>
    </div>
  `);
  const doc = dom.window.document;
  assert.equal(doc.querySelector('.es-lib-dots').getAttribute('aria-label'), 'My Deck 的更多操作');
  assert.equal(doc.querySelector('#change-cover').textContent, '更换封面');
  assert.equal(doc.querySelector('#rename').textContent, '重命名');
  assert.equal(doc.querySelector('#move-to').textContent, '移动到…');
  assert.equal(doc.querySelector('#move-up').textContent, '上移');
  assert.equal(doc.querySelector('#move-down').textContent, '下移');
  assert.equal(doc.querySelector('#set-format').textContent, '设置赛制…');
  assert.equal(doc.querySelector('#clear-format').textContent, '无赛制');
  assert.equal(doc.querySelector('#clear-format-sub').textContent, '清除赛制标签');
  assert.equal(doc.querySelector('#duplicate').textContent, '创建副本');
  assert.equal(doc.querySelector('#export').textContent, '导出');
  assert.equal(doc.querySelector('#export-sub').textContent, '复制牌表或下载');
  assert.equal(doc.querySelector('#delete-cube').textContent, '删除 Cube');
  assert.equal(doc.querySelector('#delete-folder').textContent, '删除文件夹');
  assert.equal(doc.querySelector('#show-issues').textContent, '查看问题');
  assert.equal(doc.querySelector('#not-legal').textContent, '在摩登中不合法 · 2 个问题');
  assert.equal(doc.querySelector('#one-issue').textContent, '1 个问题');
  assert.equal(doc.querySelector('#not-legal-one').textContent, '在摩登中不合法 · 1 个问题');
  assert.equal(doc.querySelector('#new-folder-inside').textContent, '在此新建文件夹');
  assert.equal(doc.querySelector('#folder-name').getAttribute('placeholder'), '文件夹名称');
  assert.equal(doc.querySelector('#top-level').textContent, '顶层');
  assert.equal(doc.querySelector('#not-in-folder').textContent, '不在文件夹中');
  assert.equal(doc.querySelector('#from-cube-cobra').textContent, '来自 Cube Cobra');
  assert.equal(doc.querySelector('#sort').textContent, '排序');
  assert.equal(doc.querySelector('#view-and-sort').textContent, '查看与排序');
  assert.equal(doc.querySelector('#one-list').textContent, '单列表');
  assert.equal(doc.querySelector('#your-order').textContent, '自定义顺序');
  assert.equal(doc.querySelector('#most-cards').textContent, '牌数最多');
  assert.equal(doc.querySelector('#open-all').textContent, '展开所有文件夹');
  assert.equal(doc.querySelector('#close-all').textContent, '收起所有文件夹');
  assert.equal(doc.querySelector('#drag-reorder').textContent, '拖动以在文件夹内重新排序');
  assert.equal(doc.querySelector('#list-sub').textContent, '每个套牌名称后标出所属文件夹');
  assert.equal(doc.querySelector('#cube-list-sub').textContent, '每个 Cube 名称后标出所属文件夹');
  assert.equal(doc.querySelector('#new-deck-here').textContent, '在此新建套牌');
  assert.equal(doc.querySelector('#new-cube-here').textContent, '在此新建 Cube');
  assert.equal(doc.querySelector('#import-sub-note').textContent, '粘贴牌表，或 Moxfield、Archidekt、MTGGoldfish、TappedOut 链接');
});

test('cover picker, import/export dialogs and editor actions are localized', () => {
  const { dom } = boot(`
    <div class="es-ov">
      <h2>Change cover</h2>
      <div>Automatic</div>
      <span>Current</span>
      <span>Its first card that is not a land</span>
      <span>Reading the cards…</span>
      <p>No cards yet. Add some, and any of them can be the cover.</p>
      <p>No card matches “Foo”.</p>
      <button>Import and replace</button>
      <span>Importing…</span>
      <input placeholder="Cube Cobra link or id">
      <span>Like cubecobra.com/cube/overview/vintagecube, or just vintagecube.</span>
      <span>It replaces the 1,000 cards in this cube.</span>
      <span>Cube Cobra could not be read.</span>
      <button>Import a deck</button>
      <span>It opens once it is read.</span>
      <span>Reading…</span>
      <span>The list</span>
      <span>This deck has no cards yet.</span>
      <span>This cube has no cards yet.</span>
      <span>Reading the list…</span>
      <span>Copied.</span>
      <span>Could not copy. Select the list and copy it.</span>
      <span>Could not download. Select the list and copy it.</span>
      <span>Export My Deck</span>
      <span>Export the cube</span>
      <span>Copy or download it as a card list.</span>
      <div class="es-dk-form">
        <label>From</label>
        <span>A list</span>
        <span>A link</span>
        <label>The deck's link</label>
        <span>One card per line. A “Sideboard” line starts the sideboard; MTGA and MTGO exports work as they are.</span>
        <span>From Moxfield, Archidekt, TappedOut, MTGTop8, MTGGoldfish and Deckstats.</span>
        <span>One card per line, like “4 Lightning Bolt”. A line saying “Sideboard” starts the sideboard.</span>
        <span>One card per line, like “1 Lightning Bolt”.</span>
        <span>Paste the list instead</span>
        <span>Nothing here reads as a card list: one card per line, like “4 Lightning Bolt”.</span>
        <span>The My Deck deck came through empty.</span>
      </div>
      <span>Plain text</span>
      <span>Card names with printings and section headers — reads back into Endstep, Moxfield, and Archidekt.</span>
      <span>MTG Arena format: Deck / Sideboard headers and (SET) collector printings.</span>
      <span>Magic Online text: names only, sideboard after a blank line. Carries no printings, and re-importing it into Endstep folds the sideboard into the maindeck.</span>
      <button>Use as cover art</button>
      <button>Change printing…</button>
      <button>Use this printing in new decks</button>
      <button>Stop preferring a printing</button>
      <button>Prefer printing</button>
      <button>No preference</button>
      <button>Not companion</button>
      <button>Paste from the clipboard</button>
      <span>Replaces the list (it asks first)</span>
      <button>Paste a list…</button>
      <button>Edit as text…</button>
      <button>Import from Cube Cobra…</button>
      <button>Import from a link…</button>
      <span>Moxfield, Archidekt, MTGGoldfish, TappedOut…</span>
      <button>Export…</button>
      <button>Fix</button>
      <span>Copies</span>
    </div>
    <div class="es-dk">
      <span>Replaces the 1,000 cards in this cube</span>
      <span>Fills this cube</span>
      <span>It replaces this deck's list (it asks first).</span>
      <span>It fills this deck.</span>
      <span>Move 1 to the sideboard</span>
      <span>Move all 3 to the main deck</span>
      <span>Move 1 to side</span>
      <span>All 3 to main</span>
      <span>Remove from the cube</span>
      <span>Remove all 3 from the cube</span>
      <span>Remove all 3</span>
      <span>3 in the sideboard</span>
      <span>3 in the main deck</span>
      <span>3 in the cube</span>
    </div>
  `);
  const doc = dom.window.document;
  assert.equal(doc.querySelector('h2').textContent, '更换封面');
  assert.equal(doc.querySelector('.es-ov').textContent.includes('自动'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('第一张非地牌'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('还没有卡牌。先添加一些牌，任意一张都可以用作封面。'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('没有匹配“Foo”的卡牌。'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('导入并替换'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('正在导入…'), true);
  assert.equal(
    doc.querySelector('input[placeholder="Cube Cobra 链接或 ID"]') !== null,
    true,
  );
  assert.equal(doc.querySelector('.es-ov').textContent.includes('例如 cubecobra.com/cube/overview/vintagecube，或仅填写 vintagecube。'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('这会替换此 Cube 中的 1,000 张牌。'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('无法读取 Cube Cobra。'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('导入套牌'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('读取完成后会自动打开。'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('正在读取…'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('此套牌还没有卡牌。'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('此 Cube 还没有卡牌。'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('正在读取牌表…'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('已复制。'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('无法复制。请选中牌表后复制。'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('无法下载。请选中牌表后复制。'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('导出 My Deck'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('导出 Cube'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('以牌表形式复制或下载。'), true);
  assert.equal(doc.querySelector('.es-dk-form').textContent.includes('来源'), true);
  assert.equal(doc.querySelector('.es-dk-form').textContent.includes('牌表'), true);
  assert.equal(doc.querySelector('.es-dk-form').textContent.includes('链接'), true);
  assert.equal(doc.querySelector('.es-dk-form').textContent.includes('套牌链接'), true);
  assert.equal(doc.querySelector('.es-dk-form').textContent.includes('每行一张牌，例如“4 Lightning Bolt”。'), true);
  assert.equal(doc.querySelector('.es-dk-form').textContent.includes('支持 Moxfield、Archidekt、TappedOut、MTGTop8、MTGGoldfish 和 Deckstats。'), true);
  assert.equal(doc.querySelector('.es-dk-form').textContent.includes('这里没有可识别的牌表：每行一张牌，例如“4 Lightning Bolt”。'), true);
  assert.equal(doc.querySelector('.es-dk-form').textContent.includes('读取到的 My Deck 套牌为空。'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('纯文本'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('包含牌名、印刷版本和分区标题，可重新导入 Endstep、Moxfield 和 Archidekt。'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('MTG Arena 格式：包含主牌/备牌标题，以及（系列）收集编号。'), true);
  assert.equal(doc.querySelector('.es-ov').textContent.includes('Magic Online 文本：仅牌名，备牌在空行之后。'), true);
  for (const expected of [
    '用作封面插画', '更改印刷版本…', '新套牌默认使用此印刷版本', '取消偏好印刷版本',
    '设为偏好印刷', '无偏好', '取消行侣', '从剪贴板粘贴', '将替换当前牌表（会先确认）',
    '粘贴牌表…', '以文本编辑…', '从 Cube Cobra 导入…', '从链接导入…',
    'Moxfield、Archidekt、MTGGoldfish、TappedOut…', '导出…', '修正', '张数',
    '替换此 Cube 中的 1,000 张牌', '填充此 Cube', '将替换此套牌的牌表（会先确认）。',
    '将填充此套牌。', '将 1 张移到备牌', '将全部 3 张移到主牌', '移 1 张到备牌',
    '全部 3 张到主牌', '从 Cube 中移除', '从 Cube 中移除全部 3 张', '全部移除 3 张',
    '3 张在备牌中', '3 张在主牌中', '3 张在 Cube 中',
  ]) {
    assert.equal(doc.body.textContent.includes(expected), true, expected);
  }
});

test('library empty, search, tally and feedback states are localized', () => {
  const { dom, engine } = boot(`
    <div class="es-lib">
      <p><b id="no-decks">No decks yet.</b> Start one, or import a list or a link.</p>
      <p><b>No decks yet. Start one, or import a list or a link.</b></p>
      <p>Your decks could not be loaded.</p>
      <p>Your cubes could not be loaded.</p>
      <p>Searching inside your decks…</p>
      <p>Searching inside your cubes…</p>
      <p>No deck or card matches “Foo”.</p>
      <p>No cube or card matches “Foo”.</p>
      <p>No deck is called “Foo”, and the search inside your decks did not answer. Try again in a moment.</p>
      <p>No cube is called “Foo”, and the search inside your cubes did not answer. Try again in a moment.</p>
      <p class="es-lib-tally"><b>1</b> of <b>9</b> matching</p>
      <p class="es-lib-tally"><b>1</b> of <b>9</b> decks</p>
      <ul>
        <li class="es-lib-more"><button>Show 3 more in My Folder</button></li>
        <li class="es-lib-more es-lib-empty-f" id="empty-deck-folder"><span>Empty. Drag a </span><span>deck</span><span> here, or</span><span> </span><button>start one</button><span>.</span></li>
        <li class="es-lib-more es-lib-empty-f" id="empty-cube-folder"><span>Empty. Drag a </span><span>cube</span><span> here, or</span><span> </span><button>start one</button><span>.</span></li>
      </ul>
      <span class="es-lib-sub">has <mark>foo</mark></span>
      <p class="es-lib-loading" id="search-cube"></p>
      <p class="es-lib-loading" id="search-deck"></p>
    </div>
    <div class="es-toast-m" id="toast-delete">Deleted My Deck.</div>
    <div class="es-toast-m" id="toast-duplicate">Duplicated My Deck.</div>
    <div class="es-toast-m" id="toast-rename">Renamed to New Name.</div>
    <div class="es-toast-m" id="toast-move">Moved My Deck to no folder.</div>
    <div class="es-toast-m" id="toast-folder">The folder could not be made.</div>
    <div class="es-toast-m" id="toast-error">The format of My Deck could not be set.</div>
    <div class="es-toast-m" id="toast-format">My Deck is now Modern.</div>
    <div class="es-toast-m" id="toast-noformat">My Deck has no format.</div>
  `);
  const doc = dom.window.document;
  assert.equal(doc.querySelector('#no-decks').textContent, '还没有套牌。');
  assert.equal(doc.body.textContent.includes('还没有套牌。可以新建套牌，也可以导入牌表或链接。'), true);
  assert.equal(doc.body.textContent.includes('无法加载你的套牌。'), true);
  assert.equal(doc.body.textContent.includes('无法加载你的 Cube。'), true);
  assert.equal(doc.body.textContent.includes('正在搜索你的套牌…'), true);
  assert.equal(doc.body.textContent.includes('正在搜索你的 Cube…'), true);
  assert.equal(doc.body.textContent.includes('没有匹配“Foo”的套牌或卡牌。'), true);
  assert.equal(doc.body.textContent.includes('没有匹配“Foo”的 Cube 或卡牌。'), true);
  assert.equal(doc.body.textContent.includes('没有名为“Foo”的套牌，且搜索你的套牌内容没有响应。请稍后重试。'), true);
  assert.equal(doc.body.textContent.includes('没有名为“Foo”的 Cube，且搜索你的 Cube 内容没有响应。请稍后重试。'), true);
  assert.equal(doc.querySelectorAll('.es-lib-tally')[0].textContent, '1 / 9 匹配项');
  assert.equal(doc.querySelectorAll('.es-lib-tally')[1].textContent, '1 / 9 套牌');
  assert.equal(doc.querySelector('.es-lib-more button').textContent, '在“My Folder”中再显示 3 个');
  assert.equal(doc.querySelector('.es-lib-sub').textContent, '包含 foo');
  assert.equal(doc.querySelector('#toast-delete').textContent, '已删除 My Deck。');
  assert.equal(doc.querySelector('#toast-duplicate').textContent, '已创建 My Deck 的副本。');
  assert.equal(doc.querySelector('#toast-rename').textContent, '已重命名为 New Name。');
  assert.equal(doc.querySelector('#toast-move').textContent, '已将 My Deck 移到 未分类。');
  assert.equal(doc.querySelector('#toast-folder').textContent, '无法创建文件夹。');
  assert.equal(doc.querySelector('#toast-error').textContent, '无法为 My Deck 设置赛制。');
  assert.equal(doc.querySelector('#toast-format').textContent, '已将 My Deck 的赛制设为摩登。');
  assert.equal(doc.querySelector('#toast-noformat').textContent, '已清除 My Deck 的赛制标签。');
  assert.equal(doc.querySelector('#empty-deck-folder').textContent, '文件夹为空。将套牌拖到这里，或 新建一个.');
  assert.equal(doc.querySelector('#empty-cube-folder').textContent, '文件夹为空。将 Cube 拖到这里，或 新建一个.');

  const searchCube = doc.querySelector('#search-cube');
  searchCube.append(
    doc.createTextNode('Searching inside your '),
    doc.createTextNode('cube'),
    doc.createTextNode('s…'),
  );
  const searchDeck = doc.querySelector('#search-deck');
  searchDeck.append(
    doc.createTextNode('Searching inside your '),
    doc.createTextNode('deck'),
    doc.createTextNode('s…'),
  );
  engine.scan(searchCube);
  engine.scan(searchDeck);
  engine.flush();
  assert.equal(searchCube.textContent, '正在搜索你的 Cube…');
  assert.equal(searchDeck.textContent, '正在搜索你的套牌…');
});

test('deck editor status, count and group labels are localized', () => {
  const { dom } = boot(`
    <div class="es-ed-page">
      <div class="es-ed-count"><b>60</b> cards</div>
      <div class="es-ed-cubemeta"><b>1</b> card</div>
      <span class="es-ed-legal">Legal in <span id="format">Modern</span></span>
      <span class="es-ed-legalbtn">Not legal · <span>2 issues</span></span>
      <span>Checking…</span>
      <span>Saving…</span>
      <span>Not saved</span>
      <span>Legality could not be checked.</span>
      <span>Made here</span>
      <span>Imported from Cube Cobra</span>
      <span>no longer in the sideboard</span>
      <b>This deck is empty.</b>
      <b>This cube is empty.</b>
      <span>Add cards with the search above, or bring in a whole list.</span>
      <button aria-label="Create custom stack before Cards that could not be resolved"></button>
    </div>
  `);
  const doc = dom.window.document;
  assert.equal(doc.querySelector('.es-ed-count').textContent, '60 张牌');
  assert.equal(doc.querySelector('.es-ed-cubemeta').textContent, '1 张牌');
  assert.equal(doc.querySelector('.es-ed-legal').textContent, '适用赛制：摩登');
  assert.equal(doc.querySelector('.es-ed-legalbtn').textContent, '不合法 · 2 个问题');
  for (const expected of [
    '正在检查…', '正在保存…', '未保存', '无法检查合法性。',
    '本地创建', '从 Cube Cobra 导入', '不在备牌中', '此套牌为空。', '此 Cube 为空。',
    '可以通过上方搜索添加卡牌，也可以导入整份牌表。',
  ]) {
    assert.equal(doc.body.textContent.includes(expected), true, expected);
  }
  assert.equal(
    doc.querySelector('button').getAttribute('aria-label'),
    '在无法解析的牌前创建自定义分组',
  );
});
