# Entrar com a conta Google

A página de login tem o botão **Continuar com Google** (Google Identity Services).
O token que o Google devolve é verificado no servidor (`seguranca/VerificadorGoogle`):
assinatura RS256 com as chaves públicas do Google, emissor, destinatário (o nosso Client ID),
validade e email verificado. Nada da conta Google fica guardado na aplicação.

| Situação | O que acontece |
|---|---|
| O email do Google já tem conta aprovada | Entra logo, com os mesmos papéis (aluno, balcão, gestor, direção) |
| Já pediu conta e aguarda aprovação | Volta ao login com o aviso "aguarda a aprovação da direção" |
| Email sem conta | Vai para "Criar conta" com o nome e o email do Google já preenchidos; a direção aprova como os outros pedidos |
| Token inválido ou sem ligação ao Google | Volta ao login com "Não foi possível entrar com o Google" |

## Criar o Client ID (uma vez, ~5 minutos)

1. Abrir <https://console.cloud.google.com/> com a tua conta Google e criar um projeto (ex.: **BarEscola**).
2. **APIs e serviços → Ecrã de consentimento OAuth**: tipo **Externo**, nome da app *BarEscola*,
   email de apoio, e em **Utilizadores de teste** juntar os emails Google que vão experimentar.
3. **APIs e serviços → Credenciais → Criar credenciais → ID de cliente OAuth**:
   - Tipo de aplicação: **Aplicação Web**
   - **Origens JavaScript autorizadas**: `http://localhost:8080` e `http://localhost`
   - (URIs de redirecionamento: não são precisos)
4. Copiar o **ID de cliente** (termina em `.apps.googleusercontent.com`). O *segredo* não é preciso.
5. Com o WildFly ligado:

   ```bash
   cd ~/"Projecto Bar_Escola/barescola"
   bash scripts/configurar-google.sh O_TEU_CLIENT_ID
   ```

Para desligar: `bash scripts/configurar-google.sh --remover`.

## Como está feito

- `seguranca/MecanismoEntrada` – mecanismo de autenticação (Jakarta Security) que substitui o FORM do
  `web.xml`: trata `POST /j_security_check` (email + palavra-passe) e `POST /entrar/google`.
- `seguranca/LojaContas` – valida a palavra-passe com o mesmo hash do `add-user` do WildFly;
  os papéis continuam a vir do `ApplicationRealm`.
- `seguranca/GoogleServlet` – `GET /entrar/google` diz à página se o Google está configurado.
