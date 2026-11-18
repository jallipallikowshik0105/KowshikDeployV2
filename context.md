# GRC Agent In-Memory JSON Interface Specification (`context.md`)

This document provides a comprehensive, field-by-field reference guide for sending direct "hard data" JSON payloads to the GRC autonomous multi-agent backend without requiring a live connection to ServiceNow or Salesforce.

---

## 🏛️ Architecture Overview

The system uses an **Adapter Pattern (`InMemoryAdapter`)** that acts as an in-memory bridge. 

```text
       [ External Client / Postman / Microservice ]
                           │
                           ▼ POST /api/run-agent
┌─────────────────────────────────────────────────────────────┐
│                 InMemoryAdapter                             │
│   • Ingests raw JSON data                                   │
│   • Exposes standard BaseGRCAdapter methods:                │
│     getRisk(), getControlsForEntity(), getControlEvidence() │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                 THE AGENT'S MIND (Untouched)                │
│   • Multi-turn tool investigation loop                      │
│   • Domain-specific skills (SKILL-01, SKILL-02, SKILL-07)   │
│   • Two-pass self-critique & reflection                     │
│   • Deterministic evidence hierarchy & veto rules           │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
                 [ Output JSON Response ]
```

**Key Benefit**: The core intelligence, prompts, tool definitions, and reflection passes in `agents.ts` remain 100% untouched while allowing external callers to feed arbitrary datasets dynamically.

---

## 🌐 Common HTTP Request Envelope

All agents are triggered through the unified endpoint:
* **Endpoint**: `POST /api/run-agent`
* **Headers**: `Content-Type: application/json`

### Top-Level Envelope Fields

| Field | Type | Required? | Description & Agent Impact |
|:---|:---:|:---:|:---|
| `agent` | `string` | **Yes** | Specifies which autonomous agent to execute. Allowed values: <br>• `"risk-control-mapping"`<br>• `"inherent-assessment"`<br>• `"control-effectiveness"` |
| `sync` | `boolean` | **Yes** | Set to `true` to wait for the complete LLM evaluation and return the result synchronously in the HTTP response. If set to `false`, the server returns a `jobId` for background execution. |
| `readOnly` | `boolean` | No | Default `false`. If `true`, runs in simulated evaluation mode without writing audit traces. In memory mode, writes are kept in memory regardless. |
| `data` | `object` | **Yes** | The self-contained payload containing all risk, factor, control, and evidence objects required for the assessment. |

---

# 1. Risk Control Mapping Agent (`risk-control-mapping`)

**Mission**: Evaluates a library of candidate controls against an enterprise risk. It identifies mitigating controls, carries forward existing links, rejects non-mitigating controls with specific business reasons, identifies residual coverage gaps, and suggests new controls to create.

## Input JSON Schema (`data` block)

```json
{
  "agent": "risk-control-mapping",
  "sync": true,
  "data": {
    "risk": {
      "id": "RSK-001",
      "name": "Cross-Border Wire Fraud Exposure",
      "description": "Risk that internal or external actors initiate fraudulent or unauthorized SWIFT fund transfers bypassing limits.",
      "entity": "Commercial Banking Operations"
    },
    "controls": [
      {
        "id": "CTL-001",
        "name": "Dual Authorization for High-Value Wire Transfers",
        "description": "Transfers exceeding $50,000 require independent approval by two authorized managers.",
        "category": "Financial Controls"
      },
      {
        "id": "CTL-002",
        "name": "Daily SWIFT Ledger Reconciliation",
        "description": "Daily automated reconciliation of core banking wire messages against SWIFT settlement confirmations.",
        "category": "Operational Controls"
      },
      {
        "id": "CTL-003",
        "name": "Clean Desk and Screen Lock Policy",
        "description": "Workstations lock automatically after 5 minutes of inactivity.",
        "category": "Physical Security"
      }
    ],
    "alreadyMappedControlIds": ["CTL-002"],
    "entityOpenIssues": [
      {
        "number": "ISS-101",
        "desc": "Delays observed in dual-approval queue during holiday volume spikes."
      }
    ]
  }
}
```

### Detailed Field Explanation (`risk-control-mapping`)

