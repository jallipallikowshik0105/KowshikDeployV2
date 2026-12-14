import { BaseGRCAdapter } from './base';
import { Risk, Control, TestEvidence, AssessmentInstance, Factor, FactorResponse, ProcessDetails, ControlTestingUniverse } from '../core/models';

export interface InMemoryAgentPayload {
  risk?: {
    id?: string;
    sysId?: string;
    name?: string;
    description?: string;
    entity?: string;
    profileName?: string;
    profileSysId?: string;
    citations?: string;
  };
  // Risk Control Mapping inputs
  controls?: Array<{
    id?: string;
    sysId?: string;
    name?: string;
    description?: string;
    category?: string;
    active?: boolean;
    tests?: any[];
    openIssues?: any[];
    factors?: any[];
    controlTest?: any;
    [key: string]: any;
  }>;
  candidateControls?: Array<any>;
  alreadyMappedControlIds?: string[];
  entityOpenIssues?: Array<{
    number?: string;
    desc: string;
    state?: string;
    priority?: string;
  }>;
  issues?: Array<any>;

  // Inherent Assessment inputs (support both hierarchical dimensions & flat factors)
  assessment?: {
    dimensions?: {
      impact?: {
        description?: string;
        factors?: Array<any>;
      };
      likelihood?: {
        description?: string;
        factors?: Array<any>;
      };
    };
    factors?: Array<any>;
  };
  factors?: Array<any>;
  investigationEvidence?: {
    financial?: any;
    regulatory?: any;
    customer?: any;
    reputational?: any;
    [key: string]: any;
  };

  // Control Effectiveness inputs
  controlsToAssess?: Array<{
    controlId?: string;
    id?: string;
    sysId?: string;
    controlName?: string;
    name?: string;
    tests?: Array<{
      testNumber?: string;
      number?: string;
      testName?: string;
      name?: string;
      status?: string;
      effectiveness?: string;
      state?: string;
      latestResult?: string;
      resultDate?: string;
      sampleSizeTested?: number;
      sampleExceptions?: number;
      openIssues?: any[];
    }>;
    openIssues?: Array<{
      issueNumber?: string;
      number?: string;
      description?: string;
      desc?: string;
      priority?: string;
      state?: string;
    }>;
  }>;
  controlFactors?: Array<{
    id?: string;
    sysId?: string;
    factorSysId?: string;
    name?: string;
    factorName?: string;
    description?: string;
    factorDesc?: string;
    guidance?: string;
    scale?: string[];
    choiceList?: string[];
    choiceMap?: Record<string, number>;
  }>;
  ratingScale?: string[];
  factorGuidance?: string | { name?: string; guidance?: string };
  guidance?: string;
}

export function buildControlChoiceMap(scale: string[]): Record<string, number> {
  const choiceMap: Record<string, number> = {};
  if (!scale || scale.length === 0) return { Effective: 3, 'Partially Effective': 2, Ineffective: 1 };

  const first = (scale[0] || '').toLowerCase().trim();
  const last = (scale[scale.length - 1] || '').toLowerCase().trim();

  const firstIsGood = first.includes('effect') && !first.includes('ineffect') && !first.includes('partial');
  const lastIsBad = last.includes('ineffect') || last.includes('fail') || last.includes('poor') || last.includes('unsatisfactory');
  const firstIsBad = first.includes('ineffect') || first.includes('fail') || first.includes('poor') || first.includes('unsatisfactory');
  const lastIsGood = last.includes('effect') && !last.includes('ineffect') && !last.includes('partial');

  if (firstIsGood || lastIsBad) {
    // Best -> Worst: e.g. ['Effective', 'Needs Improvement', 'Ineffective']
    const len = scale.length;
    scale.forEach((label, idx) => {
      choiceMap[label] = len - idx;
    });
  } else if (firstIsBad || lastIsGood) {
    // Worst -> Best: e.g. ['Ineffective', 'Needs Improvement', 'Effective']
    scale.forEach((label, idx) => {
      choiceMap[label] = idx + 1;
    });
  } else {
    // Default Best -> Worst
    const len = scale.length;
    scale.forEach((label, idx) => {
      choiceMap[label] = len - idx;
    });
  }
  return choiceMap;
}

export class InMemoryAdapter extends BaseGRCAdapter {
  private riskRecord!: Risk;
  private assessmentInstanceRecord!: AssessmentInstance;
  private controlRecords: Control[] = [];
  private controlEvidenceMap = new Map<string, TestEvidence>();
  private factorEvidenceMap = new Map<string, TestEvidence>();
  private inherentFactors: Factor[] = [];
  private controlFactorRows: FactorResponse[] = [];
  private factorChoiceMap = new Map<string, Factor>();
  private alreadyMappedIds = new Set<string>();
  private entityIssues: Array<{ desc: string; state: string; number?: string; priority?: string }> = [];

