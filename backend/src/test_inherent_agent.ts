import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { SalesforceAdapter } from './adapters/salesforce';
import { GeminiLLMClient } from './llm/llm_client';
import { InherentAssessmentAgent } from './core/agents';

async function testInherentAssessment() {
  const riskId = process.argv[2] || 'a6lKW0000012ky2YAA';
  console.log(`=======================================================`);
  console.log(` RUNNING INHERENT ASSESSMENT AGENT ON: ${riskId}`);
  console.log(`=======================================================\n`);

  const adapter = new SalesforceAdapter();
  const llm = new GeminiLLMClient();

  console.log('1. Adapter and Gemini LLM Client initialized.');
  console.log('2. Executing InherentAssessmentAgent...');

  const agent = new InherentAssessmentAgent(adapter, llm);
  const result = await agent.execute(riskId);

  console.log('\n--- Execution Result ---');
  console.log('Success:', result.success);
  console.log('Message:', result.message);
  console.log('Details:', JSON.stringify(result.details, null, 2));

  console.log('\n3. Verifying Created/Updated Assessment Ratings on Salesforce...');
  const assessment = await adapter.getAssessmentInstance(riskId);
  if (assessment?.sysId) {
    const ratings = await (adapter as any).querySOQL(
      `SELECT Id, Name, Risk__Category__c, Risk__Band__c, Risk__Value__c, Risk__Best_Case__c, Risk__Worst_Case__c, Risk__Justification__c FROM Risk__Risk_Assessment_Rating__c WHERE Risk__Risk_Assessment__c = '${assessment.sysId}'`
    );
    console.log(`Found ${ratings.length} Risk Assessment Rating records:`);
    ratings.forEach((r: any) => {
      console.log(` • [${r.Risk__Category__c}] ID: ${r.Id} | Band: ${r.Risk__Band__c} | Value: ${r.Risk__Value__c} | Range: [${r.Risk__Best_Case__c} - ${r.Risk__Worst_Case__c}]`);
      console.log(`   Justification: ${r.Risk__Justification__c}`);
    });
  }

  console.log('\n4. Checking EMA Audit Trail...');
  const auditTrails = await (adapter as any).querySOQL(
    `SELECT Id, Name, Risk__c, CreatedDate FROM Ema_Audit_Trail__c WHERE Risk__c = '${riskId}' ORDER BY CreatedDate DESC LIMIT 2`
  );
  console.log(`Found ${auditTrails.length} recent Ema_Audit_Trail__c records for risk:`);
  auditTrails.forEach((trail: any) => {
    console.log(` • ID: ${trail.Id} | Name: ${trail.Name} | Created: ${trail.CreatedDate}`);
  });

  console.log('\n=======================================================');
  console.log(' INHERENT ASSESSMENT AGENT TEST FINISHED');
  console.log('=======================================================');
}

testInherentAssessment().catch(err => {
  console.error('\n❌ Inherent Assessment Error:', err);
  process.exit(1);
});
