# Conferência de Pedidos

Aplicação interna para registrar o envio de pedidos, confirmar o recebimento físico e acompanhar devoluções entre os setores da empresa.

**Endereço de produção:** https://conferencia-pedidos.castorcredito.workers.dev

Este README descreve a arquitetura atualmente utilizada. Para instruções operacionais detalhadas de configuração e atualização do ambiente existente, consulte também [LEIA-PRIMEIRO.md](./LEIA-PRIMEIRO.md).

---

## 1. Arquitetura atual

O projeto não utiliza mais Cloudflare Pages nem depende exclusivamente de login Google.

| Componente | Responsabilidade |
| --- | --- |
| **React + TypeScript + Vite** | Interface do sistema, compilada para arquivos estáticos na pasta `dist`. |
| **Supabase** | PostgreSQL, autenticação, políticas de acesso (RLS) e atualização em tempo real. |
| **Cloudflare Workers** | Publica a interface e executa a API administrativa `/api/usuarios`, usada para criar usuários e redefinir senhas. |
| **GitHub** | Repositório do código e histórico de alterações. A branch de produção é `main`. |

O Worker serve os arquivos de `dist` e encaminha as chamadas `/api/*` para o código do Worker. A configuração fica em [wrangler.jsonc](./wrangler.jsonc).

### Variáveis de ambiente

O projeto utiliza variáveis em dois momentos diferentes:

**Variáveis de build (Vite / interface):**

- `VITE_SUPABASE_URL`: URL do projeto Supabase.
- `VITE_SUPABASE_ANON_KEY`: chave pública anon/publishable do mesmo projeto.

**Variáveis de execução (Cloudflare Worker):**

- `SUPABASE_URL`: URL do projeto Supabase.
- `SUPABASE_ANON_KEY`: chave pública do mesmo projeto.
- `SUPABASE_SERVICE_ROLE_KEY`: chave privada usada pelo endpoint administrativo. Deve ser cadastrada como **Secret** no Cloudflare, nunca no código, no GitHub ou em uma variável `VITE_*`.

As variáveis de build e de execução têm finalidades diferentes. Configure ambas no projeto Cloudflare. Não compartilhe valores de chaves ou tokens.

---

## 2. Setores e acesso

O sistema possui quatro setores:

- **Financeiro** (`FINANCEIRO`)
- **Comercial** (`COMERCIAL`)
- **Logística** (`LOGISTICA`)
- **Estofados** (`ESTOFADOS`)

O administrador cadastra cada usuário e define seu setor na aba **Acessos**. O usuário não escolhe nem altera o próprio setor pela tela de login.

### Login dos usuários

- O acesso normal é feito com login e senha.
- Um login simples, como `joao.silva`, é convertido internamente para `joao.silva@castor.local`. Quando é informado um e-mail completo, ele é utilizado como identificador.
- A senha inicial ou de redefinição atualmente definida no código é `123456`. No primeiro acesso após a criação ou redefinição, o usuário precisa cadastrar uma senha pessoal com pelo menos seis caracteres.
- O botão **Administrador: entrar com Google** permanece disponível para a conta administrativa autorizada no Supabase. A autorização administrativa é conferida no banco; o botão Google, sozinho, não concede privilégios.

O aplicativo também controla o acesso por dia no navegador: após a mudança do dia local, o usuário precisa entrar novamente.

---

## 3. Funcionalidades

### Empresas e identificação de pedidos

Cada lote enviado exige a seleção da empresa dos pedidos. O cadastro oficial é: **Nordeste (09), Ourinhos (10), Sul (20) e Minas (30)**. O código é texto de dois caracteres, preservando o zero à esquerda do Nordeste, e acompanha o pedido no histórico, na conferência, na devolução, no reenvio, na busca e na exportação.

A identidade do pedido é **empresa + número**. A prevenção de duplicidade considera empresa, número e setor de destino; assim, o mesmo número pode existir simultaneamente em empresas diferentes, sem duplicar o mesmo pedido ativo dentro da mesma empresa e destino.

