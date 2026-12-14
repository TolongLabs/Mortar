# 0039. Email providers deliver messages through one write-only intake route

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff need to record client replies without pasting them into a booking. The demo has no mail domain. A copied address must never grant access to case records.

## Decision

An inbound provider sends JSON over HTTPS with Basic authentication. One parser maps the provider fields to a sender, subject, message ID, mailbox suffix and plain text. CloudMailin JSON (Normalised) is the worked example. Mortar matches by booking suffix first, then by a single distinct booking ID in the subject. A unique digest of the provider message ID prevents replay.

Only known senders reach a case automatically. For a matched booking with an unknown sender, Mortar holds the plain text for 30 minutes so a Manager can verify the sender. Approval saves the sender and records the message together. Until then, neither the case nor Jev receives the text. Unmatched and oversized deliveries retain metadata only.

## Consequences

- A Manager copies the webhook URL and one-time Authorization value separately. Mortar stores only a hash of the generated key.
- The provider authenticates to Mortar. A sender address alone does not prove identity, so a person still reviews every proposed update.
- Mortar ignores attachments and HTML. Above 1 MB it stops reading, so later fields may be missing.
- On intake and review, Mortar clears expired bodies and deletes metadata after seven days. Discard removes both immediately. Delivery digests survive discard until reset.

## Alternatives

| Option                              | Why not                                |
| ----------------------------------- | -------------------------------------- |
| Cloudflare Email Routing or Mailgun | Both need a domain for this setup.     |
| Poll Proton over IMAP               | This requires paid Proton Mail Bridge. |
| WhatsApp Business                   | This requires a phone number.          |

## References

- [Issue #505](https://github.com/TolongLabs/Mortar/issues/505) defines the email flow.
- [Connections runbook](/docs/operations/connections-runbook.md#set-up-email-intake) covers setup.
- [Server intake](/server/src/intake.ts) enforces the limits and sender gate.
