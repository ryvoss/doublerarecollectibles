import {
  CTA_TARGETS,
  DEFAULT_HOMEPAGE_SECTIONS,
  HOMEPAGE_SECTION_KEYS,
  MERCHANDISING_FALLBACKS,
  type HomepageSectionConfig,
  type PublicSiteSettings,
} from "../../shared/publicSite";

export function normalizeHomepageSections(value: unknown): HomepageSectionConfig[] {
  if (!Array.isArray(value)) return DEFAULT_HOMEPAGE_SECTIONS.map((section) => ({ ...section }));
  const seen = new Set<string>();
  const normalized: HomepageSectionConfig[] = [];
  for (const candidate of value) {
    if (
      typeof candidate !== "object" || candidate === null || Array.isArray(candidate) ||
      typeof (candidate as { key?: unknown }).key !== "string" ||
      typeof (candidate as { visible?: unknown }).visible !== "boolean"
    ) continue;
    const key = (candidate as { key: string }).key;
    if (!HOMEPAGE_SECTION_KEYS.includes(key as HomepageSectionConfig["key"]) || seen.has(key)) continue;
    seen.add(key);
    normalized.push({ key: key as HomepageSectionConfig["key"], visible: (candidate as { visible: boolean }).visible });
  }
  if (!seen.has("UPDATES")) {
    const legacyDefaultOrder = ["HERO", "MERCHANDISING", "COMING_SOON", "NEXT_SHOW", "BUY_SELL_TRADE", "CONTACT"];
    if (normalized.map((section) => section.key).join() === legacyDefaultOrder.join()) {
      // Upgrade the old default layout; retain explicit custom ordering and every visibility setting.
      return DEFAULT_HOMEPAGE_SECTIONS.map((fallback) => normalized.find((section) => section.key === fallback.key) ?? { ...fallback });
    }
    normalized.unshift({ key: "UPDATES", visible: true });
  }
  for (const fallback of DEFAULT_HOMEPAGE_SECTIONS) {
    if (fallback.key !== "UPDATES" && !seen.has(fallback.key)) normalized.push({ ...fallback });
  }
  return normalized;
}

type PublicSiteSettingsSource = Omit<PublicSiteSettings,
  "homepageSections" | "announcementStartsAt" | "announcementEndsAt" |
  "primaryCtaTarget" | "secondaryCtaTarget" | "announcementCtaTarget" | "featuredFallback"
> & {
  homepageSections: unknown;
  announcementStartsAt: Date | string | null;
  announcementEndsAt: Date | string | null;
  primaryCtaTarget: string;
  secondaryCtaTarget: string;
  announcementCtaTarget: string;
  featuredFallback: string;
};

export function toPublicSiteSettings(source: PublicSiteSettingsSource): PublicSiteSettings {
  return {
    businessName: source.businessName,
    tagline: source.tagline,
    heroTitle: source.heroTitle,
    heroSubtitle: source.heroSubtitle,
    primaryCtaLabel: source.primaryCtaLabel,
    primaryCtaTarget: CTA_TARGETS.includes(source.primaryCtaTarget as PublicSiteSettings["primaryCtaTarget"]) ? source.primaryCtaTarget as PublicSiteSettings["primaryCtaTarget"] : "INVENTORY",
    secondaryCtaEnabled: source.secondaryCtaEnabled,
    secondaryCtaLabel: source.secondaryCtaLabel,
    secondaryCtaTarget: CTA_TARGETS.includes(source.secondaryCtaTarget as PublicSiteSettings["secondaryCtaTarget"]) ? source.secondaryCtaTarget as PublicSiteSettings["secondaryCtaTarget"] : "SHOWS",
    featuredSectionTitle: source.featuredSectionTitle,
    featuredMaxItems: source.featuredMaxItems,
    featuredPrioritizeRecentDrops: source.featuredPrioritizeRecentDrops,
    featuredIncludeFeatured: source.featuredIncludeFeatured,
    featuredIncludeComingSoon: source.featuredIncludeComingSoon,
    featuredFallback: MERCHANDISING_FALLBACKS.includes(source.featuredFallback as PublicSiteSettings["featuredFallback"]) ? source.featuredFallback as PublicSiteSettings["featuredFallback"] : "AVAILABLE",
    comingSoonSectionTitle: source.comingSoonSectionTitle,
    comingSoonMaxItems: source.comingSoonMaxItems,
    nextShowSectionTitle: source.nextShowSectionTitle,
    buySellTradeTitle: source.buySellTradeTitle,
    buySellTradeText: source.buySellTradeText,
    buySellTradeCtaLabel: source.buySellTradeCtaLabel,
    inventoryPageTitle: source.inventoryPageTitle,
    inventoryIntroText: source.inventoryIntroText,
    showsPageTitle: source.showsPageTitle,
    showsIntroText: source.showsIntroText,
    contactPageTitle: source.contactPageTitle,
    contactText: source.contactText,
    instagramUrl: source.instagramUrl,
    contactEmail: source.contactEmail,
    homepageSections: normalizeHomepageSections(source.homepageSections),
    announcementEnabled: source.announcementEnabled,
    announcementMessage: source.announcementMessage,
    announcementCtaLabel: source.announcementCtaLabel,
    announcementCtaTarget: CTA_TARGETS.includes(source.announcementCtaTarget as PublicSiteSettings["announcementCtaTarget"]) ? source.announcementCtaTarget as PublicSiteSettings["announcementCtaTarget"] : "INVENTORY",
    announcementStartsAt: source.announcementStartsAt ? new Date(source.announcementStartsAt).toISOString() : null,
    announcementEndsAt: source.announcementEndsAt ? new Date(source.announcementEndsAt).toISOString() : null,
  };
}