Pedidos criados antes dessa atualização permanecem com empresa não informada, pois o sistema não presume a empresa com base no número. A aba administrativa **Empresas antigas** permite classificar os pedidos antigos ainda em aberto; ao classificar, os eventos anteriores daquele pedido recebem a mesma empresa. Registros antigos já concluídos podem continuar aparecendo como “Empresa não informada” no histórico.

### Envio e conferência

- Um setor seleciona a empresa dos pedidos, o destino e envia números individualmente ou em lote.
- O limite é de **500 pedidos por envio**.
- O sistema remove espaços e o sufixo `.0` dos números colados e elimina duplicados no próprio lote.
- Pedidos que já estejam abertos no setor de destino não são enviados novamente.
- O setor de destino confirma o recebimento físico ou devolve o pedido com o motivo.
- O setor de origem pode corrigir o número de um pedido devolvido e reenviá-lo.
- Um pedido físico recebido sem constar na relação pode ser registrado como divergência, para o setor indicado confirmar o envio.

### Histórico, pesquisa e registros

- **Buscar pedido:** pesquisa pelo número e permite consultar eventos por período de envio ou de recebimento.
- **Registros:** apresenta os pedidos originados pelo setor no dia atual, com filtros por número e status e exportação CSV compatível com Excel.
- O histórico registra envio, confirmação, devolução e outras movimentações relevantes.

### Controle exclusivo do Financeiro

A aba **Pedidos parados** aparece somente para usuários do Financeiro. Ela apresenta, do mais antigo ao mais recente, pedidos cujo recebimento físico foi confirmado pelo Financeiro e para os quais não foi identificado um envio posterior feito por esse setor. A tabela apresenta ordem numérica, empresa, número do pedido, data de entrada e dias no setor, com filtros por coluna.

O Financeiro pode retirar manualmente um pedido da lista mediante justificativa obrigatória. A retirada fica registrada com motivo, usuário e data/hora, sem apagar o pedido original nem seu histórico.

### Atualização

O sistema usa Supabase Realtime para invalidar as consultas quando há alterações na tabela de pedidos. Também realiza novas consultas periódicas: a lista operacional a cada 10 segundos e o painel de controle do Financeiro a cada 30 segundos.

---

## 4. Banco de dados

As principais tabelas são:

- `pedidos`: pedidos, empresa, número, setores de origem/destino, status e datas.
- `pedido_eventos`: histórico de movimentações.
- `acessos`: login/e-mail e setor autorizado.
- `administradores`: contas com permissão administrativa.
- `profiles`: perfil associado à conta de autenticação.

### Criação de um banco novo

Para instalar em um projeto Supabase vazio, aplique os scripts na ordem necessária:

1. `supabase/schema.sql`: cria os tipos, tabelas, funções, políticas e dados iniciais.
2. `supabase/atualizacao-v2.sql`: adiciona campos e regras da versão atual do fluxo de pedidos, incluindo exclusão lógica, divergências, ordenação e troca de senha.
3. `supabase/atualizacao-v3-estofados.sql`: adiciona o setor Estofados ao tipo de setor.
4. `supabase/atualizacao-v4-permissoes-pedidos.sql`: restringe quem pode alterar pedidos, mantendo a consulta entre setores.
5. `supabase/atualizacao-v5a-empresas-colunas.sql`: fase A, adiciona as colunas de empresa sem interromper o sistema atual.
6. `supabase/atualizacao-v5b-empresas-regras.sql`: fase B, ativa a chave de duplicidade por empresa, as regras RLS, os gatilhos e a classificação dos registros antigos. Execute somente depois de publicar o código novo no Cloudflare.
7. `supabase/atualizacao-v6-pedidos-parados-retirada.sql`: registra retiradas manuais dos pedidos parados do Financeiro, com justificativa e auditoria.

### Banco já existente

Não execute novamente `schema.sql` em um banco que já contém as tabelas. Aplique somente as migrações que ainda não foram executadas, após conferir o estado do banco e fazer backup.

No banco de produção deste projeto, as migrações v3 (Estofados) e v4 (permissões) já foram executadas e conferidas. Para as empresas, execute a fase A antes de publicar o código; depois de o Cloudflare mostrar a versão nova como Ready, execute a fase B. Faça essa troca em uma janela de manutenção e peça à equipe para não movimentar pedidos entre a publicação do código e a conclusão da fase B.

