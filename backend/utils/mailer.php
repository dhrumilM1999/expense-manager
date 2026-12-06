<?php
/**
 * Minimal SMTP mailer (no Composer needed) — enough for password-reset emails.
 * Configure SMTP_* in config/local.php (see config/local.example.php), e.g. Gmail with an App Password.
 */
require_once __DIR__ . '/../config/config.php';

function mailConfigured(): bool
{
    return SMTP_HOST !== '' && MAIL_FROM !== '';
}

/** Returns true when the server accepted the message. Never throws. */
function sendMail(string $to, string $subject, string $text, string $html): bool
{
    if (!mailConfigured()) return false;
    try {
        $secure = strtolower(SMTP_SECURE);
        $remote = ($secure === 'ssl' ? 'ssl://' : 'tcp://') . SMTP_HOST . ':' . SMTP_PORT;
        $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true]]);
        $fp = @stream_socket_client($remote, $errno, $errstr, 15, STREAM_CLIENT_CONNECT, $ctx);
        if (!$fp) throw new RuntimeException("connect failed: $errstr");
        stream_set_timeout($fp, 15);

        $read = function () use ($fp): string {
            $out = '';
            while (($line = fgets($fp, 515)) !== false) {
                $out .= $line;
                if (strlen($line) < 4 || $line[3] === ' ') break; // last line of a (multi-line) reply
            }
            return $out;
        };
        $cmd = function (string $c, array $ok) use ($fp, $read): string {
            if ($c !== '') fwrite($fp, $c . "\r\n");
            $r = $read();
            if (!in_array((int)substr($r, 0, 3), $ok, true)) {
                // Don't log credentials sent with AUTH.
                throw new RuntimeException('SMTP error: ' . trim($r));
            }
            return $r;
        };

        $host = gethostname() ?: 'localhost';
        $cmd('', [220]);
        $cmd("EHLO $host", [250]);
        if ($secure === 'tls') {
            $cmd('STARTTLS', [220]);
            if (!stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT)) {
                throw new RuntimeException('STARTTLS failed');
            }
            $cmd("EHLO $host", [250]);
        }
        if (SMTP_USER !== '') {
            $cmd('AUTH LOGIN', [334]);
            $cmd(base64_encode(SMTP_USER), [334]);
            $cmd(base64_encode(SMTP_PASS), [235]);
        }
        $cmd('MAIL FROM:<' . MAIL_FROM . '>', [250]);
        $cmd('RCPT TO:<' . $to . '>', [250, 251]);
        $cmd('DATA', [354]);

        $boundary = 'b' . bin2hex(random_bytes(8));
        $enc = fn(string $s) => '=?UTF-8?B?' . base64_encode($s) . '?=';
        $headers = [
            'Date: ' . date('r'),
            'From: ' . $enc(MAIL_FROM_NAME) . ' <' . MAIL_FROM . '>',
            'To: <' . $to . '>',
            'Subject: ' . $enc($subject),
            'Message-ID: <' . bin2hex(random_bytes(12)) . '@' . (explode('@', MAIL_FROM)[1] ?? 'localhost') . '>',
            'MIME-Version: 1.0',
            "Content-Type: multipart/alternative; boundary=\"$boundary\"",
        ];
        $body = "--$boundary\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
              . chunk_split(base64_encode($text))
              . "--$boundary\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
              . chunk_split(base64_encode($html))
              . "--$boundary--\r\n";
        // Dot-stuffing isn't needed for base64 bodies, but keep the protocol terminator safe.
        $cmd(implode("\r\n", $headers) . "\r\n\r\n" . $body . "\r\n.", [250]);
        $cmd('QUIT', [221]);
        fclose($fp);
        return true;
    } catch (Throwable $e) {
        error_log('[mailer] ' . $e->getMessage());
        return false;
    }
}
