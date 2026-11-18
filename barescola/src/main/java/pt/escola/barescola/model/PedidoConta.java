package pt.escola.barescola.model;

import java.time.LocalDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.NamedQuery;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

/**
 * Pedido de conta feito por um aluno na página "Criar conta".
 * Só depois de a direção aprovar é que o aluno e o login são criados.
 * A palavra-passe nunca é guardada: apenas o hash no formato do ApplicationRealm do WildFly.
 */
@Entity
@Table(name = "pedido_conta")
@NamedQuery(name = PedidoConta.POR_ESTADO,
        query = "SELECT p FROM PedidoConta p WHERE p.estado = :estado ORDER BY p.dataPedido")
@NamedQuery(name = PedidoConta.DECIDIDOS,
        query = "SELECT p FROM PedidoConta p WHERE p.estado <> :pendente ORDER BY p.dataDecisao DESC")
@NamedQuery(name = PedidoConta.PENDENTE_POR_EMAIL,
        query = "SELECT p FROM PedidoConta p WHERE p.estado = :pendente AND p.email = :email")
@NamedQuery(name = PedidoConta.PENDENTE_POR_NUMERO,
        query = "SELECT p FROM PedidoConta p WHERE p.estado = :pendente AND p.numero = :numero")
@NamedQuery(name = PedidoConta.CONTAR_POR_ESTADO,
        query = "SELECT COUNT(p) FROM PedidoConta p WHERE p.estado = :estado")
public class PedidoConta {

    public static final String POR_ESTADO = "PedidoConta.porEstado";
    public static final String DECIDIDOS = "PedidoConta.decididos";
    public static final String PENDENTE_POR_EMAIL = "PedidoConta.pendentePorEmail";
    public static final String PENDENTE_POR_NUMERO = "PedidoConta.pendentePorNumero";
    public static final String CONTAR_POR_ESTADO = "PedidoConta.contarPorEstado";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotBlank
    @Size(max = 100)
    @Column(nullable = false, length = 100)
    private String nome;

    @NotNull
    @Positive
    @Column(nullable = false)
    private Integer numero;

    @NotBlank
    @Size(max = 10)
    @Column(nullable = false, length = 10)
    private String turma;

    @NotBlank
    @Email
    @Column(nullable = false, length = 120)
    private String email;

    /** HEX(MD5(email:ApplicationRealm:palavra-passe)) – nunca a palavra-passe em claro. */
    @NotBlank
    @Column(name = "hash_senha", nullable = false, length = 64)
    private String hashSenha;

    @NotNull
    @Column(name = "data_pedido", nullable = false)
    private LocalDateTime dataPedido;

    @NotNull
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private EstadoPedidoConta estado = EstadoPedidoConta.PENDENTE;

    @Column(name = "data_decisao")
    private LocalDateTime dataDecisao;

    @Column(name = "decidido_por", length = 120)
    private String decididoPor;

    @Size(max = 200)
    @Column(length = 200)
    private String motivo;

    @Version
    private long versao;

    protected PedidoConta() {
        // JPA
    }

    public PedidoConta(String nome, int numero, String turma, String email, String hashSenha, LocalDateTime dataPedido) {
        this.nome = nome;
        this.numero = numero;
        this.turma = turma;
        this.email = email;
        this.hashSenha = hashSenha;
        this.dataPedido = dataPedido;
    }

    public void aprovar(String quem, LocalDateTime quando) {
        decidir(EstadoPedidoConta.APROVADO, quem, quando, null);
    }

    public void rejeitar(String quem, LocalDateTime quando, String motivo) {
        decidir(EstadoPedidoConta.REJEITADO, quem, quando, motivo);
    }

    private void decidir(EstadoPedidoConta novo, String quem, LocalDateTime quando, String motivo) {
        if (estado != EstadoPedidoConta.PENDENTE) {
            throw new IllegalStateException("O pedido já foi decidido (" + estado + ").");
        }
        this.estado = novo;
        this.decididoPor = quem;
        this.dataDecisao = quando;
        this.motivo = motivo;
    }

    public Long getId() { return id; }

    public String getNome() { return nome; }

    public Integer getNumero() { return numero; }

    public String getTurma() { return turma; }

    public String getEmail() { return email; }

    public String getHashSenha() { return hashSenha; }

    public LocalDateTime getDataPedido() { return dataPedido; }

    public EstadoPedidoConta getEstado() { return estado; }

    public LocalDateTime getDataDecisao() { return dataDecisao; }

    public String getDecididoPor() { return decididoPor; }

    public String getMotivo() { return motivo; }
}
