import { effectivePublicPrice, listingEligibility, listingIssues } from "../../shared/publicInventory";
import { setConfirmedAdminData } from "../queries/queryClient";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminQuery } from "../queries/adminQueries";
import { adminFetch } from "../adminFetch";
import { useEffect, useMemo, useState } from "react";
import type {
  AdminPublicListingItem,
  AdminPublicListingUpdate,
  PublicInventoryAvailability,
} from "../../shared/publicInventory";
import { isValidPublicMoney, suggestedCompareAtPrice } from "../../shared/publicInventory";
import ProductImageManager from "./ProductImageManager";
import ProductImage from "./ProductImage";
import BulkProductImageUpload from "./BulkProductImageUpload";

type ListingFilter = "ALL" | "PUBLIC" | "HIDDEN" | "FEATURED" | "REVIEW";

type ListingDraft = {
  assignSlug: boolean;
  publicType: string;
  publicLanguage: string;
  showWhenSoldOut: boolean;
  approvedImageUrl: string | null;
  useExpectedPriceFallback: boolean;
  displayName: string;
  shortDescription: string;
  publicPrice: string;
  compareAtPrice: string;
  publicVisible: boolean;
  featured: boolean;
};

const filters: Array<{ value: ListingFilter; label: string }> = [
  { value: "REVIEW", label: "Needs review" },
  { value: "ALL", label: "All Sellable" },
  { value: "PUBLIC", label: "Public" },
  { value: "HIDDEN", label: "Hidden" },
  { value: "FEATURED", label: "Featured" },
];

const stockLabels: Record<PublicInventoryAvailability, string> = {
  IN_STOCK: "In Stock",
  COMING_SOON: "Coming Soon",
  LOW_STOCK: "Low Stock",
  SOLD_OUT: "Sold Out",
};

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

function money(value: number | null) {
  return value === null ? "Not set" : currencyFormatter.format(value);
}

function draftsFrom(items: AdminPublicListingItem[]) {
  return Object.fromEntries(
    items.map((item) => [
      item.id,
      {
        assignSlug: false,
        publicType: item.publicType ?? "",
        publicLanguage: item.publicLanguage ?? "",
        showWhenSoldOut: Boolean(item.showWhenSoldOut),
        approvedImageUrl: item.publicImageApproved ? item.imageUrl : null,
        useExpectedPriceFallback: item.useExpectedPriceFallback !== false,
        displayName: item.displayName ?? "",
        shortDescription: item.shortDescription ?? "",
        publicPrice: item.publicPrice === null ? "" : String(item.publicPrice),
        compareAtPrice: item.compareAtPrice === null ? "" : String(item.compareAtPrice),
        publicVisible: item.publicVisible,
        featured: item.featured,
      },
    ]),
  ) as Record<number, ListingDraft>;
}

function fallbackPrice(item: { useExpectedPriceFallback?: boolean; expectedSalePrice: number | null }) {
  return item.useExpectedPriceFallback === false ? null : item.expectedSalePrice;
}

function publicPriceFrom(value: string) {
  return value.trim() === "" ? null : Number(value);
}

function draftListing(item: AdminPublicListingItem, draft: ListingDraft) {
  return { ...item, ...draft, active: true, sellable: true, publicPrice: publicPriceFrom(draft.publicPrice) };
}

function readiness(item: AdminPublicListingItem, draft: ListingDraft) {
  const state = draftListing(item, draft);
  const issues = listingIssues(state);
  if (issues.length) return issues.join(" / ");
  if (!draft.publicVisible) return "Ready to publish";
  if (!item.publicSlug) {
    return draft.assignSlug || !item.publicVisible ? "URL assigned on save" : "Review listing and save for URL";
  }
  if (!listingEligibility(state).eligible) return item.stockStatus === "COMING_SOON" ? "Waiting for receipt" : "Hidden while sold out";
  if (item.imageUrl && draft.approvedImageUrl !== item.imageUrl) return "Ready with placeholder / image pending";
  return "Ready for storefront";
}

