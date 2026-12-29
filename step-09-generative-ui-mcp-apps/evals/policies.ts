/**
 * Sample sales policies for the two evaluation companies.
 *
 * These are fixtures, not real client data. The same documents are loaded into
 * a company's database by `npm run embed` and used in memory by the retrieval
 * evaluation. Each array entry is one rule, so its position is also its line
 * number in that document.
 */

export type EvalCompanyId = "acme" | "northwind";

export type EvalPolicyDocument = {
  documentId: string;
  title: string;
  rules: string[];
};

export type EvalCompanyPolicies = {
  companyId: EvalCompanyId;
  name: string;
  documents: EvalPolicyDocument[];
};

export const EVAL_POLICIES: Record<EvalCompanyId, EvalCompanyPolicies> = {
  acme: {
    companyId: "acme",
    name: "Acme Distribution",
    documents: [
      {
        documentId: "discounts",
        title: "Discount policy",
        rules: [
          "New customers may receive a discount of up to 15 percent on their first order.",
          "Repeat customers may receive a discount of up to 10 percent on any order.",
          "A discount above 15 percent requires approval from the sales manager.",
          "Discounts do not apply to clearance items.",
        ],
      },
      {
        documentId: "returns",
        title: "Returns policy",
        rules: [
          "Opened items may be returned within 30 days with a receipt.",
          "Sealed items may be returned within 90 days.",
          "Damaged goods are replaced at no cost when reported within 7 days.",
        ],
      },
      {
        documentId: "credit",
        title: "Credit terms",
        rules: [
          "Standard credit terms are net 30 days.",
          "Orders above 500,000 require a credit check.",
          "Late payments incur a 2 percent monthly fee.",
        ],
      },
    ],
  },
  northwind: {
    companyId: "northwind",
    name: "Northwind Supply",
    documents: [
      {
        documentId: "discounts",
        title: "Discount policy",
        rules: [
          "New customers may receive a discount of up to 10 percent on their first order.",
          "Repeat customers may receive a discount of up to 5 percent on any order.",
          "A discount above 10 percent requires approval from the sales manager.",
          "Discounts do not apply to clearance items.",
        ],
      },
      {
        documentId: "returns",
        title: "Returns policy",
        rules: [
          "Opened items may be returned within 14 days with a receipt.",
          "Sealed items may be returned within 60 days.",
          "Damaged goods are replaced at no cost when reported within 3 days.",
        ],
      },
      {
        documentId: "credit",
        title: "Credit terms",
        rules: [
          "Standard credit terms are net 45 days.",
          "Orders above 250,000 require a credit check.",
          "Late payments incur a 1.5 percent monthly fee.",
        ],
      },
    ],
  },
};
