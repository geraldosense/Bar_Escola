package pt.escola.barescola.jms;

import java.util.HashMap;
import java.util.Map;

import jakarta.annotation.Resource;
import jakarta.annotation.security.PermitAll;
import jakarta.ejb.Stateless;
import jakarta.inject.Inject;
import jakarta.jms.JMSContext;
import jakarta.jms.JMSDestinationDefinition;
import jakarta.jms.JMSDestinationDefinitions;
import jakarta.jms.Queue;
import jakarta.jms.Topic;
import pt.escola.barescola.model.Encomenda;
import pt.escola.barescola.model.Produto;

/**
 * Mensagens assíncronas (JMS) além da fila da cozinha:
 * <ul>
 *   <li><b>EncomendasTopic</b> (publicar/subscrever) – cada mudança numa encomenda (criada, editada,
 *       cancelada, em preparação, pronta, entregue) é publicada uma vez e recebida por todos os
 *       subscritores. Hoje: {@link AuditoriaMDB}. Juntar outro subscritor não obriga a mexer aqui.</li>
 *   <li><b>StockBaixoQueue</b> (ponto a ponto) – aviso quando um produto desce até {@link #LIMITE_STOCK}
 *       unidades ou esgota; consumido por {@link StockBaixoMDB}.</li>
 * </ul>
 * O envio entra na transação de quem chama: se a operação fizer rollback, nenhuma mensagem sai.
 */
@JMSDestinationDefinitions({
        @JMSDestinationDefinition(name = EventosProducer.TOPICO_ENCOMENDAS, interfaceName = "jakarta.jms.Topic",
                destinationName = "EncomendasTopic"),
        @JMSDestinationDefinition(name = EventosProducer.FILA_STOCK, interfaceName = "jakarta.jms.Queue",
                destinationName = "StockBaixoQueue")
})
@Stateless
@PermitAll
public class EventosProducer {

    public static final String TOPICO_ENCOMENDAS = "java:global/jms/EncomendasTopic";
    public static final String FILA_STOCK = "java:global/jms/StockBaixoQueue";
    public static final int LIMITE_STOCK = 5;

    @Inject
    private JMSContext jms;

    @Resource(lookup = TOPICO_ENCOMENDAS)
    private Topic topico;

    @Resource(lookup = FILA_STOCK)
    private Queue filaStock;

    /** Publica um evento de encomenda no tópico (o tipo vai também como propriedade, para filtros). */
    public void encomenda(String tipo, Encomenda e, String detalhe) {
        Map<String, Object> corpo = new HashMap<>();
        corpo.put("tipo", tipo);
        corpo.put("encomendaId", e.getId());
        corpo.put("aluno", e.getAluno().getEmail());
        corpo.put("total", e.getTotal().toPlainString());
        corpo.put("estado", e.getEstado().name());
        corpo.put("intervalo", e.getIntervalo().getNome());
        corpo.put("metodo", e.getMetodoPagamento().name());
        corpo.put("detalhe", detalhe == null ? "" : detalhe);
        jms.createProducer().setProperty("tipo", tipo).send(topico, corpo);
    }

    /** Avisa se o produto acabou de ficar com pouco stock (só quando passa o limite, para não repetir). */
    public void verificarStock(Produto p, int stockAntes) {
        int agora = p.getStock();
        if (stockAntes > LIMITE_STOCK && agora <= LIMITE_STOCK || stockAntes > 0 && agora == 0) {
            Map<String, Object> corpo = new HashMap<>();
            corpo.put("produtoId", p.getId());
            corpo.put("produto", p.getNome());
            corpo.put("stock", agora);
            jms.createProducer().setProperty("tipo", agora == 0 ? "ESGOTADO" : "STOCK_BAIXO").send(filaStock, corpo);
        }
    }
}
