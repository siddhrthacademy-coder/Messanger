import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMarkdownWrap,
  isSafeHttpUrl,
  parseFormattedBlocks,
  parseInlineTokens,
  stripFormattingPreview,
} from './formatting';

test('isSafeHttpUrl blocks javascript and data URIs', () => {
  assert.equal(isSafeHttpUrl('https://example.com/file'), true);
  assert.equal(isSafeHttpUrl('http://localhost:3000'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
});

test('parseInlineTokens parses bold, italic, strike, code, and safe links', () => {
  const tokens = parseInlineTokens('Hello **world** *team* ~~old~~ `const x = 1` https://relay.chat');
  assert.equal(tokens.some((t) => t.type === 'bold'), true);
  assert.equal(tokens.some((t) => t.type === 'italic'), true);
  assert.equal(tokens.some((t) => t.type === 'strike'), true);
  assert.equal(tokens.some((t) => t.type === 'code' && t.value === 'const x = 1'), true);
  assert.equal(tokens.some((t) => t.type === 'link' && t.href === 'https://relay.chat'), true);
});

test('parseFormattedBlocks handles codeblocks, blockquotes, and bullet lists', () => {
  const input = [
    '> Important update',
    '',
    '- First item',
    '- Second item',
    '',
    '```ts',
    'const ok = true;',
    '```',
  ].join('\n');

  const blocks = parseFormattedBlocks(input);
  assert.equal(blocks.length, 3);
  assert.equal(blocks[0].type, 'blockquote');
  assert.equal(blocks[1].type, 'list');
  if (blocks[1].type === 'list') {
    assert.equal(blocks[1].items.length, 2);
  }
  assert.equal(blocks[2].type, 'codeblock');
  if (blocks[2].type === 'codeblock') {
    assert.equal(blocks[2].language, 'ts');
    assert.equal(blocks[2].code, 'const ok = true;');
  }
});

test('applyMarkdownWrap wraps selection or inserts placeholder cleanly', () => {
  const wrapped = applyMarkdownWrap('hello world', 6, 11, '**');
  assert.equal(wrapped.nextValue, 'hello **world**');
  assert.equal(wrapped.nextCursorStart, 8);
  assert.equal(wrapped.nextCursorEnd, 13);

  const empty = applyMarkdownWrap('hello ', 6, 6, '`', '`', 'code');
  assert.equal(empty.nextValue, 'hello `code`');
});

test('stripFormattingPreview removes markdown noise for sidebar previews', () => {
  assert.equal(
    stripFormattingPreview('**Hey** `team` ~~test~~ > quote'),
    'Hey team test > quote',
  );
  assert.equal(stripFormattingPreview('```js\nconsole.log(1)\n```'), '[code]');
});
