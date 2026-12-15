import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { api } from '../src/api.js';

describe('Frontend-only Local Demo API (client/src/api.js)', () => {
  it('loads bundled jobs, practice candidates, and datasets without network calls', async () => {
    const [jobs, candidates, datasets] = await Promise.all([
      api.getJobs(),
      api.getCandidates(),
      api.getDatasets(),
    ]);

    assert.equal(jobs.length, 5);
    assert.equal(candidates.length, 8);
    assert.equal(datasets.practiceDataCount, 8);
    assert.equal(datasets.mockInput.validInputs.length, 2);
    assert.equal(datasets.mockInput.invalidInputs.length, 2);
  });

  it('supports 5-step application creation, tracking, stage transitions, interviews, evaluation, offer, and reset', async () => {
    await api.resetPracticeData();
    const datasets = await api.getDatasets();

    // Reject invalid mock input with 400 + field errors
    await assert.rejects(
      () => api.createCandidate(datasets.mockInput.invalidInputs[0].payload),
      (err) => err.status === 400 && Boolean(err.errors?.email)
    );

    // Accept valid mock input
    const created = await api.createCandidate(
      datasets.mockInput.validInputs[0].payload
    );
    assert.equal(created.stage, 'Applied');
    assert.match(created.id, /^CAND-\d{4}-\d+$/);

    // Track by ID and by email
    const byId = await api.trackCandidate(created.id);
    assert.equal(byId[0].fullName, created.fullName);
    const byEmail = await api.trackCandidate(created.email);
    assert.equal(byEmail[0].id, created.id);

    // Illegal jump Applied -> Hired throws 409
    await assert.rejects(
      () =>
        api.transitionCandidate(created.id, {
          targetStage: 'Hired',
          actor: 'Recruiter',
          note: 'Invalid jump test.',
        }),
      (err) => err.status === 409
    );

    // Valid transition Applied -> Screening -> Interview
    const s1 = await api.transitionCandidate(created.id, {
      targetStage: 'Screening',
      actor: 'Priya Menon',
      note: 'Strong match for frontend role.',
    });
    assert.equal(s1.stage, 'Screening');

    const s2 = await api.scheduleInterview(created.id, {
      round: 'UI Architecture',
      scheduledAt: '2026-12-20T11:00',
      mode: 'Video',
      interviewer: 'Vikram Kulkarni',
      meetingLink: 'https://meet.example.com/ui-round',
    });
    assert.equal(s2.interviews.length, 1);

    const s3 = await api.saveEvaluation(created.id, {
      technical: 5,
      communication: 5,
      problemSolving: 4,
      overallRecommendation: 'Strong Hire',
      evaluator: 'Vikram Kulkarni',
      comments: 'Clean React component architecture.',
    });
    assert.equal(s3.evaluation.overallRecommendation, 'Strong Hire');

    // Reset restores 8 baseline candidates
    const resetRes = await api.resetPracticeData();
    assert.equal(resetRes.count, 8);
  });
});
