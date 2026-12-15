package pt.escola.barescola.seguranca;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.Optional;
import java.util.logging.Logger;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.security.enterprise.AuthenticationStatus;
import jakarta.security.enterprise.authentication.mechanism.http.HttpAuthenticationMechanism;
import jakarta.security.enterprise.authentication.mechanism.http.HttpMessageContext;
import jakarta.security.enterprise.credential.Password;
import jakarta.security.enterprise.credential.UsernamePasswordCredential;
import jakarta.security.enterprise.identitystore.CredentialValidationResult;
import jakarta.security.enterprise.identitystore.IdentityStoreHandler;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import pt.escola.barescola.model.EstadoPedidoConta;
import pt.escola.barescola.model.PedidoConta;
import pt.escola.barescola.model.RegistoAtividade.Categoria;
import pt.escola.barescola.model.RegistoAtividade.Nivel;
import pt.escola.barescola.service.AtividadeService;

/**
 * Autenticação da aplicação (Jakarta Security), em vez do FORM do web.xml.
 *
 * <ul>
 *   <li>{@code POST /j_security_check} – email + palavra-passe;</li>
 *   <li>{@code POST /entrar/google} – "Continuar com Google": verifica o ID token e entra
 *       se o email do Google já tiver conta aprovada; senão leva ao pedido de conta;</li>
 *   <li>{@code /SecretariaWS} (SOAP) – HTTP Basic, para programas da secretaria;</li>
 *   <li>páginas protegidas sem sessão – guarda o destino e manda para o login.</li>
 * </ul>
 *
 * <p>Segurança: bloqueio por tentativas falhadas ({@link ProtecaoForcaBruta}), verificação da origem
 * do formulário (CSRF no login), nova sessão a cada entrada (contra session fixation) e registo de
 * todas as entradas, falhas e bloqueios na auditoria.</p>
 * A sessão é guardada por este mecanismo (atributo {@link #UTILIZADOR}); uma nova entrada substitui sempre a
 * anterior, mesmo sem sair primeiro. Os papéis vêm do ApplicationRealm do WildFly.
 */
@ApplicationScoped
public class MecanismoEntrada implements HttpAuthenticationMechanism {

    private static final Logger LOG = Logger.getLogger(MecanismoEntrada.class.getName());
    public static final String DESTINO = "barescola.destino";
    /** Atributo da sessão com o utilizador autenticado. */
    public static final String UTILIZADOR = "barescola.utilizador";
    private static final String SOAP_PROTEGIDO = "/SecretariaWS";

    @Inject
    private IdentityStoreHandler lojas;

    @Inject
    private VerificadorGoogle google;

    @Inject
    private ProtecaoForcaBruta protecao;

    @Inject
    private AtividadeService atividade;

    @PersistenceContext
    private EntityManager em;

