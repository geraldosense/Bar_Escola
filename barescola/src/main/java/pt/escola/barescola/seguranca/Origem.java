package pt.escola.barescola.seguranca;

import java.net.URI;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Proteção CSRF por verificação de origem (recomendação OWASP): um pedido que altera dados
 * (POST, PUT, DELETE, PATCH) vindo de um browser traz o cabeçalho Origin (ou Referer);
 * se vier de outro site, é recusado. Clientes que não são browsers (SoapUI, Postman, curl)
 * não enviam estes cabeçalhos e são aceites – continuam a precisar de autenticação.
 */
public final class Origem {

    private Origem() { }

    public static boolean alteraDados(HttpServletRequest req) {
        return switch (req.getMethod().toUpperCase()) {
            case "POST", "PUT", "DELETE", "PATCH" -> true;
            default -> false;
        };
    }

    /** true se o pedido não vem de outro site. */
    public static boolean mesmaOrigem(HttpServletRequest req) {
        String origem = req.getHeader("Origin");
        if (origem == null || origem.isBlank()) {
            String referer = req.getHeader("Referer");
            if (referer == null || referer.isBlank()) {
                return true;               // não é um browser (ou o browser não indicou): decide a autenticação
            }
            origem = referer;
        }
        if ("null".equals(origem)) {
            return false;                  // documentos sandbox, file://, data:
        }
        try {
            URI u = URI.create(origem.trim());
            String host = req.getHeader("Host");
            if (u.getHost() == null || host == null) {
                return false;
            }
            String esperado = host.toLowerCase();
            String recebido = u.getHost().toLowerCase() + (u.getPort() == -1 ? "" : ":" + u.getPort());
            String recebidoSemPortaPadrao = u.getHost().toLowerCase();
            return esperado.equals(recebido) || esperado.equals(recebidoSemPortaPadrao) && u.getPort() == -1;
        } catch (IllegalArgumentException e) {
            return false;
        }
    }
}
