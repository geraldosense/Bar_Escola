package pt.escola.barescola.web;

import java.io.IOException;

import jakarta.ejb.EJB;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.annotation.WebFilter;
import jakarta.servlet.http.HttpFilter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import pt.escola.barescola.model.RegistoAtividade.Categoria;
import pt.escola.barescola.model.RegistoAtividade.Nivel;
import pt.escola.barescola.seguranca.Origem;
import pt.escola.barescola.service.AtividadeService;

/** Proteção CSRF: recusa pedidos que alteram dados vindos de outro site (ver {@link Origem}). */
@WebFilter(filterName = "OrigemFilter", urlPatterns = "/*")
public class OrigemFilter extends HttpFilter {

    private static final long serialVersionUID = 1L;

    @EJB
    private AtividadeService atividade;

    @Override
    protected void doFilter(HttpServletRequest req, HttpServletResponse resp, FilterChain chain)
            throws IOException, ServletException {
        if (Origem.alteraDados(req) && !Origem.mesmaOrigem(req)) {
            String origem = req.getHeader("Origin") != null ? req.getHeader("Origin") : req.getHeader("Referer");
            atividade.registar(Categoria.SEGURANCA, Nivel.ALERTA, "PEDIDO_OUTRO_SITE",
                    req.getRemoteUser(), req.getMethod() + " " + req.getRequestURI() + " vindo de " + origem, req.getRemoteAddr());
            resp.setStatus(HttpServletResponse.SC_FORBIDDEN);
            resp.setContentType("application/json;charset=UTF-8");
            resp.getWriter().write("{\"codigo\":\"ORIGEM_INVALIDA\",\"mensagem\":\"Pedido recusado: veio de outro site.\"}");
            return;
        }
        chain.doFilter(req, resp);
    }
}
