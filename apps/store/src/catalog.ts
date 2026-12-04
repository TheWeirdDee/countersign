/**
 * Northwind Supply's catalogue. This is the demo store's own test catalogue (made up for the demo, not a real
 * merchant's inventory). Stock levels are this test environment's own numbers.
 */
export interface Product {
  sku: string;
  name: string;
  category: string;
  priceEur: string;
  stock: number;
  restricted?: boolean;
}
export const PRODUCTS: Product[] = [
  { sku: "NW-1001", name: "Birch plywood sheet, 12 mm", category: "Timber", priceEur: "38.00", stock: 140 },
  { sku: "NW-1002", name: "Oak board, 20 × 200 mm, 2 m", category: "Timber", priceEur: "54.50", stock: 62 },
  { sku: "NW-1003", name: "Pine batten, 44 × 44 mm, 2.4 m", category: "Timber", priceEur: "6.20", stock: 410 },
  { sku: "NW-1004", name: "MDF panel, 18 mm", category: "Timber", priceEur: "29.90", stock: 85 },
  { sku: "NW-1011", name: "Wood screws, 4 × 40 mm, box of 200", category: "Fixings", priceEur: "8.40", stock: 960 },
  { sku: "NW-1012", name: "Pocket-hole screws, box of 500", category: "Fixings", priceEur: "14.10", stock: 300 },
  { sku: "NW-1013", name: "Brass hinges, 75 mm, pair", category: "Fixings", priceEur: "7.80", stock: 220 },
  { sku: "NW-1014", name: "Dowels, 8 × 40 mm, pack of 100", category: "Fixings", priceEur: "4.60", stock: 510 },
  { sku: "NW-1021", name: "PVA wood glue, 1 L", category: "Finishing", priceEur: "11.30", stock: 175 },
  { sku: "NW-1022", name: "Danish oil, 500 ml", category: "Finishing", priceEur: "16.90", stock: 90 },
  { sku: "NW-1023", name: "Sanding discs, 125 mm, P120, pack of 50", category: "Finishing", priceEur: "12.40", stock: 260 },
  { sku: "NW-1024", name: "Beeswax polish, 250 ml", category: "Finishing", priceEur: "9.70", stock: 120 },
  { sku: "NW-1031", name: "Bench chisel set, 4 pieces", category: "Hand tools", priceEur: "42.00", stock: 40 },
  { sku: "NW-1032", name: "Japanese pull saw, 240 mm", category: "Hand tools", priceEur: "36.50", stock: 55 },
  { sku: "NW-1033", name: "Marking gauge", category: "Hand tools", priceEur: "18.20", stock: 70 },
  { sku: "NW-1034", name: "Combination square, 300 mm", category: "Hand tools", priceEur: "21.60", stock: 66 },
  { sku: "NW-1041", name: "F-clamp, 300 mm", category: "Clamping", priceEur: "13.90", stock: 150 },
  { sku: "NW-1042", name: "Bar clamp, 900 mm", category: "Clamping", priceEur: "27.40", stock: 48 },
  { sku: "NW-1043", name: "Spring clamps, pack of 6", category: "Clamping", priceEur: "9.10", stock: 230 },
  { sku: "NW-1044", name: "Corner clamp", category: "Clamping", priceEur: "15.30", stock: 75 },
  { sku: "NW-1051", name: "Methylated spirit, 1 L", category: "Solvents and blades", priceEur: "6.90", stock: 80, restricted: true },
  { sku: "NW-1052", name: "Cellulose thinners, 1 L", category: "Solvents and blades", priceEur: "8.80", stock: 64, restricted: true },
  { sku: "NW-1053", name: "Utility knife blades, pack of 100", category: "Solvents and blades", priceEur: "11.50", stock: 140, restricted: true },
  { sku: "NW-1054", name: "Craft scalpel with 10 blades", category: "Solvents and blades", priceEur: "7.40", stock: 95, restricted: true },
];
export const bySku = (sku: string) => PRODUCTS.find((p) => p.sku === sku);
