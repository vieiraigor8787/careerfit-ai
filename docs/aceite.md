# Aceite do piloto

O [PRD](prd.md#requisitos-e-aceite) define os requisitos RF01 a RF09. A tabela registra a evidência técnica e as verificações que dependem do ambiente ou das duas pessoas. A [demo](demo.md) usa dados fictícios durante toda a revisão.

| Requisito | Evidência técnica | Revisão das duas pessoas |
| --- | --- | --- |
| RF01 · Contas | Mailpit confirmou o fluxo de cadastro local com link de uso único. O preview passou com login HTTPS e isolamento de sessão e arquivos. O envio para destinatários externos à equipe depende de SMTP próprio. [Cadastro e preview](preview.md#cadastro-com-e-mail) | Cada pessoa usa sua própria conta e tenta abrir um link de teste da outra. |
| RF02 · Base | A importação de PDF e DOCX e a colagem passaram. A integração confirma revisões e reativa versões anteriores. [Testes locais](testing.md) · [Teste hospedado](preview.md#resultado-de-30-de-novembro-de-2026) | Conferir campos e confirmar a base antes de adaptar. |
| RF03 · Vaga | A D05 validou extração da fonte suportada e alternativa manual. O preview usa colagem e preserva os snapshots. A extração na rede do Render segue pendente. [Restrições da extração](security.md#importação-e-extração) · [Preview](preview.md) | Colar e confirmar uma descrição fictícia. |
| RF04 · Adaptação | A fixture altera o foco do resumo entre React e testes de componentes. Cypress fica como lacuna. O teste de contrato mantém Kubernetes como lacuna quando há apenas Docker. [Demo](demo.md) · [IA e evidências](ai-pipeline.md) | Conferir o antes, o depois e a origem de cada sugestão que marcar. |
| RF05 · Aprovação | O aceite parcial vincula a aprovação ao hash do preview. A revisão anterior recebe conflito quando fica obsoleta. [Testes](testing.md) | Aceitar só o resumo, conferir o preview e aprovar. |
| RF06 · Formatos | PDF e DOCX do preview foram comparados com o texto aprovado em PT/EN. A inspeção local conferiu páginas, acentos, cargos e datas. [D13](testing.md#validação-da-d13) · [D14](preview.md#resultado-de-30-de-novembro-de-2026) | Abrir os dois downloads e conferir conteúdo e leitura. |
| RF07 · Histórico | A v2 ficou atual, a v1 conservou os hashes e uma falha de v3 preservou a v2. A ordem de término das gerações foi exercitada localmente. [Histórico e roadmap](roadmap.md) · [D14](preview.md#resultado-de-30-de-novembro-de-2026) | Criar v2 da mesma vaga e reabrir a v1. |
| RF08 · Recuperação | O teste de integração verifica aprovação repetida, falha parcial de exportação e retentativa na mesma versão. [Comandos de teste](testing.md#repetir-a-verificação-local-da-d12) | Conferir os estados da revisão, aprovação e arquivos prontos durante a demo. |
| RF09 · Provedor | Vitest cobre os adaptadores. Uma chamada real com dados fictícios passou na D13. A jornada hospedada usa o modo sintético. [D13](testing.md#validação-da-d13) · [Configuração do provedor](ai-pipeline.md#implementação-e-limites-iniciais) | Revisar a qualidade com o provedor previsto para o piloto antes de autorizar dados reais. |

## Registrar o aceite

1. Cada participante segue a demo em uma sessão própria e anota `OK` ou `bloqueio`, com a etapa e o comportamento observado. Na comparação de contas, use apenas links da fixture. Registre o resultado da segunda conta mesmo que ela ainda dependa de provisionamento ou de SMTP.
2. Consolide a data, o commit, os resultados e eventuais bloqueios num registro privado. O repositório público guarda somente critérios e dados fictícios.
3. Antes do piloto com dados reais, confirme os dois aceites, o destinatário dos e-mails, o provedor e orçamento de IA, a política de tratamento dos currículos e a autorização para o ambiente. [Critérios de liberação](testing.md#critérios-para-liberar-o-piloto) · [Operação](operacao.md)

## Evidência da D15

Em 30 de novembro de 2026, o build local passou com 52 testes Vitest, lint, TypeScript e as integrações de Auth e HTTP. A demo do repositório passou no build de produção local com duas contas fictícias. Confirmou uma só revisão da base, dois resumos distintos, quatro downloads, reimportação fiel dos arquivos, bloqueio de acesso cruzado e os mesmos hashes SHA-256 da v1 após publicar a v2. O health check HTTPS do preview retornou HTTP 200 em uma consulta de disponibilidade.

O aceite humano está pendente. A retomada após repouso, a renovação de sessão expirada no host e a extração por URL no Render também seguem como verificações do ambiente. Veja o [registro do preview](preview.md).
