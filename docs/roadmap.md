# Roadmap de implementação por entregas

**Estado:** D01 concluída com instalação limpa, lint, tipos, teste e build verificados em Node.js 24. D02 concluída com os resultados e limites da prova na [matriz de compatibilidade](runtime-spike.md). D03 concluída com a migração e o isolamento de contas verificados em Supabase local. D04 concluída com testes Vitest e validação HTTP no build de produção local, cobrindo importação, colagem, confirmação, histórico e reativação de revisões. Os IDs `D01` a `D15` identificam tarefas. Execute as tarefas autorizadas em sequência, avançando assim que as dependências e o aceite permitirem. Uma sessão pode cobrir várias tarefas e chegar à publicação do piloto. Use dados sintéticos até liberar o piloto.

D05 concluída com testes Vitest, banco local limpo e a jornada HTTP no build de produção. A leitura da página pública de referência da Sólides, a colagem, o histórico e o isolamento entre contas passaram. A D06 liga a versão confirmada ao serviço de propostas. A leitura de URL no host do piloto depende da verificação do runtime e da saída de rede.

D06 concluída com o adaptador sintético e a proposta de teste. A suíte Vitest, a integração no Supabase local e o teste HTTP verificam evidência, lacuna, mudança de ordem, reservas concorrentes e reaproveitamento de pedidos. O OpenRouter entra na D07.

D07 conecta o OpenRouter e valida evidências e métricas no servidor. A integração local e o transporte simulado cobrem consentimento, lacunas, evidência transferível, saída estruturada e métricas. Em 29 de novembro de 2026, o smoke externo com dados fictícios e teto zero recebeu HTTP 404. O catálogo da conta não apresentou endpoint gratuito com saída estruturada e ZDR. O smoke com inferência bem-sucedida fica pendente de um endpoint elegível e de autorização para usar créditos, se necessário.

D08 concluída com Vitest, integração no Supabase local, teste HTTP e aceite parcial no Playwright. A aprovação fixa o preview pelo hash e reserva uma versão em `pending`.

D09 concluída com geração e download de PDF e Word no template ATS. O Playwright confirmou a geração após a aprovação. A extração de texto dos dois formatos preservou o preview em currículos de uma ou várias páginas. A integração no Supabase local confirmou que uma falha parcial mantém a versão atual e permite nova tentativa na mesma versão aprovada.

D10 concluiu a validação local de runtime. Next.js com Node.js 24 em Linux, a 0,5 CPU e 512 MB, passou da sessão à importação de arquivos e ao download de PDF e DOCX. A conclusão e os custos estão na [validação de runtime](runtime-validation.md). A D11 entrega o histórico por vaga. O preview hospedado fica para D14.

D11 entregou o histórico por vaga com metadados de origem, atalhos da versão atual, downloads anteriores e acesso à retomada. Os testes locais verificaram os bytes e hashes de PDF e DOCX da v1 após a publicação da v2. A falha da v3 manteve a v2 atual. Na integração, concluir a v3 depois da v4 manteve a v4 atual. A D12 cobre segurança e falhas do fluxo completo.

