<?php
// Single-row settings table (id is always 1). Matches the switches and DPO
// picker on the Privacy & Access page.

require_once __DIR__ . '/../core/Database.php';

class PrivacySettings
{
    public static function get(): array
    {
        $db = Database::connection();
        $row = $db->query('SELECT * FROM privacy_settings WHERE id = 1')->fetch();
        // Should always exist (seeded by the schema), but fall back just in case.
        return $row ?: self::defaults();
    }

    private static function defaults(): array
    {
        return [
            'public_office_only'       => 1,
            'hide_contacts'            => 1,
            'restrict_sensitive'       => 1,
            'attachments_manager_only' => 1,
            'verify_code_on_signin'    => 1,
            'auto_signout'             => 1,
            'delete_attachments_days'  => 90,
            'dpo_user_id'              => null,
        ];
    }

    public static function update(array $d, int $updatedBy): void
    {
        $db = Database::connection();
        $db->prepare(
            'UPDATE privacy_settings SET
                public_office_only = :public_office_only,
                hide_contacts = :hide_contacts,
                restrict_sensitive = :restrict_sensitive,
                attachments_manager_only = :attachments_manager_only,
                verify_code_on_signin = :verify_code_on_signin,
                auto_signout = :auto_signout,
                delete_attachments_days = :delete_attachments_days,
                dpo_user_id = :dpo_user_id,
                updated_by = :updated_by,
                updated_at = NOW()
             WHERE id = 1'
        )->execute([
            'public_office_only'       => (int) $d['public_office_only'],
            'hide_contacts'            => (int) $d['hide_contacts'],
            'restrict_sensitive'       => (int) $d['restrict_sensitive'],
            'attachments_manager_only' => (int) $d['attachments_manager_only'],
            'verify_code_on_signin'    => (int) $d['verify_code_on_signin'],
            'auto_signout'             => (int) $d['auto_signout'],
            'delete_attachments_days'  => (int) $d['delete_attachments_days'],
            'dpo_user_id'              => $d['dpo_user_id'],
            'updated_by'               => $updatedBy,
        ]);
    }
}
