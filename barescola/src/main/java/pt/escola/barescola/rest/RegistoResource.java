package pt.escola.barescola.rest;

import java.util.Map;

import jakarta.annotation.security.PermitAll;
import jakarta.ejb.EJB;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import pt.escola.barescola.dto.PedidoContaDTO;
import pt.escola.barescola.dto.RegistoDTO;
import pt.escola.barescola.service.RegistoService;

/**
 * POST /api/registo – pedido de conta de aluno (público).
 * Responde 202 Accepted: o pedido fica à espera de aprovação da direção.
 */
@Path("registo")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class RegistoResource {

    @EJB
    private RegistoService registo;

    @POST
    @PermitAll
    public Response pedir(@Valid @NotNull RegistoDTO dados) {
        PedidoContaDTO pedido = registo.pedirConta(dados);
        return Response.status(Response.Status.ACCEPTED)
                .entity(Map.of(
                        "email", pedido.email(),
                        "estado", pedido.estado().name(),
                        "mensagem", "Pedido enviado. A tua conta fica ativa quando a direção a aprovar."))
                .build();
    }
}
