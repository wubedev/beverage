/**
 * Product hierarchy for BeveraFlow (Smarter Beverage Distribution).
 * Category → Brand → Product/Flavor → Size (optional) → Quantity/Price
 *
 * ALL categories now have a brand level: Water, Soft Drinks, Juice
 * Categories WITHOUT a size level: "Soft Drinks"
 * Categories WITH a size level: "Water", "Juice"
 */

export const HIERARCHY = {
  Water: {
    hasBrand: true,
    hasSize: true,
    brands: {
      Dega: [],  // Products to be confirmed by owner
      One: [],   // Products to be confirmed by owner
      Delta: [], // Products to be confirmed by owner
    },
  },
  'Soft Drinks': {
    hasBrand: true,
    hasSize: false,
    brands: {
      Mirinda: ['Apple', '7Up', 'Pepsi', 'Mirinda Orange'],
      Coca: ['Fanta Ananas', 'Fanta Orange', 'Sprite', 'Coca-Cola'],
    },
  },
  Juice: {
    hasBrand: true,
    hasSize: true,
    brands: {
      Alang: [], // Products to be confirmed by owner
      KK: [],    // Products to be confirmed by owner
    },
  },
};

/** Available sizes for products that require size selection (Water and Juice only) */
export const SIZES = ['0.25L', '0.5L', '1L', '2L'];
