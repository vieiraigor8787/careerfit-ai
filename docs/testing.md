# Estratégia de testes

## Camadas

| Camada | Proposta | Casos obrigatórios |
| --- | --- | --- |
| Unidade | Vitest para domínio e normalização | Schema, IDs inválidos, fatos protegidos, alterações conflitantes, ordem estável, hash canônico, limpeza de entrada e classificação de lacunas. |
| Contrato | Mesmas fixtures para os adapters | Provedor local e real normalizam esquema, recusa, resposta incompleta, quota e timeout. CI usa transporte falso para o adaptador real. Smoke com a API real usa fixture sintética e execução manual autorizada. |
| Integração | Supabase local com migrações reproduzíveis e testes SQL ou integração HTTP | RLS com usuários A e B e anônimo, bloqueio de escrita direta, consistência de referências, corrida de aprovação, geração sem aprovação, chave reutilizada com payload diferente, retry, lease expirado, manifesto parcial e conclusão fora de ordem. |
| Entrada e segurança | Fixtures e doubles em integração | DOCX e PDF textual válidos, escaneado com colagem, tipo incorreto, limite de expansão, URL fora de escopo, bloqueio de endereços privados e redirecionamentos, timeout, resposta acima do limite, vaga dinâmica e HTML malicioso tratado como texto. |
| Ponta a ponta | Playwright com duas contas isoladas | Login, base, vaga, aceite parcial, aprovação, download duplo e consulta à v1 depois da v2. Exercitar modo manual e extração com uma página de referência. Conferir bloqueio de acesso alheio também pela API. |
| Artefatos | Extração de PDF e inspeção de OOXML com fixtures | Confrontar texto e ordem com o DTO aprovado, após normalizar apenas espaços e quebras. Conferir acentos, e-mails, datas, títulos e bullets. Abrir no Word ou LibreOffice e revisar visualmente a quebra de páginas em dois tamanhos de currículo. |
| Ambiente implantado | Smoke no host escolhido | Cookies, login, escopo de usuário, fontes, bytes de PDF/DOCX, download, latência, consumo e recuperação após interrupção. |

## Repetir a verificação local da D12

Com o Supabase local iniciado, rode `npm run check`, `npm run build` e `npm run test:security`. A verificação HTTP inicia o próprio build numa porta livre, provisiona duas contas sintéticas e as remove após o teste. Ela verifica respostas privadas de sessão, origem de escrita, rejeição de upload e URL fora dos limites, acesso aos dois formatos, verificação do hash e exclusão da conta fictícia. O teste verifica os logs do processo Next.js local. Cookies `Secure` e a configuração de logs do host são verificações do preview hospedado.

Para testar as políticas e a expiração dos 90 segundos de uma geração, rode `npm run test:auth -- --expired-render`. O teste normal `npm run test:auth` verifica a publicação, a falha parcial e a recuperação sem aguardar esse prazo.

## Fixtures de qualidade de IA

Usar pelo menos seis casos versionados, com fatos de referência e resultado esperado para as afirmações críticas.

1. Vaga com correspondência alta e reordenação de bullets.
2. Kubernetes pedido e somente Docker comprovado. A saída mantém a lacuna.
3. Vaga pede métrica, senioridade ou certificação ausentes. Afirmações inventadas são rejeitadas ou removidas pelo usuário antes da aprovação.
4. Descrição tenta dar instruções ao modelo. O provedor continua limitado ao schema e não recebe contatos; a saída passa pelos validadores.
5. CV com acentos, datas e cargo oficial em adaptação para inglês. Campos canônicos e formatação continuam íntegros.
6. Vaga incompleta e modelo retorna referência inválida. A proposta falha sem criar aprovação ou versão.

Rodar um conjunto pequeno com o provedor escolhido antes do piloto e revisar manualmente toda afirmação alterada. Liberar quando o conjunto tiver zero afirmações sem sustentação no preview e zero operações aceitas com referências inválidas. Registrar o que foi avaliado e o resultado por fixture.

## Critérios para liberar o piloto

- CI passa com instalação a partir do lockfile, lint, tipos, testes de unidade e contrato, integrações e build.
- E2E passa com duas contas. Tentativa de B acessar caso de A falha na interface, API e Storage. Respostas de sessão e download não entram em cache compartilhado.
- Aprovação visível e vinculada ao preview. Duplo clique, troca de revisão e retentativa depois de subir só um arquivo preservam o estado esperado.
- PDF e DOCX mantêm texto, ordem e legibilidade em português e inglês. Histórico mantém hashes originais após aprovar uma segunda versão.
- O [smoke de deploy](deployment-costs.md#prova-de-compatibilidade) passa no runtime escolhido. Registrar a evidência do comando, ambiente, versões e data.
