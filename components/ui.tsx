import { useId, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "outline"; size?: "sm" | "md" | "lg" };
export function Button({ variant = "outline", size = "md", className, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={cx("btn", variant !== "outline" && variant, size !== "md" && size, className)} {...props} />;
}
export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx("card", className)} {...props} />;
}

interface FieldText { label: string; helper?: string; error?: string }
function useField(helper?: string, error?: string) {
  const id = useId();
  const note = error || helper;
  return { id, note: note && <p id={`${id}-note`} className={error ? "error" : "helper"}>{note}</p>,
    props: { id, className: "field", "aria-invalid": !!error || undefined, "aria-describedby": note ? `${id}-note` : undefined } };
}
export function TextInput({ label, helper, error, ...props }: FieldText & InputHTMLAttributes<HTMLInputElement>) {
  const f = useField(helper, error);
  return <div><label htmlFor={f.id} className="type-label mb-1 block">{label}</label><input {...props} {...f.props} />{f.note}</div>;
}
export function Textarea({ label, helper, error, ...props }: FieldText & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const f = useField(helper, error);
  return <div><label htmlFor={f.id} className="type-label mb-1 block">{label}</label><textarea {...props} {...f.props} />{f.note}</div>;
}
export function SectionHeading({ title, text, level: H = "h3" }: { title: string; text?: string; level?: "h2" | "h3" | "h4" }) {
  return <div><H className={H === "h2" ? "type-page" : H === "h3" ? "type-section" : "type-card"}>{title}</H>{text && <p className="type-support mt-1">{text}</p>}</div>;
}
/** The child must be focusable; give it aria-describedby={id} so the tip is announced. */
export function Tooltip({ id, text, children }: { id: string; text: string; children: ReactNode }) {
  return <span className="tooltip">{children}<span role="tooltip" id={id}>{text}</span></span>;
}

export function Screen({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (<section className="enter space-y-5"><SectionHeading level="h2" title={title} text={text} />{children}</section>);
}
export function Empty({ title, text }: { title: string; text: string }) {
  return (<Card className="border-dashed"><h2 className="type-card">{title}</h2><p className="type-support mt-1">{text}</p></Card>);
}
