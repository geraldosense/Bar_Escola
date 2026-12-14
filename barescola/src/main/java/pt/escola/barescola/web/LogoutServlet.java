package pt.escola.barescola.web;

import java.io.IOException;

import jakarta.servlet.ServletException;
import jakarta.ejb.EJB;
import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;

/** Termina a sessão (POST para evitar logout por links forjados). */
@WebServlet(name = "LogoutServlet", urlPatterns = "/logout")
public class LogoutServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;

    @EJB
    private pt.escola.barescola.service.AtividadeService atividade;

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException, ServletException {
        String quem = req.getRemoteUser();
        if (quem != null) {
            atividade.registar(pt.escola.barescola.model.RegistoAtividade.Categoria.SEGURANCA,
                    pt.escola.barescola.model.RegistoAtividade.Nivel.INFO, "LOGOUT", quem, "Saiu da aplicação", req.getRemoteAddr());
        }
        req.logout();
        HttpSession sessao = req.getSession(false);
        if (sessao != null) {
            sessao.invalidate();
        }
        resp.sendRedirect(req.getContextPath() + "/login.html");
    }
}
