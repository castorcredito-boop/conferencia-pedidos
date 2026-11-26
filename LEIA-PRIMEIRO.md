# Atualização do site externo — tudo pelo navegador

Pacote de SOMENTE arquivos novos ou alterados para o repositório `castorcredito-boop/conferencia-pedidos`. Não é uma instalação completa: mantenha todos os outros arquivos que já estão no GitHub. Seu endereço continua https://conferencia-pedidos.castorcredito.workers.dev

## 1. Cópias de segurança

Avise a equipe para sair e faça a atualização fora do horário de envios. No GitHub, **Code → Download ZIP** guarda uma cópia anterior. Exporte também pedidos, pedido_eventos, acessos e administradores no painel do banco externo. Não apague tabelas nem usuários.

## 2. Atualizar o banco existente

Antes de executar SQL, confirme quais migrações já foram aplicadas e faça backup das tabelas `pedidos`, `pedido_eventos`, `acessos` e `administradores`.

- Se o banco ainda NÃO recebeu a atualização v2, execute `supabase/atualizacao-v2.sql` no **SQL Editor → New query** e aguarde sucesso.
- Depois, execute `supabase/atualizacao-v3-estofados.sql` para acrescentar o setor Estofados ao tipo `public.setor`.
- Se a v2 já foi aplicada anteriormente, não a repita só por causa do novo setor: execute apenas a v3, caso ainda não tenha sido aplicada.
- Execute também `supabase/atualizacao-v4-permissoes-pedidos.sql` para restringir alterações de pedidos aos setores envolvidos no fluxo. A leitura de todos os setores continua liberada.
- **Fase A — antes da publicação:** execute `supabase/atualizacao-v5a-empresas-colunas.sql`. Ela apenas acrescenta as colunas e índices de consulta; a versão antiga do site continua funcionando.
- Publique o código novo pela incorporação do PR de empresas e aguarde o Cloudflare mostrar **Ready**. Durante a troca, combine uma breve pausa para a equipe não enviar, confirmar ou devolver pedidos.
- **Fase B — depois da publicação:** execute `supabase/atualizacao-v5b-empresas-regras.sql`. Ela ativa a chave composta, os gatilhos e as regras de permissão que exigem empresa. Só retome as operações depois do sucesso desta fase e de atualizar o navegador com Ctrl + F5.
- Execute `supabase/atualizacao-v6-pedidos-parados-retirada.sql` para registrar retiradas manuais da lista Pedidos parados, com justificativa obrigatória.

NÃO execute novamente `schema.sql` em um banco existente: ele é para criar um banco vazio, não atualizar, e causaria “type setor already exists”. A v2 adiciona campos de exclusão, divergência, ordem e troca de senha; a v3 acrescenta Estofados; a v4 restringe alterações por setor; a v5a prepara as colunas de empresa sem interromper o site antigo; a v5b, após a publicação do código novo, ativa a identidade empresarial e a prevenção definitiva de duplicidade. As migrações são incrementais e preservam os registros antigos.

Os novos pedidos mantêm a ordem digitada. A ordem original dos antigos não pode ser reconstruída com certeza.

## 3. Conferir login por senha

No painel do banco externo, **Authentication → Sign In / Providers → Email** (ou **Providers → Email**), ative login por e-mail/senha. O aplicativo mostra LOGIN e converte nomes em um identificador interno: a equipe não precisa digitar e-mail. Mantenha cadastro público desligado: o administrador cria usuários. Mantenha Google ligado para seu acesso administrativo existente.

A senha temporária de primeiro acesso e de redefinição é `123456`. No primeiro acesso, o usuário precisa criar uma senha pessoal com pelo menos seis caracteres. Mantenha a senha temporária, o aviso da tela e os testes padronizados nesse mesmo valor.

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

## 4.1 Monitoramento administrativo e backup independente

Esta versão adiciona na aba **Acessos** um painel visível somente ao administrador, com tamanho atual do banco, quantidade de pedidos/eventos/acessos, tamanho por tabela e atualização automática a cada minuto. O painel usa a função `admin_monitoramento()`, criada pela migração `supabase/atualizacao-v9-monitoramento-indices.sql`.

