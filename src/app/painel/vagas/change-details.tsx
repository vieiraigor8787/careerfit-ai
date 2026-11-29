import type { ProposalPreview } from "../../../domain/proposal";

export function ChangeDetails({ change }: { change: ProposalPreview["changes"][number] }) {
  if (typeof change.before === "number") return (
    <>
      <p>Posição original {change.before} · sugerida {change.after}</p>
      <blockquote>{change.text}</blockquote>
    </>
  );
  return (
    <dl>
      <dt>Antes</dt>
      <dd className="resume-history">{change.before || "Sem resumo na base."}</dd>
      <dt>Sugestão</dt>
      <dd className="resume-history">{change.after}</dd>
      <dt>Evidência na base</dt>
      <dd className="resume-history">{change.text}</dd>
    </dl>
  );
}
