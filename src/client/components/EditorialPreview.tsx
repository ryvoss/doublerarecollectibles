import type { PublicAnnouncement, StorefrontNewsPost } from "../../shared/storefrontContent";
import "./EditorialPreview.css";

const typeLabels: Record<PublicAnnouncement["type"], string> = {
  NEWS: "News", NEW_RELEASE: "New release", PRICE_DROP: "Price drop", UPCOMING_SHOW: "Upcoming show", STORE_UPDATE: "Store update", DEAL_PROMOTION: "Deal / promotion",
};

export function AnnouncementCard({ item }: { item: PublicAnnouncement }) {
  return <article className="public-editorial-card">
    {item.imageUrl && <img src={item.imageUrl} alt="" loading="lazy" width="88" height="88" />}
    <div><span className={`public-editorial-label${item.type === "PRICE_DROP" ? " is-price-drop" : ""}`}>{typeLabels[item.type]}</span>
      <h3>{item.title}</h3><p>{item.summary}</p>
      <span className="public-editorial-card__footer">{item.date && <time dateTime={item.date}>{formatEditorialDate(item.date)}</time>}<span aria-hidden="true">{item.actionLabel || "Explore"} &rarr;</span></span>
    </div>
  </article>;
}

function formatEditorialDate(value: string) {
  if (!Number.isFinite(Date.parse(value))) return "Date to be confirmed";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(value));
}

export function NewsArticle({ post }: { post: StorefrontNewsPost }) {
  return <article className="public-news-article">
    <time dateTime={post.publishAt}>{formatEditorialDate(post.publishAt)}</time><h1>{post.title}</h1><p className="public-inner-page__lead">{post.summary}</p>
    {post.imageUrl && <img src={post.imageUrl} alt="" />}
    <div className="public-news-article__body">{post.body.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
  </article>;
}
