package pt.escola.barescola.seguranca;

import java.io.IOException;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Fim da entrada com email e palavra-passe: o {@link MecanismoEntrada} já autenticou o pedido,
 * aqui só se segue para a página que o utilizador queria (ou para /inicio).
 */
@WebServlet(name = "EntrarServlet", urlPatterns = "/j_security_check")
public class EntrarServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse res) throws IOException {
        if (req.getUserPrincipal() == null) {
            res.sendRedirect(req.getContextPath() + "/login.html?erro=1");
            return;
        }
        MecanismoEntrada.irParaDestino(req, res);
    }
}
