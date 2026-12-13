# Demo Input Card

What the driver types or uploads during the finals path, word for word, and what Mortar shows after each step. Every buyer, banker and solicitor here is a synthetic story fixture (`packages/core/src/fixtures/stories.ts`). Reset the demo data before a run: as Manager, Settings, Delete Demo Data, then Add Demo Data.

Contents:

1.  [Beat 2, BK-9001](#beat-2-bk-9001)
1.  [Beat 3, BK-9006](#beat-3-bk-9006)
1.  [Optional Upload, BK-9002](#optional-upload-bk-9002)
1.  [What Needs Live AI](#what-needs-live-ai)

## Beat 2, BK-9001

Profile `sales-nurul-aina`, unit A-12-03, buyer Raymond Tan Wei Hong, one application at Apex Bank. Open it from the sidebar Search: type `A-12-03`.

1.  **Confirm the banker's request.** The seed already holds the Apex banker's message, with Mortar AI's proposal under it: Documents Requested, Payslip, for Apex Bank. Click Review Reading, then Confirm. The case now waits on the buyer's payslip.
1.  **Paste the buyer's reply.** Click Add Update, then Paste A Message, and enter:

    | Field             | Value                                                                                     |
    | ----------------- | ----------------------------------------------------------------------------------------- |
    | Sender Role       | Buyer                                                                                     |
    | Sender Name       | Raymond Tan Wei Hong                                                                      |
    | Message           | `Hi Nurul, slip gaji 3 bulan dah saya hantar ke Mei Ling tadi. Dokumen semua lengkap ya.` |
    | Message Sent On   | Leave as filled in (the demo clock's today, 18 September 2026)                            |
    | Message Sent Time | Leave as filled in                                                                        |

1.  **Confirm the receipt.** Click Add Message, then Review Reading. Mortar AI proposes Documents Received, Payslip, for Apex Bank. Click Confirm. The payslip request clears for Apex Bank.

A sent time typed by hand must fall after the banker's request (16 September, 3:30 PM) and not after the demo clock's now, or the form refuses it.

## Beat 3, BK-9006

Profile `legal-admin`, unit A-23A-02, buyer Chen Jia Hao, loan approved by Malayan Trust Bank, no SPA appointment on record.

Nothing is pasted. The seed holds the solicitor's message, word for word:

> Dear Nurul, we have received the accepted Letter of Offer from Malayan Trust Bank. We have scheduled the SPA execution appointment with Mr. Chen Jia Hao for Friday, 25 September 2026 at 2:30 PM at our Petaling Jaya office.

Mortar AI's proposal under it is SPA Appointment Set. Click Review Reading, then Confirm; the appointment date fills in as **25 September 2026**. The case records the appointment for that day, and `/legal` lists BK-9006 with 25 Sep 2026. It is not a signing: the demo clock is 18 September.

## Optional Upload, BK-9002

Upload Document, as `sales-nurul-aina`, the file `server/src/documents/__tests__/fixtures/letter_of_offer.typed.pdf` (made by `scripts/make-document-fixtures.mjs`). It names Crestline Bank, buyer Mohd Hafiz bin Razak, IC `000000-00-9002`, unit B-08-05.

Mortar matches it to BK-9002 and records Loan Approved for the open Crestline Bank application at once, with no Confirm step, and offers Undo for 24 hours. A second upload of the same letter is refused: Crestline Bank has already approved. The approval moves BK-9002 in the forecast, so undo it before beat 5, or reset.

## What Needs Live AI

The two proposals already in the seed come from cached answers and appear with no AI key. The proposal for the pasted buyer reply in beat 2 needs a live Mortar AI call, because a pasted message is new and no cache can hold its answer. When the AI is unavailable, the message saves with no proposal: record Documents Received, Payslip, for Apex Bank through Record An Update instead.
