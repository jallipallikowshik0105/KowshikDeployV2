# 🛡️ Agnostic GRC AI Agent Hub

> **Enterprise-grade, multi-agent AI framework for Governance, Risk, and Compliance (GRC).**  
> Features cross-platform adapters (ServiceNow GRC, Salesforce GRC, Dynamic API Discovery, Excel Batch), dual-model verification, strict multi-tenant isolation, and end-to-end telemetry and observability.

---

## 📑 Table of Contents

1. [Executive Summary](#-executive-summary)
2. [System Architecture](#-system-architecture)
3. [The AI Agent Suite](#-the-ai-agent-suite)
4. [Dual-Model Governance & Verification](#-dual-model-governance--verification)
5. [Multi-Instance Isolation & Security Architecture](#-multi-instance-isolation--security-architecture)
6. [AI Engineers & Technical Deep-Dive](#-ai-engineers--technical-deep-dive)
   - [Prompt Engineering & Reasoning Architectures](#prompt-engineering--reasoning-architectures)
   - [Multi-Turn Tool-Calling State Machine](#multi-turn-tool-calling-state-machine)
   - [Embeddings, Semantic Vector Matching & Thresholding](#embeddings-semantic-vector-matching--thresholding)
   - [Hallucination Mitigation & Dual-Model Verification Loop](#hallucination-mitigation--dual-model-verification-loop)
   - [Self-Healing Schema Drift & Polymorphic Resolution](#self-healing-schema-drift--polymorphic-resolution)
   - [Technical Debugging Recipes & Failure Analysis](#technical-debugging-recipes--failure-analysis)
7. [Observability & Telemetry Engine](#-observability--telemetry-engine)
   - [Why Observability Was Not Showing in Vercel UI (Root Cause Analysis & Fix)](#why-observability-was-not-showing-in-vercel-ui-root-cause-analysis--fix)
   - [Observability Trace Retention & Durability Engine](#-observability-trace-retention--durability-engine)
   - [The 3-Box Step Lifecycle Architecture (Input ➔ Processing ➔ Output)](#-the-3-box-step-lifecycle-architecture-input--processing--output)
   - [Step Category Breakdown](#step-category-breakdown)
   - [Step-by-Step Execution Walkthrough for Engineers & Auditors](#-step-by-step-execution-walkthrough-for-engineers--auditors)
   - [Latency Waterfall & Token Cost Economics](#️-latency-waterfall--token-cost-economics)
   - [Trace Exporting & Interactive Controls](#-trace-exporting--interactive-controls)
   - [Spans, Traces, and Metric Payloads](#spans-traces-and-metric-payloads)
   - [Durable Serverless Storage (Vercel Blob & Local JSONL)](#durable-serverless-storage-vercel-blob--local-jsonl)
8. [Vercel Deployment & Environment Configuration](#-vercel-deployment--environment-configuration)
9. [Local Development & CLI Test Harness](#-local-development--cli-test-harness)

---

## 🚀 Executive Summary

Enterprise Governance, Risk, and Compliance (GRC) traditionally suffers from high manual overhead, fragmented data silos, and vendor lock-in. Different departments manage risks across diverse platforms—such as ServiceNow IRM/GRC, Salesforce Custom GRC Objects, legacy databases, and offline spreadsheets.

The **Agnostic GRC AI Agent Hub** solves this by decoupling the **cognitive reasoning layer** from the **underlying storage and schema layer**:
- **Platform Agnostic**: Uses normalized entity abstractions (`RiskRecord`, `ControlRecord`, `EvidenceItem`, `AssessmentFactor`) translated dynamically by platform adapters.
- **Autonomous Agents**: 7 specialized AI agents automate control evaluation, inherent factor risk scoring, regulatory obligation mapping, and citation-to-risk cross-walking.
- **Dual-Model Verification**: Every primary generative decision (powered by Google Gemini) is cross-checked by an independent, adversarial verification model (hosted via DeepInfra) to guarantee audit-grade accuracy.
- **Full-Spectrum Observability**: Every database query, LLM token, prompt/response pair, and write-back update is tracked in durable traces with zero data leakage across instances.

---

## 🏛 System Architecture

The architecture is composed of four distinct operational layers:

```
┌────────────────────────────────────────────────────────────────────────┐
│                   Layer 1: Unified Presentation & UI                   │
│      Agnostic Sandbox UI · AI Observability · Integrity Scanner        │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP / REST (/api/*)
┌───────────────────────────────────▼────────────────────────────────────┐
│                  Layer 2: Multi-Tenant Isolation Engine                │
│       Isolation Middleware · Instance Registry · Tenant Rate Limiter   │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Instance Scoped (instanceId)
┌───────────────────────────────────▼────────────────────────────────────┐
│                    Layer 3: Autonomous Agent Core                      │
│  ┌───────────────────────┐ ┌──────────────────────┐ ┌────────────────┐ │
│  │ Control Effectiveness │ │  Inherent Assessment │ │  Risk-Control  │ │
│  └───────────────────────┘ └──────────────────────┘ └────────────────┘ │
│  ┌───────────────────────┐ ┌──────────────────────┐ ┌────────────────┐ │
│  │    LRR Obligations    │ │    Citation to Risk  │ │ Oblig-Control  │ │
│  └───────────────────────┘ └──────────────────────┘ └────────────────┘ │
└───────────────────┬───────────────────────────────┬────────────────────┘
                    │                               │
┌───────────────────▼──────────────┐ ┌──────────────▼────────────────────┐
│   Layer 4: Verification & LLMs   │ │     Layer 5: Platform Adapters    │
│  - Primary: Gemini Flash/Pro     │ │  - ServiceNow GRC Adapter         │
│  - Verifier: DeepInfra (Qwen)    │ │  - Salesforce Custom GRC Adapter  │
│  - Embeddings: Text-Embedding-004│ │  - Dynamic Universal Discovery    │
│  - Tracing: AsyncLocalStorage    │ │  - Excel Batch Mapping Adapter    │
└──────────────────────────────────┘ └───────────────────────────────────┘
```

---

## 🤖 The AI Agent Suite

| Agent | Function & Skill Codes | Typical Target Record |
| :--- | :--- | :--- |
| **Control Effectiveness Agent** | Evaluates historical audit tests, sample results, and deficiency logs to classify control strength (`Satisfactory`, `Needs Improvement`, `Weak`). Uses fingerprint carry-forward to bypass unchanged records. (`SKILL-01` to `SKILL-04`) | `sn_risk_advanced_risk_assessment_instance` / `Risk__Control_Assessment__c` |
| **Inherent Assessment Agent** | Evaluates inherent impact factors (data sensitivity, external threat surface, regulatory exposure, financial volume) against formal compliance scoring rubrics. (`SKILL-05`, `SKILL-06`) | Inherent Assessment Factor Instances |
| **Risk-Control Mapping Agent** | Analyzes risk scope and taxonomy, retrieves candidate controls, performs multi-turn evidence gathering via tools, and creates mapped relationship records. (`SKILL-07`, `SKILL-08`) | `sn_risk_risk` / `grc__Risk__c` |
| **LRR Obligation Mapping Agent** | Decomposes regulatory authority documents (e.g. Basel III, GDPR, SOX, NIST CSF) into discrete atomic obligations with priority scoring. (`SKILL-09`) | `sn_compliance_document` |
| **Citation-to-Risk Mapping Agent** | Evaluates breachable entity risks against statutory citations with ranked candidate scoring, semantic overlap, and over-mapping detection. (`SKILL-10`) | `sn_compliance_citation` |
| **Obligation-to-Control Objective Agent** | Maps decomposed obligations to standard internal control objectives using iterative gap analysis. (`SKILL-11`) | Compliance Obligations |
| **Issue Identification & Audit Trail Agent** | Drafts non-conformity issues and synthesizes styled HTML audit cards written directly into platform audit tables. (`SKILL-12`) | `u_ema_audit_trail` / Risk Issues |
| **Excel Batch Risk-Control Mapping** | Ingests multi-tab unmapped Excel spreadsheets, performs batch AI gap analysis, and exports structured, color-coded workbooks. | `.xlsx` Risk Registers |

---

## ⚖️ Dual-Model Governance & Verification

In regulated enterprise environments, relying on a single generative model for compliance decisions introduces unacceptable risk of hallucination or drift. This system implements **Dual-Model Governance**:

1. **Primary Synthesis (Google Gemini)**:
   - Primary model: `gemini-2.5-flash` or `gemini-3.0-flash-preview`.
   - Executes multi-turn tool loops, queries schema entities, parses evidence, and drafts recommendations.
2. **Adversarial Verification Review (DeepInfra)**:
   - Verification model: `deepinfra/Qwen/Qwen2.5-72B-Instruct` or `Meta-Llama-3.1-70B-Instruct`.
   - Operates in complete isolation from the primary execution thread.
   - Receives the raw platform input plus the primary model's proposed output, and executes an independent review.
   - Computes a consistency score and flags inconsistencies, logical contradictions, or hallucinated control links.
   - If consensus passes, write-back is authorized. If it fails, the transaction is rejected or marked for human review.

---

## 🔒 Multi-Instance Isolation & Security Architecture

The hub supports multi-tenant isolation where one backend service connects to multiple customer instances simultaneously (e.g., `instance_001`, `instance_002`, `salesforce`):

- **Zero Cross-Talk Guarantee**: Traces, caches, and API credentials from `instance_001` are never accessible or visible to `instance_002`.
- **Context Injection**: The `isolationMiddleware` inspects `X-Instance-Id`, request query, or request body, binds the verified adapter to `req.instanceId`, and blocks unconfigured tenants with HTTP 403.
- **Trace Scoping**: Every trace and span contains `instanceId` metadata. Observability APIs partition traces strictly by instance.

---

## 🔬 AI Engineers & Technical Deep-Dive

For AI Engineers, Systems Architects, and Technical Auditors working on this platform, the following sections provide deep architectural and mathematical insights into how decisions are made and how to debug model behavior.

### Prompt Engineering & Reasoning Architectures

Each agent prompt is constructed following strict prompt engineering paradigms designed for deterministic structured generation:
1. **System Persona & Boundary Gating**:
   ```
   You are an expert GRC Risk-Control Mapping AI.
   You MUST base your mapping decisions strictly on the evidence retrieved from the tool calls.
   If evidence is absent, state INSUFFICIENT_EVIDENCE; NEVER extrapolate or hallucinate control capabilities.
   ```
2. **Explicit Schema Contracts**: Responses are coerced into strict JSON schemas with field-level constraints.
3. **Chain-of-Thought (CoT) Grounding**: The model is prompted to output an internal `reasoning` trace prior to emitting final rating classifications.

### Multi-Turn Tool-Calling State Machine

The `RiskControlMappingAgent` uses a tool-calling loop managed by `llm_client.ts`:

```
               ┌────────────────────────┐
               │    User/Agent Request  │
               └───────────┬────────────┘
                           │
                           ▼
          ┌──────────────────────────────────┐
          │  Gemini Model Evaluates State    │◄─────────────────┐
          └────────────────┬─────────────────┘                  │
                           │                                    │
           ┌───────────────┴──────────────┐                     │
     Calls Tools?                    Final Output?              │
           │                               │                    │
           ▼                               ▼                    │
┌───────────────────────┐       ┌────────────────────────┐      │
│ Execute Adapter Query │       │ Verification Pipeline  │      │
│  - get_control_details│       └────────────────────────┘      │
│  - get_test_evidence  │                                       │
│  - get_prior_asmt     │                                       │
└──────────┬────────────┘                                       │
           │                                                    │
           └──────── Tool Response fed into Context ────────────┘
```

- **Tool Turn Budgeting**: Capped at 5 turns to prevent unbounded loops.
- **Payload Truncation**: Tool responses exceeding 15KB are summarized before re-injection to preserve context window.
- **Max Tokens Guard**: On reasoning/thinking models (e.g., Gemini 3 Flash Preview), thinking budget is managed to prevent output token exhaustion.

### Embeddings, Semantic Vector Matching & Thresholding

Agents mapping statutory obligations (`AuthorityDocumentCitationAgent`) and citations (`CitationRiskMappingAgent`) utilize vector embeddings:
- **Embedding Model**: `text-embedding-004` (768-dimensional output).
- **Metric**: Cosine Similarity:
  $$\text{sim}(u, v) = \frac{u \cdot v}{\|u\|_2 \|v\|_2}$$
- **Threshold Gating**:
  - Direct Semantic Match: $\text{sim} \ge 0.82$
  - Candidate for LLM Re-Ranking: $0.70 \le \text{sim} < 0.82$
  - Excluded from Mapping: $\text{sim} < 0.70$
- **Over-Mapping Prevention**: An entity risk cannot be mapped to more than $K=5$ obligations unless explicit statutory cross-reference exists in the document text.

### Hallucination Mitigation & Dual-Model Verification Loop

Generative hallucination is checked via three independent defenses:
1. **Source Citation Grounding**: The agent must return the exact `sys_id` or `Id` of controls retrieved via tools.
2. **Database Existence Verification**: Before writing back to the platform, the adapter validates that the referenced IDs exist in the instance.
3. **Asynchronous Verification Agent**: The DeepInfra verifier compares the semantic gap between the risk description and the control description, rejecting mappings where mutual information is below threshold.

### Self-Healing Schema Drift & Polymorphic Resolution

Enterprise schemas frequently drift when administrators add or alter custom fields (e.g., `u_ai_recommendation` vs `ai_recommendation_c`):
- **Dynamic Field Sniffing**: Platform adapters inspect field catalogs upon first initialization.
- **Self-Healing Fallbacks**: If a write fails due to an unexpected missing column, the adapter removes the unsupported column, records a `selfHeal` span, and re-executes the write.

### Technical Debugging Recipes & Failure Analysis

#### Recipe 1: Inspecting the Full Prompt and Raw Model Output
Open the **Observability** tab in the UI:
1. Find the target trace by `traceId` or target record ID.
2. Expand the `llm.generate` or `llm.tool_loop` span.
3. Click the collapsible **Prompt**, **Response**, and **System instruction** toggles to read the exact verbatim text exchanged with the model.

#### Recipe 2: Debugging Tool Loop Drop-Offs or Timeouts
If an agent run fails or exceeds latency targets:
- Check the **Observability** summary tile: **Avg LLM Latency** vs **Avg Run Time**.
- Check if `platform.query` spans took $>2000\text{ ms}$, indicating an unindexed foreign key query on ServiceNow or SOQL query slowdown.
- Filter traces by checking **Errors/fallbacks only**.

#### Recipe 3: Testing Models Locally via CLI
Run targeted offline agent tests without starting the web server:
```bash
# Test control effectiveness logic
npx tsx backend/src/test_control_effectiveness.ts

# Test dual-model verification
npx tsx backend/src/test_risk_mapping_verification.ts

# Test Excel batch mapping
npx tsx backend/src/test_excel_mapping.ts
```

---

## 📊 Observability & Telemetry Engine

### Why Observability Was Not Showing in Vercel UI (Root Cause Analysis & Fix)

When deploying to Vercel, users observed that the **AI Observability** dashboard either showed errors (`Cannot read properties of undefined`) or showed `0 traces`:

#### Root Cause 1: API Response Schema Mismatch
- **Issue**: The backend `/api/observability/stats` returned `{ observability: stats }`, but the frontend `app.js` expected `statsRes.stats`. Accessing `s.llmCalls` threw an immediate unhandled `TypeError`.
- **Fix**: Updated the endpoint to return both `stats` and `observability` objects, and updated `frontend/app.js` with defensive fallbacks:
  ```javascript
  const s = statsRes?.stats || statsRes?.observability || {};
  ```

#### Root Cause 2: Asynchronous Trace Context Dropping Spans
- **Issue**: The Express route wrapped executions in `obsService.withTrace()`, but `llm_client.ts`, `embeddings_client.ts`, and adapters called `recordSpan()` from `core/observability.ts`. Because `core/observability.ts` uses Node.js `AsyncLocalStorage` and its wrapper was not invoked, `storage.getStore()` was `undefined`, causing all LLM spans, prompts, and tokens to be silently dropped!
- **Fix**: Wrapped `runAgentExecution` in `core/observability.ts`'s `withTrace()`. All spans now flow directly into the trace ring buffer.

#### Root Cause 3: Trace Sanitization Stripping Metadata
- **Issue**: The backend sanitization function stripped all `metadata` (including `prompt`, `response`, `soql`, `table`, and `model`) from spans, causing the UI's collapsible details to render blank.
- **Fix**: Maintained the rich span metadata while preserving instance boundaries, allowing engineers and auditors to inspect verbatim prompts and responses.

#### Root Cause 4: Vercel Serverless Function Statelessness
- **Issue**: Vercel serverless functions are ephemeral. In-memory trace stores disappear across invocations and cold starts.
- **Fix**: Integrated `@vercel/blob` storage via `BLOB_READ_WRITE_TOKEN`. On Vercel, every trace is persisted as a JSON blob under `traces/<traceId>.json` and hydrated across cold starts.

---

### 🔄 Observability Trace Retention & Durability Engine

Previously, hitting **Refresh** on the Observability tab or reloading the page could clear earlier traces due to serverless cold starts or empty server filter responses. This has been completely solved with a multi-layered retention engine:

1. **Intelligent Trace Merging (`mergeTraces`)**:
   Incoming traces from the server are merged with existing local traces, deduplicating on `traceId`. If the backend returns fewer traces or is cold-starting, earlier traces are **never discarded**.
2. **Persistent Browser Cache (`localStorage`)**:
   All traces are automatically stored in browser local storage (`grc_observability_traces_cache_v2`). Navigating away, switching tabs, or refreshing the window preserves the full historical flight log.
3. **Immediate Client-Side Trace Capture**:
   Both live agent runs (`runLiveAgent`) and client simulations (`runLocalAgentSimulation`) capture and write execution traces directly into the observability store upon completion, ensuring zero drop-offs.
4. **Non-Destructive Instance Filtering**:
   If an instance filter has zero traces, the engine gracefully falls back to the full trace ring buffer instead of blanking out the view.

---

### 🔬 The 3-Box Step Lifecycle Architecture (Input ➔ Processing ➔ Output)

Every step an agent takes is now rendered as a numbered **Step Lifecycle Card** featuring 3 distinct, dedicated analytical boxes:

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│  STEP 1: [CATEGORY] Step Title                                                    [STATUS]  [DURATION] │
├───────────────────────────────────┬───────────────────────────────────┬────────────────────────────────┤
│  📥 Step Input                    │  ⚙️ Processing & Reasoning         │  📤 Step Output & Decision     │
│  - Target Table / Entity Record   │  - Operational logic & rules      │  - Records retrieved           │
│  - Foreign Keys & ID filters      │  - Model invoked & tool turns     │  - Effectiveness ratings       │
│  - Metaprompts & Raw Evidence     │  - Reasoning tokens & latency     │  - AI recommendations & gaps   │
│  [View Full Input Payload]        │  [View Reasoning Details]         │  [View Output Payload]         │
└───────────────────────────────────┴───────────────────────────────────┴────────────────────────────────┘
```

#### Step Category Breakdown:

| Step Category | 📥 Input | ⚙️ Processing & Reasoning | 📤 Output & Decision |
| :--- | :--- | :--- | :--- |
| **🔍 DB Query** (`platform.query`) | Target table/object (`sn_risk_risk`, `grc__Control__c`), sys_id, and query filter parameters. | Platform adapter execution via ServiceNow Table REST API or Salesforce SOQL, foreign key parsing, and latency tracking. | Number of records retrieved, field mappings, and profile status. |
| **🧠 LLM Reasoning** (`llm.tool_loop` / `llm.generate`) | System instruction metaprompt, evidence payloads, threat surface descriptions, and prompt character count. | Multi-turn reasoning loop with Google Gemini (turns taken, tools invoked like `get_control_details`, token counts). | Assigned control ratings (`Satisfactory`, `Weak`), gap identification, and remediation recommendations. |
| **🛡️ Dual-Model Verify** (`verification.dual_model`) | Primary model's proposed recommendations and raw evidence context passed to reviewer with **zero shared context**. | Adversarial verification review executed by `DeepInfra / Qwen-2.5-72B-Instruct` testing for hallucinations and logical consistency. | Consensus verdict (**`VERIFIED`** or **`FLAGGED`**), percentage confidence score (e.g., `98%`), and reviewer rationale. |
| **💾 DB Write-Back** (`platform.update`) | Verified ratings, AI recommendations, and formatted HTML audit card payload. | Two-attempt verified write executed with 5-minute deduplication check to eliminate duplicate audit entries. | Database confirmation (HTTP 200/201), target table updated, and compliance audit trail logged. |
| **🔧 Self-Healing** (`selfHeal`) | Target write payload with unsupported or drifted field names. | Automatic polymorphic field sniffing, removal of unmapped custom columns, and payload repackaging. | Successful fallback write without blocking agent workflow. |

---

### 🧪 Step-by-Step Execution Walkthrough for Engineers & Auditors

To inspect what an agent is doing at every stage of execution, open any trace card in the **AI Observability** dashboard. Here is how a representative 4-step run unfolds:

#### Step 1: Database Ingestion (`platform.query`)
- **📥 Input Box**: Displays the target object or table (e.g., `sn_risk_risk` or `grc__Control__c`), the unique identifier (`sys_id: 84a92c...`), and the query parameters (`limit: 25, status: active`).
- **⚙️ Processing Box**: Shows the adapter query execution against ServiceNow Table REST API or Salesforce SOQL. Reports query execution duration (e.g., `182ms`) and schema normalization into canonical `RiskRecord` or `ControlRecord` structures.
- **📤 Output Box**: Displays the number of retrieved records (e.g., `Found 8 candidate controls matching taxonomy 'Access Control & Cryptography'`) and metadata attributes extracted.

#### Step 2: Multi-Turn Cognitive Reasoning (`llm.tool_loop`)
- **📥 Input Box**: Shows the full prompt payload sent to Gemini: system instructions, scoring rubrics, target risk statement, and serialized candidate controls. Displays character count (e.g., `Prompt: 4,820 chars`).
- **⚙️ Processing Box**: Displays the reasoning engine execution:
  - Model: `gemini-2.5-flash` or `gemini-3.0-flash-preview`
  - Turns: Iterative tool calls made by the agent (e.g., `Turn 1: call get_control_details(sys_id) ➔ Turn 2: evaluate gap ➔ Turn 3: synthesize mapping`)
  - Tokens: `4,820 input tokens | 640 output tokens`
- **📤 Output Box**: Displays the structured reasoning synthesis:
  - Selected mappings with confidence scores (e.g., `Control CTRL-0084: 94% relevance`)
  - Identified residual risk gaps (e.g., `Missing automated key rotation control`)
  - Justification narrative for compliance audit logs

#### Step 3: Dual-Model Verification Review (`verification.dual_model`)
- **📥 Input Box**: Shows the decoupled review prompt passed to the independent verifier (`DeepInfra / Qwen-2.5-72B-Instruct`). Contains only the proposed recommendation and objective evidence context, ensuring zero cognitive bias.
- **⚙️ Processing Box**: The reviewer verifies factual consistency, cross-references control statements against statutory frameworks, and checks for hallucinated citations. Reports inference duration (e.g., `840ms`).
- **📤 Output Box**: The consensus outcome:
  - Verdict: **`VERIFIED`** or **`FLAGGED`**
  - Confidence: `98% alignment`
  - Reviewer Commentary: `"Control objective explicitly mitigates identified risk scenario without logic drift."`

#### Step 4: Platform Update & Audit Card Generation (`platform.update`)
- **📥 Input Box**: The payload to be persisted back into the source system, including the formatted HTML audit trail card (`u_ema_audit_trail`), effectiveness ratings, and timestamped sign-offs.
- **⚙️ Processing Box**: Two-attempt write execution with foreign key resolution and a 5-minute deduplication window to guarantee idempotency.
- **📤 Output Box**: Confirmation status (`HTTP 200 OK`), record updated in source instance (`sys_id confirmed`), and audit card preview.

---

### ⏱️ Latency Waterfall & Token Cost Economics

Each trace card includes an interactive **visual waterfall bar** and token consumption calculator:

- **Waterfall Segments**:
  - 🔵 **Blue Segment**: Database Queries (`DB ms` and percentage of total run time)
  - 🟣 **Purple Segment**: LLM Reasoning & Tool Calls (`LLM ms`)
  - 🟢 **Green Segment**: Writes & Dual-Model Verification (`Write ms`)
- **Token Usage & Cost Estimator**:
  - Displays total token usage across all turns (Prompt Chars + Completion Tokens).
  - Calculates estimated inference cost dynamically ($0.0000003 per token).
  - Quick-reference pills for Agent Type, Platform, Instance, and Dual-Model status.

---

### 📥 Trace Exporting & Interactive Controls

For AI Engineers, Risk Analysts, and Technical Auditors conducting offline analysis or running Jupyter evaluation notebooks:

- **📥 Export JSON**: Downloads the complete flight recorder history as a timestamped `grc-observability-traces-<timestamp>.json` file.
- **Agent Filter Dropdown**: Quickly filter the dashboard to isolate specific agents (`Risk-Control Mapping`, `Control Effectiveness`, `Inherent Assessment`, `LRR Obligation`, etc.).
- **Errors/Fallbacks Only**: Toggle to surface only runs where model fallbacks or query errors occurred.
- **🗑️ Clear History**: Reset local trace history with a safety confirmation prompt.

---

### Spans, Traces, and Metric Payloads

Every trace conforms to this TypeScript interface:

```typescript
export interface Trace {
  traceId: string;
  kind: string;                     // 'run-agent' | 'integrity-scan' | 'schema-discovery'
  meta: {
    agent: string;
    platform: string;
    targetId: string;
    instanceId: string;
    jobId: string;
  };
  startedAt: string;                // ISO timestamp
  endedAt?: string;
  durationMs?: number;
  status?: 'ok' | 'error';
  error?: string;
  spans: Span[];
}

export interface Span {
  name: string;                     // 'llm.generate', 'platform.query', 'verification'
  startedAt: string;
  durationMs: number;
  status: 'ok' | 'error' | 'fallback';
  meta: {
    model?: string;
    promptChars?: number;
    totalTokens?: number;
    prompt?: string;
    response?: string;
    soql?: string;
    table?: string;
    rows?: number;
    selfHeal?: string;
    error?: string;
  };
}
```

### Durable Serverless Storage (Vercel Blob & Local JSONL)

- **Local Development**: Traces append to `backend/data/traces.jsonl`.
- **Vercel Production**: Traces are automatically written to Vercel Blob storage when `BLOB_READ_WRITE_TOKEN` is present in the environment.

---

## ☁️ Vercel Deployment & Environment Configuration

### Required Environment Variables

Configure these in your Vercel Project Settings under **Settings > Environment Variables**:

| Variable Name | Required | Description |
| :--- | :---: | :--- |
| `GEMINI_API_KEY` | **Yes** | Google Gemini API key for primary agent intelligence. |
| `DEEPINFRA_API_KEY` | Recommended | DeepInfra API key for dual-model verification review. |
| `BLOB_READ_WRITE_TOKEN` | Recommended | Vercel Blob read/write token for durable traces storage. |
| `SERVICENOW_INSTANCES` | Optional | Comma-separated instance IDs (e.g. `instance_001,instance_002`). |
| `SERVICENOW_INSTANCE_001_URL` | Optional | ServiceNow instance URL (e.g. `https://devXXXXX.service-now.com`). |
| `SERVICENOW_INSTANCE_001_USERNAME` | Optional | ServiceNow service account username. |
| `SERVICENOW_INSTANCE_001_PASSWORD` | Optional | ServiceNow service account password. |
| `SALESFORCE_INSTANCE_URL` | Optional | Salesforce Org My Domain URL. |
| `SALESFORCE_ACCESS_TOKEN` | Optional | Salesforce OAuth Bearer access token. |
| `CRON_SECRET` | Optional | Secret token for automated scheduled integrity scans. |

### Build Configuration (`vercel.json`)

```json
{
  "buildCommand": "npm run vercel-build",
  "outputDirectory": "frontend",
  "functions": {
    "api/index.ts": {
      "memory": 1024,
      "maxDuration": 300
    }
  },
  "rewrites": [
    {
      "source": "/api/(.*)",
      "destination": "/api/index.ts"
    }
  ]
}
```

---

## 💻 Local Development & CLI Test Harness

### 1. Installation
```bash
# Clone the repository
git clone https://github.com/your-org/grc-agentic-hub.git
cd "Kowshik agent"

# Install root & backend dependencies
npm install
cd backend && npm install && npm run build
```

### 2. Run Local Development Server
```bash
# From within the backend directory
npm run dev
# The server will start on http://localhost:3000 with live frontend and API
```

### 3. Running Test Suites
```bash
# Verify instance isolation and tenant separation
npx tsx src/test_salesforce_record.ts

# Test live risk-control mapping
npx tsx src/test_risk_mapping_verification.ts

# Test Excel batch mapping
npx tsx src/test_excel_mapping.ts
```

---

## 📜 Compliance & License

Built for enterprise compliance adhering to ISO 27001, SOC 2 Type II, and NIST AI Risk Management Framework (AI RMF 1.0).

Distributed under the Apache 2.0 License.
