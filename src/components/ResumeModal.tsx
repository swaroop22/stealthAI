import React, { useEffect, useState } from "react";
import { X, Upload, FileText, CheckCircle2, Sparkles, Code2, Layers, Award, Trash2, ArrowRight, FolderOpen } from "lucide-react";
import type { CandidateProfile } from "../types";
import { ResumeParser } from "../services/resumeParser";
import { EMPTY_PROFILE } from "../hooks/useProfile";
import { SessionService, type ResumeOption } from "../services/sessionService";

interface Props {
  isOpen: boolean;
  profile: CandidateProfile;
  onSaveProfile: (profile: CandidateProfile) => void;
  onClose: () => void;
  showToast: (text: string, type: "info" | "success" | "error") => void;
  onTriggerTestQuestion?: (question: string) => void;
}

// The form mounts only while open, so each opening starts from the saved profile
export const ResumeModal: React.FC<Props> = ({ isOpen, ...props }) =>
  isOpen ? <ResumeForm {...props} /> : null;

// The same form as a dashboard page. The key reloads it when the resume in use changes elsewhere
export const ResumesPage: React.FC<Omit<Props, "isOpen" | "onClose">> = (props) => (
  <ResumeForm key={`${props.profile.resumeFileName}-${props.profile.resumeParsedAt}`} {...props} />
);

