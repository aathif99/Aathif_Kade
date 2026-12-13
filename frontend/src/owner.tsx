import { RegisteredUsers } from "./admin-customers";
import { Bell, Notifications, Inquiries } from "./portal-threads";
import { useEffect, useState, type ReactNode } from "react";
import {
  Link,
  NavLink,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  LayoutDashboard,
  Package,
  ShoppingBasket,
  ShoppingBag,
  Warehouse,
  Users,
  Wallet,
  FileText,
  Menu,
  CircleUserRound,
  Plus,
  Tags,
  HandCoins,
  Banknote,
  Receipt,
  ArrowDownToLine,
  ArrowUpFromLine,
  TrendingUp,
  PanelLeftClose,
  Ellipsis,
  Leaf,
  LogOut,
} from "lucide-react";
import { api, authClient, logout, type PublicData } from "./api";
import { Brand, Button, Dialog, Empty, Field, Photo, errorText } from "./ui";
import {
  CategoryForm,
  ProductForm,
  SettingsForm,
  ContactForm,
  EntryForm,
  ReceiptActions,
  SavedReceipt,
  type Saved,
} from "./forms";
import {
  money,
  stamp,
  day,
  docNo,
  status,
  labels,
  type State,
  type Kind,
  type Product,
  type Category,
  type EntrySummary,
} from "../../shared/types";
const modules = [
  ["dashboard", "Dashboard", LayoutDashboard],
  ["products", "Products", Package],
  ["purchases", "Purchases", ShoppingBasket],
  ["sales", "Sales", ShoppingBag],
  ["inventory", "Inventory", Warehouse],
  ["contacts", "Contacts & Payments", Users],
  ["cash", "Cash Book & Expenses", Wallet],
  ["reports", "Reports", FileText],
  ["users", "Registered Users", Users],
  ["inquiries", "Inquiries & Replies", Receipt],
] as const;
type Modal =
  | { type: "entry"; kind: Kind }
  | { type: "product"; item?: Product }
  | { type: "category"; item?: Category }
  | { type: "settings" | "contact" | "backup" | "more" | "logout" }
  | { type: "saved"; entry: Saved };
