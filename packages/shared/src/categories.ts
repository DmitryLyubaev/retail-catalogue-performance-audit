export interface Category {
  id: number;
  slug: string;
  name: string;
}

const NAMES = [
  'Footwear', 'Outerwear', 'Tops', 'Bottoms', 'Accessories', 'Bags', 'Kids', 'Sportswear', 'Swimwear', 'Sleepwear',
  'Socks', 'Hats', 'Gloves', 'Scarves', 'Belts', 'Jewellery', 'Watches', 'Eyewear', 'Homewares', 'Gifts',
  'Gift Cards',
] as const;

/** Ids 1-20 are seeded with products; id 21 (Gift Cards) is always empty. */
export const CATEGORIES: readonly Category[] = NAMES.map((name, i) => ({
  id: i + 1,
  slug: name.toLowerCase().replace(/ /g, '-'),
  name,
}));
