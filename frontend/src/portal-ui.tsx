import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button, errorText, Field } from "./ui";
import { api } from "./api";
export function useRead<T = any>(path: string) {
  const [value, set] = useState<T>(),
    [error, fail] = useState(""),
    [status, code] = useState(0),
    [version, bump] = useState(0);
  useEffect(() => {
    let live = true;
    set(undefined);
    fail("");
    code(0);
    if (path)
      api<T>(path)
        .then((x) => {
          if (live) set(x);
        })
        .catch((e) => {
          if (live) {
            fail(errorText(e));
            code(e.status || 500);
          }
        });
    return () => {
      live = false;
    };
  }, [path, version]);
  return { value, error, status, refresh: () => bump((x) => x + 1) };
}
export function Form({
  children,
  save,
  label = "Save",
  reset = false,
}: {
  children?: ReactNode;
  save: (
    v: Record<string, string>,
    form: HTMLFormElement,
  ) => Promise<string | void>;
  label?: string;
  reset?: boolean;
}) {
  const [busy, lock] = useState(false),
    [msg, tell] = useState(""),
    [err, fail] = useState(""),
    guard = useRef(false);
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (guard.current) return;
        const form = e.currentTarget;
        guard.current = true;
        lock(true);
        tell("");
        fail("");
        try {
          const data = Object.fromEntries(new FormData(form)) as Record<
            string,
            string
          >;
          const result = await save(data, form);
          if (reset) form.reset();
          tell(result || "Saved.");
        } catch (e) {
          fail(errorText(e));
        } finally {
          guard.current = false;
          lock(false);
        }
      }}
    >
      {children}
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
      {msg && (
        <p role="status" className="success">
          {msg}
        </p>
      )}
      <Button disabled={busy}>{busy ? "Please wait…" : label}</Button>
    </form>
  );
}
export function Input({
  label,
  name,
  type = "text",
  value = "",
  required = true,
  min,
  max = 150,
  auto,
}: {
  label: string;
  name: string;
  type?: string;
  value?: string;
  required?: boolean;
  min?: number;
  max?: number;
  auto?: string;
}) {
  return (
    <Field label={label}>
      <input
        name={name}
        type={type}
        defaultValue={value}
        required={required}
        minLength={min}
        maxLength={max}
        autoComplete={auto}
      />
    </Field>
  );
}
export function Pager({
  page,
  change,
  more,
}: {
  page: number;
  change: (n: number) => void;
  more: boolean;
}) {
  return page > 1 || more ? (
    <div className="actions">
      <Button
        variant="secondary"
        disabled={page <= 1}
        onClick={() => change(page - 1)}
      >
        Previous
      </Button>
      <span>Page {page}</span>
      <Button
        variant="secondary"
        disabled={!more}
        onClick={() => change(page + 1)}
      >
        Next
      </Button>
    </div>
  ) : null;
}
export function Pending({ error }: { error?: string }) {
  return (
    <p role="status" className={error ? "error" : "muted"}>
      {error || "Loading…"}
    </p>
  );
}
export function Avatar({ profile }: { profile: any }) {
  return profile.avatar ? (
    <img
      className="avatar"
      src={profile.avatar}
      alt={"Profile picture of " + profile.name}
    />
  ) : (
    <span className="avatar letters" aria-label={"Profile of " + profile.name}>
      {profile.name.trim().slice(0, 1).toUpperCase()}
    </span>
  );
}
export function Reauth({ owner = false }: { owner?: boolean }) {
  return (
    <p className="hint">
      Sensitive actions require sign-in within the last five minutes.{" "}
      <Link className="textlink" to={owner ? "/admin/login" : "/login"}>
        Sign in again
      </Link>
    </p>
  );
}
