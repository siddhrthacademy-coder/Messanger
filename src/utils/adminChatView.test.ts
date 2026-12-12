import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterConversationsForPerspective,
  resolveActivePerspectiveUid,
  resolveAdminBubblePerspective,
  resolveAdminConversationHeader,
  resolveDefaultComposerSenderUid,
  type AdminConversationViewItem,
} from './adminChatView';
import type { ChatMessage } from '../types/chat';

const sampleConversations: AdminConversationViewItem[] = [
  {
    conversation: {
      conversationId: 'u1_u2',
      isGroup: false,
      participantIds: ['u1', 'u2'],
      requesterId: 'u1',
      recipientId: 'u2',
      status: 'active',
      lastMessageText: 'See you at 5',
      lastMessageType: 'text',
      lastMessageSenderId: 'u1',
      lastMessageReadBy: ['u1'],
      lastMessageAt: '2026-12-11T10:00:00.000Z',
    },
    participants: [
      {
        uid: 'u1',
        nickname: 'Aarav',
        username: 'aarav',
        uniqueCode: '1111111111',
        avatarUrl: '/a.png',
      },
      {
        uid: 'u2',
        nickname: 'Priya',
        username: 'priya',
        uniqueCode: '2222222222',
        avatarUrl: '/p.png',
      },
    ],
    messageCount: 3,
  },
  {
    conversation: {
      conversationId: 'grp_1',
      isGroup: true,
      groupName: 'Study Circle',
      participantIds: ['u2', 'u3'],
      requesterId: 'u2',
      recipientId: 'u2',
      status: 'active',
      lastMessageText: 'Notes uploaded',
      lastMessageType: 'text',
      lastMessageSenderId: 'u3',
      lastMessageAt: '2026-12-11T11:00:00.000Z',
    },
    participants: [
      {
        uid: 'u2',
        nickname: 'Priya',
        uniqueCode: '2222222222',
        avatarUrl: '/p.png',
      },
      {
        uid: 'u3',
        nickname: 'Kabir',
        uniqueCode: '3333333333',
        avatarUrl: '/k.png',
      },
    ],
    messageCount: 5,
  },
];

test('filterConversationsForPerspective isolates a target user chats and searches peer metadata', () => {
  const onlyU1 = filterConversationsForPerspective(sampleConversations, 'u1', '');
  assert.equal(onlyU1.length, 1);
  assert.equal(onlyU1[0].conversation.conversationId, 'u1_u2');

  const onlyU2Search = filterConversationsForPerspective(sampleConversations, 'u2', 'study');
  assert.equal(onlyU2Search.length, 1);
  assert.equal(onlyU2Search[0].conversation.conversationId, 'grp_1');

  // Searching own name while viewing as u2 does not match u1_u2 unless peer or message matches
  const searchSelf = filterConversationsForPerspective(sampleConversations, 'u2', 'aarav');
  assert.equal(searchSelf.length, 1);
  assert.equal(searchSelf[0].conversation.conversationId, 'u1_u2');
});

test('resolveAdminConversationHeader shows clean peer info in user perspective without ↔ admin markers', () => {
  const headerAsPriya = resolveAdminConversationHeader(sampleConversations[0], 'u2');
  assert.equal(headerAsPriya.title, 'Aarav');
  assert.equal(headerAsPriya.peerUid, 'u1');
  assert.equal(headerAsPriya.rightPerspectiveUid, 'u2');
  assert.equal(headerAsPriya.avatarUrl, '/a.png');
  assert.ok(!headerAsPriya.title.includes('↔'));

  const groupHeader = resolveAdminConversationHeader(sampleConversations[1], 'u2');
  assert.equal(groupHeader.title, 'Study Circle');
  assert.equal(groupHeader.subtitle, '2 members');
  assert.equal(groupHeader.isGroup, true);
});

test('resolveAdminBubblePerspective places active perspective messages on right with passive tick status and hides DM sender headers', () => {
  const msgFromU2: ChatMessage = {
    id: 'm1',
    senderId: 'u2',
    type: 'text',
    text: 'Hey!',
    readBy: ['u2'],
  };
  const msgFromU1: ChatMessage = {
    id: 'm2',
    senderId: 'u1',
    type: 'text',
    text: 'Hello',
    readBy: ['u1'],
  };
  const map = {
    u1: sampleConversations[0].participants[0],
    u2: sampleConversations[0].participants[1],
  };

  const ownBubble = resolveAdminBubblePerspective(msgFromU2, 'u2', false, map);
  assert.equal(ownBubble.isRightAligned, true);
  assert.equal(ownBubble.showSenderName, false);
  assert.equal(ownBubble.tickStatus, 'sent');

  const dmIncoming = resolveAdminBubblePerspective(msgFromU1, 'u2', false, map);
  assert.equal(dmIncoming.isRightAligned, false);
  assert.equal(dmIncoming.showSenderName, false);
  assert.equal(dmIncoming.tickStatus, null);

  const grpIncoming = resolveAdminBubblePerspective(msgFromU1, 'u2', true, map);
  assert.equal(grpIncoming.isRightAligned, false);
  assert.equal(grpIncoming.showSenderName, true);
});

test('resolveDefaultComposerSenderUid and resolveActivePerspectiveUid pick valid participant defaults', () => {
  assert.equal(resolveActivePerspectiveUid(sampleConversations[0], 'u2'), 'u2');
  assert.equal(resolveActivePerspectiveUid(sampleConversations[0], 'admin_1'), 'u1');
  assert.equal(
    resolveDefaultComposerSenderUid(sampleConversations[0], 'u2', 'admin_1'),
    'u2',
  );
  assert.equal(
    resolveDefaultComposerSenderUid(sampleConversations[0], '', 'admin_1'),
    'u1',
  );
});