O SQL armazenado no GitHub **não é executado automaticamente** quando o código é publicado.

---

## 5. Publicação no Cloudflare Workers

O projeto de produção é um **Worker**, não um projeto Cloudflare Pages.

No painel Cloudflare, abra **Workers & Pages → conferencia-pedidos**.

Configuração de build esperada:

- **Build command:** `npm run build`
- **Deploy command:** `npx wrangler deploy`
- **Root directory:** raiz do repositório.

Configure as variáveis de build e de execução descritas na seção 1. A chave `SUPABASE_SERVICE_ROLE_KEY` deve ser cadastrada como Secret.

A branch de produção é `main`. Após incorporar uma alteração nessa branch, confira em **Deployments** se a nova versão ficou com status **Ready**. Depois, abra o endereço de produção e atualize o navegador com Ctrl + F5.

---

## 6. Desenvolvimento local

Requisitos: Node.js e npm.

Crie um arquivo local `.env` com as variáveis de build do Vite:

```dotenv
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_ANON_KEY=SUA_CHAVE_PUBLICA
```

Não coloque a chave privada `service_role` em variáveis `VITE_*` nem em arquivos versionados.

Comandos disponíveis:

```bash
npm install
npm run dev       # inicia o Vite para desenvolvimento
npm run typecheck # verifica os tipos TypeScript
npm test          # executa os testes automatizados
npm run build     # compila a interface para dist/
npx wrangler deploy # publica o Worker e os arquivos estáticos
```

---

## 7. Estrutura do código

| Caminho | Finalidade |
| --- | --- |
| `src/App.tsx` | Sessão e entrada no sistema. |
| `src/components/app/Login.tsx` | Login por senha e opção de login administrativo Google. |
| `src/components/app/Sistema.tsx` | Carregamento de perfil, pedidos, estatísticas e abas. |
| `src/components/app/Abas.tsx` | Envio, conferência, devolvidos, busca, registros e controle do Financeiro. |
| `src/components/app/AbaAcessos.tsx` | Cadastro, redefinição e remoção de acessos. |
| `src/components/app/TrocarSenha.tsx` | Troca obrigatória da senha inicial. |
| `src/lib/pedidos.ts` | Tipos, setores, status, normalização e exportação CSV. |
| `src/lib/login.ts` e `src/lib/usuarios.ts` | Regras de login, lotes e comunicação com a API administrativa. |
| `src/integrations/supabase/` | Cliente e tipos do Supabase. |
| `supabase/` | Schema inicial e migrações SQL. |
| `worker/index.ts` | API administrativa executada pelo Cloudflare Worker. |
| `wrangler.jsonc` | Configuração de publicação do Worker e arquivos estáticos. |

---

## 8. Permissões de consulta e alteração

Usuários cadastrados em qualquer setor podem consultar os pedidos e o histórico de todos os setores. Essa leitura compartilhada é intencional. As alterações são controladas por políticas RLS: o setor de destino pode confirmar ou devolver somente pedidos que estejam aguardando sua conferência; o setor de origem pode corrigir, reenviar ou excluir logicamente somente pedidos devolvidos a ele. Outros pedidos não podem ser alterados por esses usuários.

## 9. Cuidados operacionais e de segurança

- Faça backup do banco antes de aplicar alterações SQL.
- Mantenha o cadastro público de usuários desabilitado; a criação e redefinição devem passar pelo administrador.
- Nunca coloque chaves privadas em arquivos do frontend, no GitHub ou em variáveis com prefixo `VITE_`.
- A chave pública anon/publishable pode estar no frontend, mas o acesso aos dados depende das políticas RLS configuradas no banco.
- Não remova tabelas, colunas ou usuários para tentar reverter uma atualização. Prefira restaurar a versão anterior do código e mantenha o histórico do banco.
- Após alterações, confira o status do Deployment e teste login, envio, confirmação, devolução, busca e controle do Financeiro antes de liberar a equipe.

