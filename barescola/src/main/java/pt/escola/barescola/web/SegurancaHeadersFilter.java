package pt.escola.barescola.web;

import java.io.IOException;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.annotation.WebFilter;
import jakarta.servlet.http.HttpFilter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Etapa 10 – cabeçalhos HTTP de segurança em todas as respostas.
 * <ul>
 *   <li>Content-Security-Policy – só carrega scripts, estilos, imagens e ligações das origens indicadas
 *       (o próprio site, Google Fonts, Google Identity e as fotografias do Wikimedia); trava XSS;</li>
 *   <li>X-Frame-Options / frame-ancestors – a app não pode ser metida dentro de outro site (clickjacking);</li>
 *   <li>X-Content-Type-Options, Referrer-Policy, Permissions-Policy, Cross-Origin-Opener-Policy;</li>
 *   <li>Strict-Transport-Security quando a ligação é HTTPS; Cache-Control no-store na API.</li>
 * </ul>
 */
@WebFilter(filterName = "SegurancaHeadersFilter", urlPatterns = "/*")
public class SegurancaHeadersFilter extends HttpFilter {

    private static final long serialVersionUID = 1L;

    private static final String GOOGLE = "https://accounts.google.com/gsi/";

    @Override
    protected void doFilter(HttpServletRequest req, HttpServletResponse resp, FilterChain chain)
            throws IOException, ServletException {
        String uri = req.getRequestURI();
        resp.setHeader("X-Content-Type-Options", "nosniff");
        resp.setHeader("X-Frame-Options", "DENY");
        resp.setHeader("Referrer-Policy", "same-origin");
        resp.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
        resp.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");   // o popup do Google precisa
        if (req.isSecure()) {
            resp.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
        }
        if (uri.contains("/api/")) {
            resp.setHeader("Cache-Control", "no-store");
        }
        resp.setHeader("Content-Security-Policy", politica(req, uri.endsWith(".xhtml")));
        chain.doFilter(req, resp);
    }

    /** O backoffice (JSF) usa pequenos scripts inline nos botões; o resto da app não precisa. */
    private static String politica(HttpServletRequest req, boolean jsf) {
        String host = req.getHeader("Host") == null ? "" : req.getHeader("Host");
        String ws = req.isSecure() ? "wss://" + host : "ws://" + host;
        return "default-src 'self'; "
                + "script-src 'self' " + (jsf ? "'unsafe-inline' " : "") + GOOGLE + "client; "
                + "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com " + GOOGLE + "style; "
                + "font-src 'self' https://fonts.gstatic.com; "
                + "img-src 'self' data: https://thumb.wikimedia.org https://upload.wikimedia.org https://*.googleusercontent.com; "
                + "connect-src 'self' " + ws + " " + GOOGLE + "; "
                + "frame-src " + GOOGLE + "; "
                + "media-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
    }
}
