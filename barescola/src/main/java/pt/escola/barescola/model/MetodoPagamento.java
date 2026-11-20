package pt.escola.barescola.model;

/**
 * Como o aluno pagou a encomenda.
 * Só o cartão de estudante mexe no saldo (RN1); os outros métodos são simulados
 * neste projeto (não há ligação a uma entidade de pagamentos real).
 */
public enum MetodoPagamento {
    SALDO("Cartão de estudante"),
    MBWAY("MB WAY"),
    PAYPAL("PayPal"),
    CARTAO("Cartão bancário");

    private final String nome;

    MetodoPagamento(String nome) {
        this.nome = nome;
    }

    public String getNome() { return nome; }

    /** O pagamento sai do saldo do cartão de estudante? */
    public boolean usaSaldo() { return this == SALDO; }
}