  // Inherent specific evidence buffers
  private financialEvents: any[] = [];
  private complianceExams: any[] = [];
  private grcIssues: any[] = [];
  private incidents: any[] = [];
  private externalEvents: any[] = [];

  // Recorded outputs & telemetry
  public recordedWrites: {
    controlEffectiveness: any[];
    inherentFactors: any[];
    riskControlMappings: any[];
    failures: any[];
    riskMappingSummary?: string;
    inherentSummary?: string;
    controlSummary?: string;
    traces: any[];
  } = {
      controlEffectiveness: [],
      inherentFactors: [],
      riskControlMappings: [],
      failures: [],
      traces: []
    };

  constructor(private rawData: InMemoryAgentPayload) {
    super();
    this.initializeData(rawData || {});
  }

  private initializeData(data: InMemoryAgentPayload) {
    // 1. Initialize Risk
    const r = data.risk || {};
    const riskId = r.id || r.sysId || 'in_memory_risk_001';
    const profileId = r.profileSysId || 'in_memory_entity_001';
    const profileName = r.entity || r.profileName || 'Default Entity';

    this.riskRecord = {
      sysId: riskId,
      name: r.name || 'Unnamed Risk',
      description: r.description || '',
      profileSysId: profileId,
      profileName,
      citations: r.citations || ''
    };

    // 2. Initialize Assessment Instance
    this.assessmentInstanceRecord = {
      sysId: 'in_memory_instance_001',
      riskSysId: riskId,
      number: 'ASMT-INMEM-001'
    };

    // 3. Initialize Already Mapped Controls
    if (Array.isArray(data.alreadyMappedControlIds)) {
      data.alreadyMappedControlIds.forEach(id => this.alreadyMappedIds.add(id));
    }

    // 4. Initialize Entity Issues
    const rawIssues = data.entityOpenIssues || data.issues || [];
    this.entityIssues = rawIssues.map((iss: any, idx: number) => ({
      number: iss.number || iss.issueNumber || `ISS-${idx + 1}`,
      desc: iss.desc || iss.description || '',
      state: iss.state || 'Open',
      priority: iss.priority || 'Medium'
    }));

    // 5. Initialize Control Effectiveness Factors (multi-factor or single fallback)
    const defaultControlFactors: Factor[] = [];
    if (Array.isArray(data.controlFactors) && data.controlFactors.length > 0) {
      data.controlFactors.forEach((cf: any, idx: number) => {
        const fId = cf.id || cf.sysId || cf.factorSysId || `ctl_fac_${idx + 1}`;
        const fName = cf.name || cf.factorName || `Control Factor ${idx + 1}`;
        const fDesc = cf.description || cf.factorDesc || fName;
        const isDesign = fName.toLowerCase().includes('design') || fId.toLowerCase().includes('design');
        const guidance = cf.guidance || (isDesign
          ? 'Effective: Control design adequately covers the risk mechanism on paper with segregation of duties; Ineffective: Control design has structural blindspots or policy gaps.'
          : 'Operating effectiveness based on test execution evidence and open issues.');
        const scale = cf.scale || cf.choiceList || ['Effective', 'Partially Effective', 'Ineffective'];
        const choiceMap: Record<string, number> = cf.choiceMap && Object.keys(cf.choiceMap).length > 0
          ? cf.choiceMap
          : buildControlChoiceMap(scale);
        const factorObj: Factor = {
          sysId: fId,
          factorSysId: fId,
          factorName: fName,
          factorDesc: fDesc,
          guidance,
          choiceList: scale,
          choiceMap
        };
        defaultControlFactors.push(factorObj);
        this.factorChoiceMap.set(fId, factorObj);
      });
    } else {
      const scale = data.ratingScale || ['Effective', 'Partially Effective', 'Ineffective', 'Not Assessed'];
      const choiceMap: Record<string, number> = buildControlChoiceMap(scale);
      const guidance = typeof data.factorGuidance === 'string'
        ? data.factorGuidance
        : (data.factorGuidance?.guidance || data.guidance || 'Operating effectiveness based on test execution evidence and open issues.');
      const singleFactor: Factor = {
        sysId: 'ctl_effectiveness_factor_001',
        factorSysId: 'ctl_effectiveness_factor_001',
        factorName: typeof data.factorGuidance === 'object' && data.factorGuidance?.name ? data.factorGuidance.name : 'Design & Operating Effectiveness',
        factorDesc: 'Assessment of control mitigating performance.',
        guidance,
        choiceList: scale,
        choiceMap
      };
      defaultControlFactors.push(singleFactor);
      this.factorChoiceMap.set('ctl_effectiveness_factor_001', singleFactor);
    }

    // 6. Initialize Controls (for Risk-Control Mapping & Control Effectiveness)
    const rawControls = data.controlsToAssess || data.controls || data.candidateControls || [];
    rawControls.forEach((c: any, idx: number) => {
      const ctlId = c.controlId || c.id || c.sysId || `ctl_${idx + 1}`;
      const ctlName = c.controlName || c.name || `Control ${idx + 1}`;
      const ctlDesc = c.description || c.desc || '';
      const ctlCategory = c.category || 'General';

      this.controlRecords.push({
        sysId: ctlId,
        name: ctlName,
        description: ctlDesc,
        category: ctlCategory,
        profileSysId: profileId,
        active: c.active !== false
      });

      // Prepare Control Test Evidence
      const rawTests = Array.isArray(c.tests) ? c.tests : (c.tests && typeof c.tests === 'object' ? [c.tests] : []);
      const normalizedTests = rawTests.map((t: any, tIdx: number) => {
        const rawTestIssues = Array.isArray(t.openIssues) ? t.openIssues : (t.openIssues && typeof t.openIssues === 'object' ? [t.openIssues] : []);
        return {
          sysId: t.sysId || `test_${ctlId}_${tIdx + 1}`,
          number: t.number || t.testNumber || `CT-${tIdx + 1}`,
          name: t.name || t.testName || `Test ${tIdx + 1}`,
          state: t.state || 'Closed Complete',
          effectiveness: t.effectiveness || (t.status === 'Passed' ? 'Effective' : (t.status === 'Failed' ? 'Ineffective' : 'none')),
          status: t.status || (t.effectiveness === 'Effective' ? 'Passed' : 'In Progress'),
          latestResult: t.latestResult || t.status || 'Satisfactory',
          resultDate: t.resultDate || t.testDate || new Date().toISOString().substring(0, 10),
          openIssues: rawTestIssues.map((oi: any, oIdx: number) => ({
            sysId: oi.sysId || `oi_${oIdx + 1}`,
            number: oi.number || oi.issueNumber || `OI-${oIdx + 1}`,
            desc: oi.desc || oi.description || '',
            state: oi.state || 'Open',
            priority: oi.priority || 'Medium'
          })),
          closedIssues: t.closedIssues || 0
        };
      });

      const rawControlIssues = Array.isArray(c.openIssues) ? c.openIssues : (c.openIssues && typeof c.openIssues === 'object' ? [c.openIssues] : []);
      const normalizedControlIssues = rawControlIssues.map((ci: any, ciIdx: number) => ({
        sysId: ci.sysId || `ci_${ctlId}_${ciIdx + 1}`,
        number: ci.number || ci.issueNumber || `CI-${ciIdx + 1}`,
        desc: ci.desc || ci.description || '',
        state: ci.state || 'Open',
        priority: ci.priority || 'High'
      }));

      this.controlEvidenceMap.set(ctlId, {
        sysId: ctlId,
        number: `CTL-${ctlId}`,
        name: ctlName,
        state: 'Active',
        effectiveness: normalizedTests[0]?.effectiveness || 'none',
        status: normalizedTests[0]?.status || 'Active',
        latestResult: normalizedTests[0]?.latestResult || ctlDesc,
        resultDate: normalizedTests[0]?.resultDate,
        openIssues: normalizedControlIssues,
        closedIssues: 0
      });
      (this.controlEvidenceMap.get(ctlId) as any).description = ctlDesc;
      (this.controlEvidenceMap.get(ctlId) as any).category = ctlCategory;
      (this.controlEvidenceMap.get(ctlId) as any).tests = normalizedTests;

      // Link control to assessment response rows for Control Effectiveness
      if (Array.isArray(c.factors) && c.factors.length > 0) {
        c.factors.forEach((f: any, fIdx: number) => {
          const fId = f.id || f.sysId || `fac_${ctlId}_${fIdx + 1}`;
          const fName = f.name || f.factorName || `Factor ${fIdx + 1}`;
          const fDesc = f.description || f.factorDesc || fName;
          const isDesign = fName.toLowerCase().includes('design') || fId.toLowerCase().includes('design');
          const guidance = f.guidance || (isDesign
            ? 'Effective: Control design adequately covers the risk mechanism on paper with segregation of duties; Ineffective: Control design has structural blindspots or policy gaps.'
            : 'Operating effectiveness based on test execution evidence and open issues.');
          const scale = f.scale || f.choiceList || ['Effective', 'Partially Effective', 'Ineffective'];
          const choiceMap: Record<string, number> = f.choiceMap && Object.keys(f.choiceMap).length > 0
            ? f.choiceMap
            : buildControlChoiceMap(scale);
          const factorObj: Factor = {
            sysId: fId,
            factorSysId: fId,
            factorName: fName,
            factorDesc: fDesc,
            guidance,
            choiceList: scale,
            choiceMap
          };
          this.factorChoiceMap.set(fId, factorObj);

          this.controlFactorRows.push({
            sysId: `resp_ctl_${ctlId}_${fId}`,
            factorSysId: fId,
            factorName: fName,
            controlSysId: ctlId,
            controlName: ctlName
          });

          // Ingest factor-level control test evidence
          const testData = f.controlTest || f.evidence || f.test;
          const factorTests: any[] = [];
          const factorIssues: any[] = [];
          const designNotes = testData?.notes || testData?.designNotes || testData?.description || f.notes || null;

          if (testData) {
            const rawFactorOpenIssues = Array.isArray(testData.openIssues)
              ? testData.openIssues
              : (testData.openIssues && typeof testData.openIssues === 'object' ? [testData.openIssues] : []);

            if (testData.status || testData.effectiveness || testData.result || testData.notes) {
              const testItem = {
                sysId: `test_${fId}`,
                number: testData.testNumber || testData.number || `CT-${fId}`,
                name: testData.testName || testData.name || `${fName} Test`,
                state: testData.state || 'Closed Complete',
                effectiveness: testData.effectiveness || (testData.status === 'Passed' ? 'Effective' : (testData.status === 'Failed' ? 'Ineffective' : 'none')),
                status: testData.status || (testData.effectiveness === 'Effective' ? 'Passed' : 'Failed'),
                latestResult: testData.result || testData.latestResult || (designNotes ? `${testData.status || 'Completed'}: ${designNotes}` : (testData.status || 'Completed')),
                resultDate: testData.resultDate || testData.testDate || new Date().toISOString().substring(0, 10),
                openIssues: rawFactorOpenIssues.map((oi: any, oIdx: number) => ({
                  sysId: oi.sysId || `oi_${fId}_${oIdx + 1}`,
                  number: oi.number || `OI-${oIdx + 1}`,
                  desc: oi.desc || oi.description || '',
                  state: 'Open',
                  priority: oi.priority || 'Medium'
                })),
                closedIssues: 0,
                notes: designNotes
              };
              factorTests.push(testItem);
              normalizedTests.push(testItem);
            }
            if (rawFactorOpenIssues.length > 0) {
              rawFactorOpenIssues.forEach((oi: any, oiIdx: number) => {
                const issueItem = {
                  sysId: `ci_${fId}_${oiIdx + 1}`,
                  number: oi.number || oi.issueNumber || `CI-${oiIdx + 1}`,
                  desc: oi.desc || oi.description || '',
                  state: 'Open',
                  priority: oi.priority || 'High'
                };
                factorIssues.push(issueItem);
                normalizedControlIssues.push(issueItem);
              });
            }
          }

          // Factor-isolated evidence map entry
          const factorEvidence: TestEvidence = {
            sysId: ctlId,
            number: `CTL-${ctlId}`,
            name: `${ctlName} [${fName}]`,
            state: 'Active',
            effectiveness: factorTests[0]?.effectiveness || 'none',
            status: factorTests[0]?.status || 'Active',
            latestResult: factorTests[0]?.latestResult || ctlDesc,
            resultDate: factorTests[0]?.resultDate,
            openIssues: factorIssues,
            closedIssues: 0
          };
          (factorEvidence as any).description = ctlDesc;
          (factorEvidence as any).category = ctlCategory;
          (factorEvidence as any).notes = designNotes;
          (factorEvidence as any).tests = factorTests;
          this.factorEvidenceMap.set(`${ctlId}___${fId}`, factorEvidence);
        });
      } else {
        // Fall back to defaultControlFactors
        defaultControlFactors.forEach(cf => {
          this.controlFactorRows.push({
            sysId: `resp_ctl_${ctlId}_${cf.factorSysId}`,
            factorSysId: cf.factorSysId,
            factorName: cf.factorName,
            controlSysId: ctlId,
            controlName: ctlName
          });
        });
      }
    });

    // 6. Initialize Inherent Assessment Factors (Hierarchy & Flat supported)
    const factorList: any[] = [];
    if (data.assessment?.dimensions) {
      const { impact, likelihood } = data.assessment.dimensions;
      if (impact?.factors && Array.isArray(impact.factors)) {
        impact.factors.forEach(f => factorList.push({ ...f, dimension: 'Impact' }));
      }
      if (likelihood?.factors && Array.isArray(likelihood.factors)) {
        likelihood.factors.forEach(f => factorList.push({ ...f, dimension: 'Likelihood' }));
      }
    } else if (data.assessment?.factors && Array.isArray(data.assessment.factors)) {
      factorList.push(...data.assessment.factors);
    } else if (data.factors && Array.isArray(data.factors)) {
      factorList.push(...data.factors);
    }

    // Default factors if none supplied in inherent mode
    if (factorList.length === 0) {
      factorList.push(
        {
          name: 'Likelihood',
          guidance: 'Low (1), Moderate (2), High (3) based on historical frequency and probability.',
          scale: ['Low', 'Moderate', 'High']
        },
        {
          name: 'Impact',
          guidance: 'Low (1), Moderate (2), High (3) based on financial, operational or reputational exposure.',
          scale: ['Low', 'Moderate', 'High']
        }
      );
    }

    factorList.forEach((f: any, idx: number) => {
      const fId = f.id || f.sysId || `fac_${idx + 1}`;
      const fName = f.name || f.factorName || `Factor ${idx + 1}`;
      const fDesc = f.description || f.factorDesc || `${f.dimension ? f.dimension + ': ' : ''}${fName}`;
      const guidance = f.guidance || 'Standard Rubric';
      const choiceList = f.scale || f.choiceList || ['Low', 'Moderate', 'High'];

      // Build automatic choiceMap: label -> numeric score
      const choiceMap: Record<string, number> = f.choiceMap || {};
      if (Object.keys(choiceMap).length === 0) {
        choiceList.forEach((label: string, cIdx: number) => {
          choiceMap[label] = cIdx + 1;
        });
      }

      this.inherentFactors.push({
        sysId: `resp_inherent_${fId}`,
        factorSysId: fId,
        factorName: fName,
        factorDesc: fDesc,
        guidance,
        choiceList,
        choiceMap,
        evidence: f.evidence || null
      });

      // Populate evidence if attached directly to factor
      if (f.evidence && typeof f.evidence === 'object') {
        // 1. Issues / Audit Findings normalization (handles openAuditIssues, Issues, issues, findingCount, etc.)
        let issueCount = 0;
        for (const [key, val] of Object.entries(f.evidence)) {
          const kLower = key.toLowerCase().replace(/[^a-z]/g, '');
          if (kLower.includes('issue') || kLower.includes('finding')) {
            if (typeof val === 'number') {
              issueCount = val;
            } else if (typeof val === 'string') {
              const parsed = parseInt(val.trim(), 10);
              if (!isNaN(parsed)) issueCount = parsed;
            }
          }
        }
        if (f.evidence.openAuditIssues !== undefined) {
          issueCount = Number(f.evidence.openAuditIssues) || issueCount;
        }

        if (issueCount > 0) {
          for (let i = 0; i < issueCount; i++) {
            const issueItem = {
              desc: `${fName} Unresolved Audit Finding #${i + 1}`,
              state: 'Open',
              number: `ISS-${String(i + 1).padStart(3, '0')}`,
              priority: 'High',
              isDirectLink: true
            };
            this.entityIssues.push(issueItem);
            this.grcIssues.push({
              name: `${fName} Finding #${i + 1}`,
              severity: 'Formal Finding',
              remediation_status: 'Open'
            });
          }
        }
        if (f.evidence.regulatoryEnforcementActions) {
          this.grcIssues.push({
            name: `Formal Regulatory Enforcement Action`,
            severity: 'Enforcement Action',
            remediation_status: 'Under Investigation'
          });
        }

        // 2. Financial Loss normalization (handles historicalLossAmount, Financial loss, loss, amount, cost, etc. as numbers or "$3million", "3M")
        let lossAmount = 0;
        for (const [key, val] of Object.entries(f.evidence)) {
          const kLower = key.toLowerCase().replace(/[^a-z]/g, '');
          if (kLower.includes('loss') || kLower.includes('financial') || kLower.includes('amount') || kLower.includes('cost')) {
            if (typeof val === 'number') {
              lossAmount = val;
            } else if (typeof val === 'string') {
              const lower = val.toLowerCase().replace(/[\$,]/g, '').trim();
              if (lower.includes('billion') || lower.endsWith('b')) {
                const num = parseFloat(lower.replace(/billion|b/g, '').trim());
                lossAmount = (isNaN(num) ? 0 : num) * 1000000000;
              } else if (lower.includes('million') || lower.endsWith('m')) {
                const num = parseFloat(lower.replace(/million|m/g, '').trim());
                lossAmount = (isNaN(num) ? 0 : num) * 1000000;
              } else if (lower.includes('thousand') || lower.endsWith('k')) {
                const num = parseFloat(lower.replace(/thousand|k/g, '').trim());
                lossAmount = (isNaN(num) ? 0 : num) * 1000;
              } else {
                const num = parseFloat(lower);
                if (!isNaN(num)) lossAmount = num;
              }
            }
          }
        }
        if (f.evidence.historicalLossAmount !== undefined) {
          lossAmount = Number(f.evidence.historicalLossAmount) || lossAmount;
        }

        if (lossAmount > 0 || f.evidence.lossEventCount !== undefined) {
          this.financialEvents.push({
            name: `${fName} Loss Incident`,
            expected_loss: lossAmount,
            impact: f.evidence.lossEventCount ? `${f.evidence.lossEventCount} event(s)` : `${lossAmount >= 1000000 ? '$' + (lossAmount / 1000000) + 'M' : '$' + lossAmount} Loss`,
            discovered_on: new Date().toISOString().substring(0, 10),
            isDirectLink: true
          });
        }

        // 3. Customer Incidents
        if (f.evidence.affectedCustomers !== undefined || f.evidence.incidentCount !== undefined) {
          this.incidents.push({
            name: `${fName} Customer Incident`,
            incident_type: 'Operational Incident',
            affected_records: f.evidence.affectedCustomers || 0,
            impact: 'High',
            state: 'Active'
          });
        }

        // 4. Reputational / Media Mentions
        if (f.evidence.mediaMentions !== undefined) {
          this.externalEvents.push({
            name: `${fName} External Press Coverage`,
            type: 'Media Report',
            impact: 'Reputational',
            mentions: f.evidence.mediaMentions
          });
        }
      }
    });

    // Top-level investigationEvidence override if present
    if (data.investigationEvidence) {
      if (data.investigationEvidence.financial?.events) {
        this.financialEvents = data.investigationEvidence.financial.events;
      }
      if (data.investigationEvidence.regulatory?.exams) {
        this.complianceExams = data.investigationEvidence.regulatory.exams;
      }
      if (data.investigationEvidence.regulatory?.issues) {
        this.grcIssues = data.investigationEvidence.regulatory.issues;
      }
      if (data.investigationEvidence.customer?.incidents) {
        this.incidents = data.investigationEvidence.customer.incidents;
      }
      if (data.investigationEvidence.reputational?.events) {
        this.externalEvents = data.investigationEvidence.reputational.events;
      }
    }
  }

