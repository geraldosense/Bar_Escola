# JMS, SOAP e segurança no BarEscola

Resumo do que a aplicação faz em cada uma das três áreas, onde está o código e como se demonstra.

## 1. Mensagens assíncronas com JMS

| Destino | Tipo | Quem envia | Quem recebe | Para quê |
|---|---|---|---|---|
| `CozinhaQueue` | Fila (ponto a ponto) | `EncomendaService` → `CozinhaProducer` | `CozinhaMDB` | A cozinha começa a preparar o pedido. A mensagem é **agendada** (`setDeliveryDelay`) para a hora em que fecham as encomendas desse intervalo, por isso o aluno pode editar ou cancelar até lá. No modo demonstração chega logo. |
| `EncomendasTopic` | Tópico (publicar/subscrever) | `EncomendaService` → `EventosProducer.encomenda()` | `AuditoriaMDB` (subscritor **durável**) | Cada mudança numa encomenda (CRIADA, EDITADA, CANCELADA, EM_PREPARACAO, PRONTA, ENTREGUE, ENTREGUE_AUTOMATICA) é publicada uma vez. A auditoria guarda-a no registo de atividade. Juntar outro subscritor (por exemplo, estatísticas) não obriga a mudar quem publica. |
| `StockBaixoQueue` | Fila | `EventosProducer.verificarStock()` | `StockBaixoMDB` | Quando um produto desce até 5 unidades ou esgota, fica um alerta para o gestor (backoffice → Atividade). Só avisa quando passa o limite, para não repetir. |

Os destinos são criados pelo próprio deploy (`@JMSDestinationDefinition`). Os envios entram na transação JTA de quem chama: se o pagamento falhar e fizer rollback, nenhuma mensagem sai.

**Demonstração:** fazer uma encomenda como aluno, abrir o backoffice → **Atividade** → filtro *Encomendas (JMS)*: aparece `ENCOMENDA_CRIADA`. Editar e eliminar a senha na página das senhas → `ENCOMENDA_EDITADA` e `ENCOMENDA_CANCELADA`. Comprar um produto com pouco stock (por exemplo a Sandes de frango) → filtro *Stock (JMS)*.

## 2. Serviços SOAP com JAX-WS

| Serviço | Acesso | Operações |
|---|---|---|
| `CartaoWS` | público | `saldo(numeroCartao)` |
| `MenuWS` | público | `menuDoDia()`, `estadoSenha(senha, numeroCartao)` |
| `SecretariaWS` | HTTP Basic, papel GESTOR | `carregarSaldo(numeroCartao, valor, referencia)` |

- Tipos JAXB próprios (`ProdutoMenu`, `EstadoSenha`, `ComprovativoCarregamento`) e SOAP Faults (`@WebFault`).
- Handler JAX-WS (`RegistoSoapHandler` + `handlers.xml`) em todos os serviços: regista a operação, o utilizador, o IP, o resultado e o tempo.
- Detalhes, exemplos de pedidos e o teste no SoapUI: [`soap/README.md`](soap/README.md).

## 3. Segurança da aplicação web

| Proteção | Como | Onde |
|---|---|---|
| Autenticação | Jakarta Security (`HttpAuthenticationMechanism`): formulário, Google e HTTP Basic (só no SOAP da secretaria) | `seguranca/MecanismoEntrada` |
| Autorização por papel | `web.xml` (páginas, SOAP, WebSockets) + `@RolesAllowed` nos EJB e na API REST | `web.xml`, serviços |
| Força bruta | 5 palavras-passe erradas por conta (ou 20 por IP) em 15 min → bloqueio de 15 min; o login avisa quantas tentativas restam | `seguranca/ProtecaoForcaBruta` |
| Session fixation | Novo identificador de sessão a cada entrada (`changeSessionId`) | `MecanismoEntrada` |
| CSRF | Pedidos que alteram dados (POST/PUT/DELETE) vindos de outro site são recusados (cabeçalhos `Origin`/`Referer`); cookie de sessão `SameSite=Lax` e `HttpOnly` | `web/OrigemFilter`, `seguranca/Origem`, `web.xml` |
| XSS | `Content-Security-Policy`: só scripts do próprio site e do Google Identity (sem scripts inline fora do backoffice); dados sempre escapados | `web/SegurancaHeadersFilter`, `js/login.js` |
| Clickjacking e outros cabeçalhos | `frame-ancestors 'none'`, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`; HSTS em HTTPS | `SegurancaHeadersFilter` |
| Auditoria | Entradas certas e falhadas, bloqueios, saídas, pedidos de outro site, SOAP sem permissão e carregamentos ficam no registo de atividade, com IP | `AtividadeService`, backoffice → **Atividade** |

**Demonstração:** errar a palavra-passe 5 vezes no login → mensagem de bloqueio e `CONTA_BLOQUEADA` na Atividade. Abrir as ferramentas do browser → *Network* → ver os cabeçalhos `Content-Security-Policy` e `Set-Cookie … SameSite=Lax; HttpOnly`.

**Limites (próprios de um projeto escolar):** os contadores de tentativas ficam em memória (um reinício limpa-os); as contas continuam no ficheiro do WildFly com hash MD5 (em produção: base de dados com bcrypt); HTTPS e o cookie `Secure` ficam para o servidor de produção.
