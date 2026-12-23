<?php
// Google Drive links, accepted wherever a file can be uploaded.

class DriveLink
{
    /** True for an https link to Google Drive or Google Docs/Sheets/Slides. */
    public static function valid(string $url): bool
    {
        if (strlen($url) > 500 || preg_match('/[\s<>"\']/', $url)) return false;
        $p = parse_url($url);
        return $p !== false
            && strtolower($p['scheme'] ?? '') === 'https'
            && in_array(strtolower($p['host'] ?? ''), ['drive.google.com', 'docs.google.com'], true)
            && !isset($p['user']) && !isset($p['port'])
            && strlen($p['path'] ?? '') > 1;
    }

    /** Cleans a list sent by the browser. Returns [links, error]. */
    public static function parse($raw): array
    {
        $links = [];
        foreach ((array) $raw as $url) {
            $url = is_string($url) ? trim($url) : '';
            if ($url === '') continue;
            if (!self::valid($url)) return [[], 'Use a Google Drive link that starts with https://drive.google.com/ or https://docs.google.com/.'];
            $links[$url] = $url;
        }
        return [array_values($links), null];
    }
}
