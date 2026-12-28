import test from 'node:test';
import assert from 'node:assert/strict';
import {
  directNameTextNode,
  extractImageName,
  extractVisibleName,
  knownNameInLabel,
  nameFromSurface,
} from '../src/cards/extract.js';
import { makeDom } from './helpers.js';

test('image names come from non-empty alt text', () => {
  const { window } = makeDom('<img id="a" alt="Lightning Bolt" src="https://endstep.cc/api/cards/image?name=Other"><img id="b" alt="">');
  assert.equal(extractImageName(window.document.querySelector('#a'), window.location.href), 'Lightning Bolt');
});

test('an explicitly empty alt never reveals a hidden card through its image URL', () => {
  const { window } = makeDom('<img id="hidden" alt="" src="/api/cards/image?name=Lightning+Bolt&_v=2">');
  assert.equal(extractImageName(window.document.querySelector('#hidden'), window.location.href), null);
});

test('when alt is absent, an endstep card-image URL is used, but other image hosts are not', () => {
  const { window } = makeDom(`
    <img id="a" src="/api/cards/image?name=Ancestral+Katana&_v=2">
    <img id="b" src="https://example.com/image?name=Lightning+Bolt">
  `);
  assert.equal(
    extractImageName(window.document.querySelector('#a'), window.location.href),
    'Ancestral Katana',
  );
  assert.equal(extractImageName(window.document.querySelector('#b'), window.location.href), null);
});

test('knownNameInLabel requires a word boundary and picks the longest known name', () => {
  const names = ['Lightning Bolt', 'Lightning Bolt // Something Else'];
  assert.equal(knownNameInLabel('Lightning Bolt, tapped', ['Lightning Bolt']), 'Lightning Bolt');
  assert.equal(knownNameInLabel('Lightning Bolter', ['Lightning Bolt']), null);
  assert.equal(
    knownNameInLabel('Lightning Bolt // Something Else — held by You', names),
    'Lightning Bolt // Something Else',
  );
});

test('directNameTextNode accepts a name plus an empty icon, but rejects nested text', () => {
  const { window } = makeDom(`
    <button id="a" class="gl-card-name"><span></span> Lightning Bolt </button>
    <button id="b" class="gl-card-name"><span>x</span> Lightning Bolt</button>
    <button id="c" class="gl-card-name">Lightning Bolt</button>
  `);
  const doc = window.document;
  assert.equal(directNameTextNode(doc.querySelector('#a')).nodeValue, ' Lightning Bolt ');
  assert.equal(directNameTextNode(doc.querySelector('#b')), null);
  assert.equal(directNameTextNode(doc.querySelector('#c')).nodeValue, 'Lightning Bolt');
});

test('surface extraction handles card roots, images and dedicated name elements', () => {
  const { window } = makeDom(`
    <div id="root" data-card-id="abc" aria-label="Lightning Bolt, tapped">
      <img data-testid="card-img" alt="Lightning Bolt">
    </div>
    <div id="noimg" data-card-id="def" aria-label="Lightning Bolt (tapped)"></div>
    <button id="name" class="gl-card-name">Opt</button>
  `);
  const doc = window.document;
  assert.equal(nameFromSurface(doc.querySelector('#root'), window.location.href, []), 'Lightning Bolt');
  assert.equal(nameFromSurface(doc.querySelector('#noimg'), window.location.href, ['Lightning Bolt']), 'Lightning Bolt');
  assert.equal(nameFromSurface(doc.querySelector('#name'), window.location.href, []), 'Opt');
  assert.equal(extractVisibleName(doc.querySelector('#name')), 'Opt');
});
