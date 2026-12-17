<?php

declare(strict_types=1);

/**
 * Envoi des e-mails (validation d'adresse, réinitialisation, avertissements) avec PHPMailer en SMTP.
 *
 * Réglages lus dans .env (CONTRACTS §8) : MAIL_HOST, MAIL_PORT, MAIL_USER, MAIL_PASS,
 * MAIL_ENCRYPTION (vide, « tls » pour STARTTLS, « ssl » pour SMTPS), MAIL_FROM, MAIL_FROM_NAME.
 * En local : Mailpit (hôte mailpit, port 1025, sans chiffrement), interface sur http://localhost:8025.
 *
 * Un échec d'envoi ne lève jamais d'exception vers la page : il est noté dans error_log et la fonction
 * renvoie false. Les pages de comptes affichent de toute façon un message neutre.
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/view.php';

const MAIL_AUTOLOAD = __DIR__ . '/../../vendor/autoload.php';
const MAIL_TIMEOUT = 10;
const MAIL_ENCRYPTIONS = ['', 'tls', 'ssl'];

/** URL publique du site, sans barre finale. Jamais déduite de l'en-tête Host (falsifiable). */
function app_url(): string
{
    $url = rtrim(config_string('APP_URL', 'https://antoine.moulin.13h37.io'), '/');
    $scheme = parse_url($url, PHP_URL_SCHEME);

    return in_array($scheme, ['http', 'https'], true) ? $url : 'https://antoine.moulin.13h37.io';
}

/**
 * Réglages SMTP lus dans la configuration (fonction pure côté données, testée).
 *
 * @return array{host: string, port: int, user: string, pass: string, encryption: string, from: string, fromName: string}
 */
function mail_settings(): array
{
    $encryption = strtolower(config_string('MAIL_ENCRYPTION'));

    return [
        'host' => config_string('MAIL_HOST', 'localhost'),
        'port' => config_int('MAIL_PORT', 25),
        'user' => config_string('MAIL_USER'),
        'pass' => config_string('MAIL_PASS'),
        'encryption' => in_array($encryption, MAIL_ENCRYPTIONS, true) ? $encryption : '',
        'from' => config_string('MAIL_FROM', 'no-reply@tekkos.test'),
        'fromName' => config_string('MAIL_FROM_NAME', 'Tekkos'),
    ];
}

/**
 * Envoie un e-mail en HTML avec sa version texte. Renvoie true si le serveur SMTP l'a accepté.
 * $to doit déjà être une adresse validée (normalize_email).
 */
function send_mail(string $to, string $subject, string $html, string $text): bool
{
    if (is_file(MAIL_AUTOLOAD)) {
        require_once MAIL_AUTOLOAD;
    }
    if (!class_exists(\PHPMailer\PHPMailer\PHPMailer::class)) {
        error_log('[tekkos] e-mail non envoyé : PHPMailer absent (composer install).');

        return false;
    }

    $settings = mail_settings();
    $mailer = new \PHPMailer\PHPMailer\PHPMailer(true);
    try {
        $mailer->isSMTP();
        $mailer->Host = $settings['host'];
        $mailer->Port = $settings['port'];
        $mailer->Timeout = MAIL_TIMEOUT;
        $mailer->SMTPAuth = $settings['user'] !== '';
        $mailer->Username = $settings['user'];
        $mailer->Password = $settings['pass'];
        $mailer->SMTPSecure = $settings['encryption'];
        // Sans chiffrement demandé (Mailpit), on ne tente pas STARTTLS de soi-même.
        $mailer->SMTPAutoTLS = $settings['encryption'] !== '';
        $mailer->CharSet = \PHPMailer\PHPMailer\PHPMailer::CHARSET_UTF8;
        $mailer->Encoding = \PHPMailer\PHPMailer\PHPMailer::ENCODING_BASE64;
        $mailer->XMailer = ' ';
        $mailer->setFrom($settings['from'], $settings['fromName']);
        $mailer->addAddress($to);
        $mailer->isHTML(true);
        $mailer->Subject = $subject;
        $mailer->Body = $html;
        $mailer->AltBody = $text;
        $mailer->send();

        return true;
    } catch (Throwable $error) {
        // Ni l'adresse ni le contenu dans le journal : seulement la raison technique.
        error_log('[tekkos] échec d\'envoi d\'e-mail : ' . $error->getMessage());

        return false;
    }
}

/** Longueur maximale du prénom repris dans un e-mail. */
const MAIL_FIRST_NAME_MAX = 50;

/**
 * Prénom tel qu'il apparaît dans un e-mail : une seule ligne (sauts de ligne et caractères de contrôle
 * remplacés par une espace) et 50 caractères au plus. Le prénom est saisi librement : sans cela, il pourrait
 * ajouter des lignes au texte de l'e-mail ou y glisser un long message.
 */
function mail_first_name(string $firstName): string
{
    $line = preg_replace('/[\p{C}\s]+/u', ' ', $firstName);
    $line = trim(is_string($line) ? $line : '');

    return rtrim(mb_substr($line, 0, MAIL_FIRST_NAME_MAX));
}

/**
 * Envoie un e-mail à partir des gabarits templates/emails/<nom>.php (HTML, inséré dans emails/layout)
 * et templates/emails/<nom>-text.php (texte brut). $template est choisi par le code, jamais par le navigateur.
 */
function send_template_mail(string $to, string $subject, string $template, array $data = []): bool
{
    try {
        if (array_key_exists('firstName', $data)) {
            $data['firstName'] = mail_first_name((string) $data['firstName']);
        }
        $data += ['subject' => $subject, 'appUrl' => app_url()];
        $body = render_to_string('emails/' . $template, $data);
        $html = render_to_string('emails/layout', ['body' => $body] + $data);
        $text = render_to_string('emails/' . $template . '-text', $data);
    } catch (Throwable $error) {
        error_log('[tekkos] gabarit d\'e-mail illisible (' . $template . ') : ' . $error->getMessage());

        return false;
    }

    return send_mail($to, $subject, $html, $text);
}
