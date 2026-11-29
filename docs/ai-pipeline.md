# Pipeline de IA

## Etapas

1. **Confirmar entradas.** Ler o snapshot da vaga e a revisão ativa da base pelo ID e pela sessão. Usar a descrição como texto e preparar fatos com IDs, tipos e valores. Excluir nome, contatos, endereço e identificadores internos de usuário do payload da IA. Remover outros dados pessoais desnecessários. Recolocar contatos no documento pelo snapshot confirmado.
2. **Analisar e sugerir.** Fazer uma chamada estruturada para extrair requisitos e propor operações sobre a base. Separar instruções fixas de dados recebidos. Vaga e currículo ficam em blocos de dados. O provedor recebe texto e schema e devolve dados, sem ferramentas, navegação ou acesso ao banco e à exportação.
3. **Validar no servidor.** Limitar tamanho e contagem, checar schema, IDs, propriedade de referências e consistência entre operações. Aplicar à base numa ordem determinística e rejeitar conflitos. Sem proposta válida, informar falha recuperável e conservar as entradas.
4. **Revisar.** Comparar base, redação sugerida e evidências. Exibir proposta e lacunas separadamente. O usuário escolhe mudanças e o servidor produz o preview exato e um hash de aprovação.
5. **Aprovar e gerar.** Congelar a revisão aprovada. Os renderizadores recebem apenas o conteúdo congelado e o template associado. Exportação e retentativas dispensam novas chamadas ao modelo.

## Contrato do adaptador

`AdaptationProvider.generate(input, options) → { content, usage }`. O adaptador também declara `provider` e `model`. A chamada leva idioma, descrição normalizada, fatos, versão do schema e prazo. O serviço valida o mesmo schema para os dois provedores e registra modelo atendente, tokens, custo, latência e resultado quando disponíveis.

| Bloco | Estrutura mínima |
| --- | --- |
| Requisitos | ID local, prioridade `required` / `preferred` / `unspecified`, trecho literal da vaga e estado `evidenced` / `transferable` / `gap`. |
| Evidências | IDs de fatos da própria revisão e relação explicada com o requisito. `gap` fica visível mesmo quando houver item transferível para apresentar. |
| Alterações | ID único, operação permitida, ID de alvo quando aplicável, redação sugerida quando aplicável, justificativa, IDs de evidência e requisitos associados. |
| Operações | Reordenar seções ou bullets permitidos, omitir itens opcionais ou reescrever resumo e bullets. Preservar campos canônicos e uma ordem estável para itens não alterados. |

O servidor deriva o texto anterior da base. Datas, métricas, nomes de empresas, cargos oficiais, tecnologias e credenciais precisam coincidir com os fatos citados. Campos canônicos são copiados do snapshot. Bloquear acréscimos detectáveis de números, durações, qualificações e entidades fora das evidências. Um ID válido por si só não prova que o texto é fiel. Mostrar os trechos de origem lado a lado e bloquear sugestões cuja evidência seja insuficiente. Se a pessoa identifica um fato novo verdadeiro, ela o confirma numa nova revisão da base e pede outra proposta.

Exemplo fictício. A vaga exige Kubernetes. A base confirma deploy de um projeto com Docker. O preview pode destacar o deploy com Docker. Kubernetes continua marcado como lacuna e só passa ao currículo após ser registrado e confirmado na base.

## Implementação e limites iniciais

- A D06 entrega o adaptador determinístico `synthetic/literal-v1`. Ele procura correspondências literais entre trechos da vaga e fatos da base. A operação `promote_fact` adianta um trecho existente entre os trechos analisados de uma seção. Nomes, e-mails, URLs e telefones reconhecidos ficam fora dessa análise.
- `AI_PROVIDER=synthetic` ou vazio seleciona o adaptador local. A D07 conecta `AI_PROVIDER=openrouter` com `OPENROUTER_API_KEY` no servidor. `AI_MODEL` aceita um modelo explícito ou usa `openrouter/auto` com `cost_tier: low`. A requisição usa JSON Schema estrito e exige suporte aos parâmetros. O teto de roteamento é US$ 0,50 por milhão de tokens de entrada e US$ 2 por milhão de saída, com preço por requisição zero. Para modelos `:free` e `openrouter/free`, os três tetos são zero. O preço efetivo depende do endpoint escolhido. [JSON Schema no OpenRouter](https://openrouter.ai/docs/guides/features/structured-outputs) · [Auto Router](https://openrouter.ai/docs/guides/routing/routers/auto-router) · [Tetos e privacidade no roteamento](https://openrouter.ai/docs/guides/routing/provider-selection)
- A descrição pode ter até 20 mil caracteres. Para o OpenRouter, o orçamento estimado de entrada é 8 mil tokens, calculado sobre o tamanho UTF-8 das mensagens e do schema. A saída é limitada a 2 mil tokens. Cada chamada tem prazo de 30 segundos e cada conta tem dez tentativas diárias compartilhadas pelos dois provedores. Entradas que excedem o orçamento pedem redução explícita.
- Reservar quota e idempotência antes de chamar a API. Usar chave e hash do payload para que cliques repetidos recuperem o mesmo resultado ou estado. Aceitar, no máximo, uma retentativa controlada para falha transitória inequívoca dentro do orçamento. Em resposta ambígua após timeout, registrar erro recuperável e pedir nova tentativa explícita.
- Versionar schema, prompt e templates no repositório. Guardar versão de prompt, provedor, modelo, contagem de tokens, latência, estado e código de falha. Excluir textos integrais e conteúdo bruto de telemetria.

Na D06, a reserva e a gravação passam por duas RPCs restritas à chave do servidor Supabase. A sessão e as políticas de leitura filtram as entradas por conta. Uma chave repetida com o mesmo payload devolve o estado anterior, inclusive após a cota. O prazo da reserva é de 60 segundos e a cota é de dez tentativas por dia UTC. A proposta só é gravada depois da validação do schema e das referências. A revisão com aprovação e a exportação entram em tarefas posteriores. [Chaves da API do Supabase](https://supabase.com/docs/guides/getting-started/api-keys)

Na D07, o OpenRouter recebe trechos profissionais e descrição filtrada após consentimento. A validação usa citações literais e IDs do snapshot. Se a evidência alegada estiver ausente ou negada, o requisito fica como lacuna e perde os movimentos associados. Um trecho transferível pode ficar visível como experiência relacionada. A aplicação faz uma chamada por reserva e guarda métricas sem mensagens, respostas brutas ou contatos.
