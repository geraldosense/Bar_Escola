package pt.escola.barescola.config;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.logging.Logger;

import jakarta.annotation.PostConstruct;
import jakarta.ejb.Singleton;
import jakarta.ejb.Startup;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import pt.escola.barescola.model.Aluno;
import pt.escola.barescola.model.Categoria;
import pt.escola.barescola.model.Intervalo;
import pt.escola.barescola.model.Produto;

/**
 * Carrega dados de exemplo na primeira execução (BD vazia).
 * Os alunos aqui criados correspondem aos utilizadores criados por scripts/setup-wildfly.*
 */
@Singleton
@Startup
public class DadosIniciais {

    private static final Logger LOG = Logger.getLogger(DadosIniciais.class.getName());

    @PersistenceContext
    private EntityManager em;

    @PostConstruct
    void carregar() {
        Long categorias = em.createQuery("SELECT COUNT(c) FROM Categoria c", Long.class).getSingleResult();
        if (categorias == 0) {
            carregarExemplos();
        }
        acertarCatalogo();
        acertarIntervalos();
    }

    /**
     * Põe os intervalos da BD iguais a {@link HorarioEscolar} sempre que a aplicação arranca.
     * Os que já existem são acertados (pelo nome atual ou antigo), os que faltam são criados e
     * os que sobram ficam inativos – não se apagam porque podem ter encomendas antigas.
     */
    private void acertarIntervalos() {
        List<Intervalo> existentes = new ArrayList<>(
                em.createNamedQuery(Intervalo.TODOS_COM_INATIVOS, Intervalo.class).getResultList());
        for (HorarioEscolar.Pausa pausa : HorarioEscolar.INTERVALOS) {
            Intervalo atual = existentes.stream()
                    .filter(i -> pausa.nomes().contains(i.getNome()))
                    .findFirst().orElse(null);
            if (atual == null) {
                em.persist(new Intervalo(pausa.nome(), pausa.inicio(), pausa.fim()));
            } else {
                atual.acertar(pausa.nome(), pausa.inicio(), pausa.fim());
                existentes.remove(atual);
            }
        }
        existentes.forEach(Intervalo::desativar);
        LOG.info("Horário dos intervalos acertado (" + HorarioEscolar.INTERVALOS.size() + " intervalos).");
    }

    /**
     * Organiza os produtos pelos tipos de {@link CatalogoEscolar} (cafetaria, refrigerantes, fruta...).
     * Corre uma só vez: se a primeira categoria do catálogo já existe, não mexe em nada, para respeitar
     * o que o gestor tenha alterado depois. As categorias antigas são renomeadas, os produtos que já
     * existem mudam de categoria (mantendo preço e stock) e os que faltam são criados.
     */
    private void acertarCatalogo() {
        String marca = CatalogoEscolar.TIPOS.get(0).nome();
        if (categoriaChamada(List.of(marca)) != null) {
            return;
        }
        int novos = 0;
        for (CatalogoEscolar.Tipo tipo : CatalogoEscolar.TIPOS) {
            List<String> nomes = new ArrayList<>(tipo.nomesAntigos());
            nomes.add(0, tipo.nome());
            Categoria cat = categoriaChamada(nomes);
            if (cat == null) {
                cat = new Categoria(tipo.nome());
                em.persist(cat);
            } else {
                cat.setNome(tipo.nome());
            }
            for (CatalogoEscolar.Item item : tipo.produtos()) {
                Produto p = produtoChamado(item.nome());
                if (p == null) {
                    em.persist(new Produto(item.nome(), new BigDecimal(item.preco()), item.stock(), cat));
                    novos++;
                } else {
                    p.setCategoria(cat);
                }
            }
        }
        LOG.info("Catálogo organizado em " + CatalogoEscolar.TIPOS.size() + " tipos (" + novos + " produtos novos).");
    }

    private Categoria categoriaChamada(List<String> nomes) {
        return em.createQuery("SELECT c FROM Categoria c WHERE c.nome IN :nomes", Categoria.class)
                .setParameter("nomes", nomes)
                .getResultStream().findFirst().orElse(null);
    }

    private Produto produtoChamado(String nome) {
        return em.createQuery("SELECT p FROM Produto p WHERE p.nome = :nome", Produto.class)
                .setParameter("nome", nome)
                .getResultStream().findFirst().orElse(null);
    }

    /** Alunos de exemplo; os produtos e categorias vêm de {@link #acertarCatalogo()}. */
    private void carregarExemplos() {
        LOG.info("BD vazia: a carregar dados de exemplo do BarEscola...");
        em.persist(new Aluno(1001, "Ana Silva", "10A", "aluno1@barescola.pt", new BigDecimal("15.00")));
        em.persist(new Aluno(1002, "Bruno Costa", "11B", "aluno2@barescola.pt", new BigDecimal("2.00")));
        em.persist(new Aluno(1003, "Carla Mendes", "12C", "aluno3@barescola.pt", new BigDecimal("8.50")));
        LOG.info("Dados de exemplo carregados.");
    }
}