  // BaseGRCAdapter Metadata
  getEntityLabel(): string {
    return 'Entity';
  }

  getPlatformName(): string {
    return 'in_memory';
  }

  getAdapterDiagnostics() {
    return {
      instanceId: 'in_memory',
      mode: 'direct_payload',
      useLive: false,
      instanceUrlConfigured: true,
      authConfigured: true
    };
  }

  // Read Operations
  async getAllRisks(): Promise<Risk[]> {
    const rawRisks = (this.rawData as any).risks;
    if (Array.isArray(rawRisks) && rawRisks.length > 0) {
      return rawRisks.map((r: any, idx: number) => ({
        sysId: r.sysId || r.id || `in_memory_risk_${idx + 1}`,
        name: r.name || 'Unnamed Risk',
        description: r.description || '',
        category: r.category || 'Operational',
        profileSysId: r.profileSysId || r.entityId || r.businessUnitId || 'in_memory_entity_001',
        profileName: r.profileName || r.entity || r.businessUnit || 'Default Entity'
      }));
    }
    return [this.riskRecord];
  }

  async getProcessDetails(processSysId: string): Promise<ProcessDetails | null> {
    const p = (this.rawData as any).process;
    if (!p) return null;
    const entityIds: string[] = Array.isArray(p.entityIds)
      ? p.entityIds
      : Array.isArray(p.businessUnitIds)
        ? p.businessUnitIds
        : [p.profileSysId || p.entityId || p.businessUnitId || 'in_memory_entity_001'].filter(Boolean);
    const entityNames: string[] = Array.isArray(p.entityNames)
      ? p.entityNames
      : Array.isArray(p.businessUnits)
        ? p.businessUnits
        : [p.profileName || p.entity || p.businessUnit || 'Default Entity'].filter(Boolean);
    return {
      sysId: p.sysId || p.id || processSysId,
      name: p.name || 'Unnamed Process',
      description: p.description || '',
      category: p.category || p.type || 'Business Process',
      owner: p.owner || '',
      profileSysId: entityIds[0] || 'in_memory_entity_001',
      profileName: entityNames[0] || 'Default Entity',
      entityIds,
      entityNames
    };
  }

