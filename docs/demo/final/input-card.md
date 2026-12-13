# Demo Input Card

What the driver types or uploads during the finals path, word for word, and what Mortar shows after each step. Every buyer, banker and solicitor here is a synthetic story fixture (`packages/core/src/fixtures/stories.ts`). Reset the demo data before a run: as Manager, Settings, Delete Demo Data, then Add Demo Data.

Contents:

1.  [Beat 1, The Banker's Email](#beat-1-the-bankers-email)
1.  [Beat 2, The Buyer's Reply](#beat-2-the-buyers-reply)
1.  [Beat 3, Ask Mortar AI](#beat-3-ask-mortar-ai)
1.  [Beat 4, Slack](#beat-4-slack)
1.  [Beat 5, Agent](#beat-5-agent)
1.  [Optional Upload, BK-9002](#optional-upload-bk-9002)
1.  [What Needs Live AI](#what-needs-live-ai)

## Beat 1, The Banker's Email

Profile `sales-nurul-aina`, unit A-12-03, buyer Raymond Tan Wei Hong, one application at Apex Bank. The Sender writes from the second mailbox, which is a known sender named Kelvin Teo, banker, on the live site.

The real addresses are on the printed stage sheet, never in this repository: the staff inbox address, and the intake address with `+BK-9001` before the `@`.

### Sender, Before The Slot

1.  Sign in to the account you will send from.
1.  As Manager, check the address is a known sender: Settings, Connections, Email Intake. If not, add it: Kelvin Teo, Banker.
1.  Save this draft and do not send it. Attach nothing and remove any signature image: an email over 512 KB is dropped.

    | Field   | Value                                                                     |
    | ------- | ------------------------------------------------------------------------- |
    | To      | The staff inbox address                                                   |
    | CC      | The intake address with `+BK-9001`                                        |
    | Subject | `BK-9001 payslip`                                                         |
    | Body    | `Still need latest three months slip gaji ah, current one only got June.` |

1.  The night before, send one copy, check it lands on BK-9001 and in the staff Inbox, then reset demo data.

### Sender, During The Slot

On the Presenter's cue, open the draft and click Send. Do nothing else.

### Driver, After The Cue

1.  In the staff inbox, click the refresh icon: an open inbox does not refresh by itself.
1.  Switch to Mortar on BK-9001. The message, with an Email label, and Mortar AI's proposal (Documents Requested, Payslip, Apex Bank) appear within about 10 seconds with no click.
1.  When the judge says so, click Review Reading, then Confirm.

### If It Goes Wrong

| What you see                        | Do this                                                                           |
| ----------------------------------- | --------------------------------------------------------------------------------- |
| Nothing on BK-9001 after 20 seconds | As Manager: Settings, Manage Email Intake, Add Sender And Record.                 |
| The email shows as "no booking"     | The CC address lost `+BK-9001`. Paste the body with Paste A Message, role Banker. |
| Nothing anywhere                    | Paste the body with Paste A Message, role Banker, and say it is the one sent.     |

## Beat 2, The Buyer's Reply

Click Add Update, then Paste A Message, and enter:

| Field             | Value                                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------- |
| Sender Role       | Buyer                                                                                     |
| Sender Name       | Raymond Tan Wei Hong                                                                      |
| Message           | `Hi Nurul, slip gaji 3 bulan dah saya hantar ke Mei Ling tadi. Dokumen semua lengkap ya.` |
| Message Sent On   | Leave as filled in (the demo clock's today, 18 September 2026)                            |
| Message Sent Time | Leave as filled in                                                                        |

Click Add Message, then Review Reading. Mortar AI proposes Documents Received, Payslip, for Apex Bank. Click Confirm.

## Beat 3, Ask Mortar AI

Type in Ask Mortar AI, on BK-9001: `Add a task for Tan Mei Ling to call Kelvin Teo about the Apex decision on BK-9001, due Monday.` The card names the task, BK-9001 and 21 September 2026. Click Approve.

## Beat 4, Slack

In `#bk-desk`, as Nurul's linked member:

1.  `@Mortar what is BK-9001 waiting on?`
1.  `@Mortar mark Mei Ling's call task on BK-9001 done`, then Approve on the card. It changes to "Done, approved by Nurul Aina".

## Beat 5, Agent

Switch Mortar to Robert Khoo (Manager). In a terminal in the sign-in test folder: `claude`, `/mcp`, choose `mortar`, Authenticate, then Allow. Ask: `Which bookings are stalled over 10 days?`

If the browser does not open or 20 seconds pass, quit and run the key fallback launcher, then ask the same question.

## Optional Upload, BK-9002

Upload Document, as `sales-nurul-aina`, the file `server/src/documents/__tests__/fixtures/letter_of_offer.typed.pdf` (made by `scripts/make-document-fixtures.mjs`). It names Crestline Bank, buyer Mohd Hafiz bin Razak, IC `000000-00-9002`, unit B-08-05.

Mortar matches it to BK-9002 and records Loan Approved for the open Crestline Bank application at once, with no Confirm step, and offers Undo for 24 hours. A second upload of the same letter is refused: Crestline Bank has already approved. The approval moves BK-9002 in the forecast, so undo it before beat 6, or reset.

## What Needs Live AI

Every beat from 1 to 4 needs a live call: the email and the pasted reply are new, so no cache holds their reading, and Ask Mortar AI and Slack write their answers live. When the AI is unavailable, the message saves with no proposal: record the update through Record An Update instead, as the script's Fallbacks say.
