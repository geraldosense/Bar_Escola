package pt.escola.barescola.soap;

import java.math.BigDecimal;

import jakarta.xml.bind.annotation.XmlAccessType;
import jakarta.xml.bind.annotation.XmlAccessorType;
import jakarta.xml.bind.annotation.XmlType;

/** Resposta do SecretariaWS.carregarSaldo. */
@XmlAccessorType(XmlAccessType.FIELD)
@XmlType(name = "comprovativoCarregamento",
        propOrder = {"numeroCartao", "nome", "valorCarregado", "saldoAnterior", "saldoAtual", "referencia", "dataHora", "operador"})
public class ComprovativoCarregamento {

    private int numeroCartao;
    private String nome;
    private BigDecimal valorCarregado;
    private BigDecimal saldoAnterior;
    private BigDecimal saldoAtual;
    private String referencia;
    private String dataHora;
    private String operador;

    public ComprovativoCarregamento() {
        // JAXB
    }

    public ComprovativoCarregamento(int numeroCartao, String nome, BigDecimal valorCarregado, BigDecimal saldoAnterior,
                                    BigDecimal saldoAtual, String referencia, String dataHora, String operador) {
        this.numeroCartao = numeroCartao;
        this.nome = nome;
        this.valorCarregado = valorCarregado;
        this.saldoAnterior = saldoAnterior;
        this.saldoAtual = saldoAtual;
        this.referencia = referencia;
        this.dataHora = dataHora;
        this.operador = operador;
    }

    public int getNumeroCartao() { return numeroCartao; }

    public String getNome() { return nome; }

    public BigDecimal getValorCarregado() { return valorCarregado; }

    public BigDecimal getSaldoAnterior() { return saldoAnterior; }

    public BigDecimal getSaldoAtual() { return saldoAtual; }

    public String getReferencia() { return referencia; }

    public String getDataHora() { return dataHora; }

    public String getOperador() { return operador; }
}
