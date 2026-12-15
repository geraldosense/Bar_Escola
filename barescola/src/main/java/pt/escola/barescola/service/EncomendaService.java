package pt.escola.barescola.service;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.logging.Logger;

import jakarta.annotation.Resource;
import jakarta.annotation.security.DeclareRoles;
import jakarta.annotation.security.PermitAll;
import jakarta.annotation.security.RolesAllowed;
import jakarta.ejb.EJB;
import jakarta.ejb.SessionContext;
import jakarta.ejb.Stateless;
import jakarta.enterprise.event.Event;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.PersistenceContext;
import pt.escola.barescola.config.Papeis;
import pt.escola.barescola.config.Relogio;
import pt.escola.barescola.dto.CriarEncomendaDTO;
import pt.escola.barescola.dto.EditarEncomendaDTO;
import pt.escola.barescola.dto.EncomendaDTO;
import pt.escola.barescola.dto.LinhaPedidoDTO;
import pt.escola.barescola.dto.PagamentoDTO;
import pt.escola.barescola.jms.CozinhaProducer;
import pt.escola.barescola.jms.EventosProducer;
import pt.escola.barescola.model.Aluno;
import pt.escola.barescola.model.Encomenda;
import pt.escola.barescola.model.EstadoEncomenda;
import pt.escola.barescola.model.Intervalo;
import pt.escola.barescola.model.LinhaEncomenda;
import pt.escola.barescola.model.Produto;
import pt.escola.barescola.service.exception.AcessoNegadoException;
import pt.escola.barescola.service.exception.DadosInvalidosException;
import pt.escola.barescola.service.exception.EncomendasFechadasException;
import pt.escola.barescola.service.exception.EstadoInvalidoException;
import pt.escola.barescola.service.exception.NaoEncontradoException;
import pt.escola.barescola.service.exception.SaldoInsuficienteException;
import pt.escola.barescola.service.exception.StockInsuficienteException;

/**
 * Coração do negócio: criar/pagar, cancelar e mudar o estado das encomendas.
 *
 * <p>Cada método público corre numa transação JTA gerida pelo contentor (REQUIRED por omissão).
 * Se for lançada uma {@code NegocioException} (anotada com {@code rollback = true})
 * <strong>nada</strong> fica gravado: nem o saldo descontado, nem o stock baixado, nem a encomenda.</p>
 *
 * <ul>
 *   <li>RN1 – só se encomenda se o saldo cobrir o total → {@link #pagar}</li>
 *   <li>RN2 – só se encomenda se houver stock; o stock desce ao pagar → {@link #pagar}</li>
 *   <li>RN3 – encomendas fecham 15 min antes do intervalo → {@link #pagar}</li>
 *   <li>RN4 – só se cancela em PAGA; saldo e stock repostos → {@link #cancelar}</li>
 *   <li>Editar – enquanto PAGA e antes do fecho do intervalo; acerta saldo e stock → {@link #editar}</li>
 *   <li>RN5 – no fim do dia, PRONTA passa a ENTREGUE → {@link #fecharDia} (chamado pelo timer)</li>
 * </ul>
 */
@Stateless
@DeclareRoles({Papeis.ALUNO, Papeis.FUNCIONARIO, Papeis.GESTOR})
public class EncomendaService {

    private static final Logger LOG = Logger.getLogger(EncomendaService.class.getName());

    @PersistenceContext
    private EntityManager em;

    @Resource
    private SessionContext ctx;

    @Inject
    private Relogio relogio;

    @Inject
    private Event<EncomendaAlteradaEvent> eventos;

    @EJB
    private CozinhaProducer cozinha;

    /** Tópico de eventos das encomendas e fila de stock baixo (JMS). */
    @EJB
    private EventosProducer eventosJms;

    // ------------------------------------------------------------------ ALUNO

