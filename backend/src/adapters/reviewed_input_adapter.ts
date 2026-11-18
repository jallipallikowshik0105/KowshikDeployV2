import { BaseGRCAdapter } from './base';
import { Risk, Control, TestEvidence, AssessmentInstance, Factor, FactorResponse } from '../core/models';

export interface GuidanceBandItem {
  band: string;
  text: string;
}

export function extractDisplayString(val: any): string | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof val === 'number') {
    return String(val);
  }
  if (typeof val === 'object') {
    if (val.display_value && typeof val.display_value === 'string' && val.display_value.trim().length > 0) {
      return val.display_value.trim();
    }
    if (val.value && typeof val.value === 'string' && val.value.trim().length > 0) {
      return val.value.trim();
    }
  }
  return null;
}

export function isGenericHexId(str: string): boolean {
  return /^[0-9a-f]{32}$/i.test(str.trim());
}

/**
 * Resolves an evidence record's display identifier according to strict priority:
 * 1. Name (if exists and not a 32-hex ID)
 * 2. Number (if exists and not a 32-hex ID)
 * 3. Record ID (fallback)
 */
export function getEvidenceDisplayName(rec: any, fallbackId?: string): string {
  if (!rec || typeof rec !== 'object') {
    return fallbackId || '';
  }

  // 1. Name candidates (Priority 1)
  const nameCandidates = [
    rec.name,
    rec.short_description,
    rec.test_name,
    rec.exam_name,
    rec.issue_name,
    rec.title,
    rec.document_name,
    rec.event_name,
    rec.finding_name,
    rec.u_name,
    rec.u_short_description,
    rec.control_name
  ];
  for (const candidate of nameCandidates) {
    const str = extractDisplayString(candidate);
    if (str && str.length > 0 && !isGenericHexId(str)) {
      return str;
    }
  }

  // 2. Number candidates (Priority 2)
  const numberCandidates = [
    rec.number,
    rec.num,
    rec.test_number,
    rec.issue_number,
    rec.exam_number,
    rec.finding_number,
    rec.task_number,
    rec.code,
    rec.u_number,
    rec.control_num
  ];
  for (const candidate of numberCandidates) {
    const str = extractDisplayString(candidate);
    if (str && str.length > 0 && !isGenericHexId(str)) {
      return str;
    }
  }

  // 3. Fallback to ID (Priority 3)
  const idCandidates = [rec.record_id, rec.sys_id, rec.id, fallbackId];
  for (const candidate of idCandidates) {
    const str = extractDisplayString(candidate);
    if (str && str.length > 0) {
      return str;
    }
  }

  return 'Unknown Evidence';
}

export interface ReviewedSource {
  source_key: string;
  source_name: string;
  binding_type: 'instr' | 'table' | 'file';
  instruction_text?: string | null;
  is_instruction_only?: boolean;
  table_name?: string | null;
  file_name?: string | null;
  field_mapping?: Record<string, string>;
  evidence_records?: Array<Record<string, any>>;
}

export interface InherentTask {
  item_key?: string;
  factor_id?: string;
  factor_name?: string;
  dimension?: string;
  scale?: string;
  guidance_bands?: string[];
  guidance?: GuidanceBandItem[];
  reviewed_sources?: ReviewedSource[];
  allowed_evidence_ids?: string[];
  factors?: InherentTask[];
}

export interface ControlTask {
  item_key?: string;
  control_id?: string;
  control_num?: string;
  control_name?: string;
  control_type?: string;
  control_owner?: string;
  control_description?: string;
  factor_id?: string;
  factor_name?: string;
  scale?: string;
  guidance_bands?: string[];
  guidance?: GuidanceBandItem[];
  reviewed_sources?: ReviewedSource[];
  allowed_evidence_ids?: string[];
  factors?: ControlTask[];
}

export interface ReviewedInputPayload {
  sync?: boolean;
  platform?: string;
  agent?: string;
  targetId?: string;
  readOnly?: boolean;
  dryRun?: boolean;
  execution_mode: 'reviewed_input_only';
  snapshot_id?: string;
  snapshot_sha256?: string;
  methodology_id?: string;
  risk?: {
    id?: string;
    sysId?: string;
    num?: string;
    name?: string;
    description?: string;
    entity?: string;
    profileName?: string;
    profileSysId?: string;
  };
  inherent_tasks?: InherentTask[];
  control_tasks?: ControlTask[];
  options?: any;
}