    @Override
    public AuthenticationStatus validateRequest(HttpServletRequest req, HttpServletResponse res, HttpMessageContext ctx) {
        String base = req.getContextPath();
        String caminho = req.getRequestURI().substring(base.length());
        boolean post = "POST".equalsIgnoreCase(req.getMethod());
        String ip = req.getRemoteAddr();

        // 0. Serviço SOAP protegido: HTTP Basic
        if (caminho.startsWith(SOAP_PROTEGIDO)) {
            return basic(req, res, ctx, ip);
        }

        // Sessão já autenticada: continua com o mesmo utilizador, exceto quando é uma nova entrada
        boolean entrada = post && ("/j_security_check".equals(caminho) || "/entrar/google".equals(caminho));
        HttpSession sessao = req.getSession(false);
        if (sessao != null && sessao.getAttribute(UTILIZADOR) instanceof String nome) {
            if (!entrada) {
                return ctx.notifyContainerAboutLogin(new CredentialValidationResult(nome));
            }
            sessao.removeAttribute(UTILIZADOR);   // entrar com outra conta substitui a sessão anterior
        }

        // 1. Email + palavra-passe
        if (post && "/j_security_check".equals(caminho)) {
            String email = req.getParameter("j_username");
            String senha = req.getParameter("j_password");
            if (!Origem.mesmaOrigem(req)) {
                registar(Nivel.ALERTA, "LOGIN_OUTRO_SITE", email, "Formulário de entrada enviado a partir de outro site", ip);
                return ctx.redirect(base + "/login.html?erro=1");
            }
            if (email == null || senha == null || email.isBlank() || senha.isEmpty()) {
                return ctx.redirect(base + "/login.html?erro=1");
            }
            email = email.trim();
            Optional<Duration> bloqueio = protecao.bloqueio(email, ip);
            if (bloqueio.isPresent()) {
                registar(Nivel.AVISO, "LOGIN_BLOQUEADO", email, "Tentativa durante o bloqueio", ip);
                return ctx.redirect(base + "/login.html?erro=bloqueado&min=" + minutos(bloqueio.get()) + "&email=" + url(email));
            }
            CredentialValidationResult r = lojas.validate(new UsernamePasswordCredential(email, new Password(senha)));
            if (r.getStatus() == CredentialValidationResult.Status.VALID) {
                protecao.entrou(email);
                registar(Nivel.INFO, "LOGIN_OK", email, "Entrada com palavra-passe", ip);
                return entrar(req, ctx, r);
            }
            int restam = protecao.falhou(email, ip);
            if (restam == 0) {
                registar(Nivel.ALERTA, "CONTA_BLOQUEADA", email,
                        ProtecaoForcaBruta.MAX_POR_CONTA + " palavras-passe erradas: bloqueada durante "
                                + ProtecaoForcaBruta.BLOQUEIO.toMinutes() + " minutos", ip);
                return ctx.redirect(base + "/login.html?erro=bloqueado&min=" + ProtecaoForcaBruta.BLOQUEIO.toMinutes()
                        + "&email=" + url(email));
            }
            registar(Nivel.AVISO, "LOGIN_FALHADO", email, "Email ou palavra-passe errados (restam " + restam + " tentativas)", ip);
            return ctx.redirect(base + "/login.html?erro=1&restam=" + restam + "&email=" + url(email));
        }

        // 2. Continuar com Google
        if (post && "/entrar/google".equals(caminho)) {
            if (!Origem.mesmaOrigem(req)) {
                registar(Nivel.ALERTA, "LOGIN_OUTRO_SITE", null, "Entrada com Google enviada a partir de outro site", ip);
                return ctx.redirect(base + "/login.html?erro=google");
            }
            try {
                VerificadorGoogle.ContaGoogle conta = google.verificar(req.getParameter("credential"));
                if (LojaContas.hashDe(conta.email()).isPresent()) {
                    registar(Nivel.INFO, "LOGIN_GOOGLE", conta.email(), "Entrada com conta Google", ip);
                    return entrar(req, ctx, new CredentialValidationResult(conta.email()));
                }
                if (temPedidoPendente(conta.email())) {
                    return ctx.redirect(base + "/login.html?google=pendente&email=" + url(conta.email()));
                }
                // Email do Google sem conta: pede a conta com o nome e o email já preenchidos
                return ctx.redirect(base + "/registo.html?google=1&email=" + url(conta.email())
                        + "&nome=" + url(conta.nome()));
            } catch (VerificadorGoogle.TokenInvalido e) {
                registar(Nivel.AVISO, "LOGIN_GOOGLE_RECUSADO", null, e.getMessage(), ip);
                return ctx.redirect(base + "/login.html?erro=google");
            }
        }

        // 3. Página protegida sem sessão: guarda o destino e vai para o login
        if (ctx.isProtected() && req.getUserPrincipal() == null) {
            if ("GET".equalsIgnoreCase(req.getMethod()) && !caminho.startsWith("/api/") && !caminho.startsWith("/ws/")) {
                String q = req.getQueryString();
                req.getSession(true).setAttribute(DESTINO, caminho + (q == null ? "" : "?" + q));
            }
            return ctx.redirect(base + "/login.html");
        }
        return ctx.doNothing();
    }

