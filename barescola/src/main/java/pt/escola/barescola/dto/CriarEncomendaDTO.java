package pt.escola.barescola.dto;

import pt.escola.barescola.model.MetodoPagamento;

import java.io.Serializable;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

/** Corpo do POST /api/encomendas. */
public record CriarEncomendaDTO(@NotNull Long intervaloId, @NotEmpty List<@Valid LinhaPedidoDTO> linhas,
                                MetodoPagamento metodoPagamento) implements Serializable {

    /** Sem método indicado paga-se com o saldo do cartão de estudante (clientes antigos, Postman). */
    public MetodoPagamento metodo() {
        return metodoPagamento != null ? metodoPagamento : MetodoPagamento.SALDO;
    }
}