export class ReviewedInputAdapter extends BaseGRCAdapter {
  public readonly isReviewedInputOnly: boolean = true;
  private riskRecord!: Risk;
  private assessmentInstanceRecord!: AssessmentInstance;
  private inherentTasks: InherentTask[] = [];
  private controlTasks: ControlTask[] = [];
  private inherentFactors: Factor[] = [];
  private controlFactorRows: FactorResponse[] = [];
  private factorChoiceMap = new Map<string, Factor>();
  private platformName: string;
  private targetId: string;
  private snapshotId: string;
  private snapshotSha256: string;
  private methodologyId: string;

  // In-memory capture for writes & observability (zero external mutations)
  public recordedWrites = {
    controlEffectiveness: [] as any[],
    inherentFactors: [] as any[],
    inherentSummary: '',
    controlSummary: '',
    traces: [] as any[]
  };

  constructor(private rawPayload: ReviewedInputPayload) {
    super();
    this.platformName = rawPayload.platform || 'servicenow';
    this.targetId = rawPayload.targetId || 'reviewed_input_target';
    this.snapshotId = rawPayload.snapshot_id || '';
    this.snapshotSha256 = rawPayload.snapshot_sha256 || '';
    this.methodologyId = rawPayload.methodology_id || '';
    this.initializeData(rawPayload);
  }

