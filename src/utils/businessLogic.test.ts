import test from 'node:test';
import assert from 'node:assert/strict';
import type { UserProfile, UserSettings } from '../types/chat';
import {
  defaultBusinessAutomation,
  defaultBusinessProfile,
  evaluateBusinessAutoReply,
  formatCatalogInquiryText,
  matchQuickReplies,
  sanitizeBusinessAutomation,
  sanitizeBusinessProfile,
} from './businessLogic';

function makeBusinessUser(): { profile: UserProfile; settings: UserSettings } {
  return {
    profile: {
      uid: 'biz_1',
      nickname: 'Siddharth Academy',
      avatarUrl: '',
      uniqueCode: '1234567890',
      privacy: 'public',
      bio: 'Online courses',
      businessProfile: {
        ...defaultBusinessProfile(),
        enabled: true,
        businessName: 'Siddharth Academy',
        category: 'Education & Coaching',
        awayMode: false,
      },
    },
    settings: {
      theme: 'light',
      accentColor: 'teal',
      chatWallpaper: 'clean',
      fontSize: 'md',
      notificationsEnabled: true,
      notificationSound: true,
      desktopNotifications: false,
      privacy: {
        lastSeenVisibility: 'everyone',
        onlineVisibility: 'everyone',
        photoVisibility: 'everyone',
        bioVisibility: 'everyone',
        readReceipts: true,
        allowFriendRequests: true,
      },
      businessTools: {
        ...defaultBusinessAutomation(),
        greetingEnabled: true,
        greetingMessage: 'Welcome to Siddharth Academy!',
        awayEnabled: false,
        awayMessage: 'We are closed right now.',
        quickReplies: [
          { id: '1', shortcut: 'fees', message: 'Monthly fee is ₹999.' },
          { id: '2', shortcut: 'hours', message: 'Open Mon–Sat, 9 AM to 7 PM.' },
        ],
      },
    },
  };
}

test('matchQuickReplies filters slash commands accurately and hides on plain text', () => {
  const { settings } = makeBusinessUser();
  const list = settings.businessTools?.quickReplies || [];

  assert.equal(matchQuickReplies('/', list).length, 2);
  assert.deepEqual(
    matchQuickReplies('/fe', list).map((q) => q.shortcut),
    ['fees'],
  );
  assert.equal(matchQuickReplies('/fees hello', list).length, 0);
  assert.equal(matchQuickReplies('hello', list).length, 0);
});

test('evaluateBusinessAutoReply fires greeting once on first customer message', () => {
  const { profile, settings } = makeBusinessUser();
  const first = evaluateBusinessAutoReply({
    recipientProfile: profile,
    recipientSettings: settings,
    previousMessages: [],
    incomingSenderId: 'cust_1',
    incomingMsgType: 'text',
  });
  assert.deepEqual(first, { kind: 'greeting', text: 'Welcome to Siddharth Academy!' });

  const second = evaluateBusinessAutoReply({
    recipientProfile: profile,
    recipientSettings: settings,
    previousMessages: [
      { senderId: 'cust_1', type: 'text', createdAt: new Date().toISOString() },
    ],
    incomingSenderId: 'cust_1',
    incomingMsgType: 'text',
  });
  assert.equal(second, null);
});

test('evaluateBusinessAutoReply enforces 10-minute cooldown for away replies and ignores non-business accounts', () => {
  const { profile, settings } = makeBusinessUser();
  profile.businessProfile!.awayMode = true;
  const now = 1_700_000_000_000;

  const away = evaluateBusinessAutoReply({
    recipientProfile: profile,
    recipientSettings: settings,
    previousMessages: [],
    incomingSenderId: 'cust_1',
    incomingMsgType: 'text',
    nowMs: now,
  });
  assert.deepEqual(away, { kind: 'away', text: 'We are closed right now.' });

  const suppressed = evaluateBusinessAutoReply({
    recipientProfile: profile,
    recipientSettings: settings,
    previousMessages: [
      {
        senderId: 'biz_1',
        type: 'text',
        clientMsgId: 'auto_reply_away_1',
        createdAt: new Date(now - 60_000).toISOString(),
      },
    ],
    incomingSenderId: 'cust_1',
    incomingMsgType: 'text',
    nowMs: now,
  });
  assert.equal(suppressed, null);

  profile.businessProfile!.enabled = false;
  assert.equal(
    evaluateBusinessAutoReply({
      recipientProfile: profile,
      recipientSettings: settings,
      previousMessages: [],
      incomingSenderId: 'cust_1',
      incomingMsgType: 'text',
      nowMs: now,
    }),
    null,
  );
});

test('sanitize helpers reject unsafe URLs and format catalog inquiry cleanly', () => {
  const biz = sanitizeBusinessProfile({
    enabled: true,
    businessName: 'Demo Store',
    catalog: [
      {
        id: 'c1',
        title: 'Pro Pack',
        price: '499',
        currency: 'INR',
        description: 'Full access',
        imageUrl: 'javascript:alert(1)',
        inStock: true,
      },
    ],
  });
  assert.equal(biz.catalog.length, 1);
  assert.equal(biz.catalog[0].imageUrl, undefined);

  const tools = sanitizeBusinessAutomation({
    quickReplies: [{ shortcut: '///Hello World!', message: 'Hi there' }],
  });
  assert.equal(tools.quickReplies[0].shortcut, 'helloworld');

  assert.match(formatCatalogInquiryText(biz.catalog[0], biz.businessName), /Pro Pack/);
});