Para ativar os backups automáticos:

1. No Cloudflare, abra **R2 Object Storage** e crie um bucket privado chamado exatamente `conferencia-pedidos-backups`.
2. Em **Workers & Pages → conferencia-pedidos → Settings → Bindings**, adicione um binding do tipo **R2 bucket** com variável `BACKUPS` apontando para esse bucket.
3. Publique a versão atualizada do Worker. O `wrangler.jsonc` agenda o backup diário às 05:00 UTC (02:00 no horário de Brasília).
4. Na aba **Acessos**, o administrador verá o status do bucket e poderá executar um backup manual para validar a configuração.

Cada execução cria arquivos JSON compactados em gzip para pedidos, eventos, retiradas, acessos, perfis, administradores e metadados de usuários do Supabase Auth, além de um manifesto. A retenção automática mantém 30 dias de arquivos no R2. Os dados de autenticação incluem metadados e identificadores, mas **não incluem senhas nem hashes de senha**; após uma restauração, credenciais devem ser redefinidas conforme o procedimento do Supabase.

O R2 é independente do banco Supabase, mas permanece na conta Cloudflare da empresa. Para proteção contra perda de acesso à conta Cloudflare, mantenha também uma cópia periódica fora dessa conta. O backup não é uma restauração automática: em incidente, restaure primeiro em um projeto Supabase de recuperação, confira relações e contagens e só então planeje a substituição do banco de produção.

A função administrativa de métricas não é acessível por usuários comuns. O Worker valida a sessão e o privilégio administrativo antes de retornar métricas ou aceitar um backup manual. O backup agendado é executado pelo próprio Worker sem depender de sessão de usuário.

## 5. Substituir arquivos no GitHub

Abra `castorcredito-boop/conferencia-pedidos` → **Add file → Upload files**. Arraste o CONTEÚDO deste pacote (pastas src, public, worker, supabase e arquivos da raiz). Não envie o ZIP nem uma pasta externa contendo tudo.

Confira caminhos como `src/App.tsx` e `worker/index.ts`, e não `atualizacao-v2/src/App.tsx`. Envie também package.json, package-lock.json, tsconfig.json e wrangler.jsonc. Clique **Commit changes**. Arquivos com mesmos nomes serão substituídos, novos serão adicionados. Não exclua os arquivos que não vieram neste pacote. O favicon.ico antigo pode ficar: agora a página usa favicon.svg.

O SQL guardado no GitHub NÃO é executado automaticamente; o passo 2 é obrigatório.

## 6. Aguardar e testar

Cloudflare → **Deployments**: espere Ready/sucesso. Se salvou as variáveis após a tentativa, **Retry build / Retry deployment** para recompilar. Abra o endereço atual e **Ctrl + F5**.

1. Entre inicialmente em **Administrador: entrar com Google**, com sua conta administrativa atual.
2. Na aba Acessos, crie um login de teste (ex.: teste.financeiro), no setor Financeiro.
3. Saia e entre com esse login e `123456`; deverá exigir criação de senha pessoal.
4. Saia e teste a senha pessoal.
5. Como admin, teste a chave de reset; após reset deve exigir `123456` e criação de nova senha.
6. No dia seguinte o aplicativo exige novo login; verifica também a cada 30 segundos enquanto aberto e ao voltar à janela.
7. Envie pedidos de teste 123,124,125,126 e confirme a ordem no destino. Teste devolução, correção, exclusão e pedido físico a mais antes de liberar à equipe.

### Administrador com senha

O privilégio de admin está vinculado à sua conta existente. Para preservar essa conta, crie/reset no Acessos usando seu e-mail administrativo ATUAL como login, escolhendo Financeiro. Nesse caso você usa o mesmo identificador da conta antiga; a equipe pode usar nomes simples.

Para dar um NOME simples ao administrador, primeiro crie esse login. Depois, no painel do seu banco, cadastre na tabela administradores seu identificador interno `nomeescolhido@castor.local`. Somente você faz essa concessão administrativa. NÃO remova o administrador antigo até testar o novo.

