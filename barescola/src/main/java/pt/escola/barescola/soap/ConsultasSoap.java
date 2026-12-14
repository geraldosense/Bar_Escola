package pt.escola.barescola.soap;

import java.util.List;
import java.util.Optional;

import jakarta.annotation.security.PermitAll;
import jakarta.ejb.Stateless;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import pt.escola.barescola.model.Encomenda;
import pt.escola.barescola.model.Produto;

/** Consultas só de leitura para o serviço SOAP público (não expõe dados de outros alunos). */
@Stateless
@PermitAll
public class ConsultasSoap {

    @PersistenceContext
    private EntityManager em;

    public List<ProdutoMenu> menu() {
        return em.createNamedQuery(Produto.ATIVOS, Produto.class).getResultList().stream()
                .map(p -> new ProdutoMenu(p.getId(), p.getNome(), p.getCategoria().getNome(), p.getPreco(), p.isDisponivel()))
                .toList();
    }

    /** A senha só é devolvida se pertencer ao cartão indicado (evita espreitar senhas alheias). */
    public Optional<EstadoSenha> senha(long senha, int numeroCartao) {
        Encomenda e = em.find(Encomenda.class, senha);
        if (e == null || e.getAluno().getNumero() == null || e.getAluno().getNumero() != numeroCartao) {
            return Optional.empty();
        }
        String descricao = switch (e.getEstado()) {
            case PAGA -> "Paga, à espera do bar";
            case EM_PREPARACAO -> "Em preparação";
            case PRONTA -> "Pronta no balcão";
            case ENTREGUE -> "Entregue";
            case CANCELADA -> "Cancelada, valor devolvido";
        };
        List<String> produtos = e.getLinhas().stream()
                .map(l -> l.getQuantidade() + " x " + l.getProduto().getNome()).toList();
        return Optional.of(new EstadoSenha(e.getId(), e.getEstado().name(), descricao, e.getIntervalo().getNome(),
                e.getIntervalo().getHoraInicio().toString(), e.getTotal(), produtos));
    }
}
