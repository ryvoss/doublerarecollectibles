import { ShowForm, ShowPreview, type Show, type Visit } from "./ShowsPage";
import { useAdminInvalidation } from "../queries/queryClient";
import { chicagoDay } from "../../shared/publicShows";
import "../public/ShowsPage.css";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminQuery } from "../queries/adminQueries";
import { adminFetch } from "../adminFetch";
import { useState } from "react";
import type { ReactNode } from "react";
import PublicListingManager from "../components/PublicListingManager";
import BulkProductImageUpload from "../components/BulkProductImageUpload";
import type { PublicSiteConfiguration } from "../../shared/publicSite";
import "./PublicSiteManagerPage.css";

type ManagerTab = "HOME" | "PRODUCTS" | "SHOWS";

type StorefrontShow = {
  id: number;
  name: string;
  publicVisible: boolean;
  venue: string | null;
  location: string | null;
  boothInfo: string | null;
  publicNote: string | null;
  nextVisitDate: string | null;
  nextVisitStatus: "PLANNED" | "ACTIVE" | null;
};

const tabs: Array<{ id: ManagerTab; label: string }> = [
  { id: "HOME", label: "Homepage" },
  { id: "PRODUCTS", label: "Products" },
  { id: "SHOWS", label: "Shows" },
];

export default function PublicSiteManagerPage() {
  const site = useQuery(adminQuery.site<PublicSiteConfiguration>());
  const configuration = site.data;
  const [activeTab, setActiveTab] = useState<ManagerTab>("HOME");
  const [listingManagerOpen, setListingManagerOpen] = useState(false);
  const [bulkImagesOpen, setBulkImagesOpen] = useState(false);

  if (!configuration) return site.error
    ? <div className="site-manager-state" role="alert">{site.error.message} <button type="button" onClick={() => void site.refetch()}>Retry</button></div>
    : <div className="site-manager-state" role="status">Loading storefront settings...</div>;

  return (
    <div className="site-manager-page">
      <header className="page-heading site-manager-heading">
        <div><span className="eyebrow">CUSTOMER EXPERIENCE</span><h2>Storefront</h2><p>Manage public product listings and scheduled shows.</p></div>
        <a className="secondary-button site-manager-preview-link" href="/" target="_blank" rel="noreferrer">Open Storefront</a>
      </header>

      <nav className="site-manager-tabs" aria-label="Storefront sections">
        {tabs.map((tab) => <button key={tab.id} type="button" className={activeTab === tab.id ? "is-active" : undefined} aria-pressed={activeTab === tab.id} onClick={() => setActiveTab(tab.id)}>{tab.label}</button>)}
      </nav>

      {site.isFetching && <p role="status">Refreshing storefront settings...</p>}
      {site.error && <p role="alert">{site.error.message} <button type="button" onClick={() => void site.refetch()}>Retry</button></p>}

      {activeTab === "HOME" && (
        <section className="panel site-manager-panel">
          <ManagerSection title="Homepage" description="The homepage uses published visits and product listings.">
            <section className="site-manager-summary is-wide">
              <div>
                <h4>Next Show</h4>
                <p>{configuration.nextShow
                  ? configuration.nextShow.name + " / " + configuration.nextShow.date.slice(0, 10)
                  : "No upcoming public show scheduled."} Selected automatically from public visits in Shows.</p>
              </div>
              <div>
                <h4>Featured Products</h4>
                <p>Mark products as Featured in Products. The homepage shows up to four eligible in-stock selections.</p>
              </div>
              <div>
                <h4>Inventory Categories</h4>
                <p>Browse Inventory groups published items by the customer product type set in Products.</p>
              </div>
            </section>
          </ManagerSection>
        </section>
      )}
      {activeTab === "PRODUCTS" && (
        <section className="panel site-manager-panel">
          <ManagerSection title="Products" description="Set the public product type to group listings under Browse Inventory.">
            <div className="storefront-launch-card">
              <p>Manage publication, featured placement, pricing, descriptions, language, sold-out visibility and image approvals.</p>
              <div className="storefront-launch-card__actions">
                <button className="primary-button" type="button" onClick={() => setListingManagerOpen(true)}>Open Product Listings</button>
                <button className="secondary-button" type="button" onClick={() => setBulkImagesOpen(true)}>Bulk Upload Images</button>
              </div>
            </div>
          </ManagerSection>
        </section>
      )}
      {activeTab === "SHOWS" && <section className="panel site-manager-panel"><ShowsManager /></section>}
      {listingManagerOpen && <PublicListingManager onClose={() => setListingManagerOpen(false)} />}
      {bulkImagesOpen && <BulkProductImageUpload onClose={() => setBulkImagesOpen(false)} />}
    </div>
  );
}

