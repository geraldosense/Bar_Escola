package pt.escola.barescola.config;

import java.util.List;

/**
 * Catálogo de referência do bar da escola, organizado por tipo de produto.
 * Cada tipo vira uma categoria na BD e um cartão na página do aluno (secção "O que há no bar").
 *
 * <p>{@code nomesAntigos} são nomes de categorias de versões anteriores: na primeira execução
 * com este catálogo, essas categorias são renomeadas em vez de duplicadas.</p>
 */
public final class CatalogoEscolar {

    /** Um produto de exemplo: nome, preço em euros e stock inicial. */
    public record Item(String nome, String preco, int stock) { }

    /** Um tipo de produto (categoria) com os seus produtos de exemplo. */
    public record Tipo(String nome, List<String> nomesAntigos, List<Item> produtos) { }

    public static final List<Tipo> TIPOS = List.of(
            new Tipo("Cafetaria", List.of(), List.of(
                    new Item("Café", "0.55", 100),
                    new Item("Galão", "0.90", 40),
                    new Item("Meia de leite", "0.80", 40),
                    new Item("Chá de limão", "0.60", 30),
                    new Item("Chocolate quente", "1.00", 25))),
            new Tipo("Refrigerantes", List.of(), List.of(
                    new Item("Refrigerante de cola 33 cl", "1.10", 24),
                    new Item("Refrigerante de laranja 33 cl", "1.10", 24),
                    new Item("Ice tea de pêssego 33 cl", "1.00", 24),
                    new Item("Água com gás 25 cl", "0.70", 20))),
            new Tipo("Sumos e águas", List.of("Bebidas"), List.of(
                    new Item("Água 50 cl", "0.60", 40),
                    new Item("Sumo de laranja natural", "1.20", 15),
                    new Item("Néctar de pêssego 20 cl", "0.80", 20),
                    new Item("Água com sabor a limão", "0.75", 20))),
            new Tipo("Lácteos e iogurtes", List.of(), List.of(
                    new Item("Leite com chocolate", "0.80", 25),
                    new Item("Leite simples", "0.60", 20),
                    new Item("Iogurte líquido de morango", "0.70", 20),
                    new Item("Iogurte natural", "0.60", 15))),
            new Tipo("Sandes e tostas", List.of("Sandes"), List.of(
                    new Item("Sandes de fiambre", "1.30", 20),
                    new Item("Sandes de queijo", "1.30", 20),
                    new Item("Sandes mista", "1.60", 18),
                    new Item("Sandes de frango", "2.10", 1),      // stock 1 → bom para demonstrar a RN2
                    new Item("Tosta mista", "1.90", 12),
                    new Item("Pão com manteiga", "0.70", 25))),
            new Tipo("Salgados", List.of(), List.of(
                    new Item("Rissol de carne", "1.10", 10),
                    new Item("Pão de queijo", "0.70", 25),
                    new Item("Croquete", "1.00", 12),
                    new Item("Empada de frango", "1.30", 10),
                    new Item("Folhado misto", "1.20", 10))),
            new Tipo("Bolos e pastelaria", List.of("Bolos e salgados"), List.of(
                    new Item("Croissant simples", "0.90", 15),
                    new Item("Pastel de nata", "1.00", 20),
                    new Item("Queque", "0.80", 12),
                    new Item("Bolo de arroz", "0.90", 12))),
            new Tipo("Fruta", List.of(), List.of(
                    new Item("Maçã", "0.40", 30),
                    new Item("Banana", "0.40", 0),                // esgotado → aparece "indisponível"
                    new Item("Pera", "0.40", 20),
                    new Item("Laranja", "0.45", 20),
                    new Item("Salada de fruta", "1.50", 8))));

    private CatalogoEscolar() { }
}
