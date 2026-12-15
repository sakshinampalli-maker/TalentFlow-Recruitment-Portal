import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Compass,
  Database,
  FilePlus2,
  Kanban,
  RefreshCw,
} from 'lucide-react';
import { api } from './api.js';
import { ApplicationWizard } from './components/ApplicationWizard.jsx';
import { CandidateDrawer } from './components/CandidateDrawer.jsx';
import { CandidateTracker } from './components/CandidateTracker.jsx';
import { DatasetLab } from './components/DatasetLab.jsx';
import { RecruiterPipeline } from './components/RecruiterPipeline.jsx';

export function App() {
  const [activeTab, setActiveTab] = useState('pipeline');
  const [jobs, setJobs] = useState([]);
  const [candidates, setCandidates] = useState([]);
  const [datasets, setDatasets] = useState(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState(null);
  const [trackerQuery, setTrackerQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [toast, setToast] = useState('');

  const notify = useCallback((msg) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 3800);
    return () => clearTimeout(t);
  }, [toast]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [jobsRes, candRes, dsRes] = await Promise.all([
        api.getJobs(),
        api.getCandidates(),
        api.getDatasets(),
      ]);
      setJobs(jobsRes);
      setCandidates(candRes);
      setDatasets(dsRes);
    } catch (err) {
      setLoadError(
        err.message || 'Unable to connect to the Recruitment Portal API.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const selectedCandidate =
    candidates.find((c) => c.id === selectedCandidateId) || null;

  function handleCandidateCreated(created) {
    setCandidates((prev) => [created, ...prev]);
    notify(`Application ${created.id} submitted for ${created.jobTitle}.`);
  }

  function handleCandidateUpdated(updated) {
    setCandidates((prev) =>
      prev.map((c) => (c.id === updated.id ? updated : c))
    );
  }

  function handleCandidateDeleted(deletedId) {
    setCandidates((prev) => prev.filter((c) => c.id !== deletedId));
    setSelectedCandidateId(null);
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              TF
            </div>
            <div>
              <div className="brand-title">TalentFlow Portal</div>
              <div className="brand-subtitle">
                Design Candidate Workflow · Simulated Recruitment System
              </div>
            </div>
          </div>

          <nav className="nav-tabs" aria-label="Primary Workspace">
            <button
              type="button"
              className={`nav-tab ${activeTab === 'pipeline' ? 'active' : ''}`}
              onClick={() => setActiveTab('pipeline')}
            >
              <Kanban size={16} />
              Recruiter Pipeline
              <span className="nav-count">{candidates.length}</span>
            </button>

            <button
              type="button"
              className={`nav-tab ${activeTab === 'apply' ? 'active' : ''}`}
              onClick={() => setActiveTab('apply')}
            >
              <FilePlus2 size={16} />
              Apply (5-Step Wizard)
            </button>

            <button
              type="button"
              className={`nav-tab ${activeTab === 'tracker' ? 'active' : ''}`}
              onClick={() => setActiveTab('tracker')}
            >
              <Compass size={16} />
              Track Application
            </button>

            <button
              type="button"
              className={`nav-tab ${activeTab === 'datasets' ? 'active' : ''}`}
              onClick={() => setActiveTab('datasets')}
            >
              <Database size={16} />
              Datasets & Lab
            </button>
          </nav>
        </div>
      </header>

      <main className="main-content">
        {loadError && (
          <div className="alert alert-error" style={{ marginBottom: '1rem' }}>
            <AlertCircle size={18} />
            <div style={{ flex: 1 }}>{loadError}</div>
            <button type="button" className="btn btn-sm" onClick={loadAll}>
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        )}

        {loading && candidates.length === 0 ? (
          <div className="card card-pad" style={{ textAlign: 'center', padding: '3rem' }}>
            Loading Recruitment Portal workspace...
          </div>
        ) : (
          <>
            {activeTab === 'pipeline' && (
              <RecruiterPipeline
                candidates={candidates}
                jobs={jobs}
                onSelectCandidate={(c) => setSelectedCandidateId(c.id)}
                onNavigateToApply={() => setActiveTab('apply')}
              />
            )}

            {activeTab === 'apply' && (
              <ApplicationWizard
                jobs={jobs}
                mockInputs={datasets?.mockInput?.validInputs || []}
                onSubmitted={handleCandidateCreated}
                onNavigateToTracker={(id) => {
                  setTrackerQuery(id);
                  setActiveTab('tracker');
                }}
                onNavigateToPipeline={() => setActiveTab('pipeline')}
              />
            )}

            {activeTab === 'tracker' && (
              <CandidateTracker
                candidates={candidates}
                initialQuery={trackerQuery}
                onUpdated={handleCandidateUpdated}
                notify={notify}
              />
            )}

            {activeTab === 'datasets' && (
              <DatasetLab
                datasets={datasets}
                candidates={candidates}
                onReload={loadAll}
                notify={notify}
              />
            )}
          </>
        )}
      </main>

      <CandidateDrawer
        candidate={selectedCandidate}
        onClose={() => setSelectedCandidateId(null)}
        onUpdated={handleCandidateUpdated}
        onDeleted={handleCandidateDeleted}
        notify={notify}
      />

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

export default App;
