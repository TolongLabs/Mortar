# Financing risk

How `financingRisk` (`packages/core/src/sim/risk.ts`, re-exported from `packages/core/src/sim.ts`) calculates an advisory credit flag for each buyer. It operates as an early warning for sales and loan staff rather than a blocking gate on bookings.

Contents:

1.  [Financing-risk method](#financing-risk-method)
    1.  [Risk calculation steps](#risk-calculation-steps)
    1.  [Risk categorization](#risk-categorization)
1.  [Industry and regulatory baselines](#industry-and-regulatory-baselines)

## Financing-risk method

`computeFinancingRisk` in `packages/core/src/sim/risk.ts` computes the financing margin, loan principal, monthly annuity instalment and debt service ratio (DSR) from the buyer profile and configurable parameters in `DEFAULT_ASSUMPTIONS` (`packages/core/src/sim/assumptions.ts`). `summarizeCases` (`packages/core/src/sim/cases.ts`) then raises `low` risk to `medium` while any income document is outstanding.

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        Financing Risk Pipeline                         │
│                                                                        │
│   Buyer Profile                    Statutory Caps                      │
│   • Age                            • Max Tenure: max(1, min(35, 70-age))│
│   • Gross Monthly Income           • Margin Cap: 70% if homes >= 2,    │
│   • Monthly Commitments                          90% otherwise         │
│   • Properties Owned                                                   │
│                 │                                │                     │
│                 ▼                                ▼                     │
│   Loan Amount = round(Price * Margin)                                  │
│   Monthly Instalment = round(Annuity(Loan, Rate = 4.2%, Tenure))       │
│                                                                        │
│   Debt Service Ratio (DSR) = (Commitments + Instalment) / Gross Income │
│                                                                        │
│                 ┌────────────────────────────────┐                     │
│                 ▼                                ▼                     │
│   DSR > 40%                  DSR in (35%, 40%]           DSR <= 35%    │
│                              or Income Doc Missing       and Complete  │
│         │                                │                     │       │
│         ▼                                ▼                     ▼       │
│    [HIGH RISK]                    [MEDIUM RISK]           [LOW RISK]   │
└────────────────────────────────────────────────────────────────────────┘
```

### Risk calculation steps

1.  **Margin ceiling determination:** Evaluates `propertiesOwned`. Purchasers with `propertiesOwned >= 2` take `marginOfFinancingThirdHome` (70%), and first- and second-time buyers take `marginOfFinancingCap` (90%).
1.  **Loan principal:** Multiplies purchase price by the applicable financing margin and rounds to the nearest ringgit:

    ```text
    loanRm = Math.round((priceRm * margin) / 100)
    ```

1.  **Amortization tenure:** Caps tenure at `maxTenureYears` (35 years), bounded so the loan ends by `tenureAgeCap` (70) and floored at 1 year:

    ```text
    years = Math.max(1, Math.min(maxTenureYears, tenureAgeCap - age))
    ```

1.  **Monthly instalment calculation:** `monthlyInstalment` applies standard annuity amortization at `interestRateAnnual` (default 4.2% per year), with monthly rate `r = annualRatePct / 1200` and `n = Math.max(1, Math.round(years * 12))` monthly payments (falling back to `loanRm / n` when `r === 0`), then rounds with `Math.round`:

    ```text
    instalmentRm = Math.round((loanRm * r) / (1 - Math.pow(1 + r, -n)))
    ```

1.  **Debt service ratio (DSR):** Compares total monthly liabilities against `grossMonthlyIncomeRm` (returning `Infinity` if income is zero or negative):

    ```text
    debtServiceRatio = (monthlyCommitmentsRm + instalmentRm) / grossMonthlyIncomeRm
    ```

### Risk categorization

Thresholds default to `dsrCap = 40` (0.40) and `dsrMediumBand = 5` (0.05):

- **High risk (`'high'`):** Assigned when `debtServiceRatio > cap` (above 40%).
- **Medium risk (`'medium'`):** Assigned when `debtServiceRatio > cap - band` and at most `cap` (between 35% exclusive and 40% inclusive), or when `summarizeCases` finds any income document (`payslip`, `epf_statement`, `bank_statement`, `employment_letter`, `tax_form`) in `outstandingDocuments` for a case that is not already high risk.
- **Low risk (`'low'`):** Assigned when `debtServiceRatio <= cap - band` (at or below 35%) and no income document is outstanding.
- **Reasons output:** `computeFinancingRisk` emits structured explanation strings: `"Debt Service Ratio <pct>% Exceeds <capPct>% Cap"`, `"Debt Service Ratio <pct>% Within <band> Points Of Cap"` or `"Debt Service Ratio <pct>% Within Cap"`, plus `"Margin Capped At <margin>% From Third Home"` and `"Tenure Shortened To <years> Years At Age <age>"` when triggered. `summarizeCases` appends `"Income Document Outstanding"` when an income document is pending.

## Industry and regulatory baselines

`packages/core/src/sim/assumptions.ts` stores the baseline numbers below in `DEFAULT_ASSUMPTIONS` and tags their source categories (`official`, `industry`, `survey`, `anecdotal`, `assumption`); the code holds these values as configurable numbers without verifying external source authority:

- **Bank Negara Malaysia (BNM):** Monthly statistical bulletins, Table 1.10 and Table 1.12 (Financing applications, approvals and disbursements by purpose, 2024 to 2026); July 2013 maximum housing loan tenure of 35 years; November 2010 70% loan-to-value cap from the third residential property onward.
- **Association of Banks in Malaysia (ABM):** Timely Processing of Housing Loan Applications guidelines (October 2017: 2 to 9 working days for complete-document decisions, 1 to 2 working days for rejections; 40% DSR ceiling).
- **Real Estate and Housing Developers' Association (REHDA):** Property Industry Survey 2H2025 and Market Outlook 2026 (loan rejection rates and 55% to 69% approval band).
- **Federal Court of Malaysia:** _PJD Regency Sdn Bhd v. Tribunal Tuntutan Pembeli Rumah & Anor_ (19 January 2021; ruling on booking deposit dates and statutory late-delivery interest).
- **Housing Development Regulations:** Housing Development (Control and Licensing) Regulations 1989, Regulation 11(2) (statutory prohibition on pre-SPA booking fees).
- **Statutory data protection:** Laws of Malaysia, Personal Data Protection Act 2010 (Act 709) and Personal Data Protection (Amendment) Act 2024; Personal Data Protection Commission guidelines covering impact assessments, privacy by design and automated decision-making (May 2026).
