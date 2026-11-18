package pt.escola.barescola.dto;

import java.io.Serializable;

import jakarta.validation.constraints.Size;

/** Corpo opcional do POST /api/contas/{id}/rejeitar. */
public record DecisaoDTO(@Size(max = 200) String motivo) implements Serializable {
}
