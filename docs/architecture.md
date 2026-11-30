# Arquitetura

## Estrutura

Um monólito modular Next.js com App Router e TypeScript concentra interface e operações de servidor. Supabase mantém contas, estado transacional e arquivos privados. Servidor usa APIs HTTP do Supabase e RPCs Postgres para transações. Uma conta tem uma base lógica, várias revisões e várias vagas.

```mermaid
flowchart LR
    User["Pessoa candidata"] --> App["Next.js App Router"]
    App --> Auth["Supabase Auth"]
    App --> DB["Postgres com RLS"]
    App --> Storage["Supabase Storage privado"]
    App --> Intake["Importação de base e vaga"]
    App --> Model["Adaptador de IA"]
    App --> Render["Renderizadores PDF e DOCX"]
```

| Local sugerido | Responsabilidade |
| --- | --- |
| `src/app/` | Telas de login, base, vagas, revisão e histórico. Route Handlers para operações com arquivos e ações do fluxo. |
| `src/domain/` | Schemas, fatos verificáveis, aplicação de alterações, normalização e hash de conteúdo. |
| `src/server/` | Serviços de autenticação, adaptação e publicação. Adaptadores de banco, arquivo, provedor e renderização. |
| `supabase/migrations/` | Tabelas, funções transacionais, grants, RLS e políticas de Storage. |
| `tests/` | Fixtures sintéticas, testes de contrato, banco e ponta a ponta. |

## Interfaces previstas

| Operação | Entrada e resultado |
| --- | --- |
| `POST /api/base/import` | PDF ou DOCX. Devolve uma prévia de texto para revisão. Se a extração falhar, o editor permite colagem. |
| Ações de servidor em `/painel/base` | Confirmam os campos revisados ou ativam uma revisão existente com duas RPCs em Postgres. |
| `POST /api/jobs/import` | Lê uma URL pública suportada e devolve uma prévia editável. Em caso de falha, a pessoa pode colar a descrição. |
| Ação de servidor em `/painel/vagas` | Cria a vaga e o primeiro snapshot ou acrescenta uma versão mediante confirmação. |
| `GET /painel/vagas?vaga=…` | Mostra o histórico das versões aprovadas, a descrição e a revisão de base de origem e os atalhos da versão atual. A navegação pagina pelo número da versão. |
| `POST /api/jobs/:jobId/proposals` | IDs do snapshot e da revisão, idioma e chave de idempotência. Consulta os textos confirmados e retorna a proposta validada, a reserva em andamento ou um status recuperável. |
| `POST /api/proposals/:proposalId/review` | IDs aceitos e ID da última revisão vista, ou `null` para a primeira. O servidor reaplica apenas as mudanças selecionadas e devolve revisão imutável com preview e hash. |
| `POST /api/proposals/:proposalId/approve` | ID da revisão exibida, hash e chave de idempotência. A sessão identifica quem aprovou e a transação reserva o número da versão em `pending`. |
| `POST /api/versions/:versionId/render` | Executa uma tentativa com prazo explícito. Devolve o status. Pode ser repetido em caso de interrupção. |
| `GET /api/versions/:versionId` e `GET /api/versions/:versionId/download/:format` | Status ou download autorizado de um artefato publicado. |

Cada rota privada verifica sessão e dono. Entradas inválidas retornam `400` ou `413`, ausência de sessão retorna `401`, item ausente ou alheio retorna `404`, revisão obsoleta retorna `409`, e cotas retornam `429`. Render em andamento retorna `202`. Erros externos recebem mensagens próprias sem payload de terceiros. Definir os schemas e status exatos nas tarefas que implementam cada contrato.

## Fluxo de renderização

1. Aprovação cria a versão de forma transacional. A interface dispara a próxima requisição de renderização e consulta o status. Tentativa interrompida pode ser retomada da tela de histórico.
2. Preview, PDF e Word compartilham o documento derivado do conteúdo aprovado, da língua da proposta e da versão do template registrada na revisão. Novas revisões em inglês usam `ats-standard-en-v1`. O `ats-standard-v1` preserva os títulos originais em português também para revisões antigas que vieram da API com `en`. O template usa A4 de uma coluna, com texto selecionável no PDF e parágrafos e títulos editáveis no Word.
3. Em Node.js 24, Playwright 1.65.1 imprime HTML escapado e autocontido em Chromium headless, com JavaScript e rede bloqueados. `docx` 9.16.1 gera o Word com estilos semânticos. O Word declara Arial. A validação da D10 confirmou a fonte alternativa Liberation Sans embutida no PDF em Linux. [Validação D10](runtime-validation.md) · [Playwright PDF](https://playwright.dev/docs/api/class-page#page-pdf) · [API do docx](https://docx.js.org/)
4. Publicar os dois arquivos juntos no nível da aplicação. O manifesto no Postgres controla a disponibilidade. A interface permite baixar cada extensão com o mesmo nome lógico por vaga, por exemplo `curriculo-nome-empresa.pdf` e `curriculo-nome-empresa.docx`.

Começar com uma tentativa de render por requisição e prazo inferior ao do host. O banco persiste o progresso e controla concorrência. A fila fica para quando o teste medir uma necessidade real de processamento assíncrono. Veja [estados e protocolo](data-model.md#aprovação-e-publicação).

O histórico consulta os vínculos de origem com a sessão verificada e as mesmas políticas RLS da proposta e da aprovação. Os atalhos da versão atual usam `jobs.current_version_id`. Os downloads de qualquer versão pronta passam pela mesma rota privada. Versões pendentes, em andamento ou com falha levam à área de geração da revisão aprovada. [Consultas com relacionamentos no Supabase](https://supabase.com/docs/guides/database/joins-and-nesting)

## Runtime

Desenvolvimento e piloto executam Next.js nativo em Node.js 24. A D10 selecionou esse runtime após testar a jornada em Linux com 0,5 CPU e 512 MB. Manter isolados o parser numa thread de extração e o renderizador Chromium para facilitar futura adaptação de runtime. [Validação D10](runtime-validation.md)
