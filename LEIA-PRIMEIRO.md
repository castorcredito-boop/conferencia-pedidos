# Atualização do site externo — tudo pelo navegador

Pacote de SOMENTE arquivos novos ou alterados para o repositório `castorcredito-boop/conferencia-pedidos`. Não é uma instalação completa: mantenha todos os outros arquivos que já estão no GitHub. Seu endereço continua https://conferencia-pedidos.castorcredito.workers.dev

## 1. Cópias de segurança

Avise a equipe para sair e faça a atualização fora do horário de envios. No GitHub, **Code → Download ZIP** guarda uma cópia anterior. Exporte também pedidos, pedido_eventos, acessos e administradores no painel do banco externo. Não apague tabelas nem usuários.

## 2. Atualizar o banco existente

Extraia este ZIP (botão direito → Extrair tudo). Abra `supabase/atualizacao-v2.sql` com Bloco de Notas e copie TODO o conteúdo. No painel do banco que você já criou, abra **SQL Editor → New query**, cole e clique **Run**. Aguarde sucesso antes de continuar.

NÃO execute novamente `schema.sql` antigo: ele é para criar um banco vazio, não atualizar, e causaria “type setor already exists”. O novo arquivo adiciona campos de exclusão, divergência, ordem e troca de senha e atualiza o histórico. Não apaga pedidos/acessos. Pode ser repetido sem limpar exigências de troca de senha.

Os novos pedidos mantêm a ordem digitada. A ordem original dos antigos não pode ser reconstruída com certeza.

## 3. Conferir login por senha

No painel do banco externo, **Authentication → Sign In / Providers → Email** (ou **Providers → Email**), ative login por e-mail/senha. O aplicativo mostra LOGIN e converte nomes em um identificador interno: a equipe não precisa digitar e-mail. Mantenha cadastro público desligado: o administrador cria usuários. Mantenha Google ligado para seu acesso administrativo existente.

IMPORTANTE: a senha inicial solicitada `12345` tem cinco caracteres. O padrão do banco costuma exigir seis. Confira se a configuração de comprimento mínimo aceita 5 e sem exigência de letras/símbolos para a senha inicial. As senhas pessoais no aplicativo exigem pelo menos seis.

Não pude verificar a configuração do SEU banco externo. Se ele NÃO aceitar mínimo 5 ou rejeitar `12345`, o cadastro/reset não funcionará com essa senha: envie a mensagem e precisaremos escolher uma senha inicial com seis ou mais caracteres. Não faça atalhos para burlar a proteção. O pacote não altera a senha inicial silenciosamente.

Não precisa desligar confirmação de e-mail global: contas criadas pelo administrador são confirmadas individualmente.

## 4. Cloudflare: duas áreas de variáveis

Abra **Workers & Pages → conferencia-pedidos → Settings**. Seu endereço `workers.dev` é um projeto Workers; NÃO crie um novo Pages nem apague o projeto atual.

### A. Settings → Build → Variables / Build variables

Adicione antes da recompilação:

| Nome exato | Valor |
|---|---|
| VITE_SUPABASE_URL | Project URL do SEU banco externo já usado pelo site |
| VITE_SUPABASE_ANON_KEY | Chave PÚBLICA anon/publishable do MESMO banco |

As duas precisam existir na preparação do site; salvar só nas variáveis de execução não incorpora os valores nas telas. Isso pode causar o antigo erro de localhost.

### B. Settings → Variables and Secrets (execução)

| Nome exato | Tipo | Valor |
|---|---|---|
| SUPABASE_URL | Texto | A mesma Project URL do banco externo |
| SUPABASE_ANON_KEY | Texto | A mesma chave pública |
| SUPABASE_SERVICE_ROLE_KEY | **Secret / segredo** | Chave privada service_role ou secret do SEU banco externo |

A chave privada é necessária para criar/resetar contas e fica SOMENTE no Cloudflare como segredo. No projeto externo que VOCÊ criou, encontre-a em **Project Settings / Settings → API Keys**. Nunca envie no chat, GitHub, ZIP ou variável que começa com VITE_. O código verifica a sessão e a permissão de administrador antes de utilizá-la.

Se salvar pedir publicação, confirme. Não copie valores do Lovable: use os do seu projeto externo atual.

### C. Settings → Build

- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`
- Root directory: raiz do repositório, se os arquivos já estão nela.

O novo wrangler.jsonc configura o site e a administração segura no mesmo endereço. Não precisa instalar programas ou ativar plano pago.

## 5. Substituir arquivos no GitHub

Abra `castorcredito-boop/conferencia-pedidos` → **Add file → Upload files**. Arraste o CONTEÚDO deste pacote (pastas src, public, worker, supabase e arquivos da raiz). Não envie o ZIP nem uma pasta externa contendo tudo.

Confira caminhos como `src/App.tsx` e `worker/index.ts`, e não `atualizacao-v2/src/App.tsx`. Envie também package.json, package-lock.json, tsconfig.json e wrangler.jsonc. Clique **Commit changes**. Arquivos com mesmos nomes serão substituídos, novos serão adicionados. Não exclua os arquivos que não vieram neste pacote. O favicon.ico antigo pode ficar: agora a página usa favicon.svg.

O SQL guardado no GitHub NÃO é executado automaticamente; o passo 2 é obrigatório.

## 6. Aguardar e testar

Cloudflare → **Deployments**: espere Ready/sucesso. Se salvou as variáveis após a tentativa, **Retry build / Retry deployment** para recompilar. Abra o endereço atual e **Ctrl + F5**.

1. Entre inicialmente em **Administrador: entrar com Google**, com sua conta administrativa atual.
2. Na aba Acessos, crie um login de teste (ex.: teste.financeiro), no setor Financeiro.
3. Saia e entre com esse login e `12345`; deverá exigir criação de senha pessoal.
4. Saia e teste a senha pessoal.
5. Como admin, teste a chave de reset; após reset deve exigir `12345` e criação de nova senha.
6. No dia seguinte o aplicativo exige novo login; verifica também a cada 30 segundos enquanto aberto e ao voltar à janela.
7. Envie pedidos de teste 123,124,125,126 e confirme a ordem no destino. Teste devolução, correção, exclusão e pedido físico a mais antes de liberar à equipe.

### Administrador com senha

O privilégio de admin está vinculado à sua conta existente. Para preservar essa conta, crie/reset no Acessos usando seu e-mail administrativo ATUAL como login, escolhendo Financeiro. Nesse caso você usa o mesmo identificador da conta antiga; a equipe pode usar nomes simples.

Para dar um NOME simples ao administrador, primeiro crie esse login. Depois, no painel do seu banco, cadastre na tabela administradores seu identificador interno `nomeescolhido@castor.local`. Somente você faz essa concessão administrativa. NÃO remova o administrador antigo até testar o novo.

Os antigos e-mails não viram nomes de login automaticamente: crie nomes novos nos setores corretos. Não exclua usuários antigos no painel de autenticação, para preservar histórico.

## 7. Ajustes entregues

- Devolvidos: editar número antes de Alterar e reenviar; Excluir pede confirmação e preserva histórico. Exemplo: 335118 → 335188.
- Conferência: Faltou devolve com motivo preenchido; pedido físico a mais vai para o suposto remetente confirmar envio. A solicitação identifica quem recebeu e quem precisa confirmar; confirmação registra envio/recebimento.
- Máximo de 500 por envio; consultas e operações em blocos menores. Em falha parcial o texto permanece e a mensagem orienta conferir enviados antes de repetir. Duplicados já abertos no destino não são reenviados.
- Aviso solicitado permanece na tela após sucesso: “Pedidos enviados com sucesso. Para a validação do envio, leve os pedidos para o setor conferir imediatamente.”
- Lista na ordem digitada, atualização após operações, atualização ao vivo e verificação a cada 10 segundos. Internet/tamanho da fila ainda afetam o tempo; não é garantia de instantaneidade.
- Ícone de papel na aba.
- Bad Request significa recusa do servidor: a imagem sozinha não identifica a causa exata. Consultas grandes foram divididas e mensagens de erro orientam o usuário. Falhas de conexão/permissão/configuração ainda podem ocorrer.

## 8. Validação e limites

Na preparação foram testados login/envio com dados simulados em navegador, senha inicial, permissões administrativas, preparação do site e empacotamento Cloudflare. O SQL foi executado duas vezes num banco temporário e conferidos ordem, correção 335118→335188, exclusão com histórico e divergência. Não toca nos seus pedidos reais.

NÃO foi possível testar login/reset no SEU banco externo ou publicar nas SUAS contas: somente você tem acesso. A senha mínima e as chaves permanecem pendentes da sua conferência. Faça os testes do passo 6 antes de liberar a equipe.

Permaneça nos planos gratuitos; existem franquias e limites, não capacidade ilimitada. Não precisa domínio pago. Confira consumo sem ativar upgrades.

Se precisar voltar a tela anterior, use a cópia antiga dos arquivos e nova publicação ou rollback no Cloudflare. Não remova novas colunas/tabelas do banco: elas são adicionais e permitem voltar a interface antiga sem apagá-las.