function ShowsManager() {
  const list = useQuery(adminQuery.shows<Show[]>());
  const invalidate = useAdminInvalidation();
  const [createdId, setCreatedId] = useState<number | null>(null);
  const [selection, setSelection] = useState<{show?: Show; visit?: Visit} | null>(null);
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const shows = list.data ?? [];
  const active = shows.filter(show => show.active);
  const today = chicagoDay(new Date());
  const created = active.find(show => show.id === createdId);
  const visits = shows.flatMap(show => show.visits.map(visit => ({
    visit, show, start: visit.visitDate.slice(0, 10), end: visit.endDate?.slice(0, 10),
  }))).sort((a, b) => a.start.localeCompare(b.start) || a.visit.id - b.visit.id);
  const upcoming = visits.filter(item => (item.end || item.start) >= today);
  const past = visits.filter(item => (item.end || item.start) < today).reverse();

  function rows(items: typeof visits) {
    return items.map(({visit, show, start, end}) => <div className="calendar-item" key={visit.id}>
      <div className="calendar-row">
        <div><time dateTime={start}>{start}</time>{end && end !== start && <> to <time dateTime={end}>{end}</time></>}</div>
        <div><strong>{visit.publicName || "Unnamed visit"}</strong><small>Internal: {show.name}</small></div>
        <span>{visit.publicVisible && visit.publicName?.trim() ? "Published" : "Hidden"}</span>
        <div className="calendar-actions">
          <button type="button" className="secondary-button" disabled={!visit.publicName?.trim()} aria-expanded={previewId === visit.id}
            onClick={() => setPreviewId(previewId === visit.id ? null : visit.id)}>Preview</button>
          <button type="button" className="secondary-button" onClick={() => {setNotice(""); setPreviewId(null); setCreatedId(null); setSelection({show, visit});}}>Edit</button>
        </div>
      </div>
      {previewId === visit.id && <ShowPreview visit={visit} />}
    </div>);
  }

  return <ManagerSection title="Scheduled shows" description="Published visits appear on the storefront through their final day.">
    <div className="is-wide">
      {list.error && <p role="alert">{list.error.message} <button onClick={() => void list.refetch()}>Retry</button></p>}
      {list.isPending && <p role="status">Loading visits...</p>}
      {notice && <p role="status" className="site-manager-notice">{notice}</p>}
      {created && <button className="secondary-button" onClick={() => {
        setSelection({show: created}); setCreatedId(null);
      }}>Schedule first visit for {created.name}</button>}
      {selection ? <ShowForm storefront show={selection.show} editShow={false} visit={selection.visit}
        onCancel={() => setSelection(null)} onSaved={id => {
          invalidate("shows", "reports");
          if (!selection.show) {
            setSelection(null);
            setCreatedId(id);
            setNotice("Recurring show created. Schedule the first visit below.");
          } else {
            setSelection(null);
            setNotice("Visit saved.");
          }
        }} /> : <>
        <div className="calendar-actions">
          <label>Schedule a visit <select value="" onChange={event => {
            const show = active.find(item => item.id === Number(event.target.value));
            if (show) { setCreatedId(null); setSelection({show}); setNotice(""); setPreviewId(null); }
          }}>
            <option value="" disabled>Select recurring show</option>
            {active.map(show => <option key={show.id} value={show.id}>{show.name}</option>)}
          </select></label>
          <button className="secondary-button" type="button" onClick={() => {setCreatedId(null); setSelection({}); setNotice("");}}>Add Recurring Show</button>
        </div>
        {list.data && !upcoming.length && <p>No upcoming visits scheduled.</p>}
        {rows(upcoming)}
        {!!past.length && <details className="calendar-secondary"><summary>Past visits ({past.length})</summary>{rows(past)}</details>}
        <details className="calendar-secondary"><summary>Recurring defaults</summary><RecurringDefaults /></details>
      </>}
    </div>
  </ManagerSection>;
}

