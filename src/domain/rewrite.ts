const portugueseActions: Readonly<Record<string, string>> = {
  desenvolvi: "Desenvolvimento", construí: "Construção", implementei: "Implementação",
  escrevi: "Escrita", documentei: "Documentação", criei: "Criação", mantive: "Manutenção",
  automatizei: "Automação", integrei: "Integração", otimizei: "Otimização", validei: "Validação",
  configurei: "Configuração", corrigi: "Correção", refatorei: "Refatoração",
};
const englishActions: Readonly<Record<string, string>> = {
  developed: "Development", built: "Construction", implemented: "Implementation", wrote: "Writing",
  documented: "Documentation", created: "Creation", maintained: "Maintenance", automated: "Automation",
  integrated: "Integration", optimized: "Optimization", validated: "Validation", configured: "Configuration",
};
const contractions: Readonly<Record<string, string>> = { o: "do", a: "da", os: "dos", as: "das" };
const bullet = /^[-*•]\s+/u;
const negative = /\b(?:não|nunca|sem|not|never|without)\b/iu;

export function normalizeEvidence(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9+#.]+/g, " ").trim();
}

export function requirementPhrase(quote: string): string {
  return normalizeEvidence(quote)
    .replace(/^(?:requisito|desejavel|obrigatorio|required|preferred)\s+/, "")
    .replace(/^(?:experiencia (?:em|com)|(?:conhecimento|familiaridade) (?:em|com)|experience (?:with|in)|knowledge of)\s+/, "")
    .replace(/[. ]+$/g, "")
    .replace(/\s+(?:desejavel|obrigatorio|required|preferred)$/, "");
}

function nominalize(clause: string, language: "pt-BR" | "en"): string | null {
  const match = /^(\p{L}+)\s+(.+)$/u.exec(clause.trim());
  if (!match) return null;
  const [, verb, complement] = match;
  const actions = language === "en" ? englishActions : portugueseActions;
  const key = verb.toLowerCase();
  if (!Object.hasOwn(actions, key)) return null;
  const noun = actions[key];
  if (language === "en") return `${noun} of ${complement}`;
  const article = /^(o|a|os|as)\s+(.+)$/u.exec(complement);
  return article ? `${noun} ${contractions[article[1]]} ${article[2]}` : `${noun} de ${complement}`;
}

export function rewriteEvidence(text: string, quote: string, language: "pt-BR" | "en", structured = false): string | null {
  if (negative.test(text) || text.length > 400 || /[.!?]\s+\p{Lu}/u.test(text)) return null;
  const marker = text.match(bullet)?.[0] ?? "";
  const sentence = text.slice(marker.length);
  const end = /[.!?]$/u.test(sentence) ? sentence.at(-1) : "";
  const core = end ? sentence.slice(0, -1) : sentence;
  const conjunction = language === "en" ? " and " : " e ";
  const join = core.lastIndexOf(conjunction);
  if (join >= 0) {
    const first = core.slice(0, join);
    const second = core.slice(join + conjunction.length);
    const firstAction = nominalize(first, language);
    const secondAction = nominalize(second, language);
    if (firstAction && secondAction) {
      const term = structured ? requirementPhrase(quote) : quote.toLowerCase().replace(/[.!?]+$/u, "");
      const includesTerm = (clause: string) => structured ? ` ${normalizeEvidence(clause)} `.includes(` ${term} `) : clause.toLowerCase().includes(term);
      const parts = includesTerm(second) && !includesTerm(first)
        ? [secondAction, firstAction] : [firstAction, secondAction];
      return `${marker}${parts[0]}${conjunction}${parts[1][0].toLowerCase()}${parts[1].slice(1)}${end}`;
    }
  }
  const phrase = nominalize(core, language);
  return phrase ? `${marker}${phrase}${end}` : null;
}

export function focusedSummary(text: string, quote: string, language: "pt-BR" | "en", structured = false): string | null {
  if (text.length > 400 || text.replace(bullet, "").trim().split(/\s+/u).length < 4 || negative.test(text)) return null;
  return (rewriteEvidence(text, quote, language, structured) ?? text).replace(bullet, "");
}
