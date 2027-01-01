import { ShowStatus, type Calendar } from "./usePublicShows";
import type { MouseEvent } from "react";
import { eventDates, eventStatus } from "./showSchedule";
import type { StorefrontShow } from "./showSchedule";
import { eventWebsite, venueDirections } from "./showDestinations";

type ShowDetailProps = {
  calendar: Calendar;
  show?: StorefrontShow;
  today: string;
  onNavigate: (path: string) => void;
};

export default function ShowDetailPage({ calendar, show, today, onNavigate }: ShowDetailProps) {
  function follow(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const path = event.currentTarget.pathname;
    if (path === "/shows" && window.history.state?.fromShows) window.history.back();
    else onNavigate(path);
  }

  return (
    <div className="store-show-detail">
      <a className="store-back" href="/shows" onClick={follow}>Back to Shows</a>
      {calendar.loading || calendar.failed ? <ShowStatus calendar={calendar} /> : show ? <EventInformation show={show} today={today} onFollow={follow} /> : <h1>Show Not Found</h1>}
    </div>
  );
}

export function EventInformation({ show, today, onFollow, preview }: {
  preview?: boolean;
  show: StorefrontShow;
  today: string;
  onFollow?: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const { first, last } = eventDates(show);
  const place = [show.city, show.state].filter(Boolean).join(", ");
  const address = show.address || [place, show.postalCode].filter(Boolean).join(" ");
  const map = venueDirections(show);
  const website = eventWebsite(show.website);

  return (
    <article>
      <p className="store-show-status">{eventStatus(show, today)}</p>
      <h1>{show.name}</h1>
      <p className="store-show-when">
        <time dateTime={show.start}>{first}</time>
        {last && <> &ndash; <time dateTime={show.end}>{last}</time></>}
      </p>
      {show.hours && <p>{show.hours}</p>}
      {(show.venue || show.street || address) && (
        <section>
          <h2>{show.venue || "Location"}</h2>
          {show.street && <p>{show.street}</p>}
          {address && <p>{address}</p>}
          {map && <a href={map} target="_blank" rel="noopener noreferrer">Get Directions</a>}
        </section>
      )}
      {(show.admission || show.booth || show.notes || website) && (
        <section>
          <h2>Show information</h2>
          {show.admission && <p>Admission: {show.admission}</p>}
          {show.booth && <p>Find us: {show.booth}</p>}
          {show.notes && <p>{show.notes}</p>}
          {website && <a href={website} target="_blank" rel="noopener noreferrer">Official Event Website</a>}
        </section>
      )}
      {!preview && <div className="store-show-inventory">
        <a href="/inventory" onClick={onFollow}>Browse Inventory</a>
        <p>Inventory listings do not guarantee availability at this show.</p>
      </div>}
    </article>
  );
}
