export const observationLimits = { guidance: 600, facts: 1600, factCount: 5, factLength: 420 } as const;

export type ProposalObservations = { guidance?: string; facts?: string };

export function parseObservations(value: unknown): ProposalObservations | null {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => key !== "guidance" && key !== "facts")) return null;
  const { guidance, facts } = value as Record<string, unknown>;
  const valid = (text: unknown, max: number) => text === undefined ||
    (typeof text === "string" && text.length <= max && !/\p{Cc}/u.test(text.replace(/[\r\n\t]/g, "")));
  if (!valid(guidance, observationLimits.guidance) || !valid(facts, observationLimits.facts)) return null;
  const instructions = typeof guidance === "string" ? guidance.replace(/\r\n?/g, "\n").trim() : "";
  const lines = typeof facts === "string" ? facts.split(/\r\n?|\n/u).map(line => line.trim()).filter(Boolean) : [];
  if (lines.length > observationLimits.factCount || lines.some(line => line.length > observationLimits.factLength)) return null;
  return { ...(instructions ? { guidance: instructions } : {}), ...(lines.length ? { facts: lines.join("\n") } : {}) };
}

export function isObservationFact(id: string): boolean {
  return /^observation:[1-5]$/u.test(id);
}
