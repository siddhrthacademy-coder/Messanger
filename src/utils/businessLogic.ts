import type {
  BusinessAutomationSettings,
  BusinessCatalogItem,
  BusinessProfile,
  BusinessQuickReply,
  UserProfile,
  UserSettings,
} from '../types/chat';

export const BUSINESS_CATEGORIES = [
  'Retail & Shopping',
  'Education & Coaching',
  'Food & Restaurant',
  'Technology & Software',
  'Beauty & Salon',
  'Health & Wellness',
  'Professional Services',
  'Other',
] as const;

export interface ChatLabelPreset {
  id: string;
  label: string;
  badgeClass: string;
  dotClass: string;
}

export const CHAT_LABEL_PRESETS: ChatLabelPreset[] = [
  {
    id: 'new_lead',
    label: 'New Lead',
    badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
    dotClass: 'bg-sky-500',
  },
  {
    id: 'pending_payment',
    label: 'Pending Payment',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    dotClass: 'bg-amber-500',
  },
  {
    id: 'order_paid',
    label: 'Order Paid',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    dotClass: 'bg-emerald-500',
  },
  {
    id: 'follow_up',
    label: 'Follow Up',
    badgeClass: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30',
    dotClass: 'bg-violet-500',
  },
  {
    id: 'vip',
    label: 'VIP',
    badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    dotClass: 'bg-rose-500',
  },
];

export function getChatLabelPreset(labelIdOrName: string): ChatLabelPreset {
  const found = CHAT_LABEL_PRESETS.find(
    (p) => p.id === labelIdOrName || p.label.toLowerCase() === labelIdOrName.toLowerCase(),
  );
  if (found) return found;
  return {
    id: labelIdOrName,
    label: labelIdOrName,
    badgeClass: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
    dotClass: 'bg-slate-500',
  };
}

export function defaultBusinessProfile(): BusinessProfile {
  return {
    enabled: false,
    businessName: '',
    category: 'Professional Services',
    verified: false,
    description: '',
    address: '',
    website: '',
    businessEmail: '',
    hours: '',
    awayMode: false,
    catalog: [],
  };
}

