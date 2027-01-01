import type { InventoryProduct } from "./inventoryBrowse";

type Fixture = Omit<InventoryProduct, "imageUrl" | "featured"> & { id: string; image: string | null };

// Neutral stand-ins for packaging. All three have different intrinsic proportions.
function packageImage(width: number, height: number) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="#484848"/>
    <rect y="12%" width="100%" height="76%" fill="#393939"/>
    <rect x="8%" y="65%" width="39%" height="4%" fill="#626262"/>
    <rect x="8%" y="74%" width="62%" height="3%" fill="#515151"/>
  </svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}

function previewProducts(): Fixture[] {
  const box = packageImage(160, 128);
  const pack = packageImage(100, 180);
  const set = packageImage(200, 94);

  return [
    {
      id: "box-1",
      slug: "scarlet-violet-151-japanese",
      name: "Scarlet & Violet 151",
      set: "Pokemon Card 151",
      description: "A Japanese booster box from the Scarlet & Violet series.",
      type: "Booster box",
      language: "Japanese",
      priceCents: 12900,
      availability: "In stock",
      image: box,
    },
    {
      id: "set-1",
      slug: "prismatic-evolutions-super-premium-collection",
      name: "Prismatic Evolutions Super Premium Collection",
      type: "Collection box",
      language: "English",
      priceCents: 14995,
      availability: "Low stock",
      image: set,
    },
    {
      id: "pack-1",
      slug: "terastal-festival-ex",
      name: "Terastal Festival ex",
      type: "Booster pack",
      language: "Japanese",
      priceCents: 850,
      availability: "In stock",
      image: pack,
    },
    {
      id: "cn-1",
      slug: "collect-151-journey",
      name: "Collect 151: Journey",
      set: "Collect 151",
      type: "Booster box",
      language: "Simplified Chinese",
      priceCents: 6850,
      availability: "In stock",
      image: box,
    },
    {
      id: "box-2",
      slug: "destined-rivals",
      name: "Destined Rivals",
      type: "Elite Trainer Box",
      language: "English",
      priceCents: 8499,
      availability: "Sold out",
      image: null,
    },
    {
      id: "pack-2",
      slug: "glory-of-team-rocket",
      name: "Glory of Team Rocket",
      set: "Scarlet & Violet",
      type: "Booster pack",
      language: "Korean",
      priceCents: 425,
      availability: "In stock",
      image: pack,
    },
    {
      id: "box-3",
      slug: "black-bolt",
      name: "Black Bolt",
      type: "Booster box",
      language: "Japanese",
      priceCents: 7600,
      availability: "In stock",
      image: box,
    },
    {
      id: "set-2",
      slug: "charizard-ex-special-collection",
      name: "Charizard ex Special Collection",
      type: "Collection box",
      language: "English",
      priceCents: 3650,
      availability: "Low stock",
      image: set,
    },
    {
      id: "box-4",
      slug: "eevee-heroes",
      name: "Eevee Heroes",
      type: "Booster box",
      language: "Korean",
      priceCents: 5499,
      availability: "Sold out",
      image: box,
    },
    {
      id: "set-3",
      slug: "sword-shield-ultra-premium-collection-charizard",
      name: "Sword & Shield Ultra-Premium Collection: Charizard",
      description: "A Sword & Shield collection featuring Charizard.",
      type: "Collection box",
      language: "English",
      priceCents: 104900,
      availability: "In stock",
      image: set,
    },
    {
      id: "cn-2",
      slug: "gem-pack-vol-2",
      name: "Gem Pack Vol. 2",
      set: "Eevee",
      specifications: { Volume: "2" },
      type: "Booster pack",
      language: "Simplified Chinese",
      priceCents: 625,
      availability: "Low stock",
      image: pack,
    },
    {
      id: "box-5",
      slug: "white-flare",
      name: "White Flare",
      set: "Black Bolt and White Flare",
      type: "Booster bundle",
      language: "English",
      priceCents: 3200,
      availability: "In stock",
      image: null,
    },
  ];
}

// Imported exclusively by the isolated browser harness.
export const products = previewProducts();
