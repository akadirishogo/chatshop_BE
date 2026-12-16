import { Router } from 'express';
import { Shop } from '../models';

type ShopLean = {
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

// Premium only counts while premiumUntil is in the future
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

export const shopsRouter = Router();

shopsRouter.get('/', async (_req, res) => {
  const shops = (await Shop.find().lean<ShopLean[]>()).map(toDto);
  shops.sort(
    (a, b) => Number(b.isPremium) - Number(a.isPremium) || a.name.localeCompare(b.name)
  );
  res.json(shops);
});

shopsRouter.get('/:slug', async (req, res) => {
  const shop = await Shop.findOne({ slug: req.params.slug.toLowerCase() }).lean<ShopLean>();
  if (!shop) {
    res.status(404).json({ error: 'Shop not found' });
    return;
  }
  res.json(toDto(shop));
});