# AI Agent Evaluation & Trace Specification (`EVALS_SPECIFICATION.md`)

This document serves as the canonical technical specification for the **AI Evaluations (Evals) Team**, **Enterprise Architects**, and **Risk Engineering Leads**. It provides the complete end-to-end schemas, execution sequences, OpenTelemetry trace spans, and benchmark assertions for the core GRC agents:
1. **Risk Control Mapping Agent (`risk-control-mapping`)**
2. **Inherent Risk Assessment Agent (`inherent-assessment`)**
3. **Control Effectiveness Assessment Agent (`control-effectiveness`)**
4. **LLR Obligation Mapping Agent (`lrr-obligation-mapping` / `llr-obligation-mapping` / `authority-document-citation`)**
5. **Process-to-Risk Mapping Agent (`process-risk-mapping` / `process-to-risk-mapping`)**

---

## 📑 Table of Contents
1. [Endpoint & Invocation Contract](#1-endpoint--invocation-contract)
2. [End-to-End Multi-LLM Execution Sequence](#2-end-to-end-multi-llm-execution-sequence)
3. [Core Skills Reference (Reasoning Rules)](#3-core-skills-reference-reasoning-rules)
4. [Agent 1: Risk Control Mapping Specification](#4-agent-1-risk-control-mapping-specification)
5. [Agent 2: Inherent Risk Assessment Specification](#5-agent-2-inherent-risk-assessment-specification)
6. [Agent 3: Control Effectiveness Assessment Specification](#6-agent-3-control-effectiveness-assessment-specification)
7. [Scoring, Summation & Residual Risk Matrix](#7-scoring-summation--residual-risk-matrix)
8. [Agent 4: LLR Obligation Mapping Specification](#8-agent-4-llr-obligation-mapping-specification)
9. [Agent 5: Process-to-Risk Mapping Specification](#9-agent-5-process-to-risk-mapping-specification)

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

> [!NOTE]
> **Groq Operational Architecture & Active Verification Role**:
> - **Primary Verifier (`SKILL-11`)**: Groq is actively wired into the pipeline via `GroqLLMClient` (`GROQ_API_KEY` configured) targeting Meta's `llama-3.3-70b` on Groq's high-throughput LPU hardware. It executes with sub-500ms latency. In keeping with the architectural rule *"The producer never grades its own work"*, Groq operates out-of-family from the primary producer (Gemini) to cross-examine drafted justifications against raw evidence.
> - **Zero-Downtime Resilience Fallback**: If Google Gemini encounters rate limits (HTTP 429), timeouts, or service interruptions, the system transparently routes structured output generation through Groq / DeepInfra to guarantee zero downtime.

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

#### Detailed Span-by-Span Execution & Model Breakdown

1. **`span_rcm_ingest` (`adapter.ingest_payload` — In-Memory Adapter, 4ms)**:
   - Ingests and validates the raw JSON payload.
   - Registers unique object identifiers (`RSK-101`, `CTL-001`, `CTL-002`, `CTL-003`) and segregates previously mapped baseline controls (`CTL-002`) from unmapped candidate controls (`CTL-001`, `CTL-003`).

2. **`span_rcm_llm_eval` (`llm.semantic_mapping` — Google Gemini 2.5 Flash, 1420ms)**:
   - **Primary Producer Semantic Evaluation Pass**: Gemini investigates each candidate control against the target risk (*Cross-Border Wire Fraud Exposure*):
     - **`CTL-001` (Dual Authorization)** $\rightarrow$ **`MATCH`**: Identifies that requiring independent secondary authorization for transfers exceeding \$50,000 directly provides preventive mitigation against unauthorized SWIFT execution by enforcing segregation of duties.
     - **`CTL-002` (Daily SWIFT Ledger Reconciliation)** $\rightarrow$ **`MATCH`**: Preserved from the baseline run; provides detective verification between core banking wire messages and SWIFT settlement confirmations.
     - **`CTL-003` (Clean Desk / Screen Lock)** $\rightarrow$ **`REJECT`**: Correctly determines that locking a workstation after 5 minutes is a generic workstation hygiene rule that does **not** stop fraudulent wire manipulation, internal collusion, or limit bypass.

3. **`span_rcm_gaps` (`llm.gap_synthesis` — Google Gemini 2.5 Flash, 890ms)**:
   - **Residual Coverage & Gap Identification Pass (`SKILL-07`)**: Rather than assuming total mitigation because 2 controls matched, the model critically analyzes remaining exposures:
     - *Sub-Threshold Exposure*: Transfers under \$50,000 lack secondary review, exposing the institution to transaction structuring/smurfing attacks.
     - *Velocity & Timing Blindspots*: Lack of automated real-time heuristic anomaly detection for high-frequency or off-hours wire creation batches.
     - Synthesizes concrete recommendations for transaction monitoring tools to present to executive auditors.

4. **`span_rcm_verify` (`verification.dual_model_check` — Groq / Llama-3.3-70B, 410ms)**:
   - **Independent Verification Gate (`SKILL-11`)**:
     - **Active Model**: Meta Llama-3.3-70B running on Groq's low-latency LPU hardware.
     - **Why Groq?**: Eliminates confirmation bias and shared blind spots. The producer (Gemini) never grades its own work. Groq serves as an external auditor.
     - **Verification Checks**: Independently cross-examines the candidate descriptions against Gemini's output to verify: (1) Did Gemini fabricate facts or thresholds not in the text? (2) Is rejecting `CTL-003` and matching `CTL-001` logically consistent?
     - **Verdict**: `"verdict": "CONCUR"`, `"hardVeto": false`. Groq concurs with the findings, allowing the payload to be stamped with `"verified": true`. If a contradiction had occurred, Groq would issue `"hardVeto": true` and flag the run for human review.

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
    },
    {
      "spanId": "span_inh_triangulate",
      "name": "engine.triangulation",
      "durationMs": 2,
      "attributes": {
        "factorsAssessed": 3,
        "ratings": ["High", "High", "High"],
        "convergenceRuleMatched": true,
        "highWaterMarkRuleTriggered": false,
        "inherentRiskRating": "High"
      }
    },
    {
      "spanId": "span_inh_verify",
      "name": "verification.dual_model_check",
      "model": "groq/llama-3.3-70b-versatile",
      "durationMs": 390,
      "attributes": { "verdict": "CONCUR", "hardVeto": false }
    }
  ]
}
```

#### Detailed Span-by-Span Execution & Model Breakdown

1. **`span_inh_normalize` (`adapter.normalize_factors` — In-Memory Adapter, 3ms)**:
   - Partitions the assessment payload into structured Impact and Likelihood factor queues.
   - Normalizes flexible key formats (e.g. converting natural language loss expressions like `"3million"` to numerical values and binding `historicalLossAmount`).

2. **`span_inh_loop_fin` (`llm.tool_loop.FAC-FIN` — Google Gemini 2.5 Flash, 1180ms)**:
   - **Financial Impact Investigation Tool Loop**:
     - *Tool 1 (`get_factor_guidance`)*: Dynamically pulls rubric guidance bands (`Critical: >$5M; High: $1M–$5M; Moderate: $250k–$1M; Low: <$250k`).
     - *Tool 2 (`get_financial_evidence`)*: Retrieves 2 historical risk loss events totaling \$1,250,000.
     - *Tool 3 (`submit_rating`)*: Evaluates that \$1,250,000 unambiguously falls into the \$1M–\$5M bracket and commits rating **`High`** (score: 3) with an audit justification citing exact loss figures.

3. **`span_inh_loop_reg` (`llm.tool_loop.FAC-REG` — Google Gemini 2.5 Flash, 1210ms)**:
   - **Regulatory Exposure Investigation Tool Loop**:
     - *Tool 1 (`get_factor_guidance`)*: Retrieves regulatory criteria (`Critical: Formal fine >$1M; High: Formal supervisory finding / MRIA`).
     - *Tool 2 (`get_entity_issues`)*: Discovers 2 open supervisory findings and 1 active regulatory enforcement inquiry.
     - *Tool 3 (`submit_rating`)*: Matches the supervisory finding threshold and commits rating **`High`** (score: 3).

4. **`span_inh_loop_freq` (`llm.tool_loop.FAC-FREQ` — Google Gemini 2.5 Flash, 950ms)**:
   - **Occurrence Frequency Investigation Tool Loop**:
     - *Tool 1 (`get_factor_guidance`)*: Retrieves likelihood scale (`High: Expected multiple times per year`).
     - *Tool 2 (`submit_rating`)*: Evaluates that 4 recorded operational incidents over the past assessment cycle exceeds the multi-event threshold, committing rating **`High`** (score: 3).

5. **`span_inh_triangulate` (`engine.triangulation` — Triangulation Engine, 2ms)**:
   - **Multi-Factor Triangulation Pass (`SKILL-02`)**:
     - *Convergence Rule*: Evaluates agreement across all 3 factors. With 3 out of 3 factors rated `High`, convergence is established deterministically.
     - *High-Water Mark Rule*: Verifies that no single outlier reached `Critical`. Baseline Inherent Risk is finalized as **`High`**.

6. **`span_inh_verify` (`verification.dual_model_check` — Groq / Llama-3.3-70B, 390ms)**:
   - **Independent Verification Gate (`SKILL-11`)**:
     - **Active Model**: Meta Llama-3.3-70B on Groq LPUs.
     - **Verification Checks**: Independently re-pulls raw loss events and exam findings. Cross-validates that the \$1,250,000 loss was not hallucinated and mathematically satisfies the \$1M–\$5M rubric tier.
     - **Verdict**: `"verdict": "CONCUR"`, `"hardVeto": false`. Confirms the inherent rating is factually grounded.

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
    },
    {
      "spanId": "span_ctl_verify",
      "name": "verification.dual_model_check",
      "model": "groq/llama-3.3-70b-versatile",
      "durationMs": 430,
      "attributes": { "verdict": "CONCUR", "hardVeto": false }
    }
  ]
}
```

#### Detailed Span-by-Span Execution & Model Breakdown

1. **`span_ctl_partition` (`adapter.partition_evidence` — In-Memory Adapter, 5ms)**:
   - Ingests the control definition (`CTL-001`) and partitions evidence between **Control Design** (`CT-DES-01`) and **Operating Effectiveness** (`CT-OPE-01` + `ISS-102`).

2. **`span_ctl_loop_design` (`llm.investigation.FAC-CTL-DESIGN` — Google Gemini 2.5 Flash, 1320ms)**:
   - **Design Adequacy Investigation**:
     - *Tool 1 (`get_control_details`)*: Retrieves control description and policy scope.
     - *Tool 2 (`get_test_evidence`)*: Reads Design Adequacy Evaluation `CT-DES-01`, observing a `Failed` status and `InEffective` assessment due to structural policy blind spots.
     - *Tool 3 (`submit_assessment`)*: Commits factor rating **`Ineffective`** (score: 1), generating an audit rationale grounded in the failed test record.

3. **`span_ctl_loop_operating` (`llm.investigation.FAC-CTL-OPERATING` — Google Gemini 2.5 Flash, 1410ms)**:
   - **Operating Effectiveness Investigation**:
     - *Tool 1 (`get_test_evidence`)*: Reads Operating Execution Sample Test `CT-OPE-01`, noting a test execution failure.
     - *Tool 2 (`get_associated_issues`)*: Cross-references open GRC issue `ISS-102` (High priority) confirming 2 market communications were disseminated without mandatory compliance signoff.
     - *Tool 3 (`submit_assessment`)*: Applies **`SKILL-01`** (empirical operating failure and open issues overrule theoretical paper design), committing rating **`Ineffective`** (score: 1).

4. **`span_ctl_engine_sum` (`engine.score_summation` — Scoring Engine, 2ms)**:
   - **Deterministic Summation & Rating Engine**:
     - Computes: $\text{Overall Score} = \text{Score}_{\text{Design}} (1) + \text{Score}_{\text{Operating}} (1) = 2$ (out of 6).
     - Resolves overall rating: Adheres to polarity rating logic where all factors evaluated as `Ineffective` yield an overall control rating of **`Ineffective`**.

5. **`span_ctl_verify` (`verification.dual_model_check` — Groq / Llama-3.3-70B, 430ms)**:
   - **Independent Verification Gate (`SKILL-11`)**:
     - **Active Model**: Meta Llama-3.3-70B running on Groq LPUs.
     - **Verification Checks**: Independently re-pulls test execution history and open issue records. Verifies arithmetic ($1 + 1 = 2$), confirms that `CT-DES-01` and `ISS-102` are cited with friendly numbers rather than raw database hex IDs, and checks that no contradictory ratings were committed.
     - **Verdict**: `"verdict": "CONCUR"`, `"hardVeto": false`. Approves the output with `"verified": true`.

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

## 8. Agent 4: LLR Obligation Mapping Specification

### Mission
Decomposes regulatory authority documents (`REG-`) into granular, single-duty enforceable compliance obligations (`OBL-`) under **FEM-RD-01 through FEM-RD-10** (`AuthorityDocumentCitationAgent`). Separates enforceable duties from non-duty text (definitions, preambles, commentary), detects duplicates against the existing obligation library, tracks version deltas, and preserves `readOnly: true` dry-run isolation.

* **Accepted `agent` identifiers**: `"lrr-obligation-mapping"`, `"llr-obligation-mapping"`, `"authority-document-citation"`, `"regulatory-decomposition"`

### A. Input Payload
```json
{
  "agent": "llr-obligation-mapping",
  "platform": "servicenow",
  "targetId": "auth_doc_002",
  "instanceId": "instance_004",
  "sync": true,
  "readOnly": true,
  "rawText": "Section 4.1: Firms must encrypt customer PII at rest and in transit. Section 4.2 (Definition): 'Customer PII' means any non-public personal information...",
  "url": "https://regulator.example.gov/rules/section-4",
  "scenario": "greenfield_build",
  "previousVersionDocSysId": ""
}
```

### B. Trace Spans (OpenTelemetry Specification)
```json
{
  "traceId": "trace_llr_74192038412",
  "agent": "llr-obligation-mapping",
  "totalDurationMs": 3180,
  "spans": [
    {
      "spanId": "span_llr_ingest",
      "name": "adapter.ingest_authority_document",
      "durationMs": 12,
      "attributes": { "targetId": "auth_doc_002", "scenario": "greenfield_build", "existingLibraryCount": 42, "readOnly": true }
    },
    {
      "spanId": "span_llr_decompose",
      "name": "llm.regulatory_decomposition",
      "model": "gemini-2.5-flash",
      "durationMs": 1840,
      "attributes": {
        "decomposedCount": 1,
        "nonDutyCount": 1,
        "decisions": {
          "Section 4 > § 4.1": "OBLIGATION (Single-duty: Encrypt customer PII at rest and in transit — in_scope)",
          "Section 4 > § 4.2": "NON_DUTY (Definition clause excluded with reason)"
        }
      }
    },
    {
      "spanId": "span_llr_dedup_delta",
      "name": "llm.dedup_and_delta",
      "model": "gemini-2.5-flash",
      "durationMs": 890,
      "attributes": {
        "deltaSummary": { "added": 1, "amended": 0, "withdrawn": 0, "unchanged": 0 },
        "duplicate_status": "unique"
      }
    },
    {
      "spanId": "span_llr_verify",
      "name": "verification.dual_model_check",
      "model": "groq/llama-3.3-70b-versatile",
      "durationMs": 438,
      "attributes": { "verdict": "CONCUR", "hardVeto": false }
    }
  ]
}
```

#### Detailed Span-by-Span Execution & Model Breakdown

1. **`span_llr_ingest` (`adapter.ingest_authority_document` — Platform / In-Memory Adapter, 12ms)**:
   - Fetches the authority document record (`getAuthorityDocumentDetails`) or uses `rawText` / `structuredFeed` / `url`.
   - Loads existing obligation library records (`getAllObligations`) for duplicate detection (`FEM-RD-05`) and optional prior document version (`FEM-RD-06`).

2. **`span_llr_decompose` (`llm.regulatory_decomposition` — Google Gemini 2.5 Flash, 1840ms)**:
   - **Single-Duty Extraction (`FEM-RD-02`, `FEM-RD-03`)**: Splits multi-duty passages into atomic enforceable duties while preserving full hierarchy in `citation_reference` (`Section 4 > § 4.1`).
   - **Non-Duty Classification (`FEM-RD-04`)**: Isolates definitions, scope statements, recitals, and commentary into `classifiedNonDuties[]` with explicit `exclusion_reason` rather than silently dropping text.
   - **Applicability Reasoning (`FEM-RD-07`)**: Assigns `in_scope` or `out_of_scope` with per-obligation `applicability_rationale`.

3. **`span_llr_dedup_delta` (`llm.dedup_and_delta` — Google Gemini 2.5 Flash, 890ms)**:
   - **Duplicate & Delta Analysis (`FEM-RD-05`, `FEM-RD-06`)**: Classifies each duty as `unique`, `exact_duplicate`, or `near_duplicate` against the library and computes `added / amended / withdrawn / unchanged` counts.
   - **Read-Only Guard**: When `readOnly: true`, `saveDecomposedObligations`, `writeAuthorityDocumentSummary`, and `writeObservabilityTrace` are skipped.

4. **`span_llr_verify` (`verification.dual_model_check` — Groq / Llama-3.3-70B, 438ms)**:
   - **Independent Verification Gate (`SKILL-11`)**: Cross-examines extracted duties and `applicability_rationale` against the raw regulatory passage to confirm no fabricated duties or misclassified definitions (`hardVeto: false`).

### C. Output Response
```json
{
  "success": true,
  "readOnly": true,
  "message": "Decomposed 1 single-duty obligation(s) (1 proposed new, 0 linked existing), classified 1 non-obligation item(s) (read-only mode)",
  "details": {
    "authorityName": "Customer Data Protection Regulation",
    "scenario": "greenfield_build",
    "isFirstPassGreenfield": true,
    "documentUrl": "https://regulator.example.gov/rules/section-4",
    "suggestedDate": "2026-12-09",
    "urlExtractionStatus": "",
    "decomposedCount": 1,
    "nonDutyCount": 1,
    "existingMapped": 0,
    "newCreated": 1,
    "deltaSummary": {
      "added": 1,
      "amended": 0,
      "withdrawn": 0,
      "unchanged": 0
    },
    "decomposedObligations": [
      {
        "duty": "Encrypt all customer PII at rest and in transit across all production systems.",
        "citation_reference": "Section 4 > § 4.1",
        "source_snippet": "Firms must encrypt customer PII at rest and in transit.",
        "proposed_name": "Customer PII Encryption Obligation",
        "proposed_description": "Ensure customer PII is encrypted at rest and in transit across all databases and pipelines.",
        "applicability_proposal": "in_scope",
        "applicability_rationale": "Applies directly to broker-dealer systems storing or transmitting customer PII.",
        "duplicate_status": "unique",
        "linked_existing_sys_id": "",
        "linked_existing_name": "",
        "change_type": "added",
        "change_rationale": "New enforceable duty extracted from Section 4.1."
      }
    ],
    "classifiedNonDuties": [
      {
        "category": "definition",
        "section_reference": "Section 4 > § 4.2",
        "text_snippet": "'Customer PII' means any non-public personal information...",
        "exclusion_reason": "Definitional clause establishing scope terminology rather than an enforceable duty."
      }
    ],
    "staleObligations": [],
    "feedDivergences": [],
    "coverageSummary": "All sections decomposed with hierarchy preserved.",
    "narrative": "<b>REGULATORY DECOMPOSITION & OBLIGATION MAPPING SUMMARY (FEM-RD-01 to FEM-RD-10):</b>..."
  }
}
```

---

## 9. Agent 5: Process-to-Risk Mapping Specification

### Mission
Evaluates enterprise risks belonging to a business process's owning **entities / business units** against the process details (`ProcessRiskMappingAgent`). Strictly enforces **FEM v1.2** (`process --exposed_to--> risk`; never maps `process -> control` directly), carries forward existing links idempotently, rejects non-applicable risks with grounded reasons, and identifies residual process risk gaps.

* **Accepted `agent` identifiers**: `"process-risk-mapping"`, `"process-to-risk-mapping"`

### A. Input Payload
```json
{
  "agent": "process-risk-mapping",
  "platform": "in_memory",
  "sync": true,
  "readOnly": true,
  "data": {
    "process": {
      "id": "PRC-001",
      "name": "Pay Roll Process",
      "description": "End-to-end employee salary calculation, tax withholding, and direct deposit disbursement.",
      "category": "Business Process",
      "owner": "Head of Payroll Operations",
      "profileSysId": "ENT-US-INC",
      "profileName": "US Inc."
    },
    "risks": [
      {
        "id": "RSK-101",
        "name": "Unauthorized payroll disbursement or ghost employee fraud",
        "description": "Risk of fraudulent payroll edits or unapproved bank account changes leading to improper salary payouts.",
        "category": "Operational",
        "profileSysId": "ENT-US-INC",
        "profileName": "US Inc."
      },
      {
        "id": "RSK-102",
        "name": "Front-running of large client credit orders",
        "description": "Trading desk personnel trade ahead of material client block orders.",
        "category": "Market Conduct",
        "profileSysId": "ENT-US-INC",
        "profileName": "US Inc."
      }
    ],
    "alreadyMappedRiskIds": []
  }
}
```
*(For live ServiceNow execution: omit `data` and pass `"platform": "servicenow"`, `"targetId": "<sn_risk_process.sys_id>"`, `"instanceId": "instance_004"`.)*

### B. Trace Spans (OpenTelemetry Specification)
```json
{
  "traceId": "trace_prm_51902837411",
  "agent": "process-risk-mapping",
  "totalDurationMs": 2410,
  "spans": [
    {
      "spanId": "span_prm_ingest",
      "name": "adapter.ingest_process_and_entity_risks",
      "durationMs": 8,
      "attributes": { "processId": "PRC-001", "entities": ["US Inc."], "candidateRisksCount": 2, "alreadyMappedCount": 0 }
    },
    {
      "spanId": "span_prm_llm_eval",
      "name": "llm.process_risk_mapping",
      "model": "gemini-2.5-flash",
      "durationMs": 1310,
      "attributes": {
        "candidate_risks": ["RSK-101", "RSK-102"],
        "decisions": {
          "RSK-101": "MATCH (Direct exposure to payroll edits and unauthorized salary payouts)",
          "RSK-102": "REJECT (Trading-desk market conduct risk unrelated to employee payroll)"
        }
      }
    },
    {
      "spanId": "span_prm_gaps",
      "name": "llm.gap_synthesis",
      "model": "gemini-2.5-flash",
      "durationMs": 680,
      "attributes": {
        "identified_gaps": [
          "No payroll tax-withholding compliance risk in US Inc. register",
          "No employee PII privacy exposure risk mapped"
        ]
      }
    },
    {
      "spanId": "span_prm_verify",
      "name": "verification.dual_model_check",
      "model": "groq/llama-3.3-70b-versatile",
      "durationMs": 412,
      "attributes": { "verdict": "CONCUR", "hardVeto": false }
    }
  ]
}
```

#### Detailed Span-by-Span Execution & Model Breakdown

1. **`span_prm_ingest` (`adapter.ingest_process_and_entity_risks` — Adapter Layer, 8ms)**:
   - Fetches the process record (`sn_risk_process` in ServiceNow, `grc__Business_Process__c` in Salesforce, or `data.process` in `InMemoryAdapter`).
   - Filters `getAllRisks()` to risks matching the process's owning `profileSysId` / `entityIds` / `entityNames`, and fetches `alreadyMappedRiskIds` from `sn_risk_m2m_proc_risk`.

2. **`span_prm_llm_eval` (`llm.process_risk_mapping` — Google Gemini 2.5 Flash, 1310ms)**:
   - **FEM v1.2 Process-to-Risk Evaluation (`process --exposed_to--> risk`)**:
     - **`RSK-101` (Unauthorized payroll disbursement)** $\rightarrow$ **`MATCH`**: Directly exposes the Pay Roll Process via payment calculation and direct deposit workflows.
     - **`RSK-102` (Front-running client orders)** $\rightarrow$ **`REJECT`**: Trading-desk risk with no operational link to employee payroll.
   - Any candidate risk not explicitly mentioned by the LLM is deterministically placed into `rejected[]`.

3. **`span_prm_gaps` (`llm.gap_synthesis` — Google Gemini 2.5 Flash, 680ms)**:
   - Identifies missing entity-level risks for the process (e.g., tax-withholding compliance, employee PII privacy) and recommends new risks to register.
   - In `readOnly: false` mode, writes new links to `sn_risk_m2m_proc_risk` (`u_sn_risk_process`, `u_sn_risk_risk`) and `u_ai_recommendation` on `sn_risk_process`; skipped when `readOnly: true`.

4. **`span_prm_verify` (`verification.dual_model_check` — Groq / Llama-3.3-70B, 412ms)**:
   - **Independent Verification Gate (`SKILL-11`)**: Confirms matched/rejected rationales match the process description and entity scope, and verifies no forbidden `process -> control` links were proposed (`hardVeto: false`).

### C. Output Response
```json
{
  "success": true,
  "readOnly": true,
  "message": "Mapped 1 risk(s) to process \"Pay Roll Process\" (1 new). Rejected 1 risk(s). (read-only mode)",
  "details": {
    "processId": "PRC-001",
    "processName": "Pay Roll Process",
    "entities": ["US Inc."],
    "totalRisksEvaluated": 2,
    "matches": [
      {
        "sysId": "RSK-101",
        "name": "Unauthorized payroll disbursement or ghost employee fraud",
        "category": "Operational",
        "entity": "US Inc.",
        "reason": "Direct exposure: payroll calculation and direct deposit disbursement can suffer fraudulent edits or unauthorized payouts."
      }
    ],
    "rejected": [
      {
        "sysId": "RSK-102",
        "name": "Front-running of large client credit orders",
        "category": "Market Conduct",
        "entity": "US Inc.",
        "reason": "Trading-desk market conduct risk unrelated to employee payroll processing."
      }
    ],
    "justification": "Scoped to US Inc. entity risks; only payroll disbursement fraud directly exposes the Pay Roll Process.",
    "gaps": "No tax-withholding compliance or employee PII privacy risks exist in the candidate set.",
    "recommendations": "Add payroll tax compliance and employee PII privacy risks to the US Inc. risk register.",
    "narrative": "<b>SUMMARY:</b> Mapped 1 risk(s) to process \"Pay Roll Process\" (US Inc.). Rejected 1 risk(s)...",
    "verified": true
  }
}
```
