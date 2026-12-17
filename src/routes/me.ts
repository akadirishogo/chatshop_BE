import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { Shop, ShopMember, User } from '../models';

export const meRouter = Router();

meRouter.get('/', requireAuth, async (_req, res) => {
  const userId = res.locals.userId as string;

  const user = await User.findById(userId).lean();
  if (!user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const memberships = await ShopMember.find({ userId }).lean();
  const shops = await Shop.find({ _id: { $in: memberships.map((m) => m.shopId) } }, 'slug name').lean();

  res.json({
    user: { id: String(user._id), phone: user.phone, name: user.name ?? null },
    memberships: memberships.flatMap((m) => {
      const shop = shops.find((s) => String(s._id) === String(m.shopId));
      return shop ? [{ role: m.role, shop: { slug: shop.slug, name: shop.name } }] : [];
    }),
  });
});