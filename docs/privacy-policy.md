# Privacy Policy — Money Control

**Last updated:** 12 December 2026

Money Control is a personal finance app that runs entirely on your device. This
policy explains what it does with your information. The short version: your
financial records never leave your phone, and there is no account to create.

Contact: `CONTACT_EMAIL` *(replace before publishing)*

## What we collect

**Nothing.** Money Control has no servers, no user accounts and no sign-up. We
cannot see your data, because it is never sent to us.

Everything you enter — accounts, balances, transactions, categories, budgets,
investments, assets, loans, notes and exchange rates — is stored in a database
file inside the app's private storage on your device. Android prevents other apps
from reading it.

## What leaves your device

One thing, and only when the app needs a currency rate:

| What | Where it goes | What it contains |
| --- | --- | --- |
| A request for a published exchange rate | `api.frankfurter.dev` | A pair of three-letter currency codes and a date, for example `USD` to `COP` |

That request carries no account, no identifier, no name and no amount. It cannot
be connected to you or to anything you have recorded. It is a public service that
republishes European Central Bank reference rates, and the app calls it only when
a rate you use is missing or out of date. If the request fails, the app keeps
working with the rates it already saved.

Nothing else is transmitted. There is no analytics, no advertising, no tracking,
no crash reporting and no third-party SDK that collects data.

## Backups and exports

You can export your data as a backup file or as CSV. The app writes the file and
then hands it to Android's own share sheet so **you** choose what happens to it —
save it, send it to yourself, or put it in a cloud drive. The app never uploads a
backup anywhere, and never sends one on its own.

A backup file contains your financial records in readable form. Once you share it,
it is subject to the privacy policy of wherever you sent it.

## App Lock

If you turn on App Lock, your PIN is never stored as you typed it. It is kept as a
salted cryptographic hash in Android's hardware-backed Keystore, on your device
only. Biometric unlock is handled entirely by Android; the app receives only a
yes-or-no answer and never sees your fingerprint or face data.

## Notifications

Reminders are scheduled locally by your device. No push server is involved and no
notification token is created or sent anywhere.

## Permissions

| Permission | Why |
| --- | --- |
| Internet | To fetch published exchange rates, as described above |
| Notifications | To show the reminders you turn on |
| Biometrics / fingerprint | To unlock the app, if you enable App Lock |

You can refuse or revoke notifications and biometrics in Android settings; the app
keeps working without them.

## Children

Money Control is not directed at children and does not knowingly collect
information from anyone.

## Deleting your data

Uninstalling the app deletes its database and everything in it. You can also
delete individual records inside the app. Because nothing is stored on a server,
there is no copy for us to delete and no deletion request to make — but keep in
mind that any backup file you exported and saved elsewhere is yours to delete.

## Changes to this policy

If this policy changes, the date at the top changes with it, and the current
version is always the one published at the URL listed on the app's Google Play
page.

## Contact

Questions about this policy: `CONTACT_EMAIL` *(replace before publishing)*
