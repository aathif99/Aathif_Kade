import { useEffect, useState } from "react";
import {
  Link,
  NavLink,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { api, authClient, logout, type PublicData } from "./api";
import { Brand, Button, Field } from "./ui";
import { Avatar, Form, Input, Pending, Reauth, useRead } from "./portal-ui";
import { Bell, Notifications, NewInquiry, Inquiries } from "./portal-threads";
import { roleName } from "../../shared/portal";
import { stamp } from "../../shared/types";
const sections = [
  ["/account", "Customer Dashboard"],
  ["/account/profile", "My Profile"],
  ["/account/bank-details", "Bank Details"],
  ["/account/inquiries/new", "New Inquiry"],
  ["/account/inquiries", "My Inquiries"],
  ["/account/notifications", "Notifications"],
];
function ProfileForm({ p, reload }: { p: any; reload: () => void }) {
  const [preview, set] = useState("");
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  return (
    <>
      <p>
        {roleName(p.role)} · Registered {stamp(p.created)}
      </p>
      <Form
        save={async (v) => {
          await api("/account/profile", "PUT", {
            ...v,
            company: v.company || "",
          });
          reload();
        }}
      >
        {[
          ["name", "Full name"],
          ["username", "Username"],
          ["phone", "Mobile number"],
          ["address", "Address"],
          ["city", "Village or city"],
          ...(p.role === "WHOLESALE_BUYER"
            ? [["company", "Company name"]]
            : []),
        ].map(([k, l]) => (
          <Input
            key={k}
            label={l}
            name={k}
            value={p[k]}
            required={["name", "username", "phone"].includes(k)}
          />
        ))}
      </Form>
      <h2>Profile photograph</h2>
      {preview ? (
        <img className="avatar" src={preview} alt="Selected photo preview" />
      ) : (
        <Avatar profile={p} />
      )}
      <Form
        label="Save photograph"
        save={async (_v, f) => {
          await api("/account/profile/avatar", "POST", new FormData(f));
          set("");
          reload();
        }}
      >
        <Field label="Choose or take a photo">
          <input
            name="photo"
            required
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) =>
              set(
                e.target.files?.[0]
                  ? URL.createObjectURL(e.target.files[0])
                  : "",
              )
            }
          />
        </Field>
      </Form>
      {p.avatar && (
        <Form
          label="Remove photograph"
          save={async () => {
            await api("/account/profile/avatar", "DELETE");
            reload();
          }}
        />
      )}
      <h2>Verified email</h2>
      <p>{p.email}</p>
      <Reauth />
      <Form
        label="Request email change"
        save={async (v) =>
          (await api("/account/profile/email", "POST", v)).message
        }
      >
        <Input name="email" label="New email address" type="email" />
      </Form>
    </>
  );
}
export function BankInfo({
  bank,
  base,
  owner = false,
  refresh,
}: {
  bank: any;
  base: string;
  owner?: boolean;
  refresh: () => void;
}) {
  const [full, reveal] = useState("");
  useEffect(() => {
    if (full) {
      const t = setTimeout(() => reveal(""), 60000);
      return () => clearTimeout(t);
    }
  }, [full]);
  return (
    <section>
      <p>
        Optional bank details help the business arrange manual payments. The
        owner must confirm new or changed details with you through a trusted
        contact method before use.
      </p>
      <Reauth owner={owner} />
      {bank ? (
        <article className="panel">
          <h3>{bank.bank}</h3>
          <p>
            {bank.holder} · {bank.branch}
          </p>
          <strong>{full || "•••• " + bank.lastFour}</strong>
          <small>
            Updated {stamp(bank.updated)} ·{" "}
            {bank.confirmedAt
              ? "Confirmed by owner"
              : "Awaiting owner confirmation"}
          </small>
          {full ? (
            <Button variant="quiet" onClick={() => reveal("")}>
              Hide account number
            </Button>
          ) : (
            <Form
              label="Show full number"
              save={async () => {
                reveal((await api(base + "/reveal", "POST")).number);
                return "Number will hide in one minute.";
              }}
            />
          )}
          {owner && !bank.confirmedAt && (
            <Form
              label="Record confirmation"
              save={async () => {
                await api(base + "/confirm", "POST", { updated: bank.updated });
                refresh();
              }}
            >
              <label className="checkbox">
                <input type="checkbox" required />I confirmed these exact
                details with the customer through a trusted contact method.
              </label>
            </Form>
          )}
        </article>
      ) : (
        <p>No bank details saved.</p>
      )}
      {!owner && (
        <>
          <Form
            label={bank ? "Replace bank details" : "Add bank details"}
            reset
            save={async (v) => {
              await api(base, "PUT", v);
              refresh();
            }}
          >
            <Input
              label="Account holder name"
              name="holder"
              value={bank?.holder}
            />
            <Input label="Bank name" name="bank" value={bank?.bank} />
            <Input label="Branch name" name="branch" value={bank?.branch} />
            <Input
              label="Account number"
              name="number"
              min={4}
              max={34}
              auto="off"
            />
          </Form>
          {bank && (
            <Form
              label="Remove bank details"
              save={async () => {
                await api(base, "DELETE");
                refresh();
              }}
            >
              <label className="checkbox">
                <input required type="checkbox" />
                Confirm removal of saved bank details
              </label>
            </Form>
          )}
        </>
      )}
    </section>
  );
}
function Bank() {
  const r = useRead("/account/bank");
  return r.value === undefined ? (
    <Pending error={r.error} />
  ) : (
    <BankInfo bank={r.value} base="/account/bank" refresh={r.refresh} />
  );
}
function Dashboard({ p }: { p: any }) {
  const summary = useRead("/account/summary"),
    recent = useRead("/account/inquiries");
  return (
    <>
      <div className="profileline">
        <Avatar profile={p} />
        <div>
          <h2>{p.name}</h2>
          <p>{roleName(p.role)}</p>
        </div>
      </div>
      {summary.value ? (
        <div className="metrics">
          <div>
            <strong>{summary.value.newCount}</strong> Unread inquiry updates
          </div>
          <div>
            <strong>{summary.value.notifications}</strong> Unread notifications
          </div>
        </div>
      ) : (
        <Pending error={summary.error} />
      )}
      <div className="quick">
        {[
          ["/account/profile", "Edit Profile"],
          ["/account/bank-details", "Manage Bank Details"],
          ["/account/inquiries/new", "Submit New Inquiry"],
          ["/account/inquiries", "View My Inquiries"],
          ["/prices", "View Today’s Prices"],
          ["/products", "Explore Products"],
        ].map(([u, l]) => (
          <Link className="btn secondary" key={u} to={u}>
            {l}
          </Link>
        ))}
      </div>
      <h2>Recent inquiries</h2>
      {recent.value ? (
        recent.value.rows.length ? (
          recent.value.rows.slice(0, 4).map((t: any) => (
            <article key={t.id} className="panel">
              <Link
                className="textlink"
                to={"/account/inquiries?thread=" + t.id}
              >
                {t.subject}
              </Link>
              <small>
                INQ-{t.reference} · {t.status}
              </small>
            </article>
          ))
        ) : (
          <p>No inquiries yet.</p>
        )
      ) : (
        <Pending error={recent.error} />
      )}
    </>
  );
}
export default function Customer({ data }: { data: PublicData }) {
  const [ready, set] = useState(false),
    nav = useNavigate(),
    loc = useLocation();
  useEffect(() => {
    (async () => {
      if (data.auth) await authClient(data.auth);
      set(true);
    })();
  }, [data.auth]);
  const r = useRead(ready ? "/account/profile" : "");
  if (r.status === 401) return <Navigate to="/login" replace />;
  if (!r.value)
    return (
      <main className="loading">
        <Pending error={r.error} />
        {r.error && <Link to="/login">Customer login</Link>}
      </main>
    );
  const page = sections.find(([u]) => u === loc.pathname);
  return (
    <div className="customer">
      <header className="mast">
        <div className="wrap">
          <Link to="/">
            <Brand brand={data.brand} />
          </Link>
          <Bell key={loc.key} />
          <button
            className="textlink"
            onClick={async () => {
              await logout();
              nav("/login");
            }}
          >
            Logout
          </button>
        </div>
      </header>
      <div className="customergrid wrap">
        <nav aria-label="Account navigation">
          {sections.map(([u, l]) => (
            <NavLink key={u} end to={u}>
              {l}
            </NavLink>
          ))}
        </nav>
        <main className="workcontent" key={loc.pathname}>
          <h1>{page?.[1] || "Page unavailable"}</h1>
          {loc.pathname === "/account" ? (
            <Dashboard p={r.value} />
          ) : loc.pathname === "/account/profile" ? (
            <ProfileForm p={r.value} reload={r.refresh} />
          ) : loc.pathname === "/account/bank-details" ? (
            <Bank />
          ) : loc.pathname === "/account/inquiries/new" ? (
            <NewInquiry />
          ) : loc.pathname === "/account/inquiries" ? (
            <Inquiries />
          ) : loc.pathname === "/account/notifications" ? (
            <Notifications />
          ) : null}
        </main>
      </div>
      <nav className="bottom" aria-label="Mobile account navigation">
        {[
          ["/account", "Home"],
          ["/prices", "Prices"],
          ["/account/inquiries", "Inquiries"],
          ["/account/profile", "Profile"],
        ].map(([u, l]) => (
          <NavLink end key={u} to={u}>
            {l}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
