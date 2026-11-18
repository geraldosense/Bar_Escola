package pt.escola.barescola.service;

import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import java.util.logging.Logger;

import jakarta.annotation.Resource;
import jakarta.annotation.security.DeclareRoles;
import jakarta.annotation.security.PermitAll;
import jakarta.annotation.security.RolesAllowed;
import jakarta.ejb.SessionContext;
import jakarta.ejb.Stateless;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.PersistenceContext;
import pt.escola.barescola.config.Papeis;
import pt.escola.barescola.config.Relogio;
import pt.escola.barescola.dto.PedidoContaDTO;
import pt.escola.barescola.dto.RegistoDTO;
import pt.escola.barescola.model.Aluno;
import pt.escola.barescola.model.EstadoPedidoConta;
import pt.escola.barescola.model.PedidoConta;
import pt.escola.barescola.service.exception.DadosInvalidosException;
import pt.escola.barescola.service.exception.NaoEncontradoException;
import pt.escola.barescola.service.exception.NegocioException;

/**
 * Contas criadas pelos alunos, sujeitas a aprovação da direção.
 *
 * <ol>
 *   <li>O aluno preenche "Criar conta" → fica um {@link PedidoConta} PENDENTE (ainda não consegue entrar).</li>
 *   <li>A direção (conta admin, papel DIRECAO) aprova → é criado o aluno (saldo 0 €) e o login com papel ALUNO.</li>
 *   <li>Ou rejeita, com um motivo opcional → nada é criado.</li>
 * </ol>
 */
@Stateless
@DeclareRoles({Papeis.ALUNO, Papeis.FUNCIONARIO, Papeis.GESTOR, Papeis.DIRECAO})
public class RegistoService {

    private static final Logger LOG = Logger.getLogger(RegistoService.class.getName());

    @PersistenceContext
    private EntityManager em;

    @Inject
    private ContasServidor contas;

    @Inject
    private Relogio relogio;

    @Resource
    private SessionContext ctx;

    // ------------------------------------------------------------ público

    /** Regista o pedido de conta. A palavra-passe é logo transformada em hash e descartada. */
    @PermitAll
    public PedidoContaDTO pedirConta(RegistoDTO dados) {
        String email = dados.email().trim().toLowerCase(Locale.ROOT);
        String turma = dados.turma().replace(" ", "").toUpperCase(Locale.ROOT);
        validarPalavraPasse(dados.palavraPasse(), email);
        validarDisponivel(email, dados.numero());

        PedidoConta pedido = new PedidoConta(dados.nome().trim(), dados.numero(), turma, email,
                ContasServidor.hash(email, dados.palavraPasse()), relogio.agora());
        em.persist(pedido);
        LOG.info(() -> "Novo pedido de conta de " + email + " (nº " + dados.numero() + ") – aguarda aprovação");
        return PedidoContaDTO.from(pedido);
    }

    // ------------------------------------------------------------ direção

    @RolesAllowed(Papeis.DIRECAO)
    public List<PedidoContaDTO> pendentes() {
        return em.createNamedQuery(PedidoConta.POR_ESTADO, PedidoConta.class)
                .setParameter("estado", EstadoPedidoConta.PENDENTE)
                .getResultList().stream().map(PedidoContaDTO::from).toList();
    }

    @RolesAllowed(Papeis.DIRECAO)
    public List<PedidoContaDTO> historico(int maximo) {
        return em.createNamedQuery(PedidoConta.DECIDIDOS, PedidoConta.class)
                .setParameter("pendente", EstadoPedidoConta.PENDENTE)
                .setMaxResults(maximo)
                .getResultList().stream().map(PedidoContaDTO::from).toList();
    }

    @RolesAllowed(Papeis.DIRECAO)
    public long numeroPendentes() {
        return em.createNamedQuery(PedidoConta.CONTAR_POR_ESTADO, Long.class)
                .setParameter("estado", EstadoPedidoConta.PENDENTE)
                .getSingleResult();
    }

