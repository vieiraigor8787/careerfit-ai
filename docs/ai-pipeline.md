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
| Alterações | ID único, operação permitida, ID do trecho que sustenta a sugestão e IDs dos requisitos associados. O servidor deriva a redação e mostra a evidência literal. |
| Operações | `focus_summary` cria ou substitui um resumo com foco na vaga. `rewrite_fact` reescreve um trecho profissional reconhecido. `promote_fact` adianta um trecho na própria seção. |

O servidor deriva o texto anterior da base. Datas, métricas, nomes de empresas, cargos oficiais, tecnologias e credenciais precisam coincidir com os fatos citados. Campos canônicos são copiados do snapshot. Bloquear acréscimos detectáveis de números, durações, qualificações e entidades fora das evidências. Um ID válido por si só não prova que o texto é fiel. Mostrar os trechos de origem lado a lado e bloquear sugestões cuja evidência seja insuficiente. Se a pessoa identifica um fato novo verdadeiro, ela o confirma numa nova revisão da base e pede outra proposta.

Exemplo fictício. A base registra “Desenvolvi interfaces em React e escrevi testes de componentes”. Para uma vaga centrada em qualidade, a sugestão pode ser “Escrita de testes de componentes e desenvolvimento de interfaces em React”. A outra vaga pode dar ênfase a React no início. Um requisito de Cypress sem evidência fica visível como lacuna.

## Implementação e limites iniciais

- A versão `synthetic/literal-v2` usa regras locais de correspondência e pode separar termos técnicos explícitos de descrições longas. Ambos os provedores produzem propostas no schema v2. O modelo seleciona operações e evidências. A aplicação transforma formas verbais reconhecidas ou prioriza orações comprovadas, preservando o conteúdo literal dos complementos. O resumo pode usar trechos de experiência ou do texto livre importado. Resumos com linhas de contato filtradas ficam protegidos. Propostas salvas no schema v1 continuam disponíveis.
- `AI_PROVIDER=synthetic` ou vazio seleciona o adaptador local. A D07 conecta `AI_PROVIDER=openrouter` com `OPENROUTER_API_KEY` no servidor. `AI_MODEL` aceita um modelo explícito ou usa `openrouter/auto` com `cost_tier: low`. A requisição usa JSON Schema estrito e exige suporte aos parâmetros. O teto de roteamento é US$ 0,50 por milhão de tokens de entrada e US$ 2 por milhão de saída, com preço por requisição zero. Para modelos `:free` e `openrouter/free`, os três tetos são zero. O preço efetivo depende do endpoint escolhido. [JSON Schema no OpenRouter](https://openrouter.ai/docs/guides/features/structured-outputs) · [Auto Router](https://openrouter.ai/docs/guides/routing/routers/auto-router) · [Tetos e privacidade no roteamento](https://openrouter.ai/docs/guides/routing/provider-selection)
- O Auto Router passou com duas vagas fictícias da mesma base após excluir a revisão `deepseek/deepseek-v4.1-flash-1017`, que atingiu o limite de saída duas vezes. O roteador continua selecionando o modelo dentre as opções elegíveis. [Exclusões no Auto Router](https://openrouter.ai/docs/guides/routing/routers/auto-router#excluding-models)
- A descrição pode ter até 20 mil caracteres. Para o OpenRouter, o orçamento estimado de entrada é 12 mil tokens, calculado sobre o tamanho UTF-8 das mensagens e do schema. A saída é limitada a 2 mil tokens com modelo explícito e 4 mil no Auto Router para incluir eventuais tokens de raciocínio. Cada chamada tem prazo de 30 segundos e cada conta tem dez tentativas diárias compartilhadas pelos dois provedores. Entradas que excedem o orçamento pedem redução explícita. [Tokens de raciocínio no OpenRouter](https://openrouter.ai/docs/guides/best-practices/reasoning-tokens)
- Reservar quota e idempotência antes de chamar a API. Usar chave e hash do payload para que cliques repetidos recuperem o mesmo resultado ou estado. Aceitar, no máximo, uma retentativa controlada para falha transitória inequívoca dentro do orçamento. Em resposta ambígua após timeout, registrar erro recuperável e pedir nova tentativa explícita.
- Versionar schema, prompt e templates no repositório. Guardar versão de prompt, provedor, modelo, contagem de tokens, latência, estado e código de falha. Excluir textos integrais e conteúdo bruto de telemetria.

Na D06, a reserva e a gravação passam por duas RPCs restritas à chave do servidor Supabase. A sessão e as políticas de leitura filtram as entradas por conta. Uma chave repetida com o mesmo payload devolve o estado anterior, inclusive após a cota. O prazo da reserva é de 60 segundos e a cota é de dez tentativas por dia UTC. A proposta só é gravada depois da validação do schema e das referências. A revisão com aprovação e a exportação entram em tarefas posteriores. [Chaves da API do Supabase](https://supabase.com/docs/guides/getting-started/api-keys)

O OpenRouter recebe trechos profissionais e descrição filtrada após consentimento. A validação usa citações literais e IDs do snapshot. Se a evidência alegada estiver ausente ou negada, o requisito fica como lacuna e perde as alterações associadas. Um trecho transferível pode ficar visível como experiência relacionada. A aplicação faz uma chamada por reserva e guarda métricas sem mensagens, respostas brutas ou contatos.