  async getMappedRisksForProcess(processSysId: string): Promise<string[]> {
    const mapped = (this.rawData as any).alreadyMappedRiskIds;
    return Array.isArray(mapped) ? mapped.map(String) : [];
  }

  async writeProcessRiskMapping(
    processSysId: string,
    matchedRisks: Array<{ sysId: string; name: string; reason: string }>,
    justification: string,
    gaps: string
  ): Promise<boolean> {
    (this.recordedWrites as any).processRiskMappings = (this.recordedWrites as any).processRiskMappings || [];
    (this.recordedWrites as any).processRiskMappings.push({
      processSysId,
      matchedRisks,
      justification,
      gaps,
      timestamp: new Date().toISOString()
    });
    return true;
  }

  async getControlTestingUniverse(entitySysId: string, planYear: number): Promise<ControlTestingUniverse | null> {
    const raw = this.rawData as any;
    const entityObj = raw.entity || {};
    const entityId = entityObj.id || entityObj.sysId || entitySysId;
    const entityName = entityObj.name || raw.risk?.entity || raw.risk?.profileName || 'Default Entity';
    const normBand = (b: string): 'Critical' | 'High' | 'Moderate' | 'Low' => {
      const v = (b || '').toLowerCase();
      if (v.includes('crit')) return 'Critical';
      if (v.includes('high')) return 'High';
      if (v.includes('mod')) return 'Moderate';
      return 'Low';
    };
    const rank: Record<string, number> = { Critical: 4, High: 3, Moderate: 2, Low: 1 };

    const risks = (Array.isArray(raw.risks) ? raw.risks : []).map((r: any, idx: number) => ({
      id: r.id || r.sysId || `RSK-${idx + 1}`,
      name: r.name || 'Unnamed Risk',
      riskTheme: r.riskTheme || r.category || 'General Compliance',
      residualBand: normBand(r.residualBand || r.residual || 'Moderate')
    }));
    const riskById = new Map<string, any>(risks.map((r: any) => [r.id, r]));

    const controls = (Array.isArray(raw.controls) ? raw.controls : []).map((c: any, idx: number) => {
      const mappedRiskIds: string[] = Array.isArray(c.mappedRiskIds) ? c.mappedRiskIds : [];
      const linkedRisks = mappedRiskIds.map(id => riskById.get(id)).filter(Boolean);
      let highest: 'Critical' | 'High' | 'Moderate' | 'Low' = 'Low';
      for (const lr of linkedRisks) {
        if ((rank[lr.residualBand] || 1) > (rank[highest] || 1)) highest = lr.residualBand;
      }
      return {
        controlId: c.id || c.sysId || `CTL-${idx + 1}`,
        controlName: c.name || 'Unnamed Control',
        description: c.description || '',
        category: c.category || 'General',
        isKeyControl: Boolean(c.isKeyControl),
        mappedRiskIds,
        mappedRiskNames: linkedRisks.map((lr: any) => lr.name),
        mappedRiskThemes: Array.from(new Set(linkedRisks.map((lr: any) => lr.riskTheme))),
        mappedObligationIds: Array.isArray(c.mappedObligationIds) ? c.mappedObligationIds : [],
        highestRiskRating: highest,
        lastTestDate: c.lastTestDate,
        lastTestResult: c.lastTestResult,
        openIssues: Array.isArray(c.openIssues) ? c.openIssues : []
      };
    });

    return {
      entityId,
      entityName,
      planYear: Number(raw.planYear || planYear || new Date().getFullYear()),
      risks,
      controls
    };
  }

