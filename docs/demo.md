# Demo do CareerFit AI

A mesma base gera dois currículos para uma vaga que mudou o foco de interfaces para qualidade. A pessoa aceita só a mudança no resumo, confere a experiência original e baixa as duas versões. Use uma conta de teste e o modo sintético do [preview](https://careerfit-ai-preview.onrender.com/login) ou do [ambiente local](../README.md#rodar-localmente).

## Preparar a base

Em **Currículo base**, preencha os campos com estes dados fictícios. Marque que revisou o conteúdo e clique em **Confirmar revisão**.

| Campo | Conteúdo |
| --- | --- |
| Nome | Lúcia de Sá |
| E-mail | lucia@example.com |
| Resumo | Atuação em produtos digitais. |
| Formação | Engenharia de Software · 2017–2020 |
| Competências | React e CSS, cada um em uma linha. |

Cole em **Experiência**.

```text
Engenheira Front-end · Estúdio Árvore · 2020–2024
Desenvolvi interfaces em React e escrevi testes de componentes.
```

## Gravar ou apresentar a jornada

1. Em **Vagas**, dê o título `Engenharia Front-end` à vaga e cole a primeira descrição. Marque a conferência e clique em **Confirmar descrição**.

   ```text
   Atue na construção de interfaces com React.
   ```

2. Com **Português (Brasil)** selecionado, clique em **Gerar adaptação para esta vaga**. Abra **Revisar proposta**, aceite só a alteração em **Resumo** e clique em **Salvar revisão e gerar preview**. Confira a experiência original, aprove a revisão e baixe o PDF e o Word da v1.
3. Abra a mesma vaga e confirme uma nova descrição. Gere outra proposta, aceite só o resumo, salve a revisão e aprove a v2.

   ```text
   Trabalhe com testes de componentes e garanta a qualidade.
   Cypress obrigatório
   ```

4. Abra **Requisitos, evidências e lacunas** e mostre o requisito de Cypress. Volte ao **Histórico de currículos**, abra os atalhos da v2 e depois os dois arquivos da v1.

| O que mostrar | Resultado esperado |
| --- | --- |
| Resumo da v1 | Desenvolvimento de interfaces em React e escrita de testes de componentes. |
| Resumo da v2 | Escrita de testes de componentes e desenvolvimento de interfaces em React. |
| Evidência nas duas | Desenvolvi interfaces em React e escrevi testes de componentes. |
| Lacuna na v2 | Cypress obrigatório. O requisito fica no painel e fora do currículo. |
| Histórico | v2 aparece como atual e v1 continua disponível com o conteúdo original. |

Para a apresentação de portfólio, comece mostrando os dois resumos lado a lado. Depois abra a evidência, mostre a confirmação por item e termine no histórico. Use apenas essa base, as descrições fictícias e os documentos gerados para a apresentação.