function RecurringDefaults() {
  const client = useQueryClient();
  const siteShows = useQuery(adminQuery.siteShows<StorefrontShow[]>());
  const [edits, setEdits] = useState<Record<number, Partial<StorefrontShow>>>({});
  const shows = (siteShows.data ?? []).map(show => ({ ...show, ...edits[show.id] }));
  const loading = siteShows.isPending;
  const [message, setMessage] = useState<string | null>(null);

  function updateShow(id: number, update: Partial<StorefrontShow>) {
    setEdits(current => ({ ...current, [id]: { ...current[id], ...update } }));
    setMessage(null);
  }
  async function saveShow(show: StorefrontShow) {
    const response = await adminFetch(`/api/site/shows/${show.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ publicVisible: show.publicVisible, venue: show.venue, location: show.location, boothInfo: show.boothInfo, publicNote: show.publicNote }) });
    const body = await response.json().catch(() => null) as { error?: string } | null;
    if (!response.ok) throw new Error(body?.error ?? "Show could not be saved.");
    void client.invalidateQueries({ queryKey: adminQuery.site<PublicSiteConfiguration>().queryKey, exact: true });
    await client.invalidateQueries({ queryKey: adminQuery.shows().queryKey, exact: true });
    void client.invalidateQueries({ queryKey: adminQuery.siteShows().queryKey, exact: true });
    setMessage(`${show.name} defaults saved.`);
  }

  return <div>
    <p>Defaults are copied to new visits only.</p>
    {siteShows.error && <p role="alert">{siteShows.error.message} <button type="button" onClick={() => void siteShows.refetch()}>Retry</button></p>}
    {message && <div className="site-manager-notice" role="status">{message}</div>}
    {loading ? <div className="site-manager-state is-wide">Loading shows...</div> : shows.length === 0 ? <div className="site-manager-state is-wide">No shows have been created.</div> : <div className="storefront-show-list is-wide">{shows.map((show) => <details className="storefront-show-card" key={show.id}>
      <summary>{show.name}</summary>
      <div><TextField label="Venue" value={show.venue ?? ""} maxLength={160} required={false} onChange={(value) => updateShow(show.id, { venue: value || null })} /><TextField label="City / Location" value={show.location ?? ""} maxLength={160} required={false} onChange={(value) => updateShow(show.id, { location: value || null })} /><TextField label="Booth / Table Info" value={show.boothInfo ?? ""} maxLength={120} required={false} onChange={(value) => updateShow(show.id, { boothInfo: value || null })} /><TextField multiline label="Public Note" value={show.publicNote ?? ""} maxLength={500} required={false} onChange={(value) => updateShow(show.id, { publicNote: value || null })} /></div>
      <footer><button type="button" className="primary-button" onClick={() => void saveShow(show).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Show could not be saved."))}>Save Defaults</button></footer>
    </details>)}</div>}
  </div>;
}

function ManagerSection({ children, description, title }: { children: ReactNode; description: string; title: string }) { return <div className="site-manager-section"><header><h3>{title}</h3><p>{description}</p></header><div className="site-manager-fields">{children}</div></div>; }

function TextField({ inputType = "text", label, maxLength, multiline = false, onChange, required = true, value }: { inputType?: "text" | "email" | "url"; label: string; maxLength: number; multiline?: boolean; onChange: (value: string) => void; required?: boolean; value: string }) {
  return <label className={multiline ? "site-manager-field is-wide" : "site-manager-field"}><span>{label}</span>{multiline ? <textarea required={required} maxLength={maxLength} value={value} onChange={(event) => onChange(event.target.value)} rows={4} /> : <input required={required} type={inputType} maxLength={maxLength} value={value} onChange={(event) => onChange(event.target.value)} />}<small>{value.length}/{maxLength}</small></label>;
}