#### `data.risk` (The Target Risk Object)
* `id` *(string, optional)*: Unique identifier for the risk (e.g., `RSK-001`). If omitted, the adapter automatically assigns an internal ID.
* `name` *(string, **required**)*: The formal title of the risk. The LLM uses this to ground the core subject matter of the evaluation.
* `description` *(string, **required**)*: Full scenario description of the vulnerability, threat actors, and potential impact. The LLM parses this text to extract specific technical and operational criteria that candidate controls must mitigate.
* `entity` *(string, optional)*: The owning organizational unit or business process (e.g., `"Commercial Banking Operations"`, `"Accounts Payable"`). The agent uses this to filter relevance (controls relevant for Trading might not be relevant for Accounts Payable).

#### `data.controls` (Candidate Control Library)
An array of controls available in the organization's library to be evaluated against the risk:
* `id` *(string, **required**)*: Unique identifier of the control (e.g., `CTL-001`).
* `name` *(string, **required**)*: Title of the mitigating control.
* `description` *(string, **required**)*: Operational specification of how the control functions. The LLM compares this description against `risk.description` to determine whether it genuinely addresses the core vulnerability.
* `category` *(string, optional)*: Classification of the control (e.g., `"Financial Controls"`, `"IT Security"`, `"Operational Controls"`).

#### `data.alreadyMappedControlIds` *(array of strings, optional)*
* An array of control IDs (e.g., `["CTL-002"]`) that were already mapped in previous assessment cycles.
* **Agent Behavior**: Controls listed here are treated as established baseline links. The agent carries them forward automatically without re-litigating them, but takes them into account when performing the **residual gap analysis**.

#### `data.entityOpenIssues` *(array of objects, optional)*
* Open audit or operational findings associated with the entity.
* When the agent calls its internal tool `get_entity_open_issues`, it inspects these records to understand historical operational breakdowns and factor them into its justification.

---

## Output JSON Schema (`risk-control-mapping`)

```json
{
  "success": true,
  "agent": "risk-control-mapping",
  "result": {
    "success": true,
    "message": "Mapped 2 control(s) to risk (1 new). Rejected 1 control(s).",
    "details": {
      "entityName": "Commercial Banking Operations",
      "totalControlsEvaluated": 3,
      "matches": [
        {
          "sysId": "CTL-002",
          "name": "Daily SWIFT Ledger Reconciliation",
          "category": "Operational Controls",
          "reason": "Already mapped to this risk from a previous run — no changes needed."
        },
        {
          "sysId": "CTL-001",
          "name": "Dual Authorization for High-Value Wire Transfers",
          "category": "Financial Controls",
          "reason": "Directly mitigates the risk of unauthorized or fraudulent transfers by requiring independent approval for high-value transactions."
        }
      ],
      "rejected": [
        {
          "sysId": "CTL-003",
          "name": "Clean Desk and Screen Lock Policy",
          "category": "Physical Security",
          "reason": "While good for general hygiene, it does not prevent authorized users from initiating fraudulent SWIFT wires."
        }
      ],
      "justification": "Detailed executive synthesis explaining why specific controls were picked and others rejected...",
      "gaps": "Explicit analysis of residual vulnerabilities NOT covered by the matched controls...",
      "recommendations": "Actionable proposal for new controls to create in the library...",
      "narrative": "HTML-formatted executive report suitable for audit committee dashboards."
    }
  }
}
```

---

# 2. Inherent Assessment Agent (`inherent-assessment`)

**Mission**: Determines the gross inherent risk exposure across orthogonal dimensions (**Impact** and **Likelihood**) before any mitigating controls are taken into account. Evaluates raw loss records, regulatory exams, incident counts, and audit issues against factor-specific guidance rubrics.

## Input JSON Schema (`data` block)

