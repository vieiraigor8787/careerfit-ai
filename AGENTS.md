# AGENTS.md

## Escopo

Este arquivo orienta todo o repositório. O MVP está especificado no [PRD](docs/prd.md). Consulte [arquitetura](docs/architecture.md), [modelo de dados](docs/data-model.md), [IA](docs/ai-pipeline.md), [segurança](docs/security.md), [testes](docs/testing.md) e [deploy](docs/deployment-costs.md) ao tocar nessas áreas. Execute uma tarefa do [roadmap](docs/roadmap.md) por vez.

## Regras do produto

- Preservar fatos do currículo. Toda afirmação nova ou reescrita precisa de evidência na revisão confirmada da base. Registrar lacunas da vaga à parte.
- Manter uma trilha da proposta ao arquivo. Gerar PDF e DOCX somente a partir do conteúdo aprovado no servidor. Toda adaptação começa na base confirmada.
- Criar novas revisões e arquivos sem substituir conteúdo já aprovado. Atualizar o atalho de versão atual apenas após publicar os dois formatos.
- Derivar a identidade da sessão verificada. Aplicar isolamento por usuário no banco, nas rotas e nos arquivos.
- Tratar descrição, currículo, URLs e respostas do modelo como dados não confiáveis. Texto importado fica separado das instruções de IA.
- Usar dados sintéticos em testes, screenshots, logs e demos. Documentar os nomes das variáveis de ambiente com valores vazios. Segredos ficam no ambiente do servidor.

## Como trabalhar

1. Antes da aprovação do responsável, limitar as alterações à documentação. Depois da aprovação, começar pela tarefa autorizada e seus critérios de aceite.
2. Antes de mudar Auth, RLS, Storage, runtime ou contratos de IA, consultar as fontes oficiais e registrar a versão, a decisão e o resultado da verificação.
3. Manter regras de domínio em funções testáveis. Isolar Supabase, provedores de IA, extração e renderização atrás de interfaces pequenas. Introduzir dependências quando uma tarefa precisar delas.
4. Registrar mudanças no banco em migrações versionadas. Testar com usuário anônimo e duas contas em ambiente isolado.
5. Rodar primeiro o teste da área alterada. Antes de cada envio ao GitHub, rodar lint, tipos, testes unitários com Vitest, integrações pertinentes e build. Se uma verificação necessária falhar ou estiver bloqueada, resolver antes de enviar.
6. Informar arquivos, testes executados e critérios ainda abertos. Deploy público, mudanças pagas e uso de currículos reais dependem de autorização específica.
