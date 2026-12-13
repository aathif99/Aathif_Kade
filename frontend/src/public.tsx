import { AccountNav } from "./account-nav";
import { useState } from "react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import {
  Menu,
  X,
  Leaf,
  Search,
  MapPin,
  Phone,
  Clock,
  MessageCircle,
  Tags,
  Layers3,
} from "lucide-react";
import type { PublicData } from "./api";
import { Brand, Empty, Field, Photo } from "./ui";
import { money, stamp } from "../../shared/types";
const nav = [
  ["/", "Home"],
  ["/products", "Products"],
  ["/prices", "Today’s Prices"],
  ["/contact", "Contact"],
];
function Catalogue({
  data,
  home = false,
}: {
  data: PublicData;
  home?: boolean;
}) {
  const Heading = home ? "h2" : "h1";
  return (
    <section className="catalog section wrap" id="catalogue">
      <div className="sectionhead">
        <div>
          <p className="eyebrow">
            <Leaf size={15} />
            Product catalogue
          </p>
          <Heading className="display">
            {home ? "Explore our products" : "Our products"}
          </Heading>
        </div>
        {home ? (
          <Link className="textlink" to="/products">
            View all products
          </Link>
        ) : null}
      </div>
      {!data.categories.length ? (
        <Empty>
          Product categories will appear here when the owner publishes the
          catalogue.
        </Empty>
      ) : (
        <div className="cards">
          {data.categories.slice(0, home ? 4 : undefined).map((c) => {
            const count = data.products.filter(
              (p) => p.categoryId === c.id,
            ).length;
            return (
              <article className="card" key={c.id}>
                <Photo url={c.image} name={c.name} />
                <div>
                  <small>
                    <Layers3 size={14} />
                    {count} {count === 1 ? "variety" : "varieties"}
                  </small>
                  <h2>{c.name}</h2>
                  <Link
                    className="textlink"
                    to={"/products?category=" + encodeURIComponent(c.id)}
                  >
                    View Products
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
function Products({ data }: { data: PublicData }) {
  const loc = useLocation();
  const id = new URLSearchParams(loc.search).get("category");
  const c = data.categories.find((c) => c.id === id);
  if (!c) return <Catalogue data={data} />;
  const ps = data.products.filter((p) => p.categoryId === id);
  return (
    <section className="section wrap">
      <Link className="textlink" to="/products">
        All categories
      </Link>
      <h1>{c.name}</h1>
      <div className="cards">
        {ps.map((p) => (
          <article className="card" key={p.id}>
            <Photo url={p.image} name={p.name} />
            <div>
              <h2>{p.name}</h2>
              <span>Traded by {p.unit}</span>
            </div>
          </article>
        ))}
      </div>
      {!ps.length && <Empty>No varieties added yet.</Empty>}
    </section>
  );
}
function Prices({ data }: { data: PublicData }) {
  const [q, search] = useState(""),
    [cat, filter] = useState("");
  const rows = data.products.filter(
    (p) =>
      p.buy !== null &&
      (!cat || cat === p.categoryId) &&
      [p.name, data.categories.find((c) => c.id === p.categoryId)?.name]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  return (
    <section className="section wrap">
      <p className="eyebrow">
        <Tags size={16} />
        Buying price board
      </p>
      <h1>Today’s Prices</h1>
      <div className="filters">
        <Field label="Search prices">
          <div className="search">
            <Search aria-hidden="true" />
            <input
              value={q}
              onChange={(e) => search(e.target.value)}
              placeholder="Search products"
            />
          </div>
        </Field>
        <Field label="Category">
          <select value={cat} onChange={(e) => filter(e.target.value)}>
            <option value="">All categories</option>
            {data.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {data.demo && (
        <p className="hint">Practice catalogue · Prices are illustrative.</p>
      )}
      {rows.map((p) => (
        <article key={p.id} className="priceRow">
          <div className="thumb">
            <Photo url={p.image} name={p.name} small />
          </div>
          <div>
            <small>
              {data.categories.find((c) => c.id === p.categoryId)?.name}
            </small>
            <h3>{p.name}</h3>
          </div>
          <div className="price">
            <strong>{money(p.buy!)}</strong> / {p.unit}
            <small>Updated {stamp(p.priceUpdated)}</small>
          </div>
        </article>
      ))}
      {!rows.length && (
        <Empty>
          {q || cat
            ? "No prices match your search."
            : "Buying prices will appear when the owner publishes them."}
        </Empty>
      )}
    </section>
  );
}
export function Public({ data }: { data: PublicData }) {
  const [open, set] = useState(false),
    { brand: b } = data;
  const links = nav.map(([url, label]) => (
    <NavLink key={url} end to={url} onClick={() => set(false)}>
      {label}
    </NavLink>
  ));
  return (
    <div className="public">
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header className="mast">
        <div className="wrap">
          <Link to="/" aria-label={b.name + " home"}>
            <Brand brand={b} />
          </Link>
          <nav
            aria-label="Main"
            className={open ? "toplinks open" : "toplinks"}
          >
            {links}
          </nav>
          <AccountNav data={data} />
          <button
            className="mobiletoggle iconbtn"
            aria-label="Toggle navigation"
            aria-expanded={open}
            onClick={() => set(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <main id="content">
        <Routes>
          <Route
            index
            element={
              <>
                <section className="hero">
                  <div className="heroText">
                    <p className="eyebrow">
                      <span className="line" />
                      Agricultural trading · Sri Lanka
                    </p>
                    <h1>
                      {b.tagline ===
                      "Rooted in Agriculture. Built on Trust." ? (
                        <>
                          <span>Rooted in</span> Agriculture.
                          <br />
                          <em>Built on Trust.</em>
                        </>
                      ) : (
                        b.tagline
                      )}
                    </h1>
                    <p>{b.description}</p>
                    <div className="actions">
                      <Link className="btn primary" to="/prices">
                        <Tags size={18} />
                        Today’s Buying Prices
                      </Link>
                      <Link className="btn secondary" to="/products">
                        Explore Our Products
                      </Link>
                    </div>
                  </div>
                  <div className="heroImage">
                    <img
                      src="/brand/spice-hero-960.webp"
                      srcSet="/brand/spice-hero-480.webp 480w, /brand/spice-hero-960.webp 960w, /brand/spice-hero-1536.webp 1536w"
                      sizes="(max-width:760px) 100vw, 53vw"
                      alt="Peppercorns, cinnamon quills and green leaves in a woven basket"
                      fetchPriority="high"
                      width="1536"
                      height="1024"
                    />
                  </div>
                </section>
                <Catalogue home data={data} />
              </>
            }
          />
          <Route path="products" element={<Products data={data} />} />
          <Route path="prices" element={<Prices data={data} />} />
          <Route
            path="contact"
            element={
              <section className="section wrap">
                <p className="eyebrow">
                  <Leaf size={16} />
                  Contact
                </p>
                <h1>Contact the trading centre</h1>
                <div className="contactcard">
                  <Brand brand={b} />
                  {b.address && (
                    <p>
                      <MapPin />
                      {b.address}
                    </p>
                  )}
                  {b.phone && (
                    <a href={"tel:" + b.phone}>
                      <Phone />
                      {b.phone}
                    </a>
                  )}
                  {b.whatsapp && (
                    <a href={"https://wa.me/" + b.whatsapp.replace(/\D/g, "")}>
                      <MessageCircle />
                      {b.whatsapp}
                    </a>
                  )}
                  {b.hours && (
                    <p>
                      <Clock />
                      {b.hours}
                    </p>
                  )}
                  {b.maps && (
                    <a className="textlink" href={b.maps}>
                      Google Maps directions
                    </a>
                  )}
                  {![b.address, b.phone, b.whatsapp, b.hours, b.maps].some(
                    Boolean,
                  ) && (
                    <p>
                      Contact details will appear here once the owner adds them.
                    </p>
                  )}
                </div>
              </section>
            }
          />
          <Route
            path="*"
            element={
              <section className="section wrap">
                <h1>Page unavailable</h1>
                <Link to="/">Return home</Link>
              </section>
            }
          />
        </Routes>
      </main>
      <footer>
        <div className="wrap">
          <div>
            <Brand brand={b} />
            <p>{b.description}</p>
          </div>
          <div>
            {b.address && <p>{b.address}</p>}
            {b.phone && <a href={"tel:" + b.phone}>{b.phone}</a>}
            <small>
              © {new Date().getFullYear()} {b.name}
            </small>
          </div>
        </div>
      </footer>
    </div>
  );
}
