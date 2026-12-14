package pt.escola.barescola.service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.logging.Logger;

import jakarta.annotation.security.DeclareRoles;
import jakarta.annotation.security.PermitAll;
import jakarta.annotation.security.RolesAllowed;
import jakarta.ejb.Stateless;
import jakarta.ejb.TransactionAttribute;
import jakarta.ejb.TransactionAttributeType;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import pt.escola.barescola.config.Papeis;
import pt.escola.barescola.model.RegistoAtividade;
import pt.escola.barescola.model.RegistoAtividade.Categoria;
import pt.escola.barescola.model.RegistoAtividade.Nivel;

/** Grava e consulta o registo de atividade (auditoria). */
@Stateless
@DeclareRoles({Papeis.GESTOR})
public class AtividadeService {

    private static final Logger LOG = Logger.getLogger(AtividadeService.class.getName());

    @PersistenceContext
    private EntityManager em;

    /**
     * Grava um registo numa transação própria (REQUIRES_NEW): fica gravado mesmo que a operação
     * de quem chama falhe – por exemplo uma entrada recusada.
     */
    @PermitAll
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void registar(Categoria categoria, Nivel nivel, String evento, String utilizador, String detalhe, String ip) {
        em.persist(new RegistoAtividade(categoria, nivel, evento, utilizador, detalhe, ip));
        LOG.info(() -> "[" + categoria + "/" + nivel + "] " + evento + " " + (utilizador == null ? "" : utilizador)
                + (detalhe == null ? "" : " – " + detalhe));
    }

    /** Últimos registos (todos ou de uma categoria). */
    @RolesAllowed(Papeis.GESTOR)
    public List<RegistoAtividade> recentes(Categoria categoria, int maximo) {
        var q = categoria == null
                ? em.createNamedQuery(RegistoAtividade.RECENTES, RegistoAtividade.class)
                : em.createNamedQuery(RegistoAtividade.RECENTES_POR_CATEGORIA, RegistoAtividade.class)
                        .setParameter("categoria", categoria);
        return q.setMaxResults(maximo).getResultList();
    }

    /** Quantos registos destes eventos houve desde uma data. */
    @RolesAllowed(Papeis.GESTOR)
    public long contar(List<String> eventos, LocalDateTime desde) {
        return em.createNamedQuery(RegistoAtividade.CONTAR_DESDE, Long.class)
                .setParameter("eventos", eventos)
                .setParameter("desde", desde)
                .getSingleResult();
    }
}
