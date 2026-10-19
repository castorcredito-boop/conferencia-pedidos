# Conferência de Pedidos — versão independente (fora do Lovable)

Sistema de envio, conferência física e devolutiva de pedidos entre
**Financeiro**, **Comercial** e **Logística**, com login só do Google e
acesso liberado por e-mail cadastrado pelo administrador.

Esta pasta é **autônoma**: não depende do Lovable para nada. Ela só precisa
de um banco de dados e de um lugar na internet para ser aberta pela equipe.

---

## 1. O que você precisa criar (tudo gratuito, tudo pelo navegador)

| Serviço | Para que serve | Plano gratuito |
| --- | --- | --- |
| **Supabase** (supabase.com) | Banco de dados + login Google + atualização ao vivo | 2 projetos, 500 MB de banco, 50 mil logins/mês |
| **GitHub** (github.com) | Guardar o código e o histórico | Repositórios privados ilimitados |
| **Cloudflare Pages** (pages.cloudflare.com) | Deixar o site no ar com um endereço próprio | Hospedagem estática sem custo por visita |

Nenhum deles cobra cartão para criar a conta gratuita.
Você **não precisa instalar nada no computador**: o build é feito pelo
Cloudflare a partir do GitHub.

---

## 2. Criar o banco de dados (Supabase)

1. Acesse https://supabase.com e crie uma conta (pode entrar com o Google).
2. **New project** → dê um nome (ex.: `conferencia-pedidos`), escolha uma região
   próxima (São Paulo / `sa-east-1` se aparecer) e **guarde a senha do banco**
   num lugar seguro.
3. Quando o projeto ficar pronto, clique em **SQL Editor** (menu à esquerda) →
   **New query**.
4. Abra o arquivo `supabase/schema.sql` desta pasta, **copie todo o conteúdo**,
   cole no editor e clique em **Run**.
   → Isso cria as tabelas, as travas de segurança, o histórico automático e já
   cadastra os 9 e-mails da equipe e o administrador.
5. Anote dois valores que você vai precisar depois:
   - **Settings → API → Project URL** (ex.: `https://abcd1234.supabase.co`)
   - **Settings → API → Project API keys → `anon` / `public`** (um texto longo)

> Se você trocar o e-mail do administrador, rode no SQL Editor:
> `delete from administradores where email='castorcredito@gmail.com';`
> `insert into administradores(email) values ('novoemail@exemplo.com');`

---

## 3. Ativar o login com Google

### 3a. Criar as chaves do Google (uma vez só)

1. Acesse https://console.cloud.google.com e crie um projeto
   (ex.: `conferencia-pedidos`).
2. **APIs e serviços → Tela de consentimento OAuth**: escolha
   *Externo*, preencha nome do app e seu e-mail, salve.
3. **Credenciais → Criar credenciais → ID do cliente OAuth**:
   - Tipo: **Aplicativo da Web**
   - **Origens autorizadas de JavaScript**: o endereço do seu site
     (depois use `https://conferencia-pedidos.pages.dev`)
   - **URIs de redirecionamento autorizados**:
     `https://SEU-PROJETO.supabase.co/auth/v1/callback`
     (troque `SEU-PROJETO` pela URL do passo 2.5)
4. Copie o **ID do cliente** e o **Secret do cliente**.

### 3b. Ligar no Supabase

1. No Supabase: **Authentication → Providers → Google → Enable**.
2. Cole o ID do cliente e o Secret. Salvar.
3. **Authentication → URL Configuration**:
   - **Site URL**: o endereço final do seu site
   - **Redirect URLs**: adicione o mesmo endereço
4. Pronto: o botão "Entrar com Google" funciona.

> Só entra quem estiver na tabela `acessos`. Quem não estiver vê a tela
> "Acesso não liberado", mesmo tendo conta Google.

---

## 4. Guardar o código no GitHub

1. Crie um repositório **privado** no GitHub.
2. Envie o conteúdo desta pasta (sem `node_modules` e sem `.env` — o
   `.gitignore` já cuida disso).
   - Pelo navegador: **Add file → Upload files**.
   - Ou, se um dia tiver o Git instalado: `git init`, `git add .`,
     `git commit -m "primeira versão"`, `git push`.

---

## 5. Colocar no ar (Cloudflare Pages)

1. Acesse https://pages.cloudflare.com → **Create a project** →
   **Connect to Git** → escolha o repositório.
2. Configurações de build:
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
3. Em **Environment variables**, adicione:
   - `VITE_SUPABASE_URL` = a Project URL do Supabase
   - `VITE_SUPABASE_ANON_KEY` = a chave `anon`/`public` do Supabase
4. **Save and Deploy**. Em ~1 minuto o site abre em
   `https://NOME-DO-PROJETO.pages.dev`.
5. Volte ao item 3b e coloque esse endereço no Supabase e no Google.

Cada alteração que você sobe para o GitHub é publicada sozinha.

> Quer um endereço próprio (ex.: `conferencia.castor.ind.br`)? É só adicionar o
> domínio em **Cloudflare Pages → Custom domains**. Custa o valor do registro
> do domínio (cerca de R$ 40/ano no .com.br) — nada é cobrado pelo Cloudflare.

---

## 6. Rodar no computador (opcional)

Só se você tiver permissão de instalar o Node.js:

```bash
cp .env.example .env    # cole a URL e a chave do Supabase dentro do .env
npm install
npm run dev             # abre em http://localhost:5173
npm test                # roda os testes das regras de pedido
npm run build           # gera a pasta dist (a que vai para o ar)
```

---

## 7. Como o sistema funciona

- **Enviar pedidos**: escolhe o setor de destino, cola os números (um por linha
  ou uma coluna copiada do Excel) e envia. Número repetido no mesmo setor é
  barrado na hora.
- **Conferência**: o setor destino marca "confirmado" (recebimento físico) ou
  devolve com motivo.
- **Devolvidos**: quem enviou corrige e reenvia.
- **Buscar pedido**: histórico completo de idas e vindas de um número.
- **Registros**: tabela filtrável e botão "Excel" (exporta .csv).
- **Acessos** (só admin): cadastra/remove e-mail e setor. A pessoa nunca
  escolhe o próprio setor.
- Tudo aparece ao vivo para os outros setores, sem F5.

## 8. Custos

Do jeito que está, **R$ 0/mês**: banco, login e hospedagem ficam dentro das
franquias gratuitas. Você só paga se crescer muito (banco acima de 500 MB ou
muito acesso) ou se quiser um domínio próprio.
