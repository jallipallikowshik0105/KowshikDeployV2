import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { InMemoryAdapter } from './adapters/in_memory';
import { ReviewedInputAdapter } from './adapters/reviewed_input_adapter';
import { GeminiLLMClient } from './llm/llm_client';
import { ControlEffectivenessAgent } from './core/agents';

async function testControlDesignFactors() {
  console.log('================================================================');
  console.log('🧪 TESTING CONTROL EFFECTIVENESS WITH CONTROL DESIGN FACTORS');
  console.log('================================================================\n');

  const llm = new GeminiLLMClient();

  // --------------------------------------------------------------------------
  // TEST 1: Control Design (without audit execution tests) + Operating Test
  // --------------------------------------------------------------------------
  console.log('--- [1/2] Multi-Factor Assessment: Control Design (no sample tests) + Operating ---');
  const multiFactorPayload = {
    risk: {
      name: 'Cross-Border Wire Fraud Exposure',
      description: 'Risk that internal or external actors initiate fraudulent or unauthorized SWIFT fund transfers bypassing limits.',
      entity: 'Commercial Banking Operations'
    },
    controls: [
      {
        id: 'CTL-001',
        name: 'Dual Authorization for High-Value Wire Transfers',
        description: 'Transfers exceeding $50,000 require independent approval by two authorized managers with segregated credential roles.',
        category: 'Financial Controls',
        factors: [
          {
            id: 'FAC-CTL-DESIGN',
            name: 'Control Design',
            guidance: 'Effective: Dual authorization policy is mandated on paper with segregation of duties; Ineffective: No independent approval requirement or policy gaps.',
            scale: ['Effective', 'Needs Improvement', 'Ineffective']
            // Intentionally NO controlTest here: tests whether the agent assesses the design
            // on the basis of the control specification without falsely fast-tracking to weakest rating.
          },
          {
            id: 'FAC-CTL-OPERATING',
            name: 'Operating Effectiveness',
            guidance: 'Effective: Operating test passed with 0 sample exceptions; Ineffective: Operating test failed or open high-priority issues exist.',
            scale: ['Effective', 'Partially Effective', 'Ineffective'],
            controlTest: {
              testNumber: 'CT-OPE-01',
              testName: 'Operating Execution Sample Test',
              status: 'Failed',
              effectiveness: 'Ineffective',
              openIssues: [
                {
                  number: 'ISS-102',
                  desc: 'Operating breakdown: Secondary approvals were bypassed during month-end volume spikes.',
                  priority: 'High'
                }
              ]
            }
          }
        ]
      }
    ]
  };

  const adapter1 = new InMemoryAdapter(multiFactorPayload);
  const agent1 = new ControlEffectivenessAgent(adapter1, llm);
  const result1 = await agent1.execute('test_instance_001', { readOnly: true });

  console.log('Result 1:');
  console.log('  Success:', result1.success);
  console.log('  Message:', result1.message);
  console.log('  Controls Output:');
  for (const c of (result1.controls || [])) {
    console.log(`    Control: ${c.control} (${c.controlSysId})`);
    console.log(`    Overall Score: ${c.overallScore} / ${c.maxPossibleScore} -> Overall Rating: ${c.overallRating}`);
    console.log(`    Breakdown: ${c.scoreBreakdown}`);
    console.log(`    Factors evaluated (${c.factors.length}):`);
    for (const f of c.factors) {
      console.log(`      • [${f.factor}] Rating: ${f.rating} (Score: ${f.score})`);
      console.log(`        Justification: ${f.justification.substring(0, 120)}...`);
    }
  }

  // --------------------------------------------------------------------------
  // TEST 2: Reviewed Input Only Mode with Design Effectiveness Task
  // --------------------------------------------------------------------------
  console.log('\n--- [2/2] Reviewed Input Only Mode with Design Task ---');
  const reviewedPayload = {
    sync: true,
    platform: 'servicenow',
    agent: 'control-effectiveness',
    targetId: 'target-control-instance-002',
    readOnly: true,
    dryRun: true,
    execution_mode: 'reviewed_input_only',
    snapshot_id: 'snapshot-ctl-design-001',
    snapshot_sha256: 'abc123sha256',
    methodology_id: 'standard-control-methodology-v1',

    risk: {
      id: 'fc9673af93fbc7505b37f520ed03d619',
      num: 'RK0020115',
      name: 'Bribery and corruption',
      entity: 'Wissda'
    },

    control_tasks: [
      {
        item_key: 'control:b9673af93fbc7505b37f520ed03d622:design_effectiveness',
        control_id: 'b9673af93fbc7505b37f520ed03d622',
        control_num: 'CTRL001021',
        control_name: 'Anti-Bribery Due Diligence on Third Parties',
        control_description: 'Mandatory background screening, beneficial ownership verification, and anti-corruption certification before onboarding third-party vendors.',
        factor_id: 'design-effectiveness',
        factor_name: 'Design Effectiveness',
        scale: 'Effectiveness',

        guidance_bands: ['Effective', 'Partially Effective', 'Ineffective'],
        guidance: [
          {
            band: 'Effective',
            text: 'Control design is comprehensive, preventive in nature, and completely addresses the corruption risk with mandatory policy checkpoints.'
          },
          {
            band: 'Partially Effective',
            text: 'Control design has minor gaps in screening scope or discretionary exceptions.'
          },
          {
            band: 'Ineffective',
            text: 'Control design lacks essential anti-corruption checks or segregation of duties.'
          }
        ],

        reviewed_sources: [
          {
            source_key: 'policy-spec',
            source_name: 'Third Party Vendor Compliance Policy v3.2',
            binding_type: 'instr',
            instruction_text: 'Policy mandates that all third-party vendors with contracts > $10,000 must undergo Level-3 due diligence and senior compliance officer sign-off before vendor creation in SAP.',
            is_instruction_only: true,
            evidence_records: []
          }
        ],
        allowed_evidence_ids: []
      }
    ]
  };

  const adapter2 = new ReviewedInputAdapter(reviewedPayload);
  const agent2 = new ControlEffectivenessAgent(adapter2, llm);
  const result2 = await agent2.execute('target-control-instance-002', {
    execution_mode: 'reviewed_input_only',
    ...reviewedPayload
  });

  console.log('Result 2 (Reviewed Input Only):');
  console.log('  Success:', result2.success);
  console.log('  Message:', result2.message);
  for (const r of (result2.results || [])) {
    console.log(`    Factor: ${r.factor_name} (${r.factor_id})`);
    console.log(`    Rating: ${r.rating} (Score: ${r.score})`);
    console.log(`    Justification: ${r.justification}`);
  }

  console.log('\n================================================================');
  console.log('🎉 CONTROL DESIGN FACTORS TESTS FINISHED');
  console.log('================================================================');
}

testControlDesignFactors().catch(err => {
  console.error('❌ Test failed with error:', err);
  process.exit(1);
});

