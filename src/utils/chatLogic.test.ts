import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQrPayload,
  categorizeFile,
  clampPayloadString,
  classifyDirectoryQuery,
  computeExpirationIso,
  formatBytes,
  formatCodeSpaced,
  formatDuration,
  formatMessageDateLabel,
  generateUniqueCode,
  getAlbumGridLayout,
  getConversationId,
  getDetailedMessageTickStatus,
  getDisplayName,
  getLastMessageTickStatus,
  getMessageTickStatus,
  getNextSearchMatchIndex,
  getSearchMatchMessageIds,
  groupStatusesByAuthor,
  isExpiredTimestamp,
  isPlaceholderPresetAvatar,
  isValidEmailFormat,
  isValidUniqueCode,
  mergePeerProfilesMap,
  messageMatchesInChatFilter,
  normalizeCodeInput,
  normalizeUsername,
  parseQrPayload,
  partitionPendingAttachments,
  resolveInitialConversationStatus,
  sanitizeAvatarUrl,
  searchAndRankDirectoryEntries,
  strictSearchDirectoryEntries,
  validateBatchFiles,
  validateNickname,
  validateUsername,
} from './chatLogic';

test('generateUniqueCode always produces a valid 10-digit string preserving leading zeros', () => {
  const zeroPrefixed = generateUniqueCode(() => 0);
  assert.equal(zeroPrefixed, '0000000000');
  assert.equal(zeroPrefixed.length, 10);
  assert.equal(isValidUniqueCode(zeroPrefixed), true);

  for (let i = 0; i < 50; i += 1) {
    const code = generateUniqueCode();
    assert.equal(code.length, 10);
    assert.equal(isValidUniqueCode(code), true);
  }
});

test('normalizeCodeInput strips non-digits and preserves leading zeros', () => {
  assert.equal(normalizeCodeInput('048-291-0384'), '0482910384');
  assert.equal(normalizeCodeInput('abc012345678912'), '0123456789');
  assert.equal(formatCodeSpaced('0482910384'), '048-291-0384');
});

test('isValidUniqueCode rejects malformed codes and accepts leading zeros', () => {
  assert.equal(isValidUniqueCode('123456789'), false);
  assert.equal(isValidUniqueCode('12345678901'), false);
  assert.equal(isValidUniqueCode('12345abcde'), false);
  assert.equal(isValidUniqueCode('0123456789'), true);
});

test('username & email validation enforce constraints cleanly', () => {
  assert.equal(normalizeUsername(' @Aarav_Dev! '), 'aarav_dev');
  assert.equal(validateUsername('aarav_01'), null);
  assert.ok(validateUsername('ab'));
  assert.equal(isValidEmailFormat('guest@example.com'), true);
  assert.equal(isValidEmailFormat('not-an-email'), false);
});

test('QR payload build and parse roundtrip preserves leading zeros', () => {
  const payload = buildQrPayload('0048291038', 'Rohan');
  assert.equal(parseQrPayload(payload), '0048291038');
  assert.equal(parseQrPayload('https://example.com/?code=0123456789'), '0123456789');
  assert.equal(parseQrPayload('012-345-6789'), '0123456789');
  assert.equal(parseQrPayload('invalid'), null);
});

test('disappearing expiration computation and expiration detection', () => {
  const base = 1_700_000_000_000;
  const iso = computeExpirationIso(24, base);
  assert.ok(iso);
  assert.equal(isExpiredTimestamp(iso, base + 1000), false);
  assert.equal(isExpiredTimestamp(iso, base + 25 * 3600 * 1000), true);
  assert.equal(computeExpirationIso(0, base), undefined);
});

test('getConversationId is deterministic regardless of argument order', () => {
  assert.equal(getConversationId('user_b', 'user_a'), 'user_a_user_b');
  assert.equal(getConversationId('user_a', 'user_b'), 'user_a_user_b');
  assert.throws(() => getConversationId('user_a', 'user_a'));
});

test('resolveInitialConversationStatus routes public directly and private via request', () => {
  assert.equal(resolveInitialConversationStatus('public'), 'active');
  assert.equal(resolveInitialConversationStatus('private'), 'pending');
});