    /** Aprova: cria o aluno (saldo 0 €) e o login. Se o login falhar, a transação desfaz o aluno. */
    @RolesAllowed(Papeis.DIRECAO)
    public PedidoContaDTO aprovar(Long id) {
        PedidoConta pedido = pendente(id);
        if (alunoExiste(pedido.getEmail(), pedido.getNumero()) || contas.existe(pedido.getEmail())) {
            throw new NegocioException("CONTA_EXISTENTE", 409,
                    "Entretanto já foi criada uma conta com este email ou número de aluno. Rejeite o pedido.");
        }
        em.persist(new Aluno(pedido.getNumero(), pedido.getNome(), pedido.getTurma(), pedido.getEmail(),
                BigDecimal.ZERO));
        pedido.aprovar(utilizador(), relogio.agora());
        em.flush();
        contas.criarComHash(pedido.getEmail(), pedido.getHashSenha(), Papeis.ALUNO);
        LOG.info(() -> "Conta de " + pedido.getEmail() + " aprovada por " + utilizador());
        return PedidoContaDTO.from(pedido);
    }

    @RolesAllowed(Papeis.DIRECAO)
    public PedidoContaDTO rejeitar(Long id, String motivo) {
        PedidoConta pedido = pendente(id);
        String texto = motivo == null || motivo.isBlank() ? null : motivo.trim();
        pedido.rejeitar(utilizador(), relogio.agora(), texto);
        LOG.info(() -> "Conta de " + pedido.getEmail() + " rejeitada por " + utilizador());
        return PedidoContaDTO.from(pedido);
    }

    // ------------------------------------------------------------ auxiliares

    private PedidoConta pendente(Long id) {
        PedidoConta p = em.find(PedidoConta.class, id, LockModeType.PESSIMISTIC_WRITE);
        if (p == null) {
            throw new NaoEncontradoException("Pedido de conta", id);
        }
        if (p.getEstado() != EstadoPedidoConta.PENDENTE) {
            throw new NegocioException("PEDIDO_DECIDIDO", 409, "Este pedido já foi " +
                    (p.getEstado() == EstadoPedidoConta.APROVADO ? "aprovado" : "rejeitado") + ".");
        }
        return p;
    }

    private void validarDisponivel(String email, int numero) {
        boolean emailPendente = !em.createNamedQuery(PedidoConta.PENDENTE_POR_EMAIL, PedidoConta.class)
                .setParameter("pendente", EstadoPedidoConta.PENDENTE).setParameter("email", email)
                .getResultList().isEmpty();
        boolean numeroPendente = !em.createNamedQuery(PedidoConta.PENDENTE_POR_NUMERO, PedidoConta.class)
                .setParameter("pendente", EstadoPedidoConta.PENDENTE).setParameter("numero", numero)
                .getResultList().isEmpty();
        if (emailPendente || numeroPendente) {
            throw new NegocioException("PEDIDO_PENDENTE", 409,
                    "Já existe um pedido de conta à espera de aprovação para este email ou número de aluno.");
        }
        if (!em.createNamedQuery(Aluno.POR_EMAIL, Aluno.class).setParameter("email", email).getResultList().isEmpty()
                || contas.existe(email)) {
            throw new NegocioException("CONTA_EXISTENTE", 409, "Já existe uma conta com este email. Usa \"Entrar\".");
        }
        if (!em.createNamedQuery(Aluno.POR_NUMERO, Aluno.class).setParameter("numero", numero)
                .getResultList().isEmpty()) {
            throw new NegocioException("CONTA_EXISTENTE", 409,
                    "O número de aluno " + numero + " já tem conta. Se não foste tu, fala com o bar.");
        }
    }

    private boolean alunoExiste(String email, int numero) {
        return !em.createNamedQuery(Aluno.POR_EMAIL, Aluno.class).setParameter("email", email).getResultList().isEmpty()
                || !em.createNamedQuery(Aluno.POR_NUMERO, Aluno.class).setParameter("numero", numero)
                        .getResultList().isEmpty();
    }

    private static void validarPalavraPasse(String senha, String email) {
        boolean letra = senha.chars().anyMatch(Character::isLetter);
        boolean digito = senha.chars().anyMatch(Character::isDigit);
        if (!letra || !digito) {
            throw new DadosInvalidosException("A palavra-passe tem de ter letras e números.");
        }
        if (senha.toLowerCase(Locale.ROOT).contains(email.substring(0, email.indexOf('@')))) {
            throw new DadosInvalidosException("A palavra-passe não pode conter o teu email.");
        }
    }

    private String utilizador() {
        return ctx.getCallerPrincipal().getName();
    }
}
