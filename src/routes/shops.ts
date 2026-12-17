import { Router } from 'express';
import type { PipelineStage, Types } from 'mongoose';
import { z } from 'zod';
import { CI, computedFields, escapeRegex, summaryFields, type ShopSummary } from '../lib/shops';
import { optionalAuth } from '../middleware/auth';
import { Follow, Shop } from '../models';

type ShopLean = {
  _id: Types.ObjectId;
  slug: string;
  name: string;
  tagline?: string;
  category?: string;
  location?: string;
  about?: string;
  coverUrl?: string;
  logoUrl?: string;
  plan: 'free' | 'premium';
  premiumUntil?: Date;
  products: { _id: unknown; name: string; priceNaira: number; imageUrl?: string }[];
};

// Full shop, with every product. Used for the shop page.
function toDto(s: ShopLean) {
  const isPremium = s.plan === 'premium' && !!s.premiumUntil && s.premiumUntil > new Date();
  return {
    slug: s.slug,
    name: s.name,
    tagline: s.tagline ?? '',
    category: s.category ?? '',
    location: s.location ?? '',
    about: s.about ?? '',
    coverUrl: s.coverUrl ?? '',
    logoUrl: s.logoUrl ?? '',
    isPremium,
    products: s.products.map((p) => ({
      id: String(p._id),
      name: p.name,
      priceNaira: p.priceNaira,
      imageUrl: p.imageUrl ?? '',
    })),
  };
}

const listQuery = z.object({
  category: z.string().trim().min(1).optional(),
  location: z.string().trim().min(1).optional(),
  q: z.string().trim().min(1).max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export const shopsRouter = Router();

// Feeds: filtered, searchable, premium first, paged
shopsRouter.get('/', async (req, res) => {
  const parsed = listQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid filters' });
    return;
  }
  const { category, location, q, page, pageSize } = parsed.data;

  const match: Record<string, unknown> = {};
  if (category) match.category = category;
  if (location) match.location = location;
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    match.$or = [{ name: rx }, { tagline: rx }, { category: rx }, { 'products.name': rx }];
  }

  const pipeline: PipelineStage[] = [
    { $match: match },
    computedFields,
    { $sort: { isPremium: -1, name: 1, _id: 1 } },
    { $skip: (page - 1) * pageSize },
    { $limit: pageSize + 1 }, // one extra, to know whether there is a next page
    summaryFields,
  ];
  const rows = await Shop.aggregate<ShopSummary>(pipeline).collation(CI);

  res.json({ items: rows.slice(0, pageSize), page, hasMore: rows.length > pageSize });
});

// The category and location chips for the filter UI, with counts.
// This must stay above '/:slug', or "filters" would be treated as a shop name.
shopsRouter.get('/filters', async (_req, res) => {
  const countBy = (field: 'category' | 'location') =>
    Shop.aggregate<{ _id: string; count: number }>([
      { $match: { [field]: { $nin: [null, ''] } } },
      { $group: { _id: `$${field}`, count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
    ]);

  const [categories, locations] = await Promise.all([countBy('category'), countBy('location')]);
  res.json({
    categories: categories.map((c) => ({ name: c._id, count: c.count })),
    locations: locations.map((l) => ({ name: l._id, count: l.count })),
  });
});

// One shop, with products. isFollowing is filled in when the caller is signed in.
shopsRouter.get('/:slug', optionalAuth, async (req, res) => {
  const shop = await Shop.findOne({ slug: req.params.slug.toLowerCase() }).lean<ShopLean>();
  if (!shop) {
    res.status(404).json({ error: 'Shop not found' });
    return;
  }

  const userId = res.locals.userId as string | undefined;
  const isFollowing = userId ? !!(await Follow.exists({ userId, shopId: shop._id })) : false;

  res.json({ ...toDto(shop), isFollowing });
});