export const roles = ["FARMER", "WHOLESALE_BUYER"] as const;
export const categories = [
  "Buying Price Inquiry",
  "Product Inquiry",
  "Bulk Purchase Inquiry",
  "Payment Inquiry",
  "Product Availability",
  "General Inquiry",
] as const;
export const statuses = ["Pending", "Replied", "Resolved"] as const;
export const roleName = (r: string) =>
  r === "FARMER"
    ? "Farmer / Supplier"
    : r === "WHOLESALE_BUYER"
      ? "Wholesale Buyer"
      : "Owner";
export const normal = (s: string) => s.trim().toLowerCase();
