import type { PrivacySection } from "@/lib/privacyPolicy";

/** One numbered section of a legal page (privacy policy, terms of use). */
export const SectionBlock = ({ section }: { section: PrivacySection }) => {
  const isSubsection = section.number.includes(".");
  const HeadingTag = isSubsection ? "h3" : "h2";
  return (
    <section className={isSubsection ? "ml-0 sm:ml-4" : ""}>
      <HeadingTag
        className={
          isSubsection
            ? "text-base font-semibold text-foreground mt-6 mb-2"
            : "text-lg sm:text-xl font-bold text-foreground mt-8 mb-3"
        }
      >
        {section.number}. {section.title}
      </HeadingTag>
      {section.paragraphs?.map((p, i) => (
        <p
          key={`p-${i}`}
          className="text-sm text-foreground leading-relaxed mb-2"
        >
          {p}
        </p>
      ))}
      {section.list && section.list.length > 0 && (
        <ul className="list-disc pl-5 space-y-1 my-2 text-sm text-foreground leading-relaxed">
          {section.list.map((item, i) => (
            <li key={`li-${i}`}>{item}</li>
          ))}
        </ul>
      )}
      {section.meta && section.meta.length > 0 && (
        <dl className="mt-2 space-y-1.5 text-sm text-foreground leading-relaxed">
          {section.meta.map((m, i) => (
            <div key={`m-${i}`}>
              <dt className="inline font-semibold">{m.label}: </dt>
              <dd className="inline">{m.body}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
};
