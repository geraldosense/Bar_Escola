package pt.escola.barescola.config;

/** Nomes dos papéis (roles) usados na segurança declarativa. */
public final class Papeis {

    public static final String ALUNO = "ALUNO";
    public static final String FUNCIONARIO = "FUNCIONARIO";
    public static final String GESTOR = "GESTOR";
    /** Direção (conta admin): aprova as contas criadas pelos alunos. A conta admin tem GESTOR e DIRECAO. */
    public static final String DIRECAO = "DIRECAO";

    private Papeis() {
    }
}
