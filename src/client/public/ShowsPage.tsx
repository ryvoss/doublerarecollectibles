import { ShowStatus, type Calendar } from "./usePublicShows";
import type { MouseEvent } from "react";
import { eventDates, showDate } from "./showSchedule";
import type { StorefrontShow } from "./showSchedule";
import "./ShowsPage.css";

type ShowListProps = {
  calendar: Calendar;
  onNavigate: (path: string) => void;
};

export function ShowRow({ show, onOpen }: { show: StorefrontShow; onOpen: (event: MouseEvent<HTMLAnchorElement>) => void }) {
  const { first, last, days } = showDate(show);
  const dates = eventDates(show);
  const location = show.address || [show.city, show.state].filter(Boolean).join(", ");

  return (
    <li className="store-show">
      <div className="store-show-date">
        <time dateTime={show.start}>{first}</time>
        {last && <> &ndash; <time dateTime={show.end}>{last}</time></>}
      </div>
      <div>
        <h3>
          <a
            id={"show-" + show.slug}
            href={"/shows/" + show.slug}
            aria-label={show.name + ", " + dates.first + (dates.last ? " to " + dates.last : "")}
            onClick={onOpen}
          >
            {show.name}
          </a>
        </h3>
        {location && <p>{location}</p>}
        <p>{days}{show.hours && <> &middot; {show.hours}</>}</p>
      </div>
    </li>
  );
}

export default function ShowsPage({ calendar, onNavigate }: ShowListProps) {
  const { today, next, months } = calendar;

  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(event.currentTarget.pathname);
    history.replaceState({ ...history.state, fromShows: true }, "");
  }

  return (
    <div className="store-shows">
      <h1>Upcoming Shows</h1>
      {calendar.loading || calendar.failed ? <ShowStatus calendar={calendar} /> : next ? (
        <>
          <section className="store-next-show">
            <h2>
              {next.start < today ? "In progress" : "Next show"} &middot; {next.start.slice(0, 4)}
            </h2>
            <ul role="list">
              <ShowRow show={next} onOpen={open} />
            </ul>
          </section>
          {[...months].map(([month, shows]) => (
            <section key={month}>
              <h2>{month}</h2>
              <ul role="list">
                {shows.map(show => <ShowRow key={show.id} show={show} onOpen={open} />)}
              </ul>
            </section>
          ))}
        </>
      ) : <p>No upcoming shows have been published yet.</p>}
    </div>
  );
}