  async writeControlTestingPlan(
    entitySysId: string,
    planYear: number,
    planDetails: any,
    summaryHtml: string
  ): Promise<{ engagementSysId?: string; testPlanSysIds?: string[]; verified: boolean }> {
    (this.recordedWrites as any).controlTestingPlans = (this.recordedWrites as any).controlTestingPlans || [];
    (this.recordedWrites as any).controlTestingPlans.push({
      entitySysId,
      planYear,
      planDetails,
      summaryHtml,
      timestamp: new Date().toISOString()
    });
    return { verified: true };
  }

  async getRisk(riskSysId: string): Promise<Risk | null> {
    return this.riskRecord;
  }

  async getControlsForEntity(profileSysId: string): Promise<Control[]> {
    return this.controlRecords;
  }

  async getAssessmentInstance(instanceSysId: string): Promise<AssessmentInstance | null> {
    return this.assessmentInstanceRecord;
  }

  async getEntityIssues(profileSysId: string, riskSysId?: string): Promise<Array<{ desc: string; state: string; number?: string; priority?: string; isDirectLink?: boolean }>> {
    return this.entityIssues.map(i => ({ ...i, isDirectLink: true }));
  }

  // Assessment & Factor Operations
  async getControlFactorRows(instanceSysId: string): Promise<FactorResponse[]> {
    return this.controlFactorRows;
  }