  private initializeData(payload: ReviewedInputPayload) {
    // 1. Initialize Risk
    const r = payload.risk || {};
    const riskId = r.id || r.sysId || 'reviewed_risk_001';
    const profileId = r.profileSysId || 'reviewed_entity_001';
    const profileName = r.entity || r.profileName || 'Default Entity';

    this.riskRecord = {
      sysId: riskId,
      name: r.name || 'Unnamed Risk',
      description: r.description || '',
      profileSysId: profileId,
      profileName,
      citations: ''
    };
    (this.riskRecord as any).num = r.num || 'RK-UNKNOWN';

    // 2. Initialize Assessment Instance
    this.assessmentInstanceRecord = {
      sysId: this.targetId,
      riskSysId: riskId,
      number: this.targetId.startsWith('ASMT') ? this.targetId : `ASMT-${this.targetId.substring(0, 12)}`
    };

    // 3. Ingest Inherent Tasks (support flat tasks and grouped { dimension, factors: [...] } tasks)
    if (Array.isArray(payload.inherent_tasks)) {
      const flatInherentTasks: InherentTask[] = [];
      for (const t of (payload.inherent_tasks as any[])) {
        if (Array.isArray(t.factors) && t.factors.length > 0) {
          for (const f of t.factors) {
            flatInherentTasks.push({
              ...f,
              dimension: f.dimension || t.dimension || t.name
            });
          }
        } else {
          flatInherentTasks.push(t);
        }
      }
      this.inherentTasks = flatInherentTasks;
      this.inherentTasks.forEach((task, idx) => {
        const factorSysId = task.factor_id || `inh_fac_${idx + 1}`;
        const choiceList = task.guidance_bands && task.guidance_bands.length > 0
          ? task.guidance_bands
          : ['Low', 'Moderate', 'High', 'Critical'];

        const isAscending = choiceList[0]?.toLowerCase().includes('low') ||
                            choiceList[0]?.toLowerCase().includes('minor') ||
                            choiceList[0]?.toLowerCase().includes('negligible');

        const choiceMap: Record<string, number> = {};
        choiceList.forEach((band, bIdx) => {
          choiceMap[band] = isAscending ? (bIdx + 1) : (choiceList.length - bIdx);
        });

        const rubricText = (task.guidance || [])
          .map(g => `${g.band}: ${g.text}`)
          .join('\n');

        const factorObj: Factor = {
          sysId: task.item_key || `resp_inh_${factorSysId}`,
          factorSysId,
          factorName: task.factor_name || `Inherent Factor ${idx + 1}`,
          factorDesc: rubricText || task.factor_name || `Inherent Factor ${idx + 1}`,
          guidance: rubricText || 'Use reviewed checklist input and rubric bands.',
          choiceList,
          choiceMap
        };

        this.inherentFactors.push(factorObj);
        this.factorChoiceMap.set(factorSysId, factorObj);
      });
    }

    // 4. Ingest Control Tasks (support flat tasks and grouped { control_id, ..., factors: [...] } tasks)
    if (Array.isArray(payload.control_tasks)) {
      const flatControlTasks: ControlTask[] = [];
      for (const t of (payload.control_tasks as any[])) {
        if (Array.isArray(t.factors) && t.factors.length > 0) {
          for (const f of t.factors) {
            flatControlTasks.push({
              ...f,
              control_id: f.control_id || t.control_id,
              control_num: f.control_num || t.control_num,
              control_name: f.control_name || t.control_name,
              control_type: f.control_type || t.control_type,
              control_owner: f.control_owner || t.control_owner,
              control_description: f.control_description || t.control_description
            });
          }
        } else {
          flatControlTasks.push(t);
        }
      }
      this.controlTasks = flatControlTasks;
      this.controlTasks.forEach((task, idx) => {
        const ctlId = task.control_id || `ctl_${idx + 1}`;
        const isDesign = (task.factor_name || task.factor_id || '').toLowerCase().includes('design');
        const defaultFactorName = isDesign ? 'Design Effectiveness' : 'Operating Effectiveness';
        const factorSysId = task.factor_id || (isDesign ? 'design-effectiveness' : 'operating-effectiveness');
        const choiceList = task.guidance_bands && task.guidance_bands.length > 0
          ? task.guidance_bands
          : ['Effective', 'Partially Effective', 'Ineffective'];

        const isAscending = choiceList[0]?.toLowerCase().includes('ineffect') ||
                            choiceList[0]?.toLowerCase().includes('weak') ||
                            choiceList[0]?.toLowerCase().includes('poor') ||
                            choiceList[0]?.toLowerCase().includes('fail');

        const choiceMap: Record<string, number> = {};
        choiceList.forEach((band, bIdx) => {
          choiceMap[band] = isAscending ? (bIdx + 1) : (choiceList.length - bIdx);
        });

        const rubricText = (task.guidance || [])
          .map(g => `${g.band}: ${g.text}`)
          .join('\n');

        const factorObj: Factor = {
          sysId: factorSysId,
          factorSysId,
          factorName: task.factor_name || defaultFactorName,
          factorDesc: rubricText || task.factor_name || defaultFactorName,
          guidance: rubricText || (isDesign
            ? 'Evaluate control design adequacy based on reviewed checklist input, control specification, and rubric bands.'
            : 'Evaluate control operating effectiveness based on reviewed checklist input and rubric bands.'),
          choiceList,
          choiceMap
        };

        this.factorChoiceMap.set(`${ctlId}___${factorSysId}`, factorObj);
        this.factorChoiceMap.set(factorSysId, factorObj);

        this.controlFactorRows.push({
          sysId: task.item_key || `resp_ctl_${ctlId}_${factorSysId}`,
          factorSysId,
          factorName: factorObj.factorName,
          controlSysId: ctlId,
          controlName: task.control_name || `Control ${idx + 1}`
        });
      });
    }
  }

  // Metadata
  getEntityLabel(): string {
    return 'Entity';
  }

  getPlatformName(): string {
    return this.platformName;
  }

  getSnapshotId(): string {
    return this.snapshotId;
  }

  getSnapshotSha256(): string {
    return this.snapshotSha256;
  }

  getMethodologyId(): string {
    return this.methodologyId;
  }

  getInherentTasks(): InherentTask[] {
    return this.inherentTasks;
  }

  getControlTasks(): ControlTask[] {
    return this.controlTasks;
  }

  getAdapterDiagnostics() {
    return {
      instanceId: 'reviewed_input_only',
      mode: 'reviewed_input_only',
      useLive: false,
      instanceUrlConfigured: false,
      authConfigured: false,
      execution_mode: 'reviewed_input_only',
      snapshot_id: this.snapshotId,
      snapshot_sha256: this.snapshotSha256
    };
  }

  // Read Operations (Hermetic - strictly local)
  async getAllRisks(): Promise<Risk[]> {
    return [this.riskRecord];
  }

  async getRisk(_riskSysId: string): Promise<Risk | null> {
    return this.riskRecord;
  }

