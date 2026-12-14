package pt.escola.barescola.dto;

import java.io.Serializable;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

/** Corpo do PUT /api/encomendas/{id}: o pedido como deve ficar (intervalo e produtos). */
public record EditarEncomendaDTO(@NotNull Long intervaloId, @NotEmpty List<@Valid LinhaPedidoDTO> linhas)
        implements Serializable {
}