    /**
     * Cria e paga uma encomenda numa única transação (US02 + US03).
     *
     * <p>Ordem propositada: primeiro desconta o saldo e só depois baixa o stock produto a produto.
     * Se o stock falhar a meio, a exceção provoca rollback e o saldo volta ao valor original —
     * é a demonstração pedida no enunciado.</p>
     */
    @RolesAllowed(Papeis.ALUNO)
    public PagamentoDTO pagar(CriarEncomendaDTO pedido) {
        if (pedido == null || pedido.linhas() == null || pedido.linhas().isEmpty()) {
            throw new DadosInvalidosException("O carrinho está vazio.");
        }

        Aluno aluno = alunoAutenticado(LockModeType.PESSIMISTIC_WRITE);
        Intervalo intervalo = em.find(Intervalo.class, pedido.intervaloId());
        if (intervalo == null || !intervalo.isAtivo()) {
            throw new NaoEncontradoException("Intervalo", pedido.intervaloId());
        }

        // RN3 – prazo de encomenda
        if (!relogio.modoDemo() && !intervalo.aceitaEncomendas(relogio.horaAtual())) {
            throw new EncomendasFechadasException(intervalo.getNome(), intervalo.getHoraFechoEncomendas());
        }

        // Montar a encomenda (o preço unitário fica "congelado" em cada linha)
        Encomenda encomenda = new Encomenda(aluno, intervalo, relogio.agora());
        encomenda.setMetodoPagamento(pedido.metodo());
        for (LinhaPedidoDTO linha : pedido.linhas()) {
            Produto produto = em.find(Produto.class, linha.produtoId(), LockModeType.PESSIMISTIC_WRITE);
            if (produto == null) {
                throw new NaoEncontradoException("Produto", linha.produtoId());
            }
            if (!produto.isAtivo()) {
                throw new DadosInvalidosException("O produto \"" + produto.getNome() + "\" já não está à venda.");
            }
            if (linha.quantidade() < 1) {
                throw new DadosInvalidosException("Quantidade inválida para \"" + produto.getNome() + "\".");
            }
            encomenda.adicionarLinha(new LinhaEncomenda(produto, linha.quantidade()));
        }

        // RN1 – saldo (só quando se paga com o cartão de estudante; MB WAY, PayPal e cartão bancário são simulados)
        BigDecimal total = encomenda.getTotal();
        if (pedido.metodo().usaSaldo()) {
            if (!aluno.temSaldoPara(total)) {
                throw new SaldoInsuficienteException(aluno.getSaldo(), total);
            }
            aluno.debitar(total);
        }

        // RN2 – stock (desce ao pagar). Uma falha aqui desfaz também o débito acima.
        for (LinhaEncomenda linha : encomenda.getLinhas()) {
            Produto produto = linha.getProduto();
            if (!produto.temStock(linha.getQuantidade())) {
                throw new StockInsuficienteException(produto.getNome(), produto.getStock());
            }
            int stockAntes = produto.getStock();
            produto.baixarStock(linha.getQuantidade());
            eventosJms.verificarStock(produto, stockAntes);
        }

        em.persist(encomenda);
        em.flush(); // obtém o id antes de enviar para a fila

        // Etapa 8 – envia para a fila da cozinha (JMS). A mensagem só é entregue se a transação fizer commit.
        cozinha.enviar(encomenda.getId(), atrasoAteFecho(encomenda));
        eventosJms.encomenda("CRIADA", encomenda, null);
        eventos.fire(new EncomendaAlteradaEvent(encomenda.getId(), aluno.getEmail(), encomenda.getEstado()));

        LOG.info(() -> "Encomenda #" + encomenda.getId() + " paga por " + aluno.getEmail() + " (" + total + " €, "
                + encomenda.getMetodoPagamento().getNome() + ")");
        return new PagamentoDTO(EncomendaDTO.from(encomenda), aluno.getSaldo());
    }

    /** "Os meus pedidos" – o aluno só vê as suas encomendas. */
    @RolesAllowed(Papeis.ALUNO)
    public List<EncomendaDTO> minhas() {
        return em.createNamedQuery(Encomenda.DO_ALUNO, Encomenda.class)
                .setParameter("email", utilizador())
                .getResultList().stream()
                .map(EncomendaDTO::from)
                .toList();
    }

