package pt.escola.barescola.seguranca;

import java.io.StringReader;
import java.math.BigInteger;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.RSAPublicKeySpec;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.logging.Logger;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.json.Json;
import jakarta.json.JsonObject;
import jakarta.json.JsonValue;

/**
 * Verifica o "ID token" (JWT) que o botão "Continuar com Google" devolve.
 *
 * <p>Sem bibliotecas extra: confirma a assinatura RS256 com as chaves públicas do Google (JWKS),
 * o emissor, o público (tem de ser o nosso Client ID), a validade e se o email está verificado.
 * O Client ID vem da propriedade de sistema {@code barescola.google.clientId}
 * ou da variável de ambiente {@code BARESCOLA_GOOGLE_CLIENT_ID}.</p>
 */
@ApplicationScoped
public class VerificadorGoogle {

    private static final Logger LOG = Logger.getLogger(VerificadorGoogle.class.getName());
    private static final URI CHAVES = URI.create("https://www.googleapis.com/oauth2/v3/certs");
    private static final Set<String> EMISSORES = Set.of("accounts.google.com", "https://accounts.google.com");
    private static final Duration CACHE = Duration.ofHours(1);

    /** Pessoa autenticada pelo Google. */
    public record ContaGoogle(String email, String nome) {
    }

    /** O token não é válido (assinatura, prazo, destinatário…). */
    public static class TokenInvalido extends Exception {
        private static final long serialVersionUID = 1L;

        public TokenInvalido(String motivo) {
            super(motivo);
        }
    }

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private final Map<String, PublicKey> chaves = new ConcurrentHashMap<>();
    private volatile Instant chavesLidasEm = Instant.EPOCH;

    public String clientId() {
        String id = System.getProperty("barescola.google.clientId", System.getenv("BARESCOLA_GOOGLE_CLIENT_ID"));
        return id == null ? "" : id.trim();
    }

    public boolean configurado() {
        return !clientId().isEmpty();
    }

    public ContaGoogle verificar(String jwt) throws TokenInvalido {
        if (!configurado()) {
            throw new TokenInvalido("Entrar com Google não está configurado (falta o Client ID).");
        }
        String[] partes = jwt == null ? new String[0] : jwt.split("\\.");
        if (partes.length != 3) {
            throw new TokenInvalido("Formato de token inválido");
        }
        JsonObject cabecalho = json(partes[0]);
        JsonObject dados = json(partes[1]);
        if (!"RS256".equals(cabecalho.getString("alg", ""))) {
            throw new TokenInvalido("Algoritmo não suportado");
        }

        // 1. assinatura
        PublicKey chave = chave(cabecalho.getString("kid", ""));
        try {
            Signature s = Signature.getInstance("SHA256withRSA");
            s.initVerify(chave);
            s.update((partes[0] + "." + partes[1]).getBytes(StandardCharsets.US_ASCII));
            if (!s.verify(Base64.getUrlDecoder().decode(partes[2]))) {
                throw new TokenInvalido("Assinatura inválida");
            }
        } catch (TokenInvalido e) {
            throw e;
        } catch (Exception e) {
            throw new TokenInvalido("Não foi possível verificar a assinatura");
        }

        // 2. emissor, destinatário e prazo
        if (!EMISSORES.contains(dados.getString("iss", ""))) {
            throw new TokenInvalido("Emissor desconhecido");
        }
        if (!audienciaContem(dados, clientId())) {
            throw new TokenInvalido("O token não é para esta aplicação");
        }
        long agora = Instant.now().getEpochSecond();
        if (dados.getJsonNumber("exp") == null || dados.getJsonNumber("exp").longValue() < agora - 60) {
            throw new TokenInvalido("Token expirado");
        }

        // 3. email verificado
        String email = dados.getString("email", "").trim().toLowerCase();
        boolean verificado = dados.containsKey("email_verified")
                && (dados.get("email_verified") == JsonValue.TRUE
                    || "true".equals(dados.get("email_verified").toString().replace("\"", "")));
        if (email.isEmpty() || !verificado) {
            throw new TokenInvalido("O email da conta Google não está verificado");
        }
        return new ContaGoogle(email, dados.getString("name", ""));
    }

    private static boolean audienciaContem(JsonObject dados, String clientId) {
        JsonValue aud = dados.get("aud");
        if (aud == null) {
            return false;
        }
        if (aud.getValueType() == JsonValue.ValueType.ARRAY) {
            return aud.asJsonArray().stream().anyMatch(v -> v.toString().replace("\"", "").equals(clientId));
        }
        return dados.getString("aud", "").equals(clientId);
    }

    private PublicKey chave(String kid) throws TokenInvalido {
        if (Instant.now().isAfter(chavesLidasEm.plus(CACHE)) || !chaves.containsKey(kid)) {
            lerChaves();
        }
        PublicKey k = chaves.get(kid);
        if (k == null) {
            throw new TokenInvalido("Chave do Google desconhecida");
        }
        return k;
    }

    private synchronized void lerChaves() throws TokenInvalido {
        try {
            HttpResponse<String> r = http.send(HttpRequest.newBuilder(CHAVES).timeout(Duration.ofSeconds(8)).GET().build(),
                    HttpResponse.BodyHandlers.ofString());
            if (r.statusCode() != 200) {
                throw new TokenInvalido("Google respondeu " + r.statusCode() + " ao pedir as chaves");
            }
            JsonObject jwks = Json.createReader(new StringReader(r.body())).readObject();
            KeyFactory fabrica = KeyFactory.getInstance("RSA");
            chaves.clear();
            for (JsonValue v : jwks.getJsonArray("keys")) {
                JsonObject k = v.asJsonObject();
                BigInteger n = new BigInteger(1, Base64.getUrlDecoder().decode(k.getString("n")));
                BigInteger e = new BigInteger(1, Base64.getUrlDecoder().decode(k.getString("e")));
                chaves.put(k.getString("kid"), fabrica.generatePublic(new RSAPublicKeySpec(n, e)));
            }
            chavesLidasEm = Instant.now();
        } catch (TokenInvalido e) {
            throw e;
        } catch (Exception e) {
            LOG.warning(() -> "Não foi possível ler as chaves do Google: " + e);
            throw new TokenInvalido("Sem ligação ao Google para verificar o token");
        }
    }

    private static JsonObject json(String parteBase64) throws TokenInvalido {
        try {
            String texto = new String(Base64.getUrlDecoder().decode(parteBase64), StandardCharsets.UTF_8);
            return Json.createReader(new StringReader(texto)).readObject();
        } catch (Exception e) {
            throw new TokenInvalido("Token ilegível");
        }
    }
}
