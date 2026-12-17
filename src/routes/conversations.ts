import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { Conversation, Message, Shop, ShopMember, User } from '../models';

type Id = mongoose.Types.ObjectId;

type ConversationLean = {
  _id: Id;
  shopId: Id;
  customerId: Id;
  lastMessage?: string;
  lastMessageAt?: Date;
  unreadForCustomer?: number;
  unreadForShop?: number;
};
type MessageLean = { _id: Id; clientId: string; senderUserId: Id; body: string; createdAt: Date };
type ShopBrief = { _id: Id; slug: string; name: string; logoUrl?: string };
type UserBrief = { _id: Id; phone: string; name?: string };

type Role = 'customer' | 'staff';

async function loadConversation(id: string): Promise<ConversationLean | null> {
  if (!mongoose.isValidObjectId(id)) return null;
  return Conversation.findById(id).lean<ConversationLean>();
}

// Customer of this conversation, staff of its shop, or neither
async function getRole(conv: ConversationLean, userId: string): Promise<Role | null> {
  if (String(conv.customerId) === userId) return 'customer';
  const member = await ShopMember.exists({ shopId: conv.shopId, userId });
  return member ? 'staff' : null;
}

function toMessageDto(m: MessageLean, customerId: Id) {
  return {
    id: String(m._id),
    clientId: m.clientId,
    from: String(m.senderUserId) === String(customerId) ? ('customer' as const) : ('shop' as const),
    senderUserId: String(m.senderUserId),
    body: m.body,
    createdAt: m.createdAt,
  };
}

function toCustomerDto(c: ConversationLean, shop: ShopBrief) {
  return {
    id: String(c._id),
    shop: { slug: shop.slug, name: shop.name, logoUrl: shop.logoUrl ?? '' },
    lastMessage: c.lastMessage ?? '',
    lastMessageAt: c.lastMessageAt ?? null,
    unreadCount: c.unreadForCustomer ?? 0,
  };
}

function isDuplicateKey(err: unknown): boolean {
  return (err as { code?: number }).code === 11000;
}

// At most 60 messages a minute per person. This is what stops spam without banning anyone.
const sendLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  keyGenerator: (_req, res) => String(res.locals.userId),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

export const conversationsRouter = Router();
conversationsRouter.use(requireAuth);

// Tap "Chat with seller": find or create my conversation with a shop.
// Empty conversations stay hidden from every list until the first message is sent.
conversationsRouter.post('/', async (req, res) => {
  const userId = res.locals.userId as string;
  const input = z.object({ shopSlug: z.string().min(1) }).safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ error: 'shopSlug is required' });
    return;
  }

  const shop = await Shop.findOne(
    { slug: input.data.shopSlug.toLowerCase() },
    'slug name logoUrl'
  ).lean<ShopBrief>();
  if (!shop) {
    res.status(404).json({ error: 'Shop not found' });
    return;
  }
  if (await ShopMember.exists({ shopId: shop._id, userId })) {
    res.status(403).json({ error: "You can't start a chat with a shop you work for" });
    return;
  }

  const conv = await Conversation.findOneAndUpdate(
    { shopId: shop._id, customerId: userId },
    { $setOnInsert: { unreadForCustomer: 0, unreadForShop: 0 } },
    { upsert: true, new: true }
  ).lean<ConversationLean>();
  if (!conv) throw new Error('Could not create the conversation');

  res.json(toCustomerDto(conv, shop));
});

// Chats tab: my conversations, newest first
conversationsRouter.get('/', async (_req, res) => {
  const userId = res.locals.userId as string;
  const convs = await Conversation.find({ customerId: userId, lastMessageAt: { $exists: true } })
    .sort({ lastMessageAt: -1 })
    .limit(100)
    .lean<ConversationLean[]>();

  const shops = await Shop.find(
    { _id: { $in: convs.map((c) => c.shopId) } },
    'slug name logoUrl'
  ).lean<ShopBrief[]>();
  const shopById = new Map(shops.map((s) => [String(s._id), s]));

  res.json(
    convs.flatMap((c) => {
      const shop = shopById.get(String(c.shopId));
      return shop ? [toCustomerDto(c, shop)] : [];
    })
  );
});

