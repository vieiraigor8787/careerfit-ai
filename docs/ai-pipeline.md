# Pipeline de IA

## Etapas

1. **Confirmar entradas.** Ler o snapshot da vaga e a revisão ativa da base pelo ID e pela sessão. Usar a descrição como texto e preparar fatos com IDs, tipos e valores. Excluir nome, contatos, endereço e identificadores internos de usuário do payload da IA. Remover outros dados pessoais desnecessários. Recolocar contatos no documento pelo snapshot confirmado.
2. **Analisar e sugerir.** Fazer uma chamada estruturada para extrair requisitos e propor operações sobre a base. Separar instruções fixas de dados recebidos. Vaga e currículo ficam em blocos de dados. O provedor recebe texto e schema e devolve dados, sem ferramentas, navegação ou acesso ao banco e à exportação.
3. **Validar no servidor.** Limitar tamanho e contagem, checar schema, IDs, propriedade de referências e consistência entre operações. Aplicar à base numa ordem determinística e rejeitar conflitos. Sem proposta válida, informar falha recuperável e conservar as entradas.
4. **Revisar.** Comparar base, redação sugerida e evidências. Exibir proposta e lacunas separadamente. O usuário escolhe mudanças e o servidor produz o preview exato e um hash de aprovação.
5. **Aprovar e gerar.** Congelar a revisão aprovada. Os renderizadores recebem apenas o conteúdo congelado e o template associado. Exportação e retentativas dispensam novas chamadas ao modelo.

## Contrato do adaptador

`AdaptationProvider.generate(input) → { result, usage, provider, model }`. A entrada leva idioma, requisitos de schema, descrição normalizada, fatos, orçamento de tokens e prazo da chamada. O retorno do serviço normaliza tokens de entrada e saída, identificador técnico de requisição, recusas, timeout, cota e resposta inválida. O domínio valida o mesmo schema para qualquer provedor.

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
- `AI_PROVIDER=synthetic` ou uma configuração vazia seleciona o adaptador local. O OpenRouter fica para a D07, com saída estruturada, `AI_MODEL`, `OPENROUTER_API_KEY` e validação independente. Configurações de provedor indisponíveis retornam um estado recuperável na D06. Nenhuma chamada externa ocorre durante a proposta de teste.
- Propor limites iniciais de 20 mil caracteres de descrição, 8 mil tokens de entrada, 2 mil de saída, 30 segundos por chamada e 10 tentativas diárias por conta. Avisar quando a entrada exceder o orçamento e pedir redução explícita. Medir e ajustar no piloto.
- Reservar quota e idempotência antes de chamar a API. Usar chave e hash do payload para que cliques repetidos recuperem o mesmo resultado ou estado. Aceitar, no máximo, uma retentativa controlada para falha transitória inequívoca dentro do orçamento. Em resposta ambígua após timeout, registrar erro recuperável e pedir nova tentativa explícita.
- Versionar schema, prompt e templates no repositório. Guardar versão de prompt, provedor, modelo, contagem de tokens, latência, estado e código de falha. Excluir textos integrais e conteúdo bruto de telemetria.

Na D06, a reserva e a gravação passam por duas RPCs restritas à chave do servidor Supabase. A sessão e as políticas de leitura filtram as entradas por conta. Uma chave repetida com o mesmo payload devolve o estado anterior, inclusive após a cota. O prazo da reserva é de 60 segundos e a cota é de dez tentativas por dia UTC. A proposta só é gravada depois da validação do schema e das referências. A revisão com aprovação e a exportação entram em tarefas posteriores. [Chaves da API do Supabase](https://supabase.com/docs/guides/getting-started/api-keys)
