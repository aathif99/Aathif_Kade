import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Plus, Trash2, Upload, CheckCircle2 } from "lucide-react";
import { api } from "./api";
import { Button, Dialog, Field, errorText } from "./ui";
import {
  labels,
  money,
  docNo,
  type Category,
  type Product,
  type State,
  type Kind,
  type Contact,
  type Settings,
} from "../../shared/types";
export type Saved = { number: number; share: string };
export type Update = () => Promise<void>;
function Form({
  save,
  children,
  submit = "Save",
  disabled = false,
}: {
  save: () => Promise<void>;
  children: ReactNode;
  submit?: string;
  disabled?: boolean;
}) {
  const [busy, lock] = useState(false),
    [err, fail] = useState(""),
    running = useRef(false);
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (running.current) return;
    if (
      (e.currentTarget as HTMLFormElement).querySelector('[aria-busy="true"]')
    ) {
      fail("Please wait for the image upload to finish.");
      return;
    }
    running.current = true;
    lock(true);
    fail("");
    try {
      await save();
    } catch (e) {
      fail(errorText(e));
    } finally {
      running.current = false;
      lock(false);
    }
  }
  return (
    <form onSubmit={onSubmit} className="form">
      {children}
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
      <Button type="submit" disabled={busy || disabled}>
        {busy ? "Saving…" : submit}
      </Button>
    </form>
  );
}
function ImageField({
  url,
  onChange,
}: {
  url: string;
  onChange: (s: string) => void;
}) {
  const [err, fail] = useState(""),
    [busy, set] = useState(false);
  return (
    <div className="upload" aria-busy={busy}>
      {url && <img alt="Current upload preview" src={url} />}
      <label>
        <Upload size={17} />
        {busy ? "Uploading…" : url ? "Replace image" : "Upload image"}
        <input
          aria-label="Choose image"
          disabled={busy}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            set(true);
            fail("");
            try {
              onChange((await api("/owner/images", "POST", f)).url);
            } catch (e) {
              fail(errorText(e));
            } finally {
              set(false);
            }
          }}
        />
      </label>
      {url && (
        <button type="button" onClick={() => onChange("")}>
          Remove image
        </button>
      )}
      {err && <p role="alert">{err}</p>}
    </div>
  );
}
export function CategoryForm({
  item,
  done,
}: {
  item?: Category;
  done: Update;
}) {
  const [name, set] = useState(item?.name || ""),
    [image, img] = useState(item?.image || "");
  return (
    <Form
      save={async () => {
        await api(
          "/owner/categories" + (item ? "/" + item.id : ""),
          item ? "PUT" : "POST",
          { name, image },
        );
        await done();
      }}
    >
      <Field label="Category name">
        <input
          required
          maxLength={150}
          value={name}
          onChange={(e) => set(e.target.value)}
        />
      </Field>
      <ImageField url={image} onChange={img} />
    </Form>
  );
}
export function ProductForm({
  item,
  state,
  done,
}: {
  item?: Product;
  state: State;
  done: Update;
}) {
  const [v, set] = useState({
    name: item?.name || "",
    categoryId: item?.categoryId || state.categories[0]?.id || "",
    unit: item?.unit || "kg",
    image: item?.image || "",
    buy: item ? String((item.buy || 0) / 100) : "",
    sell: item ? String((item.sell || 0) / 100) : "",
    visible: item?.visible || false,
  });
  return (
    <Form
      save={async () => {
        await api(
          "/owner/products" + (item ? "/" + item.id : ""),
          item ? "PUT" : "POST",
          {
            ...v,
            buy: Math.round(+v.buy * 100),
            sell: Math.round(+v.sell * 100),
          },
        );
        await done();
      }}
    >
      <Field label="Category">
        <select
          required
          value={v.categoryId}
          onChange={(e) => set({ ...v, categoryId: e.target.value })}
        >
          {state.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      {(["name", "unit", "buy", "sell"] as const).map((k, i) => (
        <Field
          key={k}
          label={
            [
              "Product type",
              "Measurement unit",
              "Buying price (LKR)",
              "Selling price (LKR)",
            ][i]
          }
        >
          <input
            required
            type={i > 1 ? "number" : "text"}
            step=".01"
            min=".01"
            value={v[k]}
            onChange={(e) => set({ ...v, [k]: e.target.value })}
          />
        </Field>
      ))}
      <label className="checkbox">
        <input
          type="checkbox"
          checked={v.visible}
          onChange={(e) => set({ ...v, visible: e.target.checked })}
        />
        Show buying price publicly
      </label>
      <ImageField url={v.image} onChange={(image) => set({ ...v, image })} />
    </Form>
  );
}
export function SettingsForm({
  brand,
  done,
}: {
  brand: Settings;
  done: Update;
}) {
  const [v, set] = useState(brand);
  return (
    <Form
      save={async () => {
        await api("/owner/settings", "PUT", v);
        await done();
      }}
    >
      {(
        [
          "name",
          "tagline",
          "description",
          "address",
          "phone",
          "whatsapp",
          "hours",
          "maps",
        ] as const
      ).map((k, i) => (
        <Field
          key={k}
          label={
            [
              "Business name",
              "Tagline",
              "Business description",
              "Address",
              "Telephone",
              "WhatsApp (international number)",
              "Opening hours",
              "Google Maps directions URL",
            ][i]
          }
        >
          <input
            required={k === "name"}
            type={k === "maps" ? "url" : "text"}
            value={v[k]}
            onChange={(e) => set({ ...v, [k]: e.target.value })}
          />
        </Field>
      ))}
      <ImageField url={v.logo} onChange={(logo) => set({ ...v, logo })} />
    </Form>
  );
}
export function ContactForm({
  role,
  done,
}: {
  role?: Contact["role"];
  done: (c: Contact) => Promise<void>;
}) {
  const [v, set] = useState({
    name: "",
    phone: "",
    address: "",
    role: role || "farmer",
  });
  return (
    <Form
      save={async () => {
        await done(await api("/owner/contacts", "POST", v));
      }}
    >
      <Field label="Contact type">
        <select
          disabled={!!role}
          value={v.role}
          onChange={(e) =>
            set({ ...v, role: e.target.value as Contact["role"] })
          }
        >
          <option value="farmer">Farmer</option>
          <option value="buyer">Wholesale buyer</option>
        </select>
      </Field>
      {(["name", "phone", "address"] as const).map((k, i) => (
        <Field
          key={k}
          label={["Contact name", "Phone (optional)", "Address (optional)"][i]}
        >
          <input
            required={k === "name"}
            value={v[k]}
            onChange={(e) => set({ ...v, [k]: e.target.value })}
          />
        </Field>
      ))}
    </Form>
  );
}
function SearchSelect({
  label,
  options,
  value,
  change,
}: {
  label: string;
  options: { id: string; name: string }[];
  value: string;
  change: (id: string) => void;
}) {
  const id = useId();
  const display = (o: { id: string; name: string }) =>
    options.some((x) => x.name === o.name && x.id !== o.id)
      ? o.name + " · " + o.id.slice(0, 8)
      : o.name;
  const selected = options.find((o) => o.id === value),
    selectedName = selected ? display(selected) : "";
  const [query, set] = useState(selectedName);
  useEffect(() => {
    if (selectedName) set(selectedName);
  }, [selectedName]);
  return (
    <Field label={label}>
      <input
        list={id}
        value={query}
        placeholder={"Search " + label.toLowerCase()}
        required
        onChange={(e) => {
          set(e.target.value);
          change(options.find((o) => display(o) === e.target.value)?.id || "");
        }}
      />
      <datalist id={id}>
        {options.map((o) => (
          <option key={o.id} value={display(o)} />
        ))}
      </datalist>
    </Field>
  );
}
export function ReceiptActions({
  entry,
  brand,
  phone = "",
}: {
  entry: Saved;
  brand: string;
  phone?: string;
}) {
  const url = location.origin + "/api/receipt/" + entry.share;
  return (
    <div className="actions">
      <a className="btn secondary" target="_blank" rel="noreferrer" href={url}>
        View / print receipt
      </a>
      <a
        className="btn secondary"
        href={url}
        download={docNo(entry.number) + ".pdf"}
      >
        Download PDF
      </a>
      <a
        className="btn secondary"
        href={
          "https://wa.me/" +
          phone.replace(/\D/g, "") +
          "?text=" +
          encodeURIComponent(brand + " · " + docNo(entry.number) + "\n" + url)
        }
        target="_blank"
        rel="noreferrer"
      >
        Share on WhatsApp
      </a>
    </div>
  );
}
export function EntryForm({
  kind,
  state,
  reload,
  saved,
}: {
  kind: Kind;
  state: State;
  reload: Update;
  saved: (entry: Saved) => Promise<void>;
}) {
  const trade = kind === "purchase" || kind === "sale",
    needsContact = trade || kind === "pay" || kind === "receive",
    farmer = kind === "pay" || kind === "purchase";
  const [requestId] = useState(() => crypto.randomUUID()),
    [contactId, contact] = useState(""),
    [adding, add] = useState(false),
    [note, setNote] = useState(""),
    [payMode, mode] = useState("full"),
    [amount, amountSet] = useState(""),
    [review, check] = useState(false),
    [validation, fail] = useState("");
  const blank = () => ({
    key: crypto.randomUUID(),
    productId: "",
    qty: "1",
    price: "",
  });
  const [rows, setRows] = useState([blank()]);
  const item = (i: number, updates: Partial<(typeof rows)[number]>) =>
    setRows(rows.map((r, n) => (n === i ? { ...r, ...updates } : r)));
  const items = trade
    ? rows.map((r) => ({
        productId: r.productId,
        qty: Math.round(Number(r.qty) * 1000),
        price: Math.round(Number(r.price) * 100),
      }))
    : [];
  const sub = (r: (typeof items)[number]) =>
    Math.round((r.qty / 1000) * r.price);
  const total = trade
      ? items.reduce((s, r) => s + sub(r), 0)
      : Math.round(+amount * 100),
    paid =
      trade && payMode === "full"
        ? total
        : trade && payMode === "credit"
          ? 0
          : Math.round(+amount * 100);
  const name = state.contacts.find((c) => c.id === contactId)?.name;
  const outstanding = state.entries
    .filter((e) => e.contactId === contactId)
    .reduce((s, e) => s + e.credit, 0);
  if (review)
    return (
      <Form
        submit={"Confirm " + labels[kind].toLowerCase()}
        save={async () => {
          await saved(
            await api("/owner/entries", "POST", {
              requestId,
              kind,
              contactId,
              items,
              paid,
              note,
            }),
          );
        }}
      >
        <div className="receiptSummary">
          <h3>Review before saving</h3>
          {name && <p>{name}</p>}
          {items.map((r, i) => (
            <p key={i}>
              {state.products.find((p) => p.id === r.productId)?.name} ·{" "}
              {r.qty / 1000} × {money(r.price)} <strong>{money(sub(r))}</strong>
            </p>
          ))}
          {note && <p>{note}</p>}
          <p>
            Total <strong>{money(total)}</strong>
          </p>
          <p>
            Paid / received <strong>{money(paid)}</strong>
          </p>
          {needsContact && (
            <p>
              {trade
                ? "Transaction outstanding"
                : "Contact balance after payment"}{" "}
              <strong>
                {money(trade ? total - paid : outstanding - paid)}
              </strong>
            </p>
          )}
        </div>
        <Button type="button" variant="secondary" onClick={() => check(false)}>
          Edit details
        </Button>
      </Form>
    );
  return (
    <>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          let message = "";
          if (needsContact && !contactId)
            message = "Choose an existing contact or add one.";
          else if (
            items.some((r) => !r.productId || r.qty <= 0 || r.price <= 0)
          )
            message = "Choose a product, quantity and price for every line.";
          else if (paid > total) message = "Payment exceeds the total.";
          else if (!trade && needsContact && paid > outstanding)
            message = "Payment exceeds the contact balance.";
          fail(message);
          if (!message) check(true);
        }}
      >
        {needsContact && (
          <>
            <SearchSelect
              label={farmer ? "Farmer" : "Wholesale buyer"}
              options={state.contacts.filter(
                (c) => c.role === (farmer ? "farmer" : "buyer"),
              )}
              value={contactId}
              change={contact}
            />
            <button
              type="button"
              className="textlink"
              onClick={() => add(true)}
            >
              <Plus size={16} />
              Add {farmer ? "farmer" : "buyer"}
            </button>
            {contactId && <small>Contact balance · {money(outstanding)}</small>}
          </>
        )}
        {trade && (
          <>
            {rows.map((r, i) => (
              <div className="lineitem" key={r.key}>
                <SearchSelect
                  label="Product"
                  value={r.productId}
                  options={state.products}
                  change={(productId) => {
                    const p = state.products.find((p) => p.id === productId);
                    item(i, {
                      productId,
                      price: p
                        ? String(
                            (kind === "purchase" ? p.buy || 0 : p.sell || 0) /
                              100,
                          )
                        : "",
                    });
                  }}
                />
                <div className="pair">
                  <Field
                    label={
                      "Quantity " +
                      (state.products.find((p) => p.id === r.productId)?.unit ||
                        "")
                    }
                  >
                    <input
                      type="number"
                      step=".001"
                      min=".001"
                      required
                      value={r.qty}
                      onChange={(e) => item(i, { qty: e.target.value })}
                    />
                  </Field>
                  <Field label="Unit price (LKR)">
                    <input
                      required
                      type="number"
                      min=".01"
                      step=".01"
                      value={r.price}
                      onChange={(e) => item(i, { price: e.target.value })}
                    />
                  </Field>
                </div>
                <div className="spread">
                  <small>Subtotal · {money(sub(items[i]))}</small>
                  {rows.length > 1 && (
                    <button
                      type="button"
                      className="iconbtn"
                      aria-label="Remove item"
                      onClick={() => setRows(rows.filter((_, n) => n !== i))}
                    >
                      <Trash2 size={17} />
                    </button>
                  )}
                </div>
              </div>
            ))}
            <Button
              variant="secondary"
              type="button"
              onClick={() => setRows([...rows, blank()])}
            >
              <Plus size={16} />
              Add product line
            </Button>
            <Field label="Payment type">
              <select value={payMode} onChange={(e) => mode(e.target.value)}>
                <option value="full">Full payment</option>
                <option value="partial">Partial payment</option>
                <option value="credit">Credit</option>
              </select>
            </Field>
          </>
        )}
        {(!trade || payMode === "partial") && (
          <Field label="Amount (LKR)">
            <input
              required
              type="number"
              step=".01"
              min=".01"
              value={amount}
              onChange={(e) => amountSet(e.target.value)}
            />
          </Field>
        )}
        <Field
          label={kind === "expense" ? "Expense description" : "Note (optional)"}
        >
          <input
            required={kind === "expense"}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        {trade && (
          <div className="receiptSummary">
            <p>
              Total <strong>{money(total)}</strong>
            </p>
            <p>
              Outstanding <strong>{money(total - paid)}</strong>
            </p>
          </div>
        )}
        {validation && (
          <p className="error" role="alert">
            {validation}
          </p>
        )}
        <Button>Review transaction</Button>
      </form>
      {adding && (
        <Dialog
          title={"Add " + (farmer ? "farmer" : "wholesale buyer")}
          close={() => add(false)}
        >
          <ContactForm
            role={farmer ? "farmer" : "buyer"}
            done={async (c) => {
              await reload();
              contact(c.id);
              add(false);
            }}
          />
        </Dialog>
      )}
    </>
  );
}
export function SavedReceipt({
  entry,
  brand,
}: {
  entry: Saved;
  brand: string;
}) {
  return (
    <>
      <p className="success">
        <CheckCircle2 />
        Saved · {docNo(entry.number)}
      </p>
      <ReceiptActions entry={entry} brand={brand} />
    </>
  );
}