  async getControlsForEntity(_profileSysId: string): Promise<Control[]> {
    return this.controlTasks.map(t => ({
      sysId: t.control_id || 'unknown_ctl',
      name: t.control_name || 'Unnamed Control',
      description: t.control_description || '',
      category: 'Reviewed Control',
      active: true
    }));
  }

  async getAssessmentInstance(_instanceSysId: string): Promise<AssessmentInstance | null> {
    return this.assessmentInstanceRecord;
  }

  async getEntityIssues(_profileSysId: string, _riskSysId?: string): Promise<Array<{ desc: string; state: string; number?: string; priority?: string; isDirectLink?: boolean }>> {
    // Extract issues ONLY from reviewed_sources
    const issues: Array<{ desc: string; state: string; number?: string; priority?: string; isDirectLink?: boolean }> = [];
    for (const task of this.inherentTasks) {
      const allowed = new Set(task.allowed_evidence_ids || []);
      for (const src of task.reviewed_sources || []) {
        if (src.binding_type === 'instr' && src.instruction_text) {
          issues.push({
            desc: src.instruction_text,
            state: 'Open',
            number: src.source_key,
            priority: 'High',
            isDirectLink: true
          });
        }
        if (src.evidence_records) {
          for (const rec of src.evidence_records) {
            const recId = rec.record_id || rec.sys_id || rec.id;
            if (recId && allowed.has(recId)) {
              issues.push({
                desc: rec.description || rec.rationale || JSON.stringify(rec),
                state: rec.status || rec.state || 'Open',
                number: recId,
                priority: rec.severity || 'Medium',
                isDirectLink: true
              });
            }
          }
        }
      }
    }
    return issues;
  }

  // Assessment and Factor Operations
  async getControlFactorRows(_instanceSysId: string): Promise<FactorResponse[]> {
    return this.controlFactorRows;
  }

  async getAnswerableManualRows(_instanceSysId: string): Promise<Factor[]> {
    return this.inherentFactors;
  }

  async getFactorChoices(factorSysId: string): Promise<Factor | null> {
    if (this.factorChoiceMap.has(factorSysId)) {
      return this.factorChoiceMap.get(factorSysId)!;
    }
    const found = this.inherentFactors.find(f => f.factorSysId === factorSysId || f.sysId === factorSysId);
    return found || null;
  }

  async getControlEvidence(controlSysId: string, factorSysId?: string): Promise<TestEvidence> {
    const key = factorSysId ? `${controlSysId}___${factorSysId}` : controlSysId;
    const task = this.controlTasks.find(t => t.control_id === controlSysId);

    const tests: any[] = [];
    const openIssues: any[] = [];
    const allowed = new Set(task?.allowed_evidence_ids || []);

    if (task && Array.isArray(task.reviewed_sources)) {
      for (const src of task.reviewed_sources) {
        if (src.binding_type === 'instr' && src.instruction_text) {
          openIssues.push({
            sysId: src.source_key,
            number: src.source_name,
            desc: src.instruction_text,
            state: 'Open',
            priority: 'Medium'
          });
        }
        if (Array.isArray(src.evidence_records)) {
          for (const rec of src.evidence_records) {
            const recId = rec.record_id || rec.sys_id || rec.id;
            if (recId && allowed.has(recId)) {
              const displayName = getEvidenceDisplayName(rec, recId);
              const displayNumber = rec.number || rec.num || rec.test_number || rec.issue_number || rec.exam_number || recId;
              if (src.binding_type === 'table' && (src.table_name?.includes('test') || rec.test_name || rec.sample_size !== undefined)) {
                tests.push({
                  sysId: recId,
                  number: displayNumber,
                  name: displayName,
                  state: rec.state || 'Closed Complete',
                  effectiveness: rec.effectiveness || (rec.status === 'Passed' ? 'Effective' : 'Ineffective'),
                  status: rec.status || 'Passed',
                  latestResult: rec.status || 'Satisfactory',
                  resultDate: rec.test_date || rec.event_date || new Date().toISOString().substring(0, 10),
                  openIssues: []
                });
              } else {
                openIssues.push({
                  sysId: recId,
                  number: displayNumber,
                  desc: rec.short_description || rec.description || rec.rationale || JSON.stringify(rec),
                  state: rec.status || rec.state || 'Open',
                  priority: rec.severity || 'High'
                });
              }
            }
          }
        }
      }
    }

    const testEvidence: TestEvidence = {
      sysId: controlSysId,
      number: task?.control_num || `CTL-${controlSysId}`,
      name: task?.control_name || 'Reviewed Control',
      state: 'Active',
      effectiveness: tests[0]?.effectiveness || 'none',
      status: tests[0]?.status || 'Active',
      latestResult: tests[0]?.latestResult,
      resultDate: tests[0]?.resultDate,
      openIssues,
      closedIssues: 0
    };
    (testEvidence as any).tests = tests;
    return testEvidence;
  }

