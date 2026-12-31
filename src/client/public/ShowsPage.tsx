import { showsForPreview } from "./showFixtures";
import type { MouseEvent } from "react";
import { chicagoDay, eventDates, showDate, upcomingSchedule } from "./showSchedule";
import type { StorefrontShow } from "./showSchedule";
import "./ShowsPage.css";

type ShowListProps = {
  onNavigate: (path: string) => void;
};

function ShowRow({ show, onNavigate }: { show: StorefrontShow; onNavigate: ShowListProps["onNavigate"] }) {
  const { first, last, days } = showDate(show);
  const dates = eventDates(show);
  const location = [show.city, show.state].filter(Boolean).join(", ");

  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.replaceState({ ...history.state, showsScroll: window.scrollY, showSlug: show.slug }, "");
    onNavigate(event.currentTarget.pathname);
    history.replaceState({ ...history.state, fromShows: true }, "");
  }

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
            onClick={open}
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

export default function ShowsPage({ onNavigate }: ShowListProps) {
  const today = chicagoDay(new Date());
  const shows = showsForPreview?.(today) ?? [];
  const { next, months } = upcomingSchedule(shows, today);

  return (
    <div className="store-shows">
      <h1>Upcoming Shows</h1>
      {next ? (
        <>
          <section className="store-next-show">
            <h2>
              {next.start < today ? "In progress" : "Next show"} &middot; {next.start.slice(0, 4)}
              <span>Preview data</span>
            </h2>
            <ul role="list">
              <ShowRow show={next} onNavigate={onNavigate} />
            </ul>
          </section>
          {[...months].map(([month, shows]) => (
            <section key={month}>
              <h2>{month}</h2>
              <ul role="list">
                {shows.map(show => <ShowRow key={show.id} show={show} onNavigate={onNavigate} />)}
              </ul>
            </section>
          ))}
        </>
      ) : <p>No upcoming shows have been published yet.</p>}
    </div>
  );
}
