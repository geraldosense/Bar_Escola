package pt.escola.barescola.seguranca;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.Optional;
import java.util.Properties;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.security.enterprise.credential.UsernamePasswordCredential;
import jakarta.security.enterprise.identitystore.CredentialValidationResult;
import jakarta.security.enterprise.identitystore.IdentityStore;
import pt.escola.barescola.service.ContasServidor;

/**
 * Valida email + palavra-passe contra as contas do WildFly (application-users.properties),
 * com o mesmo hash que o add-user: HEX(MD5(utilizador:ApplicationRealm:palavra-passe)).
 * Os papéis (ALUNO, FUNCIONARIO, GESTOR, DIRECAO) continuam a vir do ApplicationRealm,
 * porque o WildFly carrega a identidade a partir do domínio de segurança (integrated-jaspi).
 */
@ApplicationScoped
public class LojaContas implements IdentityStore {

    @Override
    public CredentialValidationResult validate(jakarta.security.enterprise.credential.Credential credencial) {
        if (!(credencial instanceof UsernamePasswordCredential c)) {
            return CredentialValidationResult.NOT_VALIDATED_RESULT;
        }
        String utilizador = c.getCaller() == null ? "" : c.getCaller().trim();
        Optional<String> guardado = hashDe(utilizador);
        if (guardado.isEmpty()) {
            return CredentialValidationResult.INVALID_RESULT;
        }
        String calculado = ContasServidor.hash(utilizador, c.getPasswordAsString());
        boolean igual = MessageDigest.isEqual(
                guardado.get().toLowerCase().getBytes(StandardCharsets.US_ASCII),
                calculado.getBytes(StandardCharsets.US_ASCII));
        return igual ? new CredentialValidationResult(utilizador) : CredentialValidationResult.INVALID_RESULT;
    }

    /** Hash guardado para o utilizador, se a conta existir. */
    static Optional<String> hashDe(String utilizador) {
        if (utilizador.isEmpty()) {
            return Optional.empty();
        }
        String dir = System.getProperty("jboss.server.config.dir");
        Path ficheiro = Path.of(dir, "application-users.properties");
        Properties p = new Properties();
        try (var leitor = Files.newBufferedReader(ficheiro, StandardCharsets.UTF_8)) {
            p.load(leitor);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return Optional.ofNullable(p.getProperty(utilizador)).map(String::trim);
    }
}
