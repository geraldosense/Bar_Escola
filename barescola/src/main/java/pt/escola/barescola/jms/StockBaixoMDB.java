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

/** Consome os avisos de stock baixo/esgotado e regista-os para o gestor ver no backoffice (Atividade). */
@MessageDriven(activationConfig = {
        @ActivationConfigProperty(propertyName = "destinationLookup", propertyValue = EventosProducer.FILA_STOCK),
        @ActivationConfigProperty(propertyName = "destinationType", propertyValue = "jakarta.jms.Queue")
})
public class StockBaixoMDB implements MessageListener {

    private static final Logger LOG = Logger.getLogger(StockBaixoMDB.class.getName());

    @EJB
    private AtividadeService atividade;

    @Override
    @SuppressWarnings("unchecked")
    public void onMessage(Message mensagem) {
        try {
            Map<String, Object> m = mensagem.getBody(Map.class);
            int stock = ((Number) m.get("stock")).intValue();
            String produto = String.valueOf(m.get("produto"));
            if (stock == 0) {
                atividade.registar(Categoria.STOCK, Nivel.ALERTA, "ESGOTADO", "sistema",
                        produto + " esgotou. Repor o stock no backoffice.", null);
            } else {
                atividade.registar(Categoria.STOCK, Nivel.AVISO, "STOCK_BAIXO", "sistema",
                        produto + ": restam " + stock + (stock == 1 ? " unidade." : " unidades."), null);
            }
        } catch (JMSException | RuntimeException e) {
            LOG.log(Level.SEVERE, "Stock: mensagem inválida na fila de stock", e);
        }
    }
}