test('categorizeFile handles all major file types', () => {
  assert.equal(categorizeFile('image/png', 'photo.png'), 'image');
  assert.equal(categorizeFile('video/mp4', 'clip.mp4'), 'video');
  assert.equal(categorizeFile('audio/mpeg', 'voice.mp3'), 'audio');
  assert.equal(categorizeFile('application/pdf', 'invoice.pdf'), 'pdf');
  assert.equal(categorizeFile('application/zip', 'archive.zip'), 'archive');
  assert.equal(categorizeFile('text/plain', 'index.ts'), 'code');
  assert.equal(
    categorizeFile(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'spec.docx',
    ),
    'document',
  );
  assert.equal(categorizeFile('application/octet-stream', 'firmware.bin'), 'other');
});

test('formatBytes and formatDuration render readable tabular strings', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB');
  assert.equal(formatDuration(5), '00:05');
  assert.equal(formatDuration(125), '02:05');
  assert.equal(formatDuration(3665), '01:01:05');
});

test('validateNickname and clampPayloadString enforce blueprint limits', () => {
  assert.ok(validateNickname('A'));
  assert.ok(validateNickname('x'.repeat(33)));
  assert.equal(validateNickname('Aarav'), null);
  assert.equal(clampPayloadString('  hello world  ', 5), 'hello');
});

test('in-chat filtering and search navigation cycle matches predictably', () => {
  const sampleMsgs = [
    { id: 'm1', type: 'text', text: 'Check https://relay.app for docs', starredBy: ['u1'] },
    { id: 'm2', type: 'file', text: '', fileName: 'spec_sheet.pdf', starredBy: [] },
    { id: 'm3', type: 'text', text: 'Regular text about spec', deletedForEveryone: true },
    { id: 'm4', type: 'voice', text: '', starredBy: ['u1'] },
  ];

  assert.equal(messageMatchesInChatFilter(sampleMsgs[0], 'u1', 'links'), true);
  assert.equal(messageMatchesInChatFilter(sampleMsgs[1], 'u1', 'links'), false);
  assert.equal(messageMatchesInChatFilter(sampleMsgs[1], 'u1', 'media'), true);
  assert.equal(messageMatchesInChatFilter(sampleMsgs[3], 'u1', 'starred'), true);

  const hits = getSearchMatchMessageIds(sampleMsgs, 'spec');
  assert.deepEqual(hits, ['m2']);

  assert.equal(getNextSearchMatchIndex(-1, 3, 'next'), 0);
  assert.equal(getNextSearchMatchIndex(0, 3, 'prev'), 2);
  assert.equal(getNextSearchMatchIndex(2, 3, 'next'), 0);
  assert.equal(getNextSearchMatchIndex(0, 0, 'next'), -1);
});

test('groupStatusesByAuthor separates own, unviewed recent, and viewed stories while dropping expired ones', () => {
  const now = 1_700_000_000_000;
  const stories = [
    {
      id: 's1',
      uid: 'me',
      authorName: 'Me',
      type: 'text' as const,
      text: 'My status',
      privacy: 'everyone' as const,
      viewerIds: ['me'],
      reactions: {},
      createdAt: new Date(now - 5000).toISOString(),
      expiresAt: new Date(now + 60000).toISOString(),
    },
    {
      id: 's2',
      uid: 'peer_1',
      authorName: 'Peer One',
      type: 'text' as const,
      text: 'Unviewed story',
      privacy: 'everyone' as const,
      viewerIds: ['peer_1'],
      reactions: {},
      createdAt: new Date(now - 3000).toISOString(),
      expiresAt: new Date(now + 60000).toISOString(),
    },
    {
      id: 's3',
      uid: 'peer_2',
      authorName: 'Peer Two',
      type: 'text' as const,
      text: 'Viewed story',
      privacy: 'everyone' as const,
      viewerIds: ['peer_2', 'me'],
      reactions: {},
      createdAt: new Date(now - 2000).toISOString(),
      expiresAt: new Date(now + 60000).toISOString(),
    },
    {
      id: 's4',
      uid: 'peer_3',
      authorName: 'Expired',
      type: 'text' as const,
      text: 'Expired',
      privacy: 'everyone' as const,
      viewerIds: [],
      reactions: {},
      createdAt: new Date(now - 90000).toISOString(),
      expiresAt: new Date(now - 1000).toISOString(),
    },
  ];

  const grouped = groupStatusesByAuthor(stories, 'me', now);
  assert.equal(grouped.ownGroup?.stories.length, 1);
  assert.equal(grouped.recentGroups.length, 1);
  assert.equal(grouped.recentGroups[0].uid, 'peer_1');
  assert.equal(grouped.viewedGroups.length, 1);
  assert.equal(grouped.viewedGroups[0].uid, 'peer_2');
});