export default function PublicListingManager({
  onClose,
}: {
  onClose: () => void;
}) {
  const client = useQueryClient();
  const listing = adminQuery.listings();
  const query = useQuery(listing);
  const items = useMemo(() => query.data ?? [], [query.data]);
  const baseline = useMemo(() => draftsFrom(items), [items]);
  const [overrides, setDrafts] = useState<Record<number, Partial<ListingDraft>>>({});
  const drafts = useMemo(() => Object.fromEntries(Object.entries(baseline).map(([id, item]) =>
    [id, { ...item, ...overrides[Number(id)] }]
  )), [baseline, overrides]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState<ListingFilter>("ALL");
  const [search, setSearch] = useState("");
  const loading = query.isPending;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [bulkImagesOpen, setBulkImagesOpen] = useState(false);

  const dirtyIds = useMemo(() => {
    const dirty = new Set<number>();

    for (const item of items) {
      const draft = drafts[item.id];
      if (!draft) continue;

      const draftPrice = publicPriceFrom(draft.publicPrice);
      if (
        (draft.displayName.trim() || null) !== item.displayName ||
        (draft.shortDescription.trim() || null) !== item.shortDescription ||
        draft.publicVisible !== item.publicVisible ||
        draft.featured !== item.featured ||
        (draft.assignSlug && draft.publicVisible && !item.publicSlug) ||
        draft.publicType.trim() !== baseline[item.id].publicType ||
        draft.publicLanguage.trim() !== baseline[item.id].publicLanguage ||
        draft.showWhenSoldOut !== baseline[item.id].showWhenSoldOut ||
        draft.approvedImageUrl !== baseline[item.id].approvedImageUrl ||
        draft.useExpectedPriceFallback !== baseline[item.id].useExpectedPriceFallback ||
        draftPrice !== item.publicPrice ||
        publicPriceFrom(draft.compareAtPrice) !== item.compareAtPrice
      ) {
        dirty.add(item.id);
      }
    }

    return dirty;
  }, [baseline, drafts, items]);

  const visibleItems = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();

    return items.filter((item) => {
      const draft = drafts[item.id];
      const searchableName = `${item.internalName} ${draft?.displayName ?? ""}`.toLocaleLowerCase();
      if (!draft || (query && !searchableName.includes(query))) {
        return false;
      }

      // Keep a row in the review queue while its corrections are still unsaved.
      if (filter === "REVIEW") return Boolean(listingIssues(item).length ||
        item.useExpectedPriceFallback === false || (item.publicVisible && !item.publicSlug) ||
        (item.imageUrl && !item.publicImageApproved));
      if (filter === "PUBLIC") return draft.publicVisible;
      if (filter === "HIDDEN") return !draft.publicVisible;
      if (filter === "FEATURED") return draft.featured;
      return true;
    });
  }, [drafts, filter, items, search]);

  const previewItem = previewId === null ? null : items.find((item) => item.id === previewId) ?? null;

  const allVisibleSelected =
    visibleItems.length > 0 &&
    visibleItems.every((item) => selectedIds.has(item.id));

  function updateDraft(productId: number, update: Partial<ListingDraft>) {
    setSuccess(null);
    setDrafts((current) => ({
      ...current,
      [productId]: {
        ...current[productId],
        ...update,
      },
    }));
  }

  function updatePublicPrice(item: AdminPublicListingItem, value: string) {
    const draft = drafts[item.id];
    const nextPrice = publicPriceFrom(value);
    const previousDisplayPrice = effectivePublicPrice(item);
    const currentCompareAt = publicPriceFrom(draft.compareAtPrice);
    const suggestedCompareAt = nextPrice === null || !isValidPublicMoney(nextPrice)
      ? currentCompareAt
      : suggestedCompareAtPrice(previousDisplayPrice, nextPrice, currentCompareAt);
    updateDraft(item.id, {
      publicPrice: value,
      ...(value === "" && item.publicPrice !== null ? { useExpectedPriceFallback: true } : {}),
      ...(suggestedCompareAt !== currentCompareAt && suggestedCompareAt !== null
        ? { compareAtPrice: suggestedCompareAt.toFixed(2) }
        : {}),
    });
  }

  function toggleSelected(productId: number) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }

  function toggleAllVisible() {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allVisibleSelected) {
        visibleItems.forEach((item) => next.delete(item.id));
      } else {
        visibleItems.forEach((item) => next.add(item.id));
      }
      return next;
    });
  }

  function applyBulk(update: Partial<ListingDraft>) {
    if (selectedIds.size === 0) return;
    setSuccess(null);
    setDrafts((current) => {
      const next = { ...current };
      selectedIds.forEach((productId) => {
        if (baseline[productId]) {
          next[productId] = { ...next[productId], ...update };
        }
      });
      return next;
    });
  }

  function requestClose() {
    if (dirtyIds.size > 0) {
      setError("You have unsaved listing changes. Save them or use Discard Changes & Close.");
      return;
    }
    onClose();
  }

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) {
        requestClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  });

  async function saveChanges() {
    const updates: AdminPublicListingUpdate[] = [];

    for (const item of items) {
      if (!dirtyIds.has(item.id)) continue;
      const draft = drafts[item.id];
      const original = baseline[item.id];
      const publicPrice = publicPriceFrom(draft.publicPrice);
      const compareAtPrice = publicPriceFrom(draft.compareAtPrice);

      if (
        publicPrice !== null &&
        !isValidPublicMoney(publicPrice)
      ) {
        setError(`Enter a valid public price for ${item.internalName}.`);
        return;
      }

      if (
        compareAtPrice !== null &&
        !isValidPublicMoney(compareAtPrice)
      ) {
        setError(`Enter a valid compare-at price for ${item.internalName}.`);
        return;
      }

      if (draft.displayName.trim().length > 160) {
        setError(`Display name is too long for ${item.internalName}.`);
        return;
      }

      if (draft.shortDescription.trim().length > 240) {
        setError(`Short description is too long for ${item.internalName}.`);
        return;
      }

      const issues = listingIssues(draftListing(item, draft));
      if ((draft.publicVisible || draft.featured) && issues.length) {
        setError(item.internalName + ": " + issues.join(". ") + ".");
        return;
      }
      if (draft.approvedImageUrl && draft.approvedImageUrl !== item.imageUrl) {
        setError("Review the replacement image for " + item.internalName + ".");
        return;
      }
      updates.push({
        id: item.id,
        ...(draft.publicType.trim() !== original.publicType ? { publicType: draft.publicType.trim() || null } : {}),
        ...(draft.publicLanguage.trim() !== original.publicLanguage ? { publicLanguage: draft.publicLanguage.trim() || null } : {}),
        ...(draft.showWhenSoldOut !== original.showWhenSoldOut ? { showWhenSoldOut: draft.showWhenSoldOut } : {}),
        ...(draft.useExpectedPriceFallback && item.useExpectedPriceFallback === false ? { useExpectedPriceFallback: true } : {}),
        ...(draft.approvedImageUrl !== original.approvedImageUrl ? { approvedImageUrl: draft.approvedImageUrl } : {}),
        ...(draft.displayName.trim() !== (item.displayName ?? "") || draft.assignSlug
          ? { displayName: draft.displayName.trim() || null } : {}),
        ...(draft.shortDescription.trim() !== (item.shortDescription ?? "") ? { shortDescription: draft.shortDescription.trim() || null } : {}),
        ...(publicPrice !== item.publicPrice ? { publicPrice } : {}),
        ...(compareAtPrice !== item.compareAtPrice ? { compareAtPrice } : {}),
        ...(draft.publicVisible !== item.publicVisible ? { publicVisible: draft.publicVisible } : {}),
        ...(draft.featured !== item.featured ? { featured: draft.featured } : {}),
      });
    }

    if (updates.length === 0) return;

    try {
      setSaving(true);
      setError(null);
      setSuccess(null);
      const response = await adminFetch("/api/products/public-listings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
      const body = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(body?.error ?? "Public listings could not be saved.");
      }

      const savedCount = updates.length;
      setSelectedIds(new Set());
      setSuccess(
        `${savedCount} ${savedCount === 1 ? "listing" : "listings"} saved.`,
      );
      const submitted = new Set(updates.map(update => update.id));
      const sent = new Map(updates.map(update => [update.id, update]));

      setConfirmedAdminData(client, listing.queryKey, current => current?.map(item => {
        const update = sent.get(item.id);
        return update ? { ...item, ...update,
          publicImageApproved: update.approvedImageUrl === undefined ? item.publicImageApproved :
            Boolean(item.imageUrl && update.approvedImageUrl === item.imageUrl),
        } : item;
      }));
      setDrafts(current => Object.fromEntries(Object.entries(current).filter(([id, draft]) =>
        !submitted.has(Number(id)) || draft !== overrides[Number(id)]
      )));
      void client.invalidateQueries({ queryKey: listing.queryKey, exact: true });
      void client.invalidateQueries({ queryKey: adminQuery.products().queryKey, exact: true });
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Public listings could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="modal-backdrop public-listing-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) requestClose();
      }}
    >
      <section
        className="modal-surface public-listing-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="public-listing-title"
      >
        <header className="public-listing-header">
          <div>
            <span>Customer site merchandising</span>
            <h2 id="public-listing-title">Manage Public Listings</h2>
            <p>Review customer details and pricing. Clear an override to follow Expected Sale Price. Images require separate approval.</p>
          </div>
          <div className="public-listing-header__summary">
            <span><strong>{items.filter(item => listingEligibility(draftListing(item, drafts[item.id])).eligible).length}</strong> eligible</span>
            <span><strong>{items.filter(item => listingEligibility(draftListing(item, drafts[item.id])).featured).length}</strong> featured</span>
            <button type="button" className="secondary-button public-listing-bulk-upload" onClick={() => setBulkImagesOpen(true)}>Bulk Upload Images</button>
          </div>
          <button type="button" aria-label="Close public listing manager" onClick={requestClose}>
            &times;
          </button>
        </header>

        <div className="public-listing-controls">
          <input
            type="search"
            aria-label="Search sellable products"
            placeholder="Search products"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div className="public-listing-filters" aria-label="Listing filters">
            {filters.map((option) => (
              <button
                key={option.value}
                type="button"
                className={filter === option.value ? "is-active" : undefined}
                aria-pressed={filter === option.value}
                onClick={() => setFilter(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="public-listing-bulk">
          <label>
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={toggleAllVisible}
              disabled={visibleItems.length === 0}
            />
            Select all shown
          </label>
          <span>{selectedIds.size} selected</span>
          <div>
            <button type="button" disabled={selectedIds.size === 0} onClick={() => applyBulk({ publicVisible: true })}>Make Public</button>
            <button type="button" disabled={selectedIds.size === 0} onClick={() => applyBulk({ publicVisible: false, featured: false })}>Hide</button>
            <button type="button" disabled={selectedIds.size === 0} onClick={() => applyBulk({ featured: true })}>Feature</button>
            <button type="button" disabled={selectedIds.size === 0} onClick={() => applyBulk({ featured: false })}>Unfeature</button>
          </div>
        </div>

        {(error || success) && (
          <div
            className={error ? "public-listing-notice is-error" : "public-listing-notice is-success"}
            role={error ? "alert" : "status"}
          >
            {error ?? success}
          </div>
        )}

        {previewItem && drafts[previewItem.id] && <aside className="public-listing-preview" aria-label={`Customer preview for ${previewItem.internalName}`}>
          <ProductImage className="public-listing-preview__image" variant="admin-preview" src={drafts[previewItem.id].approvedImageUrl === previewItem.imageUrl ? previewItem.imageUrl : null} alt="" />
          <div>
            <span>{previewItem.recentPriceDrop ? "Recent Price Drop" : stockLabels[previewItem.stockStatus]}</span>
            <h3>{drafts[previewItem.id].displayName.trim() || "Customer name required"}</h3>
            {drafts[previewItem.id].shortDescription.trim() && <p>{drafts[previewItem.id].shortDescription.trim()}</p>}
            <strong>{money(effectivePublicPrice(draftListing(previewItem, drafts[previewItem.id])))}</strong>
            {publicPriceFrom(drafts[previewItem.id].compareAtPrice) !== null && <del>{money(publicPriceFrom(drafts[previewItem.id].compareAtPrice))}</del>}
          </div>
          <button type="button" aria-label="Close customer preview" onClick={() => setPreviewId(null)}>&times;</button>
        </aside>}

        <div className="public-listing-content">
          {query.isFetching && query.data && <p role="status">Refreshing listings...</p>}
          {query.error && query.data && <p role="alert">{query.error.message} <button type="button" onClick={() => void query.refetch()}>Retry</button></p>}
          {loading ? (
            <div className="public-listing-state" role="status">Loading sellable products...</div>
          ) : query.error && items.length === 0 ? (
            <div className="public-listing-state">
              <strong>Listings unavailable</strong>
              <button type="button" className="secondary-button" onClick={() => void query.refetch()}>Try Again</button>
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="public-listing-state">
              <strong>No matching sellable products</strong>
              <span>Try another search or listing filter.</span>
            </div>
          ) : (
            <div className="public-listing-rows">
              <div className="public-listing-row public-listing-row--head" aria-hidden="true">
                <span />
                <span>Image</span>
                <span>Customer name</span>
                <span>Description</span>
                <span>Stock</span>
                <span>Expected Price</span>
                <span>Public Price</span>
                <span>Compare-at</span>
                <span>Public</span>
                <span>Featured</span>
              </div>
              {visibleItems.map((item) => {
                const draft = drafts[item.id];
                return (
                  <article
                    className={`public-listing-row${dirtyIds.has(item.id) ? " is-dirty" : ""}`}
                    key={item.id}
                  >
                    <label className="public-listing-select">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(item.id)}
                        onChange={() => toggleSelected(item.id)}
                        aria-label={`Select ${item.internalName}`}
                      />
                    </label>
                    <ProductImageManager
                      compact
                      productId={item.id}
                      productName={draft.displayName.trim() || item.internalName}
                      imageUrl={item.imageUrl}
                      onImageChange={(imageUrl) => {
                        updateDraft(item.id, { approvedImageUrl: null });
                        setConfirmedAdminData(client, listing.queryKey, current => current?.map(candidate =>
                          candidate.id === item.id ? { ...candidate, imageUrl, publicImageApproved: false } : candidate
                        ));
                        void client.invalidateQueries({ queryKey: adminQuery.products().queryKey, exact: true });
                        setSuccess(imageUrl ? "Product image saved." : "Product image removed.");
                      }}
                    />
                    <div className="public-listing-product">
                      <input
                        type="text"
                        maxLength={160}
                        value={draft.displayName}
                        onChange={(event) => updateDraft(item.id, { displayName: event.target.value })}
                        aria-label={`Display name for ${item.internalName}`}
                        placeholder={item.internalName}
                      />
                      <small>Internal: {item.internalName}</small>
                      {item.useExpectedPriceFallback === false && item.publicPrice !== null &&
                        <strong className="listing-readiness">Review existing override before clearing</strong>}
                      {!draft.displayName && <button type="button" className="public-listing-preview-button"
                        onClick={() => updateDraft(item.id, { displayName: item.internalName.slice(0, 160) })}>Use product name</button>}
                      <small>{item.publicSlug ? "/inventory/" + item.publicSlug : "URL assigned on publication"}</small>
                      {draft.publicVisible && !item.publicSlug && !draft.assignSlug && !listingIssues(draftListing(item, draft)).length && (
                        <button type="button" className="public-listing-preview-button"
                          onClick={() => updateDraft(item.id, { assignSlug: true })}>Confirm listing for URL</button>
                      )}
                      <strong className="listing-readiness">{readiness(item, draft)}</strong>
                      {dirtyIds.has(item.id) && <span>Unsaved</span>}
                      <button type="button" className="public-listing-preview-button" onClick={() => setPreviewId(item.id)}>Preview</button>
                    </div>
                    <div className="public-listing-description">
                      <label>
                      <input
                        type="text"
                        maxLength={240}
                        value={draft.shortDescription}
                        onChange={(event) => updateDraft(item.id, { shortDescription: event.target.value })}
                        aria-label={`Short description for ${item.internalName}`}
                        placeholder="Add a short customer description"
                      />
                        <small>{draft.shortDescription.length}/240</small>
                      </label>
                      <div className="listing-metadata">
                        <input aria-label={`Public type for ${item.internalName}`} placeholder="Product type" maxLength={80}
                          value={draft.publicType} onChange={e => updateDraft(item.id, { publicType: e.target.value })} />
                        <input aria-label={`Language for ${item.internalName}`} placeholder="Language" maxLength={60}
                          value={draft.publicLanguage} onChange={e => updateDraft(item.id, { publicLanguage: e.target.value })} />
                      </div>
                      <label><input type="checkbox" checked={draft.showWhenSoldOut}
                        onChange={e => updateDraft(item.id, { showWhenSoldOut: e.target.checked })} /> Show when sold out</label>
                      {item.imageUrl ? (
                        <label><input type="checkbox" checked={draft.approvedImageUrl === item.imageUrl}
                          onChange={e => updateDraft(item.id, { approvedImageUrl: e.target.checked ? item.imageUrl : null })} /> Approve current image</label>
                      ) : <small>Placeholder image</small>}
                      {!draft.useExpectedPriceFallback && !draft.publicPrice && (
                        <button type="button" onClick={() => updateDraft(item.id, { useExpectedPriceFallback: true })}>
                          Use Expected Sale Price
                        </button>
                      )}
                    </div>
                    <span className={`public-listing-stock is-${item.stockStatus.toLowerCase()}`}>
                      {stockLabels[item.stockStatus]}
                    </span>
                    <div className="public-listing-expected">
                      <small>Expected</small>
                      <strong>{money(item.expectedSalePrice)}</strong>
                    </div>
                    <label className="public-listing-price">
                      <span>$</span>
                      <input
                        type="number"
                        min="0"
                        max="99999999.99"
                        step="0.01"
                        value={draft.publicPrice}
                        onChange={(event) => updatePublicPrice(item, event.target.value)}
                        aria-label={`Public price for ${item.internalName}`}
                        placeholder={fallbackPrice(draftListing(item, draft))?.toFixed(2) ?? "Not set"}
                      />
                      <small>
                        {money(effectivePublicPrice(draftListing(item, draft)))} &middot; {draft.publicPrice.trim()
                          ? "Override" : draft.useExpectedPriceFallback ? "Expected" : "Default disabled"}
                      </small>
                    </label>
                    <label className="public-listing-price public-listing-price--compare">
                      <span>$</span>
                      <input
                        type="number"
                        min="0"
                        max="99999999.99"
                        step="0.01"
                        value={draft.compareAtPrice}
                        onChange={(event) => updateDraft(item.id, { compareAtPrice: event.target.value })}
                        aria-label={`Compare-at price for ${item.internalName}`}
                        placeholder="Optional"
                      />
                      <small>
                        {(() => {
                          const price = publicPriceFrom(draft.publicPrice);
                          const compare = publicPriceFrom(draft.compareAtPrice);
                          const pendingPriceChange = price !== item.publicPrice || compare !== item.compareAtPrice;
                          if (price !== null && compare !== null && compare > price && pendingPriceChange) {
                            return "Recent Price Drop after save";
                          }
                          if (item.recentPriceDrop && !pendingPriceChange) return "Recent Price Drop active";
                          return compare === null ? "No reference price" : "Reference price only";
                        })()}
                      </small>
                    </label>
                    <label className="public-listing-switch">
                      <input
                        type="checkbox"
                        aria-label={`Publish ${item.internalName}`}
                        checked={draft.publicVisible}
                        onChange={(event) => updateDraft(item.id, { publicVisible: event.target.checked, ...(!event.target.checked ? { featured: false } : {}) })}
                      />
                      <span aria-hidden="true" />
                      <small>{draft.publicVisible ? "Public" : "Hidden"}</small>
                    </label>
                    <label className="public-listing-switch">
                      <input
                        type="checkbox"
                        aria-label={`Feature ${item.internalName}`}
                        checked={draft.featured}
                        onChange={(event) => updateDraft(item.id, { featured: event.target.checked })}
                      />
                      <span aria-hidden="true" />
                      <small>{draft.featured ? "Featured" : "Standard"}</small>
                    </label>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        <footer className="public-listing-footer">
          <div>
            <strong>{dirtyIds.size}</strong>{" "}
            {dirtyIds.size === 1 ? "product has" : "products have"} unsaved changes
          </div>
          <div>
            <button type="button" className="secondary-button" disabled={saving} onClick={dirtyIds.size > 0 ? onClose : requestClose}>
              {dirtyIds.size > 0 ? "Discard Changes & Close" : "Close"}
            </button>
            <button type="button" className="primary-button" disabled={saving || dirtyIds.size === 0} onClick={() => void saveChanges()}>
              {saving ? "Saving..." : `Save Changes${dirtyIds.size > 0 ? ` (${dirtyIds.size})` : ""}`}
            </button>
          </div>
        </footer>
      </section>
      {bulkImagesOpen && <BulkProductImageUpload onClose={() => setBulkImagesOpen(false)} />}
    </div>
  );
}
