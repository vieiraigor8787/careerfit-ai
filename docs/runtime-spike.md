# D02 | Prova local de compatibilidade

Veja a [validação D10](runtime-validation.md) para o resultado com o app completo e a escolha do runtime para o piloto.

Executada em 27 de novembro de 2026, em cópias isoladas do app da D01. A prova usa duas identidades fictícias, um serviço HTTP local que simula as respostas de Auth e Storage, uma vaga HTML sintética e documentos com texto em português. O projeto Supabase hospedado, os créditos do OpenRouter e o ambiente Cloudflare de produção ficaram fora desta rodada.

## Decisão provisória

Continuar a implementação do MVP em **Next.js nativo com Node.js 24**. Preservar o caminho de **Cloudflare Workers com vinext** para D10. A prévia local de Workers passou pelos testes comuns de sessão, arquivo privado simulado, extração de HTML, DOCX e PDF, incluindo geração via Browser Run local. A escolha do host depende das medições com as dependências finais e das condições do plano. [Vinext em Cloudflare Workers](https://vinext.dev/docs/deploying/cloudflare) · [Limites de Workers](https://developers.cloudflare.com/workers/platform/limits/)

## Versões verificadas

| Componente | Versão |
| --- | --- |
| Node.js e Next.js | 24.22.3 e 16.4.6 |
| React e docx | 19.3.1 e 9.16.1 |
| Supabase SSR e Supabase JS | 0.12.7 e 2.119.2 |
| Mammoth, LinkeDOM e unpdf | 1.13.0, 0.18.15 e 2.2.3 |
| Playwright Core e Google Chrome | 1.65.1 e 158.0.8127.89 |
| vinext, adaptador Cloudflare e Vite | 1.4.7, 1.5.0 e 8.3.0 |
| Cloudflare Vite Plugin, cf e workerd | 2.0.0-rc.5, 1.0.0-rc.6 e 1.20261123.1 |

A prévia usou o plugin oficial do Vite, `vite build` e `vite preview`, com `compatibilityDate` de `2026-11-27`. A variante Node.js usou `next build` e `next start`. A configuração de produção segue em aberto até D10.

## Matriz

Tempos são observações de uma execução local, em milissegundos de ponta a ponta. A primeira chamada de cada operação pode incluir inicialização. Os números da tabela não servem como consumo de CPU, memória ou previsão de custo na Cloudflare.

| Caso sintético | Next.js em Node.js | vinext em workerd local |
| --- | --- | --- |
| Página SSR com sessão A, B e anônima | Passou · 186 ms | Passou · 267 ms |
| Renovação de sessão e `Set-Cookie` | Passou · 49 ms | Passou · 37 ms |
| Upload e download pelo SDK, bloqueio de B e anônimo | Passou · 48 ms | Passou · 90 ms |
| Extração de título de HTML e cancelamento por prazo | Passou · 197 ms | Passou · 220 ms |
| Gerar e reler DOCX de 1 e 120 parágrafos | Passou · 305 e 54 ms · 9.479 e 9.561 bytes | Passou · 194 e 88 ms · mesmos tamanhos |
| Importar PDF de 1 e 3 páginas com `unpdf`, mantendo acentos | Passou · 219 e 27 ms | Passou · 47 e 26 ms |
| Gerar PDF A4, com 1 e 3 páginas | Chromium via Playwright passou · 197 e 156 ms · 19.637 e 20.782 bytes | Browser Run local passou · 4.632 e 785 ms incluindo releitura · 20.573 e 22.897 bytes |

Os testes de sessão e arquivos exercitam o SDK e a adaptação do runtime. As respostas de autorização vêm da simulação. As políticas reais de RLS, o controle de acesso do bucket e as contas reais ficam para D03 e a rodada de integração.

A importação direta com `pdfjs-dist` 6.5.438 excedeu o prazo de 6 segundos no Node.js para os dois PDFs. O teste seguinte passou com `unpdf`, que empacota o leitor para runtimes sem um processo de worker separado. Usar `unpdf` como primeiro candidato para PDF textual em D04. [unpdf](https://github.com/unjs/unpdf)

O Browser Run aceitou HTML autocontido com o formato documentado `a4` e um filtro para requisições HTTP. A primeira execução baixou o navegador da simulação e chegou a responder depois do prazo de 30 segundos do teste. A repetição com o navegador instalado passou nos dois tamanhos. A rodada D10 deve verificar o bloqueio de um recurso externo de teste e o tempo no ambiente hospedado. [Quick Actions locais](https://developers.cloudflare.com/browser-run/quick-actions/#test-quick-actions-locally) · [Opções do PDF](https://developers.cloudflare.com/browser-run/quick-actions/pdf-endpoint/)

O pacote do Worker com a prova ficou em aproximadamente **3,77 MB** de módulos e **1,16 MB** somando a compactação gzip de cada módulo, sem sourcemaps nem assets separados. São medidas dos arquivos gerados localmente. CPU por requisição, memória e tempo de navegador hospedado seguem pendentes.

## O que repetir em D10

1. Rodar o app final no runtime escolhido com duas contas de teste e uma sessão anônima. Conferir renovação, RLS, buckets privados e ausência de cache compartilhado.
2. Importar e exportar DOCX/PDF curtos e longos com o template aprovado, incluindo acentos, links, ordem do texto e paginação. Em Workers, medir CPU, memória, duração do Browser Run e tamanho final do pacote antes de decidir sobre o plano Free. [Browser Run PDF](https://developers.cloudflare.com/browser-run/quick-actions/pdf-endpoint/) · [Limites de Workers](https://developers.cloudflare.com/workers/platform/limits/)
3. Validar uma fonte pública de vagas com limites e controles de saída de rede. A fixture da D02 cobre parsing e cancelamento por prazo. O fallback manual continua disponível.
