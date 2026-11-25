import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { ReviewedInputAdapter, ReviewedInputPayload } from './adapters/reviewed_input_adapter';
import { GeminiLLMClient } from './llm/llm_client';
import { InherentAssessmentAgent, ControlEffectivenessAgent } from './core/agents';

async function runReviewerOverrideTests() {
  console.log('================================================================');
  console.log('🧪 TESTING REVIEWER NOTES & HUMAN OVERRIDE DYNAMICS');
  console.log('================================================================\n');

  // --------------------------------------------------------------------------
  // TEST 1: Adapter Extraction & Regex Override Parsing
  // --------------------------------------------------------------------------
  console.log('--- [1/3] Testing ReviewedInputAdapter Override Parsing ---');

  const testPayload: ReviewedInputPayload = {
    sync: true,
    platform: 'servicenow',
    targetId: 'fc9673af93fbc7505b37f520ed03d619',
    readOnly: true,
    dryRun: true,
    execution_mode: 'reviewed_input_only',
    snapshot_id: 'checklist_test_override_001',
    snapshot_sha256: '766d306f8773ebb1deb0c9a5d18cc449cb4f4d7d9c3ad964d4959c1dacfba33b',
    methodology_id: '2d07229b93ce8f105b37f520ed03d668',
    risk: {
      id: 'fc9673af93fbc7505b37f520ed03d619',
      num: 'RK0020115',
      name: 'Customer data privacy and leakage',
      entity: 'Wissda'
    },
    agent: 'inherent-assessment',
    inherent_tasks: [
      {
        item_key: 'inherent:I4',
        factor_id: 'I4',
        factor_name: 'Customer Conduct',
        scale: 'Impact',
        guidance_bands: ['Low', 'Moderate', 'High', 'Critical'],
        guidance: [
          { band: 'Low', text: 'Minimal customer impact or low priority resolved incidents.' },
          { band: 'Moderate', text: 'Limited customer impact with moderate priority open incidents.' },
          { band: 'High', text: 'Severe customer impact with high priority active incidents.' },
          { band: 'Critical', text: 'Systemic customer breach.' }
        ],
        reviewed_sources: [
          {
            source_key: 'incidents',
            source_name: 'Customer Incidents',
            binding_type: 'table',
            table_name: 'incident',
            // USER SCENARIO: Raw data says Closed and High priority, but reviewer note states: incident is open and low priority
            reviewer_note: 'Incident INC-009941 is open and low priority (closed prematurely in ticketing system due to clerk error).',
            evidence_records: [
              {
                id: 'inc_001',
                record_id: 'inc_001',
                number: 'INC-009941',
                name: 'Data access timeout incident',
                state: 'Closed',
                priority: 'High',
                table: 'incident'
              }
            ]
          }
        ],
        allowed_evidence_ids: ['inc_001']
      }
    ]
  };

  const adapter = new ReviewedInputAdapter(testPayload);

  // Check extracted issues
  const issues = await adapter.getEntityIssues('fc9673af93fbc7505b37f520ed03d619');
  console.log('Extracted Entity Issues:', JSON.stringify(issues, null, 2));

  if (issues.length === 0) {
    throw new Error('Failed: Expected at least 1 issue extracted from reviewed source');
  }

  const issue = issues[0];
  console.log(`Checking override values:`);
  console.log(`- Effective State: "${issue.state}" (Raw State: "${issue.raw_state}")`);
  console.log(`- Effective Priority: "${issue.priority}" (Raw Priority: "${issue.raw_priority}")`);
  console.log(`- Reviewer Note: "${issue.reviewer_note}"`);
  console.log(`- Has Reviewer Override: ${issue.has_reviewer_override}`);

  if (issue.state !== 'Open') {
    throw new Error(`Assertion failed: Expected state to be overridden to 'Open', got '${issue.state}'`);
  }
  if (issue.raw_state !== 'Closed') {
    throw new Error(`Assertion failed: Expected raw_state to remain 'Closed', got '${issue.raw_state}'`);
  }
  if (issue.priority !== 'Low') {
    throw new Error(`Assertion failed: Expected priority to be overridden to 'Low', got '${issue.priority}'`);
  }
  if (issue.raw_priority !== 'High') {
    throw new Error(`Assertion failed: Expected raw_priority to remain 'High', got '${issue.raw_priority}'`);
  }
  if (!issue.has_reviewer_override) {
    throw new Error('Assertion failed: Expected has_reviewer_override to be true');
  }

  console.log('✅ Adapter successfully parsed and applied reviewer overrides!\n');

  // --------------------------------------------------------------------------
  // TEST 2: Inherent Assessment Agent with Human Reviewer Precedence
  // --------------------------------------------------------------------------
  console.log('--- [2/3] Testing InherentAssessmentAgent with Reviewer Overrides ---');
  const llm = new GeminiLLMClient();
  const inherentAgent = new InherentAssessmentAgent(adapter, llm);

  const inherentResult = await inherentAgent.execute('fc9673af93fbc7505b37f520ed03d619', testPayload);
  console.log('Inherent Agent Result:', JSON.stringify(inherentResult, null, 2));

  if (!inherentResult.success) {
    throw new Error(`Inherent agent failed: ${inherentResult.message}`);
  }
  console.log('✅ InherentAssessmentAgent completed successfully with reviewed input!\n');

  // --------------------------------------------------------------------------
  // TEST 3: Control Effectiveness Agent with Reviewer Override
  // --------------------------------------------------------------------------
  console.log('--- [3/3] Testing ControlEffectivenessAgent with Reviewer Override ---');
  const controlPayload: ReviewedInputPayload = {
    sync: true,
    platform: 'servicenow',
    targetId: 'ctrl_inst_001',
    readOnly: true,
    dryRun: true,
    execution_mode: 'reviewed_input_only',
    snapshot_id: 'checklist_ctrl_override_001',
    snapshot_sha256: '888d306f8773ebb1deb0c9a5d18cc449cb4f4d7d9c3ad964d4959c1dacfba33b',
    methodology_id: 'standard-ctrl-methodology-v2',
    risk: {
      id: 'fc9673af93fbc7505b37f520ed03d619',
      num: 'RK0020115',
      name: 'Privileged user escalation',
      entity: 'Wissda'
    },
    agent: 'control-effectiveness',
    control_tasks: [
      {
        item_key: 'control:ctl_001',
        control_id: 'ctl_001',
        control_num: 'CTL00812',
        control_name: 'Quarterly Privileged Access Review',
        factor_id: 'operating-effectiveness',
        factor_name: 'Operating Effectiveness',
        guidance_bands: ['Effective', 'Partially Effective', 'Ineffective'],
        guidance: [
          { band: 'Effective', text: 'All privileged accounts verified with no exceptions.' },
          { band: 'Partially Effective', text: 'Minor procedural exceptions noted.' },
          { band: 'Ineffective', text: 'Control failed substantive testing or repeat audit findings.' }
        ],
        reviewed_sources: [
          {
            source_key: 'test_plan',
            source_name: 'Control Test Plan 2026',
            binding_type: 'table',
            table_name: 'sn_compliance_control_test',
            // Reviewer overrides raw 'Passed'/'Effective' test to Ineffective
            reviewer_note: 'Auditor re-test sample found 4 unauthorized admin accounts; control is ineffective.',
            evidence_records: [
              {
                id: 'test_rec_001',
                record_id: 'test_rec_001',
                number: 'TEST00912',
                name: 'Q3 Privileged Access Sample Test',
                state: 'Passed',
                effectiveness: 'Effective',
                table: 'sn_compliance_control_test'
              }
            ]
          }
        ],
        allowed_evidence_ids: ['test_rec_001']
      }
    ]
  };

  const ctrlAdapter = new ReviewedInputAdapter(controlPayload);
  const ctrlEvidence: any = await ctrlAdapter.getControlEvidence('ctl_001');
  console.log('Control Evidence:', JSON.stringify(ctrlEvidence, null, 2));

  const testRec = ctrlEvidence.tests[0];
  console.log(`Checking control test override:`);
  console.log(`- Effective Effectiveness: "${testRec.effectiveness}" (Raw: "${testRec.raw_effectiveness}")`);
  console.log(`- Reviewer Note: "${testRec.reviewer_note}"`);
  console.log(`- Has Reviewer Override: ${testRec.has_reviewer_override}`);

  if (testRec.effectiveness !== 'Ineffective') {
    throw new Error(`Assertion failed: Expected effectiveness overridden to 'Ineffective', got '${testRec.effectiveness}'`);
  }
  if (!testRec.has_reviewer_override) {
    throw new Error('Assertion failed: Expected has_reviewer_override to be true');
  }

  const ctrlAgent = new ControlEffectivenessAgent(ctrlAdapter, llm);
  const ctrlResult = await ctrlAgent.execute('ctrl_inst_001', controlPayload);
  console.log('Control Agent Result:', JSON.stringify(ctrlResult, null, 2));

  if (!ctrlResult.success) {
    throw new Error(`Control agent failed: ${ctrlResult.message}`);
  }

  console.log('✅ ControlEffectivenessAgent completed successfully with reviewer overrides!\n');
  console.log('🎉 ALL REVIEWER OVERRIDE TESTS PASSED PERFECTLY!');
}

runReviewerOverrideTests().catch(err => {
  console.error('❌ Test failed with error:', err);
  process.exit(1);
});
