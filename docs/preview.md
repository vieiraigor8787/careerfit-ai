# Preview do CareerFit AI

A D14 usa o Render Free para o primeiro teste hospedado com dados sintéticos. O container roda Next.js em Node.js 24 e inclui a versão de Chromium correspondente ao Playwright do projeto. O plano oferece 0,1 CPU e 512 MB. A [validação D10](runtime-validation.md) encontrou timeout ao extrair PDF a 0,1 CPU. O smoke hospedado precisa registrar o comportamento de importação a frio, a alternativa de colagem e a duração da renderização. [Planos Render](https://render.com/docs/compute-plans) · [Limites do Free](https://render.com/docs/free)

## Configuração do preview

1. Use um Web Service Docker no Render com o `Dockerfile` da raiz. Selecione **Free**, branch `main`, deploy manual e health check em `/api/health`. A imagem atende em `0.0.0.0` na porta `PORT`. Registre o commit e a região no smoke. [Deploy Docker](https://render.com/docs/docker) · [Web Services](https://render.com/docs/web-services) · [Health checks](https://render.com/docs/health-checks)
2. Use o Supabase destinado ao preview. Confirme as migrações da versão, o login anônimo desativado e o bucket privado `resume-versions`. Provisione duas contas com dados sintéticos para testar isolamento. [Configuração do Supabase Auth](https://supabase.com/docs/guides/auth/general-configuration) · [Migrações](https://supabase.com/docs/guides/deployment/database-migrations)
3. No ambiente do serviço, configure `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` do preview. Guarde `SUPABASE_SECRET_KEY` no gerenciador de variáveis do Render. Comece com `AI_PROVIDER=synthetic`, `JOB_URL_IMPORT_ENABLED=false` e `PREVIEW_LOW_CPU=true`. Essa última opção usa 15 segundos para a extração de arquivos e 60 segundos para o renderizador de PDF, dentro da reserva de 90 segundos. Antes de ativar o OpenRouter, configure a chave e revise o orçamento e a janela de geração. [Variáveis do Render](https://render.com/docs/configure-environment-variables) · [Pipeline de IA](ai-pipeline.md)

O build usa arquivos do repositório e pacotes públicos. As variáveis do Supabase são lidas na execução do servidor e os arquivos do ambiente local ficam fora do contexto do Docker. O serviço do Render oferece uma URL HTTPS, e a autorização do app restringe os dados aos usuários provisionados. A resposta de health check só confirma que o processo atende a HTTP.

## Cadastro com e-mail

No Supabase, habilite cadastro, mantenha confirmação obrigatória e adicione `https://careerfit-ai-preview.onrender.com/auth/confirmacao` à lista de URLs permitidas. O template **Confirm signup** deve usar `{{ .ConfirmationURL }}`. No Render, declare `AUTH_SIGNUP_ORIGIN=https://careerfit-ai-preview.onrender.com` e `AUTH_EMAIL_SIGNUP_ENABLED=true` e implante o commit com a página `/cadastro`. [Templates de e-mail](https://supabase.com/docs/guides/auth/auth-email-templates)

O SMTP padrão do Supabase permite testes com os e-mails da equipe do projeto. Cadastros com outros destinatários requerem SMTP próprio. O Mailpit recebe as mensagens no desenvolvimento local. [SMTP do Supabase](https://supabase.com/docs/guides/auth/auth-smtp)

## Reproduzir localmente

Use um arquivo separado de variáveis para o container, com permissões restritas. Aponte o Supabase para uma instância local alcançável pela rede do Docker. No Docker Desktop com Supabase na porta padrão, use `http://host.docker.internal:54321`. Use só as chaves dessa instância e o provedor sintético.

```sh
docker build -t careerfit-ai:preview .
docker run --rm --init --cpus=0.1 --memory=512000000 --memory-swap=512000000 \
  --env-file /caminho/para/env-do-container \
  -e PREVIEW_LOW_CPU=true \
  -p 127.0.0.1:41980:10000 careerfit-ai:preview
```

O perfil Free reproduz a cota de CPU e memória. A latência hospedada também depende do host, da rede e da retomada após inatividade.

Em 30 de novembro de 2026, a imagem compilou sem arquivos de ambiente e rodou como `pwuser` em Linux ARM64. Em 0,5 CPU e 512 MB, duas contas sintéticas validaram a jornada HTTP em português e inglês, com revisão, importação e download dos dois formatos, comparação com o preview e preservação da versão anterior. Em 0,1 CPU, os primeiros testes de importação ofereceram colagem após o prazo do parser.

Com `PREVIEW_LOW_CPU=true`, em 0,1 CPU e 512 MB, a fixture curta importou PDF em 7,7 s e DOCX em 1,5 s. A geração do PDF e do Word levou 45,1 s. A revisão parcial, o bloqueio da segunda conta, a comparação do texto e a integridade dos downloads passaram. O pico de memória foi de 259 MB, sem encerramento por falta de memória.

No perfil local de 0,1 CPU, duas jornadas sincronizadas excederam os prazos de importação de PDF e de renderização. O teste hospedado em Oregon passou com os mesmos tipos de documento.

## Aceite hospedado

- Abra `/api/health` e anote o tempo da primeira resposta após inatividade. Em duas sessões independentes, confira login, logout, renovação do cookie `Secure` e redirecionamento do visitante.
- Importe um PDF e um DOCX textuais, teste a colagem de currículo e grave a base confirmada. Cadastre uma vaga manual, gere uma proposta, aceite parte das sugestões e confira o texto do preview.
- Aprove e baixe os dois formatos. Compare texto, ordem, paginação e SHA-256 com o preview e o manifesto. Gere uma segunda versão para confirmar o atalho atual e a integridade dos dois arquivos anteriores.
- Acesse a proposta e os links de download pela segunda conta e por um visitante. Confirme as recusas e o cabeçalho `private, no-store` nos downloads autorizados.
- Registre duração e memória com fixtures curta e longa e repita com duas renderizações concorrentes. Teste uma fonte suportada separadamente antes de habilitar a extração por URL. Mantenha a colagem disponível.
- Registre plano, região, commit, migrações, uso e resultados em [runtime](runtime-validation.md). Apague as contas e arquivos sintéticos ao encerrar o teste. Volte a um deploy compatível pelo histórico do Render se for necessário reverter código. Corrija o schema com migrações incrementais. [Rollbacks Render](https://render.com/docs/rollbacks)

## Resultado de 30 de novembro de 2026

O [preview hospedado](https://careerfit-ai-preview.onrender.com) usa Render Free em Oregon, Docker e o commit `abf64cd`. As oito migrações até `20261129204500` estão aplicadas no Supabase hospedado. O cadastro público está desativado e o bucket de versões está privado. O preview usa o provedor sintético.

| Verificação HTTPS | Resultado |
| --- | --- |
| Health check após o primeiro deploy | HTTP 200 em 0,40 s |
| Sessão e isolamento | Duas contas sintéticas entraram com cookie `Secure` e `HttpOnly`. O painel redirecionou o visitante para o login. O logout removeu o cookie. Downloads alheios e sem sessão foram recusados. |
| Adaptação e exportação em PT e EN | Trechos da vaga foram enviados por colagem. Aprovação parcial e fidelidade passaram nos quatro arquivos. Geração em 11,0 s e 3,7 s. |
| Histórico | A versão 2 apareceu como atual e os hashes de PDF e DOCX da versão 1 foram preservados. |
| Duas exportações simultâneas | Fixtures curta e longa importaram PDF em 4,9 s e 5,8 s, DOCX em 1,8 s e 1,7 s. As duas gerações terminaram em 6,2 s e 6,7 s, com hashes conferidos. |
| Memória e IA | Maior amostra de memória na janela inicial de teste de 301 MB. O provedor sintético não consumiu créditos do OpenRouter. |

Restam a medição após o repouso de 15 minutos do Free, a renovação após expiração do cookie e a leitura de URL na rede do host. O preview usa a colagem de vaga durante essa etapa.
