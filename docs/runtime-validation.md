# D10 | Validação de runtime do CareerFit AI

Executada em **29 de novembro de 2026** no app do commit `d973ec7`. O teste usou duas contas fictícias, Supabase local com as migrações até D09 e o provedor sintético. A [D02](runtime-spike.md) registra a prova anterior em um app menor.

## Decisão para o piloto

Usar **Next.js nativo em Node.js 24**, com Chromium instalado na imagem. O perfil de **0,5 CPU e 512 MB** passou pela importação e geração para as duas fixtures. O perfil de 0,1 CPU ultrapassou o prazo de importação do PDF e ficou próximo do limite da exportação. Render com Docker é o primeiro candidato para o preview da D14, sujeito à verificação hospedada. [Deploy Next.js](https://nextjs.org/docs/app/getting-started/deploying) · [Docker no Render](https://render.com/docs/docker) · [Planos de computação](https://render.com/docs/compute-plans)

## Método e resultados

- Node.js `24.22.3`, Next.js `16.4.6`, Playwright `1.65.1`, `docx` `9.16.1` e `unpdf` `2.2.3`. Container Linux ARM64 no Docker, com limites de CPU e memória aplicados só à execução. Supabase e o cliente HTTP rodaram fora do limite do app.
- As duas fixtures usam o template `ats-standard-v1`, com texto sintético em português. A curta tem uma página. A longa inclui 105 parágrafos adicionais. O PDF longo gerado no Linux tem cinco páginas.
- Os tempos são de ponta a ponta observados em requisições locais. A primeira geração inclui inicialização e leitura a frio. O pico de memória inclui o app, Chromium e cache do container. Os valores servem para comparar os perfis locais e precisam de confirmação no host.

| Operação | Linux 0,1 CPU e 512 MiB, curta | Linux 0,5 CPU e 512 MB, curta | Linux 0,5 CPU e 512 MB, longa |
| --- | --- | --- | --- |
| Importação PDF | Fallback HTTP 422 em 5,29 s | 1,16 s | 1,76 s |
| Importação DOCX | 1,20 s | 0,21 s | 0,49 s |
| Extração da vaga pública de referência | 2,10 s | 1,39 s | Colagem exercitada na jornada longa |
| Aprovação | 0,19 s | 0,03 s | 0,08 s |
| Geração de PDF e DOCX | 29,58 s | 14,46 s | 1,87 s |
| Download PDF e DOCX | 0,39 s e 0,21 s | 0,11 s e 0,07 s | 0,04 s e 0,03 s |
| Tamanho de PDF e DOCX | 23.957 e 9.838 bytes | 23.957 e 9.840 bytes | 55.157 e 10.299 bytes |

Em 0,1 CPU, o mesmo parser do PDF curto, executado na thread de extração fora do prazo da rota, retornou o texto correto em 8,40 s. O pico registrado na jornada curta foi de 268 MiB. Em 0,5 CPU, o pico das duas jornadas sequenciais foi de 259 MiB. Os contadores de encerramento por falta de memória ficaram em zero nas duas medições. A variação de latência inclui inicialização do Chromium e o efeito da cota de CPU. A comparação usa observações pontuais.

Em 0,5 CPU, o login SSR, a revisão parcial, a proteção de acesso antes da publicação e o download com `private, no-store` passaram nas duas jornadas. Contas sem acesso receberam `404` ou `401`, conforme a identidade. Os bytes baixados corresponderam aos hashes do manifesto, e o texto dos dois formatos correspondeu ao preview em ordem e acentos, após normalização de espaços. O Linux usou Liberation Sans no PDF, fonte embutida com mapeamento Unicode. O Word gerado mantém Arial como fonte declarada.

Em uma rodada com duas contas, duas versões distintas renderizaram em paralelo no perfil de 0,5 CPU. Cada geração levou cerca de 4,1 s. O pico do container ficou em **356 MiB**, com zero encerramentos por falta de memória. As duas versões passaram pelas mesmas verificações de conteúdo e acesso.

## Cloudflare Workers

O `vinext check` reconheceu os imports do Next.js e o `vite build` terminou com o app completo. Foram usados vinext `1.4.7`, `@vinext/cloudflare` `1.5.0`, Vite `8.3.0`, plugin Cloudflare `2.0.0-rc.5` e `workerd` `1.20261123.1`, com data de compatibilidade `2026-11-23`. O bundle inicial tinha 146 módulos JavaScript, 5,87 MB brutos e 1,59 MB na soma gzip por módulo, excluindo sourcemaps e assets. São medidas locais do artefato.

No `vite preview`, com as variáveis do Supabase local declaradas como bindings, passaram sessão SSR, proposta sintética, revisão parcial e aprovação. A leitura de PDF, de DOCX e da URL da vaga retornou `422 manual_required`. A geração retornou `failed` para a versão aprovada. O download anterior à geração e a tentativa de acesso por outra conta retornaram `404`.

A prova isolada em `wrangler dev --local` (`4.127.1`, data `2026-09-04`) confirmou erros ao chamar `new Worker()` de `node:worker_threads` e `spawn()` de `node:child_process`. São operações usadas na extração isolada de arquivo e no início do Chromium, respectivamente. Executar o fluxo nesse runtime exige adaptar a importação e usar um renderizador como Browser Run com HTML autocontido. OpenNext também executa em `workerd`. Um plano pago aumenta a cota de CPU e compartilha as APIs desse runtime. [Compatibilidade Node.js](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) · [Limites Workers](https://developers.cloudflare.com/workers/platform/limits/) · [OpenNext](https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/) · [Browser Run PDF](https://developers.cloudflare.com/browser-run/quick-actions/pdf-endpoint/)

## Como repetir

1. Rodar `npm run check` e `npm run test:auth` com o Supabase local e duas contas sintéticas. O build usado no ambiente Linux foi `npm ci` e `npm run build` na raiz do app. A imagem de teste usou a base `mcr.microsoft.com/playwright:v1.65.1-noble`, com `/usr/local/` da imagem `node:24.22.3-bookworm-slim`, e iniciou `next start --hostname 0.0.0.0`. Manter `src/server/resume/*.mjs` disponível ao processo. [Imagens Playwright](https://playwright.dev/docs/docker)
2. Rodar com `--cpus=0.50 --memory=512000000 --memory-swap=512000000`, porta HTTP ligada ao loopback do host e `AI_PROVIDER=synthetic`. Usar um arquivo de ambiente local protegido contendo somente as chaves do Supabase **local** e apontar a URL do container para a instância local acessível na rede do Docker.
3. Fazer login, importar PDF e DOCX curtos e longos, confirmar a base e uma vaga colada, gerar proposta, aceitar uma mudança, salvar o preview e aprovar. Repetir a solicitação de renderização da mesma versão para conferir idempotência. Baixar os dois formatos, comparar texto e SHA-256 e repetir o acesso como visitante e como a segunda conta.
4. Para avaliar a saída de rede, ativar `JOB_URL_IMPORT_ENABLED` e usar a fonte registrada na D05. Confirmar que a colagem funciona independentemente da leitura por URL. Ler `memory.peak` e `memory.events` do cgroup v2 ao final.

## Orçamento e validação hospedada

O perfil de hospedagem equivalente no Render custa **US$ 7/mês** no preço publicado. Com Supabase Free, 100 versões do tamanho da fixture longa armazenariam cerca de **6,2 MiB** de PDF e DOCX. Um download de ambos por versão acrescentaria aproximadamente o mesmo volume de transferência, antes do tráfego do restante do app. O custo de IA via OpenRouter depende do modelo elegível e dos tokens cobrados. O teste sintético consumiu zero créditos de IA. [Preços Render](https://render.com/pricing) · [Preços Supabase](https://supabase.com/pricing) · [Roteamento OpenRouter](https://openrouter.ai/docs/guides/routing/provider-selection)

Em D14, confirmar no preview autorizado a inicialização a frio, a gravação de cookies em HTTPS, o pico de memória, as duas renderizações de versões distintas em paralelo, a saída de rede e as cotas da conta. Começar com a colagem habilitada e ativar a leitura por URL depois de testar a fonte na rede do host. A validação de inferência real segue a autorização e os requisitos da [D07](roadmap.md).