Os antigos e-mails não viram nomes de login automaticamente: crie nomes novos nos setores corretos. Não exclua usuários antigos no painel de autenticação, para preservar histórico.

### Empresas dos pedidos

No envio, escolha a empresa correta: Nordeste (09), Ourinhos (10), Sul (20) ou Minas (30). O código acompanha o pedido em todas as etapas e nos eventos do histórico. O mesmo número é permitido em empresas diferentes; a duplicidade é controlada por empresa + número + setor de destino.

Pedidos antigos ficam inicialmente como “Empresa não informada”. A aba administrativa **Empresas antigas** permite classificar os pedidos que ainda estão em aberto. Confirme a empresa na origem antes de classificar; o sistema associa a escolha também aos eventos anteriores do pedido. Pedidos antigos já concluídos continuam pesquisáveis como empresa não informada.

### Permissões dos pedidos

A consulta dos pedidos e do histórico permanece compartilhada entre todos os setores. A alteração é limitada pelas políticas RLS do banco: o setor de destino só confirma/devolve pedidos aguardando sua conferência; o setor de origem só corrige/reenvia ou exclui logicamente pedidos devolvidos. Usuários não podem alterar pedidos de fluxos alheios.

## 7. Ajustes entregues

- Devolvidos: editar número antes de Alterar e reenviar; Excluir pede confirmação e preserva histórico. Exemplo: 335118 → 335188.
- Conferência: Faltou devolve com motivo preenchido; pedido físico a mais vai para o suposto remetente confirmar envio. A solicitação identifica quem recebeu e quem precisa confirmar; confirmação registra envio/recebimento.
- Máximo de 500 por envio; consultas e operações em blocos menores. Em falha parcial o texto permanece e a mensagem orienta conferir enviados antes de repetir. Duplicados já abertos no destino não são reenviados.
- Aviso solicitado permanece na tela após sucesso: “Pedidos enviados com sucesso. Para a validação do envio, leve os pedidos para o setor conferir imediatamente.”
- Lista na ordem digitada, atualização após operações, atualização ao vivo e verificação a cada 10 segundos. Internet/tamanho da fila ainda afetam o tempo; não é garantia de instantaneidade.
- Ícone de papel na aba.
- Financeiro: Pedidos parados mostra todos os recebimentos físicos confirmados ainda não encaminhados, do mais antigo ao mais recente, com filtros por ordem, empresa, pedido, data de entrada e dias no setor. A retirada exige motivo e fica registrada sem apagar o pedido ou seu histórico.
- Busca: além do número do pedido, permite consultar envios ou recebimentos por um único dia específico, sem intervalo de datas.
- Setor Estofados: disponível como quarto setor, após aplicar a migração `supabase/atualizacao-v3-estofados.sql` no banco existente.
- Bad Request significa recusa do servidor: a imagem sozinha não identifica a causa exata. Consultas grandes foram divididas e mensagens de erro orientam o usuário. Falhas de conexão/permissão/configuração ainda podem ocorrer.

## 8. Validação e limites

Na preparação desta versão, houve testes simulados descritos no histórico de desenvolvimento. Isso não substitui uma execução atual de `npm test`, `npm run typecheck` e testes funcionais no banco real.

A implantação atual apareceu como **Ready** no Cloudflare e a atualização do enum Estofados foi executada e conferida no banco de produção. Ainda é necessário testar login/criação/reset de usuários, envio, confirmação, devolução, busca por datas e o painel Financeiro com dados de teste antes de liberar a equipe.

Permaneça nos planos gratuitos; existem franquias e limites, não capacidade ilimitada. Não precisa domínio pago. Confira consumo sem ativar upgrades.

Se precisar voltar a tela anterior, use a cópia antiga dos arquivos e nova publicação ou rollback no Cloudflare. Não remova novas colunas/tabelas do banco: elas são adicionais e permitem voltar a interface antiga sem apagá-las.
