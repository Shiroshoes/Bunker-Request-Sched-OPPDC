<?php
// Outgoing email (used when the Manager releases data by "Official email").
//
// Use a Gmail account of the office that will SEND the data:
//   1. Turn on 2-Step Verification for that Gmail account.
//   2. Google Account -> Security -> App passwords -> create one named "REQSched".
//   3. Put the Gmail address in 'username' and the 16-letter app password in 'password' (no spaces).
// Until this is filled in, releasing by email shows "Email delivery isn't set up yet".
return [
    'host'       => 'smtp.gmail.com',
    'port'       => 587,
    'secure'     => 'tls',          // 'tls' (port 587), 'ssl' (port 465) or 'none'
    'username'   => 'reqsched@gmail.com',             // e.g. oppdc.bataan@gmail.com
    'password'   => 'Reqsched123!',             // the Gmail APP password
    'from_email' => '',             // leave empty to use the username
    'from_name'  => 'REQSched OPPDC Bataan',
    'verify_ssl' => true,           // set to false ONLY for a local XAMPP test if the secure connection fails (no certificate list)
    'max_attachment_mb' => 20,      // Gmail refuses more than about 25 MB in one email
];
