import 'dotenv/config';
import mongoose from 'mongoose';
import { Shop, ShopMember } from './models';

const img = (seed: string, w: number, h: number) =>
  `https://picsum.photos/seed/${seed}/${w}/${h}`;

const PREMIUM_UNTIL = new Date('2030-01-01');

const shops = [
  {
    slug: 'demo-bakery',
    name: 'Demo Bakery',
    tagline: 'Fresh bread and cakes, baked daily',
    category: 'Bakery',
    location: 'Lagos',
    about:
      'Family-run bakery making custom cakes, cupcakes and daily bread. Orders for cakes need 48 hours notice. Delivery within the city.',
    plan: 'premium',
    premiumUntil: PREMIUM_UNTIL,
    coverUrl: img('bakery-cover', 800, 450),
    logoUrl: img('bakery-logo', 200, 200),
    products: [
      { name: 'Birthday cake (small)', priceNaira: 15000, imageUrl: img('cake1', 400, 400) },
      { name: 'Chocolate cupcakes (6)', priceNaira: 6000, imageUrl: img('cake2', 400, 400) },
      { name: 'Sliced bread', priceNaira: 1800, imageUrl: img('bread1', 400, 400) },
      { name: 'Meat pie (pack of 4)', priceNaira: 3200, imageUrl: img('pie1', 400, 400) },
    ],
  },
  {
    slug: 'ade-fabrics',
    name: 'Ade Fabrics',
    tagline: 'Ankara, lace and aso-oke',
    category: 'Fashion',
    location: 'Ibadan',
    about: 'Quality fabrics sourced directly from the market. We ship nationwide.',
    plan: 'free',
    coverUrl: img('fabric-cover', 800, 450),
    logoUrl: img('fabric-logo', 200, 200),
    products: [
      { name: 'Ankara (6 yards)', priceNaira: 12000, imageUrl: img('ankara1', 400, 400) },
      { name: 'Swiss lace', priceNaira: 28000, imageUrl: img('lace1', 400, 400) },
      { name: 'Aso-oke set', priceNaira: 45000, imageUrl: img('asooke1', 400, 400) },
    ],
  },
  {
    slug: 'fresh-farm-foods',
    name: 'Fresh Farm Foods',
    tagline: 'Groceries delivered to your door',
    category: 'Groceries',
    location: 'Abuja',
    about: 'Farm-fresh vegetables, grains and spices, delivered same day within Abuja.',
    plan: 'premium',
    premiumUntil: PREMIUM_UNTIL,
    coverUrl: img('farm-cover', 800, 450),
    logoUrl: img('farm-logo', 200, 200),
    products: [
      { name: 'Tomato basket', priceNaira: 5000, imageUrl: img('tomato1', 400, 400) },
      { name: 'Fresh pepper (1kg)', priceNaira: 3500, imageUrl: img('pepper1', 400, 400) },
      { name: 'Yam (medium)', priceNaira: 2500, imageUrl: img('yam1', 400, 400) },
      { name: 'Ugu bunch', priceNaira: 800, imageUrl: img('ugu1', 400, 400) },
    ],
  },
  {
    slug: 'kemi-hair-studio',
    name: 'Kemi Hair Studio',
    tagline: 'Braids, wigs and styling',
    category: 'Beauty',
    location: 'Port Harcourt',
    about: 'Appointment-only studio. Book at least two days ahead for braids and installs.',
    plan: 'free',
    coverUrl: img('hair-cover', 800, 450),
    logoUrl: img('hair-logo', 200, 200),
    products: [
      { name: 'Knotless braids', priceNaira: 25000, imageUrl: img('braids1', 400, 400) },
      { name: 'Wig install', priceNaira: 15000, imageUrl: img('wig1', 400, 400) },
    ],
  },

  {
    slug: 'sweet-crumbs',
    name: 'Sweet Crumbs',
    tagline: 'Doughnuts, cupcakes and party trays',
    category: 'Bakery',
    location: 'Abuja',
    about: 'Small-batch baking for birthdays, weddings and office parties.',
    plan: 'free',
    coverUrl: img('crumbs-cover', 800, 450),
    logoUrl: img('crumbs-logo', 200, 200),
    products: [
      { name: 'Doughnuts (box of 6)', priceNaira: 4500, imageUrl: img('dough1', 400, 400) },
      { name: 'Party tray (30 pieces)', priceNaira: 20000, imageUrl: img('tray1', 400, 400) },
    ],
  },
  {
    slug: 'lagos-lace-house',
    name: 'Lagos Lace House',
    tagline: 'Premium lace and asoebi bundles',
    category: 'Fashion',
    location: 'Lagos',
    about: 'Imported lace and coordinated asoebi sets for weddings and owambe.',
    plan: 'premium',
    premiumUntil: PREMIUM_UNTIL,
    coverUrl: img('lacehouse-cover', 800, 450),
    logoUrl: img('lacehouse-logo', 200, 200),
    products: [
      { name: 'French lace (5 yards)', priceNaira: 55000, imageUrl: img('french1', 400, 400) },
      { name: 'Asoebi bundle (10 people)', priceNaira: 180000, imageUrl: img('asoebi1', 400, 400) },
      { name: 'George wrapper set', priceNaira: 38000, imageUrl: img('george1', 400, 400) },
    ],
  },
  {
    slug: 'ibadan-greens',
    name: 'Ibadan Greens',
    tagline: 'Vegetables and spices from local farms',
    category: 'Groceries',
    location: 'Ibadan',
    about: 'Weekly vegetable boxes and spice packs, delivered across Ibadan.',
    plan: 'free',
    coverUrl: img('greens-cover', 800, 450),
    logoUrl: img('greens-logo', 200, 200),
    products: [
      { name: 'Weekly vegetable box', priceNaira: 7500, imageUrl: img('box1', 400, 400) },
      { name: 'Spice pack', priceNaira: 2000, imageUrl: img('spice1', 400, 400) },
    ],
  },
];

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set in .env');
  await mongoose.connect(uri);

  for (const shop of shops) {
    await Shop.updateOne({ slug: shop.slug }, { $set: shop }, { upsert: true });
    console.log(`Seeded ${shop.slug}`);
  }

  // Optional: pre-invite a phone number as owner of the demo bakery
  const ownerPhone = process.env.SEED_OWNER_PHONE; // must be in +234XXXXXXXXXX form
  if (ownerPhone) {
    const bakery = await Shop.findOne({ slug: 'demo-bakery' });
    if (bakery) {
      await ShopMember.updateOne(
        { shopId: bakery._id, phone: ownerPhone },
        { $set: { role: 'owner' } },cd
        { upsert: true }
      );
      console.log(`Invited ${ownerPhone} as owner of demo-bakery`);
    }
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});