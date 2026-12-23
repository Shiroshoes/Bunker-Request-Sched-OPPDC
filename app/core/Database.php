<?php
// Single PDO connection, reused everywhere via Database::connection().
// Nothing outside this file should ever call `new PDO(...)` directly.

class Database
{
    private static ?PDO $instance = null;

    public static function connection(): PDO
    {
        if (self::$instance === null) {
            $cfg = require __DIR__ . '/../config/db.php';
            $opts = [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES   => false,
            ];
            $dsn = fn(bool $withDb) => sprintf(
                'mysql:host=%s;port=%s;%scharset=%s',
                $cfg['host'], $cfg['port'], $withDb ? 'dbname=' . $cfg['dbname'] . ';' : '', $cfg['charset']
            );

            try {
                try {
                    self::$instance = new PDO($dsn(true), $cfg['user'], $cfg['pass'], $opts);
                } catch (PDOException $e) {
                    // First run: the database itself does not exist yet. Create it (no phpMyAdmin needed).
                    if ((int) $e->getCode() !== 1049 && stripos($e->getMessage(), 'Unknown database') === false) throw $e;
                    $server = new PDO($dsn(false), $cfg['user'], $cfg['pass'], $opts);
                    $server->exec('CREATE DATABASE IF NOT EXISTS `' . str_replace('`', '', $cfg['dbname']) . '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
                    self::$instance = new PDO($dsn(true), $cfg['user'], $cfg['pass'], $opts);
                }
            } catch (PDOException $e) {
                // Never leak DB credentials or raw driver errors to the browser.
                error_log('DB connection failed: ' . $e->getMessage());
                http_response_code(500);
                header('Content-Type: application/json');
                echo json_encode(['error' => 'Could not connect to the database.']);
                exit;
            }

            // First-run setup: tables + built-in Admin if they are missing (does nothing otherwise).
            try {
                require_once __DIR__ . '/Bootstrap.php';
                Bootstrap::ensure(self::$instance);
            } catch (Throwable $e) {
                error_log('REQSched first-run setup failed: ' . $e->getMessage());
            }
        }
        return self::$instance;
    }
}
