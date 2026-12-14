package pt.escola.barescola.soap;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

import jakarta.annotation.Resource;
import jakarta.ejb.EJB;
import jakarta.ejb.EJBException;
import jakarta.jws.HandlerChain;
import jakarta.jws.WebMethod;
import jakarta.jws.WebParam;
import jakarta.jws.WebResult;
import jakarta.jws.WebService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.xml.ws.WebServiceContext;
import jakarta.xml.ws.handler.MessageContext;
import pt.escola.barescola.config.Papeis;
import pt.escola.barescola.dto.AlunoDTO;
import pt.escola.barescola.model.RegistoAtividade.Categoria;
import pt.escola.barescola.model.RegistoAtividade.Nivel;
import pt.escola.barescola.service.AlunoService;
import pt.escola.barescola.service.AtividadeService;
import pt.escola.barescola.service.exception.NegocioException;

/**
 * Serviço SOAP <b>protegido</b> para a secretaria da escola carregar os cartões dos alunos.
 * <p>Autenticação HTTP Basic (conta com o papel GESTOR) – ver web.xml e MecanismoEntrada.
 * Cada carregamento fica no registo de atividade com o operador, o valor e a referência.</p>
 * WSDL: http://localhost:8080/SecretariaWS?wsdl (também pede autenticação)
 */
@WebService(serviceName = "SecretariaWS", portName = "SecretariaPort", targetNamespace = CartaoWS.NAMESPACE)
@HandlerChain(file = "handlers.xml")
public class SecretariaWS {

    private static final BigDecimal MINIMO = new BigDecimal("0.50");
    private static final BigDecimal MAXIMO = new BigDecimal("100.00");

    @Resource
    private WebServiceContext contexto;

    @EJB
    private AlunoService alunos;

    @EJB
    private AtividadeService atividade;

    @WebMethod(operationName = "carregarSaldo")
    @WebResult(name = "comprovativo")
    public ComprovativoCarregamento carregarSaldo(@WebParam(name = "numeroCartao") int numeroCartao,
                                                  @WebParam(name = "valor") BigDecimal valor,
                                                  @WebParam(name = "referencia") String referencia) throws ServicoSoapException {
        String operador = operadorAutorizado();
        if (valor == null || valor.compareTo(MINIMO) < 0 || valor.compareTo(MAXIMO) > 0 || valor.scale() > 2) {
            throw new ServicoSoapException("O valor tem de estar entre 0,50 € e 100,00 €, com no máximo 2 casas decimais.");
        }
        if (referencia == null || !referencia.matches("[A-Za-z0-9/_-]{3,40}")) {
            throw new ServicoSoapException("Indica a referência do recibo da secretaria (3 a 40 letras, números, / - _).");
        }
        try {
            AlunoDTO antes = alunos.porNumeroCartao(numeroCartao)
                    .orElseThrow(() -> new ServicoSoapException("O cartão " + numeroCartao + " não existe."));
            AlunoDTO depois = alunos.carregarSaldo(numeroCartao, valor);
            String quando = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
            atividade.registar(Categoria.SOAP, Nivel.INFO, "CARREGAMENTO_SOAP", operador,
                    "Cartão " + numeroCartao + " (" + depois.nome() + "): +" + valor + " €, ref. " + referencia, ip());
            return new ComprovativoCarregamento(numeroCartao, depois.nome(), valor, antes.saldo(), depois.saldo(),
                    referencia, quando, operador);
        } catch (EJBException e) {
            Throwable causa = e.getCause() != null ? e.getCause() : e;
            throw new ServicoSoapException(causa instanceof NegocioException ? causa.getMessage() : "Não foi possível carregar o cartão.");
        } catch (NegocioException e) {
            throw new ServicoSoapException(e.getMessage());
        }
    }

    /** Defesa em profundidade: além da restrição do web.xml, confirma o papel aqui. */
    private String operadorAutorizado() throws ServicoSoapException {
        if (contexto.getUserPrincipal() == null || !contexto.isUserInRole(Papeis.GESTOR)) {
            atividade.registar(Categoria.SEGURANCA, Nivel.ALERTA, "SOAP_SEM_PERMISSAO",
                    contexto.getUserPrincipal() == null ? null : contexto.getUserPrincipal().getName(),
                    "Tentativa de carregar saldo sem o papel GESTOR", ip());
            throw new ServicoSoapException("Sem permissão para carregar cartões.");
        }
        return contexto.getUserPrincipal().getName();
    }

    private String ip() {
        Object r = contexto.getMessageContext().get(MessageContext.SERVLET_REQUEST);
        return r instanceof HttpServletRequest req ? req.getRemoteAddr() : null;
    }
}
