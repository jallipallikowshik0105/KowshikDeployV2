import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { SalesforceAdapter } from './adapters/salesforce';
import { GeminiLLMClient } from './llm/llm_client';
import { ControlEffectivenessAgent } from './core/agents';

async function testControlEffectiveness() {
  const instanceId = process.argv[2] || 'a90KW000000sonTYAQ';
  console.log(`=======================================================`);
  console.log(` RUNNING CONTROL EFFECTIVENESS AGENT ON: ${instanceId}`);
  console.log(`=======================================================\n`);

  const adapter = new SalesforceAdapter();
  const llm = new GeminiLLMClient();

  // Step 1: Resolve assessment instance
  console.log('--- 1. Resolving Assessment Instance ---');
  const assessment = await adapter.getAssessmentInstance(instanceId);
  console.log('Assessment:', JSON.stringify(assessment, null, 2));
  if (!assessment) throw new Error('No assessment instance found');

  // Step 2: Show control factor rows
  console.log('\n--- 2. Control Factor Rows (Risk__Control_Assessment__c) ---');
  const rows = await adapter.getControlFactorRows(assessment.sysId);
  console.log(`Found ${rows.length} control assessment rows:`);
  rows.forEach((r, i) => {
    console.log(` [${i+1}] Row ID: ${r.sysId}`);
    console.log(`      Control: ${r.controlName} (${r.controlSysId})`);
    console.log(`      Factor: ${r.factorSysId}`);
  });

  if (rows.length === 0) {
    console.warn('\n⚠️  No control rows found. Creating a test control assessment row first...');
    return;
  }

  // Step 3: Show evidence for each control
  console.log('\n--- 3. Control Evidence ---');
  for (const row of rows.slice(0, 3)) {
    if (!row.controlSysId) { console.log(` Skipping row ${row.sysId} — no controlSysId`); continue; }
    const evidence = await adapter.getControlEvidence(row.controlSysId);
    console.log(` Control: ${row.controlName}`);
    console.log(`   Effectiveness: ${evidence.effectiveness} | Status: ${evidence.status}`);
    console.log(`   Latest Result: ${evidence.latestResult}`);
    console.log(`   Result Date: ${evidence.resultDate}`);
  }

  // Step 4: Run agent
  console.log('\n--- 4. Executing ControlEffectivenessAgent ---');
  console.log(`Target: assessment ${assessment.sysId} (risk ${assessment.riskSysId})\n`);

  const agent = new ControlEffectivenessAgent(adapter, llm);
  // Pass the assessment sysId (not risk id) so agent can find control rows
  const result = await agent.execute(assessment.sysId);

  console.log('\n--- 5. Execution Result ---');
  console.log('Success:', result.success);
  console.log('Message:', result.message);
  console.log('Details:');
  result.details.forEach((d: any) => {
    console.log(`  • ${d.control || '?'}: ${d.rating || d.error} [${d.action || 'assessed'}] verified=${d.verified}`);
    if (d.justification) console.log(`    Justification: ${String(d.justification).substring(0, 150)}...`);
  });

  // Step 5: Verify written values in Salesforce
  console.log('\n--- 6. Verification — Reading back Risk__Control_Assessment__c ---');
  const targetRiskId = assessment.riskSysId;
  const updatedRows = await (adapter as any).querySOQL(
    `SELECT Id, Name, Risk__Control_Effectiveness__c, Risk__Anticipated_Control_Effectiveness__c, Risk__Overall_Control_Assessment__c, Risk__Justification__c, Risk__Control_Effectiveness_Value__c FROM Risk__Control_Assessment__c WHERE Risk__Risk_Control_Lookup__r.Risk__Risk__c = '${targetRiskId}' LIMIT 10`
  );
  console.log(`${updatedRows.length} control assessment records on Salesforce:`);
  updatedRows.forEach((r: any) => {
    console.log(` • Row: ${r.Id}`);
    console.log(`   Design Rating:      ${r.Risk__Control_Effectiveness__c}`);
    console.log(`   Performance Rating: ${r.Risk__Anticipated_Control_Effectiveness__c}`);
    console.log(`   Overall Rating:     ${r.Risk__Overall_Control_Assessment__c}`);
    console.log(`   Score Value:        ${r.Risk__Control_Effectiveness_Value__c}`);
    console.log(`   Justification:      ${String(r.Risk__Justification__c || '').substring(0, 120)}...`);
  });

  // Step 6: Check new audit trail entry
  console.log('\n--- 7. EMA Audit Trail (latest) ---');
  const trails = await (adapter as any).querySOQL(
    `SELECT Id, Name, CreatedDate FROM Ema_Audit_Trail__c WHERE Risk__c = '${targetRiskId}' ORDER BY CreatedDate DESC LIMIT 3`
  );
  trails.forEach((t: any) => {
    console.log(` • ${t.Name} | ID: ${t.Id} | Created: ${t.CreatedDate}`);
  });

  console.log('\n=======================================================');
  console.log(' CONTROL EFFECTIVENESS AGENT TEST FINISHED');
  console.log('=======================================================');
}

testControlEffectiveness().catch(err => {
  console.error('\n❌ Error:', err.message || err);
  process.exit(1);
});
