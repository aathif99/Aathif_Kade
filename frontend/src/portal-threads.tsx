import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "./api";
import { Form, Input, Pager, Pending, useRead } from "./portal-ui";
import { Field } from "./ui";
import { categories, statuses, roleName } from "../../shared/portal";
import { stamp } from "../../shared/types";
export function Notifications({ admin = false }: { admin?: boolean }) {
  const [page, set] = useState(1),
    base = admin ? "/admin" : "/account",
    r = useRead(base + "/notifications?page=" + page);
  if (!r.value) return <Pending error={r.error} />;
  return (
    <section>
      <h2>Notifications</h2>
      <Form
        label="Mark all as read"
        save={async () => {
          await api(base + "/notifications/read", "POST", { all: true });
          r.refresh();
          window.dispatchEvent(new Event("notices-read"));
        }}
      />
      {r.value.rows.map((n: any) => (
        <article className="panel" key={n.id}>
          <small>
            {n.readAt ? "Read" : "Unread"} · {stamp(n.created)}
          </small>
          <h3>{n.title}</h3>
          <p>{n.message}</p>
          <Link
            className="textlink"
            to={n.target}
            onClick={() =>
              void api(base + "/notifications/read", "POST", {
                id: n.id,
              }).catch(() => {})
            }
          >
            Open details
          </Link>
          {!n.readAt && (
            <Form
              label="Mark as read"
              save={async () => {
                await api(base + "/notifications/read", "POST", { id: n.id });
                r.refresh();
                window.dispatchEvent(new Event("notices-read"));
              }}
            />
          )}
        </article>
      ))}
      {!r.value.rows.length && <p>No notifications yet.</p>}
      <Pager page={page} more={r.value.more} change={set} />
    </section>
  );
}
export function NewInquiry() {
  const [id, set] = useState("");
  return id ? (
    <p>
      Inquiry submitted.{" "}
      <Link className="textlink" to={"/account/inquiries?thread=" + id}>
        Open conversation
      </Link>
    </p>
  ) : (
    <Form
      label="Submit Inquiry"
      save={async (v) => set((await api("/account/inquiries", "POST", v)).id)}
    >
      <Field label="Inquiry category">
        <select name="category">
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </Field>
      <Input label="Subject" name="subject" max={180} />
      <Field label="Message">
        <textarea name="message" required maxLength={4000} rows={5} />
      </Field>
    </Form>
  );
}
export function Inquiries({
  admin = false,
  userId = "",
}: {
  admin?: boolean;
  userId?: string;
}) {
  const [params] = useSearchParams(),
    id = params.get("thread") || "",
    base = admin ? "/admin" : "/account";
  const [page, set] = useState(1),
    [search, query] = useState(""),
    [status, filter] = useState("");
  const url = base + "/inquiries",
    r = useRead(
      id
        ? ""
        : url +
            "?" +
            new URLSearchParams({
              page: String(page),
              search,
              ...(status ? { status } : {}),
              ...(userId ? { userId } : {}),
            }),
    ),
    summary = useRead(admin ? base + "/summary" : "");
  if (id) return <Thread key={id} base={base} id={id} admin={admin} />;
  return (
    <section>
      {admin && summary.value && (
        <div className="actions">
          <strong>New {summary.value.newCount}</strong>
          {statuses.map((x) => (
            <span key={x}>
              {x} {summary.value.counts[x] || 0}
            </span>
          ))}
        </div>
      )}
      <div className="filters">
        <Field label="Search inquiries">
          <input
            value={search}
            onChange={(e) => {
              query(e.target.value);
              set(1);
            }}
          />
        </Field>
        <Field label="Status">
          <select
            value={status}
            onChange={(e) => {
              filter(e.target.value);
              set(1);
            }}
          >
            <option value="">All statuses</option>
            {statuses.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </Field>
      </div>
      {!r.value ? (
        <Pending error={r.error} />
      ) : (
        <>
          {r.value.rows.map((t: any) => (
            <article className="panel" key={t.id}>
              <small>
                INQ-{t.reference} · {t.status} · {stamp(t.updated)}
              </small>
              <Link className="textlink" to={url + "?thread=" + t.id}>
                {t.subject}
              </Link>
              <p>
                {t.category}
                {admin ? " · " + t.profile.name + " · " + roleName(t.role) : ""}
              </p>
              {(admin ? t.adminUnread : t.customerUnread) && (
                <strong>Unread</strong>
              )}
            </article>
          ))}
          {!r.value.rows.length && <p>No inquiries found.</p>}
          <Pager page={page} more={r.value.more} change={set} />
        </>
      )}
    </section>
  );
}
function Thread({
  base,
  id,
  admin,
}: {
  base: string;
  id: string;
  admin: boolean;
}) {
  const [page, set] = useState(1),
    url = base + "/inquiries/" + id,
    r = useRead(url + "?page=" + page);
  if (!r.value) return <Pending error={r.error} />;
  const t = r.value.thread;
  return (
    <section>
      <Link className="textlink" to={base + "/inquiries"}>
        All inquiries
      </Link>
      <h2>{t.subject}</h2>
      <p>
        INQ-{t.reference} · {t.category} · {t.status}
      </p>
      <p>
        {t.profile.name} · {roleName(t.role)}
      </p>
      {r.value.rows.map((m: any) => (
        <article className="panel message" key={m.id}>
          <strong>{m.sender.name}</strong>
          <small>{stamp(m.created)}</small>
          <p>{m.message}</p>
        </article>
      ))}
      <Pager page={page} change={set} more={r.value.more} />
      <Form
        label={admin ? "Send reply" : "Send follow-up"}
        reset
        save={async (v) => {
          await api(url + "/messages", "POST", v);
          set(1);
          r.refresh();
        }}
      >
        <Field label="Message">
          <textarea name="message" required rows={4} maxLength={4000} />
        </Field>
      </Form>
      {admin && (
        <Form
          label={t.status === "Resolved" ? "Reopen inquiry" : "Resolve inquiry"}
          save={async () => {
            await api(url + "/status", "PUT", {
              status: t.status === "Resolved" ? "Pending" : "Resolved",
            });
            r.refresh();
            window.dispatchEvent(new Event("notices-read"));
          }}
        />
      )}
    </section>
  );
}
export function Bell({ admin = false }: { admin?: boolean }) {
  const base = admin ? "/admin" : "/account",
    r = useRead(base + "/notifications/count");
  useEffect(() => {
    const t = setInterval(r.refresh, 30000);
    window.addEventListener("notices-read", r.refresh);
    return () => {
      clearInterval(t);
      window.removeEventListener("notices-read", r.refresh);
    };
  }, [base]);
  return (
    <Link
      className="btn quiet"
      to={admin ? "/admin/notifications" : "/account/notifications"}
      aria-label={"Notifications, " + (r.value?.notifications || 0) + " unread"}
    >
      Notifications ({r.value?.notifications || 0})
    </Link>
  );
}