  async getAnswerableManualRows(instanceSysId: string): Promise<Factor[]> {
    return this.inherentFactors;
  }

  async getFactorChoices(factorSysId: string): Promise<Factor | null> {
    // 1. Check registered control factors map
    if (this.factorChoiceMap.has(factorSysId)) {
      return this.factorChoiceMap.get(factorSysId)!;
    }

    // 2. If asking for a specific inherent factor
    const inherent = this.inherentFactors.find(f => f.factorSysId === factorSysId || f.sysId === factorSysId);
    if (inherent) return inherent;

    // 3. Otherwise return fallback control effectiveness factor choices
    const scale = this.rawData.ratingScale || ['Effective', 'Partially Effective', 'Ineffective', 'Not Assessed'];
    const choiceMap: Record<string, number> = {};
    scale.forEach((label, idx) => { choiceMap[label] = idx + 1; });

    const guidance = typeof this.rawData.factorGuidance === 'string'
      ? this.rawData.factorGuidance
      : (this.rawData.factorGuidance?.guidance || this.rawData.guidance || 'Operating effectiveness based on test execution evidence and open issues.');

    return {
      sysId: factorSysId,
      factorSysId,
      factorName: 'Design & Operating Effectiveness',
      factorDesc: 'Assessment of control mitigating performance.',
      guidance,
      choiceList: scale,
      choiceMap
    };
  }

