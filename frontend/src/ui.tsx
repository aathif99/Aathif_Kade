import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type ButtonHTMLAttributes,
} from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
import { X, Sprout, Image as ImageIcon } from "lucide-react";
import { smallImage, type Settings } from "../../shared/types";
const button = cva("btn", {
  variants: {
    variant: { primary: "primary", secondary: "secondary", quiet: "quiet" },
  },
  defaultVariants: { variant: "primary" },
});
export function Button({
  asChild,
  variant = "primary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  asChild?: boolean;
  variant?: "primary" | "secondary" | "quiet";
}) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp className={twMerge(button({ variant }), className)} {...props} />
  );
}
export function Brand({ brand }: { brand: Settings }) {
  return (
    <span className="brand">
      <img
        src={brand.logo || "/brand/spice-wreath.webp"}
        alt=""
        width="47"
        height="47"
      />
      <span>{brand.name}</span>
    </span>
  );
}
export function Photo({
  url,
  name,
  small = false,
}: {
  url: string;
  name: string;
  small?: boolean;
}) {
  const [failedUrl, setFailedUrl] = useState("");
  return url && failedUrl !== url ? (
    <img
      className="photo"
      src={small ? smallImage(url) : url}
      srcSet={
        url.endsWith("-large.webp")
          ? smallImage(url) + " 360w, " + url + " 1200w"
          : undefined
      }
      sizes={small ? "64px" : "(max-width:600px) 90vw, 30vw"}
      loading="lazy"
      alt={name}
      onError={() => setFailedUrl(url)}
    />
  ) : (
    <span
      className="placeholder"
      role="img"
      aria-label={name + " — photograph pending"}
    >
      <Sprout size={small ? 22 : 44} strokeWidth={1.25} />
    </span>
  );
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={close}>
      <header>
        <h2 id={id}>{title}</h2>
        <button className="iconbtn" aria-label="Close dialog" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <ImageIcon size={25} />
      <p>{children}</p>
    </div>
  );
}
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Unable to complete the request.";
