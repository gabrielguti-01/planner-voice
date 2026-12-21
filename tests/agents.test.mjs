// Tests for agents.js and jobs.js. Made-up messages and applications only. Run: node --test tests/agents.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import '../speech.js';

const require = createRequire(import.meta.url);
const A = require('../agents.js'), J = require('../jobs.js');
const msg = (kind, id, who, text, more = {}) => ({ kind, id, who, text, what: '', about: '', at: '2030-03-04 10:00', ...more });

test('a question gets the buttons that fit it', () => {
  assert.equal(A.answerKind('Should the lamp be blue?'), 'yesno');
  assert.equal(A.answerKind('What should the lamp be called?'), 'open');
  assert.equal(A.answerKind("Which lamp goes first? I'd put the blue one, because it's done."), 'suggest');
});

test('the first page shows one question at a time, and news only when nothing is asked', () => {
  const q = msg('question', 'M1', 'Dot', 'Blue?'), u = msg('update', 'M2', 'Codex', 'The lamp is on.');
  assert.match(A.topLine([u, q], 'a').text, /^Dot asks: Blue\?/);
  assert.match(A.topLine([u], 'a').text, /Codex/);
  assert.equal(A.topLine([], 'a'), null);
});

test('steps gone quiet are one card per agent, and dealing with it hides all of them', () => {
  const quiet = ['LAMP', 'DOOR'].map((id) => msg('quiet', id, 'Codex', '3 days without news', { about: id, what: `Fix the ${id.toLowerCase()}` }));
  const [card] = A.groups(quiet, 'b').ask;
  assert.equal(card.what, '2 steps');
  assert.deepEqual(A.lines.ask(card).map((l) => l.replace(/ \| .* \| /, ' | ')), ['to: Codex | about LAMP', 'to: Codex | about DOOR']);
  A.mark(card, 'b');
  assert.equal(A.groups(quiet, 'b').ask.length, 0);
});

test('a text can never break a line: no bars and no line breaks', () => {
  const l = A.lines.answer(msg('question', 'M9', 'Dot', 'Blue?'), 'yes | but\nonly the top');
  assert.equal(l.length, 1); assert.equal(l[0].split('|').length, 2); assert.ok(!l[0].includes('\n'));
});

test('applications: a line is written, a place already applied to is recognized, the list can be searched', () => {
  assert.equal(J.appliedLine({ company: 'Blue Lamp Co.', job: 'Clerk', via: 'a website', on: '2030-03-01', sent: 'résumé', kind: 'local' }, '2030-03-04'), 'applied: Blue Lamp Co. | job Clerk | via a website | on 2030-03-01 | sent résumé | kind local');
  assert.match(J.appliedLine({ company: 'Blue Lamp Co.', on: '' }, '2030-03-04'), /\| on unknown/);
  const list = [{ id: 'J1', company: 'Blue Lamp Co.', job: 'Clerk', applied: '2030-03-01', via: 'a website', status: 'waiting', log: [] }, { id: 'J2', company: 'Red Door', job: 'Painter', applied: '2030-02-01', status: 'no', log: [] }];
  assert.match(J.before(list, 'the blue lamp'), /^You applied here before: Blue Lamp Co\./);
  assert.equal(J.before(list, 'Green Roof'), '');
  assert.deepEqual(J.search(list, 'said no').map((j) => j.id), ['J2']);
  assert.deepEqual(J.search(list, 'lamp').map((j) => j.id), ['J1']);
  assert.deepEqual(J.search(list, '').map((j) => j.id), ['J1', 'J2']);
});
