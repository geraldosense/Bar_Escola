package pt.escola.barescola.dto;

import java.io.Serializable;
import java.time.LocalDateTime;

import pt.escola.barescola.model.EstadoPedidoConta;
import pt.escola.barescola.model.PedidoConta;

/** Pedido de conta como é mostrado à direção (sem o hash da palavra-passe). */
public record PedidoContaDTO(Long id, String nome, Integer numero, String turma, String email,
        LocalDateTime dataPedido, EstadoPedidoConta estado, LocalDateTime dataDecisao, String decididoPor,
        String motivo) implements Serializable {

    public static PedidoContaDTO from(PedidoConta p) {
        return new PedidoContaDTO(p.getId(), p.getNome(), p.getNumero(), p.getTurma(), p.getEmail(),
                p.getDataPedido(), p.getEstado(), p.getDataDecisao(), p.getDecididoPor(), p.getMotivo());
    }
}