function download(name: string, data: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function History({
  entries,
  state,
}: {
  entries: EntrySummary[];
  state: State;
}) {
  const [limit, set] = useState(20),
    [receipt, show] = useState<EntrySummary>();
  return (
    <>
      {entries.length ? (
        entries.slice(0, limit).map((e) => (
          <div className="history" key={e.number}>
            <div>
              <strong>
                {labels[e.kind]} · {docNo(e.number)}
              </strong>
              <small>
                {state.contacts.find((c) => c.id === e.contactId)?.name ||
                  e.note ||
                  "Cash book"}{" "}
                · {stamp(e.created)}
              </small>
            </div>
            <div>
              <strong>{money(e.total)}</strong>
              <small>{status(e)}</small>
            </div>
            <button className="textlink" onClick={() => show(e)}>
              Receipt
            </button>
          </div>
        ))
      ) : (
        <Empty>No transactions recorded here yet.</Empty>
      )}
      {entries.length > limit && (
        <Button variant="secondary" onClick={() => set(limit + 20)}>
          Show more
        </Button>
      )}
      {receipt && (
        <Dialog title={docNo(receipt.number)} close={() => show(undefined)}>
          <ReceiptActions
            entry={receipt}
            brand={receipt.issuedBy}
            phone={
              state.contacts.find((c) => c.id === receipt.contactId)?.phone
            }
          />
        </Dialog>
      )}
    </>
  );
}
function Reports({ state }: { state: State }) {
  const today = day(new Date().toISOString()),
    [from, start] = useState(today.slice(0, 8) + "01"),
    [to, end] = useState(today);
  const rows = state.entries.filter(
    (e) => day(e.created) >= from && day(e.created) <= to,
  );
  const sum = (k: Kind) =>
      rows.filter((e) => e.kind === k).reduce((s, e) => s + e.total, 0),
    gross =
      sum("sale") -
      rows.filter((e) => e.kind === "sale").reduce((s, e) => s + e.cost, 0);
  function exportReport() {
    const csv = (vals: (string | number)[]) =>
      vals
        .map((x) =>
          typeof x === "number"
            ? String(x)
            : '"' +
              x.replace(/^[\s]*[=+@-]/, "'$&").replaceAll('"', '""') +
              '"',
        )
        .join(",");
    download(
      "trading-report.csv",
      [
        [state.brand.name],
        [from, to],
        [
          "Document",
          "Date (Sri Lanka)",
          "Type",
          "Total LKR",
          "Paid LKR",
          "Cash movement LKR",
          "Cost of goods sold LKR",
        ],
        ...rows.map((e) => [
          docNo(e.number),
          stamp(e.created),
          labels[e.kind],
          e.total / 100,
          e.paid / 100,
          e.cash / 100,
          e.kind === "sale" ? e.cost / 100 : 0,
        ]),
      ]
        .map(csv)
        .join("\r\n"),
      "text/csv",
    );
  }
  return (
    <>
      <div className="filters">
        <Field label="From">
          <input
            type="date"
            value={from}
            max={to}
            onChange={(e) => start(e.target.value)}
          />
        </Field>
        <Field label="To">
          <input
            type="date"
            value={to}
            min={from}
            onChange={(e) => end(e.target.value)}
          />
        </Field>
        <Button variant="secondary" onClick={exportReport}>
          Export CSV
        </Button>
      </div>
      <div className="metrics">
        {[
          ["Purchases", sum("purchase")],
          ["Sales", sum("sale")],
          ["Gross profit", gross],
          ["Expenses", sum("expense")],
          ["Profit after expenses", gross - sum("expense")],
        ].map(([label, total]) => (
          <div key={label}>
            <small>{label}</small>
            <strong>{money(Number(total))}</strong>
          </div>
        ))}
      </div>
      <h2>Report entries</h2>
      <History entries={rows} state={state} />
    </>
  );
}
export default function Owner({
  data,
  refreshPublic,
}: {
  data: PublicData;
  refreshPublic: () => Promise<void>;
}) {
  const [state, setState] = useState<State>(),
    [loading, wait] = useState(true),
    [modal, open] = useState<Modal>(),
    [mini, collapse] = useState(false),
    [profile, showProfile] = useState(false),
    [notice, notify] = useState(""),
    [error, fail] = useState("");
  const location = useLocation(),
    navigate = useNavigate(),
    slug = location.pathname.split("/")[2] || "dashboard",
    title =
      modules.find((m) => m[0] === slug)?.[1] ||
      (slug === "notifications" ? "Notifications" : "Page unavailable");
  const reload = async () => {
    setState(await api<State>("/owner/state"));
  };
  useEffect(() => {
    (async () => {
      if (data.auth) await authClient(data.auth);
      await reload();
    })()
      .catch((e) => {
        if (e.status !== 401) fail(errorText(e));
      })
      .finally(() => wait(false));
  }, [data.auth?.url]);
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => notify(""), 4500);
      return () => clearTimeout(t);
    }
  }, [notice]);
  if (loading) return <main className="loading">Loading owner workspace…</main>;
  if (!state)
    return error ? (
      <main className="loading">
        <p role="alert">{error}</p>
        <Link to="/admin/login">Owner sign in</Link>
      </main>
    ) : (
      <Navigate to="/admin/login" replace />
    );
  const s = state,
    close = () => open(undefined),
    done = async () => {
      await reload();
      await refreshPublic();
      close();
      notify("Changes saved.");
    },
    entry = (kind: Kind) => open({ type: "entry", kind });
  const today = day(new Date().toISOString()),
    daily = s.entries.filter((e) => day(e.created) === today),
    sales = daily.filter((e) => e.kind === "sale");
  const balances = new Map<string, number>();
  for (const e of s.entries)
    if (e.contactId)
      balances.set(e.contactId, (balances.get(e.contactId) || 0) + e.credit);
  const roleBalance = (role: string) =>
    s.contacts
      .filter((c) => c.role === role)
      .reduce((v, c) => v + (balances.get(c.id) || 0), 0);
  const cash = s.entries.reduce((v, e) => v + e.cash, 0);
  const stats = [
    [
      "Today’s purchases",
      daily
        .filter((e) => e.kind === "purchase")
        .reduce((v, e) => v + e.total, 0),
      ShoppingBasket,
    ],
    ["Today’s sales", sales.reduce((v, e) => v + e.total, 0), ShoppingBag],
    [
      "Today’s gross profit",
      sales.reduce((v, e) => v + e.total - e.cost, 0),
      TrendingUp,
    ],
    ["Available cash", cash, Wallet],
    ["To receive from buyers", roleBalance("buyer"), ArrowDownToLine],
    ["To pay to farmers", roleBalance("farmer"), ArrowUpFromLine],
  ] as const;
  const quick = [
    ["New Purchase", ShoppingBasket, () => entry("purchase")],
    ["New Sale", ShoppingBag, () => entry("sale")],
    ["Pay Farmer", HandCoins, () => entry("pay")],
    ["Receive Payment", Banknote, () => entry("receive")],
    ["Update Prices", Tags, () => navigate("/owner/products")],
    ["Add Expense", Receipt, () => entry("expense")],
  ] as const;
  const nav = (compact = false) =>
    modules.map(([url, label, Icon]) => (
      <NavLink
        key={url}
        to={"/admin/" + url}
        title={label}
        className={slug === url ? "current" : ""}
        onClick={() => {
          close();
          showProfile(false);
        }}
      >
        <Icon size={19} />
        {(!mini || compact) && <span>{label}</span>}
      </NavLink>
    ));
  const action = (label: string, fn: () => void) => (
    <Button onClick={fn}>
      <Plus size={16} />
      {label}
    </Button>
  );
  let content: ReactNode;
  if (slug === "dashboard")
    content = (
      <>
        <p className="muted">
          {new Date().toLocaleDateString("en-GB", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
            timeZone: "Asia/Colombo",
          })}
        </p>
        <div className="metrics">
          {stats.map(([label, v, I]) => (
            <div key={label}>
              <I size={20} />
              <small>{label}</small>
              <strong>{money(v)}</strong>
            </div>
          ))}
        </div>
        <h2>Quick actions</h2>
        <div className="quick">
          {quick.map(([label, I, fn]) => (
            <button key={label} onClick={fn}>
              <I size={19} />
              {label}
            </button>
          ))}
        </div>
        <h2>Recent transactions</h2>
        <History state={s} entries={s.entries.slice(0, 5)} />
      </>
    );
  else if (slug === "products")
    content = (
      <>
        <div className="actions">
          {action("Add category", () => open({ type: "category" }))}
          {s.categories.length > 0 &&
            action("Add product", () => open({ type: "product" }))}
        </div>
        {!s.categories.length && (
          <Empty>Add the first category to start your catalogue.</Empty>
        )}
        {s.categories.map((c) => (
          <section key={c.id} className="panel">
            <div className="spread">
              <h2>{c.name}</h2>
              <Button
                variant="quiet"
                onClick={() => open({ type: "category", item: c })}
              >
                Edit category
              </Button>
            </div>
            {s.products
              .filter((p) => p.categoryId === c.id)
              .map((p) => (
                <div className="history" key={p.id}>
                  <div className="productname">
                    <div className="thumb">
                      <Photo url={p.image} name={p.name} small />
                    </div>
                    <div>
                      <strong>{p.name}</strong>
                      <small>
                        {p.visible ? "Public price" : "Private price"}
                      </small>
                    </div>
                  </div>
                  <span>
                    {money(p.buy || 0)} / {p.unit}
                  </span>
                  <Button
                    variant="secondary"
                    onClick={() => open({ type: "product", item: p })}
                  >
                    Edit product
                  </Button>
                </div>
              ))}
          </section>
        ))}
      </>
    );
  else if (slug === "purchases" || slug === "sales") {
    const k = slug === "sales" ? "sale" : "purchase";
    content = (
      <>
        {action("New " + labels[k], () => entry(k))}
        <h2>Transaction history</h2>
        <History entries={s.entries.filter((e) => e.kind === k)} state={s} />
      </>
    );
  } else if (slug === "inventory")
    content = (
      <>
        {s.products.length ? (
          s.products.map((p) => (
            <article key={p.id} className="history">
              <div>
                <strong>{p.name}</strong>
                <small>
                  {s.categories.find((c) => c.id === p.categoryId)?.name}
                </small>
              </div>
              <div>
                <strong>
                  {(p.stock || 0) / 1000} {p.unit}
                </strong>
                <small>Stock value · {money(p.stockCost || 0)}</small>
              </div>
            </article>
          ))
        ) : (
          <Empty>Add products to track inventory.</Empty>
        )}
      </>
    );
  else if (slug === "contacts")
    content = (
      <>
        <div className="actions">
          {action("Add contact", () => open({ type: "contact" }))}
          {action("Pay Farmer", () => entry("pay"))}
          {action("Receive Payment", () => entry("receive"))}
        </div>
        <h2>Contact balances</h2>
        {s.contacts.length ? (
          s.contacts.map((c) => (
            <article className="history" key={c.id}>
              <div>
                <strong>{c.name}</strong>
                <small>
                  {c.role === "farmer" ? "Farmer" : "Wholesale buyer"} {c.phone}
                </small>
              </div>
              <strong>{money(balances.get(c.id) || 0)}</strong>
            </article>
          ))
        ) : (
          <Empty>No contacts added yet.</Empty>
        )}
        <h2>Payments</h2>
        <History
          state={s}
          entries={s.entries.filter((e) => ["pay", "receive"].includes(e.kind))}
        />
      </>
    );
  else if (slug === "cash")
    content = (
      <>
        <div className="metrics">
          <div>
            <small>Available cash</small>
            <strong>{money(cash)}</strong>
          </div>
        </div>
        <div className="actions">
          {action("Add Expense", () => entry("expense"))}
          {action("Cash deposit", () => entry("deposit"))}
          {action("Cash withdrawal", () => entry("withdraw"))}
        </div>
        <h2>Cash movements</h2>
        {s.entries
          .filter((e) => e.cash)
          .map((e) => (
            <div className="history" key={e.number}>
              <div>
                <strong>{labels[e.kind]}</strong>
                <small>
                  {docNo(e.number)} · {stamp(e.created)} {e.note}
                </small>
              </div>
              <strong>{money(e.cash)}</strong>
            </div>
          ))}
        {!s.entries.some((e) => e.cash) && (
          <Empty>No cash movements recorded.</Empty>
        )}
      </>
    );
  else if (slug === "reports") content = <Reports state={s} />;
  else if (slug === "users")
    content = <RegisteredUsers contacts={s.contacts} />;
  else if (slug === "inquiries") content = <Inquiries admin />;
  else if (slug === "notifications") content = <Notifications admin />;
  else content = <Link to="/owner/dashboard">Return to dashboard</Link>;
  const titles = {
    entry: modal?.type === "entry" ? labels[modal.kind] : "",
    product: "Product details",
    category: "Category details",
    settings: "Business settings",
    contact: "Add contact",
    backup: "Business backup",
    saved: "Transaction saved",
    more: "Navigation",
    logout: "Sign out?",
  };
  return (
    <div className={"workspace " + (mini ? "collapsed" : "")}>
      <aside>
        <Link to="/" title={s.brand.name}>
          {mini ? <Leaf /> : <Brand brand={s.brand} />}
        </Link>
        <nav>{nav()}</nav>
        <button onClick={() => collapse(!mini)} className="sidebutton">
          <PanelLeftClose size={18} />
          {!mini && "Collapse sidebar"}
        </button>
      </aside>
      <div className="workbody">
        <header className="worktop">
          <button
            className="iconbtn mobmenu"
            aria-label="Open navigation"
            onClick={() => open({ type: "more" })}
          >
            <Menu />
          </button>
          <span>{s.brand.name}</span>
          <Bell key={location.key} admin />
          <div className="profile">
            <button
              aria-expanded={profile}
              onClick={() => showProfile(!profile)}
            >
              <CircleUserRound />
              Owner
            </button>
            {profile && (
              <div className="profilemenu">
                {(
                  [
                    ["settings", "Business settings"],
                    ["backup", "Backups"],
                    ["logout", "Log out"],
                  ] as const
                ).map(([type, label]) => (
                  <button
                    key={type}
                    onClick={() => {
                      open({ type });
                      showProfile(false);
                    }}
                  >
                    {label}
                  </button>
                ))}
                <Link to="/">Public website</Link>
              </div>
            )}
          </div>
        </header>
        <main className="workcontent">
          <p className="eyebrow">
            <Leaf size={15} />
            {data.demo ? "Practice workspace" : "Owner workspace"}
          </p>
          <h1>{title}</h1>
          {content}
        </main>
      </div>
      <nav className="bottom">
        {(
          [
            ["dashboard", "Home", LayoutDashboard],
            ["purchases", "Purchases", ShoppingBasket],
            ["sales", "Sales", ShoppingBag],
            ["contacts", "Credit", Users],
          ] as const
        ).map(([u, l, I]) => (
          <NavLink key={u} to={"/admin/" + u}>
            <I size={18} />
            {l}
          </NavLink>
        ))}
        <button onClick={() => open({ type: "more" })}>
          <Ellipsis size={18} />
          More
        </button>
      </nav>
      {modal && (
        <Dialog title={titles[modal.type]} close={close}>
          {modal.type === "product" ? (
            <ProductForm item={modal.item} state={s} done={done} />
          ) : modal.type === "category" ? (
            <CategoryForm item={modal.item} done={done} />
          ) : modal.type === "settings" ? (
            <SettingsForm brand={s.brand} done={done} />
          ) : modal.type === "contact" ? (
            <ContactForm done={done} />
          ) : modal.type === "entry" ? (
            <EntryForm
              kind={modal.kind}
              state={s}
              reload={reload}
              saved={async (result) => {
                await reload();
                open({ type: "saved", entry: result });
              }}
            />
          ) : modal.type === "saved" ? (
            <SavedReceipt entry={modal.entry} brand={s.brand.name} />
          ) : modal.type === "more" ? (
            <nav className="dialognav">{nav(true)}</nav>
          ) : modal.type === "logout" ? (
            <Button
              onClick={async () => {
                await logout();
                close();
                setState(undefined);
                navigate("/admin/login");
              }}
            >
              <LogOut size={16} />
              Log out
            </Button>
          ) : (
            <>
              <p>
                Download your settings, catalogue, contacts and complete
                transaction records. Image references are included. Store the
                export privately.
              </p>
              <Button
                onClick={async () => {
                  try {
                    download(
                      "aathif-backup.json",
                      JSON.stringify(await api("/owner/backup"), null, 2),
                      "application/json",
                    );
                    close();
                    notify("Backup downloaded.");
                  } catch (e) {
                    notify(errorText(e));
                  }
                }}
              >
                Download backup
              </Button>
            </>
          )}
        </Dialog>
      )}
      {notice && (
        <p className="toast" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}