const ResumeForm: React.FC<Omit<Props, "isOpen" | "onClose"> & { onClose?: () => void }> = ({
  profile,
  onSaveProfile,
  onClose,
  showToast,
  onTriggerTestQuestion
}) => {
  const [savedResumes, setSavedResumes] = useState<ResumeOption[]>(() => SessionService.getAvailableResumes());
  const [activeTab, setActiveTab] = useState<"saved" | "upload" | "paste">(savedResumes.length > 0 ? "saved" : "upload");
  const [pasteText, setPasteText] = useState(profile.resumeText || "");
  const [parsing, setParsing] = useState(false);
  const [previewProfile, setPreviewProfile] = useState<CandidateProfile>(profile);

  const activeResumeName = profile.resumeText ? SessionService.profileResumeName(profile).toLowerCase() : null;

  // Resumes can also be added from the Create Session window
  useEffect(() => {
    const refresh = () => setSavedResumes(SessionService.getAvailableResumes());
    window.addEventListener("stealthai_resumes_updated", refresh);
    return () => window.removeEventListener("stealthai_resumes_updated", refresh);
  }, []);

  const handleUseResume = (resume: ResumeOption) => {
    if (!resume.text) return;
    const selected = ResumeParser.analyzeResumeText(resume.text, resume.name);
    setPreviewProfile(selected);
    setPasteText(resume.text);
    onSaveProfile(selected);
    showToast(`Now using ${resume.name} for your answers.`, "success");
  };

  const handleDeleteResume = (resume: ResumeOption) => {
    if (!window.confirm(`Delete ${resume.name}? This can't be undone.`)) return;
    SessionService.deleteResume(resume.name);
    if (resume.name.toLowerCase() === activeResumeName) {
      setPreviewProfile(EMPTY_PROFILE);
      setPasteText("");
      onSaveProfile(EMPTY_PROFILE);
    }
    showToast(`Deleted ${resume.name}.`, "info");
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setParsing(true);
    try {
      const { profile: extracted, rawText } = await ResumeParser.parseFile(file);
      const updated = { ...extracted, resumeFileName: file.name, resumeText: rawText };
      setPreviewProfile(updated);
      setPasteText(rawText);

      // AUTO-COMMIT: Automatically save to persistent storage so it is never lost!
      onSaveProfile(updated);
      SessionService.addResume({
        name: file.name,
        size: `${Math.max(1, Math.round(file.size / 1024))} KB`,
        text: rawText
      });
      setActiveTab("saved");
      showToast(`Parsed and saved ${file.name}! AI has memorized your experience.`, "success");
    } catch (err: any) {
      showToast(err.message || "Failed to parse file.", "error");
    } finally {
      setParsing(false);
    }
  };

  const handleAnalyzePaste = () => {
    if (!pasteText.trim()) return;
    setParsing(true);
    try {
      const text = pasteText.trim();
      const parsed = ResumeParser.analyzeResumeText(text);
      const resumeName = SessionService.uniqueResumeName(`${parsed.name}_Resume.txt`, text);
      const extracted = { ...parsed, resumeFileName: resumeName };
      setPreviewProfile(extracted);

      // AUTO-COMMIT: Automatically save to persistent storage!
      onSaveProfile(extracted);
      SessionService.addResume({
        name: resumeName,
        size: `${Math.max(1, Math.round(pasteText.length / 1024))} KB`,
        text
      });
      setActiveTab("saved");
      showToast("Resume parsed and saved! AI has memorized your background.", "success");
    } finally {
      setParsing(false);
    }
  };

  const handleSaveAndRemember = () => {
    onSaveProfile(previewProfile);
    showToast(`Saved! AI will now personalize all interview answers for ${previewProfile.name}.`, "success");
    onClose?.();
  };

  const handleClearResume = () => {
    const cleared: CandidateProfile = { ...EMPTY_PROFILE };
    setPreviewProfile(cleared);
    setPasteText("");
    onSaveProfile(cleared);
    showToast("No resume in use. Your saved resumes are still in My Resumes.", "info");
  };

  const handleTestIntro = (questionText: string) => {
    onSaveProfile(previewProfile);
    onClose?.();
    if (onTriggerTestQuestion) {
      onTriggerTestQuestion(questionText);
    }
  };

  const content = (
    <>
      {/* Method Selector */}
      <div className="resume-tab-selector">
        <button
          className={`resume-tab-btn ${activeTab === "saved" ? "active" : ""}`}
          onClick={() => setActiveTab("saved")}
        >
          <FolderOpen size={14} /> My Resumes ({savedResumes.length})
        </button>
        <button
          className={`resume-tab-btn ${activeTab === "upload" ? "active" : ""}`}
          onClick={() => setActiveTab("upload")}
        >
          <Upload size={14} /> Upload Resume File
        </button>
        <button
          className={`resume-tab-btn ${activeTab === "paste" ? "active" : ""}`}
          onClick={() => setActiveTab("paste")}
        >
          <FileText size={14} /> Paste Resume Text
        </button>
      </div>

      {activeTab === "saved" ? (
        savedResumes.length === 0 ? (
          <p className="saved-resumes-empty">No saved resumes yet. Upload a file or paste your resume to add one.</p>
        ) : (
          <ul className="saved-resumes">
            {savedResumes.map((resume) => {
              const inUse = resume.name.toLowerCase() === activeResumeName;
              return (
                <li key={resume.name} className={`saved-resume ${inUse ? "in-use" : ""}`}>
                  <FileText size={18} className="text-accent" />
                  <div className="saved-resume-info">
                    <span className="saved-resume-name" title={resume.name}>{resume.name}</span>
                    <span className="saved-resume-meta">
                      {resume.size} · Added {new Date(resume.uploadedAt).toLocaleDateString()}
                    </span>
                  </div>
                  {inUse ? (
                    <span className="saved-resume-badge"><CheckCircle2 size={13} /> In use</span>
                  ) : (
                    <button
                      className="btn-secondary"
                      disabled={!resume.text}
                      title={resume.text ? undefined : "This resume's text wasn't saved. Upload it again to use it."}
                      aria-label={`Use ${resume.name}`}
                      onClick={() => handleUseResume(resume)}
                    >
                      Use
                    </button>
                  )}
                  <button
                    className="saved-resume-delete"
                    aria-label={`Delete ${resume.name}`}
                    title="Delete"
                    onClick={() => handleDeleteResume(resume)}
                  >
                    <Trash2 size={15} />
                  </button>
                </li>
              );
            })}
          </ul>
        )
      ) : activeTab === "upload" ? (
        <div className="resume-dropzone-wrapper">
          <label className="resume-dropzone">
            <input
              type="file"
              accept=".pdf,.txt,.md,.json,.doc,.docx"
              onChange={handleFileUpload}
              style={{ display: "none" }}
            />
            <Upload size={32} className="text-accent mb-2" />
            <span className="dropzone-title">
              {parsing ? "Parsing Resume Pages with PDF Engine..." : "Click or Drag & Drop Resume Here"}
            </span>
            <span className="dropzone-subtitle">Supported formats: PDF, Plain Text (.txt), Markdown (.md), or JSON</span>
            {previewProfile.resumeFileName && (
              <span className="current-file-badge">
                <CheckCircle2 size={13} className="text-success" /> Memorized: {previewProfile.resumeFileName} ({previewProfile.resumeText?.length || 0} characters)
              </span>
            )}
          </label>
        </div>
      ) : (
        <div className="resume-paste-wrapper">
          <textarea
            rows={6}
            placeholder="Paste your full resume, work experience, or LinkedIn summary here..."
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
          />
          <button
            className="btn-analyze-paste"
            disabled={!pasteText.trim() || parsing}
            onClick={handleAnalyzePaste}
          >
            <Sparkles size={14} />
            <span>{parsing ? "Analyzing..." : "Parse & Memorize My Experience"}</span>
          </button>
        </div>
      )}

      {/* Quick Test Bar */}
      {previewProfile.resumeText && (
        <div className="resume-test-actions">
          <span className="test-label">Instant Test With Your Resume:</span>
          <button
            className="btn-test-pitch"
            onClick={() => handleTestIntro("Tell me about yourself and your background.")}
          >
            ⚡ Test: "Tell me about yourself" <ArrowRight size={12} />
          </button>
          <button
            className="btn-test-pitch"
            onClick={() => handleTestIntro("Walk me through your resume and key achievements.")}
          >
            ⚡ Test: "Walk me through your resume" <ArrowRight size={12} />
          </button>
        </div>
      )}

      {/* Extracted Profile Preview */}
      <div className="extracted-profile-card">
        <div className="extracted-header">
          <Sparkles size={16} className="text-accent" />
          <h4>Extracted Candidate Persona (What AI Remembers About You)</h4>
        </div>

        <div className="extracted-grid">
          <div className="extracted-field">
            <label>Candidate Name:</label>
            <input
              type="text"
              value={previewProfile.name}
              onChange={(e) => setPreviewProfile({ ...previewProfile, name: e.target.value })}
            />
          </div>

          <div className="extracted-field">
            <label>Target Role:</label>
            <input
              type="text"
              value={previewProfile.targetRole}
              onChange={(e) => setPreviewProfile({ ...previewProfile, targetRole: e.target.value })}
            />
          </div>

          <div className="extracted-field">
            <label>Years of Experience:</label>
            <input
              type="text"
              value={previewProfile.yearsExp}
              onChange={(e) => setPreviewProfile({ ...previewProfile, yearsExp: e.target.value })}
            />
          </div>
        </div>

        {/* Languages & Frameworks Chips */}
        <div className="skills-block">
          <div className="skills-label">
            <Code2 size={13} />
            <span>Primary Languages Detected:</span>
          </div>
          <div className="chips-row">
            {previewProfile.primaryLanguages.map((lang, idx) => (
              <span key={idx} className="skill-chip language">{lang}</span>
            ))}
          </div>
        </div>

        <div className="skills-block">
          <div className="skills-label">
            <Layers size={13} />
            <span>Frameworks, Cloud & Databases Detected:</span>
          </div>
          <div className="chips-row">
            {previewProfile.frameworks.map((fw, idx) => (
              <span key={idx} className="skill-chip framework">{fw}</span>
            ))}
          </div>
        </div>

        {/* Key Achievements & Metrics */}
        <div className="metrics-block">
          <div className="skills-label">
            <Award size={13} />
            <span>Key Quantified Achievements Used in Answers:</span>
          </div>
          <textarea
            rows={3}
            value={previewProfile.keyProjects}
            onChange={(e) => setPreviewProfile({ ...previewProfile, keyProjects: e.target.value })}
            placeholder="Key quantified achievements (e.g., Reduced p99 latency by 45%, managed 20k TPS Kafka pipeline)..."
          />
        </div>
      </div>
    </>
  );

  const actions = (
    <>
      {previewProfile.resumeText && (
        <button className="btn-danger-outline" onClick={handleClearResume} title="Answer without a resume; saved resumes are kept">
          <X size={14} /> Stop Using Resume
        </button>
      )}
      {onClose && <button className="btn-secondary" onClick={onClose}>Close</button>}
      <button className="btn-primary" onClick={handleSaveAndRemember}>
        <CheckCircle2 size={15} /> Save & Remember Me
      </button>
    </>
  );

  if (!onClose) {
    return (
      <div className="resumes-view">
        <header>
          <h1 className="dashboard-page-title">Resumes</h1>
          <p className="dashboard-page-subtitle">Answers are based on the resume marked "In use".</p>
        </header>
        {content}
        <div className="resumes-actions">{actions}</div>
      </div>
    );
  }

  return (
    <div className="modal-overlay">
      <div className="modal-card resume-modal-card">
        <div className="modal-header">
          <div className="flex-center gap-2">
            <FileText size={20} className="text-accent" />
            <div>
              <h3>Resume & Background Ingestion</h3>
              <p className="modal-subtitle">Upload your resume once, and StealthAI will remember your identity, companies, and metrics in every answer.</p>
            </div>
          </div>
          <button className="btn-close-modal" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">{content}</div>
        <div className="modal-footer">{actions}</div>
      </div>
    </div>
  );
};