```json
{
  "agent": "inherent-assessment",
  "sync": true,
  "data": {
    "risk": {
      "name": "Dissemination of misleading information to the market or clients",
      "description": "Occurs when inaccurate, false, incomplete, or deceptive information is communicated to the market or clients, intentionally or unintentionally.",
      "entity": "Accounts Payable"
    },
    "assessment": {
      "dimensions": {
        "impact": {
          "description": "Consequence to the organization if the risk event materializes.",
          "factors": [
            {
              "id": "FAC-FIN",
              "name": "Financial",
              "guidance": "Critical: >$1M; High: $0.5M–$1M; Moderate: $100k–$500k; Low: <$100k",
              "scale": ["Low", "Moderate", "High", "Critical"],
              "evidence": {
                "historicalLossAmount": 1250000,
                "lossEventCount": 2
              }
            },
            {
              "id": "FAC-REG",
              "name": "Regulatory & Legal",
              "guidance": "Critical: Formal enforcement action or fine >$1M; High: Supervisory finding (MRIA); Moderate: Audit issue; Low: Advisory letter",
              "scale": ["Low", "Moderate", "High", "Critical"],
              "evidence": {
                "openAuditIssues": 2,
                "regulatoryEnforcementActions": 1
              }
            }
          ]
        },
        "likelihood": {
          "description": "Probability of occurrence during the assessment cycle.",
          "factors": [
            {
              "id": "FAC-FREQ",
              "name": "Frequency of Occurrence",
              "guidance": "Critical: Within last 12 months; High: Expected multiple times per year; Moderate: Once every 1–3 years; Low: Remote (< 5 years)",
              "scale": ["Low", "Moderate", "High", "Critical"],
              "evidence": {
                "incidentCount": 4
              }
            }
          ]
        }
      }
    }
  }
}
```

### Detailed Field Explanation (`inherent-assessment`)

#### `data.assessment.dimensions`
Organizes inherent risk into two standard GRC dimensions: **`impact`** and **`likelihood`**.

#### Factor Specification (`factors[]`)
Every factor defined under `impact` or `likelihood` contains:
* `id` *(string, **required**)*: Factor code (e.g., `FAC-FIN`, `FAC-REG`).
* `name` *(string, **required**)*: The dimension name (e.g., `"Financial"`, `"Regulatory & Legal"`, `"Reputational"`, `"Frequency"`).
* `guidance` *(string, **required**)*: **The scoring rubric.** This is the exact text the agent reads via tool `get_factor_guidance`. You define your organization's specific threshold bands here (e.g., `"Critical: >$1M; High: $0.5M–$1M; Moderate: $100k–$500k; Low: <$100k"`).
* `scale` *(array of strings, **required**)*: The allowed choices the agent may select (e.g., `["Low", "Moderate", "High", "Critical"]`). The model is strictly constrained to choose an item from this array.
* `evidence` *(object, **required**)*: Factual records passed directly to the agent's investigation tools:
  * `historicalLossAmount` *(number)*: Actual dollar losses recorded. Evaluated by `get_financial_evidence`. If `$1,250,000` is passed and guidance states `Critical: >$1M`, the model selects **Critical**. If changed to `$1,000`, the model dynamically selects **Low**.
  * `lossEventCount` *(number)*: Number of historical loss incidents.
  * `openAuditIssues` *(number)*: Open formal findings. Evaluated by `get_regulatory_evidence`.
  * `regulatoryEnforcementActions` *(number)*: Active regulatory fines or consent orders.
  * `incidentCount` *(number)*: Operational incidents observed. Evaluated by `get_customer_evidence` / `frequency`.
  * `affectedCustomers` *(number)*: Number of impacted client records.
  * `mediaMentions` *(number)*: Number of external press reports. Evaluated by `get_reputational_evidence`.

---

## Output JSON Schema (`inherent-assessment`)

```json
{
  "success": true,
  "agent": "inherent-assessment",
  "result": {
    "success": true,
    "message": "Assessed 8 inherent factors.",
    "details": [
      {
        "factor": "Financial",
        "factorSysId": "resp_inherent_FAC-FIN",
        "action": "assessed",
        "rating": "Critical",
        "score": 4,
        "justification": "• WHY THIS RATING WAS CHOSEN: Financial evidence shows a total expected loss of $1,250,000 across 2 events, which surpasses the >$1M Critical rubric threshold.\n• HOW ACCURATE & GROUNDED: High confidence. Based on direct loss event evidence.\n• CONCLUSION: The inherent financial risk is Critical.",
        "comment": "🔍 EMA INVESTIGATION — Inherent Risk Factor Assessment\n\nRating: Critical\nConfidence: Grounded\n...",
        "auditTrail": "HTML audit card showing tools called (get_factor_guidance → get_financial_evidence)...",
        "verified": true
      }
    ]
  }
}
```

---

# 3. Control Effectiveness Agent (`control-effectiveness`)

**Mission**: Evaluates the operating performance of mitigating controls linked to an active risk assessment. Weighs empirical test execution evidence and open issues against the configured rating scale.

## Input JSON Schema (`data` block)

