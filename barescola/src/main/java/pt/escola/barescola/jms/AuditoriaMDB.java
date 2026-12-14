package pt.escola.barescola.jms;

import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;

import jakarta.ejb.ActivationConfigProperty;
import jakarta.ejb.EJB;
import jakarta.ejb.MessageDriven;
import jakarta.jms.JMSException;
import jakarta.jms.Message;
import jakarta.jms.MessageListener;
import pt.escola.barescola.model.RegistoAtividade.Categoria;
import pt.escola.barescola.model.RegistoAtividade.Nivel;
import pt.escola.barescola.service.AtividadeService;

/**
 * Subscritor <b>durável</b> do tópico de encomendas: guarda cada evento no registo de atividade.
 * Por ser durável, as mensagens publicadas enquanto a aplicação está a ser reinstalada não se perdem.
 */
@MessageDriven(activationConfig = {
        @ActivationConfigProperty(propertyName = "destinationLookup", propertyValue = EventosProducer.TOPICO_ENCOMENDAS),
        @ActivationConfigProperty(propertyName = "destinationType", propertyValue = "jakarta.jms.Topic"),
        @ActivationConfigProperty(propertyName = "subscriptionDurability", propertyValue = "Durable"),
        @ActivationConfigProperty(propertyName = "subscriptionName", propertyValue = "auditoria-encomendas"),
        @ActivationConfigProperty(propertyName = "clientId", propertyValue = "barescola-auditoria")
})
public class AuditoriaMDB implements MessageListener {

    private static final Logger LOG = Logger.getLogger(AuditoriaMDB.class.getName());

    @EJB
    private AtividadeService atividade;

    @Override
    @SuppressWarnings("unchecked")
    public void onMessage(Message mensagem) {
        try {
            Map<String, Object> m = mensagem.getBody(Map.class);
            String tipo = String.valueOf(m.get("tipo"));
            String detalhe = "Senha " + m.get("encomendaId") + ", " + m.get("total") + " €, " + m.get("intervalo")
                    + ", " + m.get("metodo")
                    + (m.get("detalhe") == null || String.valueOf(m.get("detalhe")).isBlank() ? "" : ". " + m.get("detalhe"));
            Nivel nivel = "CANCELADA".equals(tipo) ? Nivel.AVISO : Nivel.INFO;
            atividade.registar(Categoria.ENCOMENDA, nivel, "ENCOMENDA_" + tipo, String.valueOf(m.get("aluno")), detalhe, null);
        } catch (JMSException | RuntimeException e) {
            LOG.log(Level.SEVERE, "Auditoria: mensagem inválida no tópico de encomendas", e);
        }
    }
}
