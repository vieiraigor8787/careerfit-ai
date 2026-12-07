# CareerFit AI

CareerFit AI adapta um currículo verificado a uma vaga. A pessoa revisa cada sugestão, aprova o conteúdo final e baixa PDF e Word. O histórico guarda a descrição da vaga, a base usada e os arquivos de cada versão.

Este repositório reúne a aplicação e a especificação do MVP.

## Rodar localmente

Use Node.js 24 LTS e npm. Se usa `nvm`, rode `nvm install` e `nvm use` na raiz do projeto.

```sh
npm ci
npm run dev
```

Abra [a aplicação local](http://127.0.0.1:3000). A rota `GET /api/health` verifica se o servidor Next.js responde.

A página inicial funciona sem credenciais. Para entrar, configure `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` no `.env.local` ou no `.env`. Em **Entrar → Criar conta**, informe e-mail e senha. O link de confirmação local chega ao Mailpit em `http://127.0.0.1:54324`. Depois de confirmar, a sessão dá acesso ao painel. [Cadastro no preview](docs/preview.md#cadastro-com-e-mail)

Em **Meu currículo base**, edite as oito seções do modelo e acompanhe a prévia. Use **Adicionar experiência**, **Adicionar projeto** ou **Adicionar formação** para cadastrar mais itens. Se importar um PDF textual ou DOCX de até 5 MiB, o editor propõe o preenchimento dos campos vazios. Você pode consultar e reativar revisões pelo histórico.

Em **Adaptar para uma vaga**, cole o anúncio e salve. Título, empresa e link são opcionais. Para habilitar a leitura de links da cvortex na Sólides em um ambiente Node.js com a saída de rede verificada, use `JOB_URL_IMPORT_ENABLED=true`.

Em **Meu currículo base**, abra **Texto complementar** e depois **Adicionar experiências de projetos ou do ChatGPT** para registrar experiências que você realizou. A busca opcional em um JSON da exportação lê suas mensagens no navegador. Ao salvar a base, apenas as experiências escritas e confirmadas são guardadas. Uma experiência adicional compatível aparece como escolha na revisão da vaga. [Exportação do ChatGPT](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data)

Use `AI_PROVIDER=synthetic` ou deixe a configuração de provedor vazia para testar com regras locais. Para registrar propostas localmente, configure `SUPABASE_SECRET_KEY` no `.env.local` com a chave **Secret** do Supabase local. A chave é usada pelo servidor para gravar a saída validada e permanece fora das variáveis `NEXT_PUBLIC_*`.

Para habilitar a análise remota, configure `AI_PROVIDER=openrouter` e `OPENROUTER_API_KEY` no ambiente do servidor. Com `AI_MODEL` vazio, o Claude Opus 4.8 escreve a proposta e o Claude Sonnet 4.6 confere as sugestões e traduções. Defina `AI_MODEL` para usar outro modelo. A opção `openrouter/auto` mantém o roteamento econômico. A tela pede consentimento antes de cada envio e mostra o antes, a sugestão e os trechos usados. O OpenRouter escreve um resumo direcionado à vaga e pode sugerir até duas reescritas de experiências. Uma segunda análise confere as afirmações contra os trechos citados antes de exibir a proposta.

Na vaga salva, abra **Observações para a IA** para orientar o destaque e confirmar experiências que só devem ser usadas naquela candidatura. Por exemplo, descreva o que fez no AWS CloudWatch e em que contexto. Gere a adaptação e marque **Incluir esta experiência** para aplicar a redação sugerida. O rascunho abre com o documento completo. **Ver e escolher as alterações** mostra a redação original, a sugestão e a origem. O currículo muda enquanto você seleciona as sugestões. Escolha o **Idioma do currículo** antes de adaptar. Com o OpenRouter, o currículo em inglês inclui a tradução conferida do texto profissional, inclusive dos trechos sem sugestões para a vaga. Títulos oficiais, empresas e datas são preservados. O modo sintético exige uma base em inglês para gerar nesse idioma.

Clique em **Aprovar e gerar PDF e Word** para congelar o conteúdo que você acabou de conferir. Quando os arquivos estiverem prontos, aparecem **Baixar PDF** e **Baixar Word**. Use o botão de geração da mesma versão para retentar se houver falha.

Em **Vagas**, selecione uma vaga e abra o **Histórico de currículos**. Cada versão mostra a data de aprovação, a revisão e as versões da base e da descrição que deram origem ao documento. Baixe a versão atual pelos atalhos ou consulte a revisão e os arquivos de uma versão anterior. **Retomar geração** leva ao preview aprovado para tentar novamente.

Para gerar PDFs em Node.js local, instale o Chromium headless que acompanha a versão do Playwright no projeto.

```sh
npx playwright install chromium --only-shell
```

### Testar o login em um ambiente isolado

Com a CLI oficial do Supabase e o Docker em execução, rode `supabase start` na raiz. A configuração local exige confirmação de e-mail e mantém login anônimo desativado. Use a URL e a chave pública do banco local ao testar a interface. Em um build de produção, habilite o formulário com `AUTH_EMAIL_SIGNUP_ENABLED=true` apenas depois de configurar o envio do link no Supabase. As integrações usam contas fictícias temporárias.

| Comando | O que verifica |
| --- | --- |
| `npm run lint` | Regras de código do Next.js e TypeScript |
| `npm run typecheck` | Tipos da aplicação e das rotas |
| `npm test` | Testes automatizados com Vitest |
| `npm run test:auth` | Login, isolamento, histórico e ativação no Supabase local com as migrações aplicadas |
| `npm run test:security` | Cadastro por link, rotas privadas, downloads, integridade e exclusão no build local |
| `npm run check` | Lint, tipos e testes em sequência |
| `npm run build` | Build de produção |
| `npm start` | Serve o build de produção |

## Documentação

| Documento | O que resolve |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Instruções para trabalhar com o Codex |
| [PRD](docs/prd.md) | Escopo, fluxo, requisitos e critérios de aceite |
| [Arquitetura](docs/architecture.md) | Stack, fronteiras, rotas e estratégia de exportação |
| [Modelo de dados](docs/data-model.md) | Entidades, integridade, estados e recuperação de falhas |
| [Pipeline de IA](docs/ai-pipeline.md) | Contrato de provedor, evidências, revisão e limites |
| [Segurança](docs/security.md) | Acesso, isolamento, entrada de URLs e privacidade |
| [Testes](docs/testing.md) | Fixtures, casos críticos, CI e critérios de lançamento |
| [Deploy e custos](docs/deployment-costs.md) | Verificação oficial, decisão de runtime e orçamento |
| [Preview Docker e Render](docs/preview.md) | Configuração do ambiente de teste e verificação hospedada |
| [Demo de portfólio](docs/demo.md) | Base fictícia, duas adaptações, aprovação e histórico |
| [Aceite do piloto](docs/aceite.md) | Evidências de RF01–RF09 e revisão das duas pessoas |
| [Operação](docs/operacao.md) | Deploy, diagnóstico, recuperação, rotação de chaves e exclusão |
| [Validação de runtime](docs/runtime-validation.md) | Testes do app em Linux e Cloudflare Workers, com decisão para o piloto |
| [Roadmap por entregas](docs/roadmap.md) | Tarefas para o Codex, dependências e condições para publicar |

## Decisões do MVP

- Next.js fullstack com TypeScript e Supabase para Postgres, Auth e Storage.
- Workflow com IA intercambiável, validação no servidor e aprovação explícita. Cada proposta parte de uma base confirmada.
- Template próprio de uma coluna, PDF com texto selecionável e DOCX editável, ambos derivados da mesma versão.
- Duas contas isoladas por usuário. Uma vaga tem histórico e um atalho para a versão pronta mais recente.
- O piloto usa Next.js em Node.js 24, validado em Linux com 0,5 CPU e 512 MB. A [D10](docs/runtime-validation.md) registra os limites da versão atual em Workers.

Confira as próximas tarefas no [roadmap](docs/roadmap.md#fundação-e-entrada-de-dados). Para revisar o escopo do produto, comece pelo [PRD](docs/prd.md).
