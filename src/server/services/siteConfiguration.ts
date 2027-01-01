import {
  EMPTY_PUBLIC_SITE_ASSETS,
  PUBLIC_SITE_DEFAULTS,
  type PublicSiteConfiguration,
  type PublicSiteSettings,
  type SiteAssetType,
} from "../../shared/publicSite";
import { prisma } from "../prisma";
import { productImageStorage } from "./productImageStorage";
import { toPublicSiteSettings } from "./publicContracts";

export async function getPublicSiteConfiguration(): Promise<PublicSiteConfiguration> {
  const today = new Date(new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Chicago" }).format(new Date()));
  const [settingsRecord, assetRecords, nextShowVisits] = await Promise.all([
    prisma.siteSettings.findUnique({ where: { id: 1 } }),
    prisma.siteAsset.findMany({ select: { type: true, imageKey: true } }),
    prisma.showVisit.findMany({
      where: {
        OR: [{ visitDate: { gte: today } }, { endDate: { gte: today } }],
        publicVisible: true,
      },
      orderBy: [{ visitDate: "asc" }, { id: "asc" }],
      select: {
        visitDate: true,
        publicName: true, venue: true, address: true, boothInfo: true, publicNote: true,
      },
    }),
  ]);

  const settings: PublicSiteSettings = settingsRecord
    ? toPublicSiteSettings(settingsRecord)
    : { ...PUBLIC_SITE_DEFAULTS };

  const imageUrlFor = (type: SiteAssetType) =>
    productImageStorage.getPublicUrl(
      assetRecords.find((asset) => asset.type === type)?.imageKey ?? null,
    );

  const upcomingShows = nextShowVisits.map((visit) => ({
    name: visit.publicName ?? "",
    date: visit.visitDate.toISOString(),
    venue: visit.venue,
    location: visit.address,
    boothInfo: visit.boothInfo,
    note: visit.publicNote,
  }));

  return {
    settings,
    assets: {
      ...EMPTY_PUBLIC_SITE_ASSETS,
      primaryLogoUrl: imageUrlFor("PRIMARY_LOGO"),
      faviconUrl: imageUrlFor("FAVICON"),
      heroImageUrl: imageUrlFor("HERO_IMAGE"),
    },
    nextShow: upcomingShows[0] ?? null,
    upcomingShows,
  };
}
