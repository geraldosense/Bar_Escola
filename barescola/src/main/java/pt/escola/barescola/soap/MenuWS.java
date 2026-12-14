package pt.escola.barescola.soap;

import java.util.List;

import jakarta.ejb.EJB;
import jakarta.jws.HandlerChain;
import jakarta.jws.WebMethod;
import jakarta.jws.WebParam;
import jakarta.jws.WebResult;
import jakarta.jws.WebService;

/**
 * Serviço SOAP público do bar (por exemplo, para um ecrã à entrada do bar ou para a app da escola).
 * WSDL: http://localhost:8080/MenuWS?wsdl
 */
@WebService(serviceName = "MenuWS", portName = "MenuPort", targetNamespace = CartaoWS.NAMESPACE)
@HandlerChain(file = "handlers.xml")
public class MenuWS {

    @EJB
    private ConsultasSoap consultas;

    /** Todos os produtos à venda hoje, com o preço e se há stock. */
    @WebMethod(operationName = "menuDoDia")
    @WebResult(name = "produto")
    public List<ProdutoMenu> menuDoDia() {
        return consultas.menu();
    }

    /** Estado de uma senha. Pede também o número do cartão, que tem de ser o do dono da senha. */
    @WebMethod(operationName = "estadoSenha")
    @WebResult(name = "estadoSenha")
    public EstadoSenha estadoSenha(@WebParam(name = "senha") long senha,
                                   @WebParam(name = "numeroCartao") int numeroCartao) throws ServicoSoapException {
        if (senha <= 0 || numeroCartao <= 0) {
            throw new ServicoSoapException("Indica a senha e o número do cartão.");
        }
        return consultas.senha(senha, numeroCartao)
                .orElseThrow(() -> new ServicoSoapException("Não existe a senha " + senha + " para o cartão " + numeroCartao + "."));
    }
}