  async getControlEvidence(controlSysId: string, factorSysId?: string): Promise<TestEvidence> {
    if (factorSysId) {
      const fKey = `${controlSysId}___${factorSysId}`;
      const fEvidence = this.factorEvidenceMap.get(fKey);
      if (fEvidence) return fEvidence;
    }
    const evidence = this.controlEvidenceMap.get(controlSysId);
    if (evidence) return evidence;
    return {
      sysId: controlSysId,
      number: `CTL-${controlSysId}`,
      name: 'Unknown Control',
      state: 'Active',
      effectiveness: 'none',
      status: 'Active',
      openIssues: [],
      closedIssues: 0
    };
  }

  // Memory-reuse & Prior Assessment methods
  async getExistingRiskControlMappings(riskSysId: string): Promise<Set<string>> {
    return this.alreadyMappedIds;
  }

  async getPriorClosedAssessment(riskSysId: string, currentInstanceSysId: string): Promise<{ sysId: string; number: string } | null> {
    return null; // By default no prior closed assessment in fresh JSON
  }

  async getPriorControlAnswer(priorInstanceSysId: string, controlSysId: string, factorSysId: string): Promise<{
    factorResponse: string | null;
    qualativeResponse: number | null;
    comments: string;
    fingerprint: string | null;
    ratingLabel: string;
  } | null> {
    return null;
  }

