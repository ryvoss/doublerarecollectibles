import "./PublicSite.css";

export default function PublicSite() {
  return (
    <div className="public-site">
      <header className="public-header">
        <div className="public-brand">
          <img src="/favicon.svg" alt="" width="40" height="40" />
          <h1>DOUBLE RARE <span>COLLECTIBLES</span></h1>
        </div>
      </header>
      <main />
    </div>
  );
}
