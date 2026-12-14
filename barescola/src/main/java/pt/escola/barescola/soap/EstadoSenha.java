package pt.escola.barescola.soap;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

import jakarta.xml.bind.annotation.XmlAccessType;
import jakarta.xml.bind.annotation.XmlAccessorType;
import jakarta.xml.bind.annotation.XmlElement;
import jakarta.xml.bind.annotation.XmlElementWrapper;
import jakarta.xml.bind.annotation.XmlType;

/** Resposta do MenuWS.estadoSenha: em que passo está a senha de um aluno. */
@XmlAccessorType(XmlAccessType.FIELD)
@XmlType(name = "dadosSenha", propOrder = {"senha", "estado", "descricao", "intervalo", "horaIntervalo", "total", "produtos"})
public class EstadoSenha {

    private long senha;
    private String estado;
    private String descricao;
    private String intervalo;
    private String horaIntervalo;
    private BigDecimal total;
    @XmlElementWrapper(name = "produtos")
    @XmlElement(name = "produto")
    private List<String> produtos = new ArrayList<>();

    public EstadoSenha() {
        // JAXB
    }

    public EstadoSenha(long senha, String estado, String descricao, String intervalo, String horaIntervalo,
                       BigDecimal total, List<String> produtos) {
        this.senha = senha;
        this.estado = estado;
        this.descricao = descricao;
        this.intervalo = intervalo;
        this.horaIntervalo = horaIntervalo;
        this.total = total;
        this.produtos = produtos;
    }

    public long getSenha() { return senha; }

    public String getEstado() { return estado; }

    public String getDescricao() { return descricao; }

    public String getIntervalo() { return intervalo; }

    public String getHoraIntervalo() { return horaIntervalo; }

    public BigDecimal getTotal() { return total; }

    public List<String> getProdutos() { return produtos; }
}
