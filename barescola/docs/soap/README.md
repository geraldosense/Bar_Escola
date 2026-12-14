# Serviço SOAP – CartaoWS (etapa 9)

Consulta do saldo de um cartão de estudante, para o sistema de cartões da escola.

| | |
|---|---|
| Endpoint | `http://localhost:8080/CartaoWS` |
| WSDL | `http://localhost:8080/CartaoWS?wsdl` |
| Operação | `saldo(numeroCartao: int) → saldoCartao {numeroCartao, nome, turma, saldo}` |
| Erro | SOAP Fault `CartaoInvalido` quando o cartão não existe ou o número é ≤ 0 |

## Testar no SoapUI

1. **File → New SOAP Project**, *Initial WSDL* = `http://localhost:8080/CartaoWS?wsdl`.
2. Abra `CartaoWSServiceSoapBinding → saldo → Request 1` e cole o conteúdo de:
   - [`pedido-valido.xml`](pedido-valido.xml) – cartão 1001 (Ana Silva) → devolve o saldo;
   - [`pedido-invalido.xml`](pedido-invalido.xml) – cartão 9999 → devolve `soap:Fault`.
3. Crie um **TestSuite** com os dois pedidos e adicione as *assertions*:
   - válido: *SOAP Response*, *Not SOAP Fault*, *Contains* `Ana Silva`;
   - inválido: *SOAP Fault*, *Contains* `não existe`.
4. **File → Save Project As…** → `docs/soap/BarEscola-soapui-project.xml` (é este ficheiro que se entrega).

## Testar com curl

```bash
curl -s -H "Content-Type: text/xml" -d @docs/soap/pedido-valido.xml http://localhost:8080/CartaoWS
curl -s -H "Content-Type: text/xml" -d @docs/soap/pedido-invalido.xml http://localhost:8080/CartaoWS
```

---

# Serviços SOAP do bar (JAX-WS)

Além do `CartaoWS`, a aplicação publica mais dois serviços. Todos passam pelo handler
`RegistoSoapHandler` (definido em `soap/handlers.xml`), que regista no log do servidor cada chamada:
operação, quem chamou, IP, resultado (OK ou FAULT) e quanto tempo demorou.

## MenuWS (público)

| | |
|---|---|
| Endpoint / WSDL | `http://localhost:8080/MenuWS` · `?wsdl` |
| `menuDoDia()` | lista de `produto {id, nome, categoria, preco, disponivel}` |
| `estadoSenha(senha, numeroCartao)` | `estadoSenha {senha, estado, descricao, intervalo, horaIntervalo, total, produtos}` |
| Erro | SOAP Fault `ErroBarEscola` – por exemplo, a senha não pertence a esse cartão |

O `estadoSenha` pede o número do cartão de propósito: sem ele, qualquer pessoa podia espreitar as senhas dos outros alunos.

Pedidos de exemplo: [`menu-do-dia.xml`](menu-do-dia.xml), [`estado-senha.xml`](estado-senha.xml).

## SecretariaWS (protegido – papel GESTOR)

| | |
|---|---|
| Endpoint / WSDL | `http://localhost:8080/SecretariaWS` · `?wsdl` (também pede autenticação) |
| Autenticação | HTTP Basic com uma conta GESTOR (`gestor@barescola.pt` / `Gestor#2026` nos dados de teste) |
| `carregarSaldo(numeroCartao, valor, referencia)` | `comprovativo {numeroCartao, nome, valorCarregado, saldoAnterior, saldoAtual, referencia, dataHora, operador}` |
| Regras | valor entre 0,50 € e 100,00 € (2 casas decimais); referência do recibo com 3 a 40 caracteres |
| Respostas de segurança | 401 sem credenciais ou com credenciais erradas · 403 se a conta não for GESTOR · 429 depois de 5 falhas (bloqueio de 15 min) |

Cada carregamento fica no registo de atividade (backoffice → **Atividade**) com o operador e a referência.

Pedido de exemplo: [`carregar-saldo.xml`](carregar-saldo.xml).

```bash
curl -s -H "Content-Type: text/xml" -d @docs/soap/menu-do-dia.xml http://localhost:8080/MenuWS
curl -s -u 'gestor@barescola.pt:Gestor#2026' -H "Content-Type: text/xml" \
     -d @docs/soap/carregar-saldo.xml http://localhost:8080/SecretariaWS
```

### No SoapUI

1. Juntar ao projeto os WSDL `http://localhost:8080/MenuWS?wsdl` e `http://localhost:8080/SecretariaWS?wsdl`
   (para o segundo, *Authorization* → Basic com a conta GESTOR).
2. TestSuite **SecretariaWS**: um pedido válido (assertion *Contains* `saldoAtual`), um com `valor` 500 (*SOAP Fault*)
   e um sem credenciais (assertion *Valid HTTP Status Codes* = 401).
