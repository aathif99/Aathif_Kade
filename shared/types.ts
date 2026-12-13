export type Settings = {
  name: string;
  tagline: string;
  description: string;
  address: string;
  phone: string;
  whatsapp: string;
  hours: string;
  maps: string;
  logo: string;
};
export const initialBrand: Settings = {
  name: "Aathif & Co. Spices",
  tagline: "Rooted in Agriculture. Built on Trust.",
  description:
    "Connecting local farmers with wholesale markets through reliable agricultural trading.",
  address: "",
  phone: "",
  whatsapp: "",
  hours: "",
  maps: "",
  logo: "",
};
export type Category = { id: string; name: string; image: string };
export type Product = {
  id: string;
  categoryId: string;
  name: string;
  unit: string;
  image: string;
  buy: number | null;
  sell?: number;
  visible?: boolean;
  priceUpdated: string;
  stock?: number;
  stockCost?: number;
};
export type Contact = {
  id: string;
  role: "farmer" | "buyer";
  name: string;
  phone: string;
  address: string;
};
export const kinds = [
  "purchase",
  "sale",
  "pay",
  "receive",
  "expense",
  "deposit",
  "withdraw",
] as const;
export type Kind = (typeof kinds)[number];
export const labels: Record<Kind, string> = {
  purchase: "Purchase",
  sale: "Sale",
  pay: "Farmer payment",
  receive: "Buyer payment",
  expense: "Expense",
  deposit: "Cash deposit",
  withdraw: "Cash withdrawal",
};
export type Line = {
  productId: string;
  name: string;
  unit: string;
  qty: number;
  price: number;
  subtotal: number;
};
export type Snapshot = {
  brand: Settings;
  logoPrint?: string;
  contact: Contact | null;
  lines: Line[];
  accountBalance: number;
};
export type Entry = {
  number: number;
  kind: Kind;
  created: string;
  contactId: string | null;
  total: number;
  paid: number;
  credit: number;
  cash: number;
  cost: number;
  note: string;
  share: string;
  snapshot: Snapshot;
};
export type EntrySummary = Omit<Entry, "snapshot"> & { issuedBy: string };
export type State = {
  brand: Settings;
  categories: Category[];
  products: Product[];
  contacts: Contact[];
  entries: EntrySummary[];
};
export const money = (c: number) =>
  new Intl.NumberFormat("en-LK", {
    style: "currency",
    currency: "LKR",
    currencyDisplay: "code",
  }).format(c / 100);
export const stamp = (s: string) =>
  new Date(s).toLocaleString("en-GB", {
    timeZone: "Asia/Colombo",
    dateStyle: "medium",
    timeStyle: "short",
  });
export const day = (s: string) =>
  new Date(new Date(s).getTime() + 19800000).toISOString().slice(0, 10);
export const docNo = (n: number) => "AC-" + String(n).padStart(6, "0");
export const status = (e: Pick<Entry, "kind" | "total" | "paid">) =>
  ["purchase", "sale"].includes(e.kind) && e.total > e.paid
    ? e.paid
      ? "Partially paid"
      : "Credit"
    : "Paid";
export const smallImage = (url: string) =>
  url.replace(/-large\.webp$/, "-small.webp");
