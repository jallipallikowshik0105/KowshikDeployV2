# AI Agent Evaluation & Trace Specification (`EVALS_SPECIFICATION.md`)

This document serves as the canonical technical specification for the **AI Evaluations (Evals) Team**, **Enterprise Architects**, and **Risk Engineering Leads**. It provides the complete end-to-end schemas, execution sequences, OpenTelemetry trace spans, and benchmark assertions for the three core GRC agents:
1. **Risk Control Mapping Agent (`risk-control-mapping`)**
2. **Inherent Risk Assessment Agent (`inherent-assessment`)**
3. **Control Effectiveness Assessment Agent (`control-effectiveness`)**

---

## 📑 Table of Contents
1. [Endpoint & Invocation Contract](#1-endpoint--invocation-contract)
2. [End-to-End Multi-LLM Execution Sequence](#2-end-to-end-multi-llm-execution-sequence)
3. [Core Skills Reference (Reasoning Rules)](#3-core-skills-reference-reasoning-rules)
4. [Agent 1: Risk Control Mapping Specification](#4-agent-1-risk-control-mapping-specification)
5. [Agent 2: Inherent Risk Assessment Specification](#5-agent-2-inherent-risk-assessment-specification)
6. [Agent 3: Control Effectiveness Assessment Specification](#6-agent-3-control-effectiveness-assessment-specification)
7. [Scoring, Summation & Residual Risk Matrix](#7-scoring-summation--residual-risk-matrix)
8. [AI Evals Benchmark & Golden Test Suite](#8-ai-evals-benchmark--golden-test-suite)

---

## 1. Endpoint & Invocation Contract

* **Method**: `POST`
* **URL**: `https://kowshik-deploy-v2.vercel.app/api/run-agent`
* **Headers**: `Content-Type: application/json`
* **Execution Mode**: In-Memory / Direct JSON Payload (`"sync": true`)

> [!IMPORTANT]
> **Unique Identifier Invariant**: Whenever sending an input request, always assign distinct, unique IDs across all objects and nested parameters (such as `risk.id`, `controls[].id`, `factors[].id`, and `testNumber`) to ensure deterministic record tracking, deduplication, and audit traceability.

---

## 2. End-to-End Multi-LLM Execution Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client as Evals Harness / Client
    participant Gateway as API Gateway (/api/run-agent)
    participant Adapter as InMemoryAdapter
    participant Producer as Producer LLM (Gemini 2.5 Flash / DeepInfra)
    participant Critic as Self-Critique Pass (Primary LLM)
    participant Verifier as Independent Verifier (Groq Llama-3.3-70B)
    participant Engine as Score & Residual Matrix Engine

    Client->>Gateway: POST /api/run-agent (JSON Payload)
    Gateway->>Adapter: Ingest and bind payload to InMemoryAdapter
    
    rect rgb(240, 248, 255)
    Note over Adapter,Producer: Step 1: Autonomous Tool Calling Investigation (ReAct Loop)
    Adapter->>Producer: Initialize prompt context, rubric & tools
    Producer->>Adapter: Tool Calls (get_control_details, get_test_evidence, get_entity_issues)
    Adapter-->>Producer: Return ground-truth evidence records
    Producer->>Producer: Formulate draft ratings and evidence justifications
    end

    rect rgb(255, 250, 240)
    Note over Producer,Critic: Step 2: Adversarial Self-Critique (SKILL-05)
    Producer->>Critic: Submit draft ratings against raw rubric constraints
    Critic-->>Producer: Confirm or adjust ratings (eliminates inflation/hallucinations)
    end

    rect rgb(245, 255, 250)
    Note over Critic,Verifier: Step 3: Dual-Model Verification (SKILL-11)
    Critic->>Verifier: Independent validation via secondary model family (fresh re-pull)
    Verifier-->>Engine: Concurrence verdict / Hard-veto check
    end

    rect rgb(255, 245, 245)
    Note over Engine: Step 4: Scoring, Summation & Residual Mapping
    Engine->>Engine: Sum factor scores: Design Score + Operating Score
    Engine->>Engine: Derive overall rating: Effective / Partially Effective / Ineffective
    Engine->>Engine: Intersect with Inherent Risk on 2D Residual Matrix
    end

    Engine->>Gateway: Assemble output JSON + OpenTelemetry traces + HTML audit card
    Gateway-->>Client: 200 OK (Full Result with Traces)
```

### Multi-LLM Hierarchy & Roles

| Execution Stage | Primary Model | Resilient Fallback | Responsibilities |
| :--- | :--- | :--- | :--- |
| **1. Tool Investigation** | **Gemini 2.5 Flash** | **DeepInfra** (`zai-org/GLM-4.7`) | Reads unstructured evidence, issues dynamic tool calls, parses test logs, and formulates draft ratings. |
| **2. Self-Critique Review** | **Gemini 2.5 Flash** | **DeepInfra** (`zai-org/GLM-4.7`) | Adversarial pass challenging initial draft ratings against strict rubric boundary conditions. |
| **3. Verification Layer** | **Groq** (`llama-3.3-70b-versatile`) | **DeepInfra** (`GLM-4.7`) | Independent secondary model family checking for confirmation bias. Holds weakest-link hard-veto authority. |

---

## 3. Core Skills Reference (Reasoning Rules)

| Skill Code | Name | Invariants & Rules Enforced |
| :--- | :--- | :--- |
| **`SKILL-01`** | **Control Evidence Analysis** | • **Rule 1**: Operational reality overrules design on paper.<br>• **Rule 2**: Open high-priority issues outweigh passing test marks.<br>• **Rule 3**: Tests older than 180 days receive a confidence penalty. |
| **`SKILL-02`** | **Multi-Factor Inherent Triangulation** | • **Convergence Rule**: If 3+ factors share a rating, it establishes the baseline.<br>• **High-Water Mark Rule**: Critical/High financial loss or regulatory enforcement acts as a hard floor. |
| **`SKILL-04`** | **Semantic Record Filtering** | Distinguishes between directly linked risk records (`is_directly_linked_to_this_risk: true`) and general entity downstream issues to prevent cross-department false alarms. |
| **`SKILL-05`** | **Two-Pass Self-Critique & Reflection** | Independent second-opinion prompt explicitly asked to challenge first-pass conclusions before writeback. |
| **`SKILL-06`** | **Fast-Track Heuristics & Fingerprinting** | • Zero tests + zero issues $\rightarrow$ automatically assign weakest valid rating (`Ineffective`, Score: 1).<br>• Identical evidence fingerprint $\rightarrow$ carry forward prior closed rating without extra LLM spend. |
| **`SKILL-07`** | **Risk-Control Gap Analysis** | Compares controls against risk descriptions, classifies adequacy, isolates residual exposures, and drafts proposed control specifications. |
| **`SKILL-11`** | **Verification Layer & Hard Veto** | Isolated secondary LLM re-pulls raw evidence fresh from the data layer; ungrounded claims trigger an immediate audit flag. |
| **`SKILL-12`** | **Audit Trail HTML Rendering & Telemetry** | Generates OpenTelemetry trace spans, execution timings, and styled HTML audit cards stored in `auditTrail`. |

---

## 4. Agent 1: Risk Control Mapping Specification

### Mission
Evaluates a library of candidate controls against an enterprise risk. It identifies mitigating controls, carries forward existing links, rejects non-mitigating controls with technical business reasons, identifies residual coverage gaps, and suggests new controls to create.

### A. Input Payload
```json
{
  "agent": "risk-control-mapping",
  "sync": true,
  "data": {
    "risk": {
      "id": "RSK-101",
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
    "alreadyMappedControlIds": ["CTL-002"]
  }
}
```

### B. Trace Spans (OpenTelemetry Specification)
```json
{
  "traceId": "trace_rcm_89301294821",
  "agent": "risk-control-mapping",
  "totalDurationMs": 2724,
  "spans": [
    {
      "spanId": "span_rcm_ingest",
      "name": "adapter.ingest_payload",
      "durationMs": 4,
      "attributes": { "candidateControlsCount": 3, "alreadyMappedCount": 1 }
    },
    {
      "spanId": "span_rcm_llm_eval",
      "name": "llm.semantic_mapping",
      "model": "gemini-2.5-flash",
      "durationMs": 1420,
      "attributes": {
        "candidate_controls": ["CTL-001", "CTL-002", "CTL-003"],
        "decisions": {
          "CTL-001": "MATCH (Prevents unauthorized wire execution above threshold)",
          "CTL-002": "MATCH (Already mapped baseline)",
          "CTL-003": "REJECT (Workstation screen timeout does not mitigate SWIFT wire manipulation)"
        }
      }
    },
    {
      "spanId": "span_rcm_gaps",
      "name": "llm.gap_synthesis",
      "model": "gemini-2.5-flash",
      "durationMs": 890,
      "attributes": {
        "identified_gaps": [
          "Transfers below $50,000 lack secondary review",
          "No anomaly detection for off-hours transaction velocity"
        ]
      }
    },
    {
      "spanId": "span_rcm_verify",
      "name": "verification.dual_model_check",
      "model": "groq/llama-3.3-70b-versatile",
      "durationMs": 410,
      "attributes": { "verdict": "CONCUR", "hardVeto": false }
    }
  ]
}
```

### C. Output Response
```json
{
  "success": true,
  "readOnly": false,
  "message": "Mapped 2 control(s) to risk (1 new). Rejected 1 control(s).",
  "details": {
    "entityLabel": "Entity",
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
        "reason": "This is a preventive control that directly mitigates unauthorized transfers above the $50,000 threshold by enforcing segregation of duties."
      }
    ],
    "rejected": [
      {
        "sysId": "CTL-003",
        "name": "Clean Desk and Screen Lock Policy",
        "category": "Physical Security",
        "reason": "This is a general workstation hygiene policy that does not address transactional SWIFT wire manipulation or approval bypass."
      }
    ],
    "justification": "Dual authorization directly prevents high-value wire execution without second-level signoff, while daily SWIFT reconciliation detects settlement discrepancies.",
    "gaps": "Significant gaps remain: (1) No protection for transfers under $50,000 threshold; (2) No real-time anomaly detection for off-hours wire creation batches; (3) No multi-factor authentication specifically enforced at the SWIFT gateway interface.",
    "recommendations": "Implement automated heuristic transaction monitoring for high-frequency or anomalous outbound cross-border transfers under $50,000.",
    "narrative": "<b>SUMMARY:</b> Mapped 2 control(s) to this risk (1 already mapped from a previous run, 1 newly added). Rejected 1 control(s)...",
    "verified": true
  }
}
```

---

## 5. Agent 2: Inherent Risk Assessment Specification

### Mission
Evaluates gross risk exposure across structured dimensions (**Impact** and **Likelihood**) before mitigating controls. It investigates quantitative loss events, supervisory findings, and operational incident frequencies.

### A. Input Payload
```json
{
  "agent": "inherent-assessment",
  "sync": true,
  "data": {
    "risk": {
      "id": "RSK-102",
      "name": "Cross-Border Wire Fraud Exposure",
      "description": "Risk that internal or external actors initiate fraudulent or unauthorized SWIFT fund transfers.",
      "entity": "Commercial Banking Operations"
    },
    "assessment": {
      "id": "ASM-2026-01",
      "dimensions": {
        "impact": {
          "description": "Gross consequence to the bank before mitigating controls.",
          "factors": [
            {
              "id": "FAC-FIN",
              "name": "Financial Impact",
              "guidance": "Critical: >$5M; High: $1M–$5M; Moderate: $250k–$1M; Low: <$250k",
              "scale": ["Low", "Moderate", "High", "Critical"],
              "evidence": {
                "historicalLossAmount": 1250000,
                "lossEventCount": 2
              }
            },
            {
              "id": "FAC-REG",
              "name": "Regulatory Exposure",
              "guidance": "Critical: Enforcement action or fine >$1M; High: Formal supervisory finding (MRIA); Low: Advisory comment",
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
              "guidance": "High: Expected multiple times per year; Moderate: Once every 1–3 years; Low: Remote (< 5 years)",
              "scale": ["Low", "Moderate", "High"],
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

### B. Trace Spans (OpenTelemetry Specification)
```json
{
  "traceId": "trace_inh_4910283102",
  "agent": "inherent-assessment",
  "totalDurationMs": 3343,
  "spans": [
    {
      "spanId": "span_inh_normalize",
      "name": "adapter.normalize_factors",
      "durationMs": 3,
      "attributes": { "flattenedFactors": 3, "dimensions": ["impact", "likelihood"] }
    },
    {
      "spanId": "span_inh_loop_fin",
      "name": "llm.tool_loop.FAC-FIN",
      "model": "gemini-2.5-flash",
      "durationMs": 1180,
      "toolsCalled": [
        { "name": "get_factor_guidance", "output": { "guidance": "Critical: >$5M; High: $1M–$5M..." } },
        { "name": "get_financial_evidence", "output": { "totalExpectedLoss": 1250000, "eventsCount": 2 } },
        { "name": "submit_rating", "args": { "rating": "High", "score": 3 } }
      ]
    },
    {
      "spanId": "span_inh_loop_reg",
      "name": "llm.tool_loop.FAC-REG",
      "model": "gemini-2.5-flash",
      "durationMs": 1210,
      "toolsCalled": [
        { "name": "get_factor_guidance", "output": { "guidance": "High: Formal supervisory finding..." } },
        { "name": "get_entity_issues", "output": { "openIssuesCount": 2, "regulatoryActions": 1 } },
        { "name": "submit_rating", "args": { "rating": "High", "score": 3 } }
      ]
    },
    {
      "spanId": "span_inh_loop_freq",
      "name": "llm.tool_loop.FAC-FREQ",
      "model": "gemini-2.5-flash",
      "durationMs": 950,
      "toolsCalled": [
        { "name": "get_factor_guidance", "output": { "guidance": "High: Expected multiple times per year..." } },
        { "name": "submit_rating", "args": { "rating": "High", "score": 3 } }
      ]
    }
  ]
}
```

### C. Output Response
```json
{
  "success": true,
  "readOnly": false,
  "message": "Assessed 3 inherent factors.",
  "details": [
    {
      "factor": "Financial Impact",
      "factorSysId": "FAC-FIN",
      "action": "assessed",
      "rating": "High",
      "score": 3,
      "justification": "WHY THIS RATING WAS CHOSEN: Evaluated historical loss evidence showing 2 loss events totaling $1,250,000, which directly falls into the $1M–$5M High rubric band.\nHOW ACCURATE & GROUNDED: Grounded in 2 verified risk loss records.\nCONCLUSION: Inherent financial exposure is High.",
      "comment": "🔍 EMA INVESTIGATION — Inherent Risk Factor Assessment\n\nRating: High\nConfidence: Grounded...",
      "auditTrail": "🔍 EMA INVESTIGATION (TECHNICAL / AUDIT TRAIL)...",
      "verified": true,
      "readOnly": false
    },
    {
      "factor": "Regulatory Exposure",
      "factorSysId": "FAC-REG",
      "action": "assessed",
      "rating": "High",
      "score": 3,
      "justification": "WHY THIS RATING WAS CHOSEN: There are 2 open formal supervisory findings and 1 active regulatory enforcement action under investigation, matching the High rubric criteria.\nHOW ACCURATE & GROUNDED: Grounded in compliance records.\nCONCLUSION: Regulatory exposure is High.",
      "comment": "🔍 EMA INVESTIGATION — Inherent Risk Factor Assessment\n\nRating: High\nConfidence: Grounded...",
      "auditTrail": "🔍 EMA INVESTIGATION (TECHNICAL / AUDIT TRAIL)...",
      "verified": true,
      "readOnly": false
    },
    {
      "factor": "Frequency of Occurrence",
      "factorSysId": "FAC-FREQ",
      "action": "assessed",
      "rating": "High",
      "score": 3,
      "justification": "WHY THIS RATING WAS CHOSEN: 4 recorded operational incidents over the past cycle indicates the event occurs multiple times per year, matching the High frequency rubric.\nHOW ACCURATE & GROUNDED: Grounded in 4 incident records.\nCONCLUSION: Occurrence probability is High.",
      "comment": "🔍 EMA INVESTIGATION — Inherent Risk Factor Assessment\n\nRating: High\nConfidence: Grounded...",
      "auditTrail": "🔍 EMA INVESTIGATION (TECHNICAL / AUDIT TRAIL)...",
      "verified": true,
      "readOnly": false
    }
  ]
}
```

---

## 6. Agent 3: Control Effectiveness Assessment Specification

### Mission
Evaluates mitigating controls across two distinct factors: **Control Design** (`FAC-CTL-DESIGN`) and **Operating Effectiveness** (`FAC-CTL-OPERATING`). It sums factor scores, assigns overall control ratings, and calculates residual risk mitigation offsets.

### A. Input Payload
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
        "description": "All public and client-facing market announcements must be independently verified and approved by compliance before release.",
        "factors": [
          {
            "id": "FAC-CTL-DESIGN",
            "name": "Control Design",
            "guidance": "Effective: Control design adequately prevents or detects the risk scenario on paper with clear segregation of duties; Ineffective: Control design has structural blindspots or policy gaps.",
            "scale": [
              "Effective",
              "Needs Improvement",
              "Ineffective"
            ],
            "controlTest": {
              "testNumber": "CT-DES-01",
              "testName": "Design Adequacy Evaluation",
              "status": "Failed",
              "effectiveness": "InEffective",
              "notes": "Policy explicitly mandates compliance approval prior to external dissemination."
            }
          },
          {
            "id": "FAC-CTL-OPERATING",
            "name": "Operating Effectiveness",
            "guidance": "Effective: Operating tests passed with zero exceptions and no open high-severity issues; Ineffective: Operating test failed or open high-priority issues exist.",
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
                  "desc": "Operating breakdown: Two market bulletins were released without compliance signoff during system downtime.",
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

### B. Trace Spans (OpenTelemetry Specification)
```json
{
  "traceId": "trace_ctl_9018237198",
  "agent": "control-effectiveness",
  "totalDurationMs": 2732,
  "spans": [
    {
      "spanId": "span_ctl_partition",
      "name": "adapter.partition_evidence",
      "durationMs": 5,
      "attributes": {
        "CTL-001___FAC-CTL-DESIGN": { "test": "CT-DES-01", "status": "Failed" },
        "CTL-001___FAC-CTL-OPERATING": { "test": "CT-OPE-01", "status": "Failed", "issuesCount": 1 }
      }
    },
    {
      "spanId": "span_ctl_loop_design",
      "name": "llm.investigation.FAC-CTL-DESIGN",
      "model": "gemini-2.5-flash",
      "durationMs": 1320,
      "toolsCalled": [
        { "name": "get_control_details", "output": { "name": "Dual Authorization..." } },
        { "name": "get_test_evidence", "output": { "testName": "Design Adequacy Evaluation", "status": "Failed" } },
        { "name": "submit_assessment", "args": { "rating": "Ineffective", "score": 1 } }
      ]
    },
    {
      "spanId": "span_ctl_loop_operating",
      "name": "llm.investigation.FAC-CTL-OPERATING",
      "model": "gemini-2.5-flash",
      "durationMs": 1410,
      "toolsCalled": [
        { "name": "get_test_evidence", "output": { "testName": "Operating Execution Sample Test", "status": "Failed" } },
        { "name": "get_associated_issues", "output": { "openIssues": [{ "number": "ISS-102", "priority": "High" }] } },
        { "name": "submit_assessment", "args": { "rating": "Ineffective", "score": 1 } }
      ]
    },
    {
      "spanId": "span_ctl_engine_sum",
      "name": "engine.score_summation",
      "durationMs": 2,
      "attributes": {
        "designScore": 1,
        "operatingScore": 1,
        "overallScore": 2,
        "maxPossibleScore": 6,
        "minPossibleScore": 2,
        "overallRating": "Ineffective"
      }
    }
  ]
}
```

### C. Output Response
```json
{
  "success": true,
  "readOnly": false,
  "agent": "control-effectiveness",
  "platform": "in_memory",
  "instanceId": "in_memory",
  "jobId": "job_1794516803567_389qk0",
  "adapterDiagnostics": {
    "instanceId": "in_memory",
    "mode": "direct_payload",
    "useLive": false,
    "instanceUrlConfigured": true,
    "authConfigured": true
  },
  "result": {
    "success": true,
    "readOnly": false,
    "message": "Processed 1 control(s) across 2 factor(s). Overall control score(s): Dual Authorization and Review for Market Communications=2 (Ineffective).",
    "controls": [
      {
        "control": "Dual Authorization and Review for Market Communications",
        "controlSysId": "CTL-001",
        "overallScore": 2,
        "overallRating": "Ineffective",
        "maxPossibleScore": 6,
        "minPossibleScore": 2,
        "scoreBreakdown": "Control Design: 1 (Ineffective) + Operating Effectiveness: 1 (Ineffective) = 2 (out of 6)",
        "overallJustification": "Overall control effectiveness score is 2 (Ineffective), calculated from the sum of assessed factors: Control Design: 1 (Ineffective) + Operating Effectiveness: 1 (Ineffective) = 2 (out of 6).\n• Control Design assessed as Ineffective (score: 1).\n• Operating Effectiveness assessed as Ineffective (score: 1).",
        "factors": [
          {
            "factor": "Control Design",
            "factorSysId": "FAC-CTL-DESIGN",
            "rating": "Ineffective",
            "score": 1,
            "justification": "The Control Design for 'Dual Authorization and Review for Market Communications' is rated as Ineffective. The Design Adequacy Evaluation (CT-DES-01) resulted in a 'Failed' status and an 'Ineffective' rating, indicating structural policy gaps."
          },
          {
            "factor": "Operating Effectiveness",
            "factorSysId": "FAC-CTL-OPERATING",
            "rating": "Ineffective",
            "score": 1,
            "justification": "The operating effectiveness is rated as Ineffective because Operating Execution Sample Test (CT-OPE-01) failed with high-priority issue ISS-102 confirming 2 market bulletins were released without compliance approval."
          }
        ],
        "action": "assessed",
        "verified": true,
        "readOnly": false
      }
    ],
    "details": [
      {
        "control": "Dual Authorization and Review for Market Communications",
        "controlSysId": "CTL-001",
        "overallScore": 2,
        "overallRating": "Ineffective",
        "maxPossibleScore": 6,
        "minPossibleScore": 2,
        "scoreBreakdown": "Control Design: 1 (Ineffective) + Operating Effectiveness: 1 (Ineffective) = 2 (out of 6)",
        "overallJustification": "Overall control effectiveness score is 2 (Ineffective), calculated from the sum of assessed factors: Control Design: 1 (Ineffective) + Operating Effectiveness: 1 (Ineffective) = 2 (out of 6).\n• Control Design assessed as Ineffective (score: 1).\n• Operating Effectiveness assessed as Ineffective (score: 1).",
        "factors": [
          {
            "factor": "Control Design",
            "factorSysId": "FAC-CTL-DESIGN",
            "rating": "Ineffective",
            "score": 1,
            "justification": "The Control Design for 'Dual Authorization and Review for Market Communications' is rated as Ineffective. The Design Adequacy Evaluation (CT-DES-01) resulted in a 'Failed' status and an 'Ineffective' rating, indicating structural policy gaps."
          },
          {
            "factor": "Operating Effectiveness",
            "factorSysId": "FAC-CTL-OPERATING",
            "rating": "Ineffective",
            "score": 1,
            "justification": "The operating effectiveness is rated as Ineffective because Operating Execution Sample Test (CT-OPE-01) failed with high-priority issue ISS-102 confirming 2 market bulletins were released without compliance approval."
          }
        ],
        "action": "assessed",
        "verified": true,
        "readOnly": false
      }
    ]
  },
  "logs": []
}
```

---

## 7. Scoring, Summation & Residual Risk Matrix

### A. Factor Scoring Engine (GRC Standard Polarity)
Scores are mapped automatically using monotonic polarity (higher score = stronger mitigation):

| Rating Band | 3-Point Scale | 2-Point Scale | Empirical Criteria |
| :--- | :---: | :---: | :--- |
| **Effective** | **3** | **2** | 0 test sample exceptions, 0 open high-severity issues, complete policy coverage. |
| **Partially Effective / Needs Improvement** | **2** | — | Minor deficiencies, isolated sample exceptions, low-severity findings. |
| **Ineffective** | **1** | **1** | Test failure, structural policy blindspot, or unclosed high-severity issues. |

### B. Mathematical Summation
$$\text{Overall Control Score} = \text{Score}_{\text{Design}} + \text{Score}_{\text{Operating}}$$
* **Min Score**: $1 + 1 =$ **`2`** *(Both Ineffective)*
* **Max Score**: $3 + 3 =$ **`6`** *(Both Effective)*

### C. Overall Control Rating Logic
* **All Ineffective**: If all factors are Ineffective $\rightarrow$ Rating = **`Ineffective`**.
* **All Effective**: If all factors are Effective $\rightarrow$ Rating = **`Effective`**.
* **Mixed (Effective + Ineffective)**: Rating = **`Partially Effective`**.
* **Normalized Ratio for Multi-Tier Scales**:
  $$\text{Ratio} = \frac{\text{Overall Score} - \text{Min}}{\text{Max} - \text{Min}}$$
  * $\text{Ratio} \ge 0.75 \implies$ **`Effective`**
  * $0.25 < \text{Ratio} < 0.75 \implies$ **`Partially Effective`**
  * $\text{Ratio} \le 0.25 \implies$ **`Ineffective`**

### D. Standard 2D Residual Matrix Intersection
$$\text{Residual Risk} = \text{Inherent Exposure} - \text{Overall Control Mitigation}$$

| Inherent Risk | Overall Control Effectiveness | Tier Offset | Final Residual Risk |
| :--- | :--- | :---: | :--- |
| **High** | **Effective** | Reduces 2 tiers | **Low** |
| **High** | **Partially Effective** | Reduces 1 tier | **Moderate** |
| **High** | **Ineffective** | 0 tiers (No mitigation) | **High** *(Unmitigated)* |

---

## 8. AI Evals Benchmark & Golden Test Suite

### A. The 4 Quantitative Evals Metrics

| Metric | Target | Evaluation Method |
| :--- | :---: | :--- |
| **1. Classification Accuracy** | **$\ge 98\%$** | Does the model pick the exact rubric tier for given evidence counts across 50+ benchmark cases? |
| **2. Faithfulness / Groundedness** | **$100\%$** | Zero hallucinations; every claim in the justification traces to an input evidence record. |
| **3. Citation Precision & Recall** | **$100\%$** | Cites records by Name $\rightarrow$ Number $\rightarrow$ ID priority without leaking raw 32-character hex keys. |
| **4. Negative Distractor Immunity** | **$100\%$** | Unrelated entity issues are ignored (`is_directly_linked_to_this_risk: false`). |

### B. Automated Postman / Newman Evals Test Script

Add this to the **Tests** tab of your Postman request to automatically validate runs:

```javascript
pm.test("Status code is 200 OK", function () {
    pm.response.to.have.status(200);
});

const res = pm.response.json();

pm.test("Evals Metric 1: Deterministic Score Summation", function () {
    const ctrl = res.result.controls[0];
    const designScore = ctrl.factors.find(f => f.factor.includes("Design")).score;
    const opeScore = ctrl.factors.find(f => f.factor.includes("Operating")).score;
    pm.expect(ctrl.overallScore).to.eql(designScore + opeScore);
});

pm.test("Evals Metric 2: Polarity Rating Rule Adherence", function () {
    const ctrl = res.result.controls[0];
    if (ctrl.overallScore === 6) {
        pm.expect(ctrl.overallRating).to.eql("Effective");
    } else if (ctrl.overallScore <= 2) {
        pm.expect(ctrl.overallRating).to.eql("Ineffective");
    } else {
        pm.expect(ctrl.overallRating).to.eql("Partially Effective");
    }
});

pm.test("Evals Metric 3: Identifier Citation Guard (No Raw Hex Leaks)", function () {
    const justification = JSON.stringify(res.result.details);
    const hexRegex = /\b[0-9a-f]{32}\b/i;
    pm.expect(hexRegex.test(justification)).to.be.false;
});
```
