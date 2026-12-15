import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { createStore } from './store.js';
import {
  validateCandidatePayload,
  validateEvaluationPayload,
  validateInterviewPayload,
  validateOfferPayload,
  validateStageTransition,
} from './validation.js';
import {
  ALLOWED_TRANSITIONS,
  STAGE_METADATA,
  TERMINAL_STAGES,
  WORKFLOW_STAGES,
  calculateSkillMatch,
  getAllowedTransitions,
} from './workflow.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_CLIENT_DIST = path.resolve(__dirname, '../../client/dist');

function enrichCandidate(candidate, jobs) {
  const job = jobs.find((j) => j.id === candidate.jobId) || null;
  const skillMatch = calculateSkillMatch(
    candidate.skills,
    job ? job.requiredSkills : []
  );

  return {
    ...candidate,
    jobTitle: job ? job.title : candidate.jobId,
    jobDepartment: job ? job.department : 'General',
    jobLocation: job ? job.location : '',
    jobSalaryRange: job ? job.salaryRange : null,
    skillMatch,
    allowedTransitions: getAllowedTransitions(candidate.stage),
    isTerminal: TERMINAL_STAGES.has(candidate.stage),
  };
}

function buildCandidateRecord(payload, id) {
  const now = new Date().toISOString();
  return {
    id,
    jobId: payload.jobId,
    fullName: payload.fullName.trim(),
    email: payload.email.trim().toLowerCase(),
    phone: payload.phone.trim(),
    location: payload.location.trim(),
    portfolioUrl: payload.portfolioUrl ? payload.portfolioUrl.trim() : '',
    linkedinUrl: payload.linkedinUrl ? payload.linkedinUrl.trim() : '',
    workAuthorization: payload.workAuthorization.trim(),
    noticePeriodDays: Number(payload.noticePeriodDays),
    yearsExperience: Number(payload.yearsExperience),
    currentRole: payload.currentRole.trim(),
    education: payload.education.trim(),
    skills: payload.skills.map((s) => String(s).trim()).filter(Boolean),
    resumeFileName: payload.resumeFileName.trim(),
    resumeSummary: payload.resumeSummary.trim(),
    screeningAnswer: payload.screeningAnswer.trim(),
    expectedSalaryMin: Number(payload.expectedSalaryMin),
    expectedSalaryMax: Number(payload.expectedSalaryMax),
    preferredInterviewSlot: payload.preferredInterviewSlot.trim(),
    declarationAccepted: true,
    stage: 'Applied',
    sourceDataset: payload.sourceDataset || 'user-submitted',
    createdAt: now,
    updatedAt: now,
    interviews: [],
    evaluation: null,
    offer: null,
    timeline: [
      {
        id: `EVT-${Date.now()}`,
        stage: 'Applied',
        action: 'Application Submitted',
        actor: `${payload.fullName.trim()} (Candidate)`,
        note: `Submitted application for ${payload.jobId}.`,
        timestamp: now,
      },
    ],
  };
}

