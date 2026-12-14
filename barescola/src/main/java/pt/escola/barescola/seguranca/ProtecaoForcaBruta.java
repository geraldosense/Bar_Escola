package pt.escola.barescola.seguranca;

import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

import jakarta.enterprise.context.ApplicationScoped;

/**
 * Proteção contra ataques de força bruta à palavra-passe.
 * <ul>
 *   <li>por conta: 5 falhas em 15 minutos bloqueiam essa conta durante 15 minutos;</li>
 *   <li>por IP: 20 falhas em 15 minutos bloqueiam esse endereço (várias contas a partir do mesmo sítio).</li>
 * </ul>
 * Fica em memória: um reinício do servidor limpa os contadores (suficiente para o projeto).
 */
@ApplicationScoped
public class ProtecaoForcaBruta {

    public static final int MAX_POR_CONTA = 5;
    public static final int MAX_POR_IP = 20;
    public static final Duration JANELA = Duration.ofMinutes(15);
    public static final Duration BLOQUEIO = Duration.ofMinutes(15);

    private record Contagem(int falhas, Instant primeira, Instant bloqueadaAte) { }

    private final Map<String, Contagem> contagens = new ConcurrentHashMap<>();

    /** Quanto tempo falta de bloqueio para esta conta ou este IP (vazio = pode tentar). */
    public Optional<Duration> bloqueio(String conta, String ip) {
        Instant agora = Instant.now();
        return java.util.stream.Stream.of(chaveConta(conta), chaveIp(ip))
                .map(contagens::get)
                .filter(c -> c != null && c.bloqueadaAte() != null && c.bloqueadaAte().isAfter(agora))
                .map(c -> Duration.between(agora, c.bloqueadaAte()))
                .max(Duration::compareTo);
    }

    /**
     * Regista uma falha.
     * @return tentativas que ainda restam à conta antes de ser bloqueada (0 = acabou de ser bloqueada)
     */
    public int falhou(String conta, String ip) {
        int restamConta = contar(chaveConta(conta), MAX_POR_CONTA);
        contar(chaveIp(ip), MAX_POR_IP);
        return restamConta;
    }

    /** Entrada correta: limpa as falhas da conta (as do IP ficam até expirarem). */
    public void entrou(String conta) {
        contagens.remove(chaveConta(conta));
    }

    private int contar(String chave, int maximo) {
        Instant agora = Instant.now();
        Contagem nova = contagens.compute(chave, (k, c) -> {
            if (c == null || c.primeira().plus(JANELA).isBefore(agora) && (c.bloqueadaAte() == null || c.bloqueadaAte().isBefore(agora))) {
                c = new Contagem(0, agora, null);
            }
            int falhas = c.falhas() + 1;
            return new Contagem(falhas, c.primeira(), falhas >= maximo ? agora.plus(BLOQUEIO) : c.bloqueadaAte());
        });
        return Math.max(0, maximo - nova.falhas());
    }

    private static String chaveConta(String conta) {
        return "conta:" + (conta == null ? "" : conta.trim().toLowerCase(Locale.ROOT));
    }

    private static String chaveIp(String ip) {
        return "ip:" + (ip == null ? "" : ip);
    }
}