export function defaultBusinessAutomation(): BusinessAutomationSettings {
  return {
    greetingEnabled: false,
    greetingMessage: 'Hello! Thank you for reaching out. How can we assist you today?',
    awayEnabled: false,
    awayMessage: 'Thanks for your message. We are currently away and will reply as soon as possible.',
    quickReplies: [],
  };
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isSafeCatalogImageUrl(val: string): boolean {
  if (!val) return false;
  return (
    val.startsWith('/api/storage/file/') ||
    val.startsWith('/assets/') ||
    /^https?:\/\//i.test(val)
  );
}

export function sanitizeBusinessProfile(
  raw: unknown,
  fallback?: BusinessProfile,
): BusinessProfile {
  const base = fallback || defaultBusinessProfile();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  const catalog: BusinessCatalogItem[] = Array.isArray(obj.catalog)
    ? obj.catalog
        .slice(0, 30)
        .map((item, idx) => {
          if (!item || typeof item !== 'object') return null;
          const it = item as Record<string, unknown>;
          const title = cleanText(it.title, 80);
          if (!title) return null;
          const rawImg = cleanText(it.imageUrl, 1000);
          return {
            id: cleanText(it.id, 64) || `item_${Date.now()}_${idx}`,
            title,
            price: cleanText(it.price, 24) || '0',
            currency: cleanText(it.currency, 8) || 'INR',
            description: cleanText(it.description, 300),
            ...(isSafeCatalogImageUrl(rawImg) ? { imageUrl: rawImg } : {}),
            inStock: typeof it.inStock === 'boolean' ? it.inStock : true,
            createdAt: cleanText(it.createdAt, 64) || new Date().toISOString(),
          } satisfies BusinessCatalogItem;
        })
        .filter((x): x is BusinessCatalogItem => Boolean(x))
    : base.catalog;

  const rawWebsite = cleanText(obj.website, 240);
  const website =
    rawWebsite && (/^https?:\/\//i.test(rawWebsite) || /^[a-z0-9.-]+\.[a-z]{2,}/i.test(rawWebsite))
      ? rawWebsite
      : '';

  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : base.enabled,
    businessName: cleanText(obj.businessName, 64) || base.businessName,
    category: cleanText(obj.category, 48) || base.category || 'Professional Services',
    verified: typeof obj.verified === 'boolean' ? obj.verified : Boolean(base.verified),
    description: cleanText(obj.description, 400),
    address: cleanText(obj.address, 200),
    website,
    businessEmail: cleanText(obj.businessEmail, 120),
    hours: cleanText(obj.hours, 120),
    awayMode: typeof obj.awayMode === 'boolean' ? obj.awayMode : Boolean(base.awayMode),
    catalog,
  };
}

export function sanitizeBusinessAutomation(
  raw: unknown,
  fallback?: BusinessAutomationSettings,
): BusinessAutomationSettings {
  const base = fallback || defaultBusinessAutomation();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  const quickReplies: BusinessQuickReply[] = Array.isArray(obj.quickReplies)
    ? obj.quickReplies
        .slice(0, 30)
        .map((qr, idx) => {
          if (!qr || typeof qr !== 'object') return null;
          const q = qr as Record<string, unknown>;
          const rawShortcut = cleanText(q.shortcut, 32)
            .replace(/^\/+/, '')
            .replace(/[^a-zA-Z0-9_-]/g, '')
            .toLowerCase();
          const message = cleanText(q.message, 800);
          if (!rawShortcut || !message) return null;
          return {
            id: cleanText(q.id, 64) || `qr_${Date.now()}_${idx}`,
            shortcut: rawShortcut,
            message,
            ...(cleanText(q.category, 32) ? { category: cleanText(q.category, 32) } : {}),
          } satisfies BusinessQuickReply;
        })
        .filter((x): x is BusinessQuickReply => Boolean(x))
    : base.quickReplies;

  return {
    greetingEnabled:
      typeof obj.greetingEnabled === 'boolean' ? obj.greetingEnabled : base.greetingEnabled,
    greetingMessage: cleanText(obj.greetingMessage, 500) || base.greetingMessage,
    awayEnabled: typeof obj.awayEnabled === 'boolean' ? obj.awayEnabled : base.awayEnabled,
    awayMessage: cleanText(obj.awayMessage, 500) || base.awayMessage,
    quickReplies,
  };
}

export function matchQuickReplies(
  draft: string,
  quickReplies: BusinessQuickReply[] = [],
): BusinessQuickReply[] {
  if (!draft.startsWith('/') || quickReplies.length === 0) return [];
  const token = draft.slice(1);
  if (/\s/.test(token)) return [];
  const query = token.toLowerCase();
  return quickReplies
    .filter((qr) => {
      if (!query) return true;
      return (
        qr.shortcut.toLowerCase().includes(query) ||
        qr.message.toLowerCase().includes(query)
      );
    })
    .slice(0, 8);
}

export function formatCatalogInquiryText(
  item: BusinessCatalogItem,
  businessName?: string,
): string {
  const greeting = businessName ? `Hello ${businessName}!` : 'Hello!';
  const priceTag = item.price ? `${item.currency} ${item.price}` : 'Price on request';
  return `${greeting} I'm interested in *${item.title}* (${priceTag}). Is this currently available?`;
}

export interface AutoReplyCandidate {
  kind: 'away' | 'greeting';
  text: string;
}

const AWAY_COOLDOWN_MS = 10 * 60 * 1000;

export function evaluateBusinessAutoReply(params: {
  recipientProfile?: UserProfile;
  recipientSettings?: UserSettings;
  previousMessages: Array<{
    senderId: string;
    type: string;
    clientMsgId?: string;
    createdAt?: string;
  }>;
  incomingSenderId: string;
  incomingMsgType: string;
  incomingClientMsgId?: string;
  nowMs?: number;
}): AutoReplyCandidate | null {
  const {
    recipientProfile,
    recipientSettings,
    previousMessages,
    incomingSenderId,
    incomingMsgType,
    incomingClientMsgId,
    nowMs = Date.now(),
  } = params;

  if (!recipientProfile || incomingSenderId === recipientProfile.uid) return null;
  if (!recipientProfile.businessProfile?.enabled) return null;
  if (!['text', 'file', 'voice'].includes(incomingMsgType)) return null;
  if (incomingClientMsgId?.startsWith('auto_reply_')) return null;

  const tools = recipientSettings?.businessTools || defaultBusinessAutomation();
  const isAwayActive = Boolean(recipientProfile.businessProfile.awayMode || tools.awayEnabled);

  if (isAwayActive && tools.awayMessage.trim()) {
    const recentAway = previousMessages.some((m) => {
      if (m.senderId !== recipientProfile.uid) return false;
      if (!m.clientMsgId?.startsWith('auto_reply_away_')) return false;
      const ms = m.createdAt ? Date.parse(m.createdAt) : 0;
      return !Number.isNaN(ms) && nowMs - ms < AWAY_COOLDOWN_MS;
    });
    if (!recentAway) {
      return { kind: 'away', text: tools.awayMessage.trim() };
    }
    return null;
  }

  if (tools.greetingEnabled && tools.greetingMessage.trim()) {
    const hadCustomerMessages = previousMessages.some(
      (m) =>
        m.senderId === incomingSenderId && ['text', 'file', 'voice'].includes(m.type),
    );
    const hadGreeting = previousMessages.some(
      (m) =>
        m.senderId === recipientProfile.uid &&
        m.clientMsgId?.startsWith('auto_reply_greeting_'),
    );
    if (!hadCustomerMessages && !hadGreeting) {
      return { kind: 'greeting', text: tools.greetingMessage.trim() };
    }
  }

  return null;
}