    /**
     * Editar um pedido (CRUD – update): o aluno muda as quantidades, tira ou junta produtos e/ou muda o intervalo.
     *
     * <p>Só enquanto o pedido está PAGA e antes de fecharem as encomendas do intervalo (RN3), para o bar e para
     * o intervalo novo. Repõe o stock antigo, baixa o novo (RN2) e acerta a diferença no saldo (RN1): paga mais
     * se o pedido ficou mais caro, recebe a diferença se ficou mais barato. Qualquer falha desfaz tudo.</p>
     */
    @RolesAllowed(Papeis.ALUNO)
    public PagamentoDTO editar(Long id, EditarEncomendaDTO pedido) {
        if (pedido == null || pedido.linhas() == null || pedido.linhas().isEmpty()) {
            throw new DadosInvalidosException("O pedido tem de ter pelo menos um produto. Para o tirar todo, elimina o pedido.");
        }
        Encomenda encomenda = encontrar(id, LockModeType.PESSIMISTIC_WRITE);
        verificarDono(encomenda);
        if (encomenda.getEstado() != EstadoEncomenda.PAGA) {
            throw new EstadoInvalidoException("Este pedido já está " + encomenda.getEstado().name().toLowerCase().replace('_', ' ')
                    + " e já não pode ser alterado.");
        }
        Aluno aluno = encomenda.getAluno();
        em.lock(aluno, LockModeType.PESSIMISTIC_WRITE);

        Intervalo atual = encomenda.getIntervalo();
        Intervalo novo = em.find(Intervalo.class, pedido.intervaloId());
        if (novo == null || !novo.isAtivo()) {
            throw new NaoEncontradoException("Intervalo", pedido.intervaloId());
        }
        if (!relogio.modoDemo()) {
            if (!atual.aceitaEncomendas(relogio.horaAtual())) {
                throw new EncomendasFechadasException(atual.getNome(), atual.getHoraFechoEncomendas());
            }
            if (!novo.aceitaEncomendas(relogio.horaAtual())) {
                throw new EncomendasFechadasException(novo.getNome(), novo.getHoraFechoEncomendas());
            }
        }

        // 1) devolver o stock do pedido como estava
        List<Long> antes = new ArrayList<>();
        for (LinhaEncomenda linha : encomenda.getLinhas()) {
            Produto produto = linha.getProduto();
            em.lock(produto, LockModeType.PESSIMISTIC_WRITE);
            produto.reporStock(linha.getQuantidade());
            antes.add(produto.getId());
        }

        // 2) montar as linhas novas
        List<LinhaEncomenda> novas = new ArrayList<>();
        for (LinhaPedidoDTO linha : pedido.linhas()) {
            Produto produto = em.find(Produto.class, linha.produtoId(), LockModeType.PESSIMISTIC_WRITE);
            if (produto == null) {
                throw new NaoEncontradoException("Produto", linha.produtoId());
            }
            if (!produto.isAtivo() && !antes.contains(produto.getId())) {
                throw new DadosInvalidosException("O produto \"" + produto.getNome() + "\" já não está à venda.");
            }
            if (linha.quantidade() < 1) {
                throw new DadosInvalidosException("Quantidade inválida para \"" + produto.getNome() + "\".");
            }
            if (novas.stream().anyMatch(l -> l.getProduto().getId().equals(produto.getId()))) {
                throw new DadosInvalidosException("O produto \"" + produto.getNome() + "\" aparece repetido.");
            }
            novas.add(new LinhaEncomenda(produto, linha.quantidade()));
        }

        // 3) RN2 – stock para o pedido novo
        for (LinhaEncomenda linha : novas) {
            Produto produto = linha.getProduto();
            if (!produto.temStock(linha.getQuantidade())) {
                throw new StockInsuficienteException(produto.getNome(), produto.getStock());
            }
            int stockAntes = produto.getStock();
            produto.baixarStock(linha.getQuantidade());
            eventosJms.verificarStock(produto, stockAntes);
        }

        BigDecimal totalAntigo = encomenda.getTotal();
        encomenda.substituirLinhas(novas);
        boolean mudouIntervalo = !novo.getId().equals(atual.getId());
        if (mudouIntervalo) {
            encomenda.mudarIntervalo(novo);
        }

        // 4) RN1 – acertar a diferença no saldo (os outros métodos de pagamento são simulados)
        BigDecimal diferenca = encomenda.getTotal().subtract(totalAntigo);
        if (encomenda.getMetodoPagamento().usaSaldo()) {
            if (diferenca.signum() > 0) {
                if (!aluno.temSaldoPara(diferenca)) {
                    throw new SaldoInsuficienteException(aluno.getSaldo(), diferenca);
                }
                aluno.debitar(diferenca);
            } else if (diferenca.signum() < 0) {
                aluno.creditar(diferenca.negate());
            }
        }
        em.flush();

        if (mudouIntervalo) {
            cozinha.enviar(id, atrasoAteFecho(encomenda));   // a cozinha passa a pegar nele no fecho do intervalo novo
        }
        eventosJms.encomenda("EDITADA", encomenda, "Diferença " + diferenca + " €" + (mudouIntervalo ? ", passou para " + novo.getNome() : ""));
        eventos.fire(new EncomendaAlteradaEvent(id, aluno.getEmail(), encomenda.getEstado()));
        LOG.info(() -> "Encomenda #" + id + " editada por " + aluno.getEmail() + " (diferença " + diferenca + " €)");
        return new PagamentoDTO(EncomendaDTO.from(encomenda), aluno.getSaldo());
    }

