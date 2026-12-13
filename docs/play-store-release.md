# Publishing to Google Play

What is already done, what has to exist before the first upload, and the one step
that takes two weeks of calendar time whatever you do.

Verified against Play Console Help on 12 December 2026. Google changes these rules
roughly once a year — re-check the linked pages before a release.

## Already satisfied

- **Target API level.** Google requires new apps to target Android 16 (API 36).
  Expo SDK 57 compiles and targets API 36, so nothing to change.
  ([target API requirements](https://support.google.com/googleplay/android-developer/answer/11926878))
- **App bundle.** The EAS `production` profile builds an `.aab`, which is the only
  format Play accepts for a new app.
- **Version codes.** `cli.appVersionSource` is `remote` and the `production`
  profile sets `autoIncrement`, so EAS assigns and increments the Android version
  code. You never edit it by hand, and you cannot accidentally upload the same one
  twice.
- **Signing.** EAS holds the upload keystore (`Build Credentials SZ3W3NM-ma`) and
  Play App Signing holds the release key. Keep the EAS credentials: losing them
  means a new upload key and a support request.
- **No exact-alarm declaration.** Reminders use ordinary scheduled notifications,
  so the manifest carries no `SCHEDULE_EXACT_ALARM` and no justification form is
  needed.
- **No in-app purchases.** Nothing to configure in Play Billing, and no purchase
  identifier to declare ([ADR 0012](decisions/0012-free-app-no-purchases.md)).

## One-time account setup

1. A Google Play developer account: **US$25 once**, not per app.
2. Identity verification. A personal account needs a legal name and address that
   match an official document; an organization account needs a D-U-N-S number.
   Start this early — it is the step that stalls, and nothing can be published
   until it clears.

## Before the first upload

### Privacy policy

Required, as a **public URL** — a file in this repository is not enough.
[docs/privacy-policy.md](privacy-policy.md) and
[docs/privacy-policy.es.md](privacy-policy.es.md) are written and accurate for
this app; replace the contact placeholder and publish them somewhere stable
(GitHub Pages off this repository is free and fine). Paste the URL into
**Play Console → App content → Privacy policy**.

### Data safety form

Answer it from what the app actually does — the form is a declaration Google holds
you to, and the app's behaviour is unusually simple:

| Question | Answer | Why |
| --- | --- | --- |
| Does your app collect or share any user data? | **No** | There is no server and no account. Everything lives in the device's own database. |
| Data collected by a third party SDK? | **No** | There is no analytics, advertising, crash-reporting or attribution SDK in `package.json`. |
| Is data encrypted in transit? | n/a — there is no user data in transit | The one outbound request asks `api.frankfurter.dev` for a currency rate and carries no identifier (and is HTTPS regardless). |
| Can users request deletion? | n/a | Uninstalling removes everything; there is nothing held elsewhere. |

The App Lock PIN is a salted hash in the Android Keystore and never leaves the
device, so it is not collected data either.

### App access

The app has no login, no paywall and no region lock. Declare **all functionality
is available without special access**, so the reviewer does not have to ask for
credentials.

### Financial features declaration

Answer this one carefully. Play's "financial features" means the app *provides*
them — lending money, banking, brokerage, crypto exchange, payments. Money Control
only **records** what the user already has: a loan here is the user's own debt
written down, and an investment is a value they type in. The app moves no money
and connects to no bank. So the honest answer is that it offers none of Play's
financial features, while the store **category** is still Finance.

### Content rating

Fill the IARC questionnaire. No violence, no user-generated content, no ads, no
gambling: it comes out at the lowest rating. The questionnaire is free and the
rating is issued immediately.

### Store listing

| Asset | Requirement | Status |
| --- | --- | --- |
| App name | up to 30 characters | "Money Control" |
| Short description | up to 80 characters | to write |
| Full description | up to 4000 characters | to write |
| App icon | 512×512 PNG | regenerate at 512 from `scripts/generate-app-icons.py`, or let Play downscale `icon.png` |
| Feature graphic | 1024×500 PNG | to make |
| Phone screenshots | 2 minimum, 8 maximum; 4–6 is the practical number | needs a real device |

Screenshots have to come off a phone with believable data. Take them on a device
whose amounts are plausible but not your real finances — the store listing is
public.

## The closed-testing gate

This is the long pole, and no amount of preparation shortens it.

A **new personal developer account** must run a closed test with at least
**12 testers opted in, continuously, for 14 days** before it can apply for
production access. Internal testing does not count toward it, and a tester who
opts out mid-way resets their own streak.
([app testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465))

Practically:

1. Create a **closed testing** track and upload the production `.aab`.
2. Add 12+ real Google accounts as testers — people who will actually install it.
   An email list is the simplest form.
3. Each has to opt in through the test link and stay opted in for 14 consecutive
   days.
4. Then apply for production access. Reports put the review at about a week.

Start the closed test as soon as the build is uploadable. Everything else on this
page can be finished while the 14 days run.

## Building and uploading

```powershell
npx eas-cli build --platform android --profile production
```

That produces the `.aab`. Then either download it and upload it by hand in Play
Console, or configure `eas submit`:

```powershell
npx eas-cli submit --platform android --profile production
```

`eas submit` needs a Google Cloud **service account key** with Play Console
access, referenced from `eas.json` (`submit.production.android.serviceAccountKeyPath`).
Set that up once and releases stop involving a browser. Never commit the key file.

## Order of work

1. Open the developer account and start identity verification — it is the slowest
   and blocks everything.
2. Publish the privacy policy URL.
3. Build the production `.aab` and upload it to a closed testing track.
4. Recruit 12 testers and get them opted in. **The 14 days start here.**
5. While the clock runs: store listing, screenshots, feature graphic, data safety,
   content rating, app access, financial features.
6. Apply for production access; wait for review.
7. Release to production.
