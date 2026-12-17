import type { PipelineStage } from 'mongoose';

export type ShopSummary = {
  slug: string;
  name: string;
  tagline: string;
  category: string;
  location: string;
  coverUrl: string;
  logoUrl: string;
  isPremium: boolean;
  priceFrom: number | null;
  productCount: number;
};

// Makes text matching ignore upper/lower case (so "lagos" finds "Lagos")
export const CI = { locale: 'en', strength: 2 };

// Adds isPremium, priceFrom (cheapest product) and productCount to each shop
export const computedFields: PipelineStage = {
  $addFields: {
    isPremium: { $and: [{ $eq: ['$plan', 'premium'] }, { $gt: ['$premiumUntil', '$$NOW'] }] },
    priceFrom: { $min: '$products.priceNaira' },
    productCount: { $size: { $ifNull: ['$products', []] } },
  },
};

// Keeps only what a shop card needs, so the list never ships every product
export const summaryFields: PipelineStage = {
  $project: {
    _id: 0,
    slug: 1,
    name: 1,
    tagline: { $ifNull: ['$tagline', ''] },
    category: { $ifNull: ['$category', ''] },
    location: { $ifNull: ['$location', ''] },
    coverUrl: { $ifNull: ['$coverUrl', ''] },
    logoUrl: { $ifNull: ['$logoUrl', ''] },
    isPremium: 1,
    priceFrom: 1,
    productCount: 1,
  },
};

export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}