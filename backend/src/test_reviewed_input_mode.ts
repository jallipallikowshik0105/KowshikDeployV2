import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { ReviewedInputAdapter, ReviewedInputPayload } from './adapters/reviewed_input_adapter';
import { GeminiLLMClient } from './llm/llm_client';
import { ControlEffectivenessAgent, InherentAssessmentAgent } from './core/agents';

async function runTests() {
  console.log('================================================================');
  console.log('🧪 TESTING REVIEWED_INPUT_ONLY EXECUTION MODE (HERMETIC EVALUATION)');
  console.log('================================================================\n');

  const llm = new GeminiLLMClient();

  // --------------------------------------------------------------------------
  // TEST 1: Inherent Assessment Agent with Reviewed Input Payload
  // (Using user's exact specification payload)
  // --------------------------------------------------------------------------
  console.log('--- [1/2] Testing InherentAssessmentAgent with Reviewed Input ---');

  const inherentPayload: ReviewedInputPayload = {
    sync: true,
    platform: 'servicenow',
    agent: 'inherent-assessment',
    targetId: 'resolved-assessment-instance-id',
    readOnly: true,
    dryRun: true,

    execution_mode: 'reviewed_input_only',
    snapshot_id: 'reviewed-checklist-snapshot-id-001',
    snapshot_sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    methodology_id: 'standard-inherent-methodology-v2',

    risk: {
      id: 'fc9673af93fbc7505b37f520ed03d619',
      num: 'RK0020115',
      name: 'Bribery and corruption',
      entity: 'Wissda'
    },

    inherent_tasks: [
      {
        item_key: 'inherent:external-regulatory-environment',
        factor_id: 'external-regulatory-environment',
        factor_name: 'External & Regulatory Environment',
        scale: 'Likelihood',

        guidance_bands: [
          'Low',
          'Moderate',
          'High',
          'Critical'
        ],

        guidance: [
          {
            band: 'Low',
            text: 'External or regulatory events are unlikely and there are no significant indicators of increased exposure.'
          },
          {
            band: 'Moderate',
            text: 'External or regulatory events are possible and some indicators of increased exposure are present.'
          },
          {
            band: 'High',
            text: 'External or regulatory events are likely and significant indicators or high-priority issues are present.'
          },
          {
            band: 'Critical',
            text: 'External or regulatory events are imminent, recurring or already causing material exposure.'
          }
        ],

        reviewed_sources: [
          {
            source_key: 'issues',
            source_name: 'Issue / remediation',
            binding_type: 'instr',
            instruction_text: 'There are 10 high-priority issues.',
            is_instruction_only: true,
            table_name: null,
            file_name: null,
            field_mapping: {},
            evidence_records: []
          },
          {
            source_key: 'regulatory-events',
            source_name: 'Regulatory events',
            binding_type: 'table',
            instruction_text: null,
            is_instruction_only: false,
            table_name: 'sn_risk_event',
            file_name: null,
            field_mapping: {
              record_id: 'sys_id',
              risk_id: 'risk',
              status: 'state',
              severity: 'severity',
              description: 'description',
              event_date: 'opened_at'
            },
            evidence_records: [
              {
                record_id: 'rec_reg_event_001',
                risk_id: 'fc9673af93fbc7505b37f520ed03d619',
                status: 'Open Investigation',
                severity: 'High',
                description: 'Regulatory audit raised inquiry into third-party agent commission structures.',
                event_date: '2026-08-15'
              }
            ]
          },
          {
            source_key: 'external-assessment-file',
            source_name: 'External assessment file',
            binding_type: 'file',
            instruction_text: null,
            is_instruction_only: false,
            table_name: null,
            file_name: 'Anti_Corruption_External_Review_2026.pdf',
            field_mapping: {
              record_id: 'Assessment ID',
              rating: 'Rating',
              rationale: 'Rationale'
            },
            evidence_records: [
              {
                record_id: 'rec_ext_asmt_002',
                rating: 'High',
                rationale: 'Cross-border transaction risk elevated due to intermediary involvement.'
              }
            ]
          }
        ],

        allowed_evidence_ids: [
          'rec_reg_event_001',
          'rec_ext_asmt_002'
        ]
      }
    ]
  };

  const inherentAdapter = new ReviewedInputAdapter(inherentPayload);
  const inherentAgent = new InherentAssessmentAgent(inherentAdapter, llm);
  const inherentResult: any = await inherentAgent.execute('resolved-assessment-instance-id', {
    execution_mode: 'reviewed_input_only',
    ...inherentPayload
  });

  console.log('✅ Inherent Assessment (Reviewed Input Only) Result:');
  console.log('  Success:', inherentResult.success);
  console.log('  Execution Mode:', inherentResult.execution_mode);
  console.log('  Snapshot ID:', inherentResult.snapshot_id);
  console.log('  Results Count:', inherentResult.results?.length);
  if (inherentResult.results?.length > 0) {
    const r = inherentResult.results[0];
    console.log(`  Factor: ${r.factor_name}`);
    console.log(`  Rating: ${r.rating} (Score: ${r.score})`);
    console.log(`  Justification: ${r.justification?.substring(0, 120)}...`);
    console.log(`  Cited Evidence IDs: ${JSON.stringify(r.cited_evidence_ids)}`);
    console.log(`  Sources Used: ${JSON.stringify(r.sources_used)}`);
  }
  console.log('  Summary Narrative:', inherentResult.summary_narrative);
  console.log('  Audit Metadata:', JSON.stringify(inherentResult.audit_metadata, null, 2));
  console.log('\n');

  // Verify Guardrails for Inherent
  const priorCheck = await inherentAdapter.getPriorClosedAssessment('risk1', 'asmt1');
  if (priorCheck !== null) {
    throw new Error('Guardrail 5 Violation: Prior assessment retrieval must return null!');
  }
  console.log('🔒 Guardrail 5 Verified: getPriorClosedAssessment returned null');

  // --------------------------------------------------------------------------
  // TEST 2: Control Effectiveness Agent with Reviewed Input Payload
  // --------------------------------------------------------------------------
  console.log('--- [2/2] Testing ControlEffectivenessAgent with Reviewed Input ---');

  const controlPayload: ReviewedInputPayload = {
    sync: true,
    platform: 'servicenow',
    agent: 'control-effectiveness',
    targetId: 'resolved-control-assessment-id',
    readOnly: true,
    dryRun: true,

    execution_mode: 'reviewed_input_only',
    snapshot_id: 'reviewed-control-snapshot-id-002',
    snapshot_sha256: 'f4c8996fb92427ae41e4649b934ca495991b7852b855e3b0c44298fc1c149afb',
    methodology_id: 'standard-control-methodology-v1',

    risk: {
      id: 'fc9673af93fbc7505b37f520ed03d619',
      num: 'RK0020115',
      name: 'Bribery and corruption',
      entity: 'Wissda'
    },

    control_tasks: [
      {
        item_key: 'control:b9673af93fbc7505b37f520ed03d622:operating_effectiveness',
        control_id: 'b9673af93fbc7505b37f520ed03d622',
        control_num: 'CTRL001021',
        control_name: 'Anti-Bribery Due Diligence on Third Parties',
        control_description: 'Mandatory background screening and anti-corruption certification before onboarding third-party vendors.',
        factor_id: 'design-operating-effectiveness',
        factor_name: 'Operating Effectiveness',
        scale: 'Effectiveness',

        guidance_bands: [
          'Effective',
          'Partially Effective',
          'Ineffective'
        ],

        guidance: [
          {
            band: 'Effective',
            text: 'Control operated continuously with no material exceptions and all test samples passed.'
          },
          {
            band: 'Partially Effective',
            text: 'Control operated with minor deficiencies or isolated exceptions that do not fully impair control objective.'
          },
          {
            band: 'Ineffective',
            text: 'Control failed test execution or has open high-priority issues compromising its mitigating intent.'
          }
        ],

        reviewed_sources: [
          {
            source_key: 'control-tests',
            source_name: 'Control Test Results',
            binding_type: 'table',
            table_name: 'sn_compliance_control_test',
            evidence_records: [
              {
                record_id: 'test_rec_001',
                control_id: 'b9673af93fbc7505b37f520ed03d622',
                test_name: 'Operating Effectiveness Q3 Sample Test',
                status: 'Passed',
                effectiveness: 'Effective',
                sample_size: 25,
                exceptions: 0,
                test_date: '2026-09-30'
              }
            ]
          },
          {
            source_key: 'reviewer-note',
            source_name: 'Reviewer Note',
            binding_type: 'instr',
            instruction_text: 'Sample testing verified for all high-risk vendor tiers. Zero exceptions observed.',
            is_instruction_only: true,
            evidence_records: []
          }
        ],

        allowed_evidence_ids: [
          'test_rec_001'
        ]
      }
    ]
  };

  const controlAdapter = new ReviewedInputAdapter(controlPayload);
  const controlAgent = new ControlEffectivenessAgent(controlAdapter, llm);
  const controlResult: any = await controlAgent.execute('resolved-control-assessment-id', {
    execution_mode: 'reviewed_input_only',
    ...controlPayload
  });

  console.log('✅ Control Effectiveness (Reviewed Input Only) Result:');
  console.log('  Success:', controlResult.success);
  console.log('  Execution Mode:', controlResult.execution_mode);
  console.log('  Snapshot ID:', controlResult.snapshot_id);
  console.log('  Results Count:', controlResult.results?.length);
  if (controlResult.results?.length > 0) {
    const r = controlResult.results[0];
    console.log(`  Control: ${r.control_name}`);
    console.log(`  Rating: ${r.rating} (Score: ${r.score})`);
    console.log(`  Justification: ${r.justification?.substring(0, 120)}...`);
    console.log(`  Cited Evidence IDs: ${JSON.stringify(r.cited_evidence_ids)}`);
    console.log(`  Sources Used: ${JSON.stringify(r.sources_used)}`);
  }
  console.log('  Summary Narrative:', controlResult.summary_narrative);
  console.log('  Audit Metadata:', JSON.stringify(controlResult.audit_metadata, null, 2));

  console.log('\n================================================================');
  console.log('🎉 ALL REVIEWED_INPUT_ONLY TESTS COMPLETED SUCCESSFULLY!');
  console.log('================================================================\n');
}

runTests().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});

