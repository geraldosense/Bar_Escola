package pt.escola.barescola.jsf;

import java.io.Serializable;
import java.util.List;

import jakarta.annotation.PostConstruct;
import jakarta.ejb.EJB;
import jakarta.faces.view.ViewScoped;
import jakarta.inject.Named;
import pt.escola.barescola.dto.PedidoContaDTO;
import pt.escola.barescola.service.RegistoService;
import pt.escola.barescola.service.exception.NegocioException;

/** Backoffice da direção – aprovar ou rejeitar contas criadas pelos alunos. */
@Named
@ViewScoped
public class ContasBean implements Serializable {

    private static final long serialVersionUID = 1L;

    @EJB
    private RegistoService servico;

    private List<PedidoContaDTO> pendentes;
    private List<PedidoContaDTO> historico;
    private Long pedidoARejeitar;
    private String motivo;

    @PostConstruct
    void init() {
        recarregar();
    }

    public void aprovar(PedidoContaDTO p) {
        try {
            servico.aprovar(p.id());
            Mensagens.info("Conta de " + p.nome() + " aprovada. Já pode entrar com " + p.email() + ".");
        } catch (NegocioException e) {
            Mensagens.erro(e.getMessage());
        }
        recarregar();
    }

    public void prepararRejeicao(PedidoContaDTO p) {
        pedidoARejeitar = p.id();
        motivo = null;
    }

    public void cancelarRejeicao() {
        pedidoARejeitar = null;
        motivo = null;
    }

    public void confirmarRejeicao() {
        try {
            PedidoContaDTO r = servico.rejeitar(pedidoARejeitar, motivo);
            Mensagens.info("Pedido de " + r.nome() + " rejeitado.");
        } catch (NegocioException e) {
            Mensagens.erro(e.getMessage());
        }
        cancelarRejeicao();
        recarregar();
    }

    private void recarregar() {
        pendentes = servico.pendentes();
        historico = servico.historico(20);
    }

    public boolean aRejeitar(PedidoContaDTO p) { return p.id().equals(pedidoARejeitar); }

    public List<PedidoContaDTO> getPendentes() { return pendentes; }

    public List<PedidoContaDTO> getHistorico() { return historico; }

    public int getNumeroPendentes() { return pendentes == null ? 0 : pendentes.size(); }

    public String getMotivo() { return motivo; }

    public void setMotivo(String motivo) { this.motivo = motivo; }
}