test('searchAndRankDirectoryEntries matches partial spaced codes, @usernames, and nicknames while excluding self/suspended', () => {
  const sample = [
    {
      uid: 'u1',
      code: '7714045883',
      nickname: 'Siddharth Verma',
      username: 'sid_v',
      avatarUrl: '',
      privacy: 'public' as const,
      bio: 'Hello',
    },
    {
      uid: 'u2',
      code: '0482910384',
      nickname: 'Ananya Kapoor',
      username: 'ananya_k',
      avatarUrl: '',
      privacy: 'private' as const,
    },
    {
      uid: 'u3',
      code: '1676301964',
      nickname: 'Supa Tester',
      username: 'supa_test',
      avatarUrl: '',
      privacy: 'public' as const,
      suspended: true,
    },
    {
      uid: 'me',
      code: '9999999999',
      nickname: 'My Account',
      username: 'me_user',
      avatarUrl: '',
      privacy: 'public' as const,
    },
  ];

  // Empty query returns active non-self entries
  const all = searchAndRankDirectoryEntries(sample, '', 'me');
  assert.deepEqual(
    all.map((u) => u.uid),
    ['u1', 'u2'],
  );

  // Hyphenated/spaced partial code search
  const byPartialCode = searchAndRankDirectoryEntries(sample, '048-291', 'me');
  assert.equal(byPartialCode.length, 1);
  assert.equal(byPartialCode[0].uid, 'u2');

  // @username partial prefix search
  const byUsername = searchAndRankDirectoryEntries(sample, '@sid', 'me');
  assert.equal(byUsername.length, 1);
  assert.equal(byUsername[0].uid, 'u1');

  // Exact match ranks above substring match
  const exactFirst = searchAndRankDirectoryEntries(
    [
      { uid: 'sub', code: '1234567890', nickname: 'Super Dev', username: 'dev_ananya', avatarUrl: '', privacy: 'public' as const },
      { uid: 'exact', code: '7391048261', nickname: 'Ananya', username: 'ananya', avatarUrl: '', privacy: 'public' as const },
    ],
    '@ananya',
    'me',
  );
  assert.equal(exactFirst[0].uid, 'exact');
});

test('getMessageTickStatus and getLastMessageTickStatus show 1 tick until another user reads', () => {
  assert.equal(getMessageTickStatus(undefined, 'me'), 'sent');
  assert.equal(getMessageTickStatus(['me'], 'me'), 'sent');
  assert.equal(getMessageTickStatus(['me', 'peer_1'], 'me'), 'read');

  assert.equal(getLastMessageTickStatus(['me'], 'peer_1', 'me'), 'none');
  assert.equal(getLastMessageTickStatus(['me'], 'me', 'me'), 'sent');
  assert.equal(getLastMessageTickStatus(['me', 'peer_1'], 'me', 'me'), 'read');
});

test('validateBatchFiles filters oversized files while preserving valid batch indices', () => {
  const res = validateBatchFiles(
    [
      { name: 'photo1.jpg', size: 1024 },
      { name: 'huge.zip', size: 60 * 1024 * 1024 },
      { name: 'video1.mp4', size: 5 * 1024 * 1024 },
    ],
    50 * 1024 * 1024,
  );
  assert.deepEqual(res.acceptedIndices, [0, 2]);
  assert.deepEqual(res.rejectedNames, ['huge.zip']);
});