// Shop inbox: every conversation of a shop. Staff only.
// Keep this above the '/:id/...' routes below.
conversationsRouter.get('/shop/:slug', async (req, res) => {
  const userId = res.locals.userId as string;
  const shop = await Shop.findOne({ slug: req.params.slug.toLowerCase() }, '_id').lean<{ _id: Id }>();
  if (!shop) {
    res.status(404).json({ error: 'Shop not found' });
    return;
  }
  if (!(await ShopMember.exists({ shopId: shop._id, userId }))) {
    res.status(403).json({ error: 'Not allowed' });
    return;
  }

  const convs = await Conversation.find({ shopId: shop._id, lastMessageAt: { $exists: true } })
    .sort({ lastMessageAt: -1 })
    .limit(100)
    .lean<ConversationLean[]>();

  const customers = await User.find(
    { _id: { $in: convs.map((c) => c.customerId) } },
    'phone name'
  ).lean<UserBrief[]>();
  const customerById = new Map(customers.map((u) => [String(u._id), u]));

  res.json(
    convs.map((c) => {
      const customer = customerById.get(String(c.customerId));
      return {
        id: String(c._id),
        customer: {
          id: String(c.customerId),
          phone: customer?.phone ?? '',
          name: customer?.name ?? null,
        },
        lastMessage: c.lastMessage ?? '',
        lastMessageAt: c.lastMessageAt ?? null,
        unreadCount: c.unreadForShop ?? 0,
      };
    })
  );
});

const messagesQuery = z.object({
  before: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

// Messages, newest first, loaded in pages. Pass nextBefore back as ?before= for older ones.
conversationsRouter.get('/:id/messages', async (req, res) => {
  const userId = res.locals.userId as string;
  const query = messagesQuery.safeParse(req.query);
  const conv = await loadConversation(req.params.id);
  const role = conv ? await getRole(conv, userId) : null;
  if (!query.success || !conv || !role) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }

  const { before, limit } = query.data;
  const filter =
    before && mongoose.isValidObjectId(before)
      ? { conversationId: conv._id, _id: { $lt: before } }
      : { conversationId: conv._id };

  const rows = await Message.find(filter)
    .sort({ _id: -1 })
    .limit(limit + 1)
    .lean<MessageLean[]>();
  const items = rows.slice(0, limit);

  res.json({
    items: items.map((m) => toMessageDto(m, conv.customerId)),
    nextBefore: rows.length > limit ? String(items[items.length - 1]._id) : null,
  });
});

const sendSchema = z.object({
  clientId: z.string().trim().min(1).max(64),
  body: z.string().trim().min(1).max(2000),
});

// Send a message, as the customer or as shop staff
conversationsRouter.post('/:id/messages', sendLimiter, async (req, res) => {
  const userId = res.locals.userId as string;
  const input = sendSchema.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ error: 'A message needs a clientId and some text (max 2000 characters)' });
    return;
  }

  const conv = await loadConversation(req.params.id);
  const role = conv ? await getRole(conv, userId) : null;
  if (!conv || !role) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }

  let created: MessageLean;
  try {
    const doc = await Message.create({
      conversationId: conv._id,
      senderUserId: userId,
      clientId: input.data.clientId,
      body: input.data.body,
    });
    created = {
      _id: doc._id,
      clientId: doc.clientId,
      senderUserId: doc.senderUserId,
      body: doc.body,
      createdAt: doc.get('createdAt') as Date,
    };
  } catch (err) {
    // Same clientId again means a retry: return the message that already exists
    if (isDuplicateKey(err)) {
      const existing = await Message.findOne({
        conversationId: conv._id,
        clientId: input.data.clientId,
      }).lean<MessageLean>();
      if (existing) {
        res.json(toMessageDto(existing, conv.customerId));
        return;
      }
    }
    throw err;
  }

  const base = { lastMessage: created.body.slice(0, 200), lastMessageAt: created.createdAt };
  await Conversation.updateOne(
    { _id: conv._id },
    role === 'customer'
      ? { $set: { ...base, unreadForCustomer: 0 }, $inc: { unreadForShop: 1 } }
      : { $set: { ...base, unreadForShop: 0 }, $inc: { unreadForCustomer: 1 } }
  );

  res.status(201).json(toMessageDto(created, conv.customerId));
});

// "I've seen everything": clears my unread badge for this conversation
conversationsRouter.post('/:id/read', async (req, res) => {
  const userId = res.locals.userId as string;
  const conv = await loadConversation(req.params.id);
  const role = conv ? await getRole(conv, userId) : null;
  if (!conv || !role) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }

  await Conversation.updateOne(
    { _id: conv._id },
    { $set: role === 'customer' ? { unreadForCustomer: 0 } : { unreadForShop: 0 } }
  );
  res.json({ ok: true });
});