You can structure Control Effectiveness factors in the exact same pattern as Inherent Assessment: each control has its own `factors`, and each factor has its own `name`, `guidance` rubric, `scale`, and factual `evidence`:

```json
{
  "agent": "control-effectiveness",
  "sync": true,
  "data": {
    "risk": {
      "name": "Cross-Border Wire Fraud Exposure",
      "description": "Risk that internal or external actors initiate fraudulent or unauthorized SWIFT fund transfers bypassing limits.",
      "entity": "Commercial Banking Operations"
    },
    "controls": [
      {
        "id": "CTL-001",
        "name": "Dual Authorization for High-Value Wire Transfers",
        "description": "Transfers exceeding $50,000 require independent approval by two authorized managers.",
        "factors": [
          {
            "id": "FAC-CTL-DESIGN",
            "name": "Control Design",
            "guidance": "Effective: Dual authorization policy is mandated on paper with segregation of duties; Ineffective: No independent approval requirement or policy gaps.",
            "scale": [
              "Effective",
              "Needs Improvement",
              "Ineffective"
            ],
            "controlTest": {
              "testNumber": "CT-DES-01",
              "testName": "Design Adequacy Evaluation",
              "status": "Passed",
              "effectiveness": "Effective",
              "notes": "Policy explicitly mandates segregation of duties above $50k."
            }
          },
          {
            "id": "FAC-CTL-OPERATING",
            "name": "Operating Effectiveness",
            "guidance": "Effective: Operating test passed with 0 exceptions and no open high-severity issues; Ineffective: Operating test failed or open high-priority issues exist.",
            "scale": [
              "Effective",
              "Partially Effective",
              "Ineffective"
            ],
            "controlTest": {
              "testNumber": "CT-OPE-01",
              "testName": "Operating Execution Sample Test",
              "status": "Failed",
              "effectiveness": "Ineffective",
              "openIssues": [
                {
                  "number": "ISS-102",
                  "desc": "Operating breakdown: Secondary approvals were bypassed during month-end volume spikes.",
                  "priority": "High"
                }
              ]
            }
          }
        ]
      }
    ]
  }
}
```

### Detailed Field Explanation (`control-effectiveness`)

#### Evaluation Factors (Two Options Supported)
You can define factors for controls in two ways:

* **Option A: Explicit Multi-Factor Assessment (`data.controlFactors`)**  
  Assess each control across multiple distinct factors (e.g. Design AND Operating effectiveness):
  ```json
  "controlFactors": [
    {
      "id": "FAC-CTL-DESIGN",
      "name": "Design Effectiveness",
      "guidance": "Effective: Control design adequately covers the risk mechanism on paper; Ineffective: Control design has structural blindspots.",
      "scale": ["Effective", "Needs Improvement", "Ineffective"]
    },
    {
      "id": "FAC-CTL-OPERATING",
      "name": "Operating Effectiveness",
      "guidance": "Effective: Operating tests passed with 0 sample exceptions; Ineffective: Failed test or open high-priority issues.",
      "scale": ["Effective", "Partially Effective", "Ineffective"]
    }
  ]
  ```
* **Option B: Simplified Single Factor Shortcut (`data.ratingScale` + `data.factorGuidance`)**  
  If you only want a single overall effectiveness factor applied to all controls:
  * `data.ratingScale` *(array of strings)*: Allowed choices for effectiveness (e.g., `["Effective", "Partially Effective", "Ineffective"]`).
  * `data.factorGuidance` *(string)*: Evaluation criteria rubric explaining what conditions qualify a control as Effective vs Ineffective.

#### `data.controlsToAssess[]` (Controls to evaluate)
* `controlId` *(string, **required**)*: Unique identifier of the control.
* `controlName` *(string, **required**)*: Title of the control.
* `tests[]` *(array of objects, optional)*: Execution history retrieved by `get_test_evidence`:
  * `testNumber` *(string)*: Unique identifier of the audit test (e.g., `CT-2026-01`).
  * `testName` *(string)*: Purpose of the test.
  * `status` *(string)*: `"Passed"` or `"Failed"`.
  * `effectiveness` *(string)*: Result rating on the test document.
  * `sampleSizeTested` *(number)*: Number of samples reviewed.
  * `sampleExceptions` *(number)*: Number of failures discovered.