test('classifyDirectoryQuery and strictSearchDirectoryEntries suppress partial numeric code suggestions until 10 digits', () => {
  assert.equal(classifyDirectoryQuery('').mode, 'empty');
  assert.equal(classifyDirectoryQuery('0482').mode, 'partial_code');
  assert.equal(classifyDirectoryQuery('048-291-03').mode, 'partial_code');
  assert.equal(classifyDirectoryQuery('048-291-0384').mode, 'full_code');
  assert.equal(classifyDirectoryQuery('@ananya').mode, 'text');
  assert.equal(classifyDirectoryQuery('Ananya').mode, 'text');

  const sample = [
    {
      uid: 'u1',
      code: '0482910384',
      nickname: 'Ananya Kapoor',
      username: 'ananya_k',
      avatarUrl: '',
      privacy: 'public' as const,
    },
    {
      uid: 'u2',
      code: '7714045883',
      nickname: 'Siddharth Verma',
      username: 'sid_v',
      avatarUrl: '',
      privacy: 'public' as const,
    },
  ];

  // Partial code -> zero suggestions
  assert.deepEqual(strictSearchDirectoryEntries(sample, '0482', 'me'), []);
  assert.deepEqual(strictSearchDirectoryEntries(sample, '048-291', 'me'), []);

  // Exact 10-digit code -> direct exact profile match
  const exact = strictSearchDirectoryEntries(sample, '0482910384', 'me');
  assert.equal(exact.length, 1);
  assert.equal(exact[0].uid, 'u1');

  // Partial @username / name -> live suggestions
  const byUser = strictSearchDirectoryEntries(sample, '@anan', 'me');
  assert.equal(byUser.length, 1);
  assert.equal(byUser[0].uid, 'u1');
});

test('sanitizeAvatarUrl preserves larger base64 data:image URIs while blocking unsafe URIs', () => {
  const bigBase64 = `data:image/jpeg;base64,${'A'.repeat(12000)}`;
  assert.equal(sanitizeAvatarUrl(bigBase64), bigBase64);
  assert.equal(sanitizeAvatarUrl('/api/storage/file/12345'), '/api/storage/file/12345');
  assert.equal(sanitizeAvatarUrl('https://cdn.example.com/pic.jpg'), 'https://cdn.example.com/pic.jpg');
  assert.equal(sanitizeAvatarUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeAvatarUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(sanitizeAvatarUrl('data:image/svg+xml;base64,PHN2Zz4='), '');
});

test('formatMessageDateLabel formats Today, Yesterday, and calendar dates cleanly', () => {
  const now = new Date(2026, 11, 7, 15, 30, 0).getTime();
  const todayIso = new Date(2026, 11, 7, 9, 0, 0).toISOString();
  const yesterdayIso = new Date(2026, 11, 6, 22, 15, 0).toISOString();
  const olderIso = new Date(2026, 10, 20, 12, 0, 0).toISOString();

  assert.equal(formatMessageDateLabel(todayIso, now), 'Today');
  assert.equal(formatMessageDateLabel(yesterdayIso, now), 'Yesterday');
  assert.equal(formatMessageDateLabel(olderIso, now), 'Nov 20, 2026');
});

test('getDisplayName always prioritizes display nickname over @username and 10-digit code', () => {
  assert.equal(
    getDisplayName({ nickname: 'Ayan Khan', username: 'ayan2696', uniqueCode: '0598957242' }),
    'Ayan Khan',
  );
  assert.equal(
    getDisplayName({ nickname: '', username: 'ayan2696', uniqueCode: '0598957242' }),
    '@ayan2696',
  );
  assert.equal(
    getDisplayName({ nickname: '  ', username: '', uniqueCode: '7714045883' }),
    '771-404-5883',
  );
  assert.equal(getDisplayName(null, 'Fallback Name'), 'Fallback Name');
});

test('getDetailedMessageTickStatus separates sending, failed, sent (1 tick), and read (blue 2 ticks)', () => {
  assert.equal(
    getDetailedMessageTickStatus({ localStatus: 'sending', readBy: ['me'] }, 'me'),
    'sending',
  );
  assert.equal(
    getDetailedMessageTickStatus({ localStatus: 'failed', readBy: [] }, 'me'),
    'failed',
  );
  assert.equal(
    getDetailedMessageTickStatus({ readBy: ['me'] }, 'me'),
    'sent',
  );
  assert.equal(
    getDetailedMessageTickStatus({ readBy: ['me', 'peer_1'] }, 'me'),
    'read',
  );
});

test('classifyDirectoryQuery and strictSearchDirectoryEntries handle unicode dashes, invisible chars, and hyphenated codes', () => {
  assert.equal(classifyDirectoryQuery('\u200E048–291–0384\u200F').mode, 'full_code');
  assert.equal(classifyDirectoryQuery('(048) 291.0384').digits, '0482910384');
  assert.equal(classifyDirectoryQuery('048–291–03').mode, 'partial_code');

  const sample = [
    {
      uid: 'u_zero',
      code: '048-291-0384',
      nickname: 'Zoya Ali',
      username: 'zoya_a',
      avatarUrl: '/api/storage/file/zoya_1',
      privacy: 'public' as const,
    },
  ];
  assert.deepEqual(strictSearchDirectoryEntries(sample, '048–291–03', 'me'), []);
  const hits = strictSearchDirectoryEntries(sample, '\u200E048–291–0384', 'me');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].uid, 'u_zero');
});

