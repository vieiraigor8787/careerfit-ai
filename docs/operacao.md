# Operação do CareerFit AI

O [preview](https://careerfit-ai-preview.onrender.com) usa Render Free em Oregon, Supabase hospedado e `AI_PROVIDER=synthetic`. O deploy é manual. Use a [página do preview](preview.md) para conferir as variáveis e a [matriz de aceite](aceite.md) antes de abrir o piloto com dados reais.

## Diagnosticar e recuperar

| Sinal | O que conferir |
| --- | --- |
| Primeira abertura lenta | Consulte `/api/health`. No Free, 15 minutos sem tráfego podem colocar o serviço em repouso. Se a demora persistir, confira o deploy ativo e os logs no Render. HTTP 200 confirma a resposta do processo. Teste também a sessão antes de declarar a recuperação. |
| Cadastro sem e-mail | Confira **Supabase → Authentication**, confirmação obrigatória, template, URL de retorno e limites de envio. O SMTP padrão cobre endereços da equipe. Em local, consulte o Mailpit. |
| Proposta retorna 502 | Se usar OpenRouter, consulte em `operation_requests.generation_metrics` apenas resultado, modelo, tempo e tokens. `incomplete` indica resposta que terminou incompleta. `invalid_output` indica resposta rejeitada na validação. `timeout` indica que o prazo expirou. |
| PDF ou Word falhou | Abra **Vagas → Histórico de currículos → Retomar geração** ou use **Tentar novamente** na revisão aprovada. Confira os dois downloads. A versão anterior continua atual até os dois arquivos da nova ficarem prontos. |
| Link de vaga indisponível | Cole a descrição e confirme o texto. A extração depende da fonte permitida e está desativada no preview. |

Registre horário, commit, ambiente, código da falha e contagens. Mantenha credenciais, cookies, URLs com tokens e trechos de vaga ou currículo fora do registro. [Limites do Render Free](https://render.com/docs/free) · [Logs Render](https://render.com/docs/logging) · [SMTP Supabase](https://supabase.com/docs/guides/auth/auth-smtp)

## Implantar ou reverter

1. Confirme o commit, as verificações do repositório e a compatibilidade com o schema hospedado. Para mudanças de banco, revise as migrações com a opção `--dry-run` no projeto de destino e registre o ponto de recuperação antes de aplicá-las. [Migrações Supabase](https://supabase.com/docs/guides/deployment/database-migrations)
2. No Render, implante o commit escolhido e confira `/api/health`, login, uma revisão aprovada e os dois downloads com dados fictícios. Registre o commit implantado e as migrações aplicadas. [Deploys Render](https://render.com/docs/deploys)
3. Em uma regressão de código, selecione um deploy anterior compatível e confira quais variáveis ele reutilizará. Se esse deploy usava uma chave já revogada, faça um novo deploy do código compatível com as variáveis atuais. Corrija schema com uma migração incremental. [Rollback Render](https://render.com/docs/rollbacks)

## Rotacionar chaves

1. Identifique o ambiente e as aplicações que usam a chave. Para o Supabase hospedado, crie a substituta em **Settings → API Keys**. Para o OpenRouter, crie uma chave dedicada e confira o limite de crédito antes de ativar o provedor. Em incidente com chave exposta, revogue a chave afetada imediatamente. [Chaves Supabase](https://supabase.com/docs/guides/getting-started/api-keys) · [Chaves OpenRouter](https://openrouter.ai/docs/api/reference/authentication)
2. Atualize `SUPABASE_SECRET_KEY` ou `OPENROUTER_API_KEY` nas variáveis privadas do serviço correto do Render. Se trocar a chave publicada do Supabase, atualize `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` nos ambientes afetados. Em desenvolvimento, use o arquivo local ignorado pelo Git. Implante o serviço com os novos valores. [Variáveis Render](https://render.com/docs/configure-environment-variables)
3. Valide sessão e criação de proposta sintética, ou uma adaptação fictícia autorizada se a chave rotacionada for a do OpenRouter. Confira PDF e DOCX e revogue a chave antiga numa rotação planejada depois que a substituição estiver confirmada.

## Recuperar ou excluir dados

- Para backup, confirme o plano e siga o método de exportação indicado pelo Supabase. Guarde cópias protegidas do banco e dos arquivos dos buckets privados. O backup do banco preserva metadados de Storage, e os objetos binários precisam de cópia própria. Registre versão e data das duas cópias. [Backups Supabase](https://supabase.com/docs/guides/platform/backups) · [Copiar objetos do Storage](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore#restore-storage-objects)
- Restaure primeiro em um projeto isolado. Confira Auth, RLS, donos dos registros e o vínculo entre manifesto e arquivos. Reaplique as exclusões ocorridas após o ponto restaurado e verifique dois logins, acesso cruzado e os hashes dos downloads antes de liberar o ambiente.
- Para excluir uma conta, confirme a autorização e o projeto, interrompa gravações, remova os objetos pelos caminhos do usuário e exclua a conta em Auth. Verifique a revogação da sessão, a propagação dos registros e a retenção de backups pelo [procedimento de exclusão](security.md#procedimento-de-exclusão-de-conta).