* `openIssues[]` *(array of objects, optional)*: Active deficiencies retrieved by `get_associated_issues`:
  * `issueNumber` *(string)*: Defect tracking ID.
  * `description` *(string)*: Specific failure description.
  * `priority` *(string)*: `"High"`, `"Medium"`, or `"Low"`.
  * **Evaluation Rule (`SKILL-01`)**: Unclosed high-priority issues represent empirical operating breakdown and override formal passing tests.

---

## Output JSON Schema (`control-effectiveness`)

When evaluated, each factor is investigated based on its dedicated evidence (e.g. Design Test vs Operating Test). The agent sums both factor scores to provide the **`overallScore`** and derives the **`overallRating`** for each control:

```json
{
  "success": true,
  "agent": "control-effectiveness",
  "result": {
    "success": true,
    "message": "Processed 1 control(s) across 2 factor(s). Overall control score(s): Dual Authorization for High-Value Wire Transfers=3 (Partially Effective).",
    "controls": [
      {
        "control": "Dual Authorization for High-Value Wire Transfers",
        "controlSysId": "CTL-001",
        "overallScore": 3,
        "overallRating": "Partially Effective",
        "maxPossibleScore": 5,
        "minPossibleScore": 2,
        "scoreBreakdown": "Control Design: 2 (Effective) + Operating Effectiveness: 1 (Ineffective) = 3 (out of 5)",
        "overallJustification": "Overall control effectiveness score is 3 (Partially Effective), calculated from the sum of assessed factors: Control Design: 2 (Effective) + Operating Effectiveness: 1 (Ineffective) = 3 (out of 5).\n• Control Design assessed as Effective (score: 2).\n• Operating Effectiveness assessed as Ineffective (score: 1).",
        "factors": [
          {
            "factor": "Control Design",
            "factorSysId": "FAC-CTL-DESIGN",
            "rating": "Effective",
            "score": 2,
            "justification": "Control design test CT-DES-01 validated that dual authorization policy is mandated with clear segregation of duties above $50k. Architecture prevents single-user bypass."
          },
          {
            "factor": "Operating Effectiveness",
            "factorSysId": "FAC-CTL-OPERATING",
            "rating": "Ineffective",
            "score": 1,
            "justification": "Operating sample test CT-OPE-01 failed. Additionally, open High-priority issue ISS-102 documents that secondary approvals were bypassed during month-end spikes, confirming empirical operational breakdown."
          }
        ],
        "action": "assessed",
        "verified": true,
        "readOnly": false
      }
    ],
    "details": [
      {
        "control": "Dual Authorization for High-Value Wire Transfers",
        "controlSysId": "CTL-001",
        "overallScore": 3,
        "overallRating": "Partially Effective",
        "factors": [ ... ]
      }
    ]
  }
}
```

---

## 📐 Scoring & Calculation Methodology Reference

### 1. Control Effectiveness Scoring Methodology

The Control Effectiveness score evaluates how well mitigating controls reduce risk exposure based on empirical evidence.

#### A. Factor Numerical Scoring & Polarity Mapping
Each control is decomposed into factors (typically **Control Design** and **Operating Effectiveness**). Scales can be 2-point or 3-point:

| Rating Label | 3-Point Scale | 2-Point Scale | GRC Definition |
| :--- | :---: | :---: | :--- |
| **Effective** | **3** | **2** | Full operational & design compliance, 0 exceptions, 0 open issues. |
| **Partially Effective / Needs Improvement** | **2** | — | Minor design or operational deficiencies; partial sample exceptions. |
| **Ineffective** | **1** | **1** | Control failure, single-user bypass, or open high-priority issues. |

* **Smart Polarity Guard**: Regardless of whether an input scale is written Best-to-Worst (`["Effective", "Ineffective"]`) or Worst-to-Best (`["Ineffective", "Effective"]`), `Effective` is always the highest score, and `Ineffective` is always the lowest baseline (`1`).

#### B. Independent Evidence Evaluation
* **Control Design**: Investigated via tools (`get_control_details`, `get_test_evidence`) against architectural design specifications, dual-authorization mandates, and segregation of duties.
* **Operating Effectiveness**: Investigated via tools (`get_test_evidence`, `get_associated_issues`) against empirical sample testing, defect counts, and open GRC issues.

#### C. Score Summation Formula
$$\text{Overall Control Score} = \sum_{i=1}^{N} \text{Score}(\text{Factor}_i)$$
For a standard 2-factor control on a 3-point scale ($1$ to $3$):
* **Min Possible Score**: $1 + 1 = \mathbf{2}$ *(Both factors Ineffective)*
* **Max Possible Score**: $3 + 3 = \mathbf{6}$ *(Both factors Effective)*

