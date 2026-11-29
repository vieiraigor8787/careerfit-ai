# Modelo de dados

## Entidades

IDs UUID e datas UTC. `user_id` é obrigatório em registros privados. Usar referências compostas por dono e identificador, com chaves únicas correspondentes, para impedir vínculos entre contas. Manter schema versionado para objetos JSON.

| Tabela | Campos e integridade |
| --- | --- |
| `resume_bases` | `id`, `user_id` único, `active_revision_id`, `created_at`. A revisão ativa pertence a essa base. |
| `resume_base_revisions` | `base_id`, `revision_number`, `source_object_key` opcional, `schema_version`, `content_json`, `content_hash`, `confirmed_at`. Conteúdo contém fatos com IDs estáveis no snapshot, contatos, datas, experiência, formação, projetos e habilidades. Imutável após confirmação. |
| `jobs` | `id`, `user_id`, `title`, `company`, `active_snapshot_id`, `updated_at`. Os campos `current_version_id` e `last_version_number` entram com a aprovação e exportação. |
| `job_snapshots` | `job_id`, `user_id`, `snapshot_number`, `title`, `company`, `source_kind` (`url` ou `manual`), `source_url` canônica opcional, `description_text`, `content_hash`, `created_at`. Imutável após confirmação. |
| `job_import_attempts` | Uma janela de 60 segundos por conta, com até seis leituras de URL. Guarda apenas início da janela e contador. |
| `adaptation_proposals` | `job_id`, `job_snapshot_id`, `base_id`, `base_revision_id`, `input_hash`, `language`, `provider`, `model`, `prompt_version`, `schema_version`, `output_json`, `created_at`. A linha existe quando a proposta está pronta e guarda a saída validada. |
| `proposal_reviews` | `proposal_id`, `revision_number`, IDs aceitos, snapshot consolidado, `review_hash`, `template_version`, `created_at`. Revisões são append-only. Locks na proposta coordenam revisão e aprovação. |
| `resume_versions` | `job_id`, `version_number`, `proposal_id` único, `review_id` único, `approved_hash`, `approved_by`, `approved_at`, `render_status`, `attempt_id`, `lease_expires_at`, `ready_at`, `failure_code`. Identidade, aprovação e conteúdo referenciado são imutáveis. |
| `resume_artifacts` | `version_id`, `format` (`pdf`, `docx`), `object_key`, `sha256`, `bytes`, `created_at`. Uma linha por par versão e formato. Manifesto imutável depois de publicado. |
| `operation_requests` | Na D06 guarda `user_id`, `idempotency_key`, `request_hash`, `status`, `resource_id`, `failure_code`, `created_at`, `expires_at` e as referências da base e da vaga. A chave é única por usuário nas operações de proposta e a tabela é privada ao servidor. Tokens e custo reservado entram com o adaptador real. |

Unicidades adicionais em `(base_id, revision_number)`, `(proposal_id, revision_number)` e `(job_id, version_number)`. Referências devem preservar o contexto além do usuário. Por exemplo, a revisão aprovada pertence à própria proposta e o snapshot da proposta pertence à própria vaga. Indexar histórico por `(user_id, job_id, version_number)` e cadências de expiração e recuperação. Ordenar histórico de forma decrescente por número de versão.

Na D04, o conteúdo confirmado guarda nome, e-mail opcional, seções de texto e o texto que a pessoa preferir manter sem classificação. A confirmação usa a identidade verificada e cria e ativa a revisão na mesma transação. O Postgres calcula o SHA-256 da representação JSONB. Reenvio de conteúdo idêntico à revisão ativa reaproveita essa revisão. A ativação muda o ponteiro da base e preserva as revisões existentes. Edições concorrentes que alterariam uma revisão ativa diferente recebem conflito.

## Aprovação e publicação

1. A requisição carrega o ID e o hash da revisão exibida. Calcular o hash no servidor sobre uma serialização canônica do conteúdo consolidado, idioma, IDs da base e da vaga confirmadas e versão do template. Fixar o schema de serialização e testar sua estabilidade.
2. Em transação, verificar dono e resolver eventual reenvio antes de verificar obsolescência. A mesma chave e o mesmo payload devolvem a mesma versão. Chave com payload diferente ou segunda aprovação de outra revisão da proposta retorna conflito. Para uma aprovação nova, bloquear base, vaga e proposta em ordem consistente. Conferir a revisão e o hash persistidos. Uma revisão mais nova, base ativa trocada ou snapshot ativo trocado gera conflito. Registrar a versão aprovada e reservar o próximo número da vaga na mesma transação.
3. Claim transacional muda `pending` ou `failed` para `rendering` e cria token e prazo de tentativa. Uma tentativa expirada pode ser substituída. Publicação e registro de falha exigem tentativa vigente e token correspondente. Uma resposta perdida após publicação devolve `ready` na próxima consulta.
4. Gravar os dois objetos privados sem overwrite em `{user_id}/versions/{version_id}/{attempt_id}/{format}`. Publicar os dois registros de manifesto, mover para `ready` e atualizar o ponteiro da vaga em uma única transação. O ponteiro avança somente se o número pronto superar o atual. Assim, renderizações fora de ordem preservam a versão atual correta.
5. Se apenas um objeto subir, se houver timeout ou se a transação falhar, a conta ainda não pode baixar a versão. Marcar falha ou liberar pela expiração. Tentar novamente a mesma versão com nova pasta. Limpar objetos órfãos com rotina operacional após janela de segurança, verificando ausência de manifesto e de tentativa vigente. Manter o renderizador da versão de template fixada enquanto houver versões pendentes que dependam dele.

Na exportação, o caminho de sucesso é `pending → rendering → ready` e o de recuperação é `rendering → failed → rendering`. `ready` é terminal. Registros publicados ficam imutáveis durante uso normal. Exclusão por privacidade é uma operação privilegiada e intencional, com remoção de objetos via API de Storage. Ver [segurança e dados pessoais](security.md).
