package pt.escola.barescola.seguranca;

import java.io.IOException;

import jakarta.inject.Inject;
import jakarta.json.Json;
import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * {@code GET /entrar/google} – diz à página de login se o Google está configurado e qual é o Client ID
 * (é público: aparece sempre no código da página do Google).
 * {@code POST /entrar/google} – depois de o {@link MecanismoEntrada} aceitar o token, segue para a app.
 */
@WebServlet(name = "GoogleServlet", urlPatterns = "/entrar/google")
public class GoogleServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;

    @Inject
    private VerificadorGoogle google;

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse res) throws IOException {
        res.setContentType("application/json;charset=UTF-8");
        res.setHeader("Cache-Control", "no-store");
        res.getWriter().write(Json.createObjectBuilder()
                .add("ativo", google.configurado())
                .add("clientId", google.clientId())
                .build().toString());
    }

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse res) throws IOException {
        if (req.getUserPrincipal() == null) {
            res.sendRedirect(req.getContextPath() + "/login.html?erro=google");
            return;
        }
        MecanismoEntrada.irParaDestino(req, res);
    }
}
