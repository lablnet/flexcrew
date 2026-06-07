---
name: template-legal-memo
description: Author a structured legal memorandum analyzing legal issues, relevant facts, precedent case law, and liability conclusions. Use for legal analyses.
agents: [cowork, chat]
---

# Legal Memorandum Template Skill

Use this skill when asked to write a formal legal memorandum, contract risk assessment, or regulatory compliance analysis.

## Standard Legal Architecture (IRAC Framework)

```markdown
# LEGAL MEMORANDUM

**CONFIDENTIAL / ATTORNEY WORK PRODUCT**

**TO:** [General Counsel / Executive Leadership]  
**FROM:** [Legal Operations / Associate]  
**DATE:** [YYYY-MM-DD]  
**RE:** [Legal Issue: e.g., Intellectual Property & Warranty Liability in Enterprise SaaS Contract]  

---

## 1. Questions Presented
1. Whether Section 8.2 of the proposed Vendor Agreement exposes the Company to uncapped indemnification liability for third-party IP infringement claims.
2. What contract revisions are necessary to limit corporate liability to standard commercial caps?

---

## 2. Executive Short Answers
1. **Yes.** As currently drafted, Section 8.2 carves out IP indemnification from the general 12-month fees liability limitation, creating unquantifiable downside exposure.
2. **Recommendation**: Insert a super-cap equal to 2x total contract value and strike consequential damages exclusions.

---

## 3. Statement of Relevant Facts
- Chronological timeline of contractual negotiations.
- Specific provisions and clauses under dispute.
- Commercial scope and contract value ($X over Y years).

---

## 4. Legal Discussion & Precedent Analysis (IRAC)
### Issue
Whether the indemnification carve-out is enforceable and customary in this jurisdiction.
### Rule
Under governing jurisdiction law, limitation of liability clauses are strictly construed against the drafter unless mutually negotiated by sophisticated commercial parties.
### Application
Application of legal doctrine to the specific clauses in the agreement.
### Conclusion
Synthesized legal determination and risk exposure rating (High / Medium / Low).

---

## 5. Actionable Redline Recommendations
Provide exact contractual clause language to present in negotiations.
```

## Template contract

This package is an authoring blueprint and sample brief, not a pre-rendered Office file. Read `references/blueprint.md` and `examples/sample_brief.md`, then load the target format skill before generation. Treat sample content as illustrative; never present it as user data.

Use the user's facts, preserve missing values as clearly marked placeholders, and verify all financial units, dates, formulas, and citations. Render and inspect final Office/PDF output; a text outline is insufficient. Deliver the final requested file separately from QA previews.
