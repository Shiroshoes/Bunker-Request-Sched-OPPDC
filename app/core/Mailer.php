<?php
// A small SMTP sender (no libraries needed): connects to the mail server in config/mail.php,
// signs in, and sends one email with attachments. send() returns [true, null] or [false, "reason"].

class Mailer
{
    private $fp;
    private string $log = '';

    public static function configured(): bool
    {
        $c = self::config();
        return trim((string) ($c['username'] ?? '')) !== '' && trim((string) ($c['password'] ?? '')) !== '';
    }

    public static function config(): array
    {
        $file = __DIR__ . '/../config/mail.php';
        return is_file($file) ? (array) require $file : [];
    }

    /** @param array $attachments list of ['name' => string, 'mime' => string, 'data' => string(bytes)] */
    public static function send(string $to, string $subject, string $text, array $attachments = []): array
    {
        $c = self::config();
        if (!self::configured()) {
            return [false, "Email delivery isn't set up yet. Open config/mail.php and add the sending Gmail account and its app password."];
        }
        $m = new self();
        try {
            $m->connect($c);
            $from = trim($c['from_email'] ?? '') ?: $c['username'];
            $m->cmd('MAIL FROM:<' . $from . '>', [250]);
            $m->cmd('RCPT TO:<' . $to . '>', [250, 251]);
            $m->cmd('DATA', [354]);
            $m->write(self::build($from, $c['from_name'] ?? 'REQSched', $to, $subject, $text, $attachments) . "\r\n.");
            $m->expect([250]);
            $m->cmd('QUIT', [221]);
            return [true, null];
        } catch (Throwable $e) {
            error_log('Mailer failed: ' . $e->getMessage());
            return [false, 'The email could not be sent (' . $e->getMessage() . ').'];
        } finally {
            if (is_resource($m->fp)) @fclose($m->fp);
        }
    }

    private function connect(array $c): void
    {
        $secure = $c['secure'] ?? 'tls';
        $host = ($secure === 'ssl' ? 'ssl://' : 'tcp://') . $c['host'] . ':' . (int) $c['port'];
        $ssl = self::sslOptions($c);
        $ctx = stream_context_create(['ssl' => $ssl]);
        $this->fp = @stream_socket_client($host, $errno, $errstr, 20, STREAM_CLIENT_CONNECT, $ctx);
        if (!$this->fp) {
            $why = $errstr !== '' ? $errstr : (string) (openssl_error_string() ?: 'no answer');
            throw new RuntimeException("cannot reach {$c['host']}:{$c['port']} ($why). Check the internet connection and that a firewall or antivirus is not blocking port {$c['port']}");
        }
        stream_set_timeout($this->fp, 30);
        $this->expect([220]);
        $this->cmd('EHLO reqsched.local', [250]);
        if ($secure === 'tls') {
            $this->cmd('STARTTLS', [220]);
            foreach ($ssl as $k => $v) stream_context_set_option($this->fp, 'ssl', $k, $v);
            if (!@stream_socket_enable_crypto($this->fp, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
                $why = (string) openssl_error_string();
                throw new RuntimeException('the secure (TLS) connection failed' . ($why !== '' ? " ($why)" : '')
                    . ". On XAMPP this usually means PHP has no certificate list: set openssl.cafile in php.ini to the cacert.pem file, or set 'verify_ssl' => false in config/mail.php for a local test");
            }
            $this->cmd('EHLO reqsched.local', [250]);
        }
        $this->cmd('AUTH LOGIN', [334]);
        $this->cmd(base64_encode($c['username']), [334]);
        $this->cmd(base64_encode(str_replace(' ', '', $c['password'])), [235]);
    }

    /** TLS settings: the server certificate is checked, using the certificate list PHP or XAMPP provides. */
    private static function sslOptions(array $c): array
    {
        $verify = ($c['verify_ssl'] ?? true) !== false;
        $o = ['verify_peer' => $verify, 'verify_peer_name' => $verify, 'peer_name' => $c['host'], 'SNI_enabled' => true];
        if ($verify && !ini_get('openssl.cafile') && !ini_get('curl.cainfo')) {
            foreach ([
                dirname(PHP_BINARY) . '/extras/ssl/cacert.pem', 'C:/xampp/php/extras/ssl/cacert.pem',
                'C:/xampp/apache/bin/curl-ca-bundle.crt', '/etc/ssl/certs/ca-certificates.crt', '/etc/pki/tls/certs/ca-bundle.crt',
            ] as $f) {
                if (is_file($f)) { $o['cafile'] = $f; break; }
            }
        }
        return $o;
    }

    private function write(string $s): void { fwrite($this->fp, $s . "\r\n"); }

    private function cmd(string $line, array $ok): string
    {
        $this->write($line);
        return $this->expect($ok);
    }

    private function expect(array $ok): string
    {
        $resp = '';
        while (($l = fgets($this->fp, 1024)) !== false) {
            $resp .= $l;
            if (strlen($l) < 4 || $l[3] !== '-') break; // "250-..." means more lines follow
        }
        $code = (int) substr($resp, 0, 3);
        if (!in_array($code, $ok, true)) {
            $msg = trim(preg_replace('/\s+/', ' ', $resp));
            if ($code === 535) $msg = 'Gmail refused the sign-in. Check the account and the app password in config/mail.php';
            throw new RuntimeException($msg !== '' ? $msg : 'the mail server did not answer');
        }
        return $resp;
    }

    private static function build(string $from, string $fromName, string $to, string $subject, string $text, array $files): string
    {
        $b = 'b' . bin2hex(random_bytes(12));
        $enc = fn(string $s) => '=?UTF-8?B?' . base64_encode($s) . '?=';
        $h = [
            'From: ' . $enc($fromName) . " <$from>",
            "To: <$to>",
            'Subject: ' . $enc($subject),
            'Date: ' . date('r'),
            'Message-ID: <' . bin2hex(random_bytes(10)) . '@reqsched.local>',
            'MIME-Version: 1.0',
            "Content-Type: multipart/mixed; boundary=\"$b\"",
        ];
        $body = "--$b\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
              . chunk_split(base64_encode($text), 76, "\r\n");
        foreach ($files as $f) {
            $n = str_replace(['"', "\r", "\n"], '', $f['name']);
            $body .= "--$b\r\nContent-Type: {$f['mime']}; name=\"" . $enc($n) . "\"\r\n"
                   . "Content-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename=\"" . $enc($n) . "\"\r\n\r\n"
                   . chunk_split(base64_encode($f['data']), 76, "\r\n");
        }
        $body .= "--$b--\r\n";
        $msg = implode("\r\n", $h) . "\r\n\r\n" . $body;
        return preg_replace('/^\./m', '..', $msg); // dot-stuffing
    }
}
