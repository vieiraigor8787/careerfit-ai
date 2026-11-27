# Deploy, compatibilidade e custos

Consulta à documentação oficial feita em **26 de novembro de 2026**. A [prova local D02](runtime-spike.md) registra o que funcionou com as primeiras dependências. Revalidar preços, limites e compatibilidade com as dependências finais no ambiente escolhido para o piloto.

## Escolha de runtime

| Opção | Quando usar |
| --- | --- |
| Next.js nativo em Node.js | Referência local e fallback de deploy. Usar versão LTS ativa suportada no host e fixá-la no repositório. O guia do App Router lista Node.js 20.9 como piso. A rota Node.js permite usar Chromium instalado no ambiente se couber no plano. [Instalação](https://nextjs.org/docs/app/getting-started/installation) · [Deploy](https://nextjs.org/docs/app/getting-started/deploying) |
| Cloudflare Workers com vinext | Primeiro candidato em Workers. A Cloudflare o recomenda para projetos novos e o documenta como beta. Reimplementa APIs do Next.js com Vite. Manter o app funcional com Next.js nativo e verificar a paridade de cada recurso usado. [Next.js na Cloudflare](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/) |
| Cloudflare Workers com OpenNext | Segundo candidato se um problema do vinext justificar o teste. Adapta a saída do build Next.js. A documentação do adaptador pede `nodejs_compat` e data de compatibilidade a partir de `2024-09-23`. Seguir os requisitos da combinação fixada e usar preview em `workerd`. APIs Node.js podem ser parciais. [OpenNext na Cloudflare](https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/) · [Compatibilidade Node.js](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) |

## Prova de compatibilidade

Resultado inicial em [D02](runtime-spike.md). D10 repete o fluxo com a implementação final.

1. Fixar versões de Node.js, Next.js, adaptador, Wrangler e libs testadas. Registrar commit e data de compatibilidade. Executar primeiro em Next.js local e depois no preview do runtime escolhido.
2. Em D02, exercitar SSR autenticado e renovação de sessão, uma operação Supabase com duas identidades, requisição HTTP com timeout e extração com fixtures, importação de PDF textual e DOCX, escrita e download de um arquivo privado, render A4 com acentos e geração DOCX. Testar formato e bytes com fixtures curtas e longas. Usar caso sintético para chamada de IA quando houver segredo autorizado.
3. Para Workers, testar Browser Run Quick Actions com HTML interno e bloqueio de requisições externas. O binding `quickAction()` pede data de compatibilidade a partir de `2026-03-24`. Medir CPU por invocação, memória quando disponível, tamanho do bundle, tempo do navegador e duração total. Confirmar limites da conta e registrar o resultado de cada operação. [Quick Actions](https://developers.cloudflare.com/browser-run/quick-actions/) · [Limites Workers](https://developers.cloudflare.com/workers/platform/limits/)
4. Repetir em D10 com as dependências finais. Em D14, rodar smoke hospedado com dados sintéticos em ambiente autorizado. Workers Free é elegível se o fluxo inteiro couber no plano, incluindo a execução do DOCX, a importação e a proteção da saída de rede. Uma falha isolada de URL pode manter colagem disponível enquanto o recurso aguarda validação. Para piloto com URL habilitada, exigir ao menos uma fonte suportada e testada.
5. Se Workers ficar acima das cotas ou faltar suporte essencial, priorizar o fallback Node.js. Considerar Workers Paid apenas se o problema for cota, a estimativa couber no orçamento e a cobrança for aprovada. Em Node.js, testar memória disponível para Chromium. Se for insuficiente, testar Browser Run REST com HTML autocontido e checar disponibilidade e custo na conta, ou dimensionar o host com aprovação.

Um build bem-sucedido é o primeiro sinal. O critério de aceite é a execução do fluxo com sessão válida, isolamento, extração segura, conteúdo fiel e os dois arquivos baixáveis. Atualizar esta página com resultados assim que os testes rodarem.

## Referências de custo em USD

| Item | Base publicada e efeito no piloto |
| --- | --- |
| Supabase | Free a US$ 0 com 500 MB de banco por projeto, 1 GB de Storage, 5 GB de egress e 50 mil usuários ativos mensais. Projetos Free podem pausar após uma semana de inatividade. Pro começa em US$ 25/mês. [Preços Supabase](https://supabase.com/pricing) |
| Cloudflare Workers | Free com 100 mil requisições/dia e 10 ms de CPU por invocação. Paid a partir de US$ 5/mês por conta, com franquias e cobrança por excesso. CPU por chamada pode definir a viabilidade mesmo com dois usuários. [Preços Workers](https://developers.cloudflare.com/workers/platform/pricing/) |
| Cloudflare Browser Run | 10 minutos/dia no Free. No Paid, 10 horas/mês incluídas e US$ 0,09/h adicional. Sessões também têm regras de concorrência. Para PDF por Quick Action, medir tempo de navegador por documento. [Preços Browser Run](https://developers.cloudflare.com/browser-run/pricing/) |
| Fallback Node.js | Render Web Service Free é candidato para teste e entra em repouso após 15 minutos sem tráfego. Starter publicado a partir de US$ 7/mês com 512 MB. Medir viabilidade com Chromium antes de escolher. Manter Supabase como backend. [Render Free](https://render.com/docs/free) · [Preços Render](https://render.com/pricing) |
| IA | Exemplo de orçamento com GPT-5.4 mini a US$ 0,75 por milhão de tokens de entrada e US$ 4,50 por milhão de tokens de saída. Candidato para medição, sujeito à disponibilidade na conta e à qualidade nas fixtures. [Tabela do modelo](https://developers.openai.com/api/docs/models/compare?model=gpt-5.4-mini) |

Com 100 adaptações/mês, uma chamada de 4 mil tokens de entrada e mil de saída por adaptação dá cerca de **US$ 0,75/mês de IA**. O cenário supõe chamadas padrão, sem cache ou retentativa, e saída faturada de mil tokens. Infraestrutura gratuita combinada soma US$ 0 fixos se o uso couber nas cotas. Com Workers Paid e Supabase Free, a base seria US$ 5/mês somados à IA e ao consumo excedente. A estimativa exclui domínio, SMTP, impostos e câmbio. [Tabela do modelo](https://developers.openai.com/api/docs/models/compare?model=gpt-5.4-mini) · [Preços Workers](https://developers.cloudflare.com/workers/platform/pricing/)

## Configuração e operação

- Guardar `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` na configuração pública. Reservar a chave privilegiada do Supabase, a chave do provedor de IA e eventual token REST Browser Run para o servidor. Usar nomes e valores vazios no arquivo de exemplo.
- Tratar local, preview e piloto como ambientes distintos. Aplicar migrações primeiro em local e preview. Usar dados fictícios fora do piloto. Separar segredos e URLs de Auth.
- Medir chamadas e tokens por conta, minutos de navegador e Storage. Propor teto mensal de US$ 5 para IA no piloto, a confirmar. Reservar o custo máximo estimado por chamada de forma atômica e bloquear novas chamadas no teto da aplicação. Usar alertas e limites do provedor disponíveis como camada complementar.
- Registrar versão implantada, migrações aplicadas e instruções de rollback. Reverter código quando compatível com o schema. Corrigir migrações com novas migrações e preservar objetos e identificadores das versões prontas.
