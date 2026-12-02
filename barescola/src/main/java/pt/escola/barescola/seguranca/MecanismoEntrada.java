package pt.escola.barescola.seguranca;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.logging.Logger;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.security.enterprise.AuthenticationStatus;
import jakarta.security.enterprise.authentication.mechanism.http.AutoApplySession;
import jakarta.security.enterprise.authentication.mechanism.http.HttpAuthenticationMechanism;
import jakarta.security.enterprise.authentication.mechanism.http.HttpMessageContext;
import jakarta.security.enterprise.credential.Password;
import jakarta.security.enterprise.credential.UsernamePasswordCredential;
import jakarta.security.enterprise.identitystore.CredentialValidationResult;
import jakarta.security.enterprise.identitystore.IdentityStoreHandler;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import pt.escola.barescola.model.EstadoPedidoConta;
import pt.escola.barescola.model.PedidoConta;

/**
 * Autenticação da aplicação (Jakarta Security), em vez do FORM do web.xml.
 *
 * <ul>
 *   <li>{@code POST /j_security_check} – email + palavra-passe (como antes);</li>
 *   <li>{@code POST /entrar/google} – "Continuar com Google": verifica o ID token e entra
 *       se o email do Google já tiver conta aprovada; senão leva ao pedido de conta;</li>
 *   <li>páginas protegidas sem sessão – guarda o destino e manda para o login.</li>
 * </ul>
 * A sessão fica guardada com {@link AutoApplySession}; os papéis vêm do ApplicationRealm do WildFly.
 */
@ApplicationScoped
@AutoApplySession
public class MecanismoEntrada implements HttpAuthenticationMechanism {

    private static final Logger LOG = Logger.getLogger(MecanismoEntrada.class.getName());
    public static final String DESTINO = "barescola.destino";

    @Inject
    private IdentityStoreHandler lojas;

    @Inject
    private VerificadorGoogle google;

    @PersistenceContext
    private EntityManager em;

    @Override
    public AuthenticationStatus validateRequest(HttpServletRequest req, HttpServletResponse res, HttpMessageContext ctx) {
        String base = req.getContextPath();
        String caminho = req.getRequestURI().substring(base.length());
        boolean post = "POST".equalsIgnoreCase(req.getMethod());

        // 1. Email + palavra-passe
        if (post && "/j_security_check".equals(caminho)) {
            String email = req.getParameter("j_username");
            String senha = req.getParameter("j_password");
            if (email == null || senha == null || email.isBlank() || senha.isEmpty()) {
                return ctx.redirect(base + "/login.html?erro=1");
            }
            CredentialValidationResult r = lojas.validate(
                    new UsernamePasswordCredential(email.trim(), new Password(senha)));
            if (r.getStatus() == CredentialValidationResult.Status.VALID) {
                return ctx.notifyContainerAboutLogin(r);
            }
            return ctx.redirect(base + "/login.html?erro=1&email=" + url(email.trim()));
        }

        // 2. Continuar com Google
        if (post && "/entrar/google".equals(caminho)) {
            try {
                VerificadorGoogle.ContaGoogle conta = google.verificar(req.getParameter("credential"));
                if (LojaContas.hashDe(conta.email()).isPresent()) {
                    LOG.info(() -> "Entrada com Google: " + conta.email());
                    return ctx.notifyContainerAboutLogin(new CredentialValidationResult(conta.email()));
                }
                if (temPedidoPendente(conta.email())) {
                    return ctx.redirect(base + "/login.html?google=pendente&email=" + url(conta.email()));
                }
                // Email do Google sem conta: pede a conta com o nome e o email já preenchidos
                return ctx.redirect(base + "/registo.html?google=1&email=" + url(conta.email())
                        + "&nome=" + url(conta.nome()));
            } catch (VerificadorGoogle.TokenInvalido e) {
                LOG.warning(() -> "Google recusado: " + e.getMessage());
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

    @Override
    public void cleanSubject(HttpServletRequest req, HttpServletResponse res, HttpMessageContext ctx) {
        HttpAuthenticationMechanism.super.cleanSubject(req, res, ctx);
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
