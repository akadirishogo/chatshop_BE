import { Router } from 'express';
import { CI, computedFields, summaryFields, type ShopSummary } from '../lib/shops';
import { requireAuth } from '../middleware/auth';
import { Follow, Shop } from '../models';

export const followsRouter = Router();
followsRouter.use(requireAuth);

// Contacts: shops I follow, A to Z
followsRouter.get('/', async (_req, res) => {
  const userId = res.locals.userId as string;
  const follows = await Follow.find({ userId }).lean();

  const shops = await Shop.aggregate<ShopSummary>([
    { $match: { _id: { $in: follows.map((f) => f.shopId) } } },
    computedFields,
    { $sort: { name: 1 } },
    summaryFields,
  ]).collation(CI);

  res.json(shops);
});

// Follow. Safe to call twice.
followsRouter.put('/:slug', async (req, res) => {
  const userId = res.locals.userId as string;
  const shop = await Shop.findOne({ slug: req.params.slug.toLowerCase() }, '_id').lean();
  if (!shop) {
    res.status(404).json({ error: 'Shop not found' });
    return;
  }
  await Follow.updateOne(
    { userId, shopId: shop._id },
    { $set: { userId, shopId: shop._id } },
    { upsert: true }
  );
  res.json({ following: true });
});

// Unfollow. Safe to call twice.
followsRouter.delete('/:slug', async (req, res) => {
  const userId = res.locals.userId as string;
  const shop = await Shop.findOne({ slug: req.params.slug.toLowerCase() }, '_id').lean();
  if (shop) await Follow.deleteOne({ userId, shopId: shop._id });
  res.json({ following: false });
});