test('sanitizeAvatarUrl accepts up to 512KB base64 images and mergePeerProfilesMap preserves real uploaded avatars', () => {
  const mediumBase64 = `data:image/jpeg;base64,${'B'.repeat(120000)}`;
  assert.equal(sanitizeAvatarUrl(mediumBase64), mediumBase64);
  assert.equal(isPlaceholderPresetAvatar('/src/assets/images/avatar_preset_one_1796391601551.jpg'), true);
  assert.equal(isPlaceholderPresetAvatar('/api/storage/file/real_photo_1'), false);

  const initial = {
    u1: {
      uid: 'u1',
      nickname: 'Rohan',
      avatarUrl: '/api/storage/file/rohan_custom',
      uniqueCode: '0482910384',
      privacy: 'public' as const,
      bio: 'Old bio',
    },
  };
  const merged = mergePeerProfilesMap(initial, {
    u1: {
      uid: 'u1',
      nickname: 'Rohan Verma',
      avatarUrl: '/src/assets/images/avatar_preset_one_1796391601551.jpg',
      uniqueCode: '0482910384',
      privacy: 'public' as const,
      bio: 'Updated bio',
    },
    u2: {
      uid: 'u2',
      nickname: 'Neha',
      avatarUrl: '/api/storage/file/neha_custom',
      uniqueCode: '7714045883',
      privacy: 'private' as const,
      bio: '',
    },
  });
  assert.equal(merged.u1.nickname, 'Rohan Verma');
  assert.equal(merged.u1.avatarUrl, '/api/storage/file/rohan_custom');
  assert.equal(merged.u2.avatarUrl, '/api/storage/file/neha_custom');
});

test('partitionPendingAttachments combines 2+ images into one album and keeps videos/docs separate', () => {
  const mixed = [
    { id: '1', category: 'image' },
    { id: '2', category: 'video' },
    { id: '3', category: 'image' },
    { id: '4', category: 'pdf' },
  ];
  const res = partitionPendingAttachments(mixed);
  assert.equal(res.imageAlbum?.length, 2);
  assert.deepEqual(
    res.imageAlbum?.map((x) => x.id),
    ['1', '3'],
  );
  assert.deepEqual(
    res.singleItems.map((x) => x.id),
    ['2', '4'],
  );

  // Single image stays individual
  const single = partitionPendingAttachments([{ id: '1', category: 'image' }]);
  assert.equal(single.imageAlbum, null);
  assert.equal(single.singleItems.length, 1);
});

test('getAlbumGridLayout shows 4 tiles for 7 images (3 clear + +4 overlay)', () => {
  assert.deepEqual(getAlbumGridLayout(2), { visibleCount: 2, overflowCount: 0, cols: 2 });
  assert.deepEqual(getAlbumGridLayout(4), { visibleCount: 4, overflowCount: 0, cols: 2 });
  assert.deepEqual(getAlbumGridLayout(5), { visibleCount: 4, overflowCount: 2, cols: 2 });
  assert.deepEqual(getAlbumGridLayout(7), { visibleCount: 4, overflowCount: 4, cols: 2 });
});
