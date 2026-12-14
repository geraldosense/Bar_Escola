package pt.escola.barescola.jsf;

import java.io.Serializable;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;

import jakarta.annotation.PostConstruct;
import jakarta.ejb.EJB;
import jakarta.faces.view.ViewScoped;
import jakarta.inject.Named;
import pt.escola.barescola.model.RegistoAtividade;
import pt.escola.barescola.model.RegistoAtividade.Categoria;
import pt.escola.barescola.service.AtividadeService;

/** Backoffice – registo de atividade: eventos JMS das encomendas, alertas de stock, segurança e SOAP. */
@Named
@ViewScoped
public class AtividadeBean implements Serializable {

    private static final long serialVersionUID = 1L;
    private static final DateTimeFormatter HORA = DateTimeFormatter.ofPattern("dd/MM HH:mm:ss");

    @EJB
    private AtividadeService atividade;

    private String categoria = "";
    private List<RegistoAtividade> registos;
    private long entradasFalhadas;
    private long bloqueios;
    private long alertasStock;
    private long encomendas;
    private long carregamentosSoap;
    private long outroSite;

    @PostConstruct
    void init() {
        atualizar();
    }

    public void atualizar() {
        Categoria c = categoria == null || categoria.isBlank() ? null : Categoria.valueOf(categoria);
        registos = atividade.recentes(c, 200);
        LocalDateTime desde = LocalDateTime.now().minusHours(24);
        entradasFalhadas = atividade.contar(List.of("LOGIN_FALHADO", "SOAP_LOGIN_FALHADO"), desde);
        bloqueios = atividade.contar(List.of("CONTA_BLOQUEADA"), desde);
        alertasStock = atividade.contar(List.of("STOCK_BAIXO", "ESGOTADO"), desde);
        encomendas = atividade.contar(List.of("ENCOMENDA_CRIADA"), desde);
        carregamentosSoap = atividade.contar(List.of("CARREGAMENTO_SOAP"), desde);
        outroSite = atividade.contar(List.of("PEDIDO_OUTRO_SITE", "LOGIN_OUTRO_SITE"), desde);
    }

    public String hora(RegistoAtividade r) {
        return r.getDataHora().format(HORA);
    }

    public String getCategoria() { return categoria; }

    public void setCategoria(String categoria) { this.categoria = categoria; }

    public List<RegistoAtividade> getRegistos() { return registos; }

    public long getEntradasFalhadas() { return entradasFalhadas; }

    public long getBloqueios() { return bloqueios; }

    public long getAlertasStock() { return alertasStock; }

    public long getEncomendas() { return encomendas; }

    public long getCarregamentosSoap() { return carregamentosSoap; }

    public long getOutroSite() { return outroSite; }
}
