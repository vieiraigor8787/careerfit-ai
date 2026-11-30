"use client";

import { useState } from "react";
import { findChatExcerpts, maxChatHistoryBytes, readChatHistory, type ChatExcerpt } from "../../../domain/chat-history";
import { maxExampleCharacters } from "../../../domain/resume";

export function ChatExamples({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [messages, setMessages] = useState<ChatExcerpt[]>([]);
  const [query, setQuery] = useState("");
  const [feedback, setFeedback] = useState("");
  const [reading, setReading] = useState(false);
  const [selected, setSelected] = useState<ChatExcerpt | null>(null);
  const matches = findChatExcerpts(messages, query);

  async function read(file: File | undefined) {
    if (!file) return;
    setMessages([]);
    setSelected(null);
    setFeedback("");
    if (file.size > maxChatHistoryBytes) {
      setFeedback("Escolha um JSON de até 30 MiB ou copie o trecho diretamente da conversa.");
      return;
    }
    setReading(true);
    try {
      const excerpts = readChatHistory(JSON.parse(await file.text()));
      setMessages(excerpts);
      setFeedback(excerpts.length ? "Arquivo lido neste navegador. Pesquise pelo nome de um projeto ou tecnologia."
        : "Nenhuma mensagem sua foi encontrada nesse arquivo. Você também pode colar um trecho.");
    } catch {
      setFeedback("Não foi possível ler esse JSON. Escolha um arquivo de conversas da exportação do ChatGPT.");
    } finally {
      setReading(false);
    }
  }

  return (
    <details className="flow-secondary">
      <summary>Adicionar experiências de projetos ou do ChatGPT</summary>
      <p>Registre o que você fez, uma experiência por linha. Uma experiência relevante pode aparecer como sugestão na próxima vaga.</p>
      <label className="resume-field">
        Experiências adicionais confirmadas
        <textarea name="examples" rows={4} maxLength={maxExampleCharacters} value={value}
          placeholder="Exemplo: Automatizei testes de componentes com Playwright em um projeto pessoal."
          onChange={event => onChange(event.target.value)} />
      </label>
      <details className="flow-secondary">
        <summary>Buscar no meu histórico do ChatGPT</summary>
        <p>Selecione um arquivo JSON da exportação. O histórico fica no navegador. Ao salvar, só o texto que você escreveu no campo acima é guardado.</p>
        <label className="resume-field">
          Arquivo de conversas do ChatGPT
          <input type="file" accept=".json,application/json" disabled={reading} onChange={event => void read(event.target.files?.[0])} />
        </label>
        {feedback && <p role="status">{feedback}</p>}
        {messages.length > 0 && <>
          <label className="resume-field">
            Pesquisar nas suas mensagens
            <input type="search" value={query} onChange={event => { setQuery(event.target.value); setSelected(null); }} />
          </label>
          {matches.length > 0 ? <ul className="flow-jobs">{matches.map(message => <li key={message.id}>
            <button className="flow-quiet-button" type="button" onClick={() => setSelected(message)}>{message.title}</button>
            <span>{message.text.slice(0, 120)}{message.text.length > 120 && "…"}</span>
          </li>)}</ul> : query.trim().length >= 2 && <p>Nenhum trecho encontrado.</p>}
        </>}
        {selected && <div className="review-preview">
          <h3>{selected.title}</h3>
          <blockquote className="resume-history">{selected.text}</blockquote>
          <p>Use o trecho como referência para escrever, no campo acima, a parte que você de fato fez.</p>
        </div>}
      </details>
    </details>
  );
}
