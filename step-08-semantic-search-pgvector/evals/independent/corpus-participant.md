# Frozen policy corpus (participant copy)

This is the policy corpus as question authors and reviewers receive it. It
contains the policy text only. Operational fixture identifiers from the
operator manifest are deliberately absent.

Two companies are in scope: **Acme Distribution** (`acme`) and **Northwind
Supply** (`northwind`). Each has three documents: `discounts`, `returns` and
`credit`.

Line numbers are 1-based within each document and are what a review cites as
`expectedLine`. There are no blank lines. Product descriptions are outside this
corpus.

## acme — Acme Distribution

### discounts (Discount policy)

1. New customers may receive a discount of up to 15 percent on their first order.
2. Repeat customers may receive a discount of up to 10 percent on any order.
3. A discount above 15 percent requires approval from the sales manager.
4. Discounts do not apply to clearance items.

### returns (Returns policy)

1. Opened items may be returned within 30 days with a receipt.
2. Sealed items may be returned within 90 days.
3. Damaged goods are replaced at no cost when reported within 7 days.

### credit (Credit terms)

1. Standard credit terms are net 30 days.
2. Orders above 500,000 require a credit check.
3. Late payments incur a 2 percent monthly fee.

## northwind — Northwind Supply

### discounts (Discount policy)

1. New customers may receive a discount of up to 10 percent on their first order.
2. Repeat customers may receive a discount of up to 5 percent on any order.
3. A discount above 10 percent requires approval from the sales manager.
4. Discounts do not apply to clearance items.

### returns (Returns policy)

1. Opened items may be returned within 14 days with a receipt.
2. Sealed items may be returned within 60 days.
3. Damaged goods are replaced at no cost when reported within 3 days.

### credit (Credit terms)

1. Standard credit terms are net 45 days.
2. Orders above 250,000 require a credit check.
3. Late payments incur a 1.5 percent monthly fee.

## Notes for readers

- This text is the frozen corpus of 2026-12-20. Ask the project owner before
  relying on any other version.
- A question is answerable only if one of these lines states the requested
  condition and outcome.
- If no line states it, the question is unsupported. Do not assume a policy
  that is not written here.
- If a line states the opposite condition, the question is contradictory.

> **Roman Urdu:** Yeh sirf policy ka matn hai jo author aur reviewer ko diya jata hai. Technical IDs jo operator ke manifest mein hain, yahan jaan bujh kar nahi diye gaye. Line numbers 1 se shuru hoti hain aur inhi ko review mein cite karna hai.