    /** RN4 – cancelar enquanto PAGA; repõe saldo e stock. Um aluno só cancela as suas. */
    @RolesAllowed(Papeis.ALUNO)
    public EncomendaDTO cancelar(Long id) {
        Encomenda encomenda = encontrar(id, LockModeType.PESSIMISTIC_WRITE);
        verificarDono(encomenda);

        if (!encomenda.getEstado().podeCancelar()) {
            throw new EstadoInvalidoException(
                    "Só é possível cancelar encomendas no estado PAGA (estado atual: " + encomenda.getEstado() + ").");
        }
        encomenda.mudarEstado(EstadoEncomenda.CANCELADA);
        if (encomenda.getMetodoPagamento().usaSaldo()) {
            encomenda.getAluno().creditar(encomenda.getTotal());   // o reembolso dos outros métodos é simulado
        }
        for (LinhaEncomenda linha : encomenda.getLinhas()) {
            linha.getProduto().reporStock(linha.getQuantidade());
        }

        eventosJms.encomenda("CANCELADA", encomenda, null);
        eventos.fire(new EncomendaAlteradaEvent(id, encomenda.getAluno().getEmail(), EstadoEncomenda.CANCELADA));
        LOG.info(() -> "Encomenda #" + id + " cancelada; repostos " + encomenda.getTotal() + " €");
        return EncomendaDTO.from(encomenda);
    }

    // ------------------------------------------------------- TODOS / BALCÃO

    /** Detalhe de uma encomenda: o aluno dono ou alguém do bar. */
    @RolesAllowed({Papeis.ALUNO, Papeis.FUNCIONARIO, Papeis.GESTOR})
    public EncomendaDTO obter(Long id) {
        Encomenda encomenda = encontrar(id, LockModeType.NONE);
        verificarDono(encomenda);
        return EncomendaDTO.from(encomenda);
    }

    /** US05 – fila do balcão: encomendas ativas do dia, por intervalo e por ordem de chegada. */
    @RolesAllowed({Papeis.FUNCIONARIO, Papeis.GESTOR})
    public List<EncomendaDTO> fila(LocalDate dia, Long intervaloId) {
        LocalDate data = dia != null ? dia : relogio.hoje();
        return em.createNamedQuery(Encomenda.FILA, Encomenda.class)
                .setParameter("inicio", data.atStartOfDay())
                .setParameter("fim", data.plusDays(1).atStartOfDay())
                .setParameter("estados", EstadoEncomenda.ATIVOS)
                .getResultList().stream()
                .filter(e -> intervaloId == null || intervaloId.equals(e.getIntervalo().getId()))
                .sorted(Comparator.comparing((Encomenda e) -> e.getIntervalo().getHoraInicio())
                        .thenComparing(Encomenda::getDataHora))
                .map(EncomendaDTO::from)
                .toList();
    }

    /**
     * Histórico do balcão: todas as encomendas de um dia (também as entregues e as canceladas),
     * da mais recente para a mais antiga.
     */
    @RolesAllowed({Papeis.FUNCIONARIO, Papeis.GESTOR})
    public List<EncomendaDTO> historico(LocalDate dia) {
        LocalDate data = dia != null ? dia : relogio.hoje();
        return em.createNamedQuery(Encomenda.FILA, Encomenda.class)
                .setParameter("inicio", data.atStartOfDay())
                .setParameter("fim", data.plusDays(1).atStartOfDay())
                .setParameter("estados", java.util.EnumSet.allOf(EstadoEncomenda.class))
                .getResultList().stream()
                .sorted(Comparator.comparing(Encomenda::getDataHora).reversed())
                .map(EncomendaDTO::from)
                .toList();
    }

    /** Funcionário muda o estado (EM_PREPARACAO → PRONTA → ENTREGUE). */
    @RolesAllowed({Papeis.FUNCIONARIO, Papeis.GESTOR})
    public EncomendaDTO mudarEstado(Long id, EstadoEncomenda novo) {
        if (novo == EstadoEncomenda.CANCELADA) {
            throw new EstadoInvalidoException("O cancelamento é feito pelo aluno (RN4).");
        }
        Encomenda encomenda = encontrar(id, LockModeType.PESSIMISTIC_WRITE);
        aplicarEstado(encomenda, novo);
        return EncomendaDTO.from(encomenda);
    }

    // -------------------------------------------------------------- SISTEMA