#### D. Overall Rating Derivation
1. **Deterministic Hard-Veto Rules**:
   * **All Ineffective**: If all evaluated factors are rated `Ineffective`, the overall rating is strictly **`"Ineffective"`**.
   * **All Effective**: If all evaluated factors are rated `Effective`, the overall rating is strictly **`"Effective"`**.
2. **Normalized Effectiveness Ratio (for Mixed Scores)**:
   $$\text{Ratio} = \frac{\text{Overall Score} - \text{Min Possible Score}}{\text{Max Possible Score} - \text{Min Possible Score}}$$
   * **$\text{Ratio} \ge 0.75$ (75%–100%)**: $\rightarrow$ **`"Effective"`**
   * **$0.35 < \text{Ratio} < 0.75$ (36%–74%)**: $\rightarrow$ **`"Partially Effective"`**
   * **$\text{Ratio} \le 0.35$ (0%–35%)**: $\rightarrow$ **`"Ineffective"`**

---

### 2. Residual Risk Scoring & Justification Methodology

Residual risk represents the **net exposure that remains after mitigating controls are applied against gross inherent risk**.

$$\text{Residual Risk} = \text{Inherent Risk} - \text{Control Effectiveness Mitigation}$$

#### A. The 2D GRC Residual Matrix (ServiceNow RAM / Wissda FEM Standard)
The platform derives the calculated residual rating by intersecting the **Inherent Risk Rating** with the **Overall Control Effectiveness**:

| Inherent Risk Rating | Overall Control Effectiveness | Mitigation Offset | Calculated Residual Rating |
| :--- | :--- | :---: | :--- |
| **Critical** | **Effective** | Reduces 2 tiers | **Moderate** |
| **Critical** | **Partially Effective** | Reduces 1 tier | **High** |
| **Critical** | **Ineffective** | 0 tiers (No offset) | **Critical** |
| **High** | **Effective** | Reduces 2 tiers | **Low** |
| **High** | **Partially Effective** | Reduces 1 tier | **Moderate** |
| **High** | **Ineffective** | 0 tiers (No offset) | **High** |
| **Moderate** | **Effective** | Reduces 2 tiers | **Very Low / Low** |
| **Moderate** | **Partially Effective** | Reduces 1 tier | **Low** |
| **Moderate** | **Ineffective** | 0 tiers (No offset) | **Moderate** |
| **Low** | **Effective / Partially Effective** | Reduces to minimum | **Very Low** |
| **Low** | **Ineffective** | 0 tiers (No offset) | **Low** |

#### B. Instance-Level Residual Narrative Synthesis (`residual_justification`)
In addition to the calculated score, the agent (`InherentAssessmentAgent` / `ControlEffectivenessAgent`) generates a reconciled audit narrative (`residual_justification`) using the platform's calculated ratings as the authoritative system of record:
1. **Reconciles Gross Exposure**: Explains the gross inherent exposure drivers (financial loss thresholds, regulatory enforcement, customer impact).
2. **Quantifies Mitigation Offset**: Evaluates which portions of the inherent risk are genuinely neutralized by verified effective controls.
3. **Pinpoints Remaining Exposure**: Specifically identifies residual vulnerabilities caused by failed control tests, single-user bypasses, or unresolved open audit issues.
4. **Actionable Executive Conclusion**: States whether the remaining risk is acceptable within organizational risk appetite or requires immediate remediation/escalation.

---

## 🛠️ Postman Quickstart Guide

1. Open **Postman**.
2. Create a new request:
   * **Method**: `POST`
   * **URL**: `https://kowshik-deploy-v2.vercel.app/api/run-agent`
3. Click on the **Headers** tab:
   * Key: `Content-Type`, Value: `application/json`
4. Click on the **Body** tab:
   * Select **`raw`** $\rightarrow$ **`JSON`**.
   * Paste any of the three complete payloads above.
5. Hit **Send**.

### Troubleshooting Tips:
* **Always set `"sync": true`**: Ensures Postman waits for the evaluation and receives the full decision in the immediate response instead of an asynchronous `jobId`.
* **Diagnostics block**: In memory mode, the top of the output will return `"platform": "in_memory"`, confirming that no database queries were triggered.

