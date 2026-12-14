package pt.escola.barescola.soap;

import jakarta.xml.ws.WebFault;

/** SOAP Fault dos serviços do bar (dados inválidos, senha inexistente, sem permissão…). */
@WebFault(name = "ErroBarEscola", targetNamespace = CartaoWS.NAMESPACE)
public class ServicoSoapException extends Exception {

    private static final long serialVersionUID = 1L;

    public ServicoSoapException(String mensagem) {
        super(mensagem);
    }
}
