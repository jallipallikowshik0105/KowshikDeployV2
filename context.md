# GRC Agent In-Memory JSON Interface Specification (`context.md`)

A comprehensive, field-by-field reference guide for sending direct "hard data" JSON payloads to the GRC autonomous multi-agent platform without requiring live database connections to ServiceNow or Salesforce.

---

## 📑 Table of Contents
1. [Architecture Overview](#1-architecture-overview)
2. [Common HTTP API Envelope](#2-common-http-api-envelope)
3. [Agent 1: Risk Control Mapping (`risk-control-mapping`)](#3-agent-1-risk-control-mapping)
4. [Agent 2: Inherent Risk Assessment (`inherent-assessment`)](#4-agent-2-inherent-risk-assessment)
5. [Agent 3: Control Effectiveness Assessment (`control-effectiveness`)](#5-agent-3-control-effectiveness-assessment)
6. [Scoring & Calculation Engine](#6-scoring--calculation-engine)
   * [Control Effectiveness Scoring & Polarity Engine](#61-control-effectiveness-scoring-methodology)
   * [Residual Risk Scoring & 2D Matrix](#62-residual-risk-scoring--2d-matrix)
7. [Postman Quickstart Guide](#7-postman-quickstart-guide)

---

## 1. Architecture Overview

The system uses an **Adapter Pattern (`InMemoryAdapter`)** that acts as an in-memory execution bridge:

```text
       [ External Client / Postman / Microservice ]
                           │
                           ▼  POST /api/run-agent
┌─────────────────────────────────────────────────────────────┐
│                    InMemoryAdapter                          │
│   • Ingests self-contained JSON data payload                │
│   • Exposes standard BaseGRCAdapter methods:                │
│     getRisk(), getControlsForEntity(), getControlEvidence() │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                 THE AGENT'S MIND (Untouched)                │
│   • Multi-turn tool investigation loop                      │
│   • Domain-specific skills (SKILL-01, SKILL-02, SKILL-07)   │
│   • Two-pass self-critique & reflection passes              │
│   • Deterministic evidence hierarchy & veto rules           │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
                 [ Output JSON Response ]
```

> **Core Guarantee**: All prompts, reasoning loops, tool-calling chains, and reflection heuristics in `agents.ts` remain 100% untouched.

---

## 2. Common HTTP API Envelope

All agents are triggered through a unified endpoint:
* **Method & URL**: `POST /api/run-agent`
* **Request Header**: `Content-Type: application/json`

### Top-Level Envelope Fields

| Field      | Type      | Required | Description & Behavior |
| :--------- | :-------: | :------: | :------------------------------------------------------------------------------------------------------------------------------------------------- |
| `agent`    | `string`  | **Yes**  | Target agent: `"risk-control-mapping"`, `"inherent-assessment"`, or `"control-effectiveness"`.                                                     |
| `sync`     | `boolean` | **Yes**  | Set `true` to wait synchronously for the complete agent execution and receive the full result immediately. If `false`, returns a background `jobId`.|
| `readOnly` | `boolean` | No       | Defaults to `false`. When `true`, runs simulation mode without writing audit traces.                                                               |
| `data`     | `object`  | **Yes**  | Self-contained payload holding all risk, factor, control, test, and issue evidence.                                                               |

---

## 3. Agent 1: Risk Control Mapping

**Mission**: Evaluates a library of candidate controls against an enterprise risk. It identifies mitigating controls, carries forward existing links, rejects non-mitigating controls with specific business reasons, identifies residual coverage gaps, and suggests new controls to create.

### Input JSON Payload (`data` block)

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

### Field Specification

| Field Path | Type | Required | Description |
| :--- | :---: | :---: | :--- |
| `data.risk.id` | `string` | No | Unique risk code (e.g., `RSK-001`). Auto-generated if omitted. |
| `data.risk.name` | `string` | **Yes** | Risk title grounding the assessment. |
| `data.risk.description` | `string` | **Yes** | Scenario description evaluated by the LLM to extract mitigation criteria. |
| `data.risk.entity` | `string` | No | Business unit or legal entity scoping the control applicability. |
| `data.controls[]` | `array` | **Yes** | Candidate controls to evaluate against the target risk. |
| `data.alreadyMappedControlIds` | `string[]` | No | Previously linked controls preserved as established baselines. |
| `data.entityOpenIssues[]` | `array` | No | Historical operational issues reviewed during gap analysis. |

### Output JSON Response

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
          "reason": "Directly mitigates unauthorized SWIFT wire transfers by mandating secondary supervisory sign-off."
        }
      ],
      "rejected": [
        {
          "sysId": "CTL-003",
          "name": "Clean Desk and Screen Lock Policy",
          "category": "Physical Security",
          "reason": "General workstation hygiene control; does not mitigate transactional wire fraud."
        }
      ],
      "justification": "Detailed executive rationale explaining why controls were selected or rejected...",
      "gaps": "Residual exposure analysis identifying areas without current control coverage...",
      "recommendations": "Actionable recommendations for creating new controls in the compliance library..."
    }
  }
}
```

---

## 4. Agent 2: Inherent Risk Assessment

**Mission**: Determines gross inherent risk exposure across orthogonal dimensions (**Impact** and **Likelihood**) prior to applying any mitigating controls. Evaluates financial losses, regulatory enforcement, customer impact, and incident metrics against factor-specific guidance rubrics.

### Input JSON Payload (`data` block)

```json
{
  "agent": "inherent-assessment",
  "sync": true,
  "data": {
    "risk": {
      "name": "Dissemination of misleading information to the market or clients",
      "description": "Occurs when inaccurate, false, incomplete, or deceptive information is communicated to the market or clients.",
      "entity": "Financial Reporting & Investor Relations"
    },
    "assessment": {
      "dimensions": {
        "impact": {
          "description": "Severity of impact should this risk materialize.",
          "factors": [
            {
              "id": "FAC-FIN",
              "name": "Financial Impact",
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
              "guidance": "Critical: Within last 12 months; High: Multiple times per year; Moderate: Once every 1–3 years; Low: Remote (< 5 years)",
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

### Output JSON Response

```json
{
  "success": true,
  "agent": "inherent-assessment",
  "result": {
    "success": true,
    "message": "Assessed 3 inherent factors.",
    "details": [
      {
        "factor": "Financial Impact",
        "factorSysId": "FAC-FIN",
        "action": "assessed",
        "rating": "Critical",
        "score": 4,
        "justification": "Direct loss evidence documents $1,250,000 across 2 historical loss events. In accordance with the guidance rubric (Critical: >$1M), the financial impact is rated Critical.",
        "verified": true
      },
      {
        "factor": "Regulatory & Legal",
        "factorSysId": "FAC-REG",
        "action": "assessed",
        "rating": "Critical",
        "score": 4,
        "justification": "Evidence identifies 1 active formal regulatory enforcement action and 2 open audit issues, satisfying the Critical threshold.",
        "verified": true
      }
    ]
  }
}
```

---

## 5. Agent 3: Control Effectiveness Assessment

**Mission**: Evaluates the mitigating performance of controls against active risks. Investigates empirical test execution evidence and open issues independently across factors, sums factor scores, and determines the overall control effectiveness score and rating.

### Input JSON Payload (`data` block)

```json
{
  "agent": "control-effectiveness",
  "sync": true,
  "data": {
    "risk": {
      "name": "Dissemination of misleading information to the market or clients",
      "description": "Risk that inaccurate, false, incomplete, or deceptive information is communicated to the market or clients.",
      "entity": "Commercial Banking Operations"
    },
    "controls": [
      {
        "id": "CTL-001",
        "name": "Dual Authorization and Review for Market Communications",
        "description": "All public market announcements must be independently verified and approved by compliance prior to release.",
        "factors": [
          {
            "id": "FAC-CTL-DESIGN",
            "name": "Control Design",
            "guidance": "Effective: Control design adequately covers the risk scenario on paper with mandatory dual sign-off; Ineffective: Control design permits single-user bypass.",
            "scale": ["Effective", "Needs Improvement", "Ineffective"],
            "controlTest": {
              "testNumber": "CT-DES-01",
              "testName": "Design Adequacy Evaluation",
              "status": "Passed",
              "effectiveness": "Effective",
              "notes": "Policy explicitly mandates compliance approval prior to external dissemination."
            }
          },
          {
            "id": "FAC-CTL-OPERATING",
            "name": "Operating Effectiveness",
            "guidance": "Effective: Operating tests passed with zero exceptions and 0 open issues; Ineffective: Operating test failed or open high-priority issues exist.",
            "scale": ["Effective", "Partially Effective", "Ineffective"],
            "controlTest": {
              "testNumber": "CT-OPE-01",
              "testName": "Operating Execution Sample Test",
              "status": "Failed",
              "effectiveness": "Ineffective",
              "openIssues": [
                {
                  "number": "ISS-102",
                  "desc": "Operating breakdown: Two market bulletins were released without compliance sign-off during system downtime.",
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

### Output JSON Response

```json
{
  "success": true,
  "agent": "control-effectiveness",
  "result": {
    "success": true,
    "message": "Processed 1 control(s) across 2 factor(s). Overall control score(s): Dual Authorization and Review for Market Communications=4 (Partially Effective).",
    "controls": [
      {
        "control": "Dual Authorization and Review for Market Communications",
        "controlSysId": "CTL-001",
        "overallScore": 4,
        "overallRating": "Partially Effective",
        "maxPossibleScore": 6,
        "minPossibleScore": 2,
        "scoreBreakdown": "Control Design: 3 (Effective) + Operating Effectiveness: 1 (Ineffective) = 4 (out of 6)",
        "overallJustification": "Overall control effectiveness score is 4 (Partially Effective), calculated from the sum of assessed factors: Control Design: 3 (Effective) + Operating Effectiveness: 1 (Ineffective) = 4 (out of 6).\n• Control Design assessed as Effective (score: 3).\n• Operating Effectiveness assessed as Ineffective (score: 1).",
        "factors": [
          {
            "factor": "Control Design",
            "factorSysId": "FAC-CTL-DESIGN",
            "rating": "Effective",
            "score": 3,
            "justification": "Design adequacy test CT-DES-01 passed, validating that dual approval is enforced with zero bypass options."
          },
          {
            "factor": "Operating Effectiveness",
            "factorSysId": "FAC-CTL-OPERATING",
            "rating": "Ineffective",
            "score": 1,
            "justification": "Operating sample test CT-OPE-01 failed due to open High-priority issue ISS-102 confirming 2 unapproved market bulletins."
          }
        ],
        "action": "assessed",
        "verified": true,
        "readOnly": false
      }
    ]
  }
}
```

---

## 6. Scoring & Calculation Engine

### 6.1 Control Effectiveness Scoring Methodology

The Control Effectiveness engine evaluates empirical audit testing against qualitative scales, translates findings into numerical scores, and calculates overall ratings.

#### A. Factor Polarity & Weight Mapping

Regardless of the order in which scales are provided, the system enforces **GRC Standard Polarity** (higher numerical score = stronger control mitigation):

| Rating Scale Label | 3-Point Scale | 2-Point Scale | Meaning in GRC |
| :----------------- | :-----------: | :-----------: | :------------------------------------------------------------------ |
| **Effective**      | **3**         | **2**         | Full operational/design compliance, 0 exceptions, 0 open issues.   |
| **Partially Effective / Needs Improvement** | **2** | — | Minor deficiencies, partial sample exceptions, low-severity items. |
| **Ineffective**    | **1**         | **1**         | Test failure, single-user bypass, or open high-priority issues.     |

* **Smart Polarity Guard**: Whether passed as `["Effective", "Ineffective"]` or `["Ineffective", "Effective"]`, `Effective` is always mapped to the highest score, and `Ineffective` is anchored to `1`.

#### B. Independent Per-Factor Evidence Evaluation
* **Control Design**: Tested against design documentation, separation of duties, and structural bypass rules (`CT-DES`).
* **Operating Effectiveness**: Tested against operational sample exceptions, defect rates, and open issue tracking (`CT-OPE`).

#### C. Control Score Summation Formula

The overall control score is the exact sum of all assessed factor scores:

```text
Overall Control Score = Factor_1_Score + Factor_2_Score + ... + Factor_N_Score
```

For a 2-factor control using standard 3-point scales ($1$ to $3$):
* **Minimum Possible Score**: $1 + 1 =$ **`2`** *(Both factors Ineffective)*
* **Maximum Possible Score**: $3 + 3 =$ **`6`** *(Both factors Effective)*

#### D. Overall Rating Derivation Logic

```text
                         [ Assessed Factor Results ]
                                      │
              ┌───────────────────────┴───────────────────────┐
              ▼                                               ▼
    Are ALL factors Ineffective?                    Are ALL factors Effective?
              │                                               │
             YES ──► Rating = "Ineffective"                  YES ──► Rating = "Effective"
              │                                               │
              NO                                              NO
              └───────────────────────┬───────────────────────┘
                                      ▼
                        Compute Normalized Ratio:
              Ratio = (Overall Score - Min) / (Max - Min)
                                      │
             ┌────────────────────────┼────────────────────────┐
             ▼                        ▼                        ▼
       Ratio >= 0.75            0.35 < Ratio < 0.75       Ratio <= 0.35
             │                        │                        │
     "Effective"             "Partially Effective"       "Ineffective"
```

---

### 6.2 Residual Risk Scoring & 2D Matrix

Residual risk is the **net exposure that remains after mitigating controls are applied against gross inherent risk**:

```text
Residual Risk Exposure = Inherent Risk Exposure - Control Effectiveness Mitigation
```

#### A. Standard 2D GRC Residual Matrix (ServiceNow RAM & Wissda FEM)

The platform determines the final residual risk rating by intersecting the **Inherent Risk Rating** with the **Overall Control Effectiveness**:

| Inherent Risk Rating | Overall Control Effectiveness | Mitigation Band Offset | Calculated Residual Rating |
| :------------------- | :---------------------------- | :--------------------: | :------------------------- |
| **Critical**         | **Effective**                 | Reduces 2 Tiers        | **Moderate**               |
| **Critical**         | **Partially Effective**       | Reduces 1 Tier         | **High**                   |
| **Critical**         | **Ineffective**               | 0 Tiers (No Offset)    | **Critical** *(Unchanged)* |
| **High**             | **Effective**                 | Reduces 2 Tiers        | **Low**                    |
| **High**             | **Partially Effective**       | Reduces 1 Tier         | **Moderate**               |
| **High**             | **Ineffective**               | 0 Tiers (No Offset)    | **High** *(Unchanged)*     |
| **Moderate**         | **Effective**                 | Reduces 2 Tiers        | **Very Low / Low**         |
| **Moderate**         | **Partially Effective**       | Reduces 1 Tier         | **Low**                    |
| **Moderate**         | **Ineffective**               | 0 Tiers (No Offset)    | **Moderate** *(Unchanged)* |
| **Low**              | **Effective / Partial**       | Reduces to Floor       | **Very Low**               |
| **Low**              | **Ineffective**               | 0 Tiers (No Offset)    | **Low** *(Unchanged)*      |

#### B. Instance-Level Residual Narrative Synthesis (`residual_justification`)

In addition to matrix lookup, the agent synthesizes an audit-ready executive narrative addressing four core pillars:
1. **Gross Inherent Drivers**: Reconciles the initial loss and regulatory drivers.
2. **Control Offset**: Quantifies which portions of the risk are actively neutralized by verified controls.
3. **Vulnerability Gaps**: Isolates remaining exposures caused by failed control tests or open audit issues.
4. **Executive Recommendation**: Recommends risk acceptance or immediate executive remediation.

---

## 7. Postman Quickstart Guide

1. Open **Postman** and create a new request:
   * **Method**: `POST`
   * **URL**: `https://kowshik-deploy-v2.vercel.app/api/run-agent`
2. **Headers Tab**:
   * `Content-Type`: `application/json`
3. **Body Tab**:
   * Select **`raw`** $\rightarrow$ **`JSON`**.
   * Paste any of the three complete payloads provided above.
4. Click **Send**.

> **Tip**: Always include `"sync": true` to receive the full structured evaluation synchronously in Postman.