    /**
     * Chamado pelo MDB da cozinha (etapa 8): PAGA → EM_PREPARACAO.
     * Se entretanto o aluno cancelou, não faz nada.
     */
    @PermitAll
    public void iniciarPreparacao(Long id) {
        Encomenda encomenda = em.find(Encomenda.class, id, LockModeType.PESSIMISTIC_WRITE);
        if (encomenda == null || encomenda.getEstado() != EstadoEncomenda.PAGA) {
            LOG.info(() -> "Cozinha: encomenda #" + id + " ignorada (inexistente ou já não está PAGA)");
            return;
        }
        if (atrasoAteFecho(encomenda) > 1_000) {
            // mensagem antiga de um pedido que mudou para um intervalo mais tarde: chega outra no fecho certo
            LOG.info(() -> "Cozinha: encomenda #" + id + " ainda aceita alterações; fica para o fecho do intervalo");
            return;
        }
        aplicarEstado(encomenda, EstadoEncomenda.EM_PREPARACAO);
        LOG.info(() -> "Cozinha: encomenda #" + id + " → EM_PREPARACAO");
    }

    /**
     * RN5 – fecho do dia: encomendas PRONTA não levantadas passam a ENTREGUE, com registo.
     *
     * @return número de encomendas fechadas automaticamente
     */
    @PermitAll
    public int fecharDia(LocalDate dia) {
        List<Encomenda> prontas = em.createNamedQuery(Encomenda.PRONTAS_ATE, Encomenda.class)
                .setParameter("estado", EstadoEncomenda.PRONTA)
                .setParameter("limite", dia.plusDays(1).atStartOfDay())
                .getResultList();

        for (Encomenda e : prontas) {
            e.marcarEntregaAutomatica();
            eventosJms.encomenda("ENTREGUE_AUTOMATICA", e, "Não foi levantada: fecho do dia");
            LOG.warning(() -> "Fecho do dia: encomenda #" + e.getId() + " de " + e.getAluno().getNome()
                    + " não foi levantada → ENTREGUE (registo automático)");
            eventos.fire(new EncomendaAlteradaEvent(e.getId(), e.getAluno().getEmail(), EstadoEncomenda.ENTREGUE));
        }
        LOG.info(() -> "Fecho do dia " + dia + ": " + prontas.size() + " encomenda(s) fechadas automaticamente");
        return prontas.size();
    }

    // ------------------------------------------------------------- auxiliares

    private void aplicarEstado(Encomenda encomenda, EstadoEncomenda novo) {
        if (!encomenda.getEstado().podeMudarPara(novo)) {
            throw new EstadoInvalidoException(
                    "Não é possível passar de " + encomenda.getEstado() + " para " + novo + ".");
        }
        encomenda.mudarEstado(novo);
        eventosJms.encomenda(novo.name(), encomenda, null);
        eventos.fire(new EncomendaAlteradaEvent(encomenda.getId(), encomenda.getAluno().getEmail(), novo));
    }

    /**
     * Quanto falta para fecharem as encomendas do intervalo deste pedido (em ms). Até lá o aluno pode
     * editar ou cancelar; depois a cozinha começa a preparar. No modo demonstração é sempre 0.
     */
    private long atrasoAteFecho(Encomenda encomenda) {
        if (relogio.modoDemo()) {
            return 0;
        }
        LocalDateTime fecho = encomenda.getDataHora().toLocalDate().atTime(encomenda.getIntervalo().getHoraFechoEncomendas());
        return Math.max(0, Duration.between(relogio.agora(), fecho).toMillis());
    }

    private Encomenda encontrar(Long id, LockModeType lock) {
        Encomenda encomenda = em.find(Encomenda.class, id, lock);
        if (encomenda == null) {
            throw new NaoEncontradoException("Encomenda", id);
        }
        return encomenda;
    }

    /** Segurança (etapa 10): um aluno só acede às suas encomendas. */
    private void verificarDono(Encomenda encomenda) {
        boolean staff = ctx.isCallerInRole(Papeis.FUNCIONARIO) || ctx.isCallerInRole(Papeis.GESTOR);
        if (!staff && !encomenda.getAluno().getEmail().equalsIgnoreCase(utilizador())) {
            throw new AcessoNegadoException("Esta encomenda não te pertence.");
        }
    }

    private Aluno alunoAutenticado(LockModeType lock) {
        List<Aluno> resultado = em.createNamedQuery(Aluno.POR_EMAIL, Aluno.class)
                .setParameter("email", utilizador())
                .setLockMode(lock)
                .getResultList();
        if (resultado.isEmpty()) {
            throw new NaoEncontradoException("Aluno", utilizador());
        }
        return resultado.get(0);
    }

    private String utilizador() {
        return ctx.getCallerPrincipal().getName();
    }
}
