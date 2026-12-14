package pt.escola.barescola.soap;

import java.math.BigDecimal;

import jakarta.xml.bind.annotation.XmlAccessType;
import jakarta.xml.bind.annotation.XmlAccessorType;
import jakarta.xml.bind.annotation.XmlType;

/** Um produto do menu do dia, como sai no MenuWS. */
@XmlAccessorType(XmlAccessType.FIELD)
@XmlType(name = "produtoMenu", propOrder = {"id", "nome", "categoria", "preco", "disponivel"})
public class ProdutoMenu {

    private long id;
    private String nome;
    private String categoria;
    private BigDecimal preco;
    private boolean disponivel;

    public ProdutoMenu() {
        // JAXB
    }

    public ProdutoMenu(long id, String nome, String categoria, BigDecimal preco, boolean disponivel) {
        this.id = id;
        this.nome = nome;
        this.categoria = categoria;
        this.preco = preco;
        this.disponivel = disponivel;
    }

    public long getId() { return id; }

    public String getNome() { return nome; }

    public String getCategoria() { return categoria; }

    public BigDecimal getPreco() { return preco; }

    public boolean isDisponivel() { return disponivel; }
}
