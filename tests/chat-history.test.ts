import { expect, it } from "vitest";
import { findChatExcerpts, readChatHistory } from "../src/domain/chat-history";

it("lê mensagens da pessoa no ramo ativo e pesquisa títulos e texto localmente", () => {
  const chat = [{
    title: "Automação de testes", current_node: "reply", mapping: {
      reply: { parent: "prompt", message: { author: { role: "assistant" }, content: { parts: ["Inventei uma métrica"] } } },
      prompt: { message: { author: { role: "user" }, content: { parts: ["Escrevi testes com Playwright.", { not: "texto" }] } } },
      alternative: { message: { author: { role: "user" }, content: { parts: ["Outro ramo"] } } },
    },
  }];
  const excerpts = readChatHistory(chat);
  expect(excerpts).toHaveLength(1);
  expect(findChatExcerpts(excerpts, "AUTOMACAO playwright")).toEqual(excerpts);
  expect(findChatExcerpts(excerpts, "Inventei")).toEqual([]);
  expect(readChatHistory({ conversations: chat })).toEqual(excerpts);
});
