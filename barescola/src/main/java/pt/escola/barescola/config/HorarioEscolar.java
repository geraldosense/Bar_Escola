package pt.escola.barescola.config;

import java.time.LocalTime;
import java.util.List;

/**
 * Horário da escola. Para mudar uma hora basta alterar aqui e voltar a publicar:
 * a {@link DadosIniciais} acerta os intervalos da base de dados no arranque.
 */
public final class HorarioEscolar {

    /** Hora a que a escola (e o bar) abre. */
    public static final LocalTime ABERTURA = LocalTime.of(8, 30);

    /** Saída dos alunos; o bar fecha à mesma hora. */
    public static final LocalTime SAIDA = LocalTime.of(17, 30);

    /**
     * Uma pausa do dia escolar.
     * @param nome  nome mostrado aos alunos
     * @param inicio toque de saída das aulas
     * @param fim    toque de entrada
     * @param nomes  nomes por que este intervalo já foi conhecido na BD (para o acertar em vez de criar outro)
     */
    public record Pausa(String nome, LocalTime inicio, LocalTime fim, List<String> nomes) {
    }

    public static final List<Pausa> INTERVALOS = List.of(
            new Pausa("Intervalo da manhã", LocalTime.of(9, 30), LocalTime.of(9, 45),
                    List.of("Intervalo da manhã")),
            new Pausa("Intervalo do meio-dia", LocalTime.of(11, 45), LocalTime.of(12, 0),
                    List.of("Intervalo do meio-dia", "2.º intervalo")),
            new Pausa("Almoço", LocalTime.of(13, 0), LocalTime.of(14, 15),
                    List.of("Almoço")),
            new Pausa("Intervalo da tarde", LocalTime.of(15, 15), LocalTime.of(15, 30),
                    List.of("Intervalo da tarde")));

    private HorarioEscolar() {
    }
}
