# Configuração Supabase — FoodWeb v0.4.1

O FoodWeb usa o mesmo projeto Supabase do FloriWeb, mas todas as tabelas e funções de negócio usam namespace `food_*`.

## 1. Banco

Se sua instalação já está na v0.3.x, execute somente:

```text
supabase/migrations/202609020800_foodweb_v040_manual_pix_finance_visual.sql
```

Depois:

```text
supabase/VALIDAR_V040.sql
```

## 2. Turnstile no Cloudflare

No widget Turnstile, mantenha os hosts existentes e adicione:

```text
foodweb.joseluizacama.workers.dev
```

Use apenas o hostname, sem `https://`.

## 3. Frontend

No `.env`:

```env
VITE_SUPABASE_URL=https://SEU_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=SUA_CHAVE_PUBLICA
VITE_TURNSTILE_SITE_KEY=SUA_SITE_KEY
VITE_APP_ENV=production
VITE_ANALYTICS_ENABLED=true
VITE_VAPID_PUBLIC_KEY=SUA_CHAVE_PUBLICA_VAPID
```

## 4. Secrets das Edge Functions

No Dashboard do Supabase, configure os secrets das Edge Functions:

```text
TURNSTILE_SECRET_KEY=SEU_SECRET_TURNSTILE
TURNSTILE_REQUIRED=true
PUBLIC_APP_ORIGINS=https://foodweb.joseluizacama.workers.dev
```

Recomendado também:

```text
CHECKOUT_FINGERPRINT_SALT=VALOR_ALEATORIO_LONGO
```

Para notificações do telefone, configure também os secrets da Edge Function `food-send-push`:

```text
VAPID_PUBLIC_KEY=mesma_chave_publica_do_frontend
VAPID_PRIVATE_KEY=chave_privada_gerada_com_web-push
VAPID_SUBJECT=mailto:seu-email-de-suporte
```

Gere o par de chaves com `npx web-push generate-vapid-keys` e nunca publique a chave privada no frontend.

O `TURNSTILE_SECRET_KEY` nunca deve ser colocado no `.env` do Vite.

### Financeiro com leitura assistida

Opcional:

```text
CLOUDFLARE_ACCOUNT_ID=...
CLOUDFLARE_AI_TOKEN=...
```

## 5. Publicar Edge Functions

Atenção: `npx wrangler deploy` publica somente o frontend.

Use o workflow manual [Deploy Supabase Edge Functions](.github/workflows/deploy-supabase-functions.yml) no GitHub Actions, após conferir o projeto de destino e os secrets de publicação. Para a publicação manual pelo CLI, consulte os comandos vigentes no próprio workflow.

## 6. Admin Master

Acesse:

```text
/admin-master/planos
```

Cadastre:

- preços Essencial, Starter e Profissional;
- chave PIX;
- titular;
- cidade;
- WhatsApp para comprovantes;
- carência após vencimento.

A cobrança v0.4 é somente manual.

## 7. Diagnóstico

Acesse:

```text
/admin-master/diagnostico
```

O checkout deve mostrar:

```text
Turnstile: configurado
proteção obrigatória: sim
origem atual: autorizada
```

O agendamento da Demo passa a consultar o `pg_cron` real em vez de retornar `Verificar` de forma fixa.

## 8. URL de recuperação de senha

Como Auth é compartilhado com FloriWeb, não remova as URLs do FloriWeb.

Em Authentication > URL Configuration > Redirect URLs, mantenha as existentes e inclua:

```text
https://foodweb.joseluizacama.workers.dev/admin/redefinir-senha
```

Para desenvolvimento:

```text
http://localhost:5173/admin/redefinir-senha
```
