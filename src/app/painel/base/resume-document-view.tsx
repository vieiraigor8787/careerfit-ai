import { skillCategory } from "../../../domain/resume-layout";
import type { ResumeDocument } from "../../../domain/export";

export function ResumeDocumentView({ document }: { document: ResumeDocument }) {
  return (
    <div className={"review-preview" + (document.model ? " careerfit-document" : "")} lang={document.language}>
      <header>
        <h2>{document.name}</h2>
        {document.professionalTitle && <p className="resume-professional-title">{document.professionalTitle}</p>}
        {document.contactRows.map((line, index) => <p className="resume-contact" key={index}>{line}</p>)}
      </header>
      {document.sections.map(section => (
        <section key={section.title}>
          <h3>{section.title}</h3>
          {section.blocks ? section.blocks.map((block, index) => {
            if (block.kind === "list") return <ul className="resume-points" key={index}>{block.items.map((text, item) =>
              <li key={item}>{text}</li>)}</ul>;
            if (block.kind === "heading") return <h4 key={index}>{block.text}</h4>;
            if (block.kind === "space") return <div className="resume-gap" key={index} aria-hidden="true" />;
            if (block.kind === "detail") return <p className="resume-entry-detail" key={index}>{block.text}</p>;
            const category = section.key === "skills" ? skillCategory(block.text) : undefined;
            return <p key={index}>{category ? <><strong>{category[0]}</strong>{" "}{category[1]}</> : block.text}</p>;
          }) : <p className="resume-history">{section.lines.join("\n")}</p>}
        </section>
      ))}
    </div>
  );
}
