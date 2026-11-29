# Deploy, compatibilidade e custos

Consulta à documentação oficial atualizada em **29 de novembro de 2026**. A [prova D02](runtime-spike.md) registra o experimento inicial. A [validação D10](runtime-validation.md) registra o teste com a implementação do produto e a decisão para o piloto.

## Escolha de runtime

| Opção | Quando usar |
| --- | --- |
| Next.js nativo em Node.js 24 | Runtime escolhido para o piloto. Executa a importação em thread isolada e a exportação PDF com Chromium. Render com Docker é o candidato hospedado para a D14. [Deploy Next.js](https://nextjs.org/docs/app/getting-started/deploying) · [Docker no Render](https://render.com/docs/docker) |
| Cloudflare Workers com vinext | Candidato para uma adaptação posterior. O `workerd` local rejeitou as operações de criação de thread e de subprocesso, usadas na importação e no PDF, respectivamente. O Browser Run resolve a necessidade de executar Chromium localmente em Workers se o renderizador for adaptado. A importação ainda precisa de outro isolamento. [Next.js na Cloudflare](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/) · [Compatibilidade Node.js](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) · [Browser Run PDF](https://developers.cloudflare.com/browser-run/quick-actions/pdf-endpoint/) |
| Cloudflare Workers com OpenNext | Reavaliar se surgir uma incompatibilidade específica do vinext. Os dois adaptadores executam em `workerd` e estão sujeitos às mesmas limitações de runtime. [OpenNext na Cloudflare](https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/) |

## Prova de compatibilidade

Usar a [matriz da D10](runtime-validation.md) e as mesmas classes de fixtures para comparar o preview hospedado.

1. Em D14, publicar um preview autorizado do Node.js em ambiente separado. Fixar as versões do container e registrar o commit, região e plano usados. Validar início a frio e a disponibilidade do Chromium e das fontes.
2. Usar duas contas sintéticas e uma navegação anônima. Verificar sessão e renovação via cookie `Secure`, isolamento, importação PDF/DOCX, aprovação, geração, download privado e fidelidade. Medir pico de memória, duração dos dois tamanhos de currículo e comportamento com duas gerações distintas em paralelo.
3. Começar com colagem de vaga e habilitar leitura de URL depois de confirmar que uma fonte suportada funciona na saída de rede do preview. Registrar códigos de retorno e preservar a opção manual.
4. Se o plano escolhido exceder o orçamento de memória ou prazo do render, avaliar limitação de renderizações simultâneas, um processo de render dedicado ou um host com mais memória. Confirmar custo e autorização antes de mudar de plano.
5. Se Workers voltar a ser candidato, testar o Browser Run com o template final e verificar bloqueio de rede, isolamento da importação, proteção da leitura de URL e as cotas de CPU e memória. Registrar também o tempo de navegador faturado quando houver execução hospedada. [Quick Actions](https://developers.cloudflare.com/browser-run/quick-actions/) · [Limites Workers](https://developers.cloudflare.com/workers/platform/limits/)

Um build bem-sucedido é o primeiro sinal. O critério de aceite é a execução do fluxo com sessão válida, isolamento, extração segura, conteúdo fiel e os dois arquivos baixáveis. Atualizar esta página com resultados assim que os testes rodarem.

## Referências de custo em USD

| Item | Base publicada e efeito no piloto |
| --- | --- |
| Supabase | Free a US$ 0 com 500 MB de banco por projeto, 1 GB de Storage, 5 GB de egress e 50 mil usuários ativos mensais. Projetos Free podem pausar após uma semana de inatividade. Pro começa em US$ 25/mês. [Preços Supabase](https://supabase.com/pricing) |
| Cloudflare Workers | Free com 100 mil requisições/dia e 10 ms de CPU por invocação. Paid a partir de US$ 5/mês por conta, com franquias e cobrança por excesso. CPU por chamada pode definir a viabilidade mesmo com dois usuários. [Preços Workers](https://developers.cloudflare.com/workers/platform/pricing/) |
| Cloudflare Browser Run | 10 minutos/dia no Free. No Paid, 10 horas/mês incluídas e US$ 0,09/h adicional. Sessões também têm regras de concorrência. Para PDF por Quick Action, medir tempo de navegador por documento. [Preços Browser Run](https://developers.cloudflare.com/browser-run/pricing/) |
| Node.js no Render | Free custa US$ 0/mês, com 0,1 CPU e 512 MB, e entra em repouso após 15 minutos sem tráfego. O plano de US$ 7/mês oferece 0,5 CPU com os mesmos 512 MB. O plano de US$ 25/mês oferece 1 CPU e 2 GB. Manter Supabase como backend. [Planos de computação](https://render.com/docs/compute-plans) · [Render Free](https://render.com/docs/free) · [Preços Render](https://render.com/pricing) |
| IA | Exemplo de orçamento com GPT-5.4 mini a US$ 0,75 por milhão de tokens de entrada e US$ 4,50 por milhão de tokens de saída. Candidato para medição, sujeito à disponibilidade na conta e à qualidade nas fixtures. [Tabela do modelo](https://developers.openai.com/api/docs/models/compare?model=gpt-5.4-mini) |

Com 100 adaptações/mês, uma chamada de 4 mil tokens de entrada e mil de saída por adaptação dá cerca de **US$ 0,75/mês de IA**. O cenário supõe chamadas padrão, sem cache ou retentativa, e saída faturada de mil tokens. Infraestrutura gratuita combinada soma US$ 0 fixos se o uso couber nas cotas. Com Workers Paid e Supabase Free, a base seria US$ 5/mês somados à IA e ao consumo excedente. A estimativa exclui domínio, SMTP, impostos e câmbio. [Tabela do modelo](https://developers.openai.com/api/docs/models/compare?model=gpt-5.4-mini) · [Preços Workers](https://developers.cloudflare.com/workers/platform/pricing/)

## Configuração e operação

- Guardar `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` na configuração pública. Reservar a chave privilegiada do Supabase, a chave do provedor de IA e eventual token REST Browser Run para o servidor. Usar nomes e valores vazios no arquivo de exemplo.
- Tratar local, preview e piloto como ambientes distintos. Aplicar migrações primeiro em local e preview. Usar dados fictícios fora do piloto. Separar segredos e URLs de Auth.
- Medir chamadas e tokens por conta, minutos de navegador e Storage. Propor teto mensal de US$ 5 para IA no piloto, a confirmar. Reservar o custo máximo estimado por chamada de forma atômica e bloquear novas chamadas no teto da aplicação. Usar alertas e limites do provedor disponíveis como camada complementar.
- Registrar versão implantada, migrações aplicadas e instruções de rollback. Reverter código quando compatível com o schema. Corrigir migrações com novas migrações e preservar objetos e identificadores das versões prontas.