D12 concluiu a verificação local de segurança com duas contas sintéticas e um visitante. Foram testados limites, cache, origem de requisições, recusa de downloads alheios, integridade por SHA-256, expiração de tentativa, ausência de dados reservados nos logs do Next.js e exclusão da conta de teste. O procedimento está em [segurança](security.md#procedimento-de-exclusão-de-conta). A D13 verifica a jornada e a fidelidade dos arquivos em dois idiomas.

Antes da D13, o schema v2 acrescentou adaptação textual ao resumo e aos trechos profissionais com evidência. O aceite exige que duas vagas relevantes à mesma base gerem redações distintas, que a revisão apresente antes, depois e origem e que os arquivos reflitam a seleção aprovada. Propostas e exportações existentes permanecem disponíveis. [Pipeline de IA](ai-pipeline.md)

D13 concluiu a jornada local em português e inglês com o seletor de idioma, os mesmos títulos no preview e nos dois formatos e a verificação de fidelidade textual, layout e acesso. As escolhas da revisão e o histórico foram preservados. A chamada fictícia em inglês passou no OpenRouter. Os resultados e as verificações pendentes do ambiente hospedado estão em [testes](testing.md#validação-da-d13).

A D14 publicou o preview no Render Free e verificou sessão HTTPS, duas contas isoladas, aprovação parcial, importação, dois formatos, histórico e duas renderizações simultâneas. O [procedimento de preview](preview.md) registra configuração, uso, tempos e verificações residuais.

A D15 reúne a [demo de portfólio](demo.md), a [matriz RF01–RF09](aceite.md) e o [guia operacional](operacao.md). O aceite das duas pessoas e a autorização de uso de dados reais continuam pendentes.

## Primeira publicação

Concluir primeiro a jornada de login, base confirmada, vaga, proposta fundamentada, aprovação, PDF e DOCX no template padrão e histórico. A colagem da vaga permite validar a jornada enquanto a extração por URL passa pela verificação própria. Registrar o que está pendente antes de liberar a extração.

Publicar o piloto hospedado com acesso privado assim que o destino estiver autorizado e passarem os testes essenciais de fluxo, isolamento das contas, direitos de download, fidelidade do conteúdo e histórico. Rodar o teste rápido no host escolhido. Se a primeira versão ficar pronta na mesma sessão, seguir para a publicação assim que cumprir essas condições.

Após publicar, usar o projeto e priorizar os ajustes pelo que acontecer de verdade. Primeiro corrigir bloqueios e erros de fidelidade. Depois melhorar importação, revisão, layout e custo com base no uso, e preparar a demo de portfólio com dados sintéticos.

## Fundação e entrada de dados

| ID | Tarefa para o Codex | Depende de | Aceite verificável |
| --- | --- | --- | --- |
| D01 | Inicializar Next.js App Router com TypeScript, gerenciador de pacotes e lockfile. Definir comandos de lint, tipos, testes e build. Criar arquivo de ambiente vazio e instruções locais. | Aprovação do plano | Uma instalação limpa inicia a app, roda verificação de tipos, lint e gera build. O README descreve os comandos. |
| D02 | Fazer spike em Next.js nativo e vinext. Testar dependências de PDF/DOCX, Supabase e limites de runtime. Avaliar OpenNext se houver incompatibilidade explicável. | D01 | Matriz reúne versões, fixtures, métricas e resultados com decisão provisória. Node.js fica exercitado para fallback. |
| D03 | Criar migrações e políticas, login SSR e provisionamento privado das duas contas de teste. | D01 | Migrações sobem em banco limpo. Sessões A, B e anônima passam nos testes de isolamento e logout. |
| D04 | Implementar importação, edição, confirmação e troca da revisão ativa da base. | D02, D03 | PDF textual e DOCX de referência entram no formulário. PDF escaneado oferece colagem. Nova revisão conserva a anterior. Cobre RF02. |
| D05 | Implementar cadastro de vaga, snapshot e extração limitada a uma fonte pública validada, com colagem. | D02, D03 | Extração válida preenche o editor, falha oferece colagem e o pipeline usa apenas o snapshot confirmado. Testes verificam limites e saída de rede. Cobre RF03. |

## Adaptação e exportação

| ID | Tarefa para o Codex | Depende de | Aceite verificável |
| --- | --- | --- | --- |
| D06 | Definir contratos, schemas, adaptador sintético e serviço de propostas com quota e idempotência. | D04, D05 | Fixture passa do requisito ao diff. Credenciais ausentes ficam registradas apenas como configuração não preenchida. Resposta malformada não vira proposta. |
| D07 | Implementar adaptador real, evidências, validação de fatos protegidos e métricas sem texto. | D06 | Adaptadores passam no mesmo contrato. Fixture de Docker/Kubernetes conserva a lacuna. Executar smoke real com dado sintético quando houver autorização e chave. Cobre RF04 e RF09. |
| D08 | Implementar tela de revisão, preview consolidado e aprovação transacional. | D06, D07 | Recusa parcial aparece no preview. Aprovação vincula hash e revisão. Tela obsoleta recebe conflito. Clique repetido retorna a mesma versão. Cobre RF05. |
| D09 | Implementar template, renderizadores, manifestos privados e retry. | D02, D08 | Aprovação gera os dois formatos no runtime de referência. Teste de falha parcial conserva o ponteiro atual e permite retry da mesma versão. Cobre RF06 e RF08. |
| D10 | Reexecutar a matriz de runtime com a implementação final e medir limites com fixtures. | D02, D09 | Registrar runtime escolhido, dados do teste e custo estimado. Smoke local de sessão, importação, exportação e download passa no destino técnico escolhido. |

## Histórico e piloto

| ID | Tarefa para o Codex | Depende de | Aceite verificável |
| --- | --- | --- | --- |
| D11 | Entregar histórico, atalho para versão atual, metadados de origem e retomada de tentativas. | D08, D09 | v1 permanece com os mesmos bytes após v2. Finalização fora de ordem preserva a versão mais recente que está pronta. Cobre RF07. |
| D12 | Cobrir segurança e falhas com testes de RLS, upload, extração, sessão, storage e limites. Escrever procedimento de exclusão. | D03–D11 | Terceiro sem sessão e conta B ficam sem PDF/DOCX de A. Chaves, conteúdo e links temporários ficam fora dos logs. Cobre RF01. |
| D13 | Rodar jornada E2E, comparação textual, leitura visual e avaliação de fidelidade com fixtures em dois idiomas. | D11, D12 | Os critérios de [testes](testing.md#critérios-para-liberar-o-piloto) passam ou têm bugs com reprodução registrada. |
| D14 | Preparar e, quando autorizado, implantar preview privado. Rodar smoke hospedado, revisar orçamento e corrigir falhas críticas. | D10, D13 | Evidência registra login, duas contas isoladas, vaga, aprovação, downloads, uso e latência no destino escolhido. |
| D15 | Revisar aceite com as duas pessoas, fechar documentação operacional e preparar uma demo de portfólio com dados sintéticos. | D14 | Critérios RF01–RF09 têm evidência. O responsável recebe instruções para operar, recuperar, rotacionar segredos e excluir dados. O piloto usa dados reais após aceite e autorização. |

## Como abrir uma tarefa no Codex

> Execute D01 do roadmap do CareerFit AI. Leia AGENTS.md e os documentos ligados à tarefa. Entregue somente o escopo de D01. Rode as verificações da tarefa e informe o resultado. Use configuração local e valores vazios para credenciais.

Em tarefas seguintes, trocar o ID e incluir a evidência da tarefa anterior. Se uma dependência externa atrasar, avançar com o adaptador de fixtures e o ambiente local. Manter em aberto o aceite que depende de serviço real. Priorizar base confirmada, vaga colada, revisão, exportação e histórico antes de expandir fontes de vagas ou adicionar outro provedor real.