export function createApp({
  store = createStore(),
  clientDistDir = DEFAULT_CLIENT_DIST,
} = {}) {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  // Catch malformed JSON body errors cleanly
  app.use((err, _req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({
        error: 'Invalid JSON payload.',
        errors: { _form: 'Malformed JSON in request body.' },
      });
    }
    return next(err);
  });

  app.get('/api/health', (_req, res) => {
    const candidates = store.getCandidates();
    const jobs = store.loadJobs();
    res.json({
      status: 'ok',
      service: 'recruitment-portal-api',
      candidateCount: candidates.length,
      jobCount: jobs.length,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/workflow', (_req, res) => {
    res.json({
      stages: WORKFLOW_STAGES,
      metadata: STAGE_METADATA,
      transitions: ALLOWED_TRANSITIONS,
    });
  });

  app.get('/api/jobs', (_req, res) => {
    res.json(store.loadJobs());
  });

  app.get('/api/candidates', (req, res) => {
    const jobs = store.loadJobs();
    let candidates = store.getCandidates();

    const { stage, jobId, search, source } = req.query;

    if (stage && stage !== 'All') {
      candidates = candidates.filter((c) => c.stage === stage);
    }
    if (jobId && jobId !== 'All') {
      candidates = candidates.filter((c) => c.jobId === jobId);
    }
    if (source && source !== 'All') {
      candidates = candidates.filter((c) => c.sourceDataset === source);
    }
    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      candidates = candidates.filter((c) => {
        const job = jobs.find((j) => j.id === c.jobId);
        return (
          c.id.toLowerCase().includes(q) ||
          c.fullName.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.location.toLowerCase().includes(q) ||
          (job && job.title.toLowerCase().includes(q)) ||
          c.skills.some((s) => s.toLowerCase().includes(q))
        );
      });
    }

    const enriched = candidates
      .map((c) => enrichCandidate(c, jobs))
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));

    res.json(enriched);
  });

  app.get('/api/candidates/track', (req, res) => {
    const query = String(req.query.query || '').trim().toLowerCase();
    if (!query) {
      return res.status(400).json({
        error: 'Provide an Application ID or Email address to track.',
        errors: { query: 'Enter an Application ID (e.g., CAND-2026-1001) or Email.' },
      });
    }

    const jobs = store.loadJobs();
    const candidates = store.getCandidates();
    const matches = candidates.filter(
      (c) => c.id.toLowerCase() === query || c.email.toLowerCase() === query
    );

    if (matches.length === 0) {
      return res.status(404).json({
        error: 'No matching application found.',
      });
    }

    return res.json(matches.map((c) => enrichCandidate(c, jobs)));
  });

  app.get('/api/candidates/:id', (req, res) => {
    const jobs = store.loadJobs();
    const candidates = store.getCandidates();
    const candidate = candidates.find((c) => c.id === req.params.id);

    if (!candidate) {
      return res.status(404).json({ error: 'Candidate application not found.' });
    }

    return res.json(enrichCandidate(candidate, jobs));
  });

  app.post('/api/candidates', (req, res) => {
    const jobs = store.loadJobs();
    const candidates = store.getCandidates();
    const validation = validateCandidatePayload(req.body, jobs, {
      existingCandidates: candidates,
      isUpdate: false,
    });

    if (!validation.valid) {
      return res.status(400).json({
        error: 'Validation failed. Please review highlighted fields.',
        errors: validation.errors,
      });
    }

    const newId = store.generateCandidateId(candidates);
    const created = buildCandidateRecord(req.body, newId);
    const updatedList = [created, ...candidates];
    store.saveCandidates(updatedList);

    return res.status(201).json(enrichCandidate(created, jobs));
  });

  app.put('/api/candidates/:id', (req, res) => {
    const jobs = store.loadJobs();
    const candidates = store.getCandidates();
    const index = candidates.findIndex((c) => c.id === req.params.id);

    if (index === -1) {
      return res.status(404).json({ error: 'Candidate application not found.' });
    }

    const existing = candidates[index];
    const merged = { ...existing, ...req.body, id: existing.id };
    const validation = validateCandidatePayload(merged, jobs, {
      existingCandidates: candidates,
      isUpdate: true,
      currentCandidateId: existing.id,
    });

    if (!validation.valid) {
      return res.status(400).json({
        error: 'Validation failed while updating candidate details.',
        errors: validation.errors,
      });
    }

    const now = new Date().toISOString();
    const updated = {
      ...existing,
      jobId: merged.jobId,
      fullName: merged.fullName.trim(),
      email: merged.email.trim().toLowerCase(),
      phone: merged.phone.trim(),
      location: merged.location.trim(),
      portfolioUrl: merged.portfolioUrl ? merged.portfolioUrl.trim() : '',
      linkedinUrl: merged.linkedinUrl ? merged.linkedinUrl.trim() : '',
      workAuthorization: merged.workAuthorization.trim(),
      noticePeriodDays: Number(merged.noticePeriodDays),
      yearsExperience: Number(merged.yearsExperience),
      currentRole: merged.currentRole.trim(),
      education: merged.education.trim(),
      skills: merged.skills.map((s) => String(s).trim()).filter(Boolean),
      resumeFileName: merged.resumeFileName.trim(),
      resumeSummary: merged.resumeSummary.trim(),
      screeningAnswer: merged.screeningAnswer.trim(),
      expectedSalaryMin: Number(merged.expectedSalaryMin),
      expectedSalaryMax: Number(merged.expectedSalaryMax),
      preferredInterviewSlot: merged.preferredInterviewSlot.trim(),
      updatedAt: now,
      timeline: [
        ...existing.timeline,
        {
          id: `EVT-${Date.now()}`,
          stage: existing.stage,
          action: 'Profile Updated',
          actor: req.body.actor ? String(req.body.actor).trim() : 'Recruiter',
          note: 'Candidate profile details updated.',
          timestamp: now,
        },
      ],
    };

    candidates[index] = updated;
    store.saveCandidates(candidates);
    return res.json(enrichCandidate(updated, jobs));
  });

  app.post('/api/candidates/:id/transition', (req, res) => {
    const jobs = store.loadJobs();
    const candidates = store.getCandidates();
    const index = candidates.findIndex((c) => c.id === req.params.id);

    if (index === -1) {
      return res.status(404).json({ error: 'Candidate application not found.' });
    }

    const candidate = candidates[index];
    const validation = validateStageTransition(candidate, req.body);
    if (!validation.valid) {
      const isConflict =
        validation.errors.targetStage &&
        validation.errors.targetStage.includes('not permitted');
      return res.status(isConflict ? 409 : 400).json({
        error: Object.values(validation.errors)[0] || 'Stage transition rejected.',
        errors: validation.errors,
      });
    }

    const now = new Date().toISOString();
    const targetStage = req.body.targetStage.trim();
    const actor = req.body.actor.trim();
    const note = req.body.note.trim();

    let nextOffer = candidate.offer;
    if (targetStage === 'Offer' && req.body.offer) {
      nextOffer = {
        offeredSalary: Number(req.body.offer.offeredSalary),
        currency: req.body.offer.currency || 'INR',
        joiningDate: req.body.offer.joiningDate,
        expiresOn: req.body.offer.expiresOn,
        notes: req.body.offer.notes ? String(req.body.offer.notes).trim() : '',
        extendedAt: now,
      };
    }

    const actionLabel =
      targetStage === 'Withdrawn'
        ? 'Candidate Withdrew'
        : targetStage === 'Rejected'
          ? 'Application Rejected'
          : targetStage === 'Hired'
            ? 'Offer Accepted — Hired'
            : `Moved to ${targetStage}`;

    const updated = {
      ...candidate,
      stage: targetStage,
      offer: nextOffer,
      updatedAt: now,
      timeline: [
        ...candidate.timeline,
        {
          id: `EVT-${Date.now()}`,
          stage: targetStage,
          action: actionLabel,
          actor,
          note,
          timestamp: now,
        },
      ],
    };

    candidates[index] = updated;
    store.saveCandidates(candidates);
    return res.json(enrichCandidate(updated, jobs));
  });

  app.post('/api/candidates/:id/interviews', (req, res) => {
    const jobs = store.loadJobs();
    const candidates = store.getCandidates();
    const index = candidates.findIndex((c) => c.id === req.params.id);

    if (index === -1) {
      return res.status(404).json({ error: 'Candidate application not found.' });
    }

    const candidate = candidates[index];
    if (TERMINAL_STAGES.has(candidate.stage)) {
      return res.status(409).json({
        error: `Cannot schedule an interview for a candidate in terminal stage "${candidate.stage}".`,
      });
    }

    const validation = validateInterviewPayload(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        error: 'Interview scheduling validation failed.',
        errors: validation.errors,
      });
    }

    const now = new Date().toISOString();
    const interview = {
      id: `INT-${Date.now()}`,
      round: req.body.round.trim(),
      scheduledAt: req.body.scheduledAt.trim(),
      mode: req.body.mode.trim(),
      interviewer: req.body.interviewer.trim(),
      meetingLink: req.body.meetingLink ? req.body.meetingLink.trim() : '',
      notes: req.body.notes ? String(req.body.notes).trim() : '',
    };

    const updated = {
      ...candidate,
      interviews: [...(candidate.interviews || []), interview],
      updatedAt: now,
      timeline: [
        ...candidate.timeline,
        {
          id: `EVT-${Date.now()}`,
          stage: candidate.stage,
          action: 'Interview Scheduled',
          actor: req.body.actor ? String(req.body.actor).trim() : 'Recruiter',
          note: `${interview.round} (${interview.mode}) with ${interview.interviewer} on ${interview.scheduledAt}.`,
          timestamp: now,
        },
      ],
    };

    candidates[index] = updated;
    store.saveCandidates(candidates);
    return res.status(201).json(enrichCandidate(updated, jobs));
  });

  app.post('/api/candidates/:id/evaluation', (req, res) => {
    const jobs = store.loadJobs();
    const candidates = store.getCandidates();
    const index = candidates.findIndex((c) => c.id === req.params.id);

    if (index === -1) {
      return res.status(404).json({ error: 'Candidate application not found.' });
    }

    const candidate = candidates[index];
    const validation = validateEvaluationPayload(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        error: 'Evaluation scorecard validation failed.',
        errors: validation.errors,
      });
    }

    const now = new Date().toISOString();
    const evaluation = {
      technical: Number(req.body.technical),
      communication: Number(req.body.communication),
      problemSolving: Number(req.body.problemSolving),
      overallRecommendation: req.body.overallRecommendation,
      evaluator: req.body.evaluator.trim(),
      comments: req.body.comments.trim(),
      updatedAt: now,
    };

    const updated = {
      ...candidate,
      evaluation,
      updatedAt: now,
      timeline: [
        ...candidate.timeline,
        {
          id: `EVT-${Date.now()}`,
          stage: candidate.stage,
          action: 'Evaluation Recorded',
          actor: evaluation.evaluator,
          note: `Recommendation: ${evaluation.overallRecommendation} (Tech ${evaluation.technical}/5, Comm ${evaluation.communication}/5, Problem Solving ${evaluation.problemSolving}/5).`,
          timestamp: now,
        },
      ],
    };

    candidates[index] = updated;
    store.saveCandidates(candidates);
    return res.json(enrichCandidate(updated, jobs));
  });

  app.post('/api/candidates/:id/offer', (req, res) => {
    const jobs = store.loadJobs();
    const candidates = store.getCandidates();
    const index = candidates.findIndex((c) => c.id === req.params.id);

    if (index === -1) {
      return res.status(404).json({ error: 'Candidate application not found.' });
    }

    const candidate = candidates[index];
    if (TERMINAL_STAGES.has(candidate.stage)) {
      return res.status(409).json({
        error: `Cannot modify offer details for candidate in terminal stage "${candidate.stage}".`,
      });
    }

    const validation = validateOfferPayload(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        error: 'Offer details validation failed.',
        errors: validation.errors,
      });
    }

    const now = new Date().toISOString();
    const offer = {
      offeredSalary: Number(req.body.offeredSalary),
      currency: req.body.currency ? String(req.body.currency).trim() : 'INR',
      joiningDate: req.body.joiningDate,
      expiresOn: req.body.expiresOn,
      notes: req.body.notes ? String(req.body.notes).trim() : '',
      extendedAt: now,
    };

    const updated = {
      ...candidate,
      offer,
      updatedAt: now,
      timeline: [
        ...candidate.timeline,
        {
          id: `EVT-${Date.now()}`,
          stage: candidate.stage,
          action: 'Offer Details Saved',
          actor: req.body.actor ? String(req.body.actor).trim() : 'Recruiter',
          note: `Offer configured at ${offer.currency} ${offer.offeredSalary.toLocaleString()} (Joining: ${offer.joiningDate}).`,
          timestamp: now,
        },
      ],
    };

    candidates[index] = updated;
    store.saveCandidates(candidates);
    return res.json(enrichCandidate(updated, jobs));
  });

  app.delete('/api/candidates/:id', (req, res) => {
    const candidates = store.getCandidates();
    const exists = candidates.some((c) => c.id === req.params.id);
    if (!exists) {
      return res.status(404).json({ error: 'Candidate application not found.' });
    }

    const remaining = candidates.filter((c) => c.id !== req.params.id);
    store.saveCandidates(remaining);
    return res.json({ deleted: true, id: req.params.id });
  });

  app.get('/api/datasets', (_req, res) => {
    res.json({
      mockInput: store.loadMockInput(),
      practiceDataCount: store.loadPracticeData().length,
      practiceDataPreview: store.loadPracticeData().map((c) => ({
        id: c.id,
        fullName: c.fullName,
        jobId: c.jobId,
        stage: c.stage,
      })),
    });
  });

  app.post('/api/datasets/load-mock', (req, res) => {
    const jobs = store.loadJobs();
    const mock = store.loadMockInput();
    const candidates = store.getCandidates();

    const indexParam = req.body?.index;
    const itemsToLoad =
      typeof indexParam === 'number'
        ? [mock.validInputs[indexParam]].filter(Boolean)
        : mock.validInputs;

    if (itemsToLoad.length === 0) {
      return res.status(400).json({ error: 'Requested mock input item was not found.' });
    }

    const added = [];
    const skipped = [];
    let currentList = [...candidates];

    for (const item of itemsToLoad) {
      const check = validateCandidatePayload(item.payload, jobs, {
        existingCandidates: currentList,
        isUpdate: false,
      });
      if (!check.valid) {
        skipped.push({ label: item.label, errors: check.errors });
        continue;
      }
      const newId = store.generateCandidateId(currentList);
      const record = buildCandidateRecord(item.payload, newId);
      currentList = [record, ...currentList];
      added.push(enrichCandidate(record, jobs));
    }

    store.saveCandidates(currentList);
    return res.status(added.length > 0 ? 201 : 200).json({
      addedCount: added.length,
      skippedCount: skipped.length,
      added,
      skipped,
    });
  });

  app.post('/api/datasets/reset-practice', (_req, res) => {
    const jobs = store.loadJobs();
    const resetList = store.resetToPracticeData();
    return res.json({
      reset: true,
      count: resetList.length,
      candidates: resetList.map((c) => enrichCandidate(c, jobs)),
    });
  });

  // Serve built frontend when present (non-API routes)
  if (clientDistDir && fs.existsSync(path.join(clientDistDir, 'index.html'))) {
    app.use(express.static(clientDistDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  return app;
}
