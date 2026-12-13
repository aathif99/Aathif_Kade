import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "./api";
import { Avatar, Form, Pager, Pending, useRead } from "./portal-ui";
import { BankInfo } from "./customer";
import { Inquiries } from "./portal-threads";
import { Field } from "./ui";
import { roleName } from "../../shared/portal";
import { stamp, type Contact } from "../../shared/types";
export function RegisteredUsers({ contacts }: { contacts: Contact[] }) {
  const [params] = useSearchParams(),
    id = params.get("user") || "",
    [search, set] = useState(""),
    [role, group] = useState(""),
    [active, status] = useState(""),
    [page, paginate] = useState(1);
  const r = useRead(
    id
      ? ""
      : "/admin/users?" +
          new URLSearchParams({
            search,
            ...(role ? { role } : {}),
            ...(active ? { active } : {}),
            page: String(page),
          }),
  );
  if (id) return <UserDetail key={id} id={id} contacts={contacts} />;
  return (
    <>
      <div className="filters">
        <Field label="Search customers">
          <input
            placeholder="Name, username, email or phone"
            value={search}
            onChange={(e) => {
              set(e.target.value);
              paginate(1);
            }}
          />
        </Field>
        <Field label="Account type">
          <select
            value={role}
            onChange={(e) => {
              group(e.target.value);
              paginate(1);
            }}
          >
            <option value="">All types</option>
            <option value="FARMER">Farmer / Supplier</option>
            <option value="WHOLESALE_BUYER">Wholesale Buyer</option>
          </select>
        </Field>
        <Field label="Account status">
          <select
            value={active}
            onChange={(e) => {
              status(e.target.value);
              paginate(1);
            }}
          >
            <option value="">All accounts</option>
            <option value="true">Active</option>
            <option value="false">Deactivated</option>
          </select>
        </Field>
      </div>
      {r.value ? (
        <>
          {r.value.rows.map((p: any) => (
            <article className="panel profileline" key={p.id}>
              <Avatar profile={p} />
              <div>
                <Link className="textlink" to={"/admin/users?user=" + p.id}>
                  {p.name}
                </Link>
                <p>
                  @{p.username} · {roleName(p.role)} {p.company}
                </p>
                <p>
                  {p.phone} · {p.email}
                </p>
                <small>
                  {p.verified ? "Verified" : "Unverified"} ·{" "}
                  {p.active ? "Active" : "Deactivated"} · {stamp(p.created)}
                </small>
              </div>
            </article>
          ))}
          {!r.value.rows.length && <p>No registered customers match.</p>}
          <Pager page={page} change={paginate} more={r.value.more} />
        </>
      ) : (
        <Pending error={r.error} />
      )}
    </>
  );
}
function UserDetail({ id, contacts }: { id: string; contacts: Contact[] }) {
  const base = "/admin/users/" + id,
    r = useRead(base);
  if (!r.value) return <Pending error={r.error} />;
  const { profile: p, bank, link } = r.value;
  return (
    <section>
      <Link className="textlink" to="/admin/users">
        All registered users
      </Link>
      <div className="profileline">
        <Avatar profile={p} />
        <h2>{p.name}</h2>
      </div>
      <p>
        @{p.username} · {roleName(p.role)} · {p.company}
      </p>
      <p>
        {p.email} · {p.phone}
      </p>
      <p>
        {p.address} {p.city}
      </p>
      <small>
        Registered {stamp(p.created)} ·{" "}
        {p.verified ? "Email verified" : "Awaiting verification"} ·{" "}
        {p.active ? "Active" : "Deactivated"}
      </small>
      <Form
        label={p.active ? "Deactivate account" : "Activate account"}
        save={async () => {
          await api(base + "/status", "PUT", { active: !p.active });
          r.refresh();
        }}
      >
        <label className="checkbox">
          <input required type="checkbox" />
          Confirm account status change
        </label>
      </Form>
      <h2>Business contact</h2>
      <p>
        {link
          ? "Linked to " + link.contact.name
          : "No business contact linked."}
      </p>
      {p.verified && (
        <Form
          label="Link contact"
          save={async (v) => {
            await api(base + "/link", "PUT", {
              contactId: v.contactId,
              confirmed: true,
            });
            r.refresh();
          }}
        >
          <Field label="Existing contact">
            <select
              name="contactId"
              required
              defaultValue={link?.contactId || ""}
            >
              <option value="">Choose contact</option>
              {contacts
                .filter(
                  (c) => c.role === (p.role === "FARMER" ? "farmer" : "buyer"),
                )
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone}
                  </option>
                ))}
            </select>
          </Field>
          <label className="checkbox">
            <input type="checkbox" required />I confirmed the customer’s
            identity.
          </label>
        </Form>
      )}
      <h2>Bank information</h2>
      <BankInfo owner base={base + "/bank"} bank={bank} refresh={r.refresh} />
      <h2>Customer inquiries</h2>
      <Inquiries admin userId={id} />
    </section>
  );
}
