export type PublicInventoryAvailability =
  | "SOLD_OUT"
  | "COMING_SOON"
  | "LOW_STOCK"
  | "IN_STOCK";

export const PUBLIC_LOW_STOCK_MAXIMUM = 3;
export const RECENT_PRICE_DROP_DAYS = 30;
const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

export function publicAvailabilityForUnits(
  unitsAvailable: number,
  unitsInbound = 0,
): PublicInventoryAvailability {
  if (unitsAvailable <= 0) {
    return unitsInbound > 0 ? "COMING_SOON" : "SOLD_OUT";
  }

  if (unitsAvailable <= PUBLIC_LOW_STOCK_MAXIMUM) {
    return "LOW_STOCK";
  }

  return "IN_STOCK";
}

export type AdminPublicListingItem = {
  id: number;
  internalName: string;
  publicSlug: string | null;
  publicType: string | null;
  publicLanguage: string | null;
  showWhenSoldOut: boolean;
  publicImageApproved: boolean;
  displayName: string | null;
  shortDescription: string | null;
  imageUrl: string | null;
  stockStatus: PublicInventoryAvailability;
  useExpectedPriceFallback?: boolean;
  expectedSalePrice: number | null;
  publicPrice: number | null;
  compareAtPrice: number | null;
  priceUpdatedAt: string | null;
  recentPriceDrop: boolean;
  publicVisible: boolean;
  featured: boolean;
};

export type AdminPublicListingUpdate = {
  id: number;
  publicType?: string | null;
  publicLanguage?: string | null;
  showWhenSoldOut?: boolean;
  approvedImageUrl?: string | null;
  useExpectedPriceFallback?: true;
  displayName?: string | null;
  shortDescription?: string | null;
  publicPrice?: number | null;
  compareAtPrice?: number | null;
  publicVisible?: boolean;
  featured?: boolean;
};

export type ListingState = {
  publicPrice: number | null;
  expectedSalePrice: number | null;
  useExpectedPriceFallback?: boolean;
  publicVisible: boolean;
  featured: boolean;
  displayName?: string | null;
  publicType?: string | null;
  publicLanguage?: string | null;
};

export function effectivePublicPrice(item: Pick<ListingState, "publicPrice" | "expectedSalePrice" | "useExpectedPriceFallback">) {
  const value = item.publicPrice ?? (item.useExpectedPriceFallback === false ? null : item.expectedSalePrice);
  return value !== null && isValidPublicMoney(value) ? value : null;
}

export function listingIssues(item: ListingState) {
  const issues: string[] = [];
  if (item.featured && !item.publicVisible) issues.push("Publish before featuring");
  if (!item.displayName?.trim()) issues.push("Add a customer name");
  if (!item.publicType?.trim()) issues.push("Set product type");
  if (!item.publicLanguage?.trim()) issues.push("Set language");
  if (effectivePublicPrice(item) === null) issues.push("Set a price");
  return issues;
}

export function listingEligibility(item: ListingState & {
  active: boolean;
  sellable: boolean;
  publicSlug: string | null;
  showWhenSoldOut: boolean;
  stockStatus: PublicInventoryAvailability;
}) {
  const available = item.stockStatus === "IN_STOCK" || item.stockStatus === "LOW_STOCK";
  const eligible = item.active && item.sellable && item.publicVisible && Boolean(item.publicSlug)
    && !listingIssues(item).length && (available || (item.stockStatus === "SOLD_OUT" && item.showWhenSoldOut));
  return { eligible, featured: eligible && available && item.featured };
}

type PriceDropState = {
  publicPrice: number | null;
  compareAtPrice: number | null;
  priceUpdatedAt: Date | string | null;
};

const moneyCents = (value: number) => Math.round(value * 100);

export function isValidPublicMoney(value: number) {
  return Number.isFinite(value) && value >= 0 && value <= 99999999.99 &&
    Math.abs(value * 100 - moneyCents(value)) < 0.000001;
}

export function suggestedCompareAtPrice(
  previousDisplayPrice: number | null,
  nextPublicPrice: number | null,
  currentCompareAtPrice: number | null,
) {
  if (
    previousDisplayPrice !== null &&
    nextPublicPrice !== null &&
    moneyCents(nextPublicPrice) < moneyCents(previousDisplayPrice) &&
    (currentCompareAtPrice === null || moneyCents(currentCompareAtPrice) <= moneyCents(nextPublicPrice))
  ) {
    return previousDisplayPrice;
  }
  return currentCompareAtPrice;
}

export function isRecentPriceDrop(
  state: PriceDropState,
  now = new Date(),
) {
  if (
    state.publicPrice === null ||
    state.compareAtPrice === null ||
    moneyCents(state.compareAtPrice) <= moneyCents(state.publicPrice) ||
    state.priceUpdatedAt === null
  ) {
    return false;
  }

  const changedAt = new Date(state.priceUpdatedAt).getTime();
  const age = now.getTime() - changedAt;
  return Number.isFinite(changedAt) && age >= 0 && age <= RECENT_PRICE_DROP_DAYS * DAY_IN_MILLISECONDS;
}

export function resolvePublicPriceUpdate(
  current: PriceDropState,
  update: { publicPrice?: number | null; compareAtPrice?: number | null },
  now = new Date(),
) {
  const publicPrice = update.publicPrice === undefined ? current.publicPrice : update.publicPrice;
  let compareAtPrice = update.compareAtPrice === undefined ? current.compareAtPrice : update.compareAtPrice;
  const publicPriceChanged = publicPrice !== current.publicPrice;
  const compareAtChanged = compareAtPrice !== current.compareAtPrice;

  if (
    publicPriceChanged &&
    current.publicPrice !== null &&
    publicPrice !== null &&
    moneyCents(publicPrice) < moneyCents(current.publicPrice) &&
    update.compareAtPrice === undefined &&
    (compareAtPrice === null || moneyCents(compareAtPrice) <= moneyCents(publicPrice))
  ) {
    compareAtPrice = current.publicPrice;
  }

  let priceUpdatedAt = current.priceUpdatedAt === null
    ? null
    : new Date(current.priceUpdatedAt);
  const qualifies = publicPrice !== null && compareAtPrice !== null &&
    moneyCents(compareAtPrice) > moneyCents(publicPrice);

  if (publicPriceChanged) {
    const lowered = current.publicPrice !== null && publicPrice !== null &&
      moneyCents(publicPrice) < moneyCents(current.publicPrice);
    // A newly explicit public price can also start a drop when the admin has
    // supplied a higher compare-at price (for example, below the prior
    // Expected Sale Price fallback).
    priceUpdatedAt = (lowered || current.publicPrice === null) && qualifies ? now : null;
  } else if (compareAtChanged) {
    priceUpdatedAt = qualifies ? now : null;
  }

  return { publicPrice, compareAtPrice, priceUpdatedAt };
}
