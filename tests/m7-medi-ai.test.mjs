import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const text = await loadTypeScript(new URL('../src/features/medi-ai/chat-presentation.ts', import.meta.url));

test('Reply cards: lists keep their own markers, headings stay headings, HTML stays literal', () => {
  const blocks = text.messageBlocks('## Key points\n- First thing\n* Second\n1. Step one\n2) Step two\nPlain <b>text</b>');
  assert.deepEqual(blocks.map(b => [b.kind, b.marker ?? null, b.text]), [
    ['heading', null, 'Key points'], ['list', '•', 'First thing'], ['list', '•', 'Second'],
    ['list', '1.', 'Step one'], ['list', '2.', 'Step two'], ['paragraph', null, 'Plain <b>text</b>']]);
});
test('Every Medi AI reply shows the "General information, not a diagnosis" footer and a copy action', () => {
  assert.equal(text.ANSWER_FOOTER, 'General information, not a diagnosis.');
  const bubble = read('src/features/medi-ai/message-bubble.tsx');
  assert.match(bubble, /\{!!assistant && <View style=\{s\.disclaimer\}>/); assert.match(bubble, /\{tr\(ANSWER_FOOTER\)\}/);
  assert.match(bubble, /accessibilityLabel=\{copyStatus === 'Copied' \? tr\('Copied'\) : tr\('Copy response'\)\}/);
});
test('Follow-up chips are generic, never diagnostic, and only fill an empty draft (nothing is sent)', () => {
  assert.ok(text.FOLLOW_UPS.length >= 2 && text.FOLLOW_UPS.length <= 3);
  for (const f of text.FOLLOW_UPS) assert.doesNotMatch(f.label + ' ' + f.text, /diagnos|do I have|condition|disease|treat|medicat|dose|cure/i);
  const screen = read('src/features/medi-ai/chat-screen.tsx');
  assert.match(screen, /onPress=\{\(\) => chat\.draft\(tr\(f\.text\)\)\}/);
  assert.match(screen, /const followUps = last\?\.role === 'assistant' && !state\.busy && !state\.processing && !state\.error && !state\.recovery && !state\.draft\.trim\(\)/);
});
test('Waiting uses the loop motif; the reveal is visual only, capped, and off with Reduce Motion', () => {
  const bubble = read('src/features/medi-ai/message-bubble.tsx');
  assert.match(bubble, /export function AIProcessing\(\) \{[\s\S]*<LoopLoader size=\{34\} \/>/); assert.doesNotMatch(bubble, /ProcessingDots/);
  assert.match(bubble, /if \(!animate\) return <>\{children\}<\/>;/); assert.match(bubble, /animate=\{arriving && animate\}/);
  assert.doesNotMatch(bubble, /setInterval|slice\(0, *[a-z]+\)|typewriter/i, 'no fake typing of the text');
  assert.equal(text.revealDelay(0), 0); assert.equal(text.revealDelay(3), 210); assert.equal(text.revealDelay(50), 560);
  for (const f of ['src/features/medi-ai/message-bubble.tsx', 'src/features/medi-ai/chat-screen.tsx', 'src/features/medi-ai/chat-presentation.ts'])
    assert.doesNotMatch(read(f), /violet|purple|sparkle|✨|wand/i, f);
});
