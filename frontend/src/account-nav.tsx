import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, authClient, logout, type PublicData } from "./api";
export function AccountNav({ data }: { data: PublicData }) {
  const [p, set] = useState<any>(),
    nav = useNavigate();
  useEffect(() => {
    let live = true;
    (async () => {
      if (
        data.auth &&
        Object.keys(localStorage).some((key) => key.endsWith("-auth-token"))
      ) {
        const c = await authClient(data.auth);
        if ((await c.auth.getSession()).data.session) {
          const profile = await api("/account/profile");
          if (live) set(profile);
        }
      }
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [data.auth]);
  return p ? (
    <details className="accountmenu">
      <summary>
        {p.avatar ? (
          <img className="avatar" src={p.avatar} alt="Account" />
        ) : (
          p.name.slice(0, 1)
        )}
      </summary>
      <div>
        <Link to="/account">My Account</Link>
        <button
          onClick={async () => {
            await logout();
            set(undefined);
            nav("/");
          }}
        >
          Logout
        </button>
      </div>
    </details>
  ) : (
    <div className="accountlinks">
      <Link to="/login">Login</Link>
      <Link to="/register">Register</Link>
    </div>
  );
}