    /** HTTP Basic para o SOAP da secretaria (com o mesmo bloqueio por tentativas). */
    private AuthenticationStatus basic(HttpServletRequest req, HttpServletResponse res, HttpMessageContext ctx, String ip) {
        String cabecalho = req.getHeader("Authorization");
        if (cabecalho == null || !cabecalho.regionMatches(true, 0, "Basic ", 0, 6)) {
            if (!ctx.isProtected()) {
                return ctx.doNothing();
            }
            res.setHeader("WWW-Authenticate", "Basic realm=\"BarEscola SOAP\", charset=\"UTF-8\"");
            return ctx.responseUnauthorized();
        }
        String utilizador = "";
        String senha = "";
        try {
            String par = new String(Base64.getDecoder().decode(cabecalho.substring(6).trim()), StandardCharsets.UTF_8);
            int i = par.indexOf(':');
            if (i > 0) {
                utilizador = par.substring(0, i).trim();
                senha = par.substring(i + 1);
            }
        } catch (IllegalArgumentException e) {
            // Base64 inválido: tratado como credenciais erradas
        }
        Optional<Duration> bloqueio = protecao.bloqueio(utilizador, ip);
        if (bloqueio.isPresent()) {
            res.setHeader("Retry-After", String.valueOf(Math.max(1, bloqueio.get().toSeconds())));
            registar(Nivel.AVISO, "SOAP_BLOQUEADO", utilizador, "Pedido SOAP durante o bloqueio", ip);
            res.setStatus(429);
            return AuthenticationStatus.SEND_FAILURE;
        }
        CredentialValidationResult r = utilizador.isEmpty() ? CredentialValidationResult.INVALID_RESULT
                : lojas.validate(new UsernamePasswordCredential(utilizador, new Password(senha)));
        if (r.getStatus() == CredentialValidationResult.Status.VALID) {
            protecao.entrou(utilizador);
            return ctx.notifyContainerAboutLogin(r);
        }
        int restam = protecao.falhou(utilizador, ip);
        registar(restam == 0 ? Nivel.ALERTA : Nivel.AVISO, restam == 0 ? "CONTA_BLOQUEADA" : "SOAP_LOGIN_FALHADO", utilizador,
                "Autenticação Basic recusada no SecretariaWS", ip);
        res.setHeader("WWW-Authenticate", "Basic realm=\"BarEscola SOAP\", charset=\"UTF-8\"");
        return ctx.responseUnauthorized();
    }

    @Override
    public void cleanSubject(HttpServletRequest req, HttpServletResponse res, HttpMessageContext ctx) {
        HttpAuthenticationMechanism.super.cleanSubject(req, res, ctx);
    }

    /**
     * Abre a sessão do utilizador. Contra session fixation, quem entra recebe sempre um identificador
     * de sessão novo; o destino guardado antes do login mantém-se.
     */
    private static AuthenticationStatus entrar(HttpServletRequest req, HttpMessageContext ctx, CredentialValidationResult r) {
        req.getSession(true);
        req.changeSessionId();
        req.getSession().setAttribute(UTILIZADOR, r.getCallerPrincipal().getName());
        return ctx.notifyContainerAboutLogin(r);
    }

    private void registar(Nivel nivel, String evento, String utilizador, String detalhe, String ip) {
        try {
            atividade.registar(Categoria.SEGURANCA, nivel, evento, utilizador, detalhe, ip);
        } catch (RuntimeException e) {
            LOG.warning(() -> "Não foi possível guardar o registo de segurança " + evento + ": " + e.getMessage());
        }
    }

    private static long minutos(Duration d) {
        return Math.max(1, (d.toSeconds() + 59) / 60);
    }

    private boolean temPedidoPendente(String email) {
        try {
            return !em.createNamedQuery(PedidoConta.PENDENTE_POR_EMAIL, PedidoConta.class)
                    .setParameter("pendente", EstadoPedidoConta.PENDENTE)
                    .setParameter("email", email)
                    .setMaxResults(1).getResultList().isEmpty();
        } catch (RuntimeException e) {
            return false;
        }
    }

    private static String url(String s) {
        return URLEncoder.encode(s == null ? "" : s, StandardCharsets.UTF_8);
    }

    /** Usado pelos servlets de entrada depois de a autenticação correr bem. */
    public static void irParaDestino(HttpServletRequest req, HttpServletResponse res) throws IOException {
        Object destino = req.getSession(true).getAttribute(DESTINO);
        req.getSession().removeAttribute(DESTINO);
        String d = destino instanceof String s && s.startsWith("/") && !s.startsWith("//") ? s : "/inicio";
        res.sendRedirect(req.getContextPath() + d);
    }
}
