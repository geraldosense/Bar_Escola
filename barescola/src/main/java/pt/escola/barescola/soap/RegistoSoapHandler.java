package pt.escola.barescola.soap;

import java.util.Collections;
import java.util.Set;
import java.util.logging.Logger;

import javax.xml.namespace.QName;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.xml.ws.handler.MessageContext;
import jakarta.xml.ws.handler.soap.SOAPHandler;
import jakarta.xml.ws.handler.soap.SOAPMessageContext;

/**
 * Handler JAX-WS aplicado a todos os serviços SOAP do bar (ver handlers.xml):
 * mede quanto demora cada chamada e escreve no log a operação, quem chamou, o IP e o resultado.
 */
public class RegistoSoapHandler implements SOAPHandler<SOAPMessageContext> {

    private static final Logger LOG = Logger.getLogger(RegistoSoapHandler.class.getName());
    private static final String INICIO = "barescola.soap.inicio";

    @Override
    public boolean handleMessage(SOAPMessageContext ctx) {
        boolean saida = Boolean.TRUE.equals(ctx.get(MessageContext.MESSAGE_OUTBOUND_PROPERTY));
        if (!saida) {
            ctx.put(INICIO, System.nanoTime());
            ctx.setScope(INICIO, MessageContext.Scope.HANDLER);
        } else {
            registar(ctx, "OK");
        }
        return true;
    }

    @Override
    public boolean handleFault(SOAPMessageContext ctx) {
        registar(ctx, "FAULT");
        return true;
    }

    private void registar(SOAPMessageContext ctx, String resultado) {
        Object inicio = ctx.get(INICIO);
        long ms = inicio instanceof Long t ? (System.nanoTime() - t) / 1_000_000 : -1;
        QName servico = (QName) ctx.get(MessageContext.WSDL_SERVICE);
        QName operacao = (QName) ctx.get(MessageContext.WSDL_OPERATION);
        Object r = ctx.get(MessageContext.SERVLET_REQUEST);
        String quem = "anónimo";
        String ip = "?";
        if (r instanceof HttpServletRequest req) {
            ip = req.getRemoteAddr();
            if (req.getUserPrincipal() != null) {
                quem = req.getUserPrincipal().getName();
            }
        }
        String linha = "SOAP " + (servico == null ? "?" : servico.getLocalPart()) + "."
                + (operacao == null ? "?" : operacao.getLocalPart()) + " por " + quem + " (" + ip + ") → " + resultado
                + " em " + ms + " ms";
        LOG.info(linha);
    }

    @Override
    public void close(MessageContext ctx) {
        // nada a libertar
    }

    @Override
    public Set<QName> getHeaders() {
        return Collections.emptySet();
    }
}
