import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { SalesforceAdapter } from './adapters/salesforce';

async function runComprehensiveSalesforceTest() {
  const riskId = 'a6l8Y000000wrrvQAA';
  console.log(`=======================================================`);
  console.log(` SALESFORCE INTEGRATION TEST FOR RECORD: ${riskId}`);
  console.log(`=======================================================\n`);

  const adapter = new SalesforceAdapter();

  // Test 1: Fetch Risk
  console.log('--- TEST 1: Fetch Risk Record ---');
  const risk = await adapter.getRisk(riskId);
  console.log('Result:', JSON.stringify(risk, null, 2));
  if (!risk) throw new Error('Risk not found');

  // Test 2: Fetch Controls for Business Unit
  console.log('\n--- TEST 2: Fetch Controls for Business Unit ---');
  const controls = await adapter.getControlsForEntity(risk.profileSysId || '');
  console.log(`Retrieved ${controls.length} controls for Business Unit ${risk.profileSysId}:`);
  controls.forEach(c => {
    console.log(` • ID: ${c.sysId} | Name: ${c.name} | Category: ${c.category} | Active: ${c.active}`);
  });

  // Test 3: Existing Risk-Control Mappings
  console.log('\n--- TEST 3: Existing Risk-Control Mappings ---');
  const existingMappings = await adapter.getExistingRiskControlMappings(riskId);
  console.log(`Existing mappings count: ${existingMappings?.size || 0}`);
  if (existingMappings) {
    for (const ctrlId of existingMappings) {
      console.log(` • Mapped Control: ${ctrlId}`);
    }
  }

  // Test 4: Control Evidence Retrieval
  if (controls.length > 0) {
    console.log('\n--- TEST 4: Control Evidence Retrieval ---');
    const firstCtrl = controls[0];
    const evidence = await adapter.getControlEvidence(firstCtrl.sysId);
    console.log(`Evidence for control ${firstCtrl.name} (${firstCtrl.sysId}):`);
    console.log(` • Effectiveness: ${evidence.effectiveness}`);
    console.log(` • Status: ${evidence.status}`);
    console.log(` • Latest Result: ${evidence.latestResult}`);
    console.log(` • Result Date: ${evidence.resultDate}`);
  }

  // Test 5: Assessment Instance Resolution
  console.log('\n--- TEST 5: Assessment Instance Resolution ---');
  const assessmentInstance = await adapter.getAssessmentInstance(riskId);
  console.log('Assessment Instance for Risk:', JSON.stringify(assessmentInstance, null, 2));

  if (assessmentInstance?.sysId) {
    // Test 6: Inherent Rating Rows (Likelihood & Impact)
    console.log('\n--- TEST 6: Fetch Inherent Rating Rows (Likelihood & Impact) ---');
    const manualRows = await adapter.getAnswerableManualRows(assessmentInstance.sysId);
    console.log(`Retrieved ${manualRows.length} inherent rating dimensions:`);
    manualRows.forEach(r => {
      console.log(` • ID: ${r.sysId} | Dimension: ${r.factorName} | Choices: ${r.choiceList.join(', ')}`);
    });

    // Test 7: Control Factor Rows
    console.log('\n--- TEST 7: Fetch Control Factor Rows ---');
    const ctrlRows = await adapter.getControlFactorRows(assessmentInstance.sysId);
    console.log(`Retrieved ${ctrlRows.length} control assessment rows.`);
    ctrlRows.forEach(cr => {
      console.log(` • Row: ${cr.sysId} | Control: ${cr.controlName} (${cr.controlSysId})`);
    });
  }

  // Test 8: Write Audit Trail (Ema_Audit_Trail__c)
  console.log('\n--- TEST 8: Write Ema Audit Trail ---');
  await adapter.writeObservabilityTrace({
    agentName: 'RiskControlMappingAgent',
    targetId: riskId,
    riskSysId: riskId,
    outcome: 'success',
    assessmentNumber: 'TEST-RA-001',
    summary: `Test audit trail for record ${riskId} executed at ${new Date().toISOString()}`,
    html: `<p>Test execution completed successfully for Risk ${risk.name} (${riskId}).</p>`
  });
  console.log('✅ Audit trail write call completed.');

  // Test 9: Update AI Recommendation on grc__Risk__c
  console.log('\n--- TEST 9: Update AI Recommendation on grc__Risk__c ---');
  const testNarrative = `<h3>🔍 RISK-CONTROL MAPPING ANALYSIS</h3><p><b>RATIONALE:</b><br/>Verified live connection and automated evaluation for Risk ${risk.name}.</p><p><b>STATUS:</b><br/>Operational validation completed at ${new Date().toISOString()}.</p><p style="color:#666; font-size:12px; margin-top:12px;"><i>Tested by SalesforceAdapter · ${new Date().toISOString()}</i></p>`;
  const updateSuccess = await adapter.writeRiskMappingSummary(riskId, testNarrative);
  console.log('Update success:', updateSuccess);

  console.log('\n=======================================================');
  console.log(' ALL SALESFORCE INTEGRATION TESTS COMPLETED SUCCESSFULLY');
  console.log('=======================================================');
}

runComprehensiveSalesforceTest().catch(err => {
  console.error('\n❌ Test Error:', err);
  process.exit(1);
});
