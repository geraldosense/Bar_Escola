package pt.escola.barescola.rest;

import java.util.List;

import jakarta.annotation.security.RolesAllowed;
import jakarta.ejb.EJB;
import jakarta.validation.Valid;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DefaultValue;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import pt.escola.barescola.config.Papeis;
import pt.escola.barescola.dto.DecisaoDTO;
import pt.escola.barescola.dto.PedidoContaDTO;
import pt.escola.barescola.service.RegistoService;

/**
 * Aprovação de contas pela direção (papel DIRECAO).
 * <pre>
 * GET  /api/contas/pendentes
 * GET  /api/contas/historico?max=50
 * POST /api/contas/{id}/aprovar
 * POST /api/contas/{id}/rejeitar   {"motivo": "..."} (opcional)
 * </pre>
 */
@Path("contas")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
@RolesAllowed(Papeis.DIRECAO)
public class ContasResource {

    @EJB
    private RegistoService registo;

    @GET
    @Path("pendentes")
    public List<PedidoContaDTO> pendentes() {
        return registo.pendentes();
    }

    @GET
    @Path("historico")
    public List<PedidoContaDTO> historico(@QueryParam("max") @DefaultValue("50") int max) {
        return registo.historico(Math.min(Math.max(max, 1), 200));
    }

    @POST
    @Path("{id}/aprovar")
    public PedidoContaDTO aprovar(@PathParam("id") Long id) {
        return registo.aprovar(id);
    }

    @POST
    @Path("{id}/rejeitar")
    public PedidoContaDTO rejeitar(@PathParam("id") Long id, @Valid DecisaoDTO decisao) {
        return registo.rejeitar(id, decisao == null ? null : decisao.motivo());
    }
}
