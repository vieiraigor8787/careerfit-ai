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
      <dd className="resume-history">{change.before || ("importedAddition" in change ? "Trecho fora do documento." : "Sem resumo na base.")}</dd>
      <dt>Sugestão</dt>
      <dd className="resume-history">{change.after}</dd>
      <dt>{"observationAddition" in change ? "Observação confirmada para esta vaga" :
        "exampleAddition" in change ? "Experiência adicional confirmada" :
        "importedAddition" in change ? "Origem no currículo importado" : "Evidência na base"}</dt>
      <dd className="resume-history">{change.text}</dd>
    </dl>
  );
}