  // Inherent Evidence Discovery Methods
  async getFinancialRiskEvents(riskSysId: string): Promise<any[]> {
    return this.financialEvents;
  }

  async getComplianceExams(riskSysId: string): Promise<any[]> {
    return this.complianceExams;
  }

  async getGrcIssues(riskSysId: string, examSysIds?: string[]): Promise<any[]> {
    return this.grcIssues;
  }

  async getIncidents(riskSysId: string): Promise<any[]> {
    return this.incidents;
  }

  async getExternalEvents(riskSysId: string): Promise<any[]> {
    return this.externalEvents;
  }

  // Write Operations (Recorded in Memory)
  async writeControlEffectiveness(
    rowSysId: string,
    score: number,
    ratingLabel: string,
    justification: string,
    evidenceSummary: string,
    auditTrail: string,
    fingerprint: string
  ): Promise<boolean> {
    this.recordedWrites.controlEffectiveness.push({
      rowSysId,
      score,
      ratingLabel,
      justification,
      evidenceSummary,
      auditTrail,
      fingerprint,
      timestamp: new Date().toISOString()
    });
    return true;
  }

  async writeInherentFactor(
    rowSysId: string,
    score: number,
    ratingLabel: string,
    justification: string,
    comment: string,
    auditTrail: string
  ): Promise<boolean> {
    this.recordedWrites.inherentFactors.push({
      rowSysId,
      score,
      ratingLabel,
      justification,
      comment,
      auditTrail,
      timestamp: new Date().toISOString()
    });
    return true;
  }

  async writeRiskControlMapping(
    riskSysId: string,
    matchedControls: Array<{ sysId: string; reason: string }>,
    justification: string,
    gaps: string,
    recommendations: string
  ): Promise<boolean> {
    this.recordedWrites.riskControlMappings.push({
      riskSysId,
      matchedControls,
      justification,
      gaps,
      recommendations,
      timestamp: new Date().toISOString()
    });
    return true;
  }

  async writeFailure(rowSysId: string, reason: string): Promise<void> {
    this.recordedWrites.failures.push({ rowSysId, reason, timestamp: new Date().toISOString() });
  }

  async writeRiskMappingSummary(riskSysId: string, narrative: string): Promise<boolean> {
    this.recordedWrites.riskMappingSummary = narrative;
    return true;
  }

  async writeInherentJustificationSummary(instanceSysId: string, summary: string): Promise<boolean> {
    this.recordedWrites.inherentSummary = summary;
    return true;
  }

  async writeObservabilityTrace(traceData: any): Promise<boolean> {
    this.recordedWrites.traces.push(traceData);
    return true;
  }

  async getInstanceJustificationContext(instanceSysId: string): Promise<any> {
    return {
      inherentJustification: this.recordedWrites.inherentSummary || '',
      controlJustification: this.recordedWrites.controlSummary || ''
    };
  }
}

