# PRD do CareerFit AI

**Status:** proposta para aprovação · **Objetivo:** ferramenta pessoal e projeto de portfólio.

A implementação segue [entregas com critérios de aceite](roadmap.md). Publicar o piloto assim que o fluxo principal e as verificações estiverem completos permite usar o restante do período de acesso ao Codex para testar, corrigir e polir.

## Problema e público

Igor e a esposa precisam adaptar currículos para vagas específicas com menos trabalho manual e manter um histórico consultável. A ferramenta destaca experiência comprovada e ajuda a reconhecer requisitos ainda sem evidência. Cada pessoa opera em conta própria.

## Fluxo principal

1. Entrar com uma conta provisionada e importar o currículo base em PDF textual ou DOCX. A colagem de texto é o caminho de recuperação para arquivos ilegíveis.
2. Conferir os dados extraídos, corrigir os campos e confirmar uma revisão da base. Adicionar um fato novo somente nesse fluxo, com confirmação explícita.
3. Criar uma vaga por URL pública suportada ou colar sua descrição. Conferir e salvar o texto. Se a extração falhar, a tela mantém o link e oferece o campo de colagem.
4. Pedir uma adaptação. A pessoa pode indicar o que destacar e confirmar fatos adicionais para aquela vaga. A interface lista requisitos, evidências e lacunas e mostra o que muda, com opções de aceitar ou recusar cada sugestão.
5. Conferir o preview consolidado e aprovar o conteúdo exato. Baixar PDF e DOCX quando ambos estiverem prontos.
6. Voltar à vaga, abrir a versão atual ou qualquer versão anterior e baixar os arquivos originais. Gerar uma nova versão parte da revisão ativa da base.

## Requisitos e aceite

| ID | Requisito | Critério de aceite |
| --- | --- | --- |
| RF01 | Contas e acesso privado | Uma pessoa cria a conta com e-mail e senha e confirma o endereço pelo link recebido antes de entrar. Duas contas entram e saem de forma independente. A segunda conta não consegue consultar nem baixar registros da primeira, mesmo com seus identificadores. |
| RF02 | Base confirmada | Importação de DOCX e PDF textual tem fixture de referência. Colagem continua disponível se o parser falhar. A pessoa corrige campos, confirma a revisão e consegue ativar outra revisão sem alterar a anterior. A ação de adaptar exige base confirmada. |
| RF03 | Entrada da vaga | Uma vaga pública de fonte suportada preenche texto editável. URL não suportada, exige login, bloqueada ou vazia abre o fluxo manual. O texto confirmado fica preservado em um snapshot. |
| RF04 | Sugestão fundamentada | A mesma base confirmada gera redações distintas para duas vagas com evidências relevantes diferentes. Cada sugestão tem antes, depois e origem. Uma exigência sem evidência aparece como lacuna. Experiência transferível aparece com seu nome real e com o requisito faltante ainda visível. |
| RF05 | Revisão humana | Mostrar antes, depois, justificativa e fatos de origem. A pessoa aceita ou recusa por item, confere o preview e aprova uma revisão específica. Alteração posterior invalida a tela de aprovação anterior. |
| RF06 | Arquivos ATS | Exportação entrega PDF selecionável e DOCX editável, com uma coluna, títulos claros e o mesmo conteúdo e ordem do preview aprovado. O texto extraído preserva acentos, contatos, datas e seções. |
| RF07 | Histórico | Dois ciclos na mesma vaga produzem v1 e v2. O atalho abre v2 após a publicação dos dois arquivos. v1 continua com os mesmos conteúdo e hashes. Uma falha de v3 mantém v2 como atual. |
| RF08 | Recuperação | Duplo clique na aprovação retorna a mesma versão. Falha de exportação permite tentar novamente para a mesma versão. A interface informa pendência, falha e estado pronto. |
| RF09 | Troca de IA | O adaptador local e um adaptador de API real passam o mesmo contrato. Trocar o provedor por configuração de servidor preserva o fluxo de revisão, aprovação e exportação. |

## Template e idiomas

Interface em português do Brasil. A pessoa escolhe português ou inglês antes de gerar. Com o OpenRouter, o rascunho em inglês traduz o texto profissional da base confirmada e valida as traduções junto das sugestões. No modo sintético, a geração em inglês exige uma base já redigida em inglês. Manter nomes de empresas, cargos oficiais, datas e qualificações como registrados. Usar template A4 de uma coluna com estilos semânticos, margens consistentes e paginação entre blocos ou bullets. Colocar nome e contatos no corpo. Evitar tabelas de layout, ícones como rótulos, caixas de texto e imagens com informação essencial. Uma página é preferência para currículos curtos. A versão pode usar mais páginas para preservar legibilidade. O MVP valida leitura e ordem do texto em ambos os formatos.

## Indicadores do piloto

- Duas contas concluem o percurso da base à recuperação de uma versão anterior. Registrar tempo e pontos de atrito de cada sessão.
- Meta inicial de até 10 minutos em um ciclo usando base já confirmada e vaga colada. Medir do envio da descrição ao download.
- Zero afirmações novas sem evidência no conjunto de testes de qualidade e zero exportação sem aprovação nos testes de integração.
- Registrar volume de chamadas, falhas de extração e custo estimado por adaptação. Retorno de recrutadores pode ser acompanhado voluntariamente durante uso posterior.

## Fora do MVP

- Busca automática de vagas, candidatura automática, gestão de contatos e conta compartilhada.
- Galeria de templates, OCR, formulários de currículo proprietário e navegação em páginas autenticadas.
- Edição livre de fatos no preview, pontuação universal de ATS, tradução oficial de credenciais e geração de carta de apresentação.
