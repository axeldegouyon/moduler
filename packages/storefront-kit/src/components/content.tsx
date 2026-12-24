import type { ReactNode } from "react";
import { Picture } from "./picture.js";

/** What the product changes for the customer. */
export function Benefits(props: {
  title: string;
  items: { title: string; text: string; icon?: ReactNode }[];
}) {
  return (
    <section className="mk-benefits">
      <h2>{props.title}</h2>
      <ul>
        {props.items.map((item) => (
          <li key={item.title}>
            {item.icon}
            <h3>{item.title}</h3>
            <p>{item.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The steps to use the product. */
export function HowTo(props: { title: string; steps: { title: string; text: string }[] }) {
  return (
    <section className="mk-howto">
      <h2>{props.title}</h2>
      <ol>
        {props.steps.map((step) => (
          <li key={step.title}>
            <h3>{step.title}</h3>
            <p>{step.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Two pictures side by side; both must be real and taken in the same conditions. */
export function BeforeAfter(props: {
  title: string;
  before: { src: string; alt: string; label: string };
  after: { src: string; alt: string; label: string };
  caption?: string;
}) {
  return (
    <section className="mk-before-after">
      <h2>{props.title}</h2>
      <div>
        {[props.before, props.after].map((image) => (
          <figure key={image.label}>
            <Picture src={image.src} alt={image.alt} width={800} height={800} sizes="50vw" />
            <figcaption>{image.label}</figcaption>
          </figure>
        ))}
      </div>
      {props.caption && <p>{props.caption}</p>}
    </section>
  );
}

/** A list of questions, which search engines can read. */
export function Faq({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="mk-faq" itemScope itemType="https://schema.org/FAQPage">
      {title && <h2>{title}</h2>}
      {children}
    </section>
  );
}

/** A question and its answer, inside `Faq`. */
export function FaqItem({ question, children }: { question: string; children: ReactNode }) {
  return (
    <details itemProp="mainEntity" itemScope itemType="https://schema.org/Question">
      <summary itemProp="name">{question}</summary>
      <div itemProp="acceptedAnswer" itemScope itemType="https://schema.org/Answer">
        <div itemProp="text">{children}</div>
      </div>
    </details>
  );
}

/** A reminder of the store's promise. */
export function Guarantee({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mk-guarantee">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** The last call to action of a page. */
export function ClosingCta({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mk-closing">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
