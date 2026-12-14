package pt.escola.barescola.model;

import java.time.LocalDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.NamedQuery;
import jakarta.persistence.Table;

/**
 * Registo de atividade (auditoria): o que aconteceu, quando, quem e de onde.
 * É escrito pelos consumidores JMS (encomendas e stock), pelo serviço SOAP e pela segurança (entradas).
 */
@Entity
@Table(name = "registo_atividade", indexes = @Index(name = "idx_atividade_data", columnList = "data_hora"))
@NamedQuery(name = RegistoAtividade.RECENTES,
        query = "SELECT r FROM RegistoAtividade r ORDER BY r.dataHora DESC, r.id DESC")
@NamedQuery(name = RegistoAtividade.RECENTES_POR_CATEGORIA,
        query = "SELECT r FROM RegistoAtividade r WHERE r.categoria = :categoria ORDER BY r.dataHora DESC, r.id DESC")
@NamedQuery(name = RegistoAtividade.CONTAR_DESDE,
        query = "SELECT COUNT(r) FROM RegistoAtividade r WHERE r.evento IN :eventos AND r.dataHora >= :desde")
public class RegistoAtividade {

    public static final String RECENTES = "RegistoAtividade.recentes";
    public static final String RECENTES_POR_CATEGORIA = "RegistoAtividade.recentesPorCategoria";
    public static final String CONTAR_DESDE = "RegistoAtividade.contarDesde";

    /** De onde vem o registo. */
    public enum Categoria { ENCOMENDA, STOCK, SEGURANCA, SOAP }

    /** Gravidade. */
    public enum Nivel { INFO, AVISO, ALERTA }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "data_hora", nullable = false)
    private LocalDateTime dataHora;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private Categoria categoria;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 8)
    private Nivel nivel;

    @Column(nullable = false, length = 40)
    private String evento;

    @Column(length = 120)
    private String utilizador;

    @Column(length = 500)
    private String detalhe;

    @Column(length = 60)
    private String ip;

    protected RegistoAtividade() {
        // JPA
    }

    public RegistoAtividade(Categoria categoria, Nivel nivel, String evento, String utilizador, String detalhe, String ip) {
        this.dataHora = LocalDateTime.now();
        this.categoria = categoria;
        this.nivel = nivel;
        this.evento = corta(evento, 40);
        this.utilizador = corta(utilizador, 120);
        this.detalhe = corta(detalhe, 500);
        this.ip = corta(ip, 60);
    }

    private static String corta(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }

    public Long getId() { return id; }

    public LocalDateTime getDataHora() { return dataHora; }

    public Categoria getCategoria() { return categoria; }

    public Nivel getNivel() { return nivel; }

    public String getEvento() { return evento; }

    public String getUtilizador() { return utilizador; }

    public String getDetalhe() { return detalhe; }

    public String getIp() { return ip; }
}
