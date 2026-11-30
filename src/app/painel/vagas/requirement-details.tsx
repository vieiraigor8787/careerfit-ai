import type { ProposalPreview } from "../../../domain/proposal";

export function RequirementDetails({ requirements, synthetic, className }: {
  requirements: ProposalPreview["requirements"];
  synthetic: boolean;
  className?: string;
}) {
  return (
    <details className={className}>
      <summary>Requisitos, evidências e lacunas</summary>
      <ul>{requirements.map(requirement => {
        const related = requirement.relatedEvidence ?? [];
        const label = requirement.state === "evidenced" ? "Evidência na base" :
          synthetic ? related.length ? "Evidência parcial" : "Sem correspondência literal" : "Lacuna";
        return <li key={requirement.id}>
          <p><strong>{label}</strong> · {requirement.quote}
            {requirement.priority === "required" && " · obrigatório"}
            {requirement.priority === "preferred" && " · desejável"}
          </p>
          {requirement.evidence.map((text, index) => <blockquote key={index}>{text}</blockquote>)}
          {related.length > 0 && <>
            {!synthetic && <p>Experiência relacionada</p>}
            {related.map((text, index) => <blockquote key={index}>{text}</blockquote>)}
          </>}
        </li>;
      })}</ul>
    </details>
  );
}
