import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { InMemoryAdapter } from './adapters/in_memory';
import { GeminiLLMClient } from './llm/llm_client';
import { ControlEffectivenessAgent, InherentAssessmentAgent, RiskControlMappingAgent } from './core/agents';

async function runTests() {
  console.log('================================================================');
  console.log('🧪 TESTING IN-MEMORY ADAPTER WITH ALL 3 CORE GRC AGENTS');
  console.log('================================================================\n');

  const llm = new GeminiLLMClient();

  // --------------------------------------------------------------------------
  // TEST 1: Risk Control Mapping Agent
  // --------------------------------------------------------------------------
  console.log('--- [1/3] Testing RiskControlMappingAgent (In-Memory Hard Data) ---');
  const mappingPayload = {
    risk: {
      name: 'Cross-Border Wire Fraud Exposure',
      description: 'Risk that internal or external actors initiate fraudulent or unauthorized SWIFT fund transfers bypassing limits.',
      entity: 'Commercial Banking Operations'
    },
    controls: [
      {
        id: 'CTL-001',
        name: 'Dual Authorization for High-Value Wire Transfers',
        description: 'Transfers exceeding $50,000 require independent approval by two authorized managers.',
        category: 'Financial Controls'
      },
      {
        id: 'CTL-002',
        name: 'Daily SWIFT Ledger Reconciliation',
        description: 'Daily automated reconciliation of core banking wire messages against SWIFT settlement confirmations.',
        category: 'Operational Controls'
      },
      {
        id: 'CTL-003',
        name: 'Clean Desk and Screen Lock Policy',
        description: 'Workstations lock automatically after 5 minutes of inactivity.',
        category: 'Physical Security'
      }
    ],
    alreadyMappedControlIds: ['CTL-002']
  };

  const adapter1 = new InMemoryAdapter(mappingPayload);
  const mappingAgent = new RiskControlMappingAgent(adapter1, llm);
  const mappingResult = await mappingAgent.execute('in_memory_target', { readOnly: true });

  console.log('✅ Risk Control Mapping Result:');
  console.log('  Success:', mappingResult.success);
  console.log('  Message:', mappingResult.message);
  console.log('  Matched Count:', mappingResult.details?.matches?.length);
  console.log('  Matches:', mappingResult.details?.matches?.map((m: any) => `${m.name} -> ${m.reason?.substring(0, 50)}...`));
  console.log('  Rejected Count:', mappingResult.details?.rejected?.length);
  console.log('  Gaps:', mappingResult.details?.gaps);
  console.log('\n');

  // --------------------------------------------------------------------------
  // TEST 2: Inherent Assessment Agent (with Impact & Likelihood Hierarchy)
  // --------------------------------------------------------------------------
  console.log('--- [2/3] Testing InherentAssessmentAgent (Impact & Likelihood Hierarchy) ---');
  const inherentPayload = {
    risk: {
      name: 'Cross-Border Wire Fraud Exposure',
      description: 'Risk that internal or external actors initiate fraudulent or unauthorized SWIFT fund transfers.',
      entity: 'Commercial Banking Operations'
    },
    assessment: {
      dimensions: {
        impact: {
          factors: [
            {
              id: 'FAC-FIN',
              name: 'Financial Impact',
              guidance: 'Critical: >$5M; High: $1M–$5M; Moderate: $250k–$1M; Low: <$250k',
              scale: ['Low', 'Moderate', 'High', 'Critical'],
              evidence: {
                historicalLossAmount: 1250000,
                lossEventCount: 2
              }
            },
            {
              id: 'FAC-REG',
              name: 'Regulatory Exposure',
              guidance: 'Critical: Enforcement notice or fine >$1M; High: Formal supervisory finding; Low: Advisory comment',
              scale: ['Low', 'Moderate', 'High', 'Critical'],
              evidence: {
                openAuditIssues: 2,
                regulatoryEnforcementActions: 1
              }
            }
          ]
        },
        likelihood: {
          factors: [
            {
              id: 'FAC-FREQ',
              name: 'Frequency of Occurrence',
              guidance: 'High: Expected multiple times per year; Moderate: Once every 1–3 years; Low: Remote (< 5 years)',
              scale: ['Low', 'Moderate', 'High'],
              evidence: {
                incidentCount: 4
              }
            }
          ]
        }
      }
    }
  };

  const adapter2 = new InMemoryAdapter(inherentPayload);
  const inherentAgent = new InherentAssessmentAgent(adapter2, llm);
  const inherentResult = await inherentAgent.execute('in_memory_target', { readOnly: true });

  console.log('✅ Inherent Assessment Result:');
  console.log('  Success:', inherentResult.success);
  console.log('  Message:', inherentResult.message);
  console.log('  Details:', inherentResult.details?.map((d: any) => `${d.factor}: Rating = ${d.rating} (Score = ${d.score})`));
  console.log('\n');

  // --------------------------------------------------------------------------
  // TEST 3: Control Effectiveness Agent
  // --------------------------------------------------------------------------
  console.log('--- [3/3] Testing ControlEffectivenessAgent (Controls & Tests) ---');
  const controlPayload = {
    risk: {
      name: 'Cross-Border Wire Fraud Exposure',
      description: 'Risk of fraudulent SWIFT wire transfers.',
      entity: 'Commercial Banking Operations'
    },
    ratingScale: ['Effective', 'Partially Effective', 'Ineffective'],
    factorGuidance: 'Effective: Passed test execution with 0 open issues; Ineffective: Test failure or open high priority issues.',
    controlsToAssess: [
      {
        controlId: 'CTL-001',
        controlName: 'Dual Authorization for High-Value Wire Transfers',
        tests: [
          {
            testNumber: 'CT-2026-01',
            testName: 'Operating Effectiveness Sample Testing',
            status: 'Passed',
            effectiveness: 'Effective',
            sampleSizeTested: 45,
            sampleExceptions: 0
          }
        ],
        openIssues: []
      },
      {
        controlId: 'CTL-002',
        controlName: 'Daily SWIFT Ledger Reconciliation',
        tests: [
          {
            testNumber: 'CT-2026-02',
            testName: 'Reconciliation Break Exception Test',
            status: 'Failed',
            effectiveness: 'Ineffective',
            sampleSizeTested: 30,
            sampleExceptions: 4
          }
        ],
        openIssues: [
          {
            issueNumber: 'ISS-991',
            description: 'Unreconciled wire settlement breaks outstanding > 48 hours without escalation.',
            priority: 'High'
          }
        ]
      }
    ]
  };

  const adapter3 = new InMemoryAdapter(controlPayload);
  const controlAgent = new ControlEffectivenessAgent(adapter3, llm);
  const controlResult = await controlAgent.execute('in_memory_target', { readOnly: true });

  console.log('✅ Control Effectiveness Result:');
  console.log('  Success:', controlResult.success);
  console.log('  Message:', controlResult.message);
  console.log('  Details:', controlResult.details?.map((d: any) => `${d.control}: Rating = ${d.rating} (Action = ${d.action})`));
  console.log('\n================================================================');
  console.log('🎉 ALL 3 AGENTS SUCCESSFULLY EXECUTED IN-MEMORY!');
  console.log('================================================================');
}

runTests().catch(err => {
  console.error('❌ Test failed with error:', err);
  process.exit(1);
});