  // ==========================================================================
  // GUARDRAIL 5: Prior Assessment Retrieval (STRICTLY DISABLED)
  // Must never retrieve previous assessment results in reviewed_input_only mode
  // ==========================================================================
  async getPriorClosedAssessment(_riskSysId: string, _currentInstanceSysId: string): Promise<{ sysId: string; number: string } | null> {
    return null;
  }

  async getPriorControlAnswer(_priorInstanceSysId: string, _controlSysId: string, _factorSysId: string): Promise<null> {
    return null;
  }

  // ==========================================================================
  // GUARDRAIL 4: External Searches / Live Queries (STRICTLY BOUND TO REVIEWED DATA)
  // Zero external APIs or live tables; return only records from reviewed_sources
  // ==========================================================================
  async getFinancialRiskEvents(_riskSysId: string): Promise<any[]> {
    return this.extractEvidenceFromInherentSources('financial', 'sn_risk_advanced_event');
  }

  async getComplianceExams(_riskSysId: string): Promise<any[]> {
    return this.extractEvidenceFromInherentSources('regulatory', 'sn_compliance_exam');
  }

  async getGrcIssues(_riskSysId: string, _examSysIds?: string[]): Promise<any[]> {
    return this.extractEvidenceFromInherentSources('issues', 'sn_grc_issue');
  }

  async getIncidents(_riskSysId: string): Promise<any[]> {
    return this.extractEvidenceFromInherentSources('customer', 'incident');
  }

  async getExternalEvents(_riskSysId: string): Promise<any[]> {
    return this.extractEvidenceFromInherentSources('reputational', 'sn_compliance_external_event');
  }

  private extractEvidenceFromInherentSources(sourceKeyPattern: string, tableNamePattern: string): any[] {
    const records: any[] = [];
    for (const task of this.inherentTasks) {
      const allowed = new Set(task.allowed_evidence_ids || []);
      for (const src of task.reviewed_sources || []) {
        const matchesKey = src.source_key?.toLowerCase().includes(sourceKeyPattern);
        const matchesTable = src.table_name?.toLowerCase().includes(tableNamePattern);
        if (matchesKey || matchesTable) {
          if (Array.isArray(src.evidence_records)) {
            for (const rec of src.evidence_records) {
              const recId = rec.record_id || rec.sys_id || rec.id;
              if (recId && allowed.has(recId)) {
                records.push(rec);
              }
            }
          }
        }
      }
    }
    return records;
  }

  // ==========================================================================
  // GUARDRAIL 6: Writeback Operations (STRICTLY CAPTURED IN-MEMORY)
  // Must never write information back to the source system
  // ==========================================================================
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

  async writeInherentJustificationSummary(_instanceSysId: string, summary: string): Promise<boolean> {
    this.recordedWrites.inherentSummary = summary;
    return true;
  }

  async writeRiskControlMapping(
    _riskSysId: string,
    _matchedControls: Array<{ sysId: string; reason: string }>,
    _justification: string,
    _gaps: string,
    _recommendations: string
  ): Promise<boolean> {
    return true;
  }

  async writeInstanceNarratives(_instanceSysId: string, _controlNarrative: string, _residualNarrative: string): Promise<boolean> {
    return true;
  }

  async finalizeInherentAssessment(_instanceSysId: string): Promise<boolean> {
    return true;
  }

  async writeObservabilityTrace(traceData: any): Promise<boolean> {
    this.recordedWrites.traces.push(traceData);
    return true;
  }

  async writeFailure(_rowSysId: string, _reason: string): Promise<void> {
    // In reviewed_input_only, failures are not written to external systems
  }

  async getInstanceJustificationContext(_instanceSysId: string): Promise<any> {
    return {
      inherentJustification: this.recordedWrites.inherentSummary || '',
      controlJustification: this.recordedWrites.controlSummary || ''
    };
  }
}

