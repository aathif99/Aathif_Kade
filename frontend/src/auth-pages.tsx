import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api, authClient, logout, type PublicData } from "./api";
import { Brand, Field } from "./ui";
import { Form, Input } from "./portal-ui";
export default function AuthPage({ data }: { data: PublicData }) {
  const path = useLocation().pathname,
    nav = useNavigate(),
    owner = path === "/admin/login";
  const [role, setRole] = useState("FARMER"),
    [factor, setFactor] = useState(""),
    [registered, done] = useState(false);
  useEffect(() => {
    if (data.auth) void authClient(data.auth);
  }, [data.auth]);
  async function client() {
    if (!data.auth)
      throw Error("Account services require a configured Supabase project.");
    return authClient(data.auth);
  }
  const title = owner
    ? "Secure Owner Portal"
    : {
        "/register": "Create your account",
        "/login": "Customer login",
        "/reset-password": "Choose a new password",
        "/forgot-password": "Recover your password",
        "/privacy-policy": "Privacy policy",
      }[path] || "Sign in";
  return (
    <main className="login portal-login">
      <section>
        <Link to="/">
          <Brand brand={data.brand} />
        </Link>
        <h1>{title}</h1>
        {!data.auth && path !== "/privacy-policy" && (
          <p role="status">
            Account services are awaiting Supabase configuration on this
            installation.
          </p>
        )}
        {path === "/privacy-policy" ? (
          <div className="policy">
            <p>
              {data.brand.name} uses your name, username, email, phone and
              account type to manage your account and respond to inquiries.
              Profile photographs and bank details are optional.
            </p>
            <p>
              Your account information is available to you and the authorized
              owner. Supabase processes authentication emails and stores
              application records and images. Bank account numbers are
              encrypted. Sensitive changes and access are recorded.
            </p>
            <p>
              Bank details help the owner arrange payments manually after
              confirming the details with you through a trusted contact method.
              Never send banking passwords, PINs, one-time codes or card
              details.
            </p>
            <p>
              To request account closure or data removal, submit a General
              Inquiry or contact the business. The owner reviews requests and
              retains records needed for existing transactions and applicable
              retention obligations.
            </p>
            <Link to="/contact" className="textlink">
              Contact the business
            </Link>
          </div>
        ) : path === "/register" ? (
          registered ? (
            <p role="status">
              Check your email for a verification link. After confirmation, sign
              in with your password.
            </p>
          ) : (
            <Form
              label="Register"
              save={async (v) => {
                if (v.password !== v.confirmPassword)
                  throw Error("Passwords must match.");
                await api("/public/register", "POST", {
                  ...v,
                  privacy: v.privacy === "on",
                });
                done(true);
              }}
            >
              <Input label="Full name" name="name" auto="name" />
              <Input
                label="Username"
                name="username"
                min={3}
                max={40}
                auto="username"
              />
              <Input
                label="Email address"
                name="email"
                type="email"
                auto="email"
              />
              <Input label="Mobile number" name="phone" type="tel" auto="tel" />
              <Field label="Account type">
                <select
                  name="role"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                >
                  <option value="FARMER">Farmer / Supplier</option>
                  <option value="WHOLESALE_BUYER">Wholesale Buyer</option>
                </select>
              </Field>
              {role === "WHOLESALE_BUYER" && (
                <Input
                  label="Company name (optional)"
                  name="company"
                  required={false}
                />
              )}
              <Input
                label="Password (10 characters minimum)"
                name="password"
                type="password"
                min={10}
                auto="new-password"
              />
              <Input
                label="Confirm password"
                name="confirmPassword"
                type="password"
                auto="new-password"
              />
              <label className="checkbox">
                <input name="privacy" type="checkbox" required />I accept the
                privacy policy.
              </label>
              <Link to="/privacy-policy" target="_blank" className="textlink">
                Read privacy policy
              </Link>
            </Form>
          )
        ) : path === "/forgot-password" ? (
          <Form
            label="Send recovery email"
            save={async (v) =>
              (await api("/public/forgot-password", "POST", v)).message
            }
          >
            <Input label="Email address" name="email" type="email" />
          </Form>
        ) : path === "/reset-password" ? (
          <Form
            label="Update password"
            save={async (v) => {
              if (v.password !== v.confirm)
                throw Error("Passwords must match.");
              const c = await client();
              if (!(await c.auth.getSession()).data.session)
                throw Error("Open the recovery link from your email.");
              const { error } = await c.auth.updateUser({
                password: v.password,
              });
              if (error)
                throw Error(
                  "Unable to reset your password. Request a fresh recovery email.",
                );
              await logout();
              return "Password updated. Sign in again.";
            }}
          >
            <Input
              label="New password"
              name="password"
              type="password"
              min={10}
            />
            <Input label="Confirm password" name="confirm" type="password" />
          </Form>
        ) : factor ? (
          <Form
            label="Verify authenticator code"
            save={async (v) => {
              const c = await client();
              const { error } = await c.auth.mfa.challengeAndVerify({
                factorId: factor,
                code: v.code,
              });
              if (error)
                throw Error("Check the authenticator code and try again.");
              await api("/admin/session", "POST");
              nav("/admin/dashboard", { replace: true });
            }}
          >
            <Input
              name="code"
              label="Authenticator code"
              min={6}
              max={6}
              auto="one-time-code"
            />
          </Form>
        ) : (
          <Form
            label={owner ? "Secure Sign In" : "Login"}
            save={async (v) => {
              const c = await client();
              const result = await api("/public/login", "POST", {
                ...v,
                area: owner ? "owner" : "customer",
              });
              const { error } = await c.auth.setSession(result);
              if (error)
                throw Error("Session unavailable. Try signing in again.");
              if (owner) {
                setFactor(result.factor);
                return "Enter your authenticator code.";
              }
              await api("/account/profile");
              nav("/account", { replace: true });
            }}
          >
            <Input
              label="Email address"
              type="email"
              name="email"
              auto="username"
            />
            <Input
              label="Password"
              type="password"
              name="password"
              auto="current-password"
            />
          </Form>
        )}
        {registered && (
          <details>
            <summary>Resend verification email</summary>
            <Form
              label="Send verification email"
              save={async (v) =>
                (await api("/public/verification", "POST", v)).message
              }
            >
              <Input label="Registration email" name="email" type="email" />
            </Form>
          </details>
        )}
        <div className="actions">
          {(owner || path === "/login") && (
            <Link className="textlink" to="/forgot-password">
              Forgot password?
            </Link>
          )}
          {!owner && path !== "/privacy-policy" && (
            <Link
              className="textlink"
              to={path === "/login" ? "/register" : "/login"}
            >
              {path === "/login" ? "Register" : "Customer login"}
            </Link>
          )}
        </div>
      </section>
    </main>
  );
